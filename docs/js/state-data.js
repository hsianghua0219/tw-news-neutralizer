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

  const defaultCategoryList = els.catButtons
    .map((btn) => String(btn.getAttribute("data-cat") || "").trim())
    .filter(Boolean);

  const state = {
    view: "live",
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
    editionDateYYMMDD: "",
    articles: [],
    topics: [],
    expandedFp: "",
    activeItemFp: "",
    highlightedFp: "",
    freeScrollMode: false,
    editionDetailExpanded: false,
    expandedTopicId: "",
    detailCache: new Map(),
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

  function inferPublisherFromTitleOrUrl(title = "", url = "") {
    const t = String(title || "").trim();
    const bracketMatch = t.match(/^\[([^\]]{2,20})\]/);
    if (bracketMatch && bracketMatch[1]) {
      return bracketMatch[1].trim();
    }

    const dashMatch = t.match(/\s[-–—|]\s*([^–—|-]{2,24})$/);
    if (dashMatch && dashMatch[1]) {
      return dashMatch[1].trim();
    }

    const effectiveUrl = unwrapRedirectUrl(url);
    try {
      const host = new URL(effectiveUrl).hostname.replace(/^www\./i, "").toLowerCase();
      if (host.includes("cna.com.tw")) return "中央通訊社";
      if (host.includes("rti.org.tw")) return "Rti 中央廣播電臺";
      if (host.includes("newsmarket.com.tw")) return "上下游";
      if (host.includes("pts.org.tw")) return "公視新聞網";
      if (host.includes("e-info.org.tw")) return "環境資訊中心";
      if (host.includes("money.udn.com")) return "經濟日報";
      if (host.includes("udn.com")) return "聯合新聞網";
      if (host.includes("ctee.com.tw")) return "工商時報";
      if (host.includes("tvbs.com.tw")) return "TVBS新聞";
      if (host.includes("ltn.com.tw")) return "自由時報";
      if (host.includes("newtalk.tw")) return "Newtalk新聞";
      if (host.includes("yahoo.com")) return "Yahoo新聞";
      if (host.includes("pchome.com.tw")) return "PChome新聞";
      if (host.includes("news.google.com")) return "Google新聞";
      return host;
    } catch {
      return "新聞來源";
    }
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
      const source =
        String(s.source || s.publisher || s.name || "").trim() ||
        inferPublisherFromTitleOrUrl(title, url);
      const image = String(s.image || s.image_url || s.thumbnail || "").trim();

      out.push({
        source,
        title,
        url,
        publishedAt: String(s.published_at || "").trim(),
        image: isSafeHttpUrl(image) ? image : "",
      });
    }
    return out;
  }

  function extractUnclosedSingleQuoteField(str, keyName) {
    const keyRe = new RegExp(`['"]${keyName}['"]\\s*:\\s*'`);
    const match = keyRe.exec(str);
    if (!match) return "";

    let rest = str.slice(match.index + match[0].length);
    rest = rest.replace(/^\s*/, "");

    const nextFieldMatch = rest.match(
      /['"]?\s*,\s*['"](?:actor|label|side|content|stance|text|summary|points)['"]\s*:/
    );
    if (nextFieldMatch && typeof nextFieldMatch.index === "number") {
      rest = rest.slice(0, nextFieldMatch.index);
    }

    rest = rest.replace(/['"]?\s*\}+\s*$/, "").trim();
    return rest;
  }

  function parseTopicPerspectives(rawPersp) {
    if (!rawPersp) return [];

    if (Array.isArray(rawPersp)) {
      const items = [];
      for (const entry of rawPersp) {
        if (entry && typeof entry === "object") {
          const actor = String(entry.actor || entry.label || entry.side || "相關立場").trim();
          const content = String(
            entry.content ||
              entry.stance ||
              entry.text ||
              entry.summary ||
              (Array.isArray(entry.points) ? entry.points.join("；") : "")
          ).trim();
          if (actor || content) items.push({ actor: actor || "相關立場", content });
          continue;
        }

        if (typeof entry === "string") {
          const s = entry.trim();
          if (!s) continue;

          const actor =
            extractUnclosedSingleQuoteField(s, "actor") ||
            extractUnclosedSingleQuoteField(s, "label") ||
            extractUnclosedSingleQuoteField(s, "side");
          const content =
            extractUnclosedSingleQuoteField(s, "content") ||
            extractUnclosedSingleQuoteField(s, "stance") ||
            extractUnclosedSingleQuoteField(s, "text") ||
            extractUnclosedSingleQuoteField(s, "summary");

          if (actor || content) {
            items.push({ actor: actor || "相關立場", content });
            continue;
          }

          items.push({ actor: "相關立場", content: s });
        }
      }
      return items;
    }

    if (typeof rawPersp === "object") {
      return Object.entries(rawPersp).map(([k, v]) => ({
        actor: String(k || "相關立場").trim(),
        content: typeof v === "string" ? v.trim() : String(v?.content || v?.stance || v?.text || "").trim(),
      }));
    }

    return [];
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
      if (state.view === "editions" && getContentType(item) !== "edition") return false;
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
    const rawNames = Array.isArray(item?.source_names)
      ? item.source_names.map((x) => String(x || "").trim()).filter(Boolean)
      : [];
    if (rawNames.length) return new Set(rawNames).size;
    const sources = normalizeSources(item);
    return new Set(sources.map((s) => s.source).filter(Boolean)).size;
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

    const persp = item?.perspectives || {};
    const sideAPts = Array.isArray(persp.side_a?.points)
      ? persp.side_a.points.filter((p) => String(p || "").trim()).length
      : 0;
    const sideBPts = Array.isArray(persp.side_b?.points)
      ? persp.side_b.points.filter((p) => String(p || "").trim()).length
      : 0;
    const dualPersp = sideAPts > 0 && sideBPts > 0;
    const bodyChars = String(item?.background || "").trim().length;
    const depthScore = (dualPersp ? 6 : 0) + (sideAPts + sideBPts >= 4 ? 3 : 0) + (bodyChars >= 420 ? 3 : 0);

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

  async function ensureArticleDetail(fp) {
    if (!fp) return null;
    if (state.detailCache.has(fp)) return state.detailCache.get(fp);
    const baseItem = (state.articles || []).find((x) => String(x.fp) === fp);
    if (!baseItem) return null;
    if (baseItem._fromFirestore) {
      state.detailCache.set(fp, baseItem);
      return baseItem;
    }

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
    const fetchOpts = isMutable && syncVer ? { version: syncVer, cache: "default" } : { cache: "default" };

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
    const fsData = await fetchFirestoreData();
    if (fsData?.systemStatus) {
      state.systemStatus = fsData.systemStatus;
      return state.systemStatus;
    }
    const syncVer = toStaticVersionToken(fsData?.syncMeta?.last_github_sync_at || "");
    const localStatus = await fetchJsonOrNull(
      "./system_status.json",
      syncVer ? { version: syncVer, cache: "default" } : { cache: "no-cache" }
    );
    if (localStatus && fsData?.syncMeta?.last_github_sync_at && !localStatus.last_github_sync_at) {
      localStatus.last_github_sync_at = fsData.syncMeta.last_github_sync_at;
    }
    state.systemStatus = localStatus;
    return localStatus;
  }

  async function loadFeedsAndTopics(onAfterRender) {
    const fsData = await fetchFirestoreData();
    const latest = state.systemStatus?.latest_edition || {};
    const todayYYMMDD = getTaipeiTodayYYMMDD();
    const lastSyncYYMMDD = getLastSyncYYMMDD();
    const syncVer = getSyncVersionToken();
    const targetDate = latest.date || todayYYMMDD;
    state.editionDateYYMMDD = targetDate;

    const merged = [];
    const seen = new Set();

    // 1. 歸檔前資料走 Firestore（只含 synced_to_github == "0" 的未歸檔新文與續報更新）
    for (const art of fsData?.articles || []) {
      if (!art || typeof art !== "object") continue;
      const key = String(art.fp || `${art.title}|${art.published_at}`);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(art);
    }

    // 2. 已歸檔資料全數走 GitHub 靜態 JSON（配合 Cloudflare 自動靜態快取）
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

    const feedResults = await Promise.all(
      [...candidateDatesByPath.entries()].map(([p, dStr]) => {
        const isMutable = !dStr || dStr === todayYYMMDD || (lastSyncYYMMDD && dStr === lastSyncYYMMDD);
        const opts = isMutable
          ? (syncVer ? { version: syncVer, cache: "default" } : { cache: "no-cache" })
          : { cache: "default" };
        return fetchJsonOrNull(p, opts);
      })
    );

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

    // 3. 議題：僅在議題更新時間晚於最後 GitHub 同步時間時才採用 Firestore，否則一律走 GitHub
    if (fsData?.routing?.fetchedTopicsFromFirestore && Array.isArray(fsData.topics) && fsData.topics.length) {
      state.topics = fsData.topics;
    } else {
      const topicsData = await fetchJsonOrNull(
        "./topics.json",
        syncVer ? { version: syncVer, cache: "default" } : { cache: "no-cache" }
      );
      state.topics = Array.isArray(topicsData?.topics) ? topicsData.topics : [];
    }

    if (typeof onAfterRender === "function") onAfterRender();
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
  };
})();