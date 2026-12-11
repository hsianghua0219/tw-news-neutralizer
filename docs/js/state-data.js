(() => {
  const VIEW_ORDER = ["live", "editions", "topics", "timeline", "about"];
  const VIEW_LABELS = {
    live: "即時",
    editions: "多源彙整",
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

  const state = {
    view: "live",
    category: "ALL",
    timelineZoom: "day",
    theme: storedPrefs?.theme || document.documentElement.getAttribute("data-theme") || "light",
    font: storedPrefs?.font || document.documentElement.getAttribute("data-font") || "classic",
    textSize: storedPrefs?.textSize || document.documentElement.getAttribute("data-text-size") || "standard",
    systemStatus: null,
    editionDateYYMMDD: "",
    articles: [],
    topics: [],
    expandedFp: "",
    expandedTopicId: "",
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

  function escapeHtml(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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

  function getCategory(item) {
    return String(item?.category ?? item?.main_category ?? "").trim() || "未分類";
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
    const clean = String(text || "").trim();
    if (!clean) return "";
    const firstSentence = clean.split(/[。！？!?]/)[0]?.trim();
    if (!firstSentence) return clean.slice(0, 94);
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

  async function fetchJsonOrNull(url) {
    const target = normalizeRelPath(url);
    if (!target) return null;
    try {
      const sep = target.includes("?") ? "&" : "?";
      const res = await fetch(`${target}${sep}t=${Date.now()}`, { cache: "no-store" });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  function normalizeSources(detail) {
    const rawList = Array.isArray(detail?.sources)
      ? detail.sources
      : Array.isArray(detail?.recent_links)
        ? detail.recent_links
        : [];
    const seen = new Set();
    const out = [];
    for (const s of rawList) {
      if (!s || typeof s !== "object") continue;
      const url = String(s.url || s.link || s.href || "").trim();
      if (!isSafeHttpUrl(url)) continue;
      const key = url.replace(/\/+$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        source: String(s.source || s.publisher || s.name || "新聞來源").trim(),
        title: String(s.title || s.headline || url).trim(),
        url,
        publishedAt: String(s.published_at || "").trim(),
      });
    }
    return out;
  }

  function getDigestLink(item) {
    const primary = item?.primary || null;
    const firstSrc = normalizeSources(item)[0] || null;
    const url = String(primary?.url || primary?.link || firstSrc?.url || item?.url || "").trim();
    if (!isSafeHttpUrl(url)) return null;
    const publisher = String(primary?.source || firstSrc?.source || item?.source || "原站").trim();
    return { url, publisher };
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
      out.push({
        title,
        source: String(r.source || r.publisher || "").trim(),
        url,
      });
    }
    return out;
  }

  function findMatchingEdition(topic) {
    const editions = (state.articles || []).filter((a) => a && getContentType(a) === "edition");
    const explicitUrl = String(
      topic?.edition_url || topic?.article_url || topic?.related_edition_url || topic?.linked_edition_url || ""
    ).trim();
    const explicitTitle = String(topic?.edition_title || topic?.linked_edition_title || "").trim();
    const explicitFp = String(topic?.edition_fp || topic?.article_fp || "").trim();

    if (explicitFp) {
      const hit = editions.find((e) => String(e.fp || "").trim() === explicitFp);
      if (hit) {
        const hitSrc = normalizeSources(hit)[0];
        return {
          fp: String(hit.fp || ""),
          title: explicitTitle || hit.title || "對應正刊報導",
          source: hitSrc?.source || "多源彙整正刊",
          url: isSafeHttpUrl(explicitUrl) ? explicitUrl : hitSrc?.url || "",
          publishedAt: hit.published_at || "",
        };
      }
    }

    if (isSafeHttpUrl(explicitUrl)) {
      const matchedArt = editions.find((e) =>
        normalizeSources(e).some((s) => s.url.replace(/\/+$/, "").toLowerCase() === explicitUrl.replace(/\/+$/, "").toLowerCase())
      );
      return {
        fp: String(matchedArt?.fp || ""),
        title: explicitTitle || matchedArt?.title || "對應正刊報導",
        source: "正刊報導",
        url: explicitUrl,
        publishedAt: matchedArt?.published_at || "",
      };
    }

    const topicTitle = String(topic?.issue_title || topic?.title || "").trim();
    const topicUrls = new Set(normalizeSources(topic).map((s) => s.url.replace(/\/+$/, "").toLowerCase()));

    for (const ed of editions) {
      const edSources = normalizeSources(ed);
      const sharedUrl = edSources.find((s) => topicUrls.has(s.url.replace(/\/+$/, "").toLowerCase()));
      const titleOverlap =
        topicTitle &&
        ed.title &&
        (String(ed.title).includes(topicTitle) || topicTitle.includes(String(ed.title)));

      if (sharedUrl || titleOverlap) {
        return {
          fp: String(ed.fp || ""),
          title: ed.title || topicTitle || "對應正刊報導",
          source: sharedUrl?.source || edSources[0]?.source || "正刊報導",
          url: sharedUrl?.url || edSources[0]?.url || "",
          publishedAt: ed.published_at || "",
        };
      }
    }

    return null;
  }

  function getFilteredArticles() {
    return (state.articles || []).filter((item) => {
      if (!item) return false;
      if (state.view === "editions" && getContentType(item) !== "edition") return false;
      if (state.category !== "ALL" && getCategory(item) !== state.category) return false;
      return true;
    });
  }

  function getLongTermTopics() {
    return (state.topics || []).filter((t) => {
      if (!t || typeof t !== "object") return false;
      if (state.category !== "ALL" && getCategory(t) !== state.category) return false;
      return true;
    });
  }

  function getTimelineNodes() {
    return (state.articles || [])
      .filter((item) => item && getContentType(item) === "edition" && (state.category === "ALL" || getCategory(item) === state.category))
      .map((item) => ({
        id: String(item.fp || ""),
        title: item.title || "未命名多源彙整",
        category: getCategory(item),
        timestamp: item.published_at || "",
        scoreBase: 8 + normalizeSources(item).length,
      }))
      .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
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
      let fullObj = baseItem.article_file ? await fetchJsonOrNull(baseItem.article_file) : null;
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

  async function loadFeedsAndTopics(onAfterRender) {
    const latest = state.systemStatus?.latest_edition || {};
    const targetDate = latest.date || getTaipeiTodayYYMMDD();
    state.editionDateYYMMDD = targetDate;

    const recent = Array.isArray(state.systemStatus?.recent_editions) ? state.systemStatus.recent_editions : [];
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

    const topicsData = await fetchJsonOrNull("./topics.json");
    state.topics = Array.isArray(topicsData?.topics) ? topicsData.topics : [];

    if (typeof onAfterRender === "function") onAfterRender();
  }

  window.TonerApp = {
    VIEW_ORDER,
    VIEW_LABELS,
    WEEKDAY_LABELS,
    state,
    els,
    saveStoredPrefs,
    escapeHtml,
    isSafeHttpUrl,
    getCategory,
    getTags,
    getContentType,
    buildShortLead,
    formatTime,
    formatFullEditionDate,
    getTaipeiTodayYYMMDD,
    getResetAnchorInfo,
    fetchJsonOrNull,
    normalizeSources,
    getDigestLink,
    getRelatedNewsLinks,
    findMatchingEdition,
    getFilteredArticles,
    getLongTermTopics,
    getTimelineNodes,
    toggleArticleDetail,
    loadFeedsAndTopics,
  };
})();