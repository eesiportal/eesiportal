import {
  $,
  canViewTimePictures,
  esc,
  face,
  fmtDate,
  fmtDay,
  fmtTime12h,
  getDeletedForMeSet,
  hooks,
  isAdmin,
  isHiddenSystemNotice,
  isManager,
  isMissingTableError,
  isSiteMetaNotice,
  isTimePicAccessNotice,
  isTransientNetworkError,
  isWithinSelfActionWindow,
  localDateKey,
  parsePayslipFromAppNotice,
  parseSiteMetaFromAppNotice,
  parseStoryFromAppNotice,
  parseTimeLogFromAppNotice,
  parseTimePicAccessFromAppNotice,
  parseTravelFromAppNotice,
  profileName,
  profileOf,
  rebuildProfileIndex,
  roleLabel,
  runtime,
  setLive,
  setVal,
  setupError,
  state,
  stripTimeLogMeta,
  toast,
  val,
} from "./eesiTypes";
import { setOptions, importLibrary } from "@googlemaps/js-api-loader";
import { MarkerClusterer, SuperClusterAlgorithm } from "@googlemaps/markerclusterer";
import { notifyWeatherOfGpsUpdate, triggerAlert, triggerMentionAlert } from "./eesiSettings";

/* ==================== NETWORK STATUS (ANDROID OFFLINE BANNER) ==================== */
export function updateNetworkStatus(): void {
  const banner = $("offlineBanner");
  const overlay = $("offlineOverlay");
  const offline = !navigator.onLine;
  overlay?.classList.add("hidden");
  if (offline) {
    banner?.classList.remove("hidden");
    document.body.style.paddingTop = "42px";
  } else {
    banner?.classList.add("hidden");
    document.body.style.paddingTop = "";
  }
}

export async function checkConnectionNow(): Promise<void> {
  const statusEl = $("offlineOverlayStatus");
  const btn = $("retryOnlineBtn") as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = "Checking internet connection…";
  try {
    if (!navigator.onLine) {
      if (statusEl) statusEl.textContent = "Device reports no internet connection. Turn on Wi-Fi or mobile data.";
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      await fetch("https://subzomvuyxvzhhlpsyrf.supabase.co/auth/v1/health", {
        method: "GET",
        cache: "no-store",
        signal: ctrl.signal,
      }).catch(() => fetch("/", { method: "HEAD", cache: "no-store", signal: ctrl.signal }));
      clearTimeout(timer);
      $("offlineOverlay")?.classList.add("hidden");
      $("offlineBanner")?.classList.add("hidden");
      document.body.style.paddingTop = "";
      if (statusEl) statusEl.textContent = "";
      toast("Internet connection restored.");
      if (state.userId) {
        startLive();
        reloadEverything();
      }
    } catch {
      clearTimeout(timer);
      if (statusEl) statusEl.textContent = "Still cannot reach the server. Please check your internet connection.";
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ==================== PERSISTENT VIEW ACROSS RELOAD ==================== */
function lastViewKey(): string { return "eesi-last-view:" + (state.userId || "anon"); }

export function saveLastView(scrollPos?: number): void {
  if (!state.userId || !state.booted || runtime.restoringView) return;
  try {
    const sy = typeof scrollPos === "number" ? scrollPos : (window.scrollY || document.documentElement.scrollTop || 0);
    localStorage.setItem(lastViewKey(), JSON.stringify({
      page: runtime.currentPage,
      reportType: state.reportType,
      reportsView: runtime.reportsViewMode,
      unitsRegion: runtime.unitsRegion,
      unitsTab: runtime.unitsTab,
      dtrTab: runtime.currentDtrTab,
      noteTab: runtime.currentNoteTab,
      travelMode: runtime.travelMode,
      activeThread: state.activeThread || null,
      scrollY: sy,
    }));
  } catch {}
}

export async function restoreLastView(): Promise<void> {
  if (!state.userId) return;
  let saved: any = null;
  try { saved = JSON.parse(localStorage.getItem(lastViewKey()) || "null"); } catch {}
  if (!saved || !saved.page) return;
  runtime.restoringView = true;
  try {
    if (saved.unitsRegion && ["ALL", "Luzon", "Visayas", "Mindanao"].includes(saved.unitsRegion)) {
      runtime.unitsRegion = saved.unitsRegion;
      document.querySelectorAll<HTMLElement>("[data-units-region]").forEach(b =>
        b.classList.toggle("active", b.dataset.unitsRegion === runtime.unitsRegion)
      );
    }
    if (saved.travelMode && ["flight", "ship", "bookings"].includes(saved.travelMode)) {
      runtime.travelMode = saved.travelMode;
    }
    if (saved.dtrTab) {
      const safeDtrTab = saved.dtrTab === "time_pics" && !canViewTimePictures() ? "fill" : saved.dtrTab;
      hooks.dtrTab(safeDtrTab);
    }
    if (saved.noteTab) hooks.switchNoteTab(saved.noteTab);
    if (saved.reportType) {
      state.reportType = saved.reportType;
      document.querySelectorAll<HTMLElement>("#reportTypeTabs [data-report-type]").forEach(x =>
        x.classList.toggle("active", x.dataset.reportType === state.reportType)
      );
    }
    if (saved.page === "reports") {
      if (saved.reportsView === "search") {
        runtime.reportsViewMode = "search";
        document.querySelectorAll("#reportTypeTabs .tab").forEach(x => x.classList.remove("active"));
        $("reportSearchTab")?.classList.add("active");
        $("reportContent")?.classList.add("hidden");
        $("pmsReportContent")?.classList.add("hidden");
        $("pmsChecklistPanel")?.classList.add("hidden");
        $("searchView")?.classList.remove("hidden");
      } else if (saved.reportsView === "pms-records" && isManager()) {
        runtime.reportsViewMode = "pms-records";
        document.querySelectorAll("#reportTypeTabs .tab").forEach(x => x.classList.remove("active"));
        $("pmsRecordsTab")?.classList.add("active");
        $("reportContent")?.classList.add("hidden");
        $("searchView")?.classList.add("hidden");
        $("pmsChecklistPanel")?.classList.add("hidden");
        $("pmsReportContent")?.classList.remove("hidden");
        $("pmsRecordsView")?.classList.remove("hidden");
        $("pmsChecklistView")?.classList.add("hidden");
      } else if (saved.reportsView === "checklist" && !isManager()) {
        state.reportType = "checklist";
        runtime.reportsViewMode = "checklist";
        document.querySelectorAll("#reportTypeTabs .tab").forEach(x => x.classList.remove("active"));
        document.querySelector('#reportTypeTabs [data-report-type="checklist"]')?.classList.add("active");
        $("reportContent")?.classList.add("hidden");
        $("searchView")?.classList.add("hidden");
        $("pmsReportContent")?.classList.remove("hidden");
        $("pmsRecordsView")?.classList.add("hidden");
        $("pmsChecklistView")?.classList.remove("hidden");
      }
    }
    const targetPage =
      saved.page === "admin" && !isAdmin()
        ? "home"
        : (saved.page === "members" || saved.page === "pending" || saved.page === "live-map") && !isManager()
          ? "home"
          : saved.page;
    hooks.go(targetPage, { skipScrollReset: true });
    if (targetPage === "chat" && saved.activeThread && state.threads.some(t => String(t.id) === String(saved.activeThread))) {
      await hooks.openThread(String(saved.activeThread));
    }
    if (typeof saved.scrollY === "number" && saved.scrollY > 0) {
      setTimeout(() => window.scrollTo(0, saved.scrollY), 60);
    }
  } finally {
    runtime.restoringView = false;
  }
}

/* ==================== PERSISTENT NOTIFICATION READ & DELETED STATE ==================== */
function readNoticesKey(): string { return "eesi-read-notices:" + (state.userId || "anon"); }
function deletedNoticesKey(): string { return "eesi-deleted-notices:" + (state.userId || "anon"); }
function getReadNoticesMap(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(readNoticesKey()) || "{}") || {}; } catch { return {}; }
}
function getDeletedNoticesMap(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(deletedNoticesKey()) || "{}") || {}; } catch { return {}; }
}
function saveReadNoticesMap(map: Record<string, number>): void {
  const entries = Object.entries(map);
  if (entries.length > 600) {
    entries.sort((a, b) => b[1] - a[1]);
    localStorage.setItem(readNoticesKey(), JSON.stringify(Object.fromEntries(entries.slice(0, 600))));
  } else {
    localStorage.setItem(readNoticesKey(), JSON.stringify(map));
  }
}
function saveDeletedNoticesMap(map: Record<string, number>): void {
  const entries = Object.entries(map);
  if (entries.length > 600) {
    entries.sort((a, b) => b[1] - a[1]);
    localStorage.setItem(deletedNoticesKey(), JSON.stringify(Object.fromEntries(entries.slice(0, 600))));
  } else {
    localStorage.setItem(deletedNoticesKey(), JSON.stringify(map));
  }
}
export function isNoticeMarkedRead(key: string): boolean {
  return !!getReadNoticesMap()[String(key)];
}
export function isNoticeDeleted(key: string): boolean {
  return !!getDeletedNoticesMap()[String(key)];
}
export function markNoticeRead(key: string): void {
  if (!state.userId || !key) return;
  const k = String(key);
  const map = getReadNoticesMap();
  if (!map[k]) {
    map[k] = Date.now();
    saveReadNoticesMap(map);
  }
  if (!runtime.notificationDismissalsTableMissing && navigator.onLine) {
    void Promise.resolve(
      runtime.client
        .from("notification_dismissals")
        .upsert(
          [{ user_id: state.userId, notice_key: k, dismissed: isNoticeDeleted(k), is_read: true }],
          { onConflict: "user_id,notice_key" }
        )
    )
      .then(({ error }) => {
        if (error && isMissingTableError(error)) runtime.notificationDismissalsTableMissing = true;
      })
      .catch(() => {});
  }
  hooks.renderNotices();
  hooks.renderHome();
}
export async function markNoticesReadBulk(keys: string[]): Promise<void> {
  if (!state.userId) return;
  const cleanKeys = [...new Set((keys || []).map(k => String(k || "").trim()).filter(Boolean))];
  if (cleanKeys.length) {
    const map = getReadNoticesMap();
    const now = Date.now();
    cleanKeys.forEach(k => { map[k] = now; });
    saveReadNoticesMap(map);
    if (!runtime.notificationDismissalsTableMissing && navigator.onLine) {
      try {
        for (let i = 0; i < cleanKeys.length; i += 200) {
          const rows = cleanKeys.slice(i, i + 200).map(notice_key => ({
            user_id: state.userId,
            notice_key,
            dismissed: isNoticeDeleted(notice_key),
            is_read: true,
          }));
          const { error } = await runtime.client
            .from("notification_dismissals")
            .upsert(rows, { onConflict: "user_id,notice_key" });
          if (error && isMissingTableError(error)) {
            runtime.notificationDismissalsTableMissing = true;
            break;
          }
        }
      } catch {}
    }
  }
  hooks.renderNotices();
  hooks.renderHome();
}
export async function markNoticeDeleted(keys: string | string[]): Promise<void> {
  if (!state.userId) return;
  const list = [...new Set((Array.isArray(keys) ? keys : [keys]).map(k => String(k || "").trim()).filter(Boolean))];
  if (!list.length) return;
  const delMap = getDeletedNoticesMap();
  const readMap = getReadNoticesMap();
  const now = Date.now();
  list.forEach(k => {
    delMap[k] = now;
    readMap[k] = now;
  });
  saveDeletedNoticesMap(delMap);
  saveReadNoticesMap(readMap);
  if (!runtime.notificationDismissalsTableMissing && navigator.onLine) {
    try {
      for (let i = 0; i < list.length; i += 200) {
        const rows = list.slice(i, i + 200).map(notice_key => ({
          user_id: state.userId,
          notice_key,
          dismissed: true,
          is_read: true,
        }));
        const { error } = await runtime.client
          .from("notification_dismissals")
          .upsert(rows, { onConflict: "user_id,notice_key" });
        if (error && isMissingTableError(error)) {
          runtime.notificationDismissalsTableMissing = true;
          break;
        }
      }
    } catch {}
  }
  hooks.renderNotices();
  hooks.renderHome();
}

/* ==================== LOADERS ==================== */
let leaveLoaded = false;
let reportsLoaded = false;
let appNotificationsLoaded = false;
let approvalNotificationsLoaded = false;
let dismissalsLoaded = false;
let schedulesLoaded = false;
let announcementsLoaded = false;
let dtrTimeLogsLoaded = false;
let storiesLoaded = false;

export function resetDataLoadFlags(): void {
  appNotificationsLoaded = false;
  approvalNotificationsLoaded = false;
  dismissalsLoaded = false;
  announcementsLoaded = false;
  reportsLoaded = false;
  schedulesLoaded = false;
  leaveLoaded = false;
  dtrTimeLogsLoaded = false;
  storiesLoaded = false;
  runtime.dtrTimeLogsTableMissing = false;
  runtime.dtrApprovedByColMissing = false;
  runtime.dtrNightshiftColMissing = false;
  runtime.empLocAccColMissing = false;
  runtime.storiesTableMissing = false;
  runtime.payslipsTableMissing = false;
  runtime.deductionPresetsTableMissing = false;
  runtime.payrollHydratedEmpId = "";
  runtime.payrollDeductionDirty = false;
  runtime.payrollLoadedFromHistory = false;
  runtime.travelBookingsTableMissing = false;
  runtime.sitesExtraColsMissing = false;
  runtime.siteDistances = {};
  runtime.siteDistanceOriginKey = "";
  runtime.siteMetaNotices = {};
  runtime.amcbSeedAttempted = false;
  rebuildProfileIndex();
}

export async function loadNotificationDismissals(): Promise<void> {
  if (!state.userId || runtime.notificationDismissalsTableMissing) return;
  try {
    const { data, error } = await runtime.client
      .from("notification_dismissals")
      .select("notice_key,dismissed,is_read")
      .eq("user_id", state.userId);
    if (error) {
      if (isMissingTableError(error)) runtime.notificationDismissalsTableMissing = true;
      return;
    }
    dismissalsLoaded = true;
    const delMap = getDeletedNoticesMap();
    const readMap = getReadNoticesMap();
    const now = Date.now();
    let changedDel = false;
    let changedRead = false;
    (data || []).forEach((row: any) => {
      const k = String(row.notice_key || "");
      if (!k) return;
      if (row.dismissed && !delMap[k]) {
        delMap[k] = now;
        changedDel = true;
      }
      if ((row.is_read || row.dismissed) && !readMap[k]) {
        readMap[k] = now;
        changedRead = true;
      }
    });
    if (changedDel) saveDeletedNoticesMap(delMap);
    if (changedRead) saveReadNoticesMap(readMap);
    if (!runtime.batchLoading) {
      hooks.renderNotices();
      hooks.renderHome();
    }
  } catch {}
}

export async function loadProfiles(): Promise<void> {
  const { data, error } = await runtime.client
    .from("profiles")
    .select("user_id,full_name,email,id_no,address,team,phone,area,avatar_url,cover_url")
    .order("full_name");
  if (error) { setupError("Could not load members", error); return; }
  state.profiles = data || [];
  rebuildProfileIndex();
  const mine = profileOf(state.userId);
  if (mine) state.profile = mine;
  if (!runtime.batchLoading) {
    hooks.renderAssigneesPicker();
    hooks.autoFillDtrFromSchedule?.();
  }
}

export async function loadLeaveRequests(): Promise<void> {
  if (!state.userId) return;
  const { data, error } = await runtime.client
    .from("leave_requests")
    .select("id,user_id,leave_type,start_date,end_date,calendar_days,workdays,reason,status,reviewed_by,reviewed_at,review_note,created_at")
    .order("created_at", { ascending: false });
  if (error) { setupError("Could not load leave requests", error); hooks.renderLeaveBalances(); return; }
  const prevMap = new Map(state.leaveRequests.map(r => [String(r.id), r]));
  const rows = data || [];
  if (leaveLoaded && !isWithinSelfActionWindow()) {
    const decision = rows.find((r: any) => {
      if (String(r.user_id) !== String(state.userId)) return false;
      const prev = prevMap.get(String(r.id));
      return prev && prev.status === "pending" && (r.status === "approved" || r.status === "rejected");
    });
    if (decision) {
      const msg = "Your " + decision.leave_type + " leave (" + fmtDay(decision.start_date) + " – " + fmtDay(decision.end_date) + ") was " + decision.status + ".";
      triggerAlert("🌴 Leave " + decision.status, msg, [250, 100, 250]);
      toast("🌴 " + msg);
    } else if (isManager()) {
      const newPending = rows.find((r: any) => r.status === "pending" && String(r.user_id) !== String(state.userId) && !prevMap.has(String(r.id)));
      if (newPending) {
        const msg = profileName(newPending.user_id) + " requested " + newPending.leave_type + " leave.";
        triggerAlert("🌴 New Leave Request", msg, [200, 100, 200]);
        toast("🌴 " + msg);
      }
    }
  }
  state.leaveRequests = rows;
  leaveLoaded = true;
  if (!runtime.batchLoading) {
    hooks.renderLeave();
    hooks.renderLeaveBalances();
    hooks.renderNotices();
    hooks.renderHome();
  }
}

export async function loadRoles(): Promise<void> {
  const { data, error } = await runtime.client.from("user_roles").select("user_id,app_role,approval_status");
  if (error) return;
  state.roles = {};
  (data || []).forEach((r: any) => { state.roles[r.user_id] = r; });
}

export async function loadSites(): Promise<void> {
  let rows: any[] | null = null;
  if (!runtime.sitesExtraColsMissing) {
    const res = await runtime.client
      .from("sites")
      .select("id,name,address,city,region,thumbnail_url,status,latitude,longitude")
      .order("name");
    if (!res.error) {
      rows = res.data || [];
    } else if (/thumbnail_url|status|latitude|longitude|42703|PGRST204/i.test(String(res.error.message || "") + " " + String(res.error.code || ""))) {
      runtime.sitesExtraColsMissing = true;
    } else {
      setupError("Could not load sites", res.error);
      return;
    }
  }
  if (rows === null) {
    const { data, error } = await runtime.client.from("sites").select("id,name,address,city,region").order("name");
    if (error) { setupError("Could not load sites", error); return; }
    rows = data || [];
  }
  state.sites = (rows || []).map((s: any) => {
    const meta = runtime.siteMetaNotices[String(s.id)];
    const hasLat = s.latitude !== undefined && s.latitude !== null && s.latitude !== "" && Number.isFinite(Number(s.latitude));
    const hasLng = s.longitude !== undefined && s.longitude !== null && s.longitude !== "" && Number.isFinite(Number(s.longitude));
    return {
      ...s,
      thumbnail_url: s.thumbnail_url || meta?.thumbnail_url || null,
      status: s.status || meta?.status || undefined,
      latitude: hasLat ? Number(s.latitude) : (meta?.latitude ?? null),
      longitude: hasLng ? Number(s.longitude) : (meta?.longitude ?? null),
    };
  });
  if (!runtime.batchLoading) {
    hooks.renderSites();
    hooks.renderUnitSiteOptions();
    hooks.renderUnits();
    hooks.renderDtrSiteOptions();
    hooks.renderPmsSiteOptions();
    hooks.renderPmsChecklist();
    hooks.renderReportSites();
    hooks.renderSearchSiteOptions();
    hooks.renderReports();
    hooks.renderPmsRecordsFilters();
    hooks.renderConnectedPickers?.();
  }
  if (runtime.currentPage === "sites" && (siteMapWasActivated || siteMapInstance)) {
    void refreshVisibleSiteDistances();
  }
}

export async function loadUnits(): Promise<void> {
  const { data, error } = await runtime.client
    .from("site_units")
    .select("id,site_id,unit_name,unit_type,status,brand_model,serial_no,capacity_floors,notes,created_by,created_at")
    .order("unit_name");
  if (error) {
    const hint = $("unitsSetupHint");
    if (hint) {
      hint.classList.remove("hidden");
      hint.textContent = "Run the site_units SQL in Supabase to save units (" + error.message + ")";
    }
    return;
  }
  $("unitsSetupHint")?.classList.add("hidden");
  state.units = data || [];
  if (!runtime.batchLoading) {
    hooks.renderUnits();
    hooks.renderConnectedPickers?.();
  }
}

export function timelineReports(): any[] {
  return (state.reports || []).filter(r => {
    const role = state.roles[r.created_by]?.app_role;
    return !role || role === "technician" || role === "representative" || role === "employee";
  });
}

export async function loadReports(): Promise<void> {
  const { data, error } = await runtime.client
    .from("service_delivery_reports")
    .select("id,report_type,site_id,report_date,title,details,created_by,created_at")
    .order("report_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) {
    const box = $("reportList");
    if (box) box.innerHTML = '<p class="muted">Could not load reports: ' + esc(error.message) + "</p>";
    return;
  }
  const previousIds = new Set(state.reports.map(r => String(r.id)));
  const newReports = reportsLoaded ? (data || []).filter((r: any) => !previousIds.has(String(r.id)) && String(r.created_by) !== String(state.userId)) : [];
  state.reports = data || [];
  reportsLoaded = true;
  if (!runtime.batchLoading) {
    hooks.renderReports();
    hooks.renderUnits();
    hooks.renderHome();
    hooks.renderNotices();
  }
  if (newReports.length > 0 && !isWithinSelfActionWindow()) {
    const r = newReports[0];
    const typeLbl = r.report_type === "delivery" ? "Delivery Report" : "Service Report";
    triggerAlert("📄 New " + typeLbl, profileName(r.created_by) + ": " + r.title, [250, 100, 250]);
    toast("📄 New " + typeLbl + ": " + r.title);
  }
}

export async function loadPmsRecords(): Promise<void> {
  const { data, error } = await runtime.client
    .from("pms_checklist_records")
    .select("id,site_id,user_id,unit_type,checklist_date,items_passed,items_total,details,created_at")
    .order("checklist_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) return;
  state.pmsRecords = data || [];
  if (!runtime.batchLoading) {
    hooks.renderPmsRecordsFilters();
    hooks.renderPmsRecords();
    hooks.renderUnits();
  }
}

function mentionSeenKey(): string {
  return "eesi-mentions-seen:" + (state.userId || "anon");
}

function getSeenMentionsMap(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(mentionSeenKey()) || "{}") || {};
  } catch {
    return {};
  }
}

function markMentionSeen(key: string): boolean {
  const map = getSeenMentionsMap();
  if (map[key]) return false;
  map[key] = Date.now();
  const cutoff = Date.now() - 14 * 86400000;
  const pruned = Object.fromEntries(
    Object.entries(map).filter(([, ts]) => typeof ts === "number" && ts >= cutoff)
  );
  try {
    localStorage.setItem(mentionSeenKey(), JSON.stringify(pruned));
  } catch {}
  return true;
}

export function isCurrentUserMentioned(text: unknown): boolean {
  const hay = String(text || "").trim();
  if (!hay || !state.userId) return false;
  const low = hay.toLowerCase();
  const myEmail = String(state.email || "").trim().toLowerCase();
  if (myEmail && low.includes(myEmail)) return true;

  const fullName = String(state.profile?.full_name || "").trim();
  if (fullName) {
    const escapedFull = fullName.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp("(^|[^a-z0-9])@?" + escapedFull + "([^a-z0-9]|$)", "i").test(hay)) {
      return true;
    }
    const tokens = fullName.toLowerCase().split(/\s+/).filter(t => t.length >= 3);
    for (const tok of tokens) {
      const escTok = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp("(^|[^a-z0-9])@" + escTok + "([^a-z0-9]|$)", "i").test(hay)) {
        return true;
      }
      if (tok.length >= 4 && new RegExp("(^|[^a-z0-9])" + escTok + "([^a-z0-9]|$)", "i").test(hay)) {
        return true;
      }
    }
  }
  const idNo = String(state.profile?.id_no || "").trim();
  if (idNo && idNo.length >= 3) {
    const escId = idNo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp("(^|[^a-z0-9])" + escId + "([^a-z0-9]|$)", "i").test(hay)) return true;
  }
  return false;
}

function isRecentItem(isoDate: unknown, maxAgeMs = 24 * 3600 * 1000): boolean {
  if (!isoDate) return false;
  const ts = new Date(String(isoDate)).getTime();
  return Number.isFinite(ts) && Date.now() - ts <= maxAgeMs;
}

export async function loadAppNotifications(): Promise<void> {
  if (!dismissalsLoaded && !runtime.notificationDismissalsTableMissing) {
    await loadNotificationDismissals();
  }
  const { data, error } = await runtime.client
    .from("app_notifications")
    .select("id,report_id,title,body,created_at,is_read")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return;
  const previousIds = new Set(state.appNotifications.map(item => String(item.id)));
  const newItems = appNotificationsLoaded ? (data || []).filter((item: any) => !previousIds.has(String(item.id))) : [];
  state.appNotifications = data || [];
  appNotificationsLoaded = true;
  let siteMetaUpdated = false;
  const nextMeta: Record<string, { thumbnail_url?: string | null; status?: string | null; latitude?: number | null; longitude?: number | null; updated_at?: string }> = {};
  state.appNotifications.forEach((n: any) => {
    if (!isSiteMetaNotice(n)) return;
    const parsed = parseSiteMetaFromAppNotice(n);
    if (!parsed) return;
    const prev = nextMeta[parsed.site_id];
    const prevTs = prev?.updated_at ? new Date(prev.updated_at).getTime() : 0;
    const curTs = parsed.updated_at ? new Date(parsed.updated_at).getTime() : 0;
    if (!prev || curTs >= prevTs) {
      nextMeta[parsed.site_id] = {
        thumbnail_url: parsed.thumbnail_url !== undefined ? parsed.thumbnail_url : prev?.thumbnail_url,
        status: parsed.status !== undefined ? parsed.status : prev?.status,
        latitude: parsed.latitude !== undefined ? parsed.latitude : prev?.latitude,
        longitude: parsed.longitude !== undefined ? parsed.longitude : prev?.longitude,
        updated_at: parsed.updated_at,
      };
      siteMetaUpdated = true;
    }
  });
  if (siteMetaUpdated) {
    runtime.siteMetaNotices = nextMeta;
    state.sites = (state.sites || []).map((s: any) => {
      const m = nextMeta[String(s.id)];
      if (!m) return s;
      return {
        ...s,
        thumbnail_url: s.thumbnail_url || m.thumbnail_url || null,
        status: s.status || m.status || undefined,
        latitude: Number.isFinite(Number(s.latitude)) && s.latitude !== null ? Number(s.latitude) : (m.latitude ?? null),
        longitude: Number.isFinite(Number(s.longitude)) && s.longitude !== null ? Number(s.longitude) : (m.longitude ?? null),
      };
    });
    if (!runtime.batchLoading) hooks.renderSites();
  }
  if (runtime.dtrTimeLogsTableMissing) {
    syncTimeLogsFromAppNotices();
  }
  if (runtime.storiesTableMissing) {
    syncStoriesFromAppNotices();
  }
  if (runtime.payslipsTableMissing) {
    syncPayslipsFromAppNotices();
  }
  if (runtime.travelBookingsTableMissing) {
    syncTravelFromAppNotices();
  }
  if (runtime.appSettingsTableMissing) {
    syncTimePhotoAccessFromAppNotices();
  }
  if (!runtime.batchLoading) {
    hooks.renderNotices();
    hooks.renderHome();
  }
  const visibleNew = newItems.filter((it: any) => !isHiddenSystemNotice(it));
  if (visibleNew.length && !isWithinSelfActionWindow()) {
    const first = visibleNew[0];
    const firstTitle = first.title || "Report";
    const cleanBody = stripTimeLogMeta(first.body);
    const alertTitle = /^[📄🟢🔴📅🌴📢💬🔔⚠️]/.test(firstTitle) ? firstTitle : "📄 " + firstTitle;
    if (isCurrentUserMentioned(`${firstTitle} ${cleanBody}`) && markMentionSeen("app:" + first.id)) {
      triggerMentionAlert("🔔 Mentioned: " + alertTitle, cleanBody);
      toast("🔔 Mentioned in notification: " + firstTitle);
    } else {
      triggerAlert(alertTitle, cleanBody);
    }
  } else {
    const recentMention = (state.appNotifications || []).find(
      (it: any) => !isHiddenSystemNotice(it) && !it.is_read && isRecentItem(it.created_at) && isCurrentUserMentioned(`${it.title} ${stripTimeLogMeta(it.body)}`)
    );
    if (recentMention && !isWithinSelfActionWindow() && markMentionSeen("app:" + recentMention.id)) {
      const cleanBody = stripTimeLogMeta(recentMention.body);
      triggerMentionAlert("🔔 You were mentioned: " + (recentMention.title || "Notification"), cleanBody);
      toast("🔔 Mentioned: " + (recentMention.title || "Notification"));
    }
  }
}

