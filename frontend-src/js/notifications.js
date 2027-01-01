(() => {
  const isOnline = !/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(window.location.hostname || "") && window.location.protocol !== "file:";
  if (isOnline) {
    if (typeof document !== "undefined") {
      const removeNotifUi = () => {
        for (const el of document.querySelectorAll("[data-notif-open], #notif-settings-dialog")) {
          if (el) el.remove();
        }
      };
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", removeNotifUi);
      } else {
        removeNotifUi();
      }
    }
    return;
  }

  const NOTIF_PREFS_KEY = "toner_notif_prefs_v1";
  const NOTIF_STATE_KEY = "toner_notif_state_v1";
  const CHECK_INTERVAL_MS = 10 * 60 * 1000;
  const PERIODIC_SYNC_TAG = "toner-digest-check";

  const WINDOWS = {
    morning: { id: "morning", label: "晨間", startMin: 8 * 60, endMin: 8 * 60 + 30, rangeText: "08:00–08:30" },
    lunch: { id: "lunch", label: "午間", startMin: 12 * 60, endMin: 13 * 60 + 30, rangeText: "12:00–13:30" },
    dinner: { id: "dinner", label: "晚間", startMin: 18 * 60, endMin: 19 * 60 + 30, rangeText: "18:00–19:30" },
    day_all: { id: "day_all", label: "日間全時段", startMin: 8 * 60, endMin: 23 * 60, rangeText: "08:00–23:00 (日間連動)" },
    night: { id: "night", label: "夜間時段", startMin: 23 * 60, endMin: 8 * 60, rangeText: "23:00–08:00 (夜間睡眠)" },
  };

  const DEFAULT_PREFS = {
    enabled: false,
    mode: "cold", // "cold" (靜音冷通知，預設) | "standard" (一般提醒)
    capFrequency: "hourly", // "hourly" (每小時一次) | "half_hourly" (每半小時一次)
    dailyCap: 4, // 根據選取時段與頻率動態計算
    windows: {
      morning: true,
      lunch: true,
      dinner: true,
      day_all: false,
      night: false,
    },
    types: {
      topicOrEdition: true,
      emergency: true,
    },
    quietNight: true,
    emergencyOutsideWindow: true,
  };

  const DEFAULT_RUNTIME = {
    dayKey: "",
    sentTodayCount: 0,
    sentWindows: { morning: false, lunch: false, dinner: false, day_all: false, night: false },
    lastDigestKind: "",
    notifiedArticleFps: [],
    notifiedTopicIds: [],
    notifiedAlertIds: [],
    seededBaseline: false,
    lastCheckedAt: "",
    lastSentAt: "",
    lastSentTitle: "",
  };

  let intervalTimerId = null;
  let lastManualCheckMs = 0;
  let evalInFlight = false;

  function getAppRef() {
    return window.TonerApp || {};
  }

  function getTimezone() {
    const fn = getAppRef().getSiteTimezone;
    if (typeof fn === "function") return fn();
    return "Asia/Taipei";
  }

  function getBrandName() {
    const fn = getAppRef().getSiteBrand;
    const brand = typeof fn === "function" ? fn() : null;
    return String(brand?.short_name || brand?.name || document.title || "新聞摘錄").trim();
  }

  function getBaseUrl() {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    if (!url.pathname.endsWith("/") && /\.[a-z0-9]+$/i.test(url.pathname)) {
      url.pathname = url.pathname.replace(/[^/]+$/, "");
    } else if (!url.pathname.endsWith("/")) {
      url.pathname += "/";
    }
    return url;
  }

  function getIconUrl() {
    const linkEl =
      document.querySelector('link[rel="icon"][sizes="192x192"]') ||
      document.querySelector('link[rel="apple-touch-icon"]') ||
      document.querySelector('link[rel="icon"]');
    const href = String(linkEl?.getAttribute("href") || "").trim();
    if (!href) return "";
    try {
      return new URL(href, window.location.href).toString();
    } catch {
      return "";
    }
  }

  function supportsNotifications() {
    return typeof window !== "undefined" && typeof window.Notification === "function";
  }

  function getPermission() {
    if (!supportsNotifications()) return "unsupported";
    return String(window.Notification.permission || "default");
  }

  function loadJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJsonStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function isNightSleepTime(nowDate = new Date()) {
    const { hour } = getLocalTimeInfo(nowDate);
    return hour >= 23 || hour < 8;
  }

  function computeDynamicDailyCap(prefs) {
    const windows = prefs?.windows || {};
    const freq = prefs?.capFrequency || "hourly";

    const activeKeys = Object.keys(WINDOWS).filter((k) => Boolean(windows[k]));
    if (!activeKeys.length) return 1;

    let totalMinutes = 0;
    if (windows.day_all) {
      totalMinutes = 15 * 60; // 08:00 to 23:00 is 900 min
    } else {
      if (windows.morning) totalMinutes += 30;
      if (windows.lunch) totalMinutes += 90;
      if (windows.dinner) totalMinutes += 90;
    }

    if (windows.night) {
      totalMinutes += 9 * 60; // 23:00 to 08:00 is 540 min
    }

    if (freq === "half_hourly") {
      return Math.max(2, Math.floor(totalMinutes / 30));
    }

    return Math.max(2, Math.floor(totalMinutes / 60));
  }

  function loadPrefs() {
    const raw = loadJsonStorage(NOTIF_PREFS_KEY, {});
    const windows = {
      morning: raw.windows?.morning !== false,
      lunch: raw.windows?.lunch !== false,
      dinner: raw.windows?.dinner !== false,
      day_all: Boolean(raw.windows?.day_all),
      night: Boolean(raw.windows?.night),
    };
    const freq = raw.capFrequency === "half_hourly" ? "half_hourly" : "hourly";

    const mode = raw.mode === "standard" ? "standard" : "cold";
    const quietNight = raw.quietNight !== undefined ? Boolean(raw.quietNight) : true;
    if (mode === "standard" && quietNight) {
      windows.night = false;
    }

    const basePrefs = {
      enabled: Boolean(raw.enabled),
      mode,
      capFrequency: freq,
      windows,
      types: {
        topicOrEdition: raw.types?.topicOrEdition !== false,
        emergency: raw.types?.emergency !== false,
      },
      quietNight,
      emergencyOutsideWindow: raw.emergencyOutsideWindow !== false,
    };
    basePrefs.dailyCap = computeDynamicDailyCap(basePrefs);
    return basePrefs;
  }

  function savePrefs(prefs) {
    saveJsonStorage(NOTIF_PREFS_KEY, prefs);
    fetch("/api/notifications/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(prefs),
    }).catch(() => {});
  }

  function getLocalTimeInfo(dateObj = new Date()) {
    const tz = getTimezone();
    let partsMap;
    try {
      const fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "2-digit",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
      partsMap = Object.fromEntries(fmt.formatToParts(dateObj).map((p) => [p.type, p.value]));
    } catch {
      partsMap = {
        year: String(dateObj.getFullYear()).slice(-2),
        month: String(dateObj.getMonth() + 1).padStart(2, "0"),
        day: String(dateObj.getDate()).padStart(2, "0"),
        hour: String(dateObj.getHours()).padStart(2, "0"),
        minute: String(dateObj.getMinutes()).padStart(2, "0"),
      };
    }
    const hour = Number(partsMap.hour) % 24;
    const minute = Number(partsMap.minute) || 0;
    return {
      dayKey: `${partsMap.year}/${partsMap.month}/${partsMap.day}`,
      hour,
      minute,
      minutesOfDay: hour * 60 + minute,
      tz,
    };
  }

  function capList(arr, maxLen) {
    const list = Array.isArray(arr) ? arr.filter((x) => typeof x === "string" && x.trim()) : [];
    const unique = [];
    const seen = new Set();
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const val = list[i].trim();
      if (seen.has(val)) continue;
      seen.add(val);
      unique.push(val);
      if (unique.length >= maxLen) break;
    }
    return unique.reverse();
  }

  function loadRuntimeState(nowDate = new Date()) {
    const { dayKey } = getLocalTimeInfo(nowDate);
    const raw = loadJsonStorage(NOTIF_STATE_KEY, {});
    const isSameDay = raw.dayKey === dayKey;
    return {
      dayKey,
      sentTodayCount: isSameDay ? Math.max(0, Number(raw.sentTodayCount) || 0) : 0,
      sentWindows: isSameDay
        ? {
            morning: Boolean(raw.sentWindows?.morning),
            lunch: Boolean(raw.sentWindows?.lunch),
            dinner: Boolean(raw.sentWindows?.dinner),
            day_all: Boolean(raw.sentWindows?.day_all),
            night: Boolean(raw.sentWindows?.night),
          }
        : { morning: false, lunch: false, dinner: false, day_all: false, night: false },
      lastDigestKind: String(raw.lastDigestKind || ""),
      notifiedArticleFps: capList(raw.notifiedArticleFps, 60),
      notifiedTopicIds: capList(raw.notifiedTopicIds, 60),
      notifiedAlertIds: capList(raw.notifiedAlertIds, 80),
      seededBaseline: Boolean(raw.seededBaseline),
      lastCheckedAt: String(raw.lastCheckedAt || ""),
      lastSentAt: String(raw.lastSentAt || ""),
      lastSentTitle: String(raw.lastSentTitle || ""),
    };
  }

  function saveRuntimeState(runtime) {
    saveJsonStorage(NOTIF_STATE_KEY, {
      ...runtime,
      notifiedArticleFps: capList(runtime.notifiedArticleFps, 60),
      notifiedTopicIds: capList(runtime.notifiedTopicIds, 60),
      notifiedAlertIds: capList(runtime.notifiedAlertIds, 80),
    });
  }

  function isWindowUsable(runtime, windowId, prefs, nowDate = new Date()) {
    const freq = prefs?.capFrequency || "hourly";
    const lastSentMs = runtime.lastSentAt ? Date.parse(runtime.lastSentAt) : 0;
    const nowMs = nowDate.getTime();

    if (freq === "half_hourly") {
      if (lastSentMs && nowMs - lastSentMs < 25 * 60 * 1000) {
        return false;
      }
      return true;
    }

    if (lastSentMs && nowMs - lastSentMs < 50 * 60 * 1000) {
      return false;
    }
    return true;
  }

  function getActiveWindow(prefs, runtime, nowDate = new Date()) {
    const { minutesOfDay } = getLocalTimeInfo(nowDate);

    // 如果開啟日間全時段 (08:00 - 23:00)
    if (prefs.windows?.day_all && minutesOfDay >= 8 * 60 && minutesOfDay < 23 * 60) {
      if (isWindowUsable(runtime, "day_all", prefs, nowDate)) {
        return WINDOWS.day_all;
      }
    }

    // 1. 晨間 08:00 - 08:30
    if (prefs.windows?.morning && minutesOfDay >= 8 * 60 && minutesOfDay < 8 * 60 + 30) {
      if (isWindowUsable(runtime, "morning", prefs, nowDate)) {
        return WINDOWS.morning;
      }
    }

    // 2. 午間 12:00 - 13:30
    if (prefs.windows?.lunch && minutesOfDay >= 12 * 60 && minutesOfDay <= 13 * 60 + 30) {
      if (isWindowUsable(runtime, "lunch", prefs, nowDate)) {
        return WINDOWS.lunch;
      }
    }

    // 3. 晚間 18:00 - 19:30
    if (prefs.windows?.dinner && minutesOfDay >= 18 * 60 && minutesOfDay <= 19 * 60 + 30) {
      if (isWindowUsable(runtime, "dinner", prefs, nowDate)) {
        return WINDOWS.dinner;
      }
    }

    // 5. 夜間時段 (23:00 - 08:00)
    if (prefs.windows?.night && (minutesOfDay >= 23 * 60 || minutesOfDay < 8 * 60)) {
      if (isWindowUsable(runtime, "night", prefs, nowDate)) {
        return WINDOWS.night;
      }
    }

    return null;
  }

  function getNextWindowSummary(prefs, runtime, nowDate = new Date()) {
    const cap = computeDynamicDailyCap(prefs);
    if (runtime.sentTodayCount >= cap) return `今日額度已用盡（${runtime.sentTodayCount}/${cap} 則，明日重置）`;

    const { minutesOfDay } = getLocalTimeInfo(nowDate);
    const current = getActiveWindow(prefs, runtime, nowDate);
    if (current) {
      return `目前為${current.label}提醒時段（${current.rangeText}）`;
    }

    // 找出接下來最近的通知時間點
    const timePoints = [];
    if (prefs.windows?.day_all) {
      timePoints.push({ label: "日間時段", startMin: 8 * 60, rangeText: "08:00–23:00" });
    } else {
      if (prefs.windows?.morning) timePoints.push(WINDOWS.morning);
      if (prefs.windows?.lunch) timePoints.push(WINDOWS.lunch);
      if (prefs.windows?.dinner) timePoints.push(WINDOWS.dinner);
    }
    if (prefs.windows?.night) {
      timePoints.push(WINDOWS.night);
    }

    if (!timePoints.length) return "未選取任何提醒時段";

    // 依時間排序
    timePoints.sort((a, b) => a.startMin - b.startMin);

    // 找今天還沒過的時間點
    for (const tp of timePoints) {
      if (minutesOfDay < tp.startMin) {
        return `今日預定：${tp.label}（${tp.rangeText}）`;
      }
    }

    // 若今天已過完，顯示明天最早的時間點
    return `明日預定：${timePoints[0].label}（${timePoints[0].rangeText}）`;
  }

  function getAlertStableKey(alert) {
    if (!alert || typeof alert !== "object") return "";
    const id = String(alert.id || "").trim();
    if (id) return id;
    const title = String(alert.title || "").trim();
    const ts = String(alert.effective || alert.updated || "").trim();
    return title ? `${title}|${ts}` : "";
  }

  function getTopicStableKey(topic, fallbackIdx = 0) {
    if (!topic || typeof topic !== "object") return "";
    const rawId = String(topic.id || "").trim();
    if (rawId) return rawId;
    const title = String(topic.issue_title || topic.title || "").trim();
    return title || `topic-${fallbackIdx}`;
  }

  function seedAlertBaseline(runtime) {
    const state = getAppRef().state;
    const alerts = Array.isArray(state?.introEmergencyAlerts) ? state.introEmergencyAlerts : [];
    const existing = new Set(runtime.notifiedAlertIds);
    for (const a of alerts) {
      const k = getAlertStableKey(a);
      if (k) existing.add(k);
    }
    runtime.notifiedAlertIds = capList([...existing], 80);
    runtime.seededBaseline = true;
    saveRuntimeState(runtime);
  }

  function buildTopicUrl(topicId) {
    const url = getBaseUrl();
    url.searchParams.set("view", "topics");
    if (topicId) url.searchParams.set("topic", topicId);
    return url.toString();
  }

  function buildArticleUrl(item) {
    const app = getAppRef();
    const fp = String(item?.fp || "").trim();
    if (fp && typeof app.buildArticleShareUrl === "function") {
      return app.buildArticleShareUrl(item, fp);
    }
    const url = getBaseUrl();
    if (fp) url.searchParams.set("article", fp);
    return url.toString();
  }

  function buildAlertsUrl() {
    const url = getBaseUrl();
    url.searchParams.set("alerts", "1");
    return url.toString();
  }

  function pickEmergencyCandidate(runtime) {
    const state = getAppRef().state;
    const alerts = Array.isArray(state?.introEmergencyAlerts) ? state.introEmergencyAlerts : [];
    if (!alerts.length) return null;

    const seen = new Set(runtime.notifiedAlertIds);
    const activeUnseen = alerts
      .filter((a) => a && !a.isExpired && !a.isNotYetEffective)
      .filter((a) => {
        const key = getAlertStableKey(a);
        return key && !seen.has(key);
      })
      .sort((a, b) => (Number(b.updatedMs) || 0) - (Number(a.updatedMs) || 0));

    if (!activeUnseen.length) return null;
    const chosen = activeUnseen[0];
    const key = getAlertStableKey(chosen);
    const category = String(chosen.category || "急難示警").trim();
    const author = String(chosen.author || chosen.source || "").trim();
    const titleText = String(chosen.title || category).trim();
    const summaryRaw = String(chosen.summary || "").trim();
    const shortSummary =
      summaryRaw.length > 72 ? `${summaryRaw.slice(0, 72)}…` : summaryRaw || "點擊查看即時示警內容與原始公告。";

    return {
      kind: "emergency",
      id: key,
      title: titleText,
      body: shortSummary,
      tag: "toner-emergency-latest",
      url: buildAlertsUrl(),
    };
  }

  function computeAgeHours(isoStr, nowMs) {
    if (!isoStr) return Infinity;
    const ms = Date.parse(isoStr);
    if (!Number.isFinite(ms)) return Infinity;
    return Math.max(0, (nowMs - ms) / 3600000);
  }

  function pickTopicOrEditionCandidate(runtime, nowDate = new Date()) {
    const app = getAppRef();
    const state = app.state;
    if (!state) return null;

    const nowMs = nowDate.getTime();
    const seenTopics = new Set(runtime.notifiedTopicIds);
    const seenFps = new Set(runtime.notifiedArticleFps);
    const brandName = getBrandName();

    // 1. 候選新議題
    let bestTopic = null;
    const topics = Array.isArray(state.topics) ? state.topics : [];
    topics.forEach((t, idx) => {
      if (!t || typeof t !== "object") return;
      const key = getTopicStableKey(t, idx);
      if (!key || seenTopics.has(key)) return;
      const title = String(t.issue_title || t.title || "").trim();
      if (!title) return;

      const reportCount = Math.max(1, Number(t.report_count ?? t.hit_count ?? 1));
      const ageHrs = computeAgeHours(t.updated_at || t.created_at, nowMs);
      const isFresh = ageHrs <= 36;
      const recencyBonus = ageHrs <= 18 ? 22 : ageHrs <= 36 ? 12 : ageHrs <= 72 ? 4 : 0;
      const diversityBonus = runtime.lastDigestKind === "edition" ? 8 : 0;
      const score = recencyBonus + Math.min(28, reportCount * 4) + diversityBonus;

      if (!bestTopic || score > bestTopic.score) {
        const rawSummary = String(t.summary || t.context || t.latest_observation || "").trim();
        const shortSummary =
          rawSummary.length > 68
            ? `${rawSummary.slice(0, 68)}…`
            : rawSummary || `已追蹤整合 ${reportCount} 則相關報導，點擊查看多方觀點。`;
        bestTopic = {
          kind: "topic",
          id: key,
          score,
          isFresh,
          title: title,
          body: shortSummary,
          tag: "toner-digest-slot",
          url: buildTopicUrl(String(t.id || key)),
        };
      }
    });

    // 2. 候選正刊熱門事件（沿用焦點權重與去重結果）
    let bestEdition = null;
    const focusPool =
      typeof app.getIntroFocusItems === "function" ? app.getIntroFocusItems(10) : [];
    const editionCandidates = focusPool.length
      ? focusPool
      : (Array.isArray(state.articles) ? state.articles : [])
          .filter((a) => a && typeof app.getContentType === "function" && app.getContentType(a) === "edition")
          .slice(0, 12)
          .map((a, i) => ({
            fp: String(a.fp || "").trim(),
            title: String(a.title || "").trim(),
            category: typeof app.getCategory === "function" ? app.getCategory(a) : "",
            publishedAt: String(a.published_at || ""),
            outletCount: 0,
            weight: 40 - i,
            sourceItem: a,
          }));

    for (const cand of editionCandidates) {
      const fp = String(cand?.fp || "").trim();
      if (!fp || seenFps.has(fp)) continue;
      const title = String(cand.title || "").trim();
      if (!title) continue;

      const ageHrs = computeAgeHours(cand.publishedAt || cand.sourceItem?.published_at, nowMs);
      const recencyBonus = ageHrs <= 12 ? 18 : ageHrs <= 24 ? 12 : ageHrs <= 48 ? 6 : 0;
      const diversityBonus = runtime.lastDigestKind === "topic" ? 8 : 0;
      const score = (Number(cand.weight) || 20) + recencyBonus + diversityBonus;

      if (!bestEdition || score > bestEdition.score) {
        const srcItem = cand.sourceItem || cand;
        const cat = String(cand.category || "").trim();
        const lead =
          typeof app.buildShortLead === "function"
            ? app.buildShortLead(srcItem.background || "")
            : String(srcItem.background || "").slice(0, 68);
        const outletLabel = Number(cand.outletCount) >= 2 ? `${cand.outletCount} 家來源彙整` : brandName;
        const body = lead ? `${cat ? `[${cat}] ` : ""}${lead}` : `${cat ? `[${cat}] ` : ""}${outletLabel}，點擊閱讀多方觀點。`;

        bestEdition = {
          kind: "edition",
          id: fp,
          score,
          title: title,
          body: lead ? (lead.length > 86 ? `${lead.slice(0, 86)}…` : lead) : "點擊閱讀多方觀點。",
          tag: "toner-digest-slot",
          url: buildArticleUrl(srcItem),
        };
      }
    }

    if (bestTopic && bestEdition) {
      // 擇一推播：優先選取新鮮議題或綜合分數較高者
      if (bestTopic.isFresh && bestTopic.score >= bestEdition.score - 4) {
        return bestTopic;
      }
      return bestEdition.score >= bestTopic.score ? bestEdition : bestTopic;
    }
    return bestTopic || bestEdition || null;
  }

  async function getSwRegistrationWithTimeout(timeoutMs = 1800) {
    if (!("serviceWorker" in navigator)) return null;
    try {
      const existing = await navigator.serviceWorker.getRegistration("./");
      if (existing) return existing;
      return await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
      ]);
    } catch {
      return null;
    }
  }

  async function showBrowserNotification(payload, prefs) {
    if (getPermission() !== "granted") {
      return { ok: false, reason: "permission" };
    }

    const isEmergency = payload?.kind === "emergency";
    const isCold = isEmergency ? false : prefs.mode !== "standard";
    const iconUrl = getIconUrl();
    const options = {
      body: String(payload.body || ""),
      tag: String(payload.tag || "toner-update"),
      silent: isCold,
      renotify: !isCold,
      requireInteraction: false,
      data: {
        url: String(payload.url || getBaseUrl().toString()),
        kind: String(payload.kind || "digest"),
        id: String(payload.id || ""),
      },
    };
    if (iconUrl) {
      options.icon = iconUrl;
      options.badge = iconUrl;
    }

    const reg = await getSwRegistrationWithTimeout();
    if (reg && typeof reg.showNotification === "function") {
      try {
        await reg.showNotification(String(payload.title || getBrandName()), options);
        return { ok: true, via: "sw" };
      } catch {}
    }

    try {
      const notif = new window.Notification(String(payload.title || getBrandName()), options);
      notif.onclick = () => {
        try {
          window.focus();
        } catch {}
        notif.close();
        if (options.data?.url && typeof getAppRef().handleNotificationTarget === "function") {
          getAppRef().handleNotificationTarget(options.data.url);
        }
      };
      return { ok: true, via: "window" };
    } catch {
      return { ok: false, reason: "error" };
    }
  }

  async function syncPeriodicBackgroundCheck(enabled) {
    if (!("serviceWorker" in navigator)) return;
    try {
      const reg = await getSwRegistrationWithTimeout(1500);
      if (!reg || !reg.periodicSync) return;
      if (enabled) {
        await reg.periodicSync.register(PERIODIC_SYNC_TAG, {
          minInterval: 6 * 60 * 60 * 1000,
        });
      } else {
        await reg.periodicSync.unregister(PERIODIC_SYNC_TAG);
      }
    } catch {
      // 不支援或未授權背景同步時靜默忽略
    }
  }

  async function evaluateAndNotify({ forceIgnoreWindow = false, reason = "auto" } = {}) {
    if (evalInFlight) {
      return { sent: false, reason: "in-flight" };
    }
    evalInFlight = true;
    try {
      const prefs = loadPrefs();
      const now = new Date();
      const runtime = loadRuntimeState(now);
      runtime.lastCheckedAt = now.toISOString();

      if (!prefs.enabled || getPermission() !== "granted") {
        saveRuntimeState(runtime);
        syncNotificationUI();
        return { sent: false, reason: "disabled" };
      }

      // 首次啟用時先記錄既有示警基準，避免一次跳出舊示警造成打擾
      const state = getAppRef().state;
      if (!runtime.seededBaseline && state?.introEmergencyLoaded) {
        seedAlertBaseline(runtime);
      }

      const isManualCheck = reason === "manual";
      const effectiveCap = computeDynamicDailyCap(prefs);

      // 手動檢查不佔用每日上限，亦不受已達上限限制
      if (!isManualCheck && runtime.sentTodayCount >= effectiveCap) {
        saveRuntimeState(runtime);
        syncNotificationUI();
        return { sent: false, reason: "cap" };
      }

      const isSleep = isNightSleepTime(now);
      const activeWin = getActiveWindow(prefs, runtime, now);

      // 1. 優先檢查急難狀況通知（固定有聲；勾選急難夜間靜音時，23:00–08:00 擋下自動發送）
      if (prefs.types.emergency && state?.introEmergencyLoaded) {
        const canSendEmergency =
          isManualCheck ||
          (isSleep
            ? !prefs.quietNight
            : forceIgnoreWindow || prefs.emergencyOutsideWindow || Boolean(activeWin));

        if (canSendEmergency) {
          const emergencyCand = pickEmergencyCandidate(runtime);
          if (emergencyCand) {
            const res = await showBrowserNotification(emergencyCand, prefs);
            if (res.ok) {
              // 檢查動作不佔用每日上限！
              if (!isManualCheck) {
                runtime.sentTodayCount += 1;
              }
              runtime.notifiedAlertIds.push(emergencyCand.id);
              runtime.lastSentAt = now.toISOString();
              runtime.lastSentTitle = emergencyCand.title;
              saveRuntimeState(runtime);
              syncNotificationUI();
              return { sent: true, kind: "emergency", title: emergencyCand.title };
            }
          }
        }
      }

      // 2. 時段推播：新議題或正刊熱門事件（嚴格擇一；無聲冷通知夜間不受急難夜間靜音影響，可單獨成立）
      const nightDigestAllowed =
        isManualCheck ||
        !isSleep ||
        (prefs.mode === "cold" && Boolean(prefs.windows?.night)) ||
        (prefs.mode === "standard" && !prefs.quietNight && Boolean(prefs.windows?.night));
      if (prefs.types.topicOrEdition && state?.feedsLoaded && nightDigestAllowed && (activeWin || forceIgnoreWindow)) {
        const digestCand = pickTopicOrEditionCandidate(runtime, now);
        if (digestCand) {
          const res = await showBrowserNotification(digestCand, prefs);
          if (res.ok) {
            // 檢查動作不佔用每日上限！
            if (!isManualCheck) {
              runtime.sentTodayCount += 1;
            }
            if (activeWin) {
              runtime.sentWindows[activeWin.id] = true;
            }
            runtime.lastDigestKind = digestCand.kind;
            if (digestCand.kind === "topic") {
              runtime.notifiedTopicIds.push(digestCand.id);
            } else {
              runtime.notifiedArticleFps.push(digestCand.id);
            }
            runtime.lastSentAt = now.toISOString();
            runtime.lastSentTitle = digestCand.title;
            saveRuntimeState(runtime);
            syncNotificationUI();
            return { sent: true, kind: digestCand.kind, title: digestCand.title };
          }
        }
      }

      saveRuntimeState(runtime);
      syncNotificationUI();
      return { sent: false, reason: activeWin || forceIgnoreWindow ? "no-candidate" : "outside-window" };
    } finally {
      evalInFlight = false;
    }
  }

  async function sendTestNotification() {
    const prefs = loadPrefs();
    const perm = await ensurePermissionIfNeeded();
    if (perm !== "granted") {
      syncNotificationUI();
      return { ok: false, reason: perm };
    }
    const modeLabel = prefs.mode === "cold" ? "冷通知（靜音）" : "一般提醒";
    const freqLabel = prefs.capFrequency === "half_hourly" ? "每半小時一次" : "每小時一次";
    const res = await showBrowserNotification(
      {
        kind: "test",
        id: "test",
        title: "系統推播通知測試",
        body: `設定正常：已選時段依「${freqLabel}」動態上限每日 ${prefs.dailyCap} 則，檢查動作不佔用上限。`,
        tag: "toner-notif-test",
        url: getBaseUrl().toString(),
      },
      prefs
    );
    return res;
  }

  async function ensurePermissionIfNeeded() {
    if (!supportsNotifications()) return "unsupported";
    const current = getPermission();
    if (current === "granted" || current === "denied") return current;
    try {
      return await window.Notification.requestPermission();
    } catch {
      return getPermission();
    }
  }

  function showToastMessage(msg, ms = 2600) {
    const toastFn = getAppRef().showToast;
    if (typeof toastFn === "function") toastFn(msg, ms);
  }

  function formatPermissionLabel(perm) {
    if (perm === "granted") return "已允許";
    if (perm === "denied") return "已被瀏覽器封鎖";
    if (perm === "unsupported") return "此瀏覽器不支援";
    return "尚未授權";
  }

  function syncNotificationUI() {
    const prefs = loadPrefs();
    const runtime = loadRuntimeState();
    const perm = getPermission();
    const isActive = prefs.enabled && perm === "granted";

    // 更新頁首按鈕指示狀態
    for (const btn of document.querySelectorAll("[data-notif-open]")) {
      btn.classList.toggle("is-notif-active", isActive);
      if (btn.id === "notif-open-btn") {
        btn.setAttribute(
          "aria-label",
          isActive ? "瀏覽器通知設定（已啟用）" : "瀏覽器通知設定"
        );
        btn.setAttribute(
          "title",
          isActive ? `通知已啟用（今日 ${runtime.sentTodayCount}/${prefs.dailyCap} 則）` : "瀏覽器通知設定"
        );
      }
    }

    const dialog = document.getElementById("notif-settings-dialog");
    if (!dialog) return;

    const statusBadge = dialog.querySelector("#notif-status-badge");
    if (statusBadge) {
      statusBadge.textContent =
        perm === "granted"
          ? prefs.enabled
            ? "通知已啟用"
            : "已授權（暫停中）"
          : formatPermissionLabel(perm);
      statusBadge.setAttribute(
        "data-state",
        isActive ? "active" : perm === "denied" || perm === "unsupported" ? "blocked" : "idle"
      );
    }

    const quotaMeta = dialog.querySelector("#notif-quota-meta");
    if (quotaMeta) {
      quotaMeta.textContent = `今日已發送 ${runtime.sentTodayCount} / ${prefs.dailyCap} 則（手動檢查不計入）`;
    }

    const nextWinEl = dialog.querySelector("#notif-next-window");
    if (nextWinEl) {
      nextWinEl.textContent = isActive
        ? `下次時段：${getNextWindowSummary(prefs, runtime)}`
        : perm === "denied"
          ? "請至瀏覽器網址列或系統設定解除此網站的通知封鎖。"
          : perm === "unsupported"
            ? "目前環境不支援瀏覽器通知（iOS 請先加入主畫面後開啟）。"
            : "啟用後將於設定時段內自動靜音提醒。";
    }

    const masterBtn = dialog.querySelector("#notif-master-toggle");
    if (masterBtn) {
      masterBtn.disabled = perm === "unsupported";
      masterBtn.setAttribute("aria-pressed", isActive ? "true" : "false");
      masterBtn.classList.toggle("is-on", isActive);
      const labelSpan = masterBtn.querySelector(".notif-master-label");
      if (labelSpan) {
        labelSpan.textContent = isActive ? "已開啟" : perm === "denied" ? "已被封鎖" : "開啟通知";
      }
    }

    const modeBtns = dialog.querySelectorAll("[data-notif-mode]");
    for (const btn of modeBtns) {
      const val = btn.getAttribute("data-notif-mode");
      btn.setAttribute("aria-pressed", prefs.mode === val ? "true" : "false");
    }

    const freqBtns = dialog.querySelectorAll("[data-notif-freq]");
    for (const btn of freqBtns) {
      const val = btn.getAttribute("data-notif-freq");
      btn.setAttribute("aria-pressed", prefs.capFrequency === val ? "true" : "false");
    }

    const nightLockedByQuiet = prefs.mode === "standard" && Boolean(prefs.quietNight);
    for (const [winKey] of Object.entries(WINDOWS)) {
      const chip = dialog.querySelector(`[data-notif-window="${winKey}"]`);
      if (!chip) continue;
      if (winKey === "night") {
        chip.disabled = nightLockedByQuiet;
        chip.setAttribute("aria-pressed", !nightLockedByQuiet && prefs.windows?.night ? "true" : "false");
        chip.title = nightLockedByQuiet ? "已勾選急難夜間靜音勿擾，一般提醒模式下關閉夜間時段" : "";
      } else {
        chip.setAttribute("aria-pressed", prefs.windows?.[winKey] ? "true" : "false");
      }
    }

    const hintEl = dialog.querySelector("#notif-cap-calc-hint");
    if (hintEl) {
      const freqLabel = prefs.capFrequency === "half_hourly" ? "每半小時一次" : "每小時一次";
      hintEl.innerHTML = `依選取時段與「${freqLabel}」動態計算：每日上限 <strong>${prefs.dailyCap}</strong> 則（檢查不佔額度）`;
    }

    const digestChk = dialog.querySelector("#notif-type-digest");
    if (digestChk) digestChk.checked = prefs.types.topicOrEdition;
    const emergencyChk = dialog.querySelector("#notif-type-emergency");
    if (emergencyChk) emergencyChk.checked = prefs.types.emergency;
    const quietNightChk = dialog.querySelector("#notif-emergency-anytime");
    if (quietNightChk) {
      quietNightChk.checked = Boolean(prefs.quietNight);
      quietNightChk.disabled = false;
    }

    const testBtn = dialog.querySelector("#notif-test-btn");
    if (testBtn) testBtn.disabled = perm === "unsupported" || perm === "denied";

    const checkBtn = dialog.querySelector("#notif-check-now-btn");
    if (checkBtn) checkBtn.disabled = !isActive;

    const tzNote = dialog.querySelector("#notif-tz-note");
    if (tzNote) {
      tzNote.textContent = `時段依站台時區（${getTimezone()}）計算，且偏好僅保存於本機瀏覽器。`;
    }
  }

  function startScheduler() {
    if (intervalTimerId !== null) return;
    intervalTimerId = setInterval(() => {
      const prefs = loadPrefs();
      if (!prefs.enabled || getPermission() !== "granted") return;
      evaluateAndNotify({ reason: "interval" }).catch(() => {});
    }, CHECK_INTERVAL_MS);
  }

  function bindNotificationUI() {
    const dialog = document.getElementById("notif-settings-dialog");
    if (!dialog) return;

    for (const btn of document.querySelectorAll("[data-notif-open]")) {
      btn.addEventListener("click", () => {
        syncNotificationUI();
        if (typeof dialog.showModal === "function") {
          if (!dialog.open) dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
      });
    }

    dialog.addEventListener("click", (e) => {
      if (e.target === dialog || e.target.closest("[data-dialog-close]")) {
        if (typeof dialog.close === "function") {
          if (dialog.open) dialog.close();
        } else {
          dialog.removeAttribute("open");
        }
      }
    });

    const masterBtn = dialog.querySelector("#notif-master-toggle");
    if (masterBtn) {
      masterBtn.addEventListener("click", async () => {
        const prefs = loadPrefs();
        const isCurrentlyActive = prefs.enabled && getPermission() === "granted";
        if (isCurrentlyActive) {
          prefs.enabled = false;
          savePrefs(prefs);
          syncPeriodicBackgroundCheck(false);
          syncNotificationUI();
          showToastMessage("已暫停瀏覽器通知");
          return;
        }

        const perm = await ensurePermissionIfNeeded();
        if (perm === "granted") {
          prefs.enabled = true;
          savePrefs(prefs);
          const runtime = loadRuntimeState();
          if (!runtime.seededBaseline && getAppRef().state?.introEmergencyLoaded) {
            seedAlertBaseline(runtime);
          }
          syncPeriodicBackgroundCheck(true);
          syncNotificationUI();
          showToastMessage(
            prefs.mode === "cold"
              ? "已開啟冷通知（靜音，不打擾）"
              : "已開啟瀏覽器通知"
          );
        } else if (perm === "denied") {
          prefs.enabled = false;
          savePrefs(prefs);
          syncNotificationUI();
          showToastMessage("瀏覽器已封鎖通知權限，請於瀏覽器設定中開啟");
        } else if (perm === "unsupported") {
          showToastMessage("目前瀏覽器不支援通知功能");
        } else {
          syncNotificationUI();
          showToastMessage("尚未授予通知權限");
        }
      });
    }

    for (const btn of dialog.querySelectorAll("[data-notif-mode]")) {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute("data-notif-mode");
        const prefs = loadPrefs();
        prefs.mode = val === "standard" ? "standard" : "cold";
        if (prefs.mode === "standard" && prefs.quietNight) {
          prefs.windows.night = false;
        }
        prefs.dailyCap = computeDynamicDailyCap(prefs);
        savePrefs(prefs);
        syncNotificationUI();
      });
    }

    for (const btn of dialog.querySelectorAll("[data-notif-freq]")) {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute("data-notif-freq");
        if (val !== "hourly" && val !== "half_hourly") return;
        const prefs = loadPrefs();
        prefs.capFrequency = val;
        prefs.dailyCap = computeDynamicDailyCap(prefs);
        savePrefs(prefs);
        syncNotificationUI();
      });
    }

    for (const btn of dialog.querySelectorAll("[data-notif-window]")) {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-notif-window");
        if (!WINDOWS[key]) return;
        const prefs = loadPrefs();
        if (key === "night" && prefs.mode === "standard" && prefs.quietNight) {
          return;
        }
        const nextVal = !prefs.windows[key];
        prefs.windows[key] = nextVal;

        // 若開啟日間全時段 (day_all)，連動開啟晨、午、晚三個時段
        if (key === "day_all" && nextVal) {
          prefs.windows.morning = true;
          prefs.windows.lunch = true;
          prefs.windows.dinner = true;
        } else if (key === "morning" || key === "lunch" || key === "dinner") {
          // 若手動關閉其中一個，取消日間全時段勾選
          if (!nextVal) {
            prefs.windows.day_all = false;
          }
        }

        prefs.dailyCap = computeDynamicDailyCap(prefs);
        savePrefs(prefs);
        syncNotificationUI();
      });
    }

    const digestChk = dialog.querySelector("#notif-type-digest");
    if (digestChk) {
      digestChk.addEventListener("change", () => {
        const prefs = loadPrefs();
        prefs.types.topicOrEdition = Boolean(digestChk.checked);
        savePrefs(prefs);
        syncNotificationUI();
      });
    }

    const emergencyChk = dialog.querySelector("#notif-type-emergency");
    if (emergencyChk) {
      emergencyChk.addEventListener("change", () => {
        const prefs = loadPrefs();
        prefs.types.emergency = Boolean(emergencyChk.checked);
        savePrefs(prefs);
        syncNotificationUI();
      });
    }

    const quietNightChk = dialog.querySelector("#notif-emergency-anytime");
    if (quietNightChk) {
      quietNightChk.addEventListener("change", () => {
        const prefs = loadPrefs();
        prefs.quietNight = Boolean(quietNightChk.checked);
        if (prefs.mode === "standard" && prefs.quietNight) {
          prefs.windows.night = false;
        }
        prefs.dailyCap = computeDynamicDailyCap(prefs);
        savePrefs(prefs);
        syncNotificationUI();
      });
    }

    const testBtn = dialog.querySelector("#notif-test-btn");
    if (testBtn) {
      testBtn.addEventListener("click", async () => {
        const res = await sendTestNotification();
        if (res.ok) {
          const prefs = loadPrefs();
          showToastMessage(
            prefs.mode === "cold" ? "已發送靜音冷通知測試" : "已發送瀏覽器測試通知"
          );
        } else if (res.reason === "denied") {
          showToastMessage("瀏覽器已封鎖通知，請至設定解除封鎖");
        } else {
          showToastMessage("無法發送測試通知，請確認權限設定");
        }
      });
    }

    const checkBtn = dialog.querySelector("#notif-check-now-btn");
    if (checkBtn) {
      checkBtn.addEventListener("click", async () => {
        const nowMs = Date.now();
        if (nowMs - lastManualCheckMs < 2500) return;
        lastManualCheckMs = nowMs;
        const result = await evaluateAndNotify({ forceIgnoreWindow: true, reason: "manual" });
        if (result.sent) {
          showToastMessage("已推送一則最新通知（檢查動作不佔用每日上限）");
        } else if (result.reason === "no-candidate") {
          showToastMessage("目前無未讀的新議題、焦點或新示警");
        } else {
          showToastMessage("目前無待推播項目");
        }
      });
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      const prefs = loadPrefs();
      if (prefs.enabled && getPermission() === "granted") {
        evaluateAndNotify({ reason: "visibility" }).catch(() => {});
      }
      syncNotificationUI();
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (event) => {
        const data = event?.data;
        if (!data || typeof data !== "object") return;
        if (data.type === "TONER_NAVIGATE" && typeof data.url === "string") {
          if (typeof getAppRef().handleNotificationTarget === "function") {
            getAppRef().handleNotificationTarget(data.url);
          }
        } else if (data.type === "TONER_CHECK_NOTIFICATIONS") {
          evaluateAndNotify({ reason: "periodicsync" }).catch(() => {});
        }
      });
    }
  }

  async function initNotifications() {
    bindNotificationUI();
    syncNotificationUI();
    startScheduler();
    try {
      const res = await fetch("/api/notifications/config");
      if (res.ok) {
        const cfg = await res.json();
        if (cfg && typeof cfg === "object") {
          const localPrefs = loadPrefs();
          let changed = false;
          if (cfg.enabled !== undefined && cfg.enabled !== localPrefs.enabled) {
            localPrefs.enabled = Boolean(cfg.enabled);
            changed = true;
          }
          if (typeof cfg.quietNight === "boolean" && cfg.quietNight !== localPrefs.quietNight) {
            localPrefs.quietNight = cfg.quietNight;
            changed = true;
          }
          if (changed) {
            saveJsonStorage(NOTIF_PREFS_KEY, localPrefs);
            syncNotificationUI();
          }
        }
      }
    } catch {}
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    initNotifications,
    syncNotificationUI,
    evaluateAndNotify,
  });
})();
