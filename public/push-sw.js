const APP_SHELL_CACHE = "eesi-mobile-shell-v4";
const RUNTIME_CACHE = "eesi-mobile-runtime-v4";
const CORE_SHELL_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icon.svg",
  "/pwa-192x192.png",
  "/pwa-512x512.png",
  "/pwa-maskable-512x512.png",
  "/apple-touch-icon.png",
];

// When imported inside Workbox-generated sw.js in production, Workbox already
// manages install/activate/fetch. When registered directly at /push-sw.js, we
// provide full Android & iPhone PWA installability + offline shell caching here.
const IS_WORKBOX_CONTEXT =
  typeof self.__WB_MANIFEST !== "undefined" ||
  /\/sw\.js(?:$|\?)/i.test(String(self.location?.pathname || ""));

if (!IS_WORKBOX_CONTEXT) {
  self.addEventListener("install", (event) => {
    event.waitUntil(
      caches
        .open(APP_SHELL_CACHE)
        .then((cache) =>
          Promise.allSettled(
            CORE_SHELL_URLS.map((url) => cache.add(new Request(url, { cache: "reload" })))
          )
        )
        .catch(() => {})
        .finally(() => self.skipWaiting())
    );
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter(
                (k) =>
                  (k.startsWith("eesi-android-") || k.startsWith("eesi-mobile-")) &&
                  k !== APP_SHELL_CACHE &&
                  k !== RUNTIME_CACHE
              )
              .map((k) => caches.delete(k))
          )
        )
        .catch(() => {})
        .finally(() => self.clients.claim())
    );
  });

  self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (!req || req.method !== "GET") return;
    let url;
    try {
      url = new URL(req.url);
    } catch {
      return;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return;

    // Bypass API endpoints, Supabase realtime/auth/REST, external maps/weather, and Vite dev internals
    if (
      url.origin !== self.location.origin ||
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/.netlify/") ||
      url.pathname.startsWith("/@vite/") ||
      url.pathname.startsWith("/@fs/") ||
      url.pathname.startsWith("/@id/") ||
      url.pathname.startsWith("/node_modules/") ||
      url.pathname.startsWith("/src/")
    ) {
      return;
    }

    if (req.mode === "navigate") {
      event.respondWith(
        fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(APP_SHELL_CACHE).then((cache) => cache.put("/", copy)).catch(() => {});
            }
            return res;
          })
          .catch(async () => {
            const cached = (await caches.match(req)) || (await caches.match("/index.html")) || (await caches.match("/"));
            return cached || new Response("Offline — Reconnect to sync live data.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            });
          })
      );
      return;
    }

    const isStaticAsset =
      req.destination === "image" ||
      req.destination === "style" ||
      req.destination === "script" ||
      req.destination === "font" ||
      req.destination === "manifest" ||
      /\.(?:png|jpe?g|svg|webp|ico|woff2?|css|js|webmanifest)$/i.test(url.pathname);

    if (!isStaticAsset) return;

    event.respondWith(
      caches.match(req).then((cached) => {
        const netPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(RUNTIME_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || netPromise;
      })
    );
  });
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "EESI Elevators, Inc.", body: event.data ? event.data.text() : "New update" };
  }
  const title = payload.title || "EESI Elevators, Inc.";
  const body = payload.body || "";
  const vibratePattern = Array.isArray(payload.vibrate) ? payload.vibrate : [260, 110, 260, 110, 380];
  const options = {
    body,
    icon: "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    vibrate: vibratePattern,
    silent: false,
    timestamp: Date.now(),
    requireInteraction: !!payload.requireInteraction,
    data: {
      threadId: payload.threadId || payload.thread_id || null,
      page: payload.page || null,
      scheduleId: payload.scheduleId || payload.schedule_id || null
    },
    tag: payload.tag || "eesi-notification",
    renotify: true,
    actions: [{ action: "open", title: "Open App" }]
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
        clientList.forEach((client) => {
          try {
            client.postMessage({
              type: "push-received",
              title,
              body,
              vibrate: vibratePattern
            });
          } catch {}
        });
      })
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const threadId = data.threadId || null;
  const page = data.page || null;
  const scheduleId = data.scheduleId || null;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          if (threadId) client.postMessage({ type: "open-thread", threadId });
          else if (page) client.postMessage({ type: "open-page", page, scheduleId });
          return client.focus();
        }
      }
      const targetUrl = threadId
        ? "/?thread=" + encodeURIComponent(threadId)
        : page
          ? "/?page=" + encodeURIComponent(page)
          : "/";
      return self.clients.openWindow(targetUrl);
    })
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      clientList.forEach((client) => {
        try {
          client.postMessage({ type: "push-subscription-changed" });
        } catch {}
      });
    })
  );
});