export async function loadApprovalNotifications(): Promise<void> {
  if (!state.userId) return;
  const { data, error } = await runtime.client
    .from("approval_notifications")
    .select("id,title,body,created_at,is_read")
    .eq("recipient_user_id", state.userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return;
  const previousIds = new Set(state.approvalNotifications.map(item => String(item.id)));
  const newItems = approvalNotificationsLoaded ? (data || []).filter((item: any) => !previousIds.has(String(item.id))) : [];
  state.approvalNotifications = data || [];
  approvalNotificationsLoaded = true;
  if (!runtime.batchLoading) {
    hooks.renderNotices();
    hooks.renderHome();
  }
  if (newItems.length && !isWithinSelfActionWindow()) {
    const first = newItems[0];
    const text = `${first.title || ""} ${first.body || ""}`;
    if (isCurrentUserMentioned(text) && markMentionSeen("appr:" + first.id)) {
      triggerMentionAlert("🔔 Mentioned: " + (first.title || "Notification"), first.body || "");
    } else {
      triggerAlert("🔔 " + (first.title || "Notification"), first.body || "");
    }
  } else {
    const recentMention = (state.approvalNotifications || []).find(
      (n: any) => !n.is_read && isRecentItem(n.created_at) && isCurrentUserMentioned(`${n.title || ""} ${n.body || ""}`)
    );
    if (recentMention && !isWithinSelfActionWindow() && markMentionSeen("appr:" + recentMention.id)) {
      triggerMentionAlert("🔔 " + (recentMention.title || "Notification"), recentMention.body || "");
    }
  }
}

function scheduleSignature(s: any): string {
  return [
    s?.title || "",
    s?.region || "",
    s?.scheduled_date || "",
    s?.time_in || "",
    s?.time_out || "",
    s?.priority || "",
    s?.notes || "",
  ].join("|");
}

function isScheduleMentionForMe(s: any): boolean {
  if (typeof hooks.isUserMentionedInSchedule === "function") {
    return !!hooks.isUserMentionedInSchedule(s);
  }
  return isCurrentUserMentioned(`${s?.title || ""} ${s?.notes || ""}`);
}

export async function loadSchedules(): Promise<void> {
  const { data, error } = await runtime.client
    .from("schedules")
    .select("id,title,region,scheduled_date,scheduled_time,time_in,time_out,priority,notes,created_by,created_at")
    .order("scheduled_date", { ascending: true });
  if (error) { setupError("Could not load schedules", error); return; }

  const prevMentionSigs = new Map<string, string>();
  (state.schedules || []).forEach((s: any) => {
    if (isScheduleMentionForMe(s)) {
      prevMentionSigs.set(String(s.id), scheduleSignature(s));
    }
  });

  state.schedules = data || [];
  const mentionedList = (state.schedules || []).filter(isScheduleMentionForMe);
  const changedMentioned = schedulesLoaded
    ? mentionedList.filter((s: any) => prevMentionSigs.get(String(s.id)) !== scheduleSignature(s))
    : [];
  schedulesLoaded = true;

  if (!runtime.batchLoading) {
    hooks.renderSchedules();
    hooks.renderNotices();
    hooks.renderUnits();
    hooks.renderHome();
    hooks.autoFillDtrFromSchedule?.();
    hooks.evaluateDailySiteGeofence?.();
  }
  hooks.checkShiftReminders?.();

  if (changedMentioned.length > 0 && !isWithinSelfActionWindow()) {
    const s = changedMentioned[0];
    const wasAlreadyMentioned = prevMentionSigs.has(String(s.id));
    const body = [
      s.title || "Schedule",
      s.scheduled_date ? fmtDay(s.scheduled_date) : "",
      s.time_in ? fmtTime12h(s.time_in) : "",
    ].filter(Boolean).join(" · ");
    const seenKey = `sched:${s.id}:${scheduleSignature(s)}`;
    markMentionSeen(seenKey);
    const alertTitle = wasAlreadyMentioned
      ? "📅 Scheduled Shift Updated"
      : "📅 You Are Mentioned in Schedule";
    triggerMentionAlert(alertTitle, body);
    toast(alertTitle + ": " + (s.title || ""));
  } else if (!isWithinSelfActionWindow()) {
    const recentMentionedSched = mentionedList.find((s: any) => isRecentItem(s.created_at));
    if (recentMentionedSched) {
      const seenKey = `sched:${recentMentionedSched.id}:${scheduleSignature(recentMentionedSched)}`;
      if (markMentionSeen(seenKey)) {
        const body = (recentMentionedSched.title || "Schedule") +
          (recentMentionedSched.scheduled_date ? " · " + fmtDay(recentMentionedSched.scheduled_date) : "");
        triggerMentionAlert("📅 You Are Mentioned in Schedule", body);
        toast("📅 Scheduled: " + (recentMentionedSched.title || ""));
      }
    }
  }
}

export async function loadDtrs(): Promise<void> {
  let rows: any[] | null = null;
  if (!runtime.dtrApprovedByColMissing && !runtime.dtrNightshiftColMissing) {
    const res = await runtime.client
      .from("dtr_entries")
      .select("id,user_id,work_date,location,job,time_in,time_out,overtime_approved,approved_by,nightshift_repair")
      .order("work_date", { ascending: true });
    if (!res.error) {
      rows = res.data || [];
    } else if (/nightshift_repair|approved_by|42703|PGRST204/i.test(String(res.error.message || "") + " " + String(res.error.code || ""))) {
      const msg = String(res.error.message || "");
      if (/nightshift_repair/i.test(msg)) runtime.dtrNightshiftColMissing = true;
      if (/approved_by/i.test(msg)) runtime.dtrApprovedByColMissing = true;
      if (!/nightshift_repair|approved_by/i.test(msg)) runtime.dtrNightshiftColMissing = true;
    } else {
      setupError("Could not load DTR", res.error);
      return;
    }
  }
  if (rows === null && !runtime.dtrApprovedByColMissing) {
    const res = await runtime.client
      .from("dtr_entries")
      .select("id,user_id,work_date,location,job,time_in,time_out,overtime_approved,approved_by")
      .order("work_date", { ascending: true });
    if (!res.error) {
      rows = res.data || [];
    } else if (/approved_by|42703|PGRST204/i.test(String(res.error.message || "") + " " + String(res.error.code || ""))) {
      runtime.dtrApprovedByColMissing = true;
    } else {
      setupError("Could not load DTR", res.error);
      return;
    }
  }
  if (rows === null) {
    const { data, error } = await runtime.client
      .from("dtr_entries")
      .select("id,user_id,work_date,location,job,time_in,time_out,overtime_approved")
      .order("work_date", { ascending: true });
    if (error) { setupError("Could not load DTR", error); return; }
    rows = data || [];
  }
  state.dtrs = rows || [];
  if (!runtime.batchLoading) {
    hooks.renderDtr();
    hooks.renderHome();
  }
}

function applyStoryRows(rows: any[]): void {
  const nowMs = Date.now();
  const active = (rows || []).filter((s: any) => !s.expires_at || new Date(s.expires_at).getTime() > nowMs);
  const prevIds = new Set((state.stories || []).map((s: any) => String(s.id)));
  const incoming = storiesLoaded
    ? active.filter((s: any) => !prevIds.has(String(s.id)) && String(s.user_id) !== String(state.userId))
    : [];
  state.stories = active;
  storiesLoaded = true;
  if (!runtime.batchLoading) hooks.renderChatList?.();
  if (incoming.length > 0 && !isWithinSelfActionWindow()) {
    const s = incoming[0];
    triggerAlert("✨ New My Day Story", (s.sender_name || profileName(s.user_id)) + " shared a story", [180, 90, 180]);
  }
}

function syncStoriesFromAppNotices(): void {
  const rows = (state.appNotifications || [])
    .map((n: any) => parseStoryFromAppNotice(n))
    .filter(Boolean);
  applyStoryRows(rows);
}

export async function loadStories(): Promise<void> {
  if (!state.userId) return;
  if (!runtime.storiesTableMissing) {
    const { data, error } = await runtime.client
      .from("stories")
      .select("id,user_id,sender_name,caption,media_url,media_type,bg_style,expires_at,created_at")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(120);
    if (!error) {
      runtime.storiesTableMissing = false;
      applyStoryRows(data || []);
      return;
    }
    if (!isMissingTableError(error)) {
      console.warn("Could not load stories:", error?.message || error);
      return;
    }
    runtime.storiesTableMissing = true;
  }
  if (!appNotificationsLoaded) {
    await loadAppNotifications();
  } else {
    syncStoriesFromAppNotices();
  }
}

function applyTimeLogRows(rows: any[]): void {
  const prevIds = new Set((state.dtrTimeLogs || []).map((r: any) => String(r.id)));
  const incoming = dtrTimeLogsLoaded
    ? rows.filter((r: any) => !prevIds.has(String(r.id)) && String(r.user_id) !== String(state.userId))
    : [];
  state.dtrTimeLogs = rows;
  dtrTimeLogsLoaded = true;
  if (!runtime.batchLoading) {
    hooks.renderTimeLog?.();
    hooks.renderTimePicsGallery?.();
    hooks.renderHome?.();
  }
  if (incoming.length > 0 && !isWithinSelfActionWindow()) {
    const r = incoming[0];
    const lbl = r.mode === "time_out" ? "Time Out" : "Time In";
    const who = r.sender_name || profileName(r.user_id);
    const when = r.time_12 || r.time_24 ? " (" + (r.time_12 || fmtTime12h(r.time_24)) + ")" : "";
    const where = r.location ? " · " + r.location : "";
    const msg = who + " uploaded " + lbl + when + where;
    triggerAlert((r.mode === "time_out" ? "🔴 " : "🟢 ") + lbl + " Uploaded", msg, [200, 100, 200]);
    toast((r.mode === "time_out" ? "🔴 " : "🟢 ") + msg);
  }
}

function syncTimeLogsFromAppNotices(): void {
  const rows = (state.appNotifications || [])
    .map((n: any) => parseTimeLogFromAppNotice(n))
    .filter(Boolean);
  applyTimeLogRows(rows);
}

function applyAllowedTimePhotoReps(repIds: string[]): void {
  const normalized = [...new Set((repIds || []).map(x => String(x || "").trim()).filter(Boolean))];
  runtime.allowedTimePhotoRepIds = normalized;
  try { localStorage.setItem("eesi-time-pic-reps", JSON.stringify(normalized)); } catch {}
  if (!runtime.batchLoading) {
    hooks.updateAccess?.();
    hooks.renderTimePicsGallery?.();
  }
}

function syncTimePhotoAccessFromAppNotices(): void {
  const notices = (state.appNotifications || [])
    .filter((n: any) => isTimePicAccessNotice(n))
    .map((n: any) => parseTimePicAccessFromAppNotice(n))
    .filter(Boolean) as Array<{ rep_ids: string[]; updated_at: string }>;
  if (!notices.length) return;
  notices.sort((a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime());
  applyAllowedTimePhotoReps(notices[0].rep_ids);
}

export async function loadTimePhotoAccessSetting(): Promise<void> {
  if (!state.userId) return;
  if (!runtime.appSettingsTableMissing) {
    const { data, error } = await runtime.client
      .from("app_settings")
      .select("key,value,updated_at")
      .eq("key", "time_photo_rep_access")
      .maybeSingle();
    if (!error) {
      runtime.appSettingsTableMissing = false;
      const list = Array.isArray(data?.value?.rep_ids) ? data.value.rep_ids : [];
      applyAllowedTimePhotoReps(list);
      return;
    }
    if (!isMissingTableError(error)) {
      console.warn("Could not load app_settings:", error?.message || error);
      return;
    }
    runtime.appSettingsTableMissing = true;
  }
  if (!appNotificationsLoaded) {
    await loadAppNotifications();
  } else {
    syncTimePhotoAccessFromAppNotices();
  }
  try {
    const cached = JSON.parse(localStorage.getItem("eesi-time-pic-reps") || "null");
    if (Array.isArray(cached) && runtime.allowedTimePhotoRepIds.length === 0) {
      applyAllowedTimePhotoReps(cached);
    }
  } catch {}
}

export async function loadTimeLogs(): Promise<void> {
  if (!state.userId) return;
  if (!runtime.dtrTimeLogsTableMissing) {
    const { data, error } = await runtime.client
      .from("dtr_time_logs")
      .select("id,user_id,sender_name,mode,work_date,time_24,time_12,location,unit,note,ai_summary,image_url,dtr_entry_id,created_at")
      .order("created_at", { ascending: false })
      .limit(250);
    if (!error) {
      runtime.dtrTimeLogsTableMissing = false;
      applyTimeLogRows(data || []);
      return;
    }
    if (!isMissingTableError(error)) {
      console.warn("Could not load time logs:", error?.message || error);
      return;
    }
    runtime.dtrTimeLogsTableMissing = true;
  }
  if (!appNotificationsLoaded) {
    await loadAppNotifications();
  } else {
    syncTimeLogsFromAppNotices();
  }
}

export function getLocalPayslipsKey(): string {
  return "eesi-payslips:" + (state.userId || "anon");
}

function readLocalPayslips(): any[] {
  try {
    const raw = localStorage.getItem(getLocalPayslipsKey());
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function applyPayslipRows(remoteRows: any[]): void {
  const seen = new Set<string>();
  const merged: any[] = [];
  const push = (r: any) => {
    if (!r || !r.id) return;
    if (!isManager() && String(r.user_id) !== String(state.userId)) return;
    const key = String(r.id);
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(r);
  };
  (remoteRows || []).forEach(push);
  readLocalPayslips().forEach(push);
  merged.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  state.payslips = merged;
  if (!runtime.batchLoading) hooks.renderPayroll?.();
}

function syncPayslipsFromAppNotices(): void {
  const rows = (state.appNotifications || [])
    .map((n: any) => parsePayslipFromAppNotice(n))
    .filter(Boolean);
  applyPayslipRows(rows);
}

export async function loadPayslips(): Promise<void> {
  if (!state.userId) return;
  if (!runtime.payslipsTableMissing) {
    const runQuery = async (cols: string) => {
      const q = runtime.client
        .from("payslips")
        .select(cols)
        .order("created_at", { ascending: false })
        .limit(200);
      return isManager() ? q : q.eq("user_id", state.userId);
    };
    const fullCols = "id,user_id,employee_name,period_start,period_end,dtr_cutoff_start,dtr_cutoff_end,basic_pay,overtime_hours,overtime_amount,night_diff_hours,night_diff_amount,allowance,sss,philhealth,pagibig,cash_advance,absent,abuloy,total_earnings,total_deductions,net_pay,created_by,created_at";
    const legacyCols = "id,user_id,employee_name,period_start,period_end,basic_pay,overtime_hours,overtime_amount,night_diff_hours,night_diff_amount,allowance,sss,philhealth,pagibig,cash_advance,absent,abuloy,total_earnings,total_deductions,net_pay,created_by,created_at";
    let { data, error } = await runQuery(fullCols);
    if (error && /dtr_cutoff_start|dtr_cutoff_end|42703|schema cache/i.test(String(error.message || ""))) {
      const retry = await runQuery(legacyCols);
      data = retry.data;
      error = retry.error;
    }
    if (!error) {
      runtime.payslipsTableMissing = false;
      applyPayslipRows(data || []);
      return;
    }
    if (!isMissingTableError(error)) {
      console.warn("Could not load payslips:", error?.message || error);
      applyPayslipRows([]);
      return;
    }
    runtime.payslipsTableMissing = true;
  }
  if (!appNotificationsLoaded) {
    await loadAppNotifications();
  } else {
    syncPayslipsFromAppNotices();
  }
}

export function getLocalDeductionPresetsKey(): string {
  return "eesi-deduction-presets:" + (state.userId || "anon");
}

function readLocalDeductionPresets(): Record<string, any> {
  try {
    const raw = localStorage.getItem(getLocalDeductionPresetsKey());
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalDeductionPresets(map: Record<string, any>): void {
  try {
    localStorage.setItem(getLocalDeductionPresetsKey(), JSON.stringify(map || {}));
  } catch {}
}

function normalizePresetRecord(raw: any, fallbackUid = ""): any {
  const uid = String(raw?.user_id || fallbackUid || "").trim();
  const cleanNum = (v: any) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round((n + Number.EPSILON) * 100) / 100 : 0;
  };
  return {
    user_id: uid,
    sss: cleanNum(raw?.sss),
    philhealth: cleanNum(raw?.philhealth),
    pagibig: cleanNum(raw?.pagibig),
    cash_advance: cleanNum(raw?.cash_advance),
    absent: cleanNum(raw?.absent),
    abuloy: cleanNum(raw?.abuloy),
    updated_by: raw?.updated_by || null,
    updated_at: raw?.updated_at || new Date().toISOString(),
  };
}

export function saveLocalDeductionPreset(preset: any): void {
  const uid = String(preset?.user_id || "").trim();
  if (!uid) return;
  const clean = normalizePresetRecord(preset, uid);
  state.deductionPresets = { ...(state.deductionPresets || {}), [uid]: clean };
  const localMap = readLocalDeductionPresets();
  localMap[uid] = clean;
  writeLocalDeductionPresets(localMap);
}

export async function loadPayrollDeductionPresets(): Promise<void> {
  if (!state.userId) return;
  const localMap = readLocalDeductionPresets();
  const merged: Record<string, any> = {};
  Object.keys(localMap).forEach(k => {
    if (localMap[k]) merged[k] = normalizePresetRecord(localMap[k], k);
  });

  if (!runtime.deductionPresetsTableMissing && runtime.client && navigator.onLine) {
    try {
      let q = runtime.client
        .from("payroll_deduction_presets")
        .select("user_id,sss,philhealth,pagibig,cash_advance,absent,abuloy,updated_by,updated_at")
        .limit(500);
      if (!isManager()) q = q.eq("user_id", state.userId);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        runtime.deductionPresetsTableMissing = false;
        data.forEach((row: any) => {
          const uid = String(row?.user_id || "").trim();
          if (!uid) return;
          const remoteClean = normalizePresetRecord(row, uid);
          const localClean = merged[uid];
          const remoteTs = remoteClean.updated_at ? new Date(remoteClean.updated_at).getTime() : 0;
          const localTs = localClean?.updated_at ? new Date(localClean.updated_at).getTime() : 0;
          if (!localClean || remoteTs >= localTs) {
            merged[uid] = remoteClean;
          }
        });
      } else if (error && isMissingTableError(error)) {
        runtime.deductionPresetsTableMissing = true;
      } else if (error && !isTransientNetworkError(error)) {
        console.warn("Could not load payroll_deduction_presets:", error?.message || error);
      }
    } catch (err: any) {
      if (!isTransientNetworkError(err)) {
        console.warn("Could not load payroll_deduction_presets:", err?.message || err);
      }
    }
  }

  state.deductionPresets = merged;
  writeLocalDeductionPresets(merged);
  if (!runtime.batchLoading) hooks.onDeductionPresetsLoaded?.();
}

export async function upsertPayrollDeductionPreset(preset: any): Promise<void> {
  const uid = String(preset?.user_id || "").trim();
  if (!uid) return;
  const clean = normalizePresetRecord({ ...preset, updated_by: state.userId, updated_at: new Date().toISOString() }, uid);
  saveLocalDeductionPreset(clean);

  if (!state.userId || runtime.deductionPresetsTableMissing || !runtime.client || !navigator.onLine) return;
  try {
    const { data, error } = await runtime.client.rpc("upsert_payroll_deduction_preset", {
      p_user_id: uid,
      p_sss: clean.sss,
      p_philhealth: clean.philhealth,
      p_pagibig: clean.pagibig,
      p_cash_advance: clean.cash_advance,
      p_absent: clean.absent,
      p_abuloy: clean.abuloy,
    });
    if (!error && data) {
      saveLocalDeductionPreset(data);
      return;
    }
    if (error && isMissingTableError(error)) {
      // Fallback to direct table upsert in case RPC isn't created yet
      const up = await runtime.client
        .from("payroll_deduction_presets")
        .upsert(clean, { onConflict: "user_id" })
        .select("user_id,sss,philhealth,pagibig,cash_advance,absent,abuloy,updated_by,updated_at")
        .maybeSingle();
      if (up.error && isMissingTableError(up.error)) {
        runtime.deductionPresetsTableMissing = true;
      } else if (!up.error && up.data) {
        saveLocalDeductionPreset(up.data);
      }
    }
  } catch (err: any) {
    if (!isTransientNetworkError(err)) {
      console.warn("Could not save payroll_deduction_presets:", err?.message || err);
    }
  }
}

export function getLocalTravelBookingsKey(): string {
  return "eesi-travel-bookings:" + (state.userId || "anon");
}

function applyTravelBookingRows(rows: any[]): void {
  let localRows: any[] = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(getLocalTravelBookingsKey()) || "[]");
    if (Array.isArray(parsed)) localRows = parsed;
  } catch {}
  const merged = [...(rows || [])];
  localRows.forEach(lr => {
    if (!lr || !lr.id) return;
    if (!merged.some(r => String(r.id) === String(lr.id))) merged.push(lr);
  });
  merged.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  state.travelBookings = merged;
  if (!runtime.batchLoading && runtime.currentPage === "travel") {
    hooks.renderTravel?.();
  }
}

function syncTravelFromAppNotices(): void {
  const rows = (state.appNotifications || [])
    .map((n: any) => parseTravelFromAppNotice(n))
    .filter(Boolean);
  applyTravelBookingRows(rows);
}

export async function loadTravelBookings(): Promise<void> {
  if (!state.userId) return;
  if (!runtime.travelBookingsTableMissing) {
    const { data, error } = await runtime.client
      .from("travel_bookings")
      .select("id,user_id,passenger_name,travel_mode,carrier,origin_code,origin_name,destination_code,destination_name,departure_date,return_date,departure_time_12,arrival_time_12,cabin_class,passengers,estimated_fare,booking_reference,booking_url,notes,status,created_at,updated_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (!error) {
      runtime.travelBookingsTableMissing = false;
      applyTravelBookingRows(data || []);
      return;
    }
    if (!isMissingTableError(error)) {
      console.warn("Could not load travel_bookings:", error?.message || error);
      applyTravelBookingRows([]);
      return;
    }
    runtime.travelBookingsTableMissing = true;
  }
  if (!appNotificationsLoaded) {
    await loadAppNotifications();
  } else {
    syncTravelFromAppNotices();
  }
}

export async function loadNotes(): Promise<void> {
  const { data, error } = await runtime.client
    .from("notes")
    .select("id,user_id,title,body,created_at")
    .order("created_at", { ascending: false });
  if (error) { setupError("Could not load notes", error); return; }
  state.notes = data || [];
  if (!runtime.batchLoading) hooks.renderNotes();
}

export async function loadRecs(): Promise<void> {
  const { data, error } = await runtime.client
    .from("recommendations")
    .select("id,user_id,condition,part,reason,site,location:specific_location,created_at,recommendation_comments(id,user_id,comment,created_at)")
    .order("created_at", { ascending: false });
  if (error) { setupError("Could not load recommendations", error); return; }
  state.recs = data || [];
  if (!runtime.batchLoading) {
    hooks.renderRecs();
    hooks.renderUnits();
  }
  if (!isWithinSelfActionWindow()) {
    const mentionedRec = state.recs.find(
      (r: any) =>
        String(r.user_id) !== String(state.userId) &&
        isRecentItem(r.created_at) &&
        isCurrentUserMentioned(`${r.part || ""} ${r.reason || ""} ${r.site || ""}`)
    );
    if (mentionedRec && markMentionSeen("rec:" + mentionedRec.id)) {
      triggerMentionAlert(
        "📌 Mentioned in Recommendation",
        `${mentionedRec.part || "Item"} (${mentionedRec.site || "Site"})`
      );
      toast("📌 Mentioned in recommendation: " + (mentionedRec.part || ""));
    }
  }
}

export async function loadAnnouncements(): Promise<void> {
  const { data, error } = await runtime.client
    .from("announcements")
    .select("id,title,body,author_id,author_name,created_at")
    .order("created_at", { ascending: false });
  if (error) { setupError("Could not load announcements", error); return; }
  const previousIds = new Set(state.announcements.map(item => String(item.id)));
  const newAnnouncements = announcementsLoaded ? (data || []).filter((item: any) => !previousIds.has(String(item.id))) : [];
  state.announcements = data || [];
  announcementsLoaded = true;
  if (!runtime.batchLoading) {
    hooks.renderAnnouncements();
    hooks.renderNotices();
    hooks.renderHome();
  }
  if (newAnnouncements.length > 0 && !isWithinSelfActionWindow()) {
    const first = newAnnouncements[0];
    const mentionTxt = `${first.title || ""} ${first.body || ""}`;
    if (String(first.author_id) !== String(state.userId) && isCurrentUserMentioned(mentionTxt)) {
      markMentionSeen("ann:" + first.id);
      triggerMentionAlert("📢 Mentioned in Announcement", (first.title || "") + ": " + (first.body || ""));
      toast("🔔 Mentioned in Announcement: " + (first.title || ""));
    } else {
      triggerAlert("📢 New Announcement", (first.title || "") + ": " + (first.body || ""), [300, 100, 300, 100, 300]);
      toast("📢 New Announcement: " + (first.title || ""));
    }
    hooks.updateAnnouncementTicker();
  } else if (!isWithinSelfActionWindow()) {
    const recentMentionedAnn = state.announcements.find(
      (a: any) =>
        String(a.author_id) !== String(state.userId) &&
        isRecentItem(a.created_at) &&
        isCurrentUserMentioned(`${a.title || ""} ${a.body || ""}`)
    );
    if (recentMentionedAnn && markMentionSeen("ann:" + recentMentionedAnn.id)) {
      triggerMentionAlert("📢 Mentioned in Announcement", (recentMentionedAnn.title || "") + ": " + (recentMentionedAnn.body || ""));
      toast("🔔 Mentioned in Announcement: " + (recentMentionedAnn.title || ""));
    }
  }
}

export async function loadPending(): Promise<void> {
  if (!isManager()) { state.pending = []; hooks.renderPending(); return; }
  const { data, error } = await runtime.client
    .from("registration_requests")
    .select("id,user_id,full_name,email,requested_role,status,created_at,id_no,address,team,phone,area")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) { setupError("Could not load pending registrations", error); return; }
  state.pending = data || [];
  if (!runtime.batchLoading) {
    hooks.renderPending();
    hooks.renderNotices();
    hooks.renderHome();
  }
}

export async function loadPreviews(): Promise<void> {
  const ids = state.threads.map(t => t.id);
  state.previews = {};
  if (!ids.length) return;
  const { data, error } = await runtime.client
    .from("messages")
    .select("id,thread_id,user_id,sender_name,body,attachment_name,attachment_type,created_at,deleted_at")
    .in("thread_id", ids)
    .order("created_at", { ascending: false })
    .limit(400);
  if (error) return;
  const hiddenForMe = getDeletedForMeSet();
  (data || []).forEach((m: any) => {
    if (hiddenForMe.has(String(m.id))) return;
    const key = String(m.thread_id);
    if (!state.previews[key]) state.previews[key] = m;
  });
}

export async function loadRecentChatNotices(): Promise<void> {
  if (!state.userId) return;
  const ids = state.threads.map(t => t.id);
  if (!ids.length) { state.recentChatNotices = []; return; }
  const { data, error } = await runtime.client
    .from("messages")
    .select("id,thread_id,user_id,sender_name,body,attachment_name,attachment_type,created_at")
    .in("thread_id", ids)
    .neq("user_id", state.userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(40);
  if (error) return;
  state.recentChatNotices = data || [];
  if (!runtime.batchLoading) {
    hooks.renderNotices();
    hooks.renderHome();
  }
}

export async function loadBlockedUsers(): Promise<void> {
  if (!state.userId) return;
  const { data } = await runtime.client.from("user_blocks").select("blocked_id").eq("blocker_id", state.userId);
  state.blockedUsers = (data || []).map((row: any) => row.blocked_id);
}

export async function loadThreads(): Promise<void> {
  if (!state.userId) return;
  const { data, error } = await runtime.client
    .from("threads")
    .select("id,kind,title,created_at,thread_members(user_id,last_read_at)")
    .order("created_at", { ascending: false });
  if (error) return;
  state.threads = data || [];
  if (state.activeThread && !state.threads.some(t => String(t.id) === String(state.activeThread))) hooks.closeChat();
  await loadPreviews();
  if (!runtime.batchLoading) hooks.renderChatList();
}

let unreadInFlightPromise: Promise<void> | null = null;

async function fetchUnreadBatchWithRetry(batchIds: any[], minIso: string): Promise<{ data: any[] | null; error: any }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await runtime.client
        .from("messages")
        .select("id,thread_id,user_id,created_at")
        .in("thread_id", batchIds)
        .is("deleted_at", null)
        .gt("created_at", minIso)
        .limit(1000);
      if (!res?.error || !isTransientNetworkError(res.error) || attempt === 1) {
        return { data: res?.data || null, error: res?.error || null };
      }
    } catch (err: any) {
      if (!isTransientNetworkError(err) || attempt === 1) {
        return { data: null, error: err };
      }
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return { data: null, error: { message: "Offline" } };
    }
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  return { data: null, error: null };
}

export async function loadUnread(): Promise<void> {
  if (!state.userId || !runtime.client) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  if (unreadInFlightPromise) return unreadInFlightPromise;

  unreadInFlightPromise = (async () => {
    const ids = Array.from(new Set((state.threads || []).map(t => t?.id).filter(Boolean)));
    if (!ids.length) {
      state.unread = {};
      if (!runtime.batchLoading) { hooks.renderHome(); hooks.renderNotices(); }
      return;
    }

    const lastRead: Record<string, string> = {};
    let minIso = "1970-01-01T00:00:00Z";
    let minMs = Infinity;
    state.threads.forEach(t => {
      if (!t?.id) return;
      const me = (t.thread_members || []).find((m: any) => String(m.user_id) === String(state.userId));
      const at = me?.last_read_at || "1970-01-01T00:00:00Z";
      lastRead[String(t.id)] = at;
      const parsed = Date.parse(at);
      if (Number.isFinite(parsed) && parsed < minMs) {
        minMs = parsed;
        minIso = at;
      }
    });

    const rows: any[] = [];
    for (let i = 0; i < ids.length; i += 40) {
      const batch = ids.slice(i, i + 40);
      const { data, error } = await fetchUnreadBatchWithRetry(batch, minIso);
      if (error) {
        setupError("Could not load unread counts", error);
        return;
      }
      if (data?.length) rows.push(...data);
    }

    const counts: Record<string, number> = {};
    rows.forEach((m: any) => {
      if (String(m.user_id) === String(state.userId)) return;
      const tid = String(m.thread_id);
      if (new Date(m.created_at) > new Date(lastRead[tid] || 0)) {
        counts[tid] = (counts[tid] || 0) + 1;
      }
    });
    state.unread = counts;
    if (!runtime.batchLoading) {
      hooks.renderHome();
      hooks.renderNotices();
      hooks.renderChatList();
    }
  })().finally(() => {
    unreadInFlightPromise = null;
  });

  return unreadInFlightPromise;
}

export async function loadMessages(threadId: string): Promise<void> {
  const { data, error } = await runtime.client
    .from("messages")
    .select("id,thread_id,user_id,sender_name,body,attachment_url,attachment_name,attachment_type,created_at,deleted_at,is_pinned,message_reactions(emoji,user_id),edited_at,reply_to_id")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true })
    .limit(300);
  if (String(state.activeThread) !== String(threadId)) return;
  if (error) { toast("Could not load messages: " + error.message); return; }
  state.messages = data || [];
  if (runtime.editingMessageId && !state.messages.some(m => String(m.id) === String(runtime.editingMessageId) && !m.deleted_at)) {
    runtime.editingMessageId = null;
    setVal("messageText", "");
    hooks.updateSendBtn();
  }
  if (runtime.replyingToMsg && !state.messages.some(m => String(m.id) === String(runtime.replyingToMsg.id) && !m.deleted_at)) {
    hooks.cancelReply();
  }
  hooks.renderMessages();
  if (state.messages.some(m => String(m.user_id) !== String(state.userId))) {
    await runtime.client.rpc("mark_thread_messages_delivered", { p_thread_id: threadId });
  }
}

/* ==================== LIVE SYNC ==================== */
let realtimeChannel: any = null;
let presenceChannel: any = null;
let retryTimer: any = null;
const timers: Record<string, any> = {};
let lastOnlineKey = "";
let liveRetryDelay = 15000;

export function onlineIds(): Set<string> {
  const ids = new Set<string>();
  Object.values(state.presence).forEach((metas: any) =>
    (metas || []).forEach((m: any) => { if (m.user_id) ids.add(String(m.user_id)); })
  );
  if (state.booted && state.userId) {
    ids.add(String(state.userId));
  }
  return ids;
}

export async function refreshOwnRole(): Promise<void> {
  if (!state.userId) return;
  const { data, error } = await runtime.client
    .from("user_roles")
    .select("app_role,approval_status")
    .eq("user_id", state.userId)
    .maybeSingle();
  if (error) return;
  if (!data || data.approval_status !== "approved") {
    await runtime.client.auth.signOut();
    hooks.showAuth("Your account access changed. Contact an administrator.");
    return;
  }
  if (data.app_role !== state.role) {
    state.role = data.app_role;
    const rl = $("roleLabel");
    if (rl) rl.textContent = roleLabel(state.role);
    hooks.updateAccess();
    hooks.renderAll();
    loadRoles();
  }
}

export async function handleIncomingMessage(): Promise<void> {
  if (!state.userId) return;
  const previousUnread = { ...state.unread };
  const thread = state.activeThread;
  const previousChatIds = new Set(state.recentChatNotices.map(m => String(m.id)));
  await loadPreviews();
  await loadThreads();
  await loadRecentChatNotices();
  let activeIncoming: any[] = [];
  if (thread) {
    const { data, error } = await runtime.client
      .from("messages")
      .select("id,thread_id,user_id,sender_name,body,attachment_url,attachment_name,attachment_type,created_at,deleted_at,is_pinned,edited_at,reply_to_id,message_reactions(emoji,user_id)")
      .eq("thread_id", thread)
      .order("created_at", { ascending: true })
      .limit(300);
    if (!error && String(state.activeThread) === String(thread)) {
      const previousIds = new Set(state.messages.map(m => String(m.id)));
      activeIncoming = (data || []).filter((m: any) => String(m.user_id) !== String(state.userId) && !previousIds.has(String(m.id)));
      state.messages = data || [];
      hooks.renderMessages();
      hooks.markThreadRead?.(thread);
    }
  }
  await loadUnread();
  const newChatNotice = state.recentChatNotices.find(m => !previousChatIds.has(String(m.id)));
  const unreadIncreased = Object.keys(state.unread).some(
    id => String(id) !== String(state.activeThread) && !hooks.isMuted(id) && (state.unread[id] || 0) > (previousUnread[id] || 0)
  );
  const activeNewUnmuted = !!state.activeThread && !hooks.isMuted(state.activeThread) && activeIncoming.length > 0;
  if ((unreadIncreased || activeNewUnmuted || !!newChatNotice) && !isWithinSelfActionWindow()) {
    const isMutedThread = newChatNotice && hooks.isMuted(String(newChatNotice.thread_id));
    if (!isMutedThread) {
      const bodyText = newChatNotice
        ? (newChatNotice.sender_name || "Member") + ": " + (newChatNotice.body || "Attachment")
        : "You have unread message(s).";
      triggerAlert("💬 New Chat Message", bodyText, [200, 100, 200]);
    }
  }
  hooks.renderChatList();
}

const RELOADERS: Record<string, () => Promise<any> | any> = {
  message_reactions: () => { if (state.activeThread) return loadMessages(state.activeThread); },
  profiles: () => loadProfiles(),
  user_roles: () => refreshOwnRole(),
  sites: () => loadSites(),
  site_units: () => loadUnits(),
  schedules: () => loadSchedules(),
  dtr_entries: () => loadDtrs(),
  dtr_time_logs: () => loadTimeLogs(),
  notes: () => loadNotes(),
  announcements: () => loadAnnouncements(),
  recommendations: () => loadRecs(),
  recommendation_comments: () => loadRecs(),
  registration_requests: () => loadPending(),
  threads: () => loadThreads(),
  thread_members: () => loadThreads().then(() => { if (state.activeThread) hooks.renderMessages(); }),
  messages: () => handleIncomingMessage(),
  app_notifications: () => loadAppNotifications(),
  service_delivery_reports: () => loadReports(),
  pms_checklist_records: () => loadPmsRecords(),
  leave_requests: () => loadLeaveRequests(),
  approval_notifications: () => loadApprovalNotifications(),
  notification_dismissals: () => loadNotificationDismissals(),
  user_blocks: () => loadBlockedUsers(),
  stories: () => loadStories(),
  payslips: () => loadPayslips(),
  payroll_deduction_presets: () => loadPayrollDeductionPresets(),
  travel_bookings: () => loadTravelBookings(),
  app_settings: () => loadTimePhotoAccessSetting(),
  employee_locations: () => { if (isManager()) return loadLiveMap(); },
};
const LIVE_TABLES = Object.keys(RELOADERS);

function queueReload(table: string): void {
  clearTimeout(timers[table]);
  timers[table] = setTimeout(async () => {
    delete timers[table];
    if (!state.userId) return;
    const fn = RELOADERS[table];
    if (fn) await fn();
    if (table !== "messages") {
      hooks.renderHome();
      hooks.renderNotices();
      if (runtime.currentPage === "admin" && (table === "profiles" || table === "user_roles" || table === "registration_requests")) {
        hooks.renderAdmin();
      }
    }
    if (!isWithinSelfActionWindow()) {
      if (table === "recommendations" || table === "recommendation_comments") {
        triggerAlert("📌 New Recommendation", "A new recommendation or comment was added.", [200, 100, 200]);
      } else if (table === "registration_requests" && isManager()) {
        triggerAlert("⏳ Pending Registration", "A new user is waiting for approval.", [200, 100, 200]);
      }
    }
  }, 80);
}

export function stopLocationWatch(): void {
  if (runtime.locationWatchId != null && navigator.geolocation) {
    try { navigator.geolocation.clearWatch(runtime.locationWatchId); } catch {}
    runtime.locationWatchId = null;
  }
  if (locationCoarseWatchId != null && navigator.geolocation) {
    try { navigator.geolocation.clearWatch(locationCoarseWatchId); } catch {}
    locationCoarseWatchId = null;
  }
  if (locationHeartbeatTimer) {
    clearInterval(locationHeartbeatTimer);
    locationHeartbeatTimer = null;
  }
}

export function teardownLive(stopGps = false): void {
  Object.keys(timers).forEach(t => { clearTimeout(timers[t]); delete timers[t]; });
  clearTimeout(retryTimer);
  retryTimer = null;
  lastOnlineKey = "";
  if (stopGps) {
    stopLocationWatch();
  }
  if (realtimeChannel && runtime.client) { runtime.client.removeChannel(realtimeChannel); realtimeChannel = null; }
  if (presenceChannel && runtime.client) { runtime.client.removeChannel(presenceChannel); presenceChannel = null; }
  hooks.endActiveCall();
  hooks.hideIncoming();
  hooks.stopCallListener();
  hooks.clearTyping();
  state.presence = {};
  setLive(false);
}

export function startLive(): void {
  teardownLive(false);
  if (!state.userId || !runtime.client) return;
  const channel = runtime.client.channel("eesi-db-" + state.userId);
  LIVE_TABLES.forEach(table => channel.on("postgres_changes", { event: "*", schema: "public", table }, () => queueReload(table)));
  channel.subscribe((status: string) => {
    if (status === "SUBSCRIBED") {
      liveRetryDelay = 15000;
      setLive(true);
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      setLive(false);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => { if (state.userId) startLive(); }, liveRetryDelay);
      liveRetryDelay = Math.min(60000, liveRetryDelay * 2);
    } else if (status === "CLOSED") {
      setLive(false);
    }
  });
  realtimeChannel = channel;

  const presence = runtime.client.channel("eesi-presence", { config: { presence: { key: state.userId } } });
  presence.on("presence", { event: "sync" }, () => {
    state.presence = presence.presenceState();
    const key = [...onlineIds()].sort().join(",");
    if (key === lastOnlineKey) return;
    lastOnlineKey = key;
    hooks.renderHome();
    if (runtime.currentPage === "online") hooks.renderOnline();
    else if (runtime.currentPage === "members") hooks.renderMembers();
    else if (runtime.currentPage === "chat") hooks.renderChatList();
    else if (runtime.currentPage === "live-map") hooks.renderLiveOnlineMembers?.();
  });
  presence.subscribe(async (status: string) => {
    if (status === "SUBSCRIBED") {
      await presence.track({
        user_id: state.userId,
        name: state.profile?.full_name || state.email,
        online_at: new Date().toISOString(),
      });
    }
  });
  presenceChannel = presence;
  hooks.startCallListener();
  startEmployeeLocationSharing();
}

export async function reloadEverything(): Promise<void> {
  if (!state.userId) return;
  runtime.batchLoading++;
  try {
    await Promise.all([
      loadProfiles(),
      loadRoles(),
      loadSites(),
      loadUnits(),
      loadSchedules(),
      loadDtrs(),
      loadTimeLogs(),
      loadNotes(),
      loadRecs(),
      loadAnnouncements(),
      loadPending(),
      loadThreads(),
      loadLeaveRequests(),
      loadReports(),
      loadPmsRecords(),
      loadStories(),
      loadPayslips(),
      loadPayrollDeductionPresets(),
      loadTravelBookings(),
    ]);
    await Promise.all([
      loadUnread(),
      loadRecentChatNotices(),
    ]);
  } finally {
    runtime.batchLoading = Math.max(0, runtime.batchLoading - 1);
  }
  hooks.renderAssigneesPicker();
  hooks.renderReportSites();
  hooks.autoFillDtrFromSchedule?.();
  hooks.renderAll();
  if (state.activeThread) await loadMessages(state.activeThread);
}

/* ==================== LIVE MAP & ALWAYS-ON GPS LOCATION SHARING ==================== */
const GPS_REFRESH_INTERVAL_MS = 8000;
let locationHeartbeatTimer: any = null;
let locationCoarseWatchId: number | null = null;
let lastLocationUploadAt = 0;
let lastUploadedAcc = Number.POSITIVE_INFINITY;
let lastKnownCoords: { lat: number; lng: number; acc: number; updatedAt: number } | null = null;
let locationLifecycleBound = false;
let locationUploadInFlight = false;
let lastGestureRetryAt = 0;
let lastGeoErrorCode: number | null = null;

function setGpsUiStatus(text: string): void {
  ["locationStatus", "liveMapMyGpsStatus"].forEach(id => {
    const el = $(id);
    if (!el) return;
    if (el.classList.contains("hidden")) el.classList.remove("hidden");
    if (el.textContent !== text) el.textContent = text;
    if (/allow|blocked|waiting|retry/i.test(text)) {
      el.style.cursor = "pointer";
      el.onclick = () => { void refreshOwnGpsNow(); };
    } else {
      el.style.cursor = "";
      el.onclick = null;
    }
  });
}

function mergeOwnLocationLocally(lat: number, lng: number, updatedAt: string): void {
  if (!state.userId) return;
  const uid = String(state.userId);
  const idx = liveAllLocationRows.findIndex((r: any) => String(r.user_id) === uid);
  const row = { user_id: uid, latitude: lat, longitude: lng, updated_at: updatedAt };
  if (idx >= 0) liveAllLocationRows[idx] = row;
  else liveAllLocationRows.push(row);
  if (runtime.currentPage === "live-map" && isManager()) {
    renderLiveOnlineMembersList();
    if (!liveBusy) void loadLiveMap();
  }
}

function recordLocalPosition(pos: GeolocationPosition): void {
  const lat = pos.coords.latitude;
  const lng = pos.coords.longitude;
  const acc = Math.round(pos.coords.accuracy || 0);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  lastGeoErrorCode = null;
  const now = Date.now();
  // Prefer significantly more accurate recent fixes unless older than 20s
  if (
    lastKnownCoords &&
    now - lastKnownCoords.updatedAt < 20000 &&
    acc > Math.max(250, lastKnownCoords.acc * 2.5)
  ) {
    return;
  }
  lastKnownCoords = { lat, lng, acc, updatedAt: now };

  setGpsUiStatus("⚡ Live GPS: " + lat.toFixed(5) + ", " + lng.toFixed(5) + (acc ? " (±" + acc + " m)" : "") + " · Real-time");
  notifyWeatherOfGpsUpdate(lat, lng, acc);
  hooks.evaluateDailySiteGeofence?.();
}

async function upsertCoordsToSupabase(lat: number, lng: number, acc: number, force = false): Promise<boolean> {
  if (!state.userId || !runtime.client || locationUploadInFlight) return false;
  const now = Date.now();
  const hasRecentUpload = lastLocationUploadAt > 0 && now - lastLocationUploadAt < GPS_REFRESH_INTERVAL_MS - 300;
  const significantlyMoreAccurate = acc > 0 && lastUploadedAcc > 0 && acc <= lastUploadedAcc * 0.65;
  if (!force && hasRecentUpload && !significantlyMoreAccurate) {
    return false;
  }
  // Avoid overwriting a recent accurate GPS lock with a coarse cell-tower bounce for 20s
  if (!force && lastLocationUploadAt > 0 && lastUploadedAcc <= 150 && acc > 2000 && now - lastLocationUploadAt < 20000) {
    return false;
  }

  locationUploadInFlight = true;
  try {
    const isoNow = new Date().toISOString();
    const payload: Record<string, any> = {
      user_id: state.userId,
      latitude: lat,
      longitude: lng,
      updated_at: isoNow,
    };
    if (!runtime.empLocAccColMissing && acc > 0) {
      payload.accuracy = acc;
    }
    let { error } = await runtime.client
      .from("employee_locations")
      .upsert(payload, { onConflict: "user_id" });
    if (error && /accuracy|42703|PGRST204|schema cache/i.test(String(error.message || "") + " " + String(error.code || ""))) {
      runtime.empLocAccColMissing = true;
      delete payload.accuracy;
      const retry = await runtime.client
        .from("employee_locations")
        .upsert(payload, { onConflict: "user_id" });
      error = retry.error;
    }
    if (error) {
      console.warn("GPS location upload error:", error.message || error);
      lastLocationUploadAt = 0;
      return false;
    }
    lastLocationUploadAt = Date.now();
    lastUploadedAcc = acc || lastUploadedAcc;
    setGpsUiStatus("⚡ Live GPS: " + lat.toFixed(5) + ", " + lng.toFixed(5) + (acc ? " (±" + acc + " m)" : "") + " · Real-time");
    mergeOwnLocationLocally(lat, lng, isoNow);
    return true;
  } catch (err) {
    console.warn("GPS location upload threw:", err);
    lastLocationUploadAt = 0;
    return false;
  } finally {
    locationUploadInFlight = false;
  }
}

async function uploadEmployeeCoordinates(pos: GeolocationPosition, isInitial = false): Promise<void> {
  recordLocalPosition(pos);
  if (!state.userId || !runtime.client) return;
  const acc = Math.round(pos.coords.accuracy || 0);
  const { latitude, longitude } = pos.coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

  const dueForRefresh = lastLocationUploadAt === 0 || Date.now() - lastLocationUploadAt >= GPS_REFRESH_INTERVAL_MS - 300;
  await upsertCoordsToSupabase(latitude, longitude, acc, isInitial || dueForRefresh);
}

function handleGeoFix(pos: GeolocationPosition, isInitial = false): void {
  if (state.userId && runtime.client) {
    void uploadEmployeeCoordinates(pos, isInitial);
  } else {
    recordLocalPosition(pos);
  }
}

export function pushLiveCoordsSample(pos: GeolocationPosition): void {
  handleGeoFix(pos, true);
}

function ensureCoarseWatchFallback(): void {
  if (!navigator.geolocation || locationCoarseWatchId != null) return;
  locationCoarseWatchId = navigator.geolocation.watchPosition(
    pos => {
      handleGeoFix(pos, lastLocationUploadAt === 0);
      if (Math.round(pos.coords.accuracy || 0) <= 80 && locationCoarseWatchId != null) {
        try { navigator.geolocation.clearWatch(locationCoarseWatchId); } catch {}
        locationCoarseWatchId = null;
      }
    },
    () => {},
    { enableHighAccuracy: false, maximumAge: 10000, timeout: 15000 }
  );
}

function requestInstantGeoFix(isInitial: boolean): void {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    pos => { handleGeoFix(pos, isInitial); },
    err => {
      lastGeoErrorCode = err?.code ?? null;
      if (err?.code === 1 && !lastKnownCoords) {
        setGpsUiStatus("📍 Waiting for Location permission in browser/device settings (tap to retry)…");
      } else if (!lastKnownCoords) {
        ensureCoarseWatchFallback();
        navigator.geolocation.getCurrentPosition(
          pos => { handleGeoFix(pos, isInitial || lastLocationUploadAt === 0); },
          () => {},
          { enableHighAccuracy: false, maximumAge: 15000, timeout: 10000 }
        );
      }
      if (state.userId && runtime.client && lastKnownCoords && Date.now() - lastLocationUploadAt >= GPS_REFRESH_INTERVAL_MS - 300) {
        void upsertCoordsToSupabase(lastKnownCoords.lat, lastKnownCoords.lng, lastKnownCoords.acc, true);
      }
    },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 12000 }
  );
}

function startLocationWatch(forceRestart = false): void {
  if (!navigator.geolocation) {
    setGpsUiStatus("This device cannot share GPS location.");
    return;
  }
  if (!lastKnownCoords) {
    setGpsUiStatus("📡 Enabling real-time GPS location…");
  }

  if (forceRestart) {
    stopLocationWatch();
  }

  requestInstantGeoFix(lastLocationUploadAt === 0);

  if (runtime.locationWatchId == null) {
    runtime.locationWatchId = navigator.geolocation.watchPosition(
      pos => { handleGeoFix(pos, lastLocationUploadAt === 0); },
      err => {
        lastGeoErrorCode = err?.code ?? null;
        if (err?.code === 1 && !lastKnownCoords) {
          setGpsUiStatus("📍 Allow Location permission in browser/phone settings for automatic GPS (tap to retry).");
        } else if (err?.code === 2 || err?.code === 3) {
          ensureCoarseWatchFallback();
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }

  if (!lastKnownCoords || lastKnownCoords.acc > 150) {
    ensureCoarseWatchFallback();
  }

  if (!locationHeartbeatTimer) {
    locationHeartbeatTimer = setInterval(() => {
      if (document.hidden || !navigator.geolocation) return;
      if (runtime.locationWatchId == null) {
        startLocationWatch(false);
        return;
      }
      // Only re-probe manually if watchPosition hasn't delivered a fix in >12s
      if (!lastKnownCoords || Date.now() - lastKnownCoords.updatedAt >= 12000) {
        requestInstantGeoFix(false);
      } else if (state.userId && runtime.client && Date.now() - lastLocationUploadAt >= GPS_REFRESH_INTERVAL_MS) {
        void upsertCoordsToSupabase(lastKnownCoords.lat, lastKnownCoords.lng, lastKnownCoords.acc, false);
      }
    }, GPS_REFRESH_INTERVAL_MS);
  }
}

async function refreshOwnGpsNow(): Promise<boolean> {
  if (!navigator.geolocation) return false;
  startLocationWatch(false);
  const pos = await new Promise<GeolocationPosition | null>(resolve => {
    let settled = false;
    const finish = (p: GeolocationPosition | null) => {
      if (settled) return;
      settled = true;
      resolve(p);
    };
    navigator.geolocation.getCurrentPosition(
      p => finish(p),
      () => {
        navigator.geolocation.getCurrentPosition(
          p2 => finish(p2),
          err => {
            lastGeoErrorCode = err?.code ?? null;
            finish(null);
          },
          { enableHighAccuracy: false, maximumAge: 15000, timeout: 10000 }
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  });

  if (pos) {
    await uploadEmployeeCoordinates(pos, true);
    return true;
  }
  if (lastKnownCoords && state.userId && runtime.client) {
    return await upsertCoordsToSupabase(lastKnownCoords.lat, lastKnownCoords.lng, lastKnownCoords.acc, true);
  }
  return false;
}

export function initAlwaysOnLocation(): void {
  startLocationWatch(false);
  if (locationLifecycleBound) return;
  locationLifecycleBound = true;

  const refreshFix = () => {
    if (document.visibilityState === "visible") startLocationWatch(false);
  };
  document.addEventListener("visibilitychange", refreshFix);
  window.addEventListener("focus", refreshFix);

  // If a mobile browser suppresses the auto geolocation prompt until the first tap,
  // automatically retry on user interaction until GPS is locked.
  const gestureRetry = () => {
    if (lastKnownCoords && runtime.locationWatchId != null) return;
    const now = Date.now();
    if (now - lastGestureRetryAt < GPS_REFRESH_INTERVAL_MS) return;
    lastGestureRetryAt = now;
    startLocationWatch(false);
  };
  window.addEventListener("pointerdown", gestureRetry, { passive: true });

  try {
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: "geolocation" as PermissionName }).then(perm => {
        if (perm.state === "denied") {
          lastGeoErrorCode = 1;
          setGpsUiStatus("📍 Location permission blocked — allow Location in browser/phone settings (tap to retry).");
        }
        perm.onchange = () => {
          if (perm.state === "granted") {
            lastGeoErrorCode = null;
            lastLocationUploadAt = 0;
            startLocationWatch(true);
          } else if (perm.state === "denied") {
            lastGeoErrorCode = 1;
            setGpsUiStatus("📍 Location permission blocked — allow Location in browser/phone settings (tap to retry).");
          }
        };
      }).catch(() => {});
    }
  } catch {}
}

export function startEmployeeLocationSharing(): void {
  initAlwaysOnLocation();
  if (state.userId && runtime.client) {
    if (lastKnownCoords) {
      const hasRecentUpload = lastLocationUploadAt > 0 && Date.now() - lastLocationUploadAt < GPS_REFRESH_INTERVAL_MS - 400;
      if (!hasRecentUpload) {
        void upsertCoordsToSupabase(lastKnownCoords.lat, lastKnownCoords.lng, lastKnownCoords.acc, true);
      }
    } else {
      void refreshOwnGpsNow();
    }
  }
}

const MAPS_ATTRIBUTION_ID = "gmp_mcp_codeassist_v1_aistudio";
let mapsConfigured = false;

function getGoogleMapsKey(): string {
  return String((import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || "").trim();
}

function getGoogleMapId(): string {
  return String((import.meta as any).env?.VITE_GOOGLE_MAPS_MAP_ID || "").trim();
}

function canUseAdvancedMarkers(
  map: google.maps.Map | null | undefined,
  AdvancedMarkerElement?: typeof google.maps.marker.AdvancedMarkerElement
): boolean {
  if (!getGoogleMapId() || !map || !AdvancedMarkerElement) return false;
  try {
    const caps = (map as any).getMapCapabilities?.();
    return caps?.isAdvancedMarkersAvailable === true;
  } catch {
    return false;
  }
}

function isAdvancedMarkerObj(marker: any): boolean {
  if (!marker) return false;
  try {
    const Adv = (window as any).google?.maps?.marker?.AdvancedMarkerElement;
    if (Adv && marker instanceof Adv) return true;
  } catch {}
  return typeof marker.setMap !== "function";
}

function removeMapMarker(marker: any): void {
  if (!marker) return;
  try {
    if (isAdvancedMarkerObj(marker)) marker.map = null;
    else marker.setMap?.(null);
  } catch {}
}

function openMapInfoWindow(
  infoWindow: google.maps.InfoWindow | null,
  map: google.maps.Map | null,
  marker: any
): void {
  if (!infoWindow || !map || !marker) return;
  if (isAdvancedMarkerObj(marker)) {
    infoWindow.open({ map, anchor: marker });
  } else {
    infoWindow.open(map, marker);
  }
}

function upsertFlexibleMapPin(opts: {
  existing?: any;
  map: google.maps.Map;
  capabilityMap?: google.maps.Map;
  position: { lat: number; lng: number };
  title: string;
  content: HTMLElement;
  zIndex?: number;
  draggable?: boolean;
  fallbackColor?: string;
  fallbackLabel?: string;
  AdvancedMarkerElement?: typeof google.maps.marker.AdvancedMarkerElement;
}): { marker: any; created: boolean } {
  const capMap = opts.capabilityMap || opts.map;
  const useAdvanced = canUseAdvancedMarkers(capMap, opts.AdvancedMarkerElement);
  const existing = opts.existing;

  if (existing && isAdvancedMarkerObj(existing) === useAdvanced) {
    if (useAdvanced) {
      existing.map = opts.map;
      existing.position = opts.position;
      existing.title = opts.title;
      existing.content = opts.content;
      if (opts.zIndex !== undefined) existing.zIndex = opts.zIndex;
    } else {
      existing.setMap?.(opts.map);
      existing.setPosition?.(opts.position);
      existing.setTitle?.(opts.title);
      if (opts.zIndex !== undefined) existing.setZIndex?.(opts.zIndex);
    }
    return { marker: existing, created: false };
  }

  if (existing) removeMapMarker(existing);

  if (useAdvanced && opts.AdvancedMarkerElement) {
    const advOpts: any = {
      map: opts.map,
      position: opts.position,
      title: opts.title,
      content: opts.content,
    };
    if (opts.zIndex !== undefined) advOpts.zIndex = opts.zIndex;
    if (opts.draggable) advOpts.gmpDraggable = true;
    return { marker: new opts.AdvancedMarkerElement(advOpts), created: true };
  }

  const classicOpts: any = {
    map: opts.map,
    position: opts.position,
    title: opts.title,
    draggable: Boolean(opts.draggable),
  };
  if (opts.zIndex !== undefined) classicOpts.zIndex = opts.zIndex;
  if (opts.fallbackLabel) {
    classicOpts.label = {
      text: opts.fallbackLabel,
      color: "#ffffff",
      fontWeight: "800",
      fontSize: "11px",
    };
  }
  if (opts.fallbackColor) {
    classicOpts.icon = {
      path: google.maps.SymbolPath.CIRCLE,
      scale: opts.fallbackLabel && opts.fallbackLabel.length > 1 ? 14 : 11,
      fillColor: opts.fallbackColor,
      fillOpacity: 1,
      strokeColor: "#ffffff",
      strokeWeight: 2,
    };
  }
  return { marker: new google.maps.Marker(classicOpts), created: true };
}

async function loadGoogleMapsLibraries(): Promise<{
  Map: typeof google.maps.Map;
  InfoWindow: typeof google.maps.InfoWindow;
  AdvancedMarkerElement?: typeof google.maps.marker.AdvancedMarkerElement;
  LatLngBounds: typeof google.maps.LatLngBounds;
  UnitSystem: typeof google.maps.UnitSystem;
  Place: typeof google.maps.places.Place;
  AutocompleteSuggestion: typeof google.maps.places.AutocompleteSuggestion;
  AutocompleteSessionToken: typeof google.maps.places.AutocompleteSessionToken;
  Route: typeof google.maps.routes.Route;
  RouteMatrix: typeof google.maps.routes.RouteMatrix;
  spherical: typeof google.maps.geometry.spherical;
}> {
  const apiKey = getGoogleMapsKey();
  if (!apiKey) {
    throw new Error("Google Maps API key (VITE_GOOGLE_MAPS_API_KEY) is not configured.");
  }
  const mapId = getGoogleMapId();
  if (!mapsConfigured) {
    setOptions({
      key: apiKey,
      v: "weekly",
      region: "PH",
      ...(mapId ? { mapIds: [mapId] } : {}),
    });
    mapsConfigured = true;
  }
  const [mapsLib, markerLib, coreLib, placesLib, routesLib, geometryLib] = await Promise.all([
    importLibrary("maps") as Promise<google.maps.MapsLibrary>,
    mapId ? (importLibrary("marker") as Promise<google.maps.MarkerLibrary>) : Promise.resolve(null),
    importLibrary("core") as Promise<google.maps.CoreLibrary>,
    importLibrary("places") as Promise<google.maps.PlacesLibrary>,
    importLibrary("routes") as Promise<google.maps.RoutesLibrary>,
    importLibrary("geometry") as Promise<google.maps.GeometryLibrary>,
  ]);
  return {
    Map: mapsLib.Map,
    InfoWindow: mapsLib.InfoWindow,
    AdvancedMarkerElement: markerLib?.AdvancedMarkerElement,
    LatLngBounds: coreLib.LatLngBounds,
    UnitSystem: coreLib.UnitSystem,
    Place: placesLib.Place,
    AutocompleteSuggestion: placesLib.AutocompleteSuggestion,
    AutocompleteSessionToken: placesLib.AutocompleteSessionToken,
    Route: routesLib.Route,
    RouteMatrix: routesLib.RouteMatrix,
    spherical: geometryLib.spherical,
  };
}

let liveMapInstance: google.maps.Map | null = null;
let liveInfoWindow: google.maps.InfoWindow | null = null;
let liveFitted = false;
let liveBusy = false;
let liveLastPoints: Array<{ lat: number; lng: number }> = [];
let liveAllLocationRows: any[] = [];
const liveMarkers = new Map<
  string,
  { marker: any; isAdvanced: boolean; infoHtml: string; position: { lat: number; lng: number }; fresh?: boolean; name?: string }
>();
const LIVE_REFRESH_MS = 5000;
const LIVE_STALE_MS = 5 * 60 * 1000;

const BASEMAPS: Record<string, "roadmap" | "hybrid" | "terrain"> = {
  map: "roadmap",
  satellite: "hybrid",
  terrain: "terrain",
};

function buildEmployeePinElement(name: string, fresh: boolean): HTMLElement {
  const el = document.createElement("div");
  const initial = (name.trim()[0] || "M").toUpperCase();
  el.textContent = initial;
  el.style.cssText =
    `width:28px;height:28px;border-radius:50%;display:grid;place-items:center;` +
    `font-weight:800;font-size:12px;color:#fff;cursor:pointer;` +
    `border:2px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,.45);` +
    `background:${fresh ? "#22c55e" : "#64748b"};`;
  return el;
}

function createLiveEmployeeMarker(
  map: google.maps.Map,
  position: { lat: number; lng: number },
  name: string,
  fresh: boolean,
  AdvancedMarkerElement?: typeof google.maps.marker.AdvancedMarkerElement
): { marker: any; isAdvanced: boolean } {
  if (canUseAdvancedMarkers(map, AdvancedMarkerElement) && AdvancedMarkerElement) {
    try {
      const adv = new AdvancedMarkerElement({
        map,
        position,
        title: name,
        content: buildEmployeePinElement(name, fresh),
      });
      return { marker: adv, isAdvanced: true };
    } catch {}
  }
  const classic = new google.maps.Marker({
    map,
    position,
    title: name,
    label: { text: (name.trim()[0] || "M").toUpperCase(), color: "#ffffff", fontWeight: "700" },
    icon: {
      path: google.maps.SymbolPath.CIRCLE,
      scale: 13,
      fillColor: fresh ? "#22c55e" : "#64748b",
      fillOpacity: 1,
      strokeColor: "#ffffff",
      strokeWeight: 2,
    },
  });
  return { marker: classic, isAdvanced: false };
}

function updateLiveEmployeeMarker(
  entry: { marker: any; isAdvanced: boolean; infoHtml: string; position: { lat: number; lng: number }; fresh?: boolean; name?: string },
  position: { lat: number; lng: number },
  name: string,
  fresh: boolean,
  infoHtml: string
): void {
  const posChanged =
    Math.abs(entry.position.lat - position.lat) > 1e-6 ||
    Math.abs(entry.position.lng - position.lng) > 1e-6;
  const visualChanged = entry.fresh !== fresh || entry.name !== name;

  if (entry.isAdvanced) {
    if (posChanged) entry.marker.position = position;
    if (entry.name !== name) entry.marker.title = name;
    if (visualChanged) entry.marker.content = buildEmployeePinElement(name, fresh);
  } else {
    if (posChanged) entry.marker.setPosition?.(position);
    if (entry.name !== name) entry.marker.setTitle?.(name);
  }
  entry.infoHtml = infoHtml;
  entry.position = position;
  entry.fresh = fresh;
  entry.name = name;
}

function openLiveMarkerInfoWindow(
  map: google.maps.Map,
  entry: { marker: any; isAdvanced: boolean; infoHtml: string }
): void {
  if (!liveInfoWindow) return;
  liveInfoWindow.setContent(entry.infoHtml);
  if (entry.isAdvanced) {
    liveInfoWindow.open({ map, anchor: entry.marker });
  } else {
    liveInfoWindow.open(map, entry.marker);
  }
}

export function setBasemap(name: string): void {
  const mapType = BASEMAPS[name];
  if (!mapType) return;
  if (liveMapInstance) {
    liveMapInstance.setMapTypeId(mapType);
  }
  localStorage.setItem("eesi-basemap", name);
  document.querySelectorAll<HTMLElement>("[data-basemap]").forEach(btn =>
    btn.classList.toggle("active", btn.dataset.basemap === name)
  );
}

export function setLiveMapFilter(filter: string): void {
  runtime.liveMapFilter = filter || "all";
  document.querySelectorAll<HTMLElement>("[data-livemap-filter]").forEach(btn =>
    btn.classList.toggle("active", btn.dataset.livemapFilter === runtime.liveMapFilter)
  );
  renderLiveOnlineMembersList();
  renderLiveRegionChart();
  loadLiveMap({ fit: true });
}

export function setLiveMapView(view: "both" | "map" | "chart"): void {
  const normalized: "both" | "map" | "chart" = view === "map" || view === "chart" ? view : "both";
  runtime.liveMapView = normalized;
  document.querySelectorAll<HTMLElement>("[data-livemap-view]").forEach(btn =>
    btn.classList.toggle("active", btn.dataset.livemapView === normalized)
  );
  $("liveRegionChartCard")?.classList.toggle("hidden", normalized === "map");
  $("liveMapCardWrap")?.classList.toggle("hidden", normalized === "chart");
  if (normalized !== "chart" && liveMapInstance) {
    setTimeout(() => {
      try { google.maps.event.trigger(liveMapInstance!, "resize"); } catch {}
    }, 30);
  }
  if (normalized !== "map") {
    renderLiveRegionChart();
  }
}

export function selectLiveRegionChartBar(region: string): void {
  runtime.liveChartSelectedRegion = runtime.liveChartSelectedRegion === region ? "" : region;
  renderLiveRegionChart();
}

export function renderLiveRegionChart(): void {
  const chartEl = $("liveRegionBarChart");
  const totalBadge = $("live24hTotalBadge");
  const drillEl = $("liveRegionChartMembers");
  if (!chartEl) return;

  if (!isManager()) {
    chartEl.innerHTML = "";
    if (drillEl) drillEl.innerHTML = "";
    return;
  }

  const now = Date.now();
  const cutoff24h = now - 24 * 60 * 60 * 1000;
  const todayIsoStr = localDateKey(new Date());
  const yestDt = new Date();
  yestDt.setDate(yestDt.getDate() - 1);
  const yestIsoStr = localDateKey(yestDt);
  const filter = runtime.liveMapFilter || "all";

  const matchesRoleFilter = (uid: string, fresh5m: boolean): boolean => {
    const userRole = state.roles[uid]?.app_role || "employee";
    if (filter === "live") return fresh5m;
    if (filter === "technician" || filter === "representative" || filter === "employee") {
      return userRole === filter;
    }
    return true;
  };

  type ActiveMemberEntry = {
    userId: string;
    name: string;
    roleText: string;
    region: "Luzon" | "Visayas" | "Mindanao";
    lastAt: number;
    fresh5m: boolean;
    source: string;
    hasGps: boolean;
  };

  const activeByUser = new Map<string, ActiveMemberEntry>();
  const siteByName = new Map<string, any>();
  (state.sites || []).forEach(s => {
    if (s?.name) siteByName.set(String(s.name).trim().toLowerCase(), s);
  });

  const recordMember = (
    uid: string,
    ts: number,
    region: "Luzon" | "Visayas" | "Mindanao",
    source: string,
    hasGps = false
  ) => {
    if (!uid || !Number.isFinite(ts) || ts < cutoff24h) return;
    const p = profileOf(uid);
    const fresh5m = now - ts <= LIVE_STALE_MS;
    const existing = activeByUser.get(uid);
    if (!existing || ts >= existing.lastAt || (!existing.hasGps && hasGps)) {
      activeByUser.set(uid, {
        userId: uid,
        name: p?.full_name || profileName(uid) || "Member",
        roleText: roleLabel(state.roles[uid]?.app_role || "employee"),
        region,
        lastAt: Math.max(ts, existing?.lastAt || 0),
        fresh5m: fresh5m || Boolean(existing?.fresh5m),
        source: hasGps ? source : (existing?.hasGps ? existing.source : source),
        hasGps: hasGps || Boolean(existing?.hasGps),
      });
    }
  };

  // 1) GPS updates in the last 24h (from DB + local watch)
  const locRows = [...liveAllLocationRows];
  if (state.userId && lastKnownCoords) {
    const me = String(state.userId);
    const idx = locRows.findIndex((r: any) => String(r.user_id) === me);
    const localSample = {
      user_id: me,
      latitude: lastKnownCoords.lat,
      longitude: lastKnownCoords.lng,
      updated_at: new Date(lastKnownCoords.updatedAt).toISOString(),
    };
    if (idx < 0) locRows.push(localSample);
    else if (lastKnownCoords.updatedAt > new Date(locRows[idx].updated_at || 0).getTime()) locRows[idx] = localSample;
  }

  locRows.forEach((row: any) => {
    const uid = String(row?.user_id || "");
    const ts = new Date(row?.updated_at || 0).getTime();
    if (!uid || !Number.isFinite(ts) || ts < cutoff24h) return;
    const p = profileOf(uid);
    const lat = Number(row.latitude);
    const lng = Number(row.longitude);
    const reg = inferPhRegionFromTextOrCoords(
      [p?.area, p?.team].filter(Boolean).join(" "),
      Number.isFinite(lat) ? lat : undefined,
      Number.isFinite(lng) ? lng : undefined
    );
    recordMember(uid, ts, reg, "GPS", true);
  });

  // 2) Time In / Out logs within last 24h
  (state.dtrTimeLogs || []).forEach((log: any) => {
    const uid = String(log?.user_id || "");
    const ts = new Date(log?.created_at || 0).getTime();
    if (!uid || !Number.isFinite(ts) || ts < cutoff24h) return;
    const p = profileOf(uid);
    const matchedSite = siteByName.get(String(log?.location || "").trim().toLowerCase());
    const reg = (matchedSite?.region as "Luzon" | "Visayas" | "Mindanao") ||
      inferPhRegionFromTextOrCoords([log?.location, p?.area, p?.team].filter(Boolean).join(" "));
    recordMember(uid, ts, reg, "DTR Photo", false);
  });

  // 3) DTR entries logged today / yesterday (within 24h window)
  (state.dtrs || []).forEach((d: any) => {
    const uid = String(d?.user_id || "");
    const wd = String(d?.work_date || "");
    const createdTs = new Date(d?.created_at || 0).getTime();
    const within24h = (Number.isFinite(createdTs) && createdTs >= cutoff24h) || wd === todayIsoStr || wd === yestIsoStr;
    if (!uid || !within24h) return;
    const p = profileOf(uid);
    const matchedSite = siteByName.get(String(d?.location || "").trim().toLowerCase());
    const reg = (matchedSite?.region as "Luzon" | "Visayas" | "Mindanao") ||
      inferPhRegionFromTextOrCoords([d?.location, p?.area, p?.team].filter(Boolean).join(" "));
    const effectiveTs = Number.isFinite(createdTs) && createdTs >= cutoff24h ? createdTs : (wd === todayIsoStr ? now - 60000 : cutoff24h + 60000);
    recordMember(uid, effectiveTs, reg, "DTR", false);
  });

  // 4) Currently online presence members
  const onIds = onlineIds();
  onIds.forEach(uid => {
    const p = profileOf(uid);
    const reg = inferPhRegionFromTextOrCoords([p?.area, p?.team].filter(Boolean).join(" "));
    recordMember(uid, now, reg, "Online", false);
  });

  const allActive = [...activeByUser.values()].filter(m => matchesRoleFilter(m.userId, m.fresh5m));

  const regions: Array<{ name: "Luzon" | "Visayas" | "Mindanao"; color: string; glow: string }> = [
    { name: "Luzon", color: "#3b82f6", glow: "rgba(59,130,246,.38)" },
    { name: "Visayas", color: "#10b981", glow: "rgba(16,185,129,.38)" },
    { name: "Mindanao", color: "#f59e0b", glow: "rgba(245,158,11,.38)" },
  ];

  const stats = regions.map(r => {
    const members = allActive
      .filter(m => m.region === r.name)
      .sort((a, b) => b.lastAt - a.lastAt || a.name.localeCompare(b.name));
    const live5mCount = members.filter(m => m.fresh5m).length;
    return { ...r, members, count: members.length, live5mCount };
  });

  const total24h = allActive.length;
  const maxCount = Math.max(1, ...stats.map(s => s.count));
  const axisTop = Math.max(4, Math.ceil(maxCount / 2) * 2);

  if (totalBadge) {
    totalBadge.textContent = `${total24h} Active (24h)`;
  }

  const svgW = 520;
  const svgH = 196;
  const padL = 36;
  const padR = 16;
  const padT = 26;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const colW = plotW / stats.length;
  const barW = Math.min(76, colW * 0.52);

  const yTicks = [0, Math.round(axisTop / 2), axisTop];
  const gridLinesSvg = yTicks.map(tick => {
    const y = padT + plotH - (tick / axisTop) * plotH;
    return (
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${svgW - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="3 3" />` +
      `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#94a3b8" font-size="11" font-weight="600">${tick}</text>`
    );
  }).join("");

  const barsSvg = stats.map((st, idx) => {
    const cx = padL + colW * idx + colW / 2;
    const x = cx - barW / 2;
    const rawH = st.count > 0 ? Math.max(8, (st.count / axisTop) * plotH) : 3;
    const y = padT + plotH - rawH;
    const isSel = runtime.liveChartSelectedRegion === st.name;
    const stroke = isSel ? "#ffffff" : "rgba(255,255,255,0.25)";
    const pct = total24h > 0 ? Math.round((st.count / total24h) * 100) : 0;
    return (
      `<g class="live-region-bar-group" style="cursor:pointer;" onclick="selectLiveRegionChartBar('${st.name}')">` +
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${rawH.toFixed(1)}" rx="8" fill="url(#regGrad-${st.name})" stroke="${stroke}" stroke-width="${isSel ? 2.5 : 1}" />` +
        `<text x="${cx.toFixed(1)}" y="${Math.max(14, y - 7).toFixed(1)}" text-anchor="middle" fill="currentColor" font-size="13" font-weight="800">${st.count}${total24h ? ` (${pct}%)` : ""}</text>` +
        `<text x="${cx.toFixed(1)}" y="${svgH - 12}" text-anchor="middle" fill="currentColor" font-size="12.5" font-weight="700">${st.name}</text>` +
      `</g>`
    );
  }).join("");

  const chartHtml =
    `<div style="width:100%;overflow:hidden;">` +
      `<svg viewBox="0 0 ${svgW} ${svgH}" width="100%" height="196" role="img" aria-label="Active team members per region over the last 24 hours" style="display:block;max-height:210px;">` +
        `<defs>` +
          `<linearGradient id="regGrad-Luzon" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#60a5fa"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>` +
          `<linearGradient id="regGrad-Visayas" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#34d399"/><stop offset="100%" stop-color="#059669"/></linearGradient>` +
          `<linearGradient id="regGrad-Mindanao" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#d97706"/></linearGradient>` +
        `</defs>` +
        gridLinesSvg +
        `<line x1="${padL}" y1="${padT + plotH}" x2="${svgW - padR}" y2="${padT + plotH}" stroke="rgba(148,163,184,0.45)" stroke-width="1.2" />` +
        barsSvg +
      `</svg>` +
    `</div>` +
    `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px;">` +
      stats.map(st => {
        const isSel = runtime.liveChartSelectedRegion === st.name;
        return (
          `<button type="button" class="${isSel ? "btn small-btn" : "gray small-btn"}" style="display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 6px;" onclick="selectLiveRegionChartBar('${st.name}')">` +
            `<span style="font-size:12px;font-weight:800;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${st.color};margin-right:4px;"></span>${st.name}</span>` +
            `<span style="font-size:11px;opacity:.9;">${st.count} active · ${st.live5mCount} live</span>` +
          `</button>`
        );
      }).join("") +
    `</div>`;

  if (chartEl.dataset.lastHtml !== chartHtml) {
    chartEl.dataset.lastHtml = chartHtml;
    chartEl.innerHTML = chartHtml;
  }

  if (drillEl) {
    const picked = stats.find(s => s.name === runtime.liveChartSelectedRegion);
    if (!picked) {
      drillEl.classList.add("hidden");
      drillEl.innerHTML = "";
    } else {
      drillEl.classList.remove("hidden");
      drillEl.innerHTML =
        `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">` +
          `<b>📍 ${esc(picked.name)} — ${picked.count} Active Member(s) in Last 24h</b>` +
          `<button type="button" class="gray small-btn" onclick="selectLiveRegionChartBar('${esc(picked.name)}')">Hide</button>` +
        `</div>` +
        (picked.members.length
          ? picked.members.map(m =>
              `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-top:1px dashed rgba(148,163,184,.2);font-size:12px;">` +
                `<span><b>${esc(m.name)}</b> <span class="badge">${esc(m.roleText)}</span> <small class="muted">· ${esc(m.source)} (${esc(formatAgeLabel(new Date(m.lastAt).toISOString()))})</small></span>` +
                (m.hasGps ? `<button type="button" class="btn small-btn" onclick="focusLiveEmployee('${esc(m.userId)}')">📍 Focus</button>` : `<span class="muted">${m.fresh5m ? "🟢 Live" : "24h"}</span>`) +
              `</div>`
            ).join("")
          : `<div class="muted" style="font-size:12px;">No active members recorded in ${esc(picked.name)} in the last 24 hours.</div>`);
    }
  }
}

async function ensureLiveMap(): Promise<google.maps.Map | null> {
  const el = $("liveMap");
  if (!el) return null;
  if (liveMapInstance) return liveMapInstance;
  const { Map, InfoWindow } = await loadGoogleMapsLibraries();
  const saved = localStorage.getItem("eesi-basemap") || "map";
  const initialType = BASEMAPS[saved] || "roadmap";
  const mapId = getGoogleMapId();
  liveMapInstance = new Map(el, {
    center: { lat: 12.8797, lng: 121.774 },
    zoom: 6,
    ...(mapId ? { mapId } : {}),
    mapTypeId: initialType,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: true,
    internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
  } as any);
  liveInfoWindow = new InfoWindow();
  setBasemap(BASEMAPS[saved] ? saved : "map");
  return liveMapInstance;
}

async function fitLiveMap(points: Array<{ lat: number; lng: number }>): Promise<void> {
  if (!liveMapInstance || !points.length) return;
  if (points.length === 1) {
    liveMapInstance.setCenter(points[0]);
    liveMapInstance.setZoom(16);
    return;
  }
  const { LatLngBounds } = await loadGoogleMapsLibraries();
  const bounds = new LatLngBounds();
  points.forEach(pt => bounds.extend(pt));
  liveMapInstance.fitBounds(bounds, 40);
}

export function fitLiveMapAll(): void {
  void fitLiveMap(liveLastPoints);
}

export function renderLiveOnlineMembersList(): void {
  const listEl = $("liveOnlineMembersList");
  const countEl = $("liveOnlineCount");
  if (!listEl && !countEl) return;
  if (!isManager()) {
    if (countEl) countEl.textContent = "0";
    if (listEl) listEl.innerHTML = "";
    return;
  }

  const ids = onlineIds();
  const filter = runtime.liveMapFilter || "all";
  const locByUser = new Map<string, any>();
  liveAllLocationRows.forEach((r: any) => {
    if (r?.user_id) locByUser.set(String(r.user_id), r);
  });
  if (state.userId && lastKnownCoords && !locByUser.has(String(state.userId))) {
    locByUser.set(String(state.userId), {
      user_id: String(state.userId),
      latitude: lastKnownCoords.lat,
      longitude: lastKnownCoords.lng,
      updated_at: new Date(lastKnownCoords.updatedAt).toISOString(),
    });
  }

  const onlineMembers = (state.profiles || []).filter(p => {
    const uid = String(p.user_id || "");
    if (!uid || !ids.has(uid)) return false;
    if (filter === "technician" || filter === "representative" || filter === "employee") {
      const userRole = state.roles[uid]?.app_role || "employee";
      return userRole === filter;
    }
    return true;
  });

  onlineMembers.sort((a, b) => {
    const aHasLoc = locByUser.has(String(a.user_id)) ? 1 : 0;
    const bHasLoc = locByUser.has(String(b.user_id)) ? 1 : 0;
    if (aHasLoc !== bHasLoc) return bHasLoc - aHasLoc;
    return String(a.full_name || "").localeCompare(String(b.full_name || ""));
  });

  const countStr = String(onlineMembers.length);
  if (countEl && countEl.textContent !== countStr) countEl.textContent = countStr;
  if (!listEl) return;
  let nextOnlineHtml = "";
  if (!onlineMembers.length) {
    nextOnlineHtml = '<p class="muted" style="margin:0;">No online members right now.</p>';
  } else {
    const now = Date.now();
    nextOnlineHtml = onlineMembers
      .map(p => {
        const uid = String(p.user_id);
        const userRole = state.roles[uid]?.app_role || "employee";
        const roleText = roleLabel(userRole);
        const areaTeam = [p.team, p.area].filter(Boolean).join(" · ");
        const loc = locByUser.get(uid);
        const hasCoords = !!loc && Number.isFinite(+loc.latitude) && Number.isFinite(+loc.longitude);
        const fresh = hasCoords && now - new Date(loc.updated_at).getTime() <= LIVE_STALE_MS;
        const age = hasCoords ? formatAgeLabel(loc.updated_at) : "";
        const isMe = uid === String(state.userId || "");
        const gpsLabel = hasCoords
          ? `${fresh ? "🟢 GPS Live" : "🟡 Last GPS"} (${age}) · ${Number(loc.latitude).toFixed(4)}, ${Number(loc.longitude).toFixed(4)}`
          : (isMe ? "📡 Locating GPS… (tap Locate)" : "⚪ Waiting for GPS");

        return (
          `<div class="person clickable" style="margin-bottom:6px;" onclick="focusLiveEmployee('${esc(uid)}')">` +
          face(p) +
          `<span class="person-info">` +
          `<b>${esc(p.full_name || "Member")} <span class="badge">${esc(roleText)}</span></b>` +
          `<span class="muted"><span class="online-dot on"></span>Online${areaTeam ? " · " + esc(areaTeam) : ""} · ${esc(gpsLabel)}</span>` +
          `</span>` +
          `<button class="btn small-btn" type="button" onclick="event.stopPropagation();focusLiveEmployee('${esc(uid)}')">📍 Locate</button>` +
          `</div>`
        );
      })
      .join("");
  }
  if (listEl.dataset.lastHtml !== nextOnlineHtml) {
    listEl.dataset.lastHtml = nextOnlineHtml;
    listEl.innerHTML = nextOnlineHtml;
  }
}

export async function focusLiveEmployee(userId: string): Promise<void> {
  const uid = String(userId || "");
  if (!uid) return;
  const map = await ensureLiveMap();
  if (!map) return;

  let entry = liveMarkers.get(uid);
  if (!entry) {
    let locRow = liveAllLocationRows.find((r: any) => String(r.user_id) === uid);
    if (!locRow && uid === String(state.userId || "")) {
      await refreshOwnGpsNow();
      locRow = liveAllLocationRows.find((r: any) => String(r.user_id) === uid);
      if (!locRow && lastKnownCoords) {
        locRow = {
          user_id: uid,
          latitude: lastKnownCoords.lat,
          longitude: lastKnownCoords.lng,
          updated_at: new Date(lastKnownCoords.updatedAt).toISOString(),
        };
      }
    }
    if (!locRow && runtime.client) {
      const { data } = await runtime.client
        .from("employee_locations")
        .select("user_id,latitude,longitude,updated_at")
        .eq("user_id", uid)
        .maybeSingle();
      if (data && Number.isFinite(+data.latitude) && Number.isFinite(+data.longitude)) {
        locRow = data;
      }
    }
    if (!locRow) {
      toast(
        uid === String(state.userId || "")
          ? "Allow Location permission in browser/phone settings so your position appears here."
          : `${profileName(uid)} is online, but their device has not uploaded a GPS location yet.`
      );
      return;
    }

    const { AdvancedMarkerElement } = await loadGoogleMapsLibraries();
    const p = profileOf(uid);
    const name = p ? p.full_name : "Member";
    const userRole = state.roles[uid]?.app_role || "employee";
    const roleText = roleLabel(userRole);
    const areaTeam = [p?.team, p?.area].filter(Boolean).join(" · ");
    const fresh = Date.now() - new Date(locRow.updated_at).getTime() <= LIVE_STALE_MS;
    const age = formatAgeLabel(locRow.updated_at);
    const position = { lat: +locRow.latitude, lng: +locRow.longitude };
    const infoHtml =
      `<div style="font-size:13px;line-height:1.4;">` +
      `<b>${esc(name)}</b><br>` +
      `<span>${esc(roleText)}${areaTeam ? " · " + esc(areaTeam) : ""}</span><br>` +
      `<span>${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}</span><br>` +
      `<small>${esc(fmtDate(locRow.updated_at))} (${esc(age)}${fresh ? " · LIVE" : " · stale"})</small>` +
      `</div>`;
    const created = createLiveEmployeeMarker(map, position, name, fresh, AdvancedMarkerElement);
    entry = { marker: created.marker, isAdvanced: created.isAdvanced, infoHtml, position };
    const targetEntry = entry;
    created.marker.addListener("click", () => {
      if (liveMapInstance) openLiveMarkerInfoWindow(liveMapInstance, targetEntry);
    });
    liveMarkers.set(uid, entry);
  }

  try { google.maps.event.trigger(map, "resize"); } catch {}
  map.setCenter(entry.position);
  map.panTo(entry.position);
  map.setZoom(17);
  openLiveMarkerInfoWindow(map, entry);
  $("liveMap")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function formatAgeLabel(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 15) return "just now";
  if (diffSec < 60) return diffSec + "s ago";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return mins + "m ago";
  const hrs = Math.floor(mins / 60);
  return hrs + "h ago";
}

export async function loadLiveMap(opts: { fit?: boolean } = {}): Promise<void> {
  if (!$("liveMap") || !isManager() || liveBusy) return;
  liveBusy = true;
  const statusEl = $("liveLocationStatus");
  const listEl = $("liveLocationList");
  try {
    const { data, error } = await runtime.client.from("employee_locations").select("user_id,latitude,longitude,updated_at");
    if (error) throw error;

    const allRows = (data || []).filter((r: any) => Number.isFinite(+r.latitude) && Number.isFinite(+r.longitude));
    if (state.userId && lastKnownCoords) {
      const uid = String(state.userId);
      const existingIdx = allRows.findIndex((r: any) => String(r.user_id) === uid);
      const localRow = {
        user_id: uid,
        latitude: lastKnownCoords.lat,
        longitude: lastKnownCoords.lng,
        updated_at: new Date(lastKnownCoords.updatedAt).toISOString(),
      };
      if (existingIdx < 0) {
        allRows.push(localRow);
        void upsertCoordsToSupabase(lastKnownCoords.lat, lastKnownCoords.lng, lastKnownCoords.acc, true);
      } else {
        const dbTs = new Date(allRows[existingIdx].updated_at || 0).getTime();
        if (!Number.isFinite(dbTs) || lastKnownCoords.updatedAt > dbTs) {
          allRows[existingIdx] = localRow;
        }
      }
    } else if (state.userId && !lastKnownCoords) {
      void refreshOwnGpsNow();
    }

    liveAllLocationRows = allRows;
    renderLiveOnlineMembersList();
    renderLiveRegionChart();

    const [{ AdvancedMarkerElement }, map] = await Promise.all([
      loadGoogleMapsLibraries(),
      ensureLiveMap(),
    ]);
    if (!map) return;

    if (!$("page-live-map")?.classList.contains("hidden")) {
      try { google.maps.event.trigger(map, "resize"); } catch {}
    }

    const filter = runtime.liveMapFilter || "all";
    const now = Date.now();
    const filteredRows = allRows.filter((row: any) => {
      const userRole = state.roles[row.user_id]?.app_role || "employee";
      const fresh = now - new Date(row.updated_at).getTime() <= LIVE_STALE_MS;
      if (filter === "live") return fresh;
      if (filter === "technician" || filter === "representative" || filter === "employee") {
        return userRole === filter;
      }
      return true;
    });

    const seen = new Set<string>();
    const points: Array<{ lat: number; lng: number }> = [];
    const items: Array<{ row: any; name: string; roleText: string; areaTeam: string; fresh: boolean; age: string }> = [];

    filteredRows.sort((a: any, b: any) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

    filteredRows.forEach((row: any) => {
      const p = profileOf(row.user_id);
      const name = p ? p.full_name : "Member";
      const userRole = state.roles[row.user_id]?.app_role || "employee";
      const roleText = roleLabel(userRole);
      const areaTeam = [p?.team, p?.area].filter(Boolean).join(" · ");
      const fresh = now - new Date(row.updated_at).getTime() <= LIVE_STALE_MS;
      const age = formatAgeLabel(row.updated_at);
      const position = { lat: +row.latitude, lng: +row.longitude };
      const infoHtml =
        `<div style="font-size:13px;line-height:1.4;">` +
        `<b>${esc(name)}</b><br>` +
        `<span>${esc(roleText)}${areaTeam ? " · " + esc(areaTeam) : ""}</span><br>` +
        `<span>${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}</span><br>` +
        `<small>${esc(fmtDate(row.updated_at))} (${esc(age)}${fresh ? " · LIVE" : " · stale"})</small>` +
        `</div>`;
      seen.add(row.user_id);
      points.push(position);
      items.push({ row, name, roleText, areaTeam, fresh, age });

      const existing = liveMarkers.get(row.user_id);
      if (!existing) {
        const created = createLiveEmployeeMarker(map, position, name, fresh, AdvancedMarkerElement);
        const entry = { marker: created.marker, isAdvanced: created.isAdvanced, infoHtml, position, fresh, name };
        created.marker.addListener("click", () => {
          if (liveMapInstance) openLiveMarkerInfoWindow(liveMapInstance, entry);
        });
        liveMarkers.set(row.user_id, entry);
      } else {
        updateLiveEmployeeMarker(existing, position, name, fresh, infoHtml);
      }
    });

    for (const [id, entry] of liveMarkers) {
      if (!seen.has(id)) {
        removeMapMarker(entry.marker);
        liveMarkers.delete(id);
      }
    }

    liveLastPoints = points;
    if ((opts.fit || !liveFitted) && points.length > 0) {
      await fitLiveMap(points);
      liveFitted = true;
    }

    const freshCount = items.filter(i => i.fresh).length;
    if (statusEl) {
      const nextStatus =
        items.length + " shown (" + freshCount + " live in last 5 min) · Auto-refresh every 5s · Last reload " + new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });
      if (statusEl.textContent !== nextStatus) statusEl.textContent = nextStatus;
    }
    if (listEl) {
      const nextListHtml = items.map(({ row, name, roleText, areaTeam, fresh, age }) =>
        '<div class="item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;"><div><b>' + esc(name) +
        '</b> <span class="badge">' + esc(roleText) + '</span>' +
        ' <span class="sess-badge ' + (fresh ? "now" : "") + '"' + (fresh ? "" : ' style="background:#94a3b8;"') + ">" + (fresh ? "LIVE" : "STALE") + "</span>" +
        '<div class="muted">' + esc(age) + " · " + esc(fmtDate(row.updated_at)) + (areaTeam ? " · " + esc(areaTeam) : "") + "</div>" +
        '<div class="muted" style="font-size:11px;">GPS: ' + Number(row.latitude).toFixed(5) + ", " + Number(row.longitude).toFixed(5) + "</div></div>" +
        '<div class="inline-actions" style="margin-top:0"><button class="gray small-btn" type="button" onclick="focusLiveEmployee(\'' + esc(row.user_id) + '\')">📍 Focus</button>' +
        '<a href="https://www.google.com/maps?q=' + encodeURIComponent(row.latitude + "," + row.longitude) + '" target="_blank" rel="noopener">Open</a></div></div>'
      ).join("") || '<p class="muted">No matching locations yet.</p>';
      if (listEl.dataset.lastHtml !== nextListHtml) {
        listEl.dataset.lastHtml = nextListHtml;
        listEl.innerHTML = nextListHtml;
      }
    }
  } catch (err: any) {
    if (statusEl) statusEl.textContent = "Could not load Google Live Map: " + (err?.message || err);
    renderLiveOnlineMembersList();
    renderLiveRegionChart();
  } finally {
    liveBusy = false;
  }
}

let siteMapInstance: google.maps.Map | null = null;
let siteMapContainerEl: HTMLElement | null = null;
let siteMapMarker: any = null;
let siteOriginMarker: any = null;
let siteMapInfoWindow: google.maps.InfoWindow | null = null;
let siteMapPolylines: google.maps.Polyline[] = [];
let siteMarkerClusterer: MarkerClusterer | null = null;
let siteClusterMarkers: any[] = [];
let siteLastClusterArgs: { excludeSiteId?: string | null; fitAll?: boolean } | null = null;
let siteLastDestPos: { lat: number; lng: number } | null = null;
let siteLastRouteBounds: google.maps.LatLngBounds | null = null;
const siteLocationCache = new Map<
  string,
  { lat: number; lng: number; displayName: string; formattedAddress: string; city?: string; regionHint?: string; photoUrl?: string }
>();
let placesTextSearchDenied = false;
let siteMapLazyObserver: IntersectionObserver | null = null;
let siteMapWasActivated = false;
let lastSiteMapArgs: {
  containerId: string;
  query: string;
  siteTitle: string;
  statusElId?: string;
  fallbackQueries?: string[];
} | null = null;

function clearSiteMapPolylines(): void {
  siteMapPolylines.forEach(p => { try { p.setMap(null); } catch {} });
  siteMapPolylines = [];
  siteLastRouteBounds = null;
}

function buildOriginPinElement(): HTMLElement {
  const el = document.createElement("div");
  el.textContent = "YOU";
  el.style.cssText =
    "padding:3px 7px;border-radius:999px;background:#22c55e;color:#fff;font-size:10px;font-weight:800;" +
    "border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.45);";
  return el;
}

function buildSitePinElement(label: string, selected: boolean): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "site-pin-wrap" + (selected ? " is-selected" : "");

  const pulse = document.createElement("div");
  pulse.className = "site-pin-pulse";

  const core = document.createElement("div");
  core.className = "site-pin-core";

  const tag = document.createElement("div");
  tag.className = "site-pin-label";
  tag.textContent = label || "Work Site";

  wrap.appendChild(pulse);
  wrap.appendChild(core);
  wrap.appendChild(tag);
  return wrap;
}

export function setSiteMapLayer(layer: "roadmap" | "satellite"): void {
  const normalized: "roadmap" | "satellite" = layer === "satellite" ? "satellite" : "roadmap";
  runtime.siteMapLayer = normalized;
  document.querySelectorAll<HTMLElement>("[data-site-map-layer]").forEach(btn => {
    btn.classList.toggle("active", (btn.dataset.siteMapLayer || "roadmap") === normalized);
  });
  if (siteMapInstance) {
    siteMapInstance.setMapTypeId(normalized === "satellite" ? "hybrid" : "roadmap");
  }
}

async function ensureSiteMapInstance(containerId: string) {
  const container = $(containerId);
  if (!container) return null;
  const libs = await loadGoogleMapsLibraries();
  if (!siteMapInstance || siteMapContainerEl !== container) {
    siteMapContainerEl = container;
    const mapId = getGoogleMapId();
    siteMapInstance = new libs.Map(container, {
      center: { lat: 10.3157, lng: 123.8854 },
      zoom: 12,
      ...(mapId ? { mapId } : {}),
      mapTypeId: runtime.siteMapLayer === "satellite" ? "hybrid" : "roadmap",
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true,
      gestureHandling: "cooperative",
      internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
    } as any);
    siteMapInfoWindow = new libs.InfoWindow();
    siteMapMarker = null;
    siteOriginMarker = null;
  }
  setSiteMapLayer(runtime.siteMapLayer || "roadmap");
  return { container, ...libs };
}

function buildSiteClusterBadgeElement(count: number): HTMLElement {
  const size = count >= 10 ? 48 : 42;
  const el = document.createElement("div");
  el.textContent = String(count);
  el.title = `${count} sites in this area — tap to zoom in`;
  el.style.cssText =
    `width:${size}px;height:${size}px;border-radius:50%;display:grid;place-items:center;` +
    `font-weight:900;font-size:${count >= 100 ? 13 : 15}px;color:#ffffff;cursor:pointer;` +
    `background:linear-gradient(135deg,#1e6cf2,#0ea5e9);` +
    `border:3px solid #ffffff;box-shadow:0 0 0 5px rgba(30,108,242,0.28),0 6px 16px rgba(0,0,0,0.45);`;
  return el;
}

function clearSiteClusterLayer(): void {
  if (siteMarkerClusterer) {
    try { siteMarkerClusterer.clearMarkers(); } catch {}
    try { siteMarkerClusterer.setMap(null); } catch {}
    siteMarkerClusterer = null;
  }
  siteClusterMarkers.forEach(m => {
    removeMapMarker(m);
  });
  siteClusterMarkers = [];
}

function updateSiteMapClusterButton(): void {
  const btn = $("siteMapClusterToggleBtn");
  if (!btn) return;
  const on = Boolean(runtime.siteMapClusterEnabled);
  btn.textContent = on ? "🧩 Cluster: ON" : "📍 Cluster: OFF";
  btn.classList.toggle("active", on);
}

export async function renderClusteredSiteMarkers(opts: {
  excludeSiteId?: string | null;
  fitAll?: boolean;
  resolveMissing?: boolean;
} = {}): Promise<{ totalPinned: number; cityCount: number }> {
  if (!siteMapInstance) return { totalPinned: 0, cityCount: 0 };
  siteLastClusterArgs = { excludeSiteId: opts.excludeSiteId ?? null, fitAll: Boolean(opts.fitAll) };
  const { AdvancedMarkerElement, InfoWindow, LatLngBounds, Place } = await loadGoogleMapsLibraries();
  if (!siteMapInfoWindow) siteMapInfoWindow = new InfoWindow();

  clearSiteClusterLayer();

  const sitesPool = [...(state.sites || [])];
  if (opts.resolveMissing) {
    const missing = sitesPool.filter(s => {
      const lat = Number(s?.latitude);
      const lng = Number(s?.longitude);
      return !(s?.latitude !== null && s?.latitude !== undefined && s?.longitude !== null && s?.longitude !== undefined && Number.isFinite(lat) && Number.isFinite(lng));
    });
    for (let i = 0; i < Math.min(missing.length, 16); i += 4) {
      const batch = missing.slice(i, i + 4);
      await Promise.all(
        batch.map(async site => {
          const { primary, fallbacks } = buildSiteCandidates(site);
          const res = await resolveCoordsByQueries(Place, primary, site.name, fallbacks, site);
          if (res && Number.isFinite(res.lat) && Number.isFinite(res.lng)) {
            site.latitude = res.lat;
            site.longitude = res.lng;
          }
        })
      );
    }
  }

  const targetSites = sitesPool.filter(s => {
    if (opts.excludeSiteId && String(s.id) === String(opts.excludeSiteId)) return false;
    const lat = Number(s?.latitude);
    const lng = Number(s?.longitude);
    return s?.latitude !== null && s?.latitude !== undefined && s?.longitude !== null && s?.longitude !== undefined && Number.isFinite(lat) && Number.isFinite(lng);
  });

  const bounds = new LatLngBounds();
  const cities = new Set<string>();
  const clusterMarkers: any[] = [];
  const useAdvanced = canUseAdvancedMarkers(siteMapInstance, AdvancedMarkerElement);

  targetSites.forEach(site => {
    const pos = { lat: Number(site.latitude), lng: Number(site.longitude) };
    bounds.extend(pos);
    if (site.city) cities.add(String(site.city).trim().toLowerCase());
    const isSelected = Boolean(runtime.selectedSiteId && String(site.id) === String(runtime.selectedSiteId));
    const marker: any = useAdvanced && AdvancedMarkerElement
      ? new AdvancedMarkerElement({
          map: runtime.siteMapClusterEnabled ? undefined : siteMapInstance!,
          position: pos,
          title: String(site.name || "Work Site"),
          content: buildSitePinElement(String(site.name || "Work Site"), isSelected),
        })
      : new google.maps.Marker({
          map: runtime.siteMapClusterEnabled ? undefined : siteMapInstance!,
          position: pos,
          title: String(site.name || "Work Site"),
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: isSelected ? 10 : 8,
            fillColor: isSelected ? "#1e6cf2" : "#0ea5e9",
            fillOpacity: 1,
            strokeColor: "#ffffff",
            strokeWeight: 2,
          },
        });
    const dist = runtime.siteDistances[String(site.id)];
    const distLine = dist?.status === "ready" && dist.distanceText
      ? `<div style="margin-top:3px;color:#15803d;font-weight:700;">🚗 ${esc(dist.distanceText)}${dist.durationText ? ` · ${esc(dist.durationText)}` : ""}</div>`
      : "";
    const unitsCount = (state.units || []).filter(u => String(u.site_id) === String(site.id)).length;
    const infoHtml =
      `<div style="font-size:13px;line-height:1.4;min-width:190px;">` +
        `<b>${esc(site.name || "Work Site")}</b>` +
        (site.city || site.region ? `<br><span style="color:#475569;">${esc([site.city, site.region].filter(Boolean).join(" · "))}</span>` : "") +
        (site.address ? `<br><small style="color:#64748b;">${esc(site.address)}</small>` : "") +
        distLine +
        `<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">` +
          `<button type="button" style="padding:4px 9px;border-radius:8px;border:0;background:#1e6cf2;color:#fff;font-weight:700;font-size:11.5px;cursor:pointer;" onclick="openSiteOnMap('${esc(site.id)}')">🧭 Route Here</button>` +
          `<button type="button" style="padding:4px 9px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-weight:700;font-size:11.5px;cursor:pointer;" onclick="closeSiteMapOverlay();openSiteUnitsOverlay('${esc(site.id)}')">🛗 Units (${unitsCount})</button>` +
        `</div>` +
      `</div>`;
    marker.addListener("click", () => {
      if (!siteMapInstance || !siteMapInfoWindow) return;
      siteMapInfoWindow.setContent(infoHtml);
      openMapInfoWindow(siteMapInfoWindow, siteMapInstance, marker);
    });
    clusterMarkers.push(marker);
  });

  siteClusterMarkers = clusterMarkers;
  updateSiteMapClusterButton();

  if (runtime.siteMapClusterEnabled && clusterMarkers.length) {
    siteMarkerClusterer = new MarkerClusterer({
      map: siteMapInstance,
      markers: clusterMarkers,
      algorithm: new SuperClusterAlgorithm({ radius: 68, maxZoom: 15 }),
      renderer: {
        render: ({ count, position }) =>
          useAdvanced && AdvancedMarkerElement
            ? new AdvancedMarkerElement({
                position,
                content: buildSiteClusterBadgeElement(count),
                zIndex: 1000 + count,
              })
            : new google.maps.Marker({
                position,
                label: { text: String(count), color: "#ffffff", fontWeight: "800", fontSize: count >= 100 ? "11px" : "13px" },
                zIndex: 1000 + count,
                icon: {
                  path: google.maps.SymbolPath.CIRCLE,
                  scale: count >= 10 ? 21 : 18,
                  fillColor: "#1e6cf2",
                  fillOpacity: 1,
                  strokeColor: "#ffffff",
                  strokeWeight: 3,
                },
              }),
      },
    });
  }

  if (opts.fitAll && targetSites.length) {
    if (targetSites.length === 1) {
      siteMapInstance.setCenter({ lat: Number(targetSites[0].latitude), lng: Number(targetSites[0].longitude) });
      siteMapInstance.setZoom(15);
    } else {
      siteMapInstance.fitBounds(bounds, 48);
    }
  }

  return { totalPinned: targetSites.length, cityCount: cities.size };
}

export function toggleSiteMapCluster(): void {
  runtime.siteMapClusterEnabled = !runtime.siteMapClusterEnabled;
  updateSiteMapClusterButton();
  if (siteMapInstance && siteLastClusterArgs) {
    void renderClusteredSiteMarkers(siteLastClusterArgs);
  }
}

export async function openAllSitesClusteredMap(): Promise<void> {
  if (runtime.currentPage !== "sites") {
    hooks.go?.("sites", { skipScrollReset: true });
  }
  $("siteMapOverlay")?.classList.remove("hidden");
  $("siteMapCard")?.classList.remove("hidden");
  const ttl = $("siteMapTitle");
  if (ttl) ttl.textContent = "📍 All Work Sites (Clustered Map)";
  const statusEl = $("siteMapStatus");
  const dirBox = $("siteMapDirections");
  if (statusEl) statusEl.textContent = "Clustering work sites across the Philippines…";
  if (dirBox) dirBox.innerHTML = "";
  lastSiteMapArgs = null;
  siteLastDestPos = null;
  clearSiteMapPolylines();
  removeMapMarker(siteMapMarker);
  removeMapMarker(siteOriginMarker);

  try {
    initSiteMapControls();
    await ensureSiteMapInstance("siteGoogleMap");
    if (!siteMapInstance) return;
    try { google.maps.event.trigger(siteMapInstance, "resize"); } catch {}
    const res = await renderClusteredSiteMarkers({ excludeSiteId: null, fitAll: true, resolveMissing: true });
    if (statusEl) {
      statusEl.textContent = res.totalPinned
        ? `🧩 Showing ${res.totalPinned} pinned site(s)${res.cityCount ? ` across ${res.cityCount} city/cities` : ""} · Close pins automatically cluster together. Tap any cluster to zoom in or tap a pin to route.`
        : "No site coordinates resolved yet. Tap \"View on Map\" or edit a site to add its map pin.";
    }
    if (dirBox) {
      dirBox.innerHTML =
        `<div class="inline-actions" style="margin-top:0;">` +
        `<button class="gray small-btn" type="button" onclick="openAllSitesClusteredMap()">🔄 Fit All Sites</button>` +
        `<button class="gray small-btn" type="button" onclick="toggleSiteMapCluster()">${runtime.siteMapClusterEnabled ? "🧩 Clustering Enabled" : "📍 Clustering Off"}</button>` +
        `</div>`;
    }
  } catch (err: any) {
    if (statusEl) statusEl.textContent = "Unable to load clustered sites map: " + (err?.message || err);
  }
}

export async function initSitesMapOverview(): Promise<void> {
  const container = $("siteGoogleMap");
  if (!container) return;
  if (siteMapLazyObserver) {
    siteMapLazyObserver.disconnect();
    siteMapLazyObserver = null;
  }
  siteMapWasActivated = true;
  initSiteMapControls();
  const statusEl = $("siteMapStatus");
  const dirBox = $("siteMapDirections");
  try {
    await ensureSiteMapInstance("siteGoogleMap");
    if (!lastSiteMapArgs) {
      const res = await renderClusteredSiteMarkers({ excludeSiteId: null, fitAll: true });
      if (statusEl) {
        statusEl.textContent = res.totalPinned
          ? `🧩 ${res.totalPinned} sites clustered on map. Tap a cluster or tap "View on Map" on any site.`
          : "Search an address above or tap \"View on Map\" on any site below.";
      }
      if (dirBox && !dirBox.innerHTML.trim()) dirBox.innerHTML = "";
    }
  } catch (err: any) {
    if (statusEl) {
      statusEl.textContent = "Unable to load map right now: " + (err?.message || err);
    }
  }
}

export function scheduleSiteMapLazyInit(): void {
  const pageEl = $("page-sites");
  const overlayEl = $("siteMapOverlay");
  const container = $("siteGoogleMap");
  if (!pageEl || !container || pageEl.classList.contains("hidden") || overlayEl?.classList.contains("hidden") || runtime.currentPage !== "sites") {
    return;
  }

  if (siteMapInstance) {
    siteMapWasActivated = true;
    try {
      google.maps.event.trigger(siteMapInstance, "resize");
    } catch {}
    void hooks.refreshVisibleSiteDistances?.();
    return;
  }

  const statusEl = $("siteMapStatus");
  if (statusEl && !lastSiteMapArgs) {
    statusEl.textContent = "Google Maps will initialize automatically once visible on screen…";
  }

  const activateNow = () => {
    if (siteMapLazyObserver) {
      siteMapLazyObserver.disconnect();
      siteMapLazyObserver = null;
    }
    if (runtime.currentPage !== "sites" || pageEl.classList.contains("hidden")) return;
    siteMapWasActivated = true;
    void initSitesMapOverview().then(() => {
      void hooks.refreshVisibleSiteDistances?.();
    });
  };

  if (siteMapLazyObserver) {
    siteMapLazyObserver.disconnect();
    siteMapLazyObserver = null;
  }

  if (typeof IntersectionObserver !== "undefined") {
    siteMapLazyObserver = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          activateNow();
        }
      },
      { root: null, rootMargin: "120px", threshold: 0.01 }
    );
    siteMapLazyObserver.observe(container);
  } else {
    requestAnimationFrame(() => activateNow());
  }
}

