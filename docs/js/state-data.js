(() => {
  const VIEW_ORDER = ["live", "editions", "topics", "timeline", "about"];
  const VIEW_LABELS = {
    live: "即時",
    editions: "正刊",
    topics: "議題",
    timeline: "時間軸",
    about: "關於",
  };
  const WEEKDAY_LABELS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
  const CATEGORY_ALIASES = {
    民生經濟: "民生經濟",
    民生: "民生經濟",
    經濟: "民生經濟",
    社會公共: "社會公共",
    社會安全: "社會公共",
    社會: "社會公共",
    臺灣政治: "臺灣政治",
    台灣政治: "臺灣政治",
    政治局勢: "臺灣政治",
    政治: "臺灣政治",
    科技產業: "科技產業",
    科技: "科技產業",
    國際動態: "國際動態",
    國際新聞: "國際動態",
    國際: "國際動態",
  };
  const PREF_STORAGE_KEY = "toner_reader_prefs_v2";
  const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

  function replaceTaiwanWithTai(text) {
    return String(text ?? "").replace(/台灣/g, "臺灣");
  }

  function loadStoredPrefs() {
    try {
      const raw = localStorage.getItem(PREF_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveStoredPrefs(prefs) {
    try {
      localStorage.setItem(PREF_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // 忽略儲存限制錯誤
    }
  }

  const storedPrefs = loadStoredPrefs();

  const state = {
    view: "live", // "live" | "editions" | "topics" | "timeline" | "about"
    category: "ALL",
    hidePolitics: false,
    readerToolsOpen: false,
    timelineZoom: "day", // "year" | "month" | "week" | "day"
    theme: storedPrefs?.theme || document.documentElement.getAttribute("data-theme") || "light",
    font: storedPrefs?.font || document.documentElement.getAttribute("data-font") || "classic",
    textSize: storedPrefs?.textSize || document.documentElement.getAttribute("data-text-size") || "standard",
    systemStatus: null,
    editionDateYYMMDD: "",
    articles: [],
    phenomena: [],
    expandedFp: "",
    expandedPhenomenonId: "",
    detailCache: new Map(),
    initialized: false,
  };

  const els = {
    navInner: document.querySelector(".publication-nav-inner"),
    categoryBar: document.querySelector(".category-bar"),
    controlsWrap: document.querySelector(".news-controls-wrap"),
    editionHeading: document.getElementById("edition-heading"),
    editionDate: document.getElementById("edition-date"),
    viewButtons: [...document.querySelectorAll("[data-view]")],
    catButtons: [...document.querySelectorAll(".category-bar [data-cat]")],
    prefButtons: [...document.querySelectorAll(".preference-button[data-pref]")],
    readerToolsToggle: document.getElementById("reader-tools-toggle"),
    readerToolControls: document.getElementById("reader-tool-controls"),
    feedTools: document.getElementById("feed-tools"),
    politicsToggle: document.getElementById("politics-toggle"),
    politicsToggleLabel: document.getElementById("politics-toggle-label"),
    zoomBar: document.getElementById("timeline-zoom-bar"),
    zoomButtons: [...document.querySelectorAll(".zoom-btn[data-zoom]")],
    zoomHint: document.getElementById("timeline-zoom-hint"),
    storyList: document.getElementById("story-list"),
    metricArticles: document.getElementById("metric-articles"),
    metricArticlesNote: document.getElementById("metric-articles-note"),
    metricModes: document.getElementById("metric-modes"),
    metricModesNote: document.getElementById("metric-modes-note"),
    metricTokens: document.getElementById("metric-tokens"),
    metricUpdated: document.getElementById("metric-updated"),
    metricMonthlyTokens: document.getElementById("metric-monthly-tokens"),
    metricMonthlyNote: document.getElementById("metric-monthly-note"),
  };

  function escapeHtml(val) {
    return replaceTaiwanWithTai(String(val ?? ""))
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeRelPath(relOrUrl) {
    const raw = String(relOrUrl || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    return raw.startsWith("./") ? raw : `./${raw.replace(/^\/+/, "")}`;
  }

  function getCategory(item) {
    const raw = String(item?.category || "").trim();
    if (!raw) return "社會公共";
    return CATEGORY_ALIASES[raw] || raw;
  }

  function isPoliticsCategory(item) {
    const raw = String(item?.category || "").trim();
    const mapped = getCategory(item);
    return mapped === "臺灣政治" || raw === "台灣政治" || raw === "政治" || raw === "政治局勢";
  }

  function getContentType(item) {
    const ct = String(item?.content_type || "").trim().toLowerCase();
    if (ct === "edition" || item?.mode === "online_search" || item?.mode === "full_ai") {
      return "edition";
    }
    return "digest";
  }

  function buildShortLead(text) {
    const clean = replaceTaiwanWithTai(String(text || "").trim());
    if (!clean) return "";
    const firstSentence = clean.split(/[。！？!?]/)[0]?.trim();
    if (!firstSentence) return clean.slice(0, 90);
    return firstSentence.length > 94 ? `${firstSentence.slice(0, 94)}…` : `${firstSentence}。`;
  }

  function formatTime(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return replaceTaiwanWithTai(String(isoStr));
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
    const raw = String(yymmddStr || "").trim();
    const parts = raw.split("/").map((n) => Number(n));
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      const year = parts[0] < 100 ? 2000 + parts[0] : parts[0];
      const month = parts[1];
      const day = parts[2];
      const dt = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
      const taipeiWeekday = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Taipei",
        weekday: "short",
      }).format(dt);
      const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      const wd = WEEKDAY_LABELS[map[taipeiWeekday] ?? dt.getUTCDay()];
      return `${year} 年 ${String(month).padStart(2, "0")} 月 ${String(day).padStart(2, "0")} 日（${wd}）`;
    }
    return raw;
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
    const resetMs = resetHour * 60 * 60 * 1000;
    const shifted = new Date(nowMs + TAIPEI_OFFSET_MS - resetMs);

    const yy = String(shifted.getUTCFullYear()).slice(-2);
    const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(shifted.getUTCDate()).padStart(2, "0");
    const hh = String(resetHour).padStart(2, "0");

    return {
      cycleYYMMDD: `${yy}/${mm}/${dd}`,
      cycleYM: `${yy}/${mm}`,
      resetLabel: `${hh}:00 重置`,
    };
  }

  async function fetchJsonOrNull(url) {
    const target = normalizeRelPath(url);
    if (!target) return null;
    try {
      const sep = target.includes("?") ? "&" : "?";
      const res = await fetch(`${target}${sep}t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  function normalizeSources(detail) {
    const prebuilt = Array.isArray(detail?.sources)
      ? detail.sources
      : Array.isArray(detail?.recent_links)
        ? detail.recent_links.map((x) => ({ ...x, tag: "新聞報導" }))
        : null;

    if (!prebuilt) return [];
    const seen = new Set();
    const out = [];
    for (const s of prebuilt) {
      if (!s || typeof s !== "object") continue;
      const url = String(s.url || s.link || s.href || "").trim();
      if (!/^https?:\/\//i.test(url)) continue;
      const key = url.replace(/\/+$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        tag: String(s.tag || "來源").trim(),
        source: String(s.source || s.publisher || "來源").trim(),
        title: String(s.title || s.headline || url).trim(),
        url,
        publishedAt: String(s.published_at || "").trim(),
      });
    }
    return out;
  }

  function getPrimaryDigestLink(item) {
    const primary = item?.primary_source || item?.primary || null;
    const sources = normalizeSources(item);
    const firstSrc = sources[0] || null;
    const rawUrl = String(primary?.url || primary?.link || firstSrc?.url || "").trim();
    if (!/^https?:\/\//i.test(rawUrl)) return null;

    const publisher = String(primary?.source || firstSrc?.source || "新聞來源").trim();
    const origTitle = String(primary?.title || firstSrc?.title || item?.title || "查看原文").trim();
    return {
      url: rawUrl,
      title: origTitle,
      publisher,
    };
  }

  function getFilteredArticles() {
    return (state.articles || []).filter((item) => {
      if (!item) return false;
      if (state.view === "editions" && getContentType(item) !== "edition") {
        return false;
      }
      if (state.category !== "ALL" && getCategory(item) !== state.category) {
        return false;
      }
      if (state.hidePolitics && isPoliticsCategory(item)) {
        return false;
      }
      return true;
    });
  }

  function getLongTermTopics() {
    return (state.phenomena || []).filter((p) => {
      if (!p || p.horizon !== "long_term") return false;
      if (state.category !== "ALL" && getCategory(p) !== state.category) return false;
      if (state.hidePolitics && isPoliticsCategory(p)) return false;
      return true;
    });
  }

  function getTimelineNodes() {
    const editionNodes = (state.articles || [])
      .filter((item) => {
        if (!item || getContentType(item) !== "edition") return false;
        if (state.category !== "ALL" && getCategory(item) !== state.category) return false;
        return true;
      })
      .map((item) => ({
        nodeType: "edition",
        id: String(item.fp || ""),
        title: item.title || "未命名正刊報導",
        category: getCategory(item),
        timestamp: item.published_at || "",
        observation: buildShortLead(item.background),
        scoreBase: 8 + normalizeSources(item).length,
      }));

    const shortTermNodes = (state.phenomena || [])
      .filter((p) => {
        if (!p || p.horizon !== "short_term") return false;
        if (state.category !== "ALL" && getCategory(p) !== state.category) return false;
        return true;
      })
      .map((p) => ({
        nodeType: "short_term",
        id: String(p.id || ""),
        title: p.title || "未命名短期現象",
        category: getCategory(p),
        timestamp: p.observed_at || p.updated_at || p.created_at || "",
        observation: p.latest_observation || "",
        scoreBase: 6 + Number(p.hit_count || 1),
      }));

    return [...editionNodes, ...shortTermNodes].sort((a, b) =>
      String(b.timestamp || "").localeCompare(String(a.timestamp || ""))
    );
  }

  async function toggleArticleDetail(fp, onAfterRender) {
    if (!fp) return;
    if (state.expandedFp === fp) {
      state.expandedFp = "";
      if (typeof onAfterRender === "function") onAfterRender();
      return;
    }
    state.expandedFp = fp;

    const baseItem = (state.articles || []).find((x) => String(x.fp) === fp);
    if (baseItem && !state.detailCache.has(fp)) {
      let fullObj = null;
      if (baseItem.article_file) {
        fullObj = await fetchJsonOrNull(baseItem.article_file);
      }
      if (!fullObj && baseItem.published_at) {
        const d = new Date(baseItem.published_at);
        if (!Number.isNaN(d.getTime())) {
          const fmt = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Taipei",
            year: "2-digit",
            month: "2-digit",
            day: "2-digit",
          });
          const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
          fullObj = await fetchJsonOrNull(`./articles/${parts.year}/${parts.month}/${parts.day}/${fp}.json`);
        }
      }
      if (fullObj && typeof fullObj === "object") {
        state.detailCache.set(fp, { ...baseItem, ...fullObj });
      }
    }

    if (typeof onAfterRender === "function") onAfterRender();
  }

  async function loadFeedsAndPhenomena(onAfterRender) {
    const latest = state.systemStatus?.latest_edition || {};
    const targetDate = latest.date || getTaipeiTodayYYMMDD();
    state.editionDateYYMMDD = targetDate;

    const recent = Array.isArray(state.systemStatus?.recent_editions)
      ? state.systemStatus.recent_editions
      : [];

    const candidatePaths = new Set();
    if (latest.edition_file) candidatePaths.add(normalizeRelPath(latest.edition_file));
    candidatePaths.add(`./editions/${targetDate}/latest.json`);
    for (const entry of recent.slice(0, 7)) {
      if (entry?.edition_file) candidatePaths.add(normalizeRelPath(entry.edition_file));
      else if (entry?.date) candidatePaths.add(`./editions/${entry.date}/latest.json`);
    }

    const feedResults = await Promise.all([...candidatePaths].map((p) => fetchJsonOrNull(p)));
    const seen = new Set();
    const merged = [];

    for (const ed of feedResults) {
      if (!ed || !Array.isArray(ed.articles)) continue;
      for (const art of ed.articles) {
        if (!art || typeof art !== "object") continue;
        const key = String(art.fp || `${art.title}|${art.published_at}`);
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(art);
      }
    }

    merged.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")));
    state.articles = merged;

    const phData = await fetchJsonOrNull("./phenomena.json");
    state.phenomena = Array.isArray(phData?.phenomena) ? phData.phenomena : [];

    if (typeof onAfterRender === "function") onAfterRender();
  }

  window.TonerApp = window.TonerApp || {};
  Object.assign(window.TonerApp, {
    VIEW_ORDER,
    VIEW_LABELS,
    WEEKDAY_LABELS,
    state,
    els,
    saveStoredPrefs,
    escapeHtml,
    getCategory,
    isPoliticsCategory,
    getContentType,
    buildShortLead,
    formatTime,
    formatFullEditionDate,
    getTaipeiTodayYYMMDD,
    getResetAnchorInfo,
    fetchJsonOrNull,
    normalizeSources,
    getPrimaryDigestLink,
    getFilteredArticles,
    getLongTermTopics,
    getTimelineNodes,
    toggleArticleDetail,
    loadFeedsAndPhenomena,
  });
})();