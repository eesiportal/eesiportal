import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

function parseGeminiError(err: unknown): { httpStatus: number; code: string; message: string; transient: boolean } {
  const raw = err instanceof Error ? err.message : String(err || "Vision analysis failed");
  let code = 0;
  let cleanMsg = raw;

  try {
    const outer = JSON.parse(raw);
    const inner = outer?.error ?? outer;
    if (typeof inner?.code === "number") code = inner.code;
    if (typeof inner?.message === "string" && inner.message.trim()) {
      cleanMsg = inner.message.trim();
      if (cleanMsg.startsWith("{")) {
        try {
          const nested = JSON.parse(cleanMsg);
          const nestedErr = nested?.error ?? nested;
          if (typeof nestedErr?.code === "number") code = nestedErr.code;
          if (typeof nestedErr?.message === "string" && nestedErr.message.trim()) {
            cleanMsg = nestedErr.message.trim();
          }
        } catch {}
      }
    }
  } catch {
    const statusProp = (err as { status?: number })?.status;
    if (typeof statusProp === "number") code = statusProp;
  }

  const isBilling =
    code === 402 ||
    /prepayment credits are depleted|credit balance|billing|insufficient credits|prepay/i.test(cleanMsg) ||
    /prepayment credits are depleted|credit balance|billing|insufficient credits|prepay/i.test(raw);
  if (isBilling) {
    return {
      httpStatus: 402,
      code: "BILLING_DEPLETED",
      message: "Gemini API prepayment credits are depleted. Top up credits in AI Studio Billing or use embedded EXIF / Set Time.",
      transient: false,
    };
  }

  const isTimeout = /timed out|timeout|AbortError|aborted/i.test(raw) || (err as { name?: string })?.name === "AbortError";
  const transient =
    isTimeout ||
    code === 429 ||
    code === 500 ||
    code === 502 ||
    code === 503 ||
    code === 504 ||
    /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|ECONNRESET|fetch failed|network/i.test(raw);

  if (code === 400 && /API_KEY_INVALID|API key not valid/i.test(cleanMsg)) {
    return {
      httpStatus: 400,
      code: "API_KEY_INVALID",
      message: "Gemini API key is invalid. Please update GEMINI_API_KEY in Site Environment Variables.",
      transient: false,
    };
  }
  if (code === 403 || /PERMISSION_DENIED/i.test(cleanMsg)) {
    return {
      httpStatus: 403,
      code: "PERMISSION_DENIED",
      message: "Gemini API permission denied. Please verify GEMINI_API_KEY.",
      transient: false,
    };
  }
  if (isTimeout) {
    return {
      httpStatus: 504,
      code: "TIMEOUT",
      message: "AI vision request took too long and timed out. Please retry.",
      transient: true,
    };
  }
  if (code === 503 || /UNAVAILABLE|high demand|overloaded/i.test(cleanMsg)) {
    return {
      httpStatus: 503,
      code: "UNAVAILABLE",
      message: "AI vision service is temporarily busy. Please wait a few seconds and try uploading again.",
      transient: true,
    };
  }
  if (code === 429 || /RESOURCE_EXHAUSTED|rate limit/i.test(cleanMsg)) {
    return {
      httpStatus: 429,
      code: "RATE_LIMIT",
      message: "AI request limit reached briefly. Please try again in a moment.",
      transient: true,
    };
  }
  return {
    httpStatus: code >= 400 && code < 600 ? code : 502,
    code: "UPSTREAM_ERROR",
    message: cleanMsg || "Vision analysis failed.",
    transient,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function withAbortableTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number, label: string): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        controller.abort(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`));
      } catch {}
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`));
    }, ms);
    fn(controller.signal).then(
      val => {
        clearTimeout(timer);
        resolve(val);
      },
      err => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }
  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed", retryable: false });
  }

  const apiKey =
    typeof process !== "undefined" ? (process.env?.GEMINI_API_KEY || process.env?.GOOGLE_API_KEY) : undefined;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return jsonResponse(500, {
      error: "Gemini API key is not configured on Netlify. Set GEMINI_API_KEY in Site Environment Variables.",
      code: "NO_API_KEY",
      retryable: false,
    });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(400, { error: "Invalid JSON request body.", retryable: false });
  }

  const rawImage =
    (typeof body.imageDataUrl === "string" && body.imageDataUrl) ||
    (typeof body.imageBase64 === "string" && body.imageBase64) ||
    (typeof body.image === "string" && body.image) ||
    "";

  if (!rawImage) {
    return jsonResponse(400, { error: "No image data was provided for analysis.", retryable: false });
  }

  const cleanBase64 = rawImage.replace(/^data:[^;]+;base64,/, "").trim();
  if (!cleanBase64) {
    return jsonResponse(400, { error: "No image data was provided for analysis.", retryable: false });
  }

  const dataUrlMimeMatch = rawImage.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i);
  const mimeType =
    typeof body.mimeType === "string" && body.mimeType.startsWith("image/")
      ? body.mimeType
      : dataUrlMimeMatch
        ? dataUrlMimeMatch[1].toLowerCase()
        : "image/jpeg";
  const mode = body.mode === "time_out" ? "time_out" : "time_in";
  const expectedDate =
    typeof body.expectedDate === "string" && body.expectedDate
      ? body.expectedDate
      : new Date().toISOString().slice(0, 10);
  const modeLabel = mode === "time_out" ? "TIME OUT" : "TIME IN";

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  const promptText =
    `You are verifying an employee ${modeLabel} check-in photo for a Daily Time Record (DTR) system.\n` +
    `Carefully inspect the uploaded photo for ANY visible time, timestamp watermark (such as "Nov 19, 2026, 1:22 AM"), ` +
    `GPS Map Camera overlay, timecard/bundy clock printout, biometric terminal screen, digital clock, watch, or phone clock.\n` +
    `- If a clear time is visible on the photo, extract it strictly in 24-hour HH:MM format with leading zero (for example "01:22", "08:05", or "17:42") and 12-hour format (e.g. "1:22 AM"), and set hasVisibleTime=true.\n` +
    `- If multiple timestamps appear, pick the primary capture/check-in timestamp most prominently stamped or shown on the photo.\n` +
    `- Extract the visible date in YYYY-MM-DD format if shown on the photo (for example "Nov 19, 2026" -> "2026-11-19", otherwise empty string; reference today is ${expectedDate}).\n` +
    `- Extract any visible location/site/GPS address watermark text into locationText (otherwise empty string).\n` +
    `- If NO time digits or clock are visible anywhere in the photo, set hasVisibleTime=false, time24="", time12="", confidence="low", and explain in summary why no time could be read.\n` +
    `- NEVER invent or guess a time that is not visibly shown in the image.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      hasVisibleTime: {
        type: Type.BOOLEAN,
        description: "True only if a clear time reading or timestamp watermark is visibly readable in the photo.",
      },
      time24: {
        type: Type.STRING,
        description: "Extracted time in 24-hour HH:MM format (e.g., 01:22, 08:05, or 17:30), or empty string if none visible.",
      },
      time12: {
        type: Type.STRING,
        description: "Extracted time in 12-hour format (e.g., 1:22 AM or 8:05 AM), or empty string if none visible.",
      },
      dateIso: {
        type: Type.STRING,
        description: "Visible date in YYYY-MM-DD format, or empty string if not visible.",
      },
      locationText: {
        type: Type.STRING,
        description: "Visible site name, address, or GPS overlay text, or empty string.",
      },
      confidence: {
        type: Type.STRING,
        description: "high, medium, or low confidence based on text legibility.",
      },
      summary: {
        type: Type.STRING,
        description: "Short plain-text summary describing what time/details were read from the photo.",
      },
    },
    required: ["hasVisibleTime", "time24", "time12", "dateIso", "locationText", "confidence", "summary"],
  };

  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; timeoutMs: number }> = [
    { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 13000 },
    { model: "gemini-3.5-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 11000 },
  ];
  let lastErr: unknown = null;

  for (let idx = 0; idx < attempts.length; idx++) {
    const attempt = attempts[idx];
    try {
      const response = await withAbortableTimeout(
        abortSignal => {
          const config: Record<string, any> = {
            systemInstruction:
              "Extract exact visible timestamps and location overlays from employee DTR verification photos. Never fabricate unprinted times.",
            responseMimeType: "application/json",
            responseSchema,
            abortSignal,
          };
          if (attempt.thinkingLevel) {
            config.thinkingConfig = { thinkingLevel: attempt.thinkingLevel };
          }
          return ai.models.generateContent({
            model: attempt.model,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: cleanBase64,
                  },
                },
                {
                  text: promptText,
                },
              ],
            },
            config,
          });
        },
        attempt.timeoutMs,
        `Gemini ${attempt.model}`
      );
      const rawText = (response.text || "{}").trim();
      const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/) || rawText.match(/(\{[\s\S]*\})/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[1] : rawText);
      const rawTime = typeof parsed.time24 === "string" ? parsed.time24.trim() : "";
      const timeMatch = rawTime.match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
      const normalizedHour = timeMatch ? Number(timeMatch[1]) : -1;
      const validTime =
        timeMatch && normalizedHour >= 0 && normalizedHour <= 23
          ? String(normalizedHour).padStart(2, "0") + ":" + timeMatch[2]
          : "";
      const validDate =
        typeof parsed.dateIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.dateIso.trim())
          ? parsed.dateIso.trim()
          : "";

      return jsonResponse(200, {
        hasVisibleTime: Boolean(parsed.hasVisibleTime && validTime),
        time24: validTime,
        time12: typeof parsed.time12 === "string" ? parsed.time12.trim() : "",
        dateIso: validDate,
        locationText: typeof parsed.locationText === "string" ? parsed.locationText.trim() : "",
        confidence: typeof parsed.confidence === "string" ? parsed.confidence.trim() : "low",
        summary: typeof parsed.summary === "string" ? parsed.summary.trim() : "",
        model: attempt.model,
      });
    } catch (err: unknown) {
      lastErr = err;
      const info = parseGeminiError(err);
      if (info.code === "BILLING_DEPLETED" || info.code === "API_KEY_INVALID" || info.code === "PERMISSION_DENIED") {
        return jsonResponse(info.httpStatus, {
          error: info.message,
          code: info.code,
          upstreamStatus: info.httpStatus,
          retryable: false,
        });
      }
      const canFallback =
        info.transient ||
        info.httpStatus === 404 ||
        /no longer available|not found|unsupported/i.test(info.message);
      if (canFallback && idx < attempts.length - 1) {
        const backoffMs = Math.round((700 * Math.pow(1.75, idx)) + Math.random() * 250);
        await sleep(backoffMs);
        continue;
      }
      return jsonResponse(info.httpStatus, {
        error: info.message,
        code: info.code,
        upstreamStatus: info.httpStatus,
        retryable: info.transient,
      });
    }
  }

  const finalInfo = parseGeminiError(lastErr);
  return jsonResponse(finalInfo.httpStatus, {
    error: finalInfo.message,
    code: finalInfo.code,
    upstreamStatus: finalInfo.httpStatus,
    retryable: finalInfo.transient,
  });
}