export function centerSiteMapOnSelected(): void {
  if (!siteMapInstance || !siteLastDestPos) return;
  siteMapInstance.panTo(siteLastDestPos);
  siteMapInstance.setCenter(siteLastDestPos);
  siteMapInstance.setZoom(16);
  if (siteMapInfoWindow && siteMapMarker) {
    openMapInfoWindow(siteMapInfoWindow, siteMapInstance, siteMapMarker);
  }
}

export function fitSiteMapRoute(): void {
  if (!siteMapInstance) return;
  if (siteLastRouteBounds) {
    siteMapInstance.fitBounds(siteLastRouteBounds, 48);
  } else {
    centerSiteMapOnSelected();
  }
}

async function getCurrentOriginLatLng(): Promise<{ lat: number; lng: number } | null> {
  if (lastKnownCoords && Date.now() - lastKnownCoords.updatedAt < 60000) {
    return { lat: lastKnownCoords.lat, lng: lastKnownCoords.lng };
  }
  if (navigator.geolocation) {
    const pos = await new Promise<GeolocationPosition | null>(resolve => {
      navigator.geolocation.getCurrentPosition(
        p => resolve(p),
        () => {
          navigator.geolocation.getCurrentPosition(
            p2 => resolve(p2),
            () => resolve(null),
            { enableHighAccuracy: false, maximumAge: 60000, timeout: 5000 }
          );
        },
        { enableHighAccuracy: true, maximumAge: 20000, timeout: 6000 }
      );
    });
    if (pos) {
      handleGeoFix(pos, false);
      return { lat: pos.coords.latitude, lng: pos.coords.longitude };
    }
  }
  if (lastKnownCoords) {
    return { lat: lastKnownCoords.lat, lng: lastKnownCoords.lng };
  }
  if (state.userId && runtime.client) {
    try {
      const { data } = await runtime.client
        .from("employee_locations")
        .select("latitude,longitude")
        .eq("user_id", state.userId)
        .maybeSingle();
      if (data && Number.isFinite(+data.latitude) && Number.isFinite(+data.longitude)) {
        return { lat: +data.latitude, lng: +data.longitude };
      }
    } catch {}
  }
  return null;
}

