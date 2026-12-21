(() => {
  const VIEW_ORDER = ["live", "topics", "timeline", "about"];
  const VIEW_LABELS = {
    live: "新聞",
    topics: "議題",
    timeline: "時間軸",
    about: "關於",
  };
  const WEEKDAY_LABELS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
  const PREF_STORAGE_KEY = "toner_reader_prefs_v4";
  const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

  function loadStoredPrefs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PREF_STORAGE_KEY) || "null");
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveStoredPrefs(prefs) {
    try {
      localStorage.setItem(PREF_STORAGE_KEY, JSON.stringify(prefs));
    } catch {}
  }

  const storedPrefs = loadStoredPrefs();

  const SNAPSHOT_STORAGE_KEY = "toner_swr_snapshot_v1";
  const SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
  const PUBLISHERS_STORAGE_KEY = "toner_publishers_registry_v1";
  const PUBLISHERS_MAX_AGE_MS = 24 * 60 * 60 * 1000;

  const els = {
    siteHeader: document.getElementById("site-header"),
    introDashboard: document.getElementById("intro-dashboard"),
    introEmergencyBlock: document.getElementById("intro-emergency-block"),
    introEmergencyMeta: document.getElementById("intro-emergency-meta"),
    introEmergencyToggle: document.getElementById("intro-emergency-toggle"),
    introEmergencyControls: document.getElementById("intro-emergency-controls"),
    introEmergencyCats: document.getElementById("intro-emergency-cats"),
    introEmergencySearch: document.getElementById("intro-emergency-search"),
    introEmergencyExpiredToggle: document.getElementById("intro-emergency-expired-toggle"),
    introEmergencyList: document.getElementById("intro-emergency-list"),
    introWeatherMeta: document.getElementById("intro-weather-meta"),
    introWeatherNote: document.getElementById("intro-weather-note"),
    introWeatherGrid: document.getElementById("intro-weather-grid"),
    introSummaryMeta: document.getElementById("intro-summary-meta"),
    introSummaryFoot: document.getElementById("intro-summary-foot"),
    introSummaryToggle: document.getElementById("intro-summary-toggle"),
    introSummaryBody: document.getElementById("intro-summary-body"),
    introFocusMeta: document.getElementById("intro-focus-meta"),
    introFocusList: document.getElementById("intro-focus-list"),
    navDockAnchor: document.getElementById("nav-dock-anchor"),
    navSpacer: document.getElementById("nav-spacer"),
    slotNav: document.getElementById("slot-nav"),
    navBackTopBtn: document.getElementById("nav-back-top-btn"),
    navInner: document.getElementById("publication-tabs-track") || document.querySelector(".publication-nav-inner"),
    categoryBar: document.querySelector(".category-bar"),
    controlsWrap: document.querySelector(".news-controls-wrap"),
    editionHeading: document.getElementById("edition-heading"),
    editionDate: document.getElementById("edition-date"),
    viewButtons: [...document.querySelectorAll("[data-view]")],
    catAllButton: document.querySelector(".category-bar [data-cat-all]"),
    catButtons: [...document.querySelectorAll(".category-bar [data-cat]")],
    prefButtons: [...document.querySelectorAll(".preference-button[data-pref]")],
    zoomBar: document.getElementById("timeline-zoom-bar"),
    zoomButtons: [...document.querySelectorAll(".zoom-btn[data-zoom]")],
    zoomHint: document.getElementById("timeline-zoom-hint"),
    storyList: document.getElementById("story-list"),
    metricArticles: document.getElementById("metric-articles"),
    metricModes: document.getElementById("metric-modes"),
    metricTokens: document.getElementById("metric-tokens"),
    metricUpdated: document.getElementById("metric-updated"),
    metricMonthlyTokens: document.getElementById("metric-monthly-tokens"),
    metricMonthlyNote: document.getElementById("metric-monthly-note"),
  };

  const defaultCategoryList = els.catButtons
    .map((btn) => String(btn.getAttribute("data-cat") || "").trim())
    .filter(Boolean);

  const state = {
    view: "live",
    defaultCategoryList,
    activeCategories: new Set(defaultCategoryList),
    timelineZoom: "day",
    theme: storedPrefs?.theme || document.documentElement.getAttribute("data-theme") || "light",
    font: storedPrefs?.font || document.documentElement.getAttribute("data-font") || "classic",
    textSize: storedPrefs?.textSize || document.documentElement.getAttribute("data-text-size") || "standard",
    systemStatus: null,
    syncMeta: null,
    firebaseConfig: null,
    firestoreDataPromise: null,
    firestoreResult: null,
    githubRepo: "",
    githubMeta: null,
    publisherRegistry: null,
    publisherRegistryLoaded: false,
    editionDateYYMMDD: "",
    articles: [],
    topics: [],
    feedsLoaded: false,
    hydratedFromCache: false,
    expandedFp: "",
    activeItemFp: "",
    detailLoadingFp: "",
    highlightedFp: "",
    editionDetailExpanded: false,
    expandedTopicId: "",
    detailCache: new Map(),
    introEmergencyAllAlerts: [],
    introEmergencyAlerts: [],
    introEmergencyUpdatedAt: "",
    introEmergencyLoaded: false,
    introEmergencyError: null,
    introEmergencyExpanded: false,
    introEmergencyTickerIdx: 0,
    introEmergencyCategory: "all",
    introEmergencyKeyword: "",
    introEmergencyShowExpired: false,
    introWeather: null,
    introWeatherLoaded: false,
    introSummary: null,
    introSummaryLoaded: false,
    introSummaryExpanded: false,
    introFocusOverride: [],
    navScrollPhase: "bottom",
    visibleStoryCount: 18,
    visibleTopicCount: 16,
    visibleTimelineCount: 36,
    archivePendingPaths: [],
    archiveLoading: false,
    archiveTotalCount: 0,
    initialized: false,
  };

  function isCategoryEnabled(cat) {
    const clean = String(cat || "").trim() || "未分類";
    if (!state.activeCategories || state.activeCategories.size === 0) return false;
    if (clean === "未分類") return state.activeCategories.size === defaultCategoryList.length;
    return state.activeCategories.has(clean);
  }

  function escapeHtml(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeNewlines(raw) {
    return String(raw ?? "")
      .replace(/\\r\\n/g, "\n")
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\n")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");
  }

  function formatParagraphsHtml(raw, className = "story-paragraph") {
    const normalized = normalizeNewlines(raw).trim();
    if (!normalized) return "";
    const blocks = normalized
      .split(/\n\s*\n+/)
      .map((b) => b.trim())
      .filter(Boolean);

    if (!blocks.length) return "";
    return blocks
      .map((block) => `<p class="${escapeHtml(className)}">${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
      .join("");
  }

  function isSafeHttpUrl(rawUrl) {
    const u = String(rawUrl || "").trim();
    if (!u) return false;
    try {
      const parsed = new URL(u, window.location.origin);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  function normalizeRelPath(relOrUrl) {
    const raw = String(relOrUrl || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    return raw.startsWith("./") ? raw : `./${raw.replace(/^\/+/, "")}`;
  }

  function normalizeSafeArticleFile(rawFile) {
    const clean = String(rawFile || "").trim().replace(/^\/+/, "");
    if (!clean || clean.includes("..")) return "";
    const noDot = clean.startsWith("./") ? clean.slice(2) : clean;
    if (!/^articles\/[a-zA-Z0-9_./-]+\.json$/.test(noDot)) return "";
    return noDot;
  }

  function buildArticleShareUrl(item, fp) {
    const cleanFp = String(fp || item?.fp || "").trim();
    if (!cleanFp) return "";
    const url = new URL(window.location.href);
    url.searchParams.delete("edition");
    url.searchParams.delete("article");
    url.searchParams.delete("file");
    url.searchParams.set("article", cleanFp);
    const safeFile = normalizeSafeArticleFile(item?.article_file || "");
    if (safeFile) {
      url.searchParams.set("file", safeFile);
    }
    url.hash = "";
    return url.toString();
  }

  function parseArticleDeepLink() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      let fp = String(params.get("article") || params.get("edition") || "").trim();
      let articleFile = normalizeSafeArticleFile(params.get("file") || "");

      const rawHash = String(window.location.hash || "").trim();
      if (!fp && rawHash) {
        const cleanedHash = rawHash.replace(/^#/, "");
        if (cleanedHash.startsWith("edition-")) {
          const [fpPart, queryPart] = cleanedHash.slice("edition-".length).split("?");
          try {
            fp = decodeURIComponent(fpPart || "").trim();
          } catch {
            fp = String(fpPart || "").trim();
          }
          if (queryPart && !articleFile) {
            const hParams = new URLSearchParams(queryPart);
            articleFile = normalizeSafeArticleFile(hParams.get("file") || "");
          }
        } else if (cleanedHash.includes("=")) {
          const hParams = new URLSearchParams(cleanedHash);
          fp = String(hParams.get("article") || hParams.get("edition") || "").trim();
          if (!articleFile) {
            articleFile = normalizeSafeArticleFile(hParams.get("file") || "");
          }
        }
      }

      if (!fp) return null;
      return { fp, articleFile };
    } catch {
      return null;
    }
  }

  function getCategory(item) {
    return String(item?.category ?? item?.main_category ?? "").trim() || "未分類";
  }

  function hashSoftTone(label, count = 8) {
    const s = String(label || "").trim();
    if (!s) return 0;
    let h = 2166136261;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h) % count;
  }

  function getSoftToneClass(label) {
    return `tone-${hashSoftTone(label, 8)}`;
  }

  function getTags(item) {
    const rawList = Array.isArray(item?.tags)
      ? item.tags
      : Array.isArray(item?.keywords)
        ? item.keywords
        : item?.tag
          ? [item.tag]
          : [];
    const seen = new Set();
    const out = [];
    for (const t of rawList) {
      const clean = String(t || "").replace(/^#+\s*/, "").trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
    }
    return out;
  }

  function getContentType(item) {
    return String(item?.content_type || "").trim().toLowerCase() === "edition" ? "edition" : "digest";
  }

  function buildShortLead(text) {
    const clean = normalizeNewlines(text).trim();
    if (!clean) return "";
    const firstParagraph = clean.split(/\n\s*\n+/)[0]?.trim() || clean;
    const firstSentence = firstParagraph.split(/[。！？!?]/)[0]?.trim();
    if (!firstSentence) return firstParagraph.slice(0, 94);
    return firstSentence.length > 94 ? `${firstSentence.slice(0, 94)}…` : `${firstSentence}。`;
  }

  function formatTime(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr);
    return d.toLocaleString("zh-TW", {
      timeZone: "Asia/Taipei",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  function formatFullEditionDate(yymmddStr) {
    const parts = String(yymmddStr || "").trim().split("/").map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) {
      const year = parts[0] < 100 ? 2000 + parts[0] : parts[0];
      const month = parts[1];
      const day = parts[2];
      const dt = new Date(Date.UTC(year, month - 1, day));
      const wd = WEEKDAY_LABELS[dt.getUTCDay()] || "";
      return `${year} 年 ${String(month).padStart(2, "0")} 月 ${String(day).padStart(2, "0")} 日（${wd}）`;
    }
    return String(yymmddStr || "");
  }

  function getTaipeiTodayYYMMDD() {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "2-digit",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
    return `${parts.year}/${parts.month}/${parts.day}`;
  }

  function getResetAnchorInfo(nowMs = Date.now(), resetHourRaw = 0) {
    const resetHour = Math.min(23, Math.max(0, Number(resetHourRaw) || 0));
    const shifted = new Date(nowMs + TAIPEI_OFFSET_MS - resetHour * 3600000);
    const yy = String(shifted.getUTCFullYear()).slice(-2);
    const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(shifted.getUTCDate()).padStart(2, "0");
    return {
      cycleYYMMDD: `${yy}/${mm}/${dd}`,
      cycleYM: `${yy}/${mm}`,
      resetLabel: `${String(resetHour).padStart(2, "0")}:00 重置`,
    };
  }

  function toStaticVersionToken(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    const digits = s.replace(/\D+/g, "");
    if (digits.length >= 8) return digits.slice(0, 14);
    return s.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24);
  }

  function getLastSyncYYMMDD() {
    const raw = String(state.syncMeta?.last_github_sync_at || state.systemStatus?.last_github_sync_at || "").trim();
    if (!raw) return "";
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return "";
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "2-digit",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
    return `${parts.year}/${parts.month}/${parts.day}`;
  }

  function getSyncVersionToken() {
    return toStaticVersionToken(
      state.syncMeta?.last_github_sync_at || state.systemStatus?.last_github_sync_at || ""
    );
  }

  async function fetchJsonOrNull(url, options = {}) {
    const baseTarget = normalizeRelPath(url);
    if (!baseTarget) return null;
    const version = String(options?.version || "").trim();
    const cacheMode = options?.cache || "default";
    let target = baseTarget;
    if (version) {
      const sep = target.includes("?") ? "&" : "?";
      target = `${target}${sep}v=${encodeURIComponent(version)}`;
    }
    try {
      const res = await fetch(target, { cache: cacheMode });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  async function loadFirebaseConfig() {
    if (state.firebaseConfig) return state.firebaseConfig;
    try {
      const fbMod = window.TonerFirebase || (await import("./firebase-client.js"));
      state.firebaseConfig = await fbMod.loadFirebaseConfig();
      return state.firebaseConfig;
    } catch {
      return null;
    }
  }

  async function fetchFirestoreData(forceRefresh = false) {
    if (!forceRefresh && state.firestoreResult) return state.firestoreResult;
    if (!forceRefresh && state.firestoreDataPromise) return state.firestoreDataPromise;

    state.firestoreDataPromise = (async () => {
      try {
        const fbMod = window.TonerFirebase || (await import("./firebase-client.js"));
        state.firebaseConfig = await fbMod.loadFirebaseConfig();
        const result = await fbMod.fetchFirestoreData({ forceRefresh });
        if (!result) return null;

        for (const doc of result.articles || []) {
          if (doc && doc.fp) {
            doc._fromFirestore = true;
            state.detailCache.set(String(doc.fp), doc);
          }
        }

        state.syncMeta = result.syncMeta || {};
        state.firestoreResult = result;
        return result;
      } catch (err) {
        console.warn("[TonerApp] Cloud Firestore 讀取失敗，改讀 GitHub 歸檔：", err);
        return null;
      }
    })();

    return state.firestoreDataPromise;
  }

  function resolveGitHubRepoSlug() {
    try {
      const qRepo = String(new URLSearchParams(window.location.search).get("repo") || "").trim();
      if (/^[^/\s]+\/[^/\s]+$/.test(qRepo)) return qRepo;
    } catch {}

    const fromStatus = String(state.systemStatus?.github_repo || "").trim();
    if (/^[^/\s]+\/[^/\s]+$/.test(fromStatus)) return fromStatus;

    const host = String(window.location.hostname || "").toLowerCase();
    const pathParts = String(window.location.pathname || "")
      .split("/")
      .filter(Boolean);

    if (host.endsWith(".github.io")) {
      const owner = host.replace(/\.github\.io$/, "");
      const repo = pathParts[0] || "";
      if (owner && repo) return `${owner}/${repo}`;
    }

    const metaRepo = document.querySelector('meta[name="github-repo"]')?.getAttribute("content")?.trim() || "";
    if (/^[^/\s]+\/[^/\s]+$/.test(metaRepo)) return metaRepo;

    return "";
  }

  async function fetchGitHubRepoInfo() {
    const slug = resolveGitHubRepoSlug();
    state.githubRepo = slug;
    if (!slug) {
      state.githubMeta = null;
      return null;
    }

    const cacheKey = `toner_gh_repo_${slug}`;
    const ttlMs = 15 * 60 * 1000;

    try {
      const cachedRaw = sessionStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Date.now() - Number(cached.ts || 0) < ttlMs && cached.data) {
          state.githubMeta = cached.data;
          return cached.data;
        }
      }
    } catch {}

    try {
      const res = await fetch(`https://api.github.com/repos/${slug}`, {
        headers: { Accept: "application/vnd.github+json" },
        cache: "no-store",
      });
      if (!res.ok) return state.githubMeta || null;
      const json = await res.json();
      const sizeKb = Number(json?.size);
      const parsed = {
        fullName: String(json?.full_name || slug),
        usedMb: Number.isFinite(sizeKb) && sizeKb >= 0 ? sizeKb / 1024 : null,
        pushedAt: String(json?.pushed_at || ""),
        updatedAt: String(json?.updated_at || ""),
        htmlUrl: String(json?.html_url || `https://github.com/${slug}`),
      };
      state.githubMeta = parsed;
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: parsed }));
      } catch {}
      return parsed;
    } catch {
      return state.githubMeta || null;
    }
  }

  function unwrapRedirectUrl(rawUrl = "") {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.hostname.toLowerCase().includes("bing.com")) {
        const inner = parsed.searchParams.get("url");
        if (inner && /^https?:\/\//i.test(inner)) {
          return decodeURIComponent(inner);
        }
      }
    } catch {}
    return rawUrl;
  }

  let publisherIndexCache = null;
  let publisherRegistryInflight = null;

  function compactPublisherKey(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/臺/g, "台")
      .replace(/[^\w\u4e00-\u9fff]+/g, "");
  }

  function buildPublisherIndex(rawRegistry) {
    const raw = rawRegistry && typeof rawRegistry === "object" ? rawRegistry : {};
    const aggregators = Array.isArray(raw.aggregators) ? raw.aggregators : [];
    const publishers = Array.isArray(raw.publishers) ? raw.publishers : [];

    const byId = new Map();
    const aliasToId = new Map();
    const domainToId = [];
    const aggKeys = new Set();
    const aggPrefixes = [];
    const aggDomains = [];

    for (const agg of aggregators) {
      if (!agg || typeof agg !== "object") continue;
      const names = [
        agg.id,
        agg.display_name,
        agg.short_name,
        ...(Array.isArray(agg.aliases) ? agg.aliases : []),
        ...(Array.isArray(agg.typos) ? agg.typos : []),
      ];
      for (const n of names) {
        const k = compactPublisherKey(n);
        if (k) aggKeys.add(k);
      }
      for (const p of Array.isArray(agg.prefixes) ? agg.prefixes : []) {
        const pk = compactPublisherKey(p);
        if (pk) aggPrefixes.push(pk);
      }
      for (const d of Array.isArray(agg.domains) ? agg.domains : []) {
        const dom = String(d || "").trim().toLowerCase().replace(/^\.+/, "");
        if (dom) aggDomains.push(dom);
      }
    }

    for (const pub of publishers) {
      if (!pub || typeof pub !== "object") continue;
      const pubId = String(pub.id || "").trim().toLowerCase();
      if (!pubId) continue;
      byId.set(pubId, pub);

      const names = [
        pubId,
        pub.display_name,
        pub.short_name,
        ...(Array.isArray(pub.aliases) ? pub.aliases : []),
        ...(Array.isArray(pub.typos) ? pub.typos : []),
      ];
      for (const n of names) {
        const k = compactPublisherKey(n);
        if (k && !aggKeys.has(k) && !aliasToId.has(k)) {
          aliasToId.set(k, pubId);
        }
      }
      for (const d of Array.isArray(pub.domains) ? pub.domains : []) {
        const dom = String(d || "").trim().toLowerCase().replace(/^\.+/, "");
        if (dom) domainToId.push([dom, pubId]);
      }
    }

    domainToId.sort((a, b) => b[0].length - a[0].length);
    aggDomains.sort((a, b) => b.length - a.length);
    aggPrefixes.sort((a, b) => b.length - a.length);

    return {
      raw,
      byId,
      aliasToId,
      domainToId,
      aggKeys,
      aggPrefixes,
      aggDomains,
    };
  }

  function getPublisherIndex() {
    if (!publisherIndexCache && state.publisherRegistry) {
      publisherIndexCache = buildPublisherIndex(state.publisherRegistry);
    }
    return publisherIndexCache;
  }

  function hydratePublisherRegistryFromStorage() {
    try {
      const raw = localStorage.getItem(PUBLISHERS_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.data || typeof parsed.data !== "object") return false;
      if (Date.now() - Number(parsed.ts || 0) > PUBLISHERS_MAX_AGE_MS) return false;
      state.publisherRegistry = parsed.data;
      publisherIndexCache = buildPublisherIndex(parsed.data);
      state.publisherRegistryLoaded = true;
      return true;
    } catch {
      return false;
    }
  }

  hydratePublisherRegistryFromStorage();

  async function loadPublisherRegistry({ forceRefresh = false } = {}) {
    if (!forceRefresh && state.publisherRegistryLoaded && state.publisherRegistry) {
      return state.publisherRegistry;
    }
    if (!forceRefresh && publisherRegistryInflight) {
      return publisherRegistryInflight;
    }
    publisherRegistryInflight = (async () => {
      try {
        const syncVer = getSyncVersionToken();
        const data = await fetchJsonOrNull(
          "./publishers.json",
          syncVer ? { version: syncVer, cache: "no-cache" } : { cache: "no-cache" }
        );
        if (data && typeof data === "object" && Array.isArray(data.publishers)) {
          state.publisherRegistry = data;
          publisherIndexCache = buildPublisherIndex(data);
          state.publisherRegistryLoaded = true;
          try {
            localStorage.setItem(PUBLISHERS_STORAGE_KEY, JSON.stringify({ ts: Date.now(), data }));
          } catch {}
        }
        return state.publisherRegistry;
      } finally {
        publisherRegistryInflight = null;
      }
    })();
    return publisherRegistryInflight;
  }

  function getPublisherRegistry() {
    return state.publisherRegistry || null;
  }

  function getPublisherEntry(pubId) {
    const idx = getPublisherIndex();
    const key = String(pubId || "").trim().toLowerCase();
    if (!idx || !key) return null;
    return idx.byId.get(key) || null;
  }

  function getCoreRssPublishers() {
    const list = Array.isArray(state.publisherRegistry?.publishers)
      ? state.publisherRegistry.publishers
      : [];
    return list
      .filter((pub) => pub && typeof pub === "object" && String(pub.rss_url || "").trim())
      .map((pub) => ({
        id: String(pub.id || "").trim(),
        name: String(pub.display_name || pub.short_name || pub.id || "").trim(),
        shortName: String(pub.short_name || pub.display_name || pub.id || "").trim(),
        tag: String(pub.tag || "").trim(),
        url: String(pub.rss_url || "").trim(),
      }));
  }

  function isAggregatorNameOrKey(rawName, idx) {
    const key = compactPublisherKey(rawName);
    if (!key || !idx) return false;
    if (idx.aggKeys.has(key)) return true;
    return idx.aggPrefixes.some((prefix) => key.startsWith(prefix));
  }

  function stripTrailingAggFromName(rawName, idx) {
    let text = String(rawName || "").replace(/\s+/g, " ").trim();
    if (!text || !idx) return text;
    const onMatch = text.match(/\s+on\s+([^|/／\-]{2,32})\s*$/i);
    if (onMatch && isAggregatorNameOrKey(onMatch[1], idx)) {
      text = text.slice(0, onMatch.index).trim();
    }
    for (const sep of [" - ", "／", "｜", "|"]) {
      if (!text.includes(sep)) continue;
      const pos = text.lastIndexOf(sep);
      const left = text.slice(0, pos).trim();
      const right = text.slice(pos + sep.length).trim();
      if (left && right && isAggregatorNameOrKey(right, idx)) {
        text = left;
      }
    }
    return text;
  }

  function resolveIdFromUrl(rawUrl, idx) {
    if (!rawUrl || !idx) return "";
    const effectiveUrl = unwrapRedirectUrl(rawUrl);
    try {
      const host = new URL(effectiveUrl).hostname.replace(/^www\./i, "").toLowerCase();
      if (!host) return "";
      for (const aggDom of idx.aggDomains) {
        if (host === aggDom || host.endsWith(`.${aggDom}`)) {
          return "";
        }
      }
      for (const [dom, pubId] of idx.domainToId) {
        if (host === dom || host.endsWith(`.${dom}`)) {
          return pubId;
        }
      }
      return "";
    } catch {
      return "";
    }
  }

  function resolveIdFromTitleTail(rawTitle, idx) {
    if (!rawTitle || !idx) return "";
    let t = stripTrailingAggFromName(String(rawTitle || "").trim(), idx);
    const bracketMatch = t.match(/^\[([^\]]{2,20})\]/);
    if (bracketMatch && bracketMatch[1]) {
      const k = compactPublisherKey(bracketMatch[1]);
      if (idx.aliasToId.has(k)) return idx.aliasToId.get(k);
    }
    for (const sep of [" - ", " – ", " — ", "／", "｜", "|"]) {
      if (!t.includes(sep)) continue;
      const pos = t.lastIndexOf(sep);
      const tail = t.slice(pos + sep.length).trim();
      if (tail && tail.length <= 28) {
        const k = compactPublisherKey(tail);
        if (idx.aliasToId.has(k)) return idx.aliasToId.get(k);
      }
    }
    return "";
  }

  function resolvePublisherInfo(entryOrName, fallbackUrl = "", fallbackTitle = "") {
    const idx = getPublisherIndex();
    const isObj = entryOrName && typeof entryOrName === "object";
    const obj = isObj ? entryOrName : {};
    const rawStr = isObj ? "" : String(entryOrName || "").trim();

    const candidateIds = isObj
      ? [obj.publisher_id, obj.canonical_publisher]
      : [rawStr];
    const candidateNames = isObj
      ? [obj.source, obj.publisher, obj.name]
      : [rawStr];
    const candidateUrls = isObj
      ? [obj.publisher_url, obj.url, obj.link, obj.href, fallbackUrl]
      : [fallbackUrl];
    const candidateTitle = isObj
      ? String(obj.raw_title || obj.title || obj.headline || fallbackTitle || "").trim()
      : String(fallbackTitle || "").trim();

    let resolvedId = "";

    if (idx) {
      for (const cid of candidateIds) {
        const cleanId = String(cid || "").trim().toLowerCase();
        if (cleanId && idx.byId.has(cleanId)) {
          resolvedId = cleanId;
          break;
        }
        const k = compactPublisherKey(cid);
        if (k && idx.aliasToId.has(k)) {
          resolvedId = idx.aliasToId.get(k);
          break;
        }
      }

      if (!resolvedId) {
        for (const cname of candidateNames) {
          const stripped = stripTrailingAggFromName(cname, idx);
          if (!stripped || isAggregatorNameOrKey(stripped, idx)) continue;
          const k = compactPublisherKey(stripped);
          if (k && idx.aliasToId.has(k)) {
            resolvedId = idx.aliasToId.get(k);
            break;
          }
          const trimmed = k.replace(/(?:新聞網|新聞台|新聞|電子報|報系)$/, "");
          if (trimmed && idx.aliasToId.has(trimmed)) {
            resolvedId = idx.aliasToId.get(trimmed);
            break;
          }
        }
      }

      if (!resolvedId) {
        for (const cu of candidateUrls) {
          const fromDom = resolveIdFromUrl(cu, idx);
          if (fromDom) {
            resolvedId = fromDom;
            break;
          }
        }
      }

      if (!resolvedId && candidateTitle) {
        resolvedId = resolveIdFromTitleTail(candidateTitle, idx);
      }
    }

    if (resolvedId && idx && idx.byId.has(resolvedId)) {
      const entry = idx.byId.get(resolvedId);
      const displayName = String(entry.display_name || entry.short_name || resolvedId).trim();
      const shortName = String(entry.short_name || entry.display_name || resolvedId).trim();
      return {
        id: resolvedId,
        displayName,
        shortName,
        tag: String(entry.tag || "").trim(),
        rssUrl: String(entry.rss_url || "").trim(),
        isKnown: true,
      };
    }

    const fallbackRawName = candidateNames.map((n) => String(n || "").trim()).find(Boolean) || "";
    let cleanFallback = idx ? stripTrailingAggFromName(fallbackRawName, idx) : fallbackRawName;
    if (!cleanFallback) {
      const firstUrl = candidateUrls.map((u) => String(u || "").trim()).find(Boolean) || "";
      if (firstUrl) {
        try {
          cleanFallback = new URL(unwrapRedirectUrl(firstUrl)).hostname.replace(/^www\./i, "").toLowerCase();
        } catch {}
      }
    }
    return {
      id: String((isObj ? obj.publisher_id || obj.canonical_publisher : "") || "").trim().toLowerCase(),
      displayName: cleanFallback || "新聞來源",
      shortName: cleanFallback || "新聞來源",
      tag: "",
      rssUrl: "",
      isKnown: false,
    };
  }

  function resolvePublisherDisplayName(entryOrName, options = {}) {
    const info = resolvePublisherInfo(
      entryOrName,
      options?.fallbackUrl || "",
      options?.fallbackTitle || ""
    );
    const chosen = options?.short ? info.shortName : info.displayName;
    if (chosen && chosen !== "新聞來源") return chosen;
    return String(options?.fallback || chosen || "新聞來源").trim();
  }

  function inferPublisherFromTitleOrUrl(title = "", url = "") {
    return resolvePublisherDisplayName(
      { title, url },
      { fallbackUrl: url, fallbackTitle: title, fallback: "新聞來源" }
    );
  }

  function normalizeSources(detail) {
    const rawList = [];
    if (Array.isArray(detail?.external_links)) rawList.push(...detail.external_links);
    if (Array.isArray(detail?.sources)) rawList.push(...detail.sources);
    if (Array.isArray(detail?.recent_links)) rawList.push(...detail.recent_links);
    if (Array.isArray(detail?.supplemental_refs)) rawList.push(...detail.supplemental_refs);
    if (Array.isArray(detail?.related_links)) rawList.push(...detail.related_links);

    const seen = new Set();
    const out = [];
    for (const s of rawList) {
      if (!s || typeof s !== "object") continue;
      const url = String(s.url || s.link || s.href || "").trim();
      if (!isSafeHttpUrl(url)) continue;
      const key = url.replace(/\/+$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const title = String(s.title || s.headline || url).trim();
      const pubInfo = resolvePublisherInfo(s, url, title);
      const image = String(s.image || s.image_url || s.thumbnail || "").trim();

      out.push({
        publisherId: pubInfo.id || String(s.publisher_id || "").trim(),
        source: pubInfo.displayName,
        title,
        url,
        publishedAt: String(s.published_at || "").trim(),
        image: isSafeHttpUrl(image) ? image : "",
      });
    }
    return out;
  }

  function extractPointTexts(rawVal) {
    if (rawVal === null || rawVal === undefined) return [];
    if (Array.isArray(rawVal)) {
      const out = [];
      for (const p of rawVal) {
        if (typeof p === "string") {
          const clean = p.trim();
          if (clean) out.push(clean);
        } else if (p && typeof p === "object") {
          const txt = String(p.text || p.point || p.content || p.summary || "").trim();
          if (txt) out.push(txt);
        }
      }
      return out;
    }
    if (typeof rawVal === "string") {
      const s = rawVal.trim();
      if (!s) return [];
      // 處理 Python list repr 字串，如 "['觀點1', '觀點2']"
      if (s.startsWith("[")) {
        const inner = s.replace(/^\[/, "").replace(/\]\s*\}?\s*$/, "").trim();
        const quoted = [...inner.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1].trim()).filter(Boolean);
        if (quoted.length) return quoted;
      }
      return [s];
    }
    return [];
  }

  function parseSinglePerspectiveString(rawStr) {
    const s = String(rawStr || "").trim();
    if (!s) return null;

    // 1. 嘗試解析合法 JSON 字串
    if (s.startsWith("{") && s.endsWith("}")) {
      try {
        const parsed = JSON.parse(s);
        if (parsed && typeof parsed === "object") {
          return parseSinglePerspectiveObject(parsed);
        }
      } catch {}
    }

    // 2. 相容 Python dict repr（含舊管線截斷缺少結尾 '} 之資料）
    // 例："{'actor': '衛福部', 'stance': '透過將三班護病比正式入法..."
    if (s.startsWith("{") && /['"](?:actor|label|side|name|stakeholder|group|party)['"]\s*:/.test(s)) {
      const actorMatch = s.match(
        /['"](?:actor|label|side|name|stakeholder|group|party)['"]\s*:\s*['"]([^'"]+)['"]/
      );
      const bodyMatch = s.match(
        /['"](?:points?|stance|content|standpoint|viewpoint|text|summary|description|arguments?)['"]\s*:\s*(.*)$/s
      );
      const actor = actorMatch ? actorMatch[1].trim() : "";
      let points = [];
      if (bodyMatch) {
        let rawBody = bodyMatch[1].trim();
        if (rawBody.startsWith("[")) {
          points = extractPointTexts(rawBody);
        } else {
          rawBody = rawBody
            .replace(/^['"]/, "")
            .replace(/\s*\}\s*$/, "")
            .replace(/['"]\s*$/, "")
            .replace(/\\n/g, "\n")
            .trim();
          if (rawBody) points = [rawBody];
        }
      }
      if (actor || points.length) {
        return { actor, points };
      }
    }

    // 3. 一般「立場主體：論點內容」字串
    const colonMatch = s.match(/^([^：:]{2,34})[：:]\s*(.+)$/s);
    if (colonMatch) {
      const candidateActor = colonMatch[1].trim();
      const rest = colonMatch[2].trim();
      const looksLikeUrl = /^(?:https?|ftp)$/i.test(candidateActor);
      const hasSentenceEnd = /[。！？!?]/.test(candidateActor);
      if (!looksLikeUrl && !hasSentenceEnd && rest) {
        return { actor: candidateActor, points: [rest] };
      }
    }

    // 4. 純敘述句（不硬塞假標題）
    return { actor: "", points: [s] };
  }

  function parseSinglePerspectiveObject(entry, fallbackActor = "") {
    if (!entry || typeof entry !== "object") return null;
    const actor = String(
      entry.actor ||
        entry.label ||
        entry.side ||
        entry.name ||
        entry.stakeholder ||
        entry.group ||
        entry.party ||
        entry.role ||
        fallbackActor ||
        ""
    ).trim();

    const rawPointField =
      entry.points ??
      entry.point ??
      entry.content ??
      entry.stance ??
      entry.standpoint ??
      entry.viewpoint ??
      entry.summary ??
      entry.text ??
      entry.description ??
      entry.arguments ??
      entry.argument;

    const points = extractPointTexts(rawPointField);
    if (!actor && !points.length) return null;
    return { actor, points };
  }

  function normalizeStructuredPerspectives(rawPersp) {
    if (!rawPersp || typeof rawPersp !== "object") return [];

    const items = [];
    if (Array.isArray(rawPersp)) {
      for (const entry of rawPersp) {
        if (!entry || typeof entry !== "object") continue;
        const actor = String(entry.actor || entry.label || "").trim();
        const rawPoints = Array.isArray(entry.points) ? entry.points : [];
        const points = rawPoints.map((pt) => String(pt || "").trim()).filter(Boolean);
        if (!actor && !points.length) continue;
        items.push({ actor, points });
      }
    } else {
      for (const [key, fallbackLabel] of [
        ["side_a", "甲說法"],
        ["side_b", "乙說法"],
      ]) {
        const side = rawPersp[key];
        if (!side || typeof side !== "object") continue;
        const rawPoints = Array.isArray(side.points) ? side.points : [];
        const points = rawPoints.map((pt) => String(pt || "").trim()).filter(Boolean);
        if (!points.length) continue;
        const actor = String(side.actor || side.label || fallbackLabel).trim();
        items.push({ actor, points });
      }
    }

    const merged = [];
    const byActor = new Map();
    for (const it of items) {
      if (it.actor && byActor.has(it.actor)) {
        const existing = byActor.get(it.actor);
        for (const pt of it.points) {
          if (!existing.points.includes(pt)) existing.points.push(pt);
        }
      } else {
        const entry = { actor: it.actor, points: [...new Set(it.points)] };
        merged.push(entry);
        if (it.actor) byActor.set(it.actor, entry);
      }
    }
    return merged;
  }

  function parseTopicPerspectives(rawPersp) {
    if (!rawPersp) return [];

    let normalized = rawPersp;
    if (typeof normalized === "string") {
      const trimmed = normalized.trim();
      if (!trimmed) return [];
      try {
        normalized = JSON.parse(trimmed);
      } catch {
        normalized = [trimmed];
      }
    }

    const parsedItems = [];
    if (Array.isArray(normalized)) {
      for (const entry of normalized) {
        if (typeof entry === "string") {
          const item = parseSinglePerspectiveString(entry);
          if (item) parsedItems.push(item);
        } else if (entry && typeof entry === "object") {
          const item = parseSinglePerspectiveObject(entry);
          if (item) parsedItems.push(item);
        }
      }
    } else if (normalized && typeof normalized === "object") {
      for (const [key, val] of Object.entries(normalized)) {
        if (typeof val === "string") {
          const isGenericKey = /^(?:side_[ab]|\d+)$/i.test(key);
          const item = isGenericKey
            ? parseSinglePerspectiveString(val)
            : { actor: String(key).trim(), points: [val.trim()].filter(Boolean) };
          if (item && (item.actor || item.points.length)) parsedItems.push(item);
        } else if (Array.isArray(val)) {
          const pts = extractPointTexts(val);
          if (pts.length) parsedItems.push({ actor: String(key).trim(), points: pts });
        } else if (val && typeof val === "object") {
          const isGenericKey = /^(?:side_[ab]|\d+)$/i.test(key);
          const item = parseSinglePerspectiveObject(val, isGenericKey ? "" : key);
          if (item) parsedItems.push(item);
        }
      }
    }

    // 合併相同非空立場名稱，保留閱讀順序與去重論點
    const merged = [];
    const byActor = new Map();
    for (const it of parsedItems) {
      const actor = String(it.actor || "").trim();
      const points = (it.points || []).map((p) => String(p || "").trim()).filter(Boolean);
      if (!actor && !points.length) continue;

      if (actor && byActor.has(actor)) {
        const existing = byActor.get(actor);
        for (const pt of points) {
          if (!existing.points.includes(pt)) existing.points.push(pt);
        }
      } else {
        const entry = { actor, points: [...new Set(points)] };
        merged.push(entry);
        if (actor) byActor.set(actor, entry);
      }
    }
    return merged;
  }

  function getDigestLink(item) {
    const primary = item?.primary || item?.primary_source || null;
    const firstSrc = normalizeSources(item)[0] || null;
    const url = String(primary?.url || primary?.link || firstSrc?.url || item?.url || "").trim();
    if (!isSafeHttpUrl(url)) return null;
    const pubInfo = primary
      ? resolvePublisherInfo(primary, url, item?.title || "")
      : firstSrc
        ? resolvePublisherInfo({ publisher_id: firstSrc.publisherId, source: firstSrc.source, url }, url, firstSrc.title)
        : resolvePublisherInfo(item, url, item?.title || "");
    const publisher = pubInfo.displayName && pubInfo.displayName !== "新聞來源" ? pubInfo.displayName : "原站";
    return { url, publisher, publisherId: pubInfo.id || "" };
  }

  function getRelatedNewsLinks(item) {
    const mainUrl = getDigestLink(item)?.url || "";
    const mainKey = mainUrl.replace(/\/+$/, "").toLowerCase();
    const rawList = Array.isArray(item?.related_links)
      ? item.related_links
      : Array.isArray(item?.related_news)
        ? item.related_news
        : Array.isArray(item?.related_articles)
          ? item.related_articles
          : [];

    const seen = new Set(mainKey ? [mainKey] : []);
    const out = [];
    for (const r of rawList) {
      if (!r || typeof r !== "object") continue;
      const url = String(r.url || r.link || r.href || "").trim();
      if (!isSafeHttpUrl(url)) continue;
      const key = url.replace(/\/+$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const title = String(r.title || r.headline || r.name || r.source || url).trim();
      if (!title) continue;
      const pubInfo = resolvePublisherInfo(r, url, title);
      out.push({
        title,
        publisherId: pubInfo.id || String(r.publisher_id || "").trim(),
        source: pubInfo.displayName,
        url,
      });
    }
    return out;
  }

  function findGeneratedEdition(topic) {
    const editions = (state.articles || []).filter((a) => a && getContentType(a) === "edition");
    if (!editions.length) return null;

    const explicitFp = String(topic?.edition_fp || topic?.article_fp || "").trim();
    const sourceFps = Array.isArray(topic?.source_fps)
      ? topic.source_fps.map((x) => String(x || "").trim()).filter(Boolean)
      : [];

    for (const fp of [explicitFp, ...sourceFps].filter(Boolean)) {
      const hit = editions.find((e) => String(e.fp || "").trim() === fp);
      if (hit) {
        return {
          fp: String(hit.fp || ""),
          title: hit.title || "已生成正刊報導",
          publishedAt: hit.published_at || "",
        };
      }
    }

    const explicitTitle = String(topic?.edition_title || topic?.linked_edition_title || "").trim();
    const topicTitle = String(topic?.issue_title || topic?.title || "").trim();
    const topicUrls = new Set(normalizeSources(topic).map((s) => s.url.replace(/\/+$/, "").toLowerCase()));

    for (const ed of editions) {
      const edSources = normalizeSources(ed);
      const sharedUrl = edSources.find((s) => topicUrls.has(s.url.replace(/\/+$/, "").toLowerCase()));
      const titleMatch =
        (explicitTitle && String(ed.title || "").includes(explicitTitle)) ||
        (topicTitle &&
          ed.title &&
          (String(ed.title).includes(topicTitle) || topicTitle.includes(String(ed.title))));

      if (sharedUrl || titleMatch) {
        return {
          fp: String(ed.fp || ""),
          title: ed.title || explicitTitle || topicTitle || "已生成正刊報導",
          publishedAt: ed.published_at || "",
        };
      }
    }

    return null;
  }

  function getFilteredArticles() {
    return (state.articles || []).filter((item) => {
      if (!item) return false;
      if (!isCategoryEnabled(getCategory(item))) return false;
      return true;
    });
  }

  function getLongTermTopics() {
    return (state.topics || []).filter((t) => {
      if (!t || typeof t !== "object") return false;
      if (!isCategoryEnabled(getCategory(t))) return false;
      return true;
    });
  }

  function getOutletCount(item) {
    const rawIds = Array.isArray(item?.publisher_ids)
      ? item.publisher_ids.map((x) => String(x || "").trim().toLowerCase()).filter(Boolean)
      : [];
    if (rawIds.length) return new Set(rawIds).size;

    const sources = normalizeSources(item);
    if (sources.length) {
      const keys = sources.map((s) => s.publisherId || s.source).filter(Boolean);
      if (keys.length) return new Set(keys).size;
    }

    const rawNames = Array.isArray(item?.source_names)
      ? item.source_names
          .map((x) => {
            const info = resolvePublisherInfo(String(x || "").trim());
            return info.id || info.displayName;
          })
          .filter(Boolean)
      : [];
    if (rawNames.length) return new Set(rawNames).size;
    return 0;
  }

  function computeIntrinsicImportanceScore(item) {
    const explicit = Number(item?.importance_score);
    if (Number.isFinite(explicit) && explicit >= 0) return explicit;

    const outletCount = getOutletCount(item);
    const outletScore = Math.min(28, Math.max(0, outletCount - 1) * 6 + (outletCount >= 1 ? 4 : 0));

    const linkCount = normalizeSources(item).length;
    const suppCount = Array.isArray(item?.supplemental_refs) ? item.supplemental_refs.length : 0;
    const corrobScore = Math.min(20, suppCount * 4 + Math.max(0, linkCount - 1) * 2);

    const updatesCount = Array.isArray(item?.updates) ? item.updates.length : 0;
    const hasPrevStage = Boolean(item?.previous_edition && item.previous_edition.fp);
    const needsFollowup = Boolean(item?.needs_followup);
    const continuityScore = Math.min(
      20,
      updatesCount * 6 + (hasPrevStage ? 8 : 0) + (needsFollowup ? 2 : 0)
    );

    const perspList = normalizeStructuredPerspectives(item?.perspectives);
    const activeActors = perspList.filter((p) => p.points.length > 0).length;
    const totalPts = perspList.reduce((sum, p) => sum + p.points.length, 0);
    const dualPersp = activeActors >= 2;
    const bodyChars = String(item?.background || "").trim().length;
    const depthScore = (dualPersp ? 6 : 0) + (totalPts >= 4 ? 3 : 0) + (bodyChars >= 420 ? 3 : 0);

    return outletScore + corrobScore + continuityScore + depthScore;
  }

  function buildTopicLinkMap() {
    const byFp = new Map();
    for (const topic of state.topics || []) {
      if (!topic || typeof topic !== "object") continue;
      const title = String(topic.issue_title || topic.title || "").trim();
      const reportCount = Math.max(1, Number(topic.report_count ?? topic.hit_count ?? 1));

      const register = (fp, isDirect) => {
        const cleanFp = String(fp || "").trim();
        if (!cleanFp) return;
        const bonus = (isDirect ? 22 : 18) + Math.min(8, Math.max(0, reportCount - 1) * 2);
        const prev = byFp.get(cleanFp);
        if (!prev || bonus > prev.bonus) {
          byFp.set(cleanFp, { title, reportCount, bonus });
        }
      };

      register(topic.edition_fp, true);
      register(topic.article_fp, true);
      if (Array.isArray(topic.source_fps)) {
        for (const sfp of topic.source_fps) register(sfp, true);
      }
      const matched = findGeneratedEdition(topic);
      if (matched?.fp) register(matched.fp, false);
    }
    return byFp;
  }

  function getTimelineNodes() {
    const topicMap = buildTopicLinkMap();
    return (state.articles || [])
      .filter((item) => item && getContentType(item) === "edition" && isCategoryEnabled(getCategory(item)))
      .map((item) => {
        const fp = String(item.fp || "").trim();
        const prevFp = String(item?.previous_edition?.fp || "").trim();
        const topicHit = topicMap.get(fp) || (prevFp ? topicMap.get(prevFp) : null) || null;

        const outletCount = getOutletCount(item);
        const linkCount = normalizeSources(item).length;
        const updateCount = Array.isArray(item?.updates) ? item.updates.length : 0;
        const isNewStage = Boolean(prevFp);
        const intrinsicScore = computeIntrinsicImportanceScore(item);
        const topicBonus = topicHit ? topicHit.bonus : 0;
        const weight = Math.round((intrinsicScore + topicBonus) * 10) / 10;

        let tier = "sm";
        if (weight >= 58) tier = "xl";
        else if (weight >= 36) tier = "lg";
        else if (weight >= 18) tier = "md";

        return {
          id: fp,
          title: item.title || "未命名多源彙整",
          category: getCategory(item),
          timestamp: item.published_at || "",
          weight,
          tier,
          inTopic: Boolean(topicHit),
          topicTitle: topicHit?.title || "",
          outletCount,
          linkCount,
          updateCount,
          isNewStage,
          scoreBase: weight,
        };
      })
      .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
  }

  function hydrateFromSnapshot() {
    try {
      const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
      if (!raw) return false;
      const snap = JSON.parse(raw);
      if (!snap || Date.now() - Number(snap.ts || 0) > SNAPSHOT_MAX_AGE_MS) return false;

      if (snap.systemStatus && typeof snap.systemStatus === "object") {
        state.systemStatus = snap.systemStatus;
      }
      if (snap.editionDateYYMMDD) {
        state.editionDateYYMMDD = snap.editionDateYYMMDD;
      }
      if (Array.isArray(snap.articles) && snap.articles.length) {
        state.articles = snap.articles;
        state.feedsLoaded = true;
      }
      if (Array.isArray(snap.topics) && snap.topics.length) {
        state.topics = snap.topics;
      }
      if (snap.introSummary && typeof snap.introSummary === "object") {
        state.introSummary = snap.introSummary;
        state.introSummaryLoaded = true;
      }
      if (Array.isArray(snap.introFocusOverride)) {
        state.introFocusOverride = snap.introFocusOverride;
      }
      if (Array.isArray(snap.introEmergencyAllAlerts)) {
        const nowMs = Date.now();
        const refreshed = snap.introEmergencyAllAlerts.map((it) => {
          const isExpired = Number.isFinite(it.expiresMs) && it.expiresMs <= nowMs;
          const isNotYetEffective = Number.isFinite(it.effectiveMs) && it.effectiveMs > nowMs;
          return { ...it, isExpired, isNotYetEffective, isActive: !isExpired && !isNotYetEffective };
        });
        state.introEmergencyAllAlerts = refreshed;
        state.introEmergencyAlerts = refreshed.filter((it) => !it.isExpired);
        state.introEmergencyUpdatedAt = String(snap.introEmergencyUpdatedAt || "");
        state.introEmergencyLoaded = true;
      }
      state.hydratedFromCache = true;
      return true;
    } catch {
      return false;
    }
  }

  function saveSnapshot() {
    try {
      const compactArticles = (state.articles || []).slice(0, 36).map((a) => ({
        fp: a.fp,
        title: a.title,
        category: a.category,
        main_category: a.main_category,
        content_type: a.content_type,
        published_at: a.published_at,
        tags: a.tags,
        source_names: a.source_names,
        publisher_ids: a.publisher_ids,
        source: a.source,
        primary: a.primary,
        primary_source: a.primary_source,
        url: a.url,
        article_file: a.article_file,
        importance_score: a.importance_score,
        background: typeof a.background === "string" ? a.background.slice(0, 320) : "",
        digest: typeof a.digest === "string" ? a.digest.slice(0, 320) : "",
        summary: typeof a.summary === "string" ? a.summary.slice(0, 320) : "",
        external_links: Array.isArray(a.external_links) ? a.external_links.slice(0, 4) : undefined,
        related_links: Array.isArray(a.related_links) ? a.related_links.slice(0, 4) : undefined,
        previous_edition: a.previous_edition && typeof a.previous_edition === "object" ? a.previous_edition : undefined,
        updates: Array.isArray(a.updates) && a.updates.length ? a.updates.slice(-5) : undefined,
      }));
      const payload = {
        ts: Date.now(),
        editionDateYYMMDD: state.editionDateYYMMDD,
        systemStatus: state.systemStatus,
        articles: compactArticles,
        topics: (state.topics || []).slice(0, 20),
        introSummary: state.introSummary,
        introFocusOverride: state.introFocusOverride,
        introEmergencyAllAlerts: (state.introEmergencyAllAlerts || []).slice(0, 20),
        introEmergencyUpdatedAt: state.introEmergencyUpdatedAt,
      };
      localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }

  const detailInflightMap = new Map();

  async function ensureArticleDetail(fp) {
    if (!fp) return null;
    if (state.detailCache.has(fp)) return state.detailCache.get(fp);
    if (detailInflightMap.has(fp)) return detailInflightMap.get(fp);

    const baseItem = (state.articles || []).find((x) => String(x.fp) === fp);
    if (!baseItem) return null;
    const hasInlineDetail = Boolean(
      baseItem._fromFirestore ||
      baseItem.inline_detail === true ||
      (String(baseItem.background || "").trim().length > 0 &&
        Array.isArray(baseItem.perspectives) &&
        baseItem.perspectives.length > 0) ||
      (baseItem.content_type === "digest" && String(baseItem.background || "").trim().length > 0)
    );
    if (hasInlineDetail) {
      state.detailCache.set(fp, baseItem);
      return baseItem;
    }

    const promise = (async () => {
      try {
        const syncVer = getSyncVersionToken();
        const todayYYMMDD = getTaipeiTodayYYMMDD();
        const lastSyncYYMMDD = getLastSyncYYMMDD();
        let artYYMMDD = "";
        if (baseItem.published_at) {
          const d = new Date(baseItem.published_at);
          if (!Number.isNaN(d.getTime())) {
            const fmt = new Intl.DateTimeFormat("en-CA", {
              timeZone: "Asia/Taipei",
              year: "2-digit",
              month: "2-digit",
              day: "2-digit",
            });
            const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
            artYYMMDD = `${parts.year}/${parts.month}/${parts.day}`;
          }
        }
        const isMutable = !artYYMMDD || artYYMMDD === todayYYMMDD || (lastSyncYYMMDD && artYYMMDD === lastSyncYYMMDD);
        const itemVer = toStaticVersionToken(baseItem.updated_at || baseItem.generated_at || "");
        const fetchOpts = isMutable && (itemVer || syncVer)
          ? { version: itemVer || syncVer, cache: "default" }
          : { cache: "default" };

        let fullObj = baseItem.article_file ? await fetchJsonOrNull(baseItem.article_file, fetchOpts) : null;
        if (!fullObj && artYYMMDD) {
          fullObj = await fetchJsonOrNull(`./articles/${artYYMMDD}/${fp}.json`, fetchOpts);
        }
        if (fullObj && typeof fullObj === "object") {
          const merged = { ...baseItem, ...fullObj };
          state.detailCache.set(fp, merged);
          return merged;
        }
        return baseItem;
      } finally {
        detailInflightMap.delete(fp);
      }
    })();

    detailInflightMap.set(fp, promise);
    return promise;
  }

  async function toggleArticleDetail(fp, onAfterRender) {
    if (!fp) return;
    if (state.expandedFp === fp) {
      state.expandedFp = "";
      if (typeof onAfterRender === "function") onAfterRender();
      return;
    }
    state.expandedFp = fp;
    await ensureArticleDetail(fp);
    if (typeof onAfterRender === "function") onAfterRender();
  }

  async function loadSystemStatus() {
    const fsPromise = fetchFirestoreData();
    const localPromise = fetchJsonOrNull("./system_status.json", { cache: "default" });

    const [fsData, initialLocal] = await Promise.all([fsPromise, localPromise]);
    const fsStatus = fsData?.systemStatus && typeof fsData.systemStatus === "object" ? fsData.systemStatus : null;
    const fetchedPipelineFromFs = Boolean(fsData?.routing?.fetchedPipelineFromFirestore);
    const fsHasArchiveMeta = Boolean(
      fsStatus && Array.isArray(fsStatus.recent_editions) && fsStatus.recent_editions.length && fsStatus.latest_edition
    );

    let localStatus = initialLocal;
    if (!localStatus && (!fetchedPipelineFromFs || !fsHasArchiveMeta)) {
      const syncVer = toStaticVersionToken(fsData?.syncMeta?.last_github_sync_at || "");
      if (syncVer) {
        localStatus = await fetchJsonOrNull("./system_status.json", { version: syncVer, cache: "default" });
      }
    }

    let mergedStatus = null;
    if (localStatus && fsStatus) {
      mergedStatus = { ...localStatus };
      for (const [k, v] of Object.entries(fsStatus)) {
        if (v !== undefined && v !== null) {
          mergedStatus[k] = v;
        }
      }
      if (!Array.isArray(fsStatus.recent_editions) || !fsStatus.recent_editions.length) {
        if (Array.isArray(localStatus.recent_editions)) mergedStatus.recent_editions = localStatus.recent_editions;
      }
      if (!fsStatus.latest_edition && localStatus.latest_edition) {
        mergedStatus.latest_edition = localStatus.latest_edition;
      }
    } else {
      mergedStatus = fsStatus || localStatus || null;
    }

    if (mergedStatus && fsData?.syncMeta?.last_github_sync_at && !mergedStatus.last_github_sync_at) {
      mergedStatus.last_github_sync_at = fsData.syncMeta.last_github_sync_at;
    }
    state.systemStatus = mergedStatus;
    return mergedStatus;
  }

  let archiveSession = null;
  let archiveLoadPromise = null;
  let archiveCallbackFn = null;

  function mergeArticlesSorted(list, seenSet) {
    let added = 0;
    const base = Array.isArray(state.articles) ? [...state.articles] : [];
    for (const art of list || []) {
      if (!art || typeof art !== "object") continue;
      const key = String(art.fp || `${art.title}|${art.published_at}`);
      if (seenSet.has(key)) continue;
      seenSet.add(key);
      base.push(art);
      added += 1;
    }
    if (added > 0) {
      base.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")));
      state.articles = base;
    }
    return added;
  }

  async function loadMoreArchiveEditions({ batchSize = 4, onUpdate = null, silentIfExpanded = false } = {}) {
    if (!archiveSession || !Array.isArray(state.archivePendingPaths) || !state.archivePendingPaths.length) {
      return 0;
    }
    if (archiveLoadPromise) {
      return archiveLoadPromise;
    }

    state.archiveLoading = true;
    const safeBatch = Math.max(1, Number(batchSize) || 4);
    const chunk = state.archivePendingPaths.slice(0, safeBatch);
    state.archivePendingPaths = state.archivePendingPaths.slice(safeBatch);

    archiveLoadPromise = (async () => {
      try {
        const results = await Promise.all(chunk.map(archiveSession.fetchEditionEntry));
        let added = 0;
        for (const ed of results) {
          if (ed && Array.isArray(ed.articles)) {
            added += mergeArticlesSorted(ed.articles, archiveSession.seen);
          }
        }
        if (added > 0) {
          saveSnapshot();
          const cb = typeof onUpdate === "function" ? onUpdate : archiveCallbackFn;
          if (typeof cb === "function") {
            cb({ isBackgroundUpdate: true, added, silentIfExpanded });
          }
        }
        return added;
      } finally {
        state.archiveLoading = false;
        archiveLoadPromise = null;
      }
    })();

    return archiveLoadPromise;
  }

  async function loadAllRemainingArchiveEditions({ onUpdate = null } = {}) {
    let totalAdded = 0;
    while (Array.isArray(state.archivePendingPaths) && state.archivePendingPaths.length > 0) {
      const added = await loadMoreArchiveEditions({ batchSize: 6, onUpdate });
      totalAdded += added;
    }
    return totalAdded;
  }

  async function loadFeedsAndTopics(onAfterRender) {
    const fsData = await fetchFirestoreData();
    const latest = state.systemStatus?.latest_edition || {};
    const todayYYMMDD = getTaipeiTodayYYMMDD();
    const lastSyncYYMMDD = getLastSyncYYMMDD();
    const syncVer = getSyncVersionToken();
    const targetDate = latest.date || todayYYMMDD;
    state.editionDateYYMMDD = targetDate;
    archiveCallbackFn = typeof onAfterRender === "function" ? onAfterRender : null;

    const merged = [];
    const seen = new Set();

    const mergeArticleList = (list) => {
      let added = 0;
      for (const art of list || []) {
        if (!art || typeof art !== "object") continue;
        const key = String(art.fp || `${art.title}|${art.published_at}`);
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(art);
        added += 1;
      }
      if (added > 0) {
        merged.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")));
        state.articles = [...merged];
      }
      return added;
    };

    // 1. 歸檔前資料走 Firestore
    mergeArticleList(fsData?.articles || []);

    // 2. 收集已歸檔靜態 JSON 路徑，首屏僅載入最新 3 份，其餘依捲動位置階段性補齊（滑到哪載到哪）
    const recent = Array.isArray(state.systemStatus?.recent_editions) ? state.systemStatus.recent_editions : [];
    const candidateDatesByPath = new Map();
    const addCandidatePath = (pathStr, dateStr = "") => {
      const norm = normalizeRelPath(pathStr);
      if (!norm) return;
      if (!candidateDatesByPath.has(norm)) {
        candidateDatesByPath.set(norm, String(dateStr || "").trim());
      }
    };

    if (latest.edition_file) addCandidatePath(latest.edition_file, latest.date || targetDate);
    addCandidatePath(`./editions/${targetDate}/latest.json`, targetDate);
    for (const entry of recent.slice(0, 36)) {
      if (entry?.edition_file) addCandidatePath(entry.edition_file, entry.date || "");
      else if (entry?.date) addCandidatePath(`./editions/${entry.date}/latest.json`, entry.date);
    }

    const allPaths = [...candidateDatesByPath.entries()];
    const priorityPaths = allPaths.slice(0, 3);
    const backgroundPaths = allPaths.slice(3);

    const fetchEditionEntry = ([p, dStr]) => {
      const isMutable = !dStr || dStr === todayYYMMDD || (lastSyncYYMMDD && dStr === lastSyncYYMMDD);
      const opts = isMutable
        ? (syncVer ? { version: syncVer, cache: "default" } : { cache: "no-cache" })
        : { cache: "default" };
      return fetchJsonOrNull(p, opts);
    };

    archiveSession = { seen, fetchEditionEntry };
    state.archivePendingPaths = [...backgroundPaths];
    state.archiveTotalCount = allPaths.length;

    const topicsPromise = (async () => {
      if (fsData?.routing?.fetchedTopicsFromFirestore && Array.isArray(fsData.topics) && fsData.topics.length) {
        state.topics = fsData.topics;
        return;
      }
      const topicsData = await fetchJsonOrNull(
        "./topics.json",
        syncVer ? { version: syncVer, cache: "default" } : { cache: "no-cache" }
      );
      if (topicsData && Array.isArray(topicsData.topics)) {
        state.topics = topicsData.topics;
      } else {
        try {
          const fbMod = window.TonerFirebase || (await import("./firebase-client.js"));
          state.topics = typeof fbMod?.fetchTopicsFallback === "function" ? await fbMod.fetchTopicsFallback() : [];
        } catch {
          state.topics = [];
        }
      }
    })();

    // 第一階段：優先載入最新 3 份 + 議題，立即繪製畫面
    const [priorityResults] = await Promise.all([
      Promise.all(priorityPaths.map(fetchEditionEntry)),
      topicsPromise,
    ]);

    for (const ed of priorityResults) {
      if (ed && Array.isArray(ed.articles)) mergeArticleList(ed.articles);
    }
    if (!state.articles.length && merged.length) {
      state.articles = [...merged];
    }
    state.feedsLoaded = true;
    saveSnapshot();
    if (typeof onAfterRender === "function") onAfterRender({ isInitialStage: true });

    // 第二階段：僅於瀏覽器閒置時輕量預抓下一批 3 份，其餘歷史期別等待使用者往下滑再動態載入
    if (state.archivePendingPaths.length) {
      const scheduleIdlePrefetch = () => {
        loadMoreArchiveEditions({ batchSize: 3, silentIfExpanded: true }).catch(() => {});
      };
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(scheduleIdlePrefetch, { timeout: 2200 });
      } else {
        setTimeout(scheduleIdlePrefetch, 900);
      }
    }
  }

  /* ------------------------------------------------------------------------
     進站首頁看板資料管線：
     1. NCDR 示警資料（Google 試算表 CSV）解析與生效篩選
     2. Open-Meteo 全臺七日綜合氣象預報
     3. 即時焦點新聞 JSON 介面
     4. 高權重多源彙整重點關注自動擷取
     ------------------------------------------------------------------------ */
  const CSV_BASE =
    "https[:]//docs[.]google[.]com/spreadsheets/d/e/2PACX-1vRjwuiV2t9gIuSLUbHCIhKU43rb_CUpC5hS2B-U7oZkfSZAieOl5zRNzyP3KCkYU3ldSHO5d8z3rLjJ/pub";
  const CSV_QUERY = "?gid=1286526689&single=true&output=csv";
  const ALERTS_CSV_URL = (CSV_BASE + CSV_QUERY).replaceAll("[:]", ":").replaceAll("[.]", ".");

  const OPEN_METEO_TW_URL =
    "https://api.open-meteo.com/v1/forecast?latitude=25.0330,24.1477,22.6273,23.9872&longitude=121.5654,120.6736,120.3014,121.6015&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTaipei&forecast_days=7";
  const WEATHER_CACHE_KEY = "toner_open_meteo_tw_7d_v1";
  const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;

  function stripHtmlClean(raw) {
    return String(raw ?? "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseNcdrTimestampMs(raw) {
    const s = String(raw || "").trim();
    if (!s) return NaN;

    if (/[T]\d{2}:\d{2}/.test(s) || /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
      const isoMs = Date.parse(s);
      if (Number.isFinite(isoMs)) return isoMs;
    }

    const twMatch = s.match(
      /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\s+(?:(上午|下午|AM|PM)\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?$/i
    );
    if (twMatch) {
      const yyyy = Number(twMatch[1]);
      const mm = String(Number(twMatch[2])).padStart(2, "0");
      const dd = String(Number(twMatch[3])).padStart(2, "0");
      const meridiem = String(twMatch[4] || "").toUpperCase();
      let hh = Number(twMatch[5]);
      const min = String(Number(twMatch[6])).padStart(2, "0");
      const sec = String(Number(twMatch[7] || 0)).padStart(2, "0");

      if (meridiem === "上午" || meridiem === "AM") {
        if (hh === 12) hh = 0;
      } else if (meridiem === "下午" || meridiem === "PM") {
        if (hh < 12) hh += 12;
      }
      const hhStr = String(hh).padStart(2, "0");
      const ms = Date.parse(`${yyyy}-${mm}-${dd}T${hhStr}:${min}:${sec}+08:00`);
      if (Number.isFinite(ms)) return ms;
    }

    const fallbackMs = Date.parse(s);
    return Number.isFinite(fallbackMs) ? fallbackMs : NaN;
  }

  function parseCsvRows(csvText) {
    const cleaned = String(csvText ?? "").replace(/^\uFEFF/, "");
    if (!cleaned.trim()) return [];

    const rows = [];
    let currentRow = [];
    let currentField = "";
    let inQuotes = false;

    for (let i = 0; i < cleaned.length; i += 1) {
      const ch = cleaned[i];
      if (inQuotes) {
        if (ch === '"') {
          if (cleaned[i + 1] === '"') {
            currentField += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          currentField += ch;
        }
        continue;
      }

      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        currentRow.push(currentField);
        currentField = "";
      } else if (ch === "\r") {
        if (cleaned[i + 1] === "\n") i += 1;
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
      } else if (ch === "\n") {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
      } else {
        currentField += ch;
      }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }

    return rows.filter((row) => row.some((cell) => String(cell ?? "").trim() !== ""));
  }

  function parseNcdrCsvAlerts(csvText, nowMs = Date.now()) {
    const rows = parseCsvRows(csvText);
    if (!rows.length) return [];

    const defaultHeaders = [
      "id",
      "title",
      "updated",
      "author",
      "category",
      "effective",
      "expires",
      "summary",
      "cap_url",
    ];
    const headerRow = rows[0].map((col) => String(col ?? "").trim().toLowerCase());
    const hasHeader =
      headerRow.includes("id") ||
      headerRow.includes("title") ||
      headerRow.includes("expires") ||
      headerRow.includes("cap_url");
    const keys = hasHeader ? headerRow : defaultHeaders;
    const dataRows = hasHeader ? rows.slice(1) : rows;

    const alerts = [];
    for (const cols of dataRows) {
      const record = {};
      for (let idx = 0; idx < keys.length; idx += 1) {
        const key = keys[idx] || defaultHeaders[idx] || `col_${idx}`;
        record[key] = String(cols[idx] ?? "").trim();
      }

      const id = stripHtmlClean(record.id);
      const title = stripHtmlClean(record.title);
      const updated = String(record.updated || "").trim();
      const author = stripHtmlClean(record.author);
      const category = stripHtmlClean(record.category);
      const effective = String(record.effective || "").trim();
      const expires = String(record.expires || "").trim();
      const summary = stripHtmlClean(record.summary);
      const rawCapUrl = String(record.cap_url || "").trim();
      const capUrl = isSafeHttpUrl(rawCapUrl) ? rawCapUrl : "";

      if (!id && !title && !summary) continue;

      const updatedMs = parseNcdrTimestampMs(updated);
      const effectiveMs = parseNcdrTimestampMs(effective);
      const expiresMs = parseNcdrTimestampMs(expires);
      const isExpired = Number.isFinite(expiresMs) && expiresMs <= nowMs;
      const isNotYetEffective = Number.isFinite(effectiveMs) && effectiveMs > nowMs;

      alerts.push({
        id,
        title: title || category || "防災示警",
        category: category || title || "示警",
        author: author || "防災機關",
        source: author || "防災機關",
        updated,
        updatedAt: updated,
        updatedMs: Number.isFinite(updatedMs) ? updatedMs : effectiveMs || 0,
        effective,
        effectiveStr: effective,
        effectiveMs,
        expires,
        expiresStr: expires,
        expiresMs,
        summary,
        cap_url: capUrl,
        url: capUrl,
        isExpired,
        isNotYetEffective,
        isActive: !isExpired && !isNotYetEffective,
      });
    }

    alerts.sort((a, b) => (b.updatedMs || 0) - (a.updatedMs || 0));
    return alerts;
  }

  function getFilteredEmergencyAlerts() {
    const base = Array.isArray(state.introEmergencyAllAlerts) ? state.introEmergencyAllAlerts : [];
    const pool = state.introEmergencyShowExpired
      ? base
      : base.filter((item) => item && !item.isExpired);

    const cat = String(state.introEmergencyCategory || "all").trim();
    const kw = String(state.introEmergencyKeyword || "").trim().toLowerCase();

    return pool.filter((item) => {
      if (cat && cat !== "all" && item.category !== cat) return false;
      if (kw) {
        const hay = `${item.category} ${item.title} ${item.author} ${item.summary} ${item.id}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 6000) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        cache: "no-cache",
        headers: { Accept: "application/json" },
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchTextWithDiagnostics(url, timeoutMs = 8000) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        cache: "no-cache",
        headers: { Accept: "text/csv,text/plain;q=0.9,*/*;q=0.8" },
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) {
        return {
          ok: false,
          text: "",
          error: `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}`,
        };
      }
      const text = await res.text();
      if (!text || !text.trim()) {
        return { ok: false, text: "", error: "CSV 回應內容為空白" };
      }
      const trimmedHead = text.trimStart().slice(0, 32).toLowerCase();
      if (trimmedHead.startsWith("<!doctype") || trimmedHead.startsWith("<html")) {
        return {
          ok: false,
          text: "",
          error: "來源回傳 HTML 頁面而非 CSV（請確認 Google 試算表「發布到網路」CSV 權限設定）",
        };
      }
      return { ok: true, text, error: "" };
    } catch (err) {
      const isAbort = err && typeof err === "object" && err.name === "AbortError";
      const reason = isAbort
        ? `請求逾時（超過 ${timeoutMs}ms）`
        : err instanceof Error
          ? `${err.name}: ${err.message}`
          : String(err || "未知連線錯誤");
      return { ok: false, text: "", error: reason };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function loadNcdrActiveAlerts(onAfterUpdate) {
    const csvUrl = String(state.systemStatus?.ncdr_csv_url || ALERTS_CSV_URL).trim();
    let res = { ok: false, text: "", error: "" };

    if (isSafeHttpUrl(csvUrl)) {
      res = await fetchTextWithDiagnostics(csvUrl, 8000);
    } else {
      res = { ok: false, text: "", error: `不合法的 CSV 來源網址：${csvUrl || "(空白)"}` };
    }

    state.introEmergencyLoaded = true;
    state.introEmergencyTickerIdx = 0;
    if (res.ok) {
      const nowMs = Date.now();
      const allAlerts = parseNcdrCsvAlerts(res.text, nowMs);
      state.introEmergencyAllAlerts = allAlerts;
      state.introEmergencyAlerts = allAlerts.filter((item) => !item.isExpired);
      state.introEmergencyUpdatedAt = allAlerts.find((item) => item.updated)?.updated || "";
      state.introEmergencyError = null;
    } else {
      const nowIso = new Date().toISOString();
      state.introEmergencyAllAlerts = [];
      state.introEmergencyAlerts = [];
      state.introEmergencyUpdatedAt = "";
      state.introEmergencyError = {
        url: csvUrl,
        message: "急難快報來源 CSV 讀取失敗（請檢視網路連線、跨網域 CORS 限制或試算表發布狀態）。",
        detail: res.error || "Fetch returned empty CSV",
        timestamp: nowIso,
      };
      console.error("[TonerApp][NCDR CSV] 急難快報來源抓取失敗：", state.introEmergencyError);
    }

    if (typeof onAfterUpdate === "function") onAfterUpdate();
    return state.introEmergencyAlerts;
  }

  function mapWmoCodeInfo(codeRaw) {
    const code = Number(codeRaw);
    if (code === 0) return { label: "晴朗", icon: "sun", severity: 1 };
    if (code === 1 || code === 2) return { label: "晴時多雲", icon: "partly", severity: 2 };
    if (code === 3) return { label: "陰天多雲", icon: "cloud", severity: 3 };
    if (code === 45 || code === 48) return { label: "有霧", icon: "fog", severity: 4 };
    if ((code >= 51 && code <= 57) || code === 80) return { label: "局部短暫雨", icon: "rain", severity: 5 };
    if ((code >= 61 && code <= 67) || code === 81 || code === 82) return { label: "陣雨", icon: "rain", severity: 6 };
    if (code >= 71 && code <= 77 || code === 85 || code === 86) return { label: "高山降雪", icon: "cloud", severity: 6 };
    if (code >= 95) return { label: "雷陣雨", icon: "storm", severity: 7 };
    return { label: "多雲", icon: "cloud", severity: 3 };
  }

  function formatWeatherDateAndWeekday(dateStr, index) {
    const parts = String(dateStr || "").split("-").map(Number);
    if (parts.length !== 3 || !parts.every(Number.isFinite)) {
      return { weekday: index === 0 ? "今日" : "—", dateLabel: dateStr || "" };
    }
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const weekday = index === 0 ? "今日" : WEEKDAY_LABELS[dt.getUTCDay()] || "";
    const dateLabel = `${String(parts[1]).padStart(2, "0")}/${String(parts[2]).padStart(2, "0")}`;
    return { weekday, dateLabel };
  }

  function buildTaiwanWeatherSummaryNote(days) {
    if (!Array.isArray(days) || !days.length) return "";
    const minT = Math.min(...days.map((d) => Number(d.tempLow)).filter(Number.isFinite));
    const maxT = Math.max(...days.map((d) => Number(d.tempHigh)).filter(Number.isFinite));
    const rainyDays = days.filter((d) => Number(d.popMax) >= 50).map((d) => d.weekday);
    const tempPart = Number.isFinite(minT) && Number.isFinite(maxT) ? `未來一週全臺氣溫約 ${minT}°–${maxT}°C` : "未來一週全臺綜合預報";
    if (rainyDays.length >= 4) return `${tempPart}，多數時段降雨機率較高，外出建議攜帶雨具。`;
    if (rainyDays.length > 0) return `${tempPart}，${rainyDays.slice(0, 3).join("、")}局部降雨機率較高。`;
    return `${tempPart}，整體天氣型態相對穩定。`;
  }

  function aggregateOpenMeteoPayload(raw) {
    const locations = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
    const baseDaily = locations[0]?.daily;
    if (!baseDaily || !Array.isArray(baseDaily.time) || !baseDaily.time.length) return null;

    const days = baseDaily.time.slice(0, 7).map((dateStr, idx) => {
      const mins = [];
      const maxs = [];
      const pops = [];
      let chosenCode = Number(baseDaily.weather_code?.[idx] ?? 2);
      let maxSeverity = mapWmoCodeInfo(chosenCode).severity;

      for (const loc of locations) {
        const d = loc?.daily;
        if (!d) continue;
        const tMin = Number(d.temperature_2m_min?.[idx]);
        const tMax = Number(d.temperature_2m_max?.[idx]);
        const pop = Number(d.precipitation_probability_max?.[idx]);
        const code = Number(d.weather_code?.[idx]);
        if (Number.isFinite(tMin)) mins.push(tMin);
        if (Number.isFinite(tMax)) maxs.push(tMax);
        if (Number.isFinite(pop)) pops.push(pop);
        if (Number.isFinite(code)) {
          const sev = mapWmoCodeInfo(code).severity;
          if (sev > maxSeverity) {
            maxSeverity = sev;
            chosenCode = code;
          }
        }
      }

      const info = mapWmoCodeInfo(chosenCode);
      const { weekday, dateLabel } = formatWeatherDateAndWeekday(dateStr, idx);
      return {
        date: dateStr,
        weekday,
        dateLabel,
        weatherCode: chosenCode,
        condition: info.label,
        icon: info.icon,
        tempLow: mins.length ? Math.round(Math.min(...mins)) : null,
        tempHigh: maxs.length ? Math.round(Math.max(...maxs)) : null,
        popMax: pops.length ? Math.round(Math.max(...pops)) : null,
        isToday: idx === 0,
      };
    });

    return {
      source: "Open-Meteo",
      regionLabel: "全臺綜合",
      updatedAt: new Date().toISOString(),
      summaryNote: buildTaiwanWeatherSummaryNote(days),
      days,
    };
  }

  async function loadOpenMeteoTaiwan7Day(onAfterUpdate) {
    try {
      const cachedRaw = localStorage.getItem(WEATHER_CACHE_KEY) || sessionStorage.getItem(WEATHER_CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Date.now() - Number(cached.ts || 0) < WEATHER_CACHE_TTL_MS && cached.data?.days?.length) {
          state.introWeather = cached.data;
          state.introWeatherLoaded = true;
          if (typeof onAfterUpdate === "function") onAfterUpdate();
          return cached.data;
        }
      }
    } catch {}

    const raw = await fetchJsonWithTimeout(OPEN_METEO_TW_URL, 6500);
    const aggregated = aggregateOpenMeteoPayload(raw);
    if (aggregated) {
      state.introWeather = aggregated;
      try {
        localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: aggregated }));
      } catch {}
    }
    state.introWeatherLoaded = true;

    if (typeof onAfterUpdate === "function") onAfterUpdate();
    return state.introWeather;
  }

  async function loadIntroDashboardData(onAfterUpdate) {
    let fsData = state.firestoreResult;
    if (!fsData && typeof fetchFirestoreData === "function") {
      try {
        fsData = await fetchFirestoreData();
      } catch {}
    }

    const syncVer = getSyncVersionToken();
    const jsonData = await fetchJsonOrNull(
      "./intro_dashboard.json",
      syncVer ? { version: syncVer, cache: "default" } : { cache: "no-cache" }
    );
    const sourceObj = fsData?.systemStatus || state.systemStatus || jsonData || {};

    const rawSummary =
      sourceObj?.ai_summary_24h ||
      sourceObj?.intro_dashboard?.ai_summary_24h ||
      jsonData?.ai_summary_24h ||
      null;

    const hasContent =
      rawSummary &&
      typeof rawSummary === "object" &&
      (Boolean(String(rawSummary.lead_summary || "").trim()) ||
        (Array.isArray(rawSummary.highlights) && rawSummary.highlights.length > 0));

    if (hasContent) {
      state.introSummary = {
        updated_at: String(rawSummary.updated_at || "").trim(),
        window_label: String(rawSummary.window_label || "過去 24 小時公共新聞提要").trim(),
        lead_summary: String(rawSummary.lead_summary || "").trim(),
        highlights: Array.isArray(rawSummary.highlights) ? rawSummary.highlights : [],
        full_sections: Array.isArray(rawSummary.full_sections) ? rawSummary.full_sections : [],
      };
    } else {
      state.introSummary = null;
    }
    state.introSummaryLoaded = true;

    state.introFocusOverride = Array.isArray(sourceObj?.focus_override)
      ? sourceObj.focus_override
      : Array.isArray(jsonData?.focus_override)
        ? jsonData.focus_override
        : [];

    if (!state.introWeather && sourceObj?.weather_7d?.days?.length) {
      state.introWeather = sourceObj.weather_7d;
    }

    if (typeof onAfterUpdate === "function") onAfterUpdate();
    return sourceObj;
  }

  function extractFocusEventStem(fp) {
    let s = String(fp || "").trim().replace(/^\d{4,8}[_-]+/, "");
    let prev = "";
    while (s && s !== prev) {
      prev = s;
      s = s.replace(/[_-]+(?:進展|新階段|更新|追蹤|後續|整理|快訊|深入|完整|v\d+|\d+)$/i, "");
    }
    return s.replace(/[_-\s]+/g, "").toLowerCase();
  }

  function buildFocusTitleBigrams(title) {
    const cleaned = String(title || "")
      .replace(/(?:進展|新階段|最新|快訊|更新|追蹤|後續|回應|multiview|多源彙整)/gi, "")
      .replace(/[\s\p{P}\p{S}]/gu, "")
      .toLowerCase();
    const set = new Set();
    if (!cleaned) return set;
    if (cleaned.length === 1) {
      set.add(cleaned);
      return set;
    }
    for (let i = 0; i < cleaned.length - 1; i += 1) {
      set.add(cleaned.slice(i, i + 2));
    }
    return set;
  }

  function areFocusBigramsSimilar(setA, setB) {
    if (!setA?.size || !setB?.size) return false;
    let inter = 0;
    for (const bg of setA) {
      if (setB.has(bg)) inter += 1;
    }
    if (!inter) return false;
    const union = setA.size + setB.size - inter;
    const jaccard = union > 0 ? inter / union : 0;
    const overlap = inter / Math.min(setA.size, setB.size);
    return jaccard >= 0.35 || overlap >= 0.5;
  }

  function buildFocusAncestryFps(item, byFpMap) {
    const set = new Set();
    let cur = item;
    let depth = 0;
    while (cur && depth < 6) {
      const fp = String(cur.fp || "").trim();
      if (fp) set.add(fp);
      const prevFp = String(cur?.previous_edition?.fp || "").trim();
      if (!prevFp || set.has(prevFp)) break;
      set.add(prevFp);
      cur = byFpMap.get(prevFp) || null;
      depth += 1;
    }
    return set;
  }

  function getIntroFocusItems(limitCount = 4) {
    const rawList = (state.articles || []).filter((item) => item && getContentType(item) === "edition");
    const byFpMap = new Map();
    for (const item of rawList) {
      const fp = String(item.fp || "").trim();
      if (fp && !byFpMap.has(fp)) byFpMap.set(fp, item);
    }

    const topicMap = buildTopicLinkMap();
    let candidates = [];

    if (Array.isArray(state.introFocusOverride) && state.introFocusOverride.length) {
      candidates = state.introFocusOverride.map((f, idx) => {
        const fp = String(f.fp || "").trim();
        const linked = fp ? byFpMap.get(fp) || null : null;
        const cat = String(f.category || (linked ? getCategory(linked) : "") || "焦點").trim();
        return {
          fp,
          title: String(f.title || linked?.title || "焦點報導").trim(),
          category: cat,
          publishedAt: String(f.published_at || linked?.published_at || "").trim(),
          outletCount: Number(f.outlet_count ?? (linked ? getOutletCount(linked) : 0)),
          topicTitle: String(f.topic_title || "").trim(),
          weight: Number(f.weight || 100 - idx),
          sourceItem: linked || f,
        };
      });
    } else {
      candidates = rawList.map((item, idx) => {
        const fp = String(item.fp || `edition-${idx}`).trim();
        const prevFp = String(item?.previous_edition?.fp || "").trim();
        const topicHit = topicMap.get(fp) || (prevFp ? topicMap.get(prevFp) : null) || null;
        const intrinsic = computeIntrinsicImportanceScore(item);
        const weight = Math.round((intrinsic + (topicHit ? topicHit.bonus : 0)) * 10) / 10;
        return {
          fp,
          title: item.title || "未命名多源彙整",
          category: getCategory(item),
          publishedAt: item.published_at || "",
          outletCount: getOutletCount(item),
          topicTitle: topicHit?.title || "",
          weight,
          sourceItem: item,
        };
      });

      candidates.sort((a, b) => {
        if (b.weight !== a.weight) return b.weight - a.weight;
        return String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""));
      });
    }

    const picked = [];
    const seenAncestryFps = new Set();
    const seenStems = new Set();
    const seenTopics = new Set();
    const seenUrls = new Set();
    const pickedBigrams = [];

    for (const cand of candidates) {
      if (cand.category === "國際") continue;

      const srcItem = cand.sourceItem || cand;
      const ancestryFps = buildFocusAncestryFps(srcItem, byFpMap);
      if (cand.fp) ancestryFps.add(cand.fp);
      let hasAncestryDup = false;
      for (const afp of ancestryFps) {
        if (seenAncestryFps.has(afp)) {
          hasAncestryDup = true;
          break;
        }
      }
      if (hasAncestryDup) continue;

      const stem = extractFocusEventStem(cand.fp);
      if (stem && seenStems.has(stem)) continue;

      const normTopic = String(cand.topicTitle || "").trim().toLowerCase();
      if (normTopic && seenTopics.has(normTopic)) continue;

      const urlSet = new Set(
        normalizeSources(srcItem)
          .map((s) => String(s?.url || "").trim().replace(/\/+$/, "").toLowerCase())
          .filter(Boolean)
      );
      let hasUrlDup = false;
      for (const u of urlSet) {
        if (seenUrls.has(u)) {
          hasUrlDup = true;
          break;
        }
      }
      if (hasUrlDup) continue;

      const bigrams = buildFocusTitleBigrams(cand.title);
      if (pickedBigrams.some((prevBg) => areFocusBigramsSimilar(prevBg, bigrams))) {
        continue;
      }

      picked.push(cand);
      for (const afp of ancestryFps) seenAncestryFps.add(afp);
      if (stem) seenStems.add(stem);
      if (normTopic) seenTopics.add(normTopic);
      for (const u of urlSet) seenUrls.add(u);
      pickedBigrams.push(bigrams);

      if (picked.length >= limitCount) break;
    }

    return picked;
  }

  window.TonerApp = {
    VIEW_ORDER,
    VIEW_LABELS,
    WEEKDAY_LABELS,
    state,
    els,
    isCategoryEnabled,
    saveStoredPrefs,
    escapeHtml,
    formatParagraphsHtml,
    isSafeHttpUrl,
    getCategory,
    hashSoftTone,
    getSoftToneClass,
    getTags,
    getContentType,
    buildShortLead,
    formatTime,
    formatFullEditionDate,
    getTaipeiTodayYYMMDD,
    getResetAnchorInfo,
    fetchJsonOrNull,
    loadSystemStatus,
    loadFirebaseConfig,
    fetchFirestoreData,
    fetchGitHubRepoInfo,
    normalizeSources,
    normalizeStructuredPerspectives,
    parseTopicPerspectives,
    getDigestLink,
    getRelatedNewsLinks,
    findGeneratedEdition,
    getFilteredArticles,
    getLongTermTopics,
    getTimelineNodes,
    ensureArticleDetail,
    toggleArticleDetail,
    loadFeedsAndTopics,
    loadMoreArchiveEditions,
    loadAllRemainingArchiveEditions,
    ALERTS_CSV_URL,
    parseNcdrTimestampMs,
    parseCsvRows,
    parseNcdrCsvAlerts,
    getFilteredEmergencyAlerts,
    loadNcdrActiveAlerts,
    loadOpenMeteoTaiwan7Day,
    loadIntroDashboardData,
    getIntroFocusItems,
    normalizeSafeArticleFile,
    buildArticleShareUrl,
    parseArticleDeepLink,
    hydrateFromSnapshot,
    saveSnapshot,
    loadPublisherRegistry,
    getPublisherRegistry,
    getPublisherEntry,
    getCoreRssPublishers,
    resolvePublisherInfo,
    resolvePublisherDisplayName,
  };
})();