export function getCachedUserGpsCoords(): { lat: number; lng: number; acc: number } | null {
  if (!lastKnownCoords) return null;
  return { lat: lastKnownCoords.lat, lng: lastKnownCoords.lng, acc: lastKnownCoords.acc };
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function resolveSiteCoordinatesByName(siteName: string): Promise<{ lat: number; lng: number; name: string } | null> {
  const query = String(siteName || "").trim();
  if (!query || /^eesi field site$/i.test(query)) return null;
  const low = query.toLowerCase();
  const site =
    (state.sites || []).find(s => String(s.name || "").trim().toLowerCase() === low) ||
    (state.sites || []).find(s => {
      const n = String(s.name || "").trim().toLowerCase();
      return n && (n.includes(low) || (n.length >= 4 && low.includes(n)));
    });
  if (!site) return null;

  const lat = Number(site.latitude);
  const lng = Number(site.longitude);
  if (site.latitude !== null && site.latitude !== undefined && site.longitude !== null && site.longitude !== undefined && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { lat, lng, name: site.name };
  }

  const resolved = await resolveSiteAddressAndPin({
    name: site.name,
    address: site.address || "",
    city: site.city || "",
    region: site.region || "",
  });
  if (
    resolved &&
    resolved.lat !== null &&
    resolved.lng !== null &&
    Number.isFinite(resolved.lat) &&
    Number.isFinite(resolved.lng)
  ) {
    site.latitude = resolved.lat;
    site.longitude = resolved.lng;
    return { lat: resolved.lat, lng: resolved.lng, name: site.name };
  }
  return null;
}

function formatDurationMs(msRaw: unknown): string {
  const ms = Number(msRaw || 0);
  if (!ms || isNaN(ms)) return "";
  const totalMin = Math.max(1, Math.round(ms / 60000));
  if (totalMin < 60) return `${totalMin} min`;
  const hrs = Math.floor(totalMin / 60);
  const rem = totalMin % 60;
  return rem ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

function formatDistanceMeters(metersRaw: unknown): string {
  const m = Number(metersRaw || 0);
  if (!m || isNaN(m)) return "";
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

export function setSiteMapTravelMode(mode: "DRIVING" | "WALKING" | "TWO_WHEELER"): void {
  runtime.siteMapTravelMode = mode;
  if (lastSiteMapArgs) {
    void openSiteGoogleMap(
      lastSiteMapArgs.containerId,
      lastSiteMapArgs.query,
      lastSiteMapArgs.siteTitle,
      lastSiteMapArgs.statusElId,
      lastSiteMapArgs.fallbackQueries
    );
  }
}

function isGenericRegionQuery(q: string): boolean {
  return /^(?:(?:luzon|visayas|mindanao|philippines)\s*,?\s*)+$/i.test(String(q || "").trim());
}

function buildSiteCandidates(site: any): { primary: string; fallbacks: string[] } {
  const rawName = String(site?.name || "").trim();
  const cleanName = rawName.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  const addr = String(site?.address || "").trim();
  const city = String(site?.city || "").trim();
  const reg = String(site?.region || "").trim();

  const rawList = [
    [rawName, addr, city, "Philippines"].filter(Boolean).join(", "),
    [cleanName, addr, city, "Philippines"].filter(Boolean).join(", "),
    [cleanName, city, "Philippines"].filter(Boolean).join(", "),
    [rawName, addr, city, reg, "Philippines"].filter(Boolean).join(", "),
    addr || city ? [addr, city, "Philippines"].filter(Boolean).join(", ") : "",
    cleanName ? `${cleanName}, Philippines` : "",
    rawName ? `${rawName}, Philippines` : "",
    city ? `${city}, Philippines` : "",
  ]
    .map(s => s.trim())
    .filter(s => s && !isGenericRegionQuery(s));

  const unique = [...new Set(rawList)];
  return {
    primary: unique[0] || rawName || addr || city || "",
    fallbacks: unique.slice(1),
  };
}

export function inferPhRegionFromTextOrCoords(text: string, lat?: number, lng?: number): "Luzon" | "Visayas" | "Mindanao" {
  const low = String(text || "").toLowerCase();
  if (/(davao|cagayan de oro|zamboanga|general santos|gensan|butuan|iligan|surigao|cotabato|mindanao|dipolog|pagadian|tagum|koronadal|valencia|malaybalay|caraga|soccsksargen|barmm|bukidnon|agusan|misamis)/i.test(low)) {
    return "Mindanao";
  }
  if (/(cebu|mandaue|lapu-lapu|talisay|consolacion|liloan|iloilo|bacolod|negros|tacloban|ormoc|bohol|tagbilaran|dumaguete|kalibo|boracay|aklan|capiz|roxas|leyte|samar|visayas|bantayan|camotes|siquijor|antique|guimaras)/i.test(low)) {
    return "Visayas";
  }
  if (/(manila|makati|taguig|bgc|pasig|ortigas|quezon city|mandaluyong|pasay|paranaque|para\u00f1aque|muntinlupa|alabang|las pinas|caloocan|marikina|san juan|valenzuela|tagaytay|cavite|laguna|batangas|rizal|bulacan|pampanga|clark|angeles|subic|zambales|baguio|benguet|tarlac|pangasinan|bicol|naga|legazpi|luzon|ncr|metro manila|ilocos|la union|isabela|cagayan|palawan|puerto princesa|mindoro)/i.test(low)) {
    return "Luzon";
  }
  if (typeof lat === "number" && Number.isFinite(lat)) {
    if (lat >= 12.6) return "Luzon";
    if (lat >= 9.15 && (lng === undefined || lng < 126.3)) return "Visayas";
    return "Mindanao";
  }
  return "Visayas";
}

function extractCityFromAddressComponents(
  components?: google.maps.places.AddressComponent[] | null,
  formattedAddress = ""
): string {
  if (Array.isArray(components) && components.length) {
    const findType = (t: string) => components.find(c => Array.isArray(c.types) && c.types.includes(t))?.longText || "";
    const picked =
      findType("locality") ||
      findType("administrative_area_level_3") ||
      findType("administrative_area_level_2") ||
      findType("sublocality_level_1");
    if (picked) return String(picked).trim();
  }
  const parts = String(formattedAddress || "").split(",").map(s => s.trim()).filter(Boolean);
  if (parts.length >= 3) {
    const cand = parts.find(p => /\bcity\b/i.test(p)) || parts[parts.length - 3];
    if (cand && !/philippines/i.test(cand)) return cand.replace(/^\d{4}\s+/, "").trim();
  }
  return "";
}

async function tryDirectClientGeocode(
  candidates: string[],
  siteTitle: string
): Promise<{ lat: number; lng: number; displayName: string; formattedAddress: string; city?: string; regionHint?: string } | null> {
  const cleaned = [...new Set(candidates.map(q => q.trim()).filter(q => q && !isGenericRegionQuery(q)))].slice(0, 4);
  for (const q of cleaned) {
    const queryWithPh = /philippines|\bph\b/i.test(q) ? q : `${q}, Philippines`;
    // 1) Photon (CORS-enabled OSM geocoder biased to Philippines)
    try {
      const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(queryWithPh)}&limit=1&lat=12.8797&lon=121.774`;
      const pRes = await fetch(pUrl);
      if (pRes.ok) {
        const pData: any = await pRes.json();
        const feat = pData?.features?.[0];
        const coords = feat?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          const lng = Number(coords[0]);
          const lat = Number(coords[1]);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            const props = feat?.properties || {};
            const formattedAddress = [props.name, props.street, props.district || props.suburb, props.city || props.county, props.state, props.country]
              .filter(Boolean)
              .filter((v, i, arr) => arr.indexOf(v) === i)
              .join(", ");
            const city = String(props.city || props.county || extractCityFromAddressComponents(null, formattedAddress) || "").trim();
            return {
              lat,
              lng,
              displayName: String(props.name || siteTitle),
              formattedAddress: formattedAddress || queryWithPh,
              city,
              regionHint: inferPhRegionFromTextOrCoords(`${siteTitle} ${city} ${formattedAddress}`, lat, lng),
            };
          }
        }
      }
    } catch {}

    // 2) Nominatim direct fallback
    try {
      const nUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=ph&limit=1&q=${encodeURIComponent(queryWithPh)}`;
      const nRes = await fetch(nUrl);
      if (nRes.ok) {
        const nList: any = await nRes.json();
        const hit = Array.isArray(nList) ? nList[0] : null;
        const lat = Number(hit?.lat);
        const lng = Number(hit?.lon);
        if (hit && Number.isFinite(lat) && Number.isFinite(lng)) {
          const addrObj = hit.address || {};
          const city = String(addrObj.city || addrObj.town || addrObj.municipality || addrObj.county || "").trim();
          const formattedAddress = String(hit.display_name || queryWithPh);
          return {
            lat,
            lng,
            displayName: String(hit.name || siteTitle),
            formattedAddress,
            city,
            regionHint: inferPhRegionFromTextOrCoords(`${siteTitle} ${city} ${formattedAddress}`, lat, lng),
          };
        }
      }
    } catch {}
  }
  return null;
}

async function fetchFallbackGeocode(
  candidates: string[],
  siteTitle: string
): Promise<{ lat: number; lng: number; displayName: string; formattedAddress: string; city?: string; regionHint?: string } | null> {
  const usable = candidates.map(c => c.trim()).filter(c => c && !isGenericRegionQuery(c));
  if (!usable.length) return null;
  try {
    const res = await fetch("/api/geocode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queries: usable }),
    });
    if (res.ok) {
      const data: any = await res.json();
      const lat = Number(data?.lat);
      const lng = Number(data?.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const formattedAddress = String(data?.formattedAddress || "");
        const city = String(data?.city || extractCityFromAddressComponents(null, formattedAddress) || "").trim();
        return {
          lat,
          lng,
          displayName: String(data?.displayName || siteTitle),
          formattedAddress,
          city,
          regionHint: String(data?.regionHint || inferPhRegionFromTextOrCoords(`${siteTitle} ${city} ${formattedAddress}`, lat, lng)),
        };
      }
    }
  } catch {}
  return await tryDirectClientGeocode(usable, siteTitle);
}

export async function fetchReverseGeocode(
  lat: number,
  lng: number
): Promise<{ lat: number; lng: number; formattedAddress: string; city: string; regionHint: "Luzon" | "Visayas" | "Mindanao" } | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  try {
    const res = await fetch("/api/geocode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat, lng }),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const formattedAddress = String(data?.formattedAddress || `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    const city = String(data?.city || extractCityFromAddressComponents(null, formattedAddress) || "").trim();
    const regionHint = inferPhRegionFromTextOrCoords(`${city} ${formattedAddress}`, lat, lng);
    return { lat, lng, formattedAddress, city, regionHint };
  } catch {
    return null;
  }
}

async function resolveCoordsByQueries(
  Place: typeof google.maps.places.Place,
  query: string,
  siteTitle: string,
  fallbackQueries: string[] = [],
  siteHint?: { latitude?: unknown; longitude?: unknown; address?: string | null; city?: string | null; region?: string | null }
): Promise<{ lat: number; lng: number; displayName: string; formattedAddress: string; city?: string; regionHint?: string; photoUrl?: string; errorMsg?: string } | null> {
  const hintLat = Number(siteHint?.latitude);
  const hintLng = Number(siteHint?.longitude);
  if (
    siteHint?.latitude !== null &&
    siteHint?.latitude !== undefined &&
    siteHint?.latitude !== "" &&
    siteHint?.longitude !== null &&
    siteHint?.longitude !== undefined &&
    siteHint?.longitude !== "" &&
    Number.isFinite(hintLat) &&
    Number.isFinite(hintLng)
  ) {
    return {
      lat: hintLat,
      lng: hintLng,
      displayName: siteTitle,
      formattedAddress: [siteHint.address, siteHint.city, siteHint.region].filter(Boolean).join(", "),
      city: siteHint.city || "",
      regionHint: siteHint.region || inferPhRegionFromTextOrCoords(`${siteHint.address || ""} ${siteHint.city || ""}`, hintLat, hintLng),
    };
  }

  const cacheKey = query.trim().toLowerCase();
  const cached = siteLocationCache.get(cacheKey);
  if (cached) return cached;
  let lastErr = "";
  const candidates = [...new Set([query, ...fallbackQueries].map(q => q.trim()).filter(Boolean))];

  if (!placesTextSearchDenied) {
    for (const q of candidates) {
      try {
        const { places } = await Place.searchByText({
          textQuery: q,
          fields: ["displayName", "location", "formattedAddress", "addressComponents", "photos"],
          maxResultCount: 1,
          internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
        } as any);
        const match = places?.[0];
        if (match?.location) {
          const lat = typeof match.location.lat === "function" ? match.location.lat() : Number((match.location as any).lat);
          const lng = typeof match.location.lng === "function" ? match.location.lng() : Number((match.location as any).lng);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            const formattedAddress = match.formattedAddress || "";
            const city = extractCityFromAddressComponents(match.addressComponents, formattedAddress);
            let photoUrl = "";
            try {
              const firstPhoto: any = Array.isArray((match as any).photos) ? (match as any).photos[0] : null;
              if (firstPhoto && typeof firstPhoto.getURI === "function") {
                photoUrl = String(firstPhoto.getURI({ maxWidth: 800, maxHeight: 600 }) || "");
              }
            } catch {}
            const resolved = {
              lat,
              lng,
              displayName: match.displayName || siteTitle,
              formattedAddress,
              city,
              regionHint: inferPhRegionFromTextOrCoords(`${q} ${city} ${formattedAddress}`, lat, lng),
              ...(photoUrl ? { photoUrl } : {}),
            };
            siteLocationCache.set(cacheKey, resolved);
            return resolved;
          }
        }
      } catch (err: any) {
        lastErr = err?.message || String(err || "");
        if (/PERMISSION_DENIED|Permission denied|not activated|API_KEY/i.test(lastErr)) {
          placesTextSearchDenied = true;
          break;
        }
      }
    }
  }

  const fb = await fetchFallbackGeocode(candidates, siteTitle);
  if (fb) {
    siteLocationCache.set(cacheKey, fb);
    return fb;
  }

  return lastErr ? { lat: NaN, lng: NaN, displayName: siteTitle, formattedAddress: "", errorMsg: lastErr } : null;
}

export async function resolveSiteAddressAndPin(opts: {
  name: string;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  lat?: number | null;
  lng?: number | null;
}): Promise<{
  address: string;
  city: string;
  region: "Luzon" | "Visayas" | "Mindanao";
  lat: number | null;
  lng: number | null;
  displayName: string;
  photoUrl?: string;
} | null> {
  const cleanName = String(opts.name || "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  const givenLat = opts.lat !== null && opts.lat !== undefined && Number.isFinite(Number(opts.lat)) ? Number(opts.lat) : null;
  const givenLng = opts.lng !== null && opts.lng !== undefined && Number.isFinite(Number(opts.lng)) ? Number(opts.lng) : null;

  if (givenLat !== null && givenLng !== null) {
    let address = String(opts.address || "").trim();
    let city = String(opts.city || "").trim();
    let region = (opts.region as "Luzon" | "Visayas" | "Mindanao") || inferPhRegionFromTextOrCoords(`${address} ${city}`, givenLat, givenLng);
    if (!address || !city) {
      const rev = await fetchReverseGeocode(givenLat, givenLng);
      if (rev) {
        if (!address && rev.formattedAddress) address = rev.formattedAddress;
        if (!city && rev.city) city = rev.city;
        if (!opts.region) region = rev.regionHint;
      }
    }
    return { address, city, region, lat: givenLat, lng: givenLng, displayName: cleanName || opts.name };
  }

  const rawName = String(opts.name || "").trim();
  const addr = String(opts.address || "").trim();
  const city = String(opts.city || "").trim();
  const queries = [...new Set([
    [rawName, addr, city, "Philippines"].filter(Boolean).join(", "),
    [cleanName, addr, city, "Philippines"].filter(Boolean).join(", "),
    [cleanName, city, "Philippines"].filter(Boolean).join(", "),
    addr || city ? [addr, city, "Philippines"].filter(Boolean).join(", ") : "",
    cleanName ? `${cleanName}, Philippines` : "",
    rawName ? `${rawName}, Philippines` : "",
  ].map(q => q.trim()).filter(q => q && !isGenericRegionQuery(q)))];

  if (!queries.length) return null;

  try {
    const { Place } = await loadGoogleMapsLibraries();
    const res = await resolveCoordsByQueries(Place, queries[0], rawName || cleanName, queries.slice(1));
    if (res && Number.isFinite(res.lat) && Number.isFinite(res.lng)) {
      const address = String(addr || res.formattedAddress || "").trim();
      const resolvedCity = String(city || res.city || extractCityFromAddressComponents(null, res.formattedAddress) || "").trim();
      const region = inferPhRegionFromTextOrCoords(`${rawName} ${address} ${resolvedCity}`, res.lat, res.lng);
      return {
        address,
        city: resolvedCity,
        region,
        lat: res.lat,
        lng: res.lng,
        displayName: res.displayName || rawName,
        ...(res.photoUrl ? { photoUrl: res.photoUrl } : {}),
      };
    }
  } catch {}

  const fb = await fetchFallbackGeocode(queries, rawName || cleanName);
  if (fb) {
    const address = String(addr || fb.formattedAddress || "").trim();
    const resolvedCity = String(city || fb.city || "").trim();
    const region = inferPhRegionFromTextOrCoords(`${rawName} ${address} ${resolvedCity}`, fb.lat, fb.lng);
    return { address, city: resolvedCity, region, lat: fb.lat, lng: fb.lng, displayName: fb.displayName || rawName };
  }
  return null;
}

export async function resolveSiteAutoPhotoUrl(opts: {
  name: string;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
  placesPhotoUrl?: string | null;
}): Promise<{ photoUrl: string; source: string } | null> {
  if (opts.placesPhotoUrl && String(opts.placesPhotoUrl).startsWith("http")) {
    return { photoUrl: String(opts.placesPhotoUrl), source: "google_places" };
  }
  try {
    const res = await fetch("/api/site-photo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: String(opts.name || "").trim(),
        city: String(opts.city || "").trim(),
        lat: opts.lat,
        lng: opts.lng,
      }),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    if (data?.photoUrl) {
      return { photoUrl: String(data.photoUrl), source: String(data.source || "auto") };
    }
  } catch {}
  return null;
}

export async function createSiteAutoSnapshotFile(
  siteName: string,
  city: string,
  lat: number | null,
  lng: number | null
): Promise<File | null> {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 420;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    let drewTile = false;
    if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
      const tileUrl = `/api/site-photo?tile=1&z=16&lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`;
      drewTile = await new Promise<boolean>(resolve => {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(true);
        };
        img.onerror = () => resolve(false);
        img.src = tileUrl;
      });
    }

    if (!drewTile) {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, "#0b1a36");
      grad.addColorStop(1, "#1e6cf2");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
      }
    }

    // Pin marker at center
    const cx = canvas.width / 2;
    const cy = canvas.height / 2 - 14;
    ctx.beginPath();
    ctx.arc(cx, cy + 28, 12, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(30, 108, 242, 0.35)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 20, Math.PI, 0, false);
    ctx.lineTo(cx, cy + 32);
    ctx.closePath();
    ctx.fillStyle = "#ef4444";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    // Bottom info banner
    const bannerGrad = ctx.createLinearGradient(0, canvas.height - 105, 0, canvas.height);
    bannerGrad.addColorStop(0, "rgba(6, 15, 34, 0)");
    bannerGrad.addColorStop(0.45, "rgba(6, 15, 34, 0.82)");
    bannerGrad.addColorStop(1, "rgba(6, 15, 34, 0.96)");
    ctx.fillStyle = bannerGrad;
    ctx.fillRect(0, canvas.height - 105, canvas.width, 105);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px Arial, sans-serif";
    ctx.fillText((siteName || "EESI Work Site").slice(0, 36), 20, canvas.height - 44);

    ctx.fillStyle = "#93c5fd";
    ctx.font = "15px Arial, sans-serif";
    const sub = [city || "Philippines", lat !== null && lng !== null ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : ""].filter(Boolean).join(" · ");
    ctx.fillText(sub.slice(0, 56), 20, canvas.height - 18);

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(b => resolve(b), "image/jpeg", 0.86));
    if (!blob) return null;
    const safeSlug = String(siteName || "site").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 28) || "site";
    return new File([blob], `${safeSlug}-pin.jpg`, { type: "image/jpeg" });
  } catch {
    return null;
  }
}

let distanceRunSeq = 0;

export async function refreshVisibleSiteDistances(
  sitesList: any[] = state.sites,
  opts: { force?: boolean } = {}
): Promise<void> {
  if (!sitesList?.length) return;
  const runId = ++distanceRunSeq;

  const originCoords = await getCurrentOriginLatLng();
  if (runId !== distanceRunSeq) return;

  if (!originCoords) {
    sitesList.forEach(s => {
      runtime.siteDistances[String(s.id)] = {
        status: "no_gps",
        message: "Enable GPS to calculate driving distance",
      };
    });
    hooks.renderSites();
    return;
  }

  const originKey = `${originCoords.lat.toFixed(3)},${originCoords.lng.toFixed(3)}`;
  if (opts.force || (runtime.siteDistanceOriginKey && runtime.siteDistanceOriginKey !== originKey)) {
    runtime.siteDistances = {};
  }
  runtime.siteDistanceOriginKey = originKey;

  const toCompute = sitesList.filter(s => {
    const prev = runtime.siteDistances[String(s.id)];
    return opts.force || !prev || (prev.status !== "ready" && prev.status !== "no_route" && prev.status !== "loading");
  });
  if (!toCompute.length) return;

  toCompute.forEach(s => {
    runtime.siteDistances[String(s.id)] = { status: "loading" };
  });
  hooks.renderSites();

  try {
    const { Place, RouteMatrix, UnitSystem, spherical } = await loadGoogleMapsLibraries();
    if (runId !== distanceRunSeq) return;

    const resolvedList: Array<{ site: any; coords: { lat: number; lng: number } }> = [];
    const batchSize = 4;
    for (let i = 0; i < toCompute.length; i += batchSize) {
      if (runId !== distanceRunSeq) return;
      const chunk = toCompute.slice(i, i + batchSize);
      await Promise.all(
        chunk.map(async site => {
          const { primary, fallbacks } = buildSiteCandidates(site);
          const res = await resolveCoordsByQueries(Place, primary, site.name, fallbacks, site);
          if (res && Number.isFinite(res.lat) && Number.isFinite(res.lng)) {
            resolvedList.push({ site, coords: { lat: res.lat, lng: res.lng } });
          } else {
            runtime.siteDistances[String(site.id)] = {
              status: "error",
              message: "Site location not found",
            };
          }
        })
      );
    }

    if (runId !== distanceRunSeq) return;
    if (!resolvedList.length) {
      hooks.renderSites();
      return;
    }

    // Pre-sort by geometric distance and query RouteMatrix in chunks of up to 25 destinations
    const withStraight = resolvedList.map(item => ({
      ...item,
      straightKm: spherical.computeDistanceBetween(originCoords, item.coords) / 1000,
    }));
    withStraight.sort((a, b) => a.straightKm - b.straightKm);

    const matrixChunkSize = 25;
    for (let i = 0; i < withStraight.length; i += matrixChunkSize) {
      if (runId !== distanceRunSeq) return;
      const chunk = withStraight.slice(i, i + matrixChunkSize);
      try {
        const request: google.maps.routes.ComputeRouteMatrixRequest = {
          origins: [originCoords],
          destinations: chunk.map(c => c.coords),
          travelMode: "DRIVING" as any,
          units: UnitSystem.METRIC,
          fields: ["distanceMeters", "durationMillis", "condition"],
          internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
        } as any;
        const { matrix } = await RouteMatrix.computeRouteMatrix(request);
        const items = matrix?.rows?.[0]?.items || [];
        chunk.forEach((entry, idx) => {
          const item = items[idx];
          const sid = String(entry.site.id);
          if (item && item.condition === "ROUTE_EXISTS" && typeof item.distanceMeters === "number" && Number.isFinite(item.distanceMeters)) {
            const dMeters = item.distanceMeters;
            const dMillis = typeof item.durationMillis === "number" && Number.isFinite(item.durationMillis) ? item.durationMillis : undefined;
            runtime.siteDistances[sid] = {
              status: "ready",
              distanceMeters: dMeters,
              durationMillis: dMillis,
              distanceText: formatDistanceMeters(dMeters),
              durationText: formatDurationMs(dMillis),
              straightKm: entry.straightKm,
            };
          } else {
            runtime.siteDistances[sid] = {
              status: "no_route",
              straightKm: entry.straightKm,
              message: `No driving route (~${entry.straightKm.toFixed(0)} km straight-line)`,
            };
          }
        });
      } catch {
        chunk.forEach(entry => {
          const estMeters = Math.round(entry.straightKm * 1000);
          runtime.siteDistances[String(entry.site.id)] = {
            status: "ready",
            distanceMeters: estMeters,
            distanceText: `~${formatDistanceMeters(estMeters)} (est.)`,
            straightKm: entry.straightKm,
          };
        });
      }
    }
    if (runId === distanceRunSeq) hooks.renderSites();
  } catch {
    if (runId !== distanceRunSeq) return;
    toCompute.forEach(s => {
      if (runtime.siteDistances[String(s.id)]?.status === "loading") {
        runtime.siteDistances[String(s.id)] = { status: "error", message: "Distance unavailable" };
      }
    });
    hooks.renderSites();
  }
}

export async function openSiteGoogleMap(
  containerId: string,
  query: string,
  siteTitle: string,
  statusElId?: string,
  fallbackQueries: string[] = []
): Promise<void> {
  if (siteMapLazyObserver) {
    siteMapLazyObserver.disconnect();
    siteMapLazyObserver = null;
  }
  siteMapWasActivated = true;
  const statusEl = statusElId ? $(statusElId) : null;
  const dirBox = $("siteMapDirections");
  if (!$(containerId)) return;
  initSiteMapControls();
  lastSiteMapArgs = { containerId, query, siteTitle, statusElId, fallbackQueries };
  if (statusEl) statusEl.textContent = "Centering map on " + siteTitle + "…";
  if (dirBox) dirBox.innerHTML = '<p class="muted">Locating site & calculating live route…</p>';
  clearSiteMapPolylines();

  try {
    const setup = await ensureSiteMapInstance(containerId);
    if (!setup || !siteMapInstance) return;
    const { InfoWindow, AdvancedMarkerElement, LatLngBounds, Place, Route, spherical } = setup;

    if (!siteMapInfoWindow) siteMapInfoWindow = new InfoWindow();

    const matchedSite = state.sites.find(s =>
      (runtime.selectedSiteId && String(s.id) === String(runtime.selectedSiteId)) ||
      String(s.name || "").trim() === String(siteTitle || "").trim()
    );
    const originPromise = getCurrentOriginLatLng();
    const resolvedRaw = await resolveCoordsByQueries(Place, query, siteTitle, fallbackQueries, matchedSite);
    const placeErrorMsg = resolvedRaw?.errorMsg || "";
    const resolved = resolvedRaw && Number.isFinite(resolvedRaw.lat) && Number.isFinite(resolvedRaw.lng) ? resolvedRaw : null;

    const originCoords = await originPromise;

    if (!resolved) {
      removeMapMarker(siteMapMarker);
      siteLastDestPos = null;
      if (statusEl) {
        statusEl.textContent = placeErrorMsg
          ? "Unable to locate site on embedded map (" + placeErrorMsg + ")."
          : 'Could not pinpoint exact coordinates for "' + siteTitle + '" automatically.';
      }
      if (dirBox) {
        const gSearch = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
        dirBox.innerHTML = `<a class="btn small-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="${esc(gSearch)}" target="_blank" rel="noopener">Open in Google Maps ↗</a>`;
      }
      return;
    }

    if (matchedSite && (matchedSite.latitude == null || matchedSite.longitude == null)) {
      matchedSite.latitude = resolved.lat;
      matchedSite.longitude = resolved.lng;
    }

    // Render nearby sites cleanly via MarkerClusterer (excluding the focused site pin so its active pulse pin + route remain clear)
    void renderClusteredSiteMarkers({ excludeSiteId: matchedSite ? String(matchedSite.id) : null, fitAll: false });

    const destPos = { lat: resolved.lat, lng: resolved.lng };
    siteLastDestPos = destPos;

    // Always center the existing map component on the selected site location immediately
    try { google.maps.event.trigger(siteMapInstance, "resize"); } catch {}
    siteMapInstance.setCenter(destPos);
    siteMapInstance.panTo(destPos);
    siteMapInstance.setZoom(16);
    requestAnimationFrame(() => {
      if (siteMapInstance) {
        try { google.maps.event.trigger(siteMapInstance, "resize"); } catch {}
        siteMapInstance.setCenter(destPos);
        siteMapInstance.setZoom(16);
      }
    });

    siteMapMarker = upsertFlexibleMapPin({
      existing: siteMapMarker,
      map: siteMapInstance,
      position: destPos,
      title: resolved.displayName || siteTitle,
      content: buildSitePinElement(resolved.displayName || siteTitle, true),
      zIndex: 999,
      fallbackColor: "#1e6cf2",
      AdvancedMarkerElement,
    }).marker;

    const infoContent =
      `<div style="font-size:13px;line-height:1.4;"><b>${esc(resolved.displayName || siteTitle)}</b>` +
      (resolved.formattedAddress ? `<br><span>${esc(resolved.formattedAddress)}</span>` : "") +
      `</div>`;
    if (siteMapInfoWindow) {
      siteMapInfoWindow.setContent(infoContent);
      openMapInfoWindow(siteMapInfoWindow, siteMapInstance, siteMapMarker);
    }

    const gmapsExternalUrl = originCoords
      ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originCoords.lat + "," + originCoords.lng)}&destination=${encodeURIComponent(destPos.lat + "," + destPos.lng)}&travelmode=${runtime.siteMapTravelMode === "WALKING" ? "walking" : "driving"}`
      : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destPos.lat + "," + destPos.lng)}&travelmode=${runtime.siteMapTravelMode === "WALKING" ? "walking" : "driving"}`;

    const modeTabsHtml =
      `<div class="tabs" style="margin:0 0 8px;">` +
      (["DRIVING", "TWO_WHEELER", "WALKING"] as const)
        .map(mode => {
          const lbl = mode === "DRIVING" ? "🚗 Drive" : mode === "TWO_WHEELER" ? "🏍 Moto" : "🚶 Walk";
          return `<button type="button" class="${runtime.siteMapTravelMode === mode ? "active" : ""}" onclick="setSiteMapTravelMode('${mode}')">${lbl}</button>`;
        })
        .join("") +
      `</div>`;

    if (!originCoords) {
      removeMapMarker(siteOriginMarker);
      if (statusEl) {
        statusEl.textContent =
          (resolved.formattedAddress ? "📍 " + resolved.formattedAddress : "📍 " + (resolved.displayName || siteTitle)) +
          " · Turn on GPS for live route";
      }
      if (dirBox) {
        dirBox.innerHTML =
          modeTabsHtml +
          `<div class="muted" style="font-size:12px;margin-bottom:8px;">GPS location is unavailable right now. Allow location permission to show live turn-by-turn route from where you are.</div>` +
          `<div class="inline-actions" style="margin-top:0;">` +
          `<button class="gray small-btn" type="button" onclick="centerSiteMapOnSelected()">🎯 Center on Site</button>` +
          `<a class="btn small-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="${esc(gmapsExternalUrl)}" target="_blank" rel="noopener">🧭 Open Directions in Google Maps ↗</a>` +
          `</div>`;
      }
      return;
    }

    siteOriginMarker = upsertFlexibleMapPin({
      existing: siteOriginMarker,
      map: siteMapInstance,
      position: originCoords,
      title: "Your Current Location",
      content: buildOriginPinElement(),
      fallbackColor: "#22c55e",
      fallbackLabel: "YOU",
      AdvancedMarkerElement,
    }).marker;

    // Isolate route computation so routing issues (e.g. inter-island water crossings or traffic layer limits)
    // never break centering on the selected site.
    const mode = runtime.siteMapTravelMode || "DRIVING";
    let route: any = null;
    try {
      const basicReq: any = {
        origin: originCoords,
        destination: destPos,
        travelMode: mode,
        fields: ["path", "distanceMeters", "durationMillis", "viewport", "legs"],
        internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
      };
      if (mode === "DRIVING") {
        try {
          const trafficRes = await Route.computeRoutes({
            ...basicReq,
            routingPreference: "TRAFFIC_AWARE",
            extraComputations: ["TRAFFIC_ON_POLYLINE"],
            fields: ["path", "speedPaths", "distanceMeters", "durationMillis", "viewport", "legs"],
          });
          route = trafficRes.routes?.[0] || null;
        } catch {
          const fallbackRes = await Route.computeRoutes(basicReq);
          route = fallbackRes.routes?.[0] || null;
        }
      } else {
        const res = await Route.computeRoutes(basicReq);
        route = res.routes?.[0] || null;
      }
    } catch {
      route = null;
    }

    if (route) {
      try {
        const polylines = route.createPolylines({
          map: siteMapInstance,
          polylineOptions: {
            strokeColor: "#2f8cff",
            strokeWeight: 6,
            strokeOpacity: 0.9,
          },
        } as any);
        if (Array.isArray(polylines)) siteMapPolylines.push(...polylines);
        else if (polylines) siteMapPolylines.push(polylines as any);
      } catch {}

      if (route.viewport) {
        siteLastRouteBounds = route.viewport;
      } else {
        const bounds = new LatLngBounds();
        bounds.extend(originCoords);
        bounds.extend(destPos);
        siteLastRouteBounds = bounds;
      }

      const distLabel = formatDistanceMeters(route.distanceMeters);
      const etaLabel = formatDurationMs(route.durationMillis);
      if (runtime.selectedSiteId && mode === "DRIVING" && distLabel) {
        runtime.siteDistances[String(runtime.selectedSiteId)] = {
          status: "ready",
          distanceMeters: route.distanceMeters,
          durationMillis: route.durationMillis,
          distanceText: distLabel,
          durationText: etaLabel,
        };
        hooks.renderSites();
      }
      const steps: any[] = route.legs?.[0]?.steps || [];
      const stepsHtml = steps
        .slice(0, 12)
        .map((st: any, idx: number) => {
          const instr = st?.navigationInstruction?.instructions || st?.localizedValues?.distance?.text || "Continue";
          const dText = st?.localizedValues?.distance?.text || formatDistanceMeters(st?.distanceMeters);
          return `<div class="pv-row" style="align-items:flex-start;gap:8px;"><span>${idx + 1}. ${esc(instr)}</span><small class="muted" style="white-space:nowrap;">${esc(dText)}</small></div>`;
        })
        .join("");

      if (statusEl) {
        statusEl.textContent = `📍 ${resolved.displayName || siteTitle} · ${distLabel || "Route ready"}${etaLabel ? " · ETA " + etaLabel : ""}`;
      }
      if (dirBox) {
        dirBox.innerHTML =
          modeTabsHtml +
          `<div class="item" style="margin-top:0;">` +
          `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">` +
          `<div><b>🚗 ${esc(distLabel || "Route")}</b>${etaLabel ? ` <span class="badge">${esc(etaLabel)}</span>` : ""}</div>` +
          `<div class="inline-actions" style="margin-top:0;">` +
          `<button class="gray small-btn" type="button" onclick="centerSiteMapOnSelected()">🎯 Center on Site</button>` +
          `<button class="gray small-btn" type="button" onclick="fitSiteMapRoute()">🗺 Fit Route</button>` +
          `<a class="btn small-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="${esc(gmapsExternalUrl)}" target="_blank" rel="noopener">🧭 Open in Google Maps ↗</a>` +
          `</div></div>` +
          (resolved.formattedAddress ? `<div class="muted" style="margin-top:4px;font-size:12px;">Destination: ${esc(resolved.formattedAddress)}</div>` : "") +
          (stepsHtml ? `<div style="margin-top:8px;max-height:190px;overflow:auto;border-top:1px solid var(--border);padding-top:6px;">${stepsHtml}</div>` : "") +
          `</div>`;
      }
    } else {
      const straightMeters = Math.round(spherical.computeDistanceBetween(originCoords, destPos));
      const approxLabel = formatDistanceMeters(straightMeters);
      try {
        const refLine = new google.maps.Polyline({
          path: [originCoords, destPos],
          strokeColor: "#2f8cff",
          strokeOpacity: 0.7,
          strokeWeight: 3,
          map: siteMapInstance,
        });
        siteMapPolylines.push(refLine);
      } catch {}
      const bounds = new LatLngBounds();
      bounds.extend(originCoords);
      bounds.extend(destPos);
      siteLastRouteBounds = bounds;
      if (runtime.selectedSiteId && !runtime.siteDistances[String(runtime.selectedSiteId)]?.distanceMeters) {
        runtime.siteDistances[String(runtime.selectedSiteId)] = {
          status: "ready",
          distanceMeters: straightMeters,
          distanceText: `~${approxLabel} (est.)`,
          straightKm: straightMeters / 1000,
        };
        hooks.renderSites();
      }
      if (statusEl) {
        statusEl.textContent = "📍 " + (resolved.formattedAddress || resolved.displayName || siteTitle) + (approxLabel ? " · ~" + approxLabel + " away" : " · Centered on site");
      }
      if (dirBox) {
        dirBox.innerHTML =
          modeTabsHtml +
          `<div class="muted" style="font-size:12px;margin-bottom:8px;">Map centered on selected site (~${esc(approxLabel || "—")} straight-line from your GPS). Tap below for turn-by-turn navigation in Google Maps.</div>` +
          `<div class="inline-actions" style="margin-top:0;">` +
          `<button class="gray small-btn" type="button" onclick="centerSiteMapOnSelected()">🎯 Center on Site</button>` +
          `<button class="gray small-btn" type="button" onclick="fitSiteMapRoute()">🗺 Fit Both Pins</button>` +
          `<a class="btn small-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="${esc(gmapsExternalUrl)}" target="_blank" rel="noopener">🧭 Open Directions in Google Maps ↗</a>` +
          `</div>`;
      }
    }
  } catch (err: any) {
    const gSearch = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(query);
    if (statusEl) statusEl.textContent = "Unable to load site map right now: " + (err?.message || err);
    if (dirBox) {
      dirBox.innerHTML = `<a class="btn small-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="${esc(gSearch)}" target="_blank" rel="noopener">🧭 Open Directions in Google Maps ↗</a>`;
    }
  }
}

export async function focusSiteMapCoordinates(
  destPos: { lat: number; lng: number },
  title: string,
  formattedAddress = ""
): Promise<void> {
  const statusEl = $("siteMapStatus");
  const dirBox = $("siteMapDirections");
  const ttl = $("siteMapTitle");
  if (ttl) ttl.textContent = title || "Sites Map";
  clearSiteMapPolylines();

  const setup = await ensureSiteMapInstance("siteGoogleMap");
  if (!setup || !siteMapInstance) return;
  const { InfoWindow, AdvancedMarkerElement, LatLngBounds, Route, spherical } = setup;
  if (!siteMapInfoWindow) siteMapInfoWindow = new InfoWindow();
  void renderClusteredSiteMarkers({ excludeSiteId: null, fitAll: false });

  siteLastDestPos = destPos;
  try { google.maps.event.trigger(siteMapInstance, "resize"); } catch {}
  siteMapInstance.setCenter(destPos);
  siteMapInstance.panTo(destPos);
  siteMapInstance.setZoom(16);
  requestAnimationFrame(() => {
    if (siteMapInstance) {
      try { google.maps.event.trigger(siteMapInstance, "resize"); } catch {}
      siteMapInstance.setCenter(destPos);
      siteMapInstance.setZoom(16);
    }
  });

  siteMapMarker = upsertFlexibleMapPin({
    existing: siteMapMarker,
    map: siteMapInstance,
    position: destPos,
    title,
    content: buildSitePinElement(title, true),
    zIndex: 999,
    fallbackColor: "#1e6cf2",
    AdvancedMarkerElement,
  }).marker;

  siteMapInfoWindow.setContent(
    `<div style="font-size:13px;line-height:1.4;"><b>${esc(title)}</b>` +
    (formattedAddress ? `<br><span>${esc(formattedAddress)}</span>` : "") +
    `</div>`
  );
  openMapInfoWindow(siteMapInfoWindow, siteMapInstance, siteMapMarker);

  const originCoords = await getCurrentOriginLatLng();
  const gmapsExternalUrl = originCoords
    ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originCoords.lat + "," + originCoords.lng)}&destination=${encodeURIComponent(destPos.lat + "," + destPos.lng)}&travelmode=${runtime.siteMapTravelMode === "WALKING" ? "walking" : "driving"}`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destPos.lat + "," + destPos.lng)}&travelmode=${runtime.siteMapTravelMode === "WALKING" ? "walking" : "driving"}`;

  if (!originCoords) {
    removeMapMarker(siteOriginMarker);
    if (statusEl) statusEl.textContent = `📍 ${formattedAddress || title} · Turn on GPS for live route`;
    if (dirBox) {
      dirBox.innerHTML =
        `<div class="inline-actions" style="margin-top:0;">` +
        `<button class="gray small-btn" type="button" onclick="centerSiteMapOnSelected()">🎯 Center on Site</button>` +
        `<a class="btn small-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="${esc(gmapsExternalUrl)}" target="_blank" rel="noopener">🧭 Open Directions in Google Maps ↗</a>` +
        `</div>`;
    }
    return;
  }

  siteOriginMarker = upsertFlexibleMapPin({
    existing: siteOriginMarker,
    map: siteMapInstance,
    position: originCoords,
    title: "Your Current Location",
    content: buildOriginPinElement(),
    fallbackColor: "#22c55e",
    fallbackLabel: "YOU",
    AdvancedMarkerElement,
  }).marker;

  let route: any = null;
  try {
    const res = await Route.computeRoutes({
      origin: originCoords,
      destination: destPos,
      travelMode: runtime.siteMapTravelMode || "DRIVING",
      fields: ["path", "distanceMeters", "durationMillis", "viewport", "legs"],
      internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
    } as any);
    route = res.routes?.[0] || null;
  } catch {
    route = null;
  }

  if (route) {
    try {
      const polylines = route.createPolylines({
        map: siteMapInstance,
        polylineOptions: { strokeColor: "#2f8cff", strokeWeight: 6, strokeOpacity: 0.9 },
      } as any);
      if (Array.isArray(polylines)) siteMapPolylines.push(...polylines);
      else if (polylines) siteMapPolylines.push(polylines as any);
    } catch {}
    if (route.viewport) siteLastRouteBounds = route.viewport;
    const distLabel = formatDistanceMeters(route.distanceMeters);
    const etaLabel = formatDurationMs(route.durationMillis);
    if (statusEl) statusEl.textContent = `📍 ${title} · ${distLabel || "Route ready"}${etaLabel ? " · ETA " + etaLabel : ""}`;
    if (dirBox) {
      dirBox.innerHTML =
        `<div class="item" style="margin-top:0;"><b>🚗 ${esc(distLabel || "Route")}</b>${etaLabel ? ` <span class="badge">${esc(etaLabel)}</span>` : ""}` +
        `<div class="inline-actions" style="margin-top:8px;">` +
        `<button class="gray small-btn" type="button" onclick="centerSiteMapOnSelected()">🎯 Center on Pin</button>` +
        `<button class="gray small-btn" type="button" onclick="fitSiteMapRoute()">🗺 Fit Route</button>` +
        `<a class="btn small-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="${esc(gmapsExternalUrl)}" target="_blank" rel="noopener">🧭 Open in Google Maps ↗</a>` +
        `</div></div>`;
    }
  } else {
    const straightMeters = Math.round(spherical.computeDistanceBetween(originCoords, destPos));
    const approxLabel = formatDistanceMeters(straightMeters);
    try {
      const refLine = new google.maps.Polyline({
        path: [originCoords, destPos],
        strokeColor: "#2f8cff",
        strokeOpacity: 0.7,
        strokeWeight: 3,
        map: siteMapInstance,
      });
      siteMapPolylines.push(refLine);
    } catch {}
    const bounds = new LatLngBounds();
    bounds.extend(originCoords);
    bounds.extend(destPos);
    siteLastRouteBounds = bounds;
    if (statusEl) statusEl.textContent = `📍 ${formattedAddress || title}${approxLabel ? " · ~" + approxLabel + " away" : ""}`;
    if (dirBox) {
      dirBox.innerHTML =
        `<div class="inline-actions" style="margin-top:0;">` +
        `<button class="gray small-btn" type="button" onclick="centerSiteMapOnSelected()">🎯 Center on Pin</button>` +
        `<button class="gray small-btn" type="button" onclick="fitSiteMapRoute()">🗺 Fit Both Pins</button>` +
        `<a class="btn small-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="${esc(gmapsExternalUrl)}" target="_blank" rel="noopener">🧭 Open Directions in Google Maps ↗</a>` +
        `</div>`;
    }
  }
}

let siteMapControlsWired = false;
let placesAutocompleteDenied = false;

export function initSiteMapControls(): void {
  if (siteMapControlsWired) return;
  siteMapControlsWired = true;

  document.querySelectorAll<HTMLElement>("[data-site-map-layer]").forEach(btn => {
    btn.addEventListener("click", () => {
      const layer = btn.dataset.siteMapLayer === "satellite" ? "satellite" : "roadmap";
      setSiteMapLayer(layer);
      if (!siteMapInstance) void initSitesMapOverview();
    });
  });

  const input = $("siteMapSearchInput") as HTMLInputElement | null;
  const clearBtn = $("siteMapSearchClearBtn");
  const resultsBox = $("siteMapSearchResults");
  if (!input || !resultsBox) return;

  let debounceTimer: any = null;
  let searchSeq = 0;
  let sessionToken: google.maps.places.AutocompleteSessionToken | null = null;
  let activeEntries: Array<{
    kind: "site" | "google" | "geocode";
    label: string;
    sublabel: string;
    siteId?: string;
    prediction?: google.maps.places.PlacePrediction;
    coords?: { lat: number; lng: number };
    query?: string;
  }> = [];

  const hideResults = () => {
    resultsBox.classList.add("hidden");
  };

  const renderSuggestions = () => {
    if (!activeEntries.length) {
      resultsBox.innerHTML = "";
      resultsBox.classList.add("hidden");
      return;
    }
    resultsBox.innerHTML = activeEntries
      .map((item, idx) =>
        `<button type="button" class="site-map-search-item" role="option" data-map-suggest-idx="${idx}">` +
        `${item.kind === "site" ? "🏢 " : "📍 "}${esc(item.label)}` +
        (item.sublabel ? `<small>${esc(item.sublabel)}</small>` : "") +
        `</button>`
      )
      .join("");
    resultsBox.classList.remove("hidden");
  };

  const selectEntry = async (idx: number) => {
    const item = activeEntries[idx];
    if (!item) return;
    hideResults();
    input.value = item.label;
    clearBtn?.classList.remove("hidden");

    if (item.kind === "site" && item.siteId) {
      sessionToken = null;
      hooks.openSiteOnMap?.(item.siteId);
      return;
    }

    if (item.kind === "google" && item.prediction) {
      const statusEl = $("siteMapStatus");
      if (statusEl) statusEl.textContent = `Locating ${item.label}…`;
      try {
        const place = item.prediction.toPlace();
        await place.fetchFields({ fields: ["location", "displayName", "formattedAddress"] });
        sessionToken = null;
        if (place.location) {
          const lat = typeof place.location.lat === "function" ? place.location.lat() : Number((place.location as any).lat);
          const lng = typeof place.location.lng === "function" ? place.location.lng() : Number((place.location as any).lng);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            runtime.selectedSiteId = null;
            hooks.renderSites();
            await focusSiteMapCoordinates(
              { lat, lng },
              place.displayName || item.label,
              place.formattedAddress || item.sublabel
            );
            return;
          }
        }
      } catch {}
    }

    if (item.coords) {
      runtime.selectedSiteId = null;
      hooks.renderSites();
      await focusSiteMapCoordinates(item.coords, item.label, item.sublabel);
      return;
    }

    const q = item.query || item.label;
    const fb = await fetchFallbackGeocode([q, `${q}, Philippines`], item.label);
    if (fb) {
      runtime.selectedSiteId = null;
      hooks.renderSites();
      await focusSiteMapCoordinates({ lat: fb.lat, lng: fb.lng }, fb.displayName || item.label, fb.formattedAddress);
    } else {
      toast("Could not locate that address on the map.");
    }
  };

  const runAutocomplete = async (term: string) => {
    const q = term.trim();
    const mySeq = ++searchSeq;
    if (!q) {
      activeEntries = [];
      hideResults();
      return;
    }

    const ql = q.toLowerCase();
    const localMatches = state.sites
      .filter(s => [s.name, s.address, s.city, s.region].some(v => String(v || "").toLowerCase().includes(ql)))
      .slice(0, 4)
      .map(s => ({
        kind: "site" as const,
        label: String(s.name || "Work Site"),
        sublabel: [s.address, s.city, s.region].filter(Boolean).join(" · "),
        siteId: String(s.id),
      }));

    activeEntries = [...localMatches];
    if (localMatches.length) renderSuggestions();

    if (q.length < 2) return;

    if (!placesAutocompleteDenied) {
      try {
        const { AutocompleteSuggestion, AutocompleteSessionToken } = await loadGoogleMapsLibraries();
        if (mySeq !== searchSeq) return;
        if (!sessionToken) sessionToken = new AutocompleteSessionToken();
        const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q,
          sessionToken,
          includedRegionCodes: ["ph"],
          internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
        } as any);
        if (mySeq !== searchSeq) return;
        const googleEntries = (suggestions || [])
          .map(s => s.placePrediction)
          .filter((p): p is google.maps.places.PlacePrediction => Boolean(p))
          .slice(0, 5)
          .map(p => ({
            kind: "google" as const,
            label: p.mainText?.text || p.text?.text || q,
            sublabel: p.secondaryText?.text || p.text?.text || "",
            prediction: p,
          }));
        activeEntries = [...localMatches, ...googleEntries];
        renderSuggestions();
        return;
      } catch (err: any) {
        const msg = err?.message || String(err || "");
        if (/PERMISSION_DENIED|Permission denied|not activated|API_KEY/i.test(msg)) {
          placesAutocompleteDenied = true;
        }
      }
    }

    const fb = await fetchFallbackGeocode([q, `${q}, Philippines`], q);
    if (mySeq !== searchSeq) return;
    if (fb) {
      activeEntries = [
        ...localMatches,
        {
          kind: "geocode",
          label: fb.displayName || q,
          sublabel: fb.formattedAddress,
          coords: { lat: fb.lat, lng: fb.lng },
          query: q,
        },
      ];
    }
    renderSuggestions();
  };

  input.addEventListener("input", () => {
    const val = input.value;
    clearBtn?.classList.toggle("hidden", !val.length);
    clearTimeout(debounceTimer);
    if (!val.trim()) {
      activeEntries = [];
      hideResults();
      sessionToken = null;
      return;
    }
    debounceTimer = setTimeout(() => { void runAutocomplete(val); }, 260);
  });

  input.addEventListener("focus", () => {
    if (input.value.trim() && activeEntries.length) resultsBox.classList.remove("hidden");
  });

  input.addEventListener("keydown", async e => {
    if (e.key === "Escape") {
      hideResults();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (activeEntries.length) {
        await selectEntry(0);
      } else if (input.value.trim()) {
        await runAutocomplete(input.value);
        if (activeEntries.length) {
          await selectEntry(0);
        } else {
          const q = input.value.trim();
          const fb = await fetchFallbackGeocode([q, `${q}, Philippines`], q);
          if (fb) {
            runtime.selectedSiteId = null;
            hooks.renderSites();
            await focusSiteMapCoordinates({ lat: fb.lat, lng: fb.lng }, fb.displayName || q, fb.formattedAddress);
          } else {
            toast("No matching address found.");
          }
        }
      }
    }
  });

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    activeEntries = [];
    sessionToken = null;
    clearBtn.classList.add("hidden");
    hideResults();
    input.focus();
  });

  resultsBox.addEventListener("click", e => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-map-suggest-idx]");
    if (!btn) return;
    const idx = Number(btn.dataset.mapSuggestIdx);
    if (Number.isInteger(idx)) void selectEntry(idx);
  });

  document.addEventListener("click", e => {
    const wrap = $("siteMapSearchWrap");
    if (wrap && e.target instanceof Node && !wrap.contains(e.target)) {
      hideResults();
    }
  });
}

let addSiteMapInstance: google.maps.Map | null = null;
let addSiteMapContainerEl: HTMLElement | null = null;
let addSiteMarker: any = null;
let addSiteWired = false;
let addSiteAddressTouched = false;
let addSiteCoordsTouched = false;
let addSiteLastCustomPreviewUrl = "";

function setAddSiteThumbPreviewUi(url: string, noteText: string): void {
  const img = $("addSiteThumbPreview") as HTMLImageElement | null;
  const note = $("addSiteThumbNote");
  if (img) {
    if (url) {
      img.src = url;
      img.classList.remove("hidden");
    } else {
      img.removeAttribute("src");
      img.classList.add("hidden");
    }
  }
  if (note && noteText) note.textContent = noteText;
}

async function refreshAddSiteAutoPhotoPreview(opts: {
  name: string;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
  placesPhotoUrl?: string | null;
}): Promise<void> {
  const fileInp = $("siteAddThumb") as HTMLInputElement | null;
  if (fileInp?.files?.[0]) return;
  const found = await resolveSiteAutoPhotoUrl(opts);
  if (fileInp?.files?.[0]) return;
  if (found?.photoUrl) {
    setVal("siteAutoThumbUrl", found.photoUrl);
    const label =
      found.source === "google_places"
        ? "Auto-picked from Google Places photo."
        : found.source === "osm_tile"
          ? "Auto-generated from work site map pin."
          : "Auto-picked landmark picture for this work site.";
    setAddSiteThumbPreviewUi(found.photoUrl, label);
  }
}

export function resetAddSitePinPicker(): void {
  addSiteAddressTouched = false;
  addSiteCoordsTouched = false;
  if (addSiteLastCustomPreviewUrl) {
    URL.revokeObjectURL(addSiteLastCustomPreviewUrl);
    addSiteLastCustomPreviewUrl = "";
  }
  setVal("siteAutoThumbUrl", "");
  setAddSiteThumbPreviewUi("", "A picture is automatically added from Places / landmark photo or map pin when you enter a site name.");
  const st = $("addSitePinStatus");
  if (st) st.textContent = "Type a site name or address to auto-fill address & drop pin (tap or drag pin on map to adjust).";
  $("addSiteSearchResults")?.classList.add("hidden");
  removeMapMarker(addSiteMarker);
}

async function ensureAddSitePreviewMap(): Promise<{
  map: google.maps.Map;
  AdvancedMarkerElement?: typeof google.maps.marker.AdvancedMarkerElement;
} | null> {
  const el = $("addSitePinMap");
  if (!el) return null;
  const libs = await loadGoogleMapsLibraries();
  if (!addSiteMapInstance || addSiteMapContainerEl !== el) {
    addSiteMapContainerEl = el;
    const mapId = getGoogleMapId();
    addSiteMapInstance = new libs.Map(el, {
      center: { lat: 10.3157, lng: 123.8854 },
      zoom: 12,
      ...(mapId ? { mapId } : {}),
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
    } as any);
    addSiteMarker = null;

    addSiteMapInstance.addListener("click", async (ev: google.maps.MapMouseEvent) => {
      if (!ev.latLng) return;
      const lat = ev.latLng.lat();
      const lng = ev.latLng.lng();
      addSiteCoordsTouched = true;
      await setAddSitePinCoords({ lat, lng }, { reverseFillAddress: true, label: val("siteName").trim() || "New Work Site" });
    });
  } else {
    try {
      google.maps.event.trigger(addSiteMapInstance, "resize");
    } catch {}
  }
  return { map: addSiteMapInstance, AdvancedMarkerElement: libs.AdvancedMarkerElement };
}

async function setAddSitePinCoords(
  pos: { lat: number; lng: number },
  opts: { reverseFillAddress?: boolean; label?: string; zoom?: number } = {}
): Promise<void> {
  const latStr = pos.lat.toFixed(6);
  const lngStr = pos.lng.toFixed(6);
  setVal("siteLat", latStr);
  setVal("siteLng", lngStr);
  const st = $("addSitePinStatus");
  const label = opts.label || val("siteName").trim() || "New Work Site";

  try {
    const setup = await ensureAddSitePreviewMap();
    if (setup) {
      const { map, AdvancedMarkerElement } = setup;
      map.panTo(pos);
      map.setCenter(pos);
      map.setZoom(opts.zoom || 16);
      const pinEl = buildSitePinElement(label, true);
      const resPin = upsertFlexibleMapPin({
        existing: addSiteMarker,
        map,
        position: pos,
        title: label,
        content: pinEl,
        draggable: true,
        fallbackColor: "#1e6cf2",
        AdvancedMarkerElement,
      });
      addSiteMarker = resPin.marker;
      if (resPin.created) {
        addSiteMarker.addListener("dragend", async () => {
          const p = isAdvancedMarkerObj(addSiteMarker)
            ? (addSiteMarker?.position as any)
            : (addSiteMarker?.getPosition?.() as any);
          const dLat = typeof p?.lat === "function" ? p.lat() : Number(p?.lat);
          const dLng = typeof p?.lng === "function" ? p.lng() : Number(p?.lng);
          if (Number.isFinite(dLat) && Number.isFinite(dLng)) {
            addSiteCoordsTouched = true;
            await setAddSitePinCoords({ lat: dLat, lng: dLng }, { reverseFillAddress: true, label: val("siteName").trim() || "New Work Site" });
          }
        });
      }
    }
  } catch {}

  if (opts.reverseFillAddress) {
    if (st) st.textContent = `📍 Pin at ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)} · Looking up address…`;
    const rev = await fetchReverseGeocode(pos.lat, pos.lng);
    if (rev) {
      if (rev.formattedAddress) {
        setVal("siteAddress", rev.formattedAddress);
        addSiteAddressTouched = true;
      }
      if (rev.city) setVal("siteCity", rev.city);
      setVal("siteRegion", rev.regionHint);
      if (st) st.textContent = `✅ Pinned ${rev.city || "site"} (${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)})`;
      void refreshAddSiteAutoPhotoPreview({
        name: val("siteName").trim() || rev.city || "Work Site",
        city: rev.city,
        lat: pos.lat,
        lng: pos.lng,
      });
    } else if (st) {
      st.textContent = `📍 Pinned at ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`;
    }
  } else if (st) {
    st.textContent = `✅ Pinned ${label} (${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)})`;
  }
}

export function initAddSitePinPicker(): void {
  void ensureAddSitePreviewMap();
  if (addSiteWired) return;
  addSiteWired = true;

  const nameInput = $("siteName") as HTMLInputElement | null;
  const addrInput = $("siteAddress") as HTMLInputElement | null;
  const latInput = $("siteLat") as HTMLInputElement | null;
  const lngInput = $("siteLng") as HTMLInputElement | null;
  const thumbInput = $("siteAddThumb") as HTMLInputElement | null;
  const resultsBox = $("addSiteSearchResults");
  const autoBtn = $("autoLocateSiteBtn");
  const gpsBtn = $("useMyGpsSiteBtn");
  const statusEl = $("addSitePinStatus");
  if (!nameInput || !addrInput || !resultsBox) return;

  let nameTimer: any = null;
  let addrTimer: any = null;
  let searchSeq = 0;
  let sessionToken: google.maps.places.AutocompleteSessionToken | null = null;
  let suggestionsList: Array<{
    kind: "google" | "geocode";
    label: string;
    sublabel: string;
    prediction?: google.maps.places.PlacePrediction;
    coords?: { lat: number; lng: number };
    city?: string;
    regionHint?: string;
    formattedAddress?: string;
  }> = [];

  const hideDrop = () => resultsBox.classList.add("hidden");

  const renderDrop = () => {
    if (!suggestionsList.length) {
      resultsBox.innerHTML = "";
      hideDrop();
      return;
    }
    resultsBox.innerHTML = suggestionsList
      .map((item, idx) =>
        `<button type="button" class="site-map-search-item" role="option" data-add-site-suggest="${idx}">` +
        `📍 ${esc(item.label)}` +
        (item.sublabel ? `<small>${esc(item.sublabel)}</small>` : "") +
        `</button>`
      )
      .join("");
    resultsBox.classList.remove("hidden");
  };

  const applyResolvedResult = async (res: {
    lat: number;
    lng: number;
    address: string;
    city: string;
    region: "Luzon" | "Visayas" | "Mindanao";
    label: string;
    placesPhotoUrl?: string;
  }) => {
    if (res.address) setVal("siteAddress", res.address);
    if (res.city) setVal("siteCity", res.city);
    setVal("siteRegion", res.region);
    await setAddSitePinCoords({ lat: res.lat, lng: res.lng }, { reverseFillAddress: false, label: res.label });
    void refreshAddSiteAutoPhotoPreview({
      name: res.label,
      city: res.city,
      lat: res.lat,
      lng: res.lng,
      placesPhotoUrl: res.placesPhotoUrl,
    });
  };

  const pickSuggestion = async (idx: number) => {
    const item = suggestionsList[idx];
    if (!item) return;
    hideDrop();
    addSiteAddressTouched = true;
    addSiteCoordsTouched = true;
    if (statusEl) statusEl.textContent = `Resolving ${item.label}…`;

    if (item.kind === "google" && item.prediction) {
      try {
        const place = item.prediction.toPlace();
        await place.fetchFields({ fields: ["location", "displayName", "formattedAddress", "addressComponents", "photos"] });
        sessionToken = null;
        if (place.location) {
          const lat = typeof place.location.lat === "function" ? place.location.lat() : Number((place.location as any).lat);
          const lng = typeof place.location.lng === "function" ? place.location.lng() : Number((place.location as any).lng);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            const addr = place.formattedAddress || [item.label, item.sublabel].filter(Boolean).join(", ");
            const city = extractCityFromAddressComponents(place.addressComponents, addr);
            const region = inferPhRegionFromTextOrCoords(`${place.displayName || ""} ${addr} ${city}`, lat, lng);
            let placesPhotoUrl = "";
            try {
              const p0: any = Array.isArray((place as any).photos) ? (place as any).photos[0] : null;
              if (p0 && typeof p0.getURI === "function") placesPhotoUrl = String(p0.getURI({ maxWidth: 800, maxHeight: 600 }) || "");
            } catch {}
            await applyResolvedResult({
              lat,
              lng,
              address: addr,
              city,
              region,
              label: val("siteName").trim() || place.displayName || item.label,
              placesPhotoUrl,
            });
            return;
          }
        }
      } catch {}
    }

    if (item.coords) {
      const addr = item.formattedAddress || item.label;
      const city = item.city || extractCityFromAddressComponents(null, addr);
      const region = (item.regionHint as any) || inferPhRegionFromTextOrCoords(`${addr} ${city}`, item.coords.lat, item.coords.lng);
      await applyResolvedResult({
        lat: item.coords.lat,
        lng: item.coords.lng,
        address: addr,
        city,
        region,
        label: val("siteName").trim() || item.label,
      });
    }
  };

  const runAddressSuggestions = async (term: string) => {
    const q = term.trim();
    const mySeq = ++searchSeq;
    if (q.length < 2) {
      suggestionsList = [];
      hideDrop();
      return;
    }

    if (!placesAutocompleteDenied) {
      try {
        const { AutocompleteSuggestion, AutocompleteSessionToken } = await loadGoogleMapsLibraries();
        if (mySeq !== searchSeq) return;
        if (!sessionToken) sessionToken = new AutocompleteSessionToken();
        const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q,
          sessionToken,
          includedRegionCodes: ["ph"],
          internalUsageAttributionIds: [MAPS_ATTRIBUTION_ID],
        } as any);
        if (mySeq !== searchSeq) return;
        suggestionsList = (suggestions || [])
          .map(s => s.placePrediction)
          .filter((p): p is google.maps.places.PlacePrediction => Boolean(p))
          .slice(0, 5)
          .map(p => ({
            kind: "google" as const,
            label: p.mainText?.text || p.text?.text || q,
            sublabel: p.secondaryText?.text || p.text?.text || "",
            prediction: p,
          }));
        renderDrop();
        return;
      } catch (err: any) {
        const msg = err?.message || String(err || "");
        if (/PERMISSION_DENIED|Permission denied|not activated|API_KEY/i.test(msg)) {
          placesAutocompleteDenied = true;
        }
      }
    }

    const fb = await fetchFallbackGeocode([q, `${q}, Philippines`], q);
    if (mySeq !== searchSeq) return;
    suggestionsList = fb
      ? [{
          kind: "geocode",
          label: fb.displayName || q,
          sublabel: fb.formattedAddress,
          coords: { lat: fb.lat, lng: fb.lng },
          city: fb.city,
          regionHint: fb.regionHint,
          formattedAddress: fb.formattedAddress,
        }]
      : [];
    renderDrop();
  };

  let autoResolveSeq = 0;
  const autoResolveFromNameOrAddress = async (forceOverride = false, fromName = false) => {
    const sName = val("siteName").trim();
    const sAddr = val("siteAddress").trim();
    const sCity = val("siteCity").trim();
    const sReg = val("siteRegion");
    const querySeed = fromName ? sName : (forceOverride ? (sAddr || sName) : sName);
    if (!querySeed || querySeed.length < 3) return;
    const seq = ++autoResolveSeq;
    if (statusEl) statusEl.textContent = `🔍 Auto-detecting address & pin for "${querySeed}"…`;
    const resolved = await resolveSiteAddressAndPin({
      name: fromName ? sName : (sName || sAddr),
      address: fromName ? (addSiteAddressTouched ? sAddr : "") : (forceOverride ? sAddr : ""),
      city: fromName ? "" : (forceOverride ? sCity : ""),
      region: sReg,
    });
    if (seq !== autoResolveSeq) return;
    if (!resolved || resolved.lat === null || resolved.lng === null) {
      if (statusEl) statusEl.textContent = "Pin not matched automatically — search an address above or tap the map.";
      return;
    }
    if (!addSiteAddressTouched || forceOverride || !val("siteAddress").trim()) {
      if (resolved.address) setVal("siteAddress", resolved.address);
    }
    if (resolved.city && (!addSiteAddressTouched || forceOverride || !val("siteCity").trim())) {
      setVal("siteCity", resolved.city);
    }
    setVal("siteRegion", resolved.region);
    if (!addSiteCoordsTouched || forceOverride || !val("siteLat").trim() || !val("siteLng").trim()) {
      await setAddSitePinCoords({ lat: resolved.lat, lng: resolved.lng }, {
        reverseFillAddress: false,
        label: sName || resolved.displayName || "Work Site",
      });
    }
    void refreshAddSiteAutoPhotoPreview({
      name: sName || resolved.displayName || querySeed,
      city: resolved.city,
      lat: resolved.lat,
      lng: resolved.lng,
      placesPhotoUrl: resolved.photoUrl,
    });
  };

  nameInput.addEventListener("input", () => {
    clearTimeout(nameTimer);
    const v = nameInput.value.trim();
    if (v.length < 3) return;
    nameTimer = setTimeout(() => {
      void autoResolveFromNameOrAddress(false, true);
    }, 450);
  });

  nameInput.addEventListener("blur", () => {
    const v = nameInput.value.trim();
    if (v.length >= 3 && (!val("siteLat").trim() || !val("siteLng").trim() || !val("siteAddress").trim())) {
      clearTimeout(nameTimer);
      void autoResolveFromNameOrAddress(false, true);
    }
  });

  addrInput.addEventListener("input", () => {
    addSiteAddressTouched = Boolean(addrInput.value.trim());
    clearTimeout(addrTimer);
    if (!addrInput.value.trim()) {
      suggestionsList = [];
      hideDrop();
      sessionToken = null;
      return;
    }
    addrTimer = setTimeout(() => { void runAddressSuggestions(addrInput.value); }, 260);
  });

  addrInput.addEventListener("keydown", async e => {
    if (e.key === "Escape") {
      hideDrop();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (suggestionsList.length) {
        await pickSuggestion(0);
      } else {
        await autoResolveFromNameOrAddress(true);
      }
    }
  });

  resultsBox.addEventListener("click", e => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-add-site-suggest]");
    if (!btn) return;
    const idx = Number(btn.dataset.addSiteSuggest);
    if (Number.isInteger(idx)) void pickSuggestion(idx);
  });

  document.addEventListener("click", e => {
    const wrap = $("addSiteSearchWrap");
    if (wrap && e.target instanceof Node && !wrap.contains(e.target)) hideDrop();
  });

  autoBtn?.addEventListener("click", () => {
    hideDrop();
    void autoResolveFromNameOrAddress(true);
  });

  gpsBtn?.addEventListener("click", async () => {
    hideDrop();
    if (statusEl) statusEl.textContent = "📡 Acquiring your current GPS location…";
    const coords = await getCurrentOriginLatLng();
    if (!coords) {
      toast("Turn on device GPS permission to pin your current location.");
      if (statusEl) statusEl.textContent = "GPS unavailable — search an address or tap on the map.";
      return;
    }
    addSiteCoordsTouched = true;
    await setAddSitePinCoords(coords, { reverseFillAddress: true, label: val("siteName").trim() || "New Work Site" });
  });

  thumbInput?.addEventListener("change", () => {
    if (addSiteLastCustomPreviewUrl) {
      URL.revokeObjectURL(addSiteLastCustomPreviewUrl);
      addSiteLastCustomPreviewUrl = "";
    }
    const f = thumbInput.files?.[0];
    if (f) {
      addSiteLastCustomPreviewUrl = URL.createObjectURL(f);
      setAddSiteThumbPreviewUi(addSiteLastCustomPreviewUrl, "Custom uploaded work site picture.");
    } else {
      const existingAuto = val("siteAutoThumbUrl").trim();
      setAddSiteThumbPreviewUi(
        existingAuto,
        existingAuto
          ? "Using auto-fetched work site picture."
          : "A picture is automatically added from Places / landmark photo or map pin when you enter a site name."
      );
    }
  });

  const syncManualCoords = () => {
    const la = Number(val("siteLat"));
    const lo = Number(val("siteLng"));
    if (Number.isFinite(la) && Number.isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180) {
      addSiteCoordsTouched = true;
      void setAddSitePinCoords({ lat: la, lng: lo }, { reverseFillAddress: false, label: val("siteName").trim() || "New Work Site" });
      void refreshAddSiteAutoPhotoPreview({
        name: val("siteName").trim() || "Work Site",
        city: val("siteCity").trim(),
        lat: la,
        lng: lo,
      });
    }
  };
  latInput?.addEventListener("change", syncManualCoords);
  lngInput?.addEventListener("change", syncManualCoords);
}

export function initDataListeners(): void {
  let scrollSaveTimer: any = null;

  window.addEventListener("online", () => {
    updateNetworkStatus();
    toast("Internet connection restored.");
    if (state.userId) { startLive(); reloadEverything(); }
  });
  window.addEventListener("offline", () => {
    updateNetworkStatus();
    setLive(false);
    toast("You are offline. Please check your connection.");
  });
  updateNetworkStatus();

  window.addEventListener("scroll", () => {
    clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(() => saveLastView(), 250);
  }, { passive: true });
  window.addEventListener("pagehide", () => saveLastView());

  let visibilityRefreshTimer: any = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !state.userId) return;
    if (!runtime.dbReady) startLive();
    hooks.checkShiftReminders?.();
    clearTimeout(visibilityRefreshTimer);
    visibilityRefreshTimer = setTimeout(() => {
      if (document.hidden || !state.userId) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      void loadUnread();
      if (runtime.currentPage === "live-map" && isManager()) void loadLiveMap();
    }, 300);
  });

  setInterval(() => {
    if (document.hidden) return;
    if (runtime.currentPage === "live-map" && isManager()) loadLiveMap();
  }, LIVE_REFRESH_MS);
}
