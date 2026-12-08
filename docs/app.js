(() => {
  const SLOT_ORDER = ["morning", "noon", "evening", "night"];
  const SLOT_LABELS = {
    all: "即時新聞",
    morning: "早刊",
    noon: "午刊",
    evening: "晚刊",
    night: "夜刊",
  };
  const WEEKDAY_LABELS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
  const CATEGORY_ALIASES = {
    民生經濟: "民生經濟",
    民生: "民生經濟",
    經濟: "民生經濟",
    社會公共: "社會公共",
    社會安全: "社會公共",
    社會: "社會公共",
    台灣政治: "台灣政治",
    臺灣政治: "台灣政治",
    政治局勢: "台灣政治",
    政治: "台灣政治",
    科技產業: "科技產業",
    科技: "科技產業",
    國際局勢: "國際局勢",
    國際新聞: "國際局勢",
    國際: "國際局勢",
  };
  const PREF_STORAGE_KEY = "toner_reader_prefs_v1";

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
    view: "live", // "live" | "editions" | "timeline"
    slot: "all", // "all" | "morning" | "noon" | "evening" | "night"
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
    expandedFp: "",
    detailCache: new Map(),
  };

  const els = {
    editionHeading: document.getElementById("edition-heading"),
    editionDate: document.getElementById("edition-date"),
    viewButtons: [...document.querySelectorAll("[data-view]")],
    slotNav: document.getElementById("slot-nav"),
    slotButtons: [...document.querySelectorAll("#slot-nav [data-slot]")],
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
  };

  let initialized = false;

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
    if (!raw) return "綜合";
    return CATEGORY_ALIASES[raw] || raw;
  }

  function isPoliticsCategory(item) {
    const raw = String(item?.category || "").trim();
    const mapped = getCategory(item);
    return mapped === "台灣政治" || raw === "政治" || raw === "政治局勢";
  }

  function isTrackingArticle(item) {
    if (!item || typeof item !== "object") return false;
    return Boolean(item.is_tracking ?? item.tracking ?? item.follow_up);
  }

  function inferSlotFromTimestamp(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      hour: "2-digit",
      hour12: false,
    });
    const h = Number(fmt.format(d) || 0);
    if (h >= 5 && h < 11) return "morning";
    if (h >= 11 && h < 16) return "noon";
    if (h >= 16 && h < 21) return "evening";
    return "night";
  }

  function getItemSlot(item) {
    const explicit = String(item?.slot || "").trim().toLowerCase();
    if (SLOT_ORDER.includes(explicit)) return explicit;
    return inferSlotFromTimestamp(item?.published_at);
  }

  function getModeMeta(mode) {
    if (mode === "online_search" || mode === "full_ai" || mode === "deep_ai") {
      return { modifier: "deep", label: "深編綜述" };
    }
    if (mode === "direct_rss" || mode === "quake_alert") {
      return { modifier: "direct", label: "直錄快訊" };
    }
    return { modifier: "polish", label: "據聞潤色" };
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

  function detectCurrentSlot() {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      hour: "2-digit",
      hour12: false,
    });
    const h = Number(fmt.format(new Date()) || 0);
    if (h >= 5 && h < 11) return "morning";
    if (h >= 11 && h < 16) return "noon";
    if (h >= 16 && h < 21) return "evening";
    return "night";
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

  function applyPreferences() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-font", state.font);
    document.documentElement.setAttribute("data-text-size", state.textSize);

    for (const btn of els.prefButtons) {
      const prop = btn.getAttribute("data-pref");
      const val = btn.getAttribute("data-value");
      const active =
        (prop === "theme" && state.theme === val) ||
        (prop === "font" && state.font === val) ||
        (prop === "text-size" && state.textSize === val);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }

    saveStoredPrefs({
      theme: state.theme,
      font: state.font,
      textSize: state.textSize,
    });
  }

  function syncNavUI() {
    for (const btn of els.viewButtons) {
      const v = btn.getAttribute("data-view");
      const s = btn.getAttribute("data-slot");
      const isActive =
        (v === "live" && state.view === "live") ||
        (v === "editions" && state.view === "editions" && s === state.slot) ||
        (v === "timeline" && state.view === "timeline");
      btn.setAttribute("aria-current", isActive ? "true" : "false");
    }

    if (els.slotNav) {
      els.slotNav.hidden = false;
    }

    for (const btn of els.catButtons) {
      const c = btn.getAttribute("data-cat");
      btn.setAttribute("aria-pressed", state.category === c ? "true" : "false");
    }

    if (els.readerToolsToggle) {
      els.readerToolsToggle.setAttribute("aria-expanded", state.readerToolsOpen ? "true" : "false");
    }
    if (els.readerToolControls) {
      els.readerToolControls.hidden = !state.readerToolsOpen;
    }

    const showPoliticsControl = state.category === "ALL" && state.view !== "timeline";
    if (els.feedTools) {
      els.feedTools.hidden = !showPoliticsControl;
    }
    if (els.politicsToggle) {
      els.politicsToggle.checked = state.hidePolitics;
    }

    if (els.zoomBar) {
      els.zoomBar.hidden = state.view !== "timeline";
    }
    for (const btn of els.zoomButtons) {
      const z = btn.getAttribute("data-zoom");
      btn.setAttribute("aria-pressed", state.timelineZoom === z ? "true" : "false");
    }
  }

  function computeDailyTokens(st, todayYYMMDD) {
    const recent = Array.isArray(st?.recent_editions) ? st.recent_editions : [];
    const todayEntries = recent.filter((e) => e && typeof e === "object" && e.date === todayYYMMDD);
    if (todayEntries.length > 0) {
      return todayEntries.reduce((sum, e) => sum + Number(e.total_tokens || 0), 0);
    }
    return Number((st?.total_usage || {}).total_tokens || 0);
  }

  function renderDashboard() {
    const st = state.systemStatus;
    if (!st) {
      if (els.metricArticles) els.metricArticles.textContent = "—";
      if (els.metricModes) els.metricModes.textContent = "—";
      if (els.metricTokens) els.metricTokens.textContent = "—";
      if (els.metricUpdated) els.metricUpdated.textContent = "尚無 system_status.json";
      if (els.metricModesNote) els.metricModesNote.textContent = "深編綜述 / 據聞潤色 / 直錄快訊";
      return;
    }

    const latest = st.latest_edition || {};
    const todayYYMMDD = getTaipeiTodayYYMMDD();
    const count = Number(st.latest_article_count ?? latest.article_count ?? state.articles.length ?? 0);
    const onlineOk = Number(st.online_ok_count ?? latest.online_ok_count ?? 0);
    const offlineOk = Number(st.offline_ok_count ?? latest.offline_ok_count ?? 0);
    const dailyTokens = computeDailyTokens(st, todayYYMMDD);

    if (els.metricArticles) els.metricArticles.textContent = `${count} 篇`;
    if (els.metricArticlesNote) {
      els.metricArticlesNote.textContent = `${latest.date || state.editionDateYYMMDD} · ${SLOT_LABELS[latest.slot] || latest.slot || "刊物"}`;
    }
    if (els.metricModes) els.metricModes.textContent = `${onlineOk} / ${offlineOk}`;
    if (els.metricModesNote) els.metricModesNote.textContent = "深編綜述 / 據聞潤色 / 直錄快訊";
    if (els.metricTokens) els.metricTokens.textContent = dailyTokens.toLocaleString();
    if (els.metricUpdated) {
      const ts = st.updated_at || latest.generated_at;
      els.metricUpdated.textContent = ts ? `本日累積 · 更新於 ${formatTime(ts)}` : "本日累積";
    }
  }

  function normalizeSources(detail) {
    const prebuilt = Array.isArray(detail?.sources)
      ? detail.sources
      : Array.isArray(detail?.valid_sources)
        ? detail.valid_sources
        : null;

    if (prebuilt) {
      return prebuilt
        .filter((s) => s && typeof s === "object" && /^https?:\/\//i.test(String(s.url || "").trim()))
        .map((s) => ({
          tag: String(s.tag || "來源").trim(),
          source: String(s.source || "來源").trim(),
          title: String(s.title || s.url).trim(),
          url: String(s.url).trim(),
          publishedAt: String(s.published_at || "").trim(),
        }));
    }

    const seen = new Set();
    const out = [];
    const pushEntry = (tag, obj) => {
      if (!obj || typeof obj !== "object") return;
      const url = String(obj.url || obj.link || obj.href || "").trim();
      if (!/^https?:\/\//i.test(url)) return;
      const key = url.replace(/\/+$/, "").toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        tag,
        source: String(obj.source || obj.publisher || "來源").trim(),
        title: String(obj.title || obj.headline || url).trim(),
        url,
        publishedAt: String(obj.published_at || "").trim(),
      });
    };

    pushEntry("主來源", detail?.primary_source || detail?.primary);
    for (const [k, tag] of [
      ["supplemental_refs", "同事件補充"],
      ["related_coverage", "相關報導"],
      ["citations", "引用來源"],
    ]) {
      if (Array.isArray(detail?.[k])) {
        detail[k].forEach((entry) => pushEntry(tag, entry));
      }
    }
    return out;
  }

  function renderSideBox(sideObj, fallbackLabel) {
    const label = escapeHtml(sideObj?.label || fallbackLabel);
    const points = Array.isArray(sideObj?.points) ? sideObj.points : [];
    const body = points.length
      ? `<ul>${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`
      : `<p class="side-empty">尚無明確立場重點。</p>`;
    return `<div class="side-box"><span class="side-label">${label}</span>${body}</div>`;
  }

  function renderExpandedBody(item) {
    const sources = normalizeSources(item);
    const sourcesHtml = sources.length
      ? `<ul class="source-timeline">${sources
          .map(
            (s) => `
          <li>
            <span class="source-tag">${escapeHtml(s.tag)}</span>
            <a class="source-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title)}</a>
            <span class="source-meta">${escapeHtml(s.source)}${s.publishedAt ? ` · ${escapeHtml(formatTime(s.publishedAt))}` : ""}</span>
          </li>`
          )
          .join("")}</ul>`
      : `<p class="muted">此篇暫無可追溯來源連結。</p>`;

    return `
      <div class="story-expanded-body">
        ${item.background ? `<p class="story-background">${escapeHtml(item.background)}</p>` : ""}
        <h4 class="detail-subheading">多方觀點對照</h4>
        <div class="perspectives-grid">
          ${renderSideBox(item.perspectives?.side_a, "相關方甲")}
          ${renderSideBox(item.perspectives?.side_b, "相關方乙")}
        </div>
        ${item.notice ? `<div class="notice-card"><span class="notice-title">判讀提醒</span><span>${escapeHtml(item.notice)}</span></div>` : ""}
        <div class="sources-panel">
          <span class="sources-heading">可追溯來源</span>
          ${sourcesHtml}
        </div>
      </div>
    `;
  }

  function getPageScopedArticles() {
    return (state.articles || []).filter((item) => {
      if (!item) return false;
      if (state.view === "editions" && SLOT_ORDER.includes(state.slot)) {
        if (getItemSlot(item) !== state.slot) return false;
      }
      const cat = getCategory(item);
      if (state.category !== "ALL" && cat !== state.category) return false;
      return true;
    });
  }

  function getFilteredArticles() {
    return getPageScopedArticles().filter((item) => {
      if (state.hidePolitics && isPoliticsCategory(item)) return false;
      return true;
    });
  }

  function getArticleImportanceScore(item, indexFromTop, totalCount) {
    const srcCount = normalizeSources(item).length;
    const isDeep = item.mode === "online_search" || item.mode === "full_ai" || item.mode === "deep_ai";
    const recencyBonus = totalCount > 1 ? Math.round(((totalCount - 1 - indexFromTop) / (totalCount - 1)) * 4) : 4;
    const trackingBonus = isTrackingArticle(item) ? 2 : 0;
    const deepBonus = isDeep ? 2 : 0;
    return srcCount * 2 + recencyBonus + trackingBonus + deepBonus;
  }

  function getDateStampInfo(item, zoom) {
    const d = new Date(item?.published_at || "");
    if (Number.isNaN(d.getTime())) {
      const fallback = state.editionDateYYMMDD || getTaipeiTodayYYMMDD();
      return { key: fallback, label: fallback, level: "day" };
    }
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
    const y = Number(parts.year);
    const m = Number(parts.month);
    const day = Number(parts.day);
    const utcMidnight = new Date(Date.UTC(y, m - 1, day));
    const wdLabel = WEEKDAY_LABELS[utcMidnight.getUTCDay()] || "";

    if (zoom === "year") {
      return { key: `${y}`, label: `${y} 年`, level: "year" };
    }
    if (zoom === "month") {
      return { key: `${y}-${m}`, label: `${y} 年 ${String(m).padStart(2, "0")} 月`, level: "month" };
    }
    if (zoom === "week") {
      const weekNum = Math.ceil((day + new Date(Date.UTC(y, m - 1, 1)).getUTCDay()) / 7);
      return {
        key: `${y}-${m}-W${weekNum}`,
        label: `${y} 年 ${String(m).padStart(2, "0")} 月 第 ${weekNum} 週`,
        level: "week",
      };
    }
    return {
      key: `${y}-${m}-${day}`,
      label: `${y} 年 ${String(m).padStart(2, "0")} 月 ${String(day).padStart(2, "0")} 日（${wdLabel}）`,
      level: "day",
    };
  }

  function renderChronicleTimeline(list) {
    if (!els.storyList) return;
    if (!list.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有可載入的時間軸報導。</div>`;
      if (els.zoomHint) els.zoomHint.textContent = "";
      return;
    }

    const newestFirst = [...list].sort((a, b) =>
      String(b.published_at || "").localeCompare(String(a.published_at || ""))
    );
    const total = newestFirst.length;
    const scored = newestFirst.map((item, idx) => ({
      item,
      idx,
      score: getArticleImportanceScore(item, idx, total),
    }));

    const zoom = state.timelineZoom;
    const keepThreshold = zoom === "year" ? 8 : zoom === "month" ? 5 : zoom === "week" ? 3 : 0;
    const visibleEntries = scored.filter((entry, idx) => {
      if (idx === 0 || idx === total - 1) return true;
      return entry.score >= keepThreshold;
    });

    if (els.zoomHint) {
      const omitted = total - visibleEntries.length;
      els.zoomHint.textContent = omitted > 0
        ? `顯示 ${visibleEntries.length} / ${total} 則（此級距省略 ${omitted} 則次要條目）`
        : `完整顯示 ${visibleEntries.length} 則`;
    }

    const oldestItem = newestFirst[total - 1];
    const originStamp = oldestItem?.published_at
      ? formatFullEditionDate(
          new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Taipei",
            year: "2-digit",
            month: "2-digit",
            day: "2-digit",
          })
            .format(new Date(oldestItem.published_at))
            .replace(/-/g, "/")
        )
      : formatFullEditionDate(state.editionDateYYMMDD || getTaipeiTodayYYMMDD());

    let prevStampKey = "";
    const bodyHtml = visibleEntries
      .map(({ item, score }) => {
        const fp = String(item.fp || "");
        const cat = getCategory(item);
        const stamp = getDateStampInfo(item, zoom);
        const stampHtml =
          stamp.key !== prevStampKey
            ? ((prevStampKey = stamp.key),
              `<div class="chronicle-stamp chronicle-stamp--${stamp.level}" role="heading" aria-level="3">${escapeHtml(stamp.label)}</div>`)
            : "";

        const tierClass =
          score >= 8 ? "chronicle-item--tier-lg chronicle-item--prominent" : score >= 4 ? "chronicle-item--tier-md" : "chronicle-item--tier-sm chronicle-item--minor";

        return `
          ${stampHtml}
          <div class="chronicle-item ${tierClass}">
            <span class="chronicle-time">${escapeHtml(formatTime(item.published_at))}</span>
            <span class="chronicle-cat">${escapeHtml(cat)}</span>
            <button type="button" class="chronicle-link" data-open-from-timeline="${escapeHtml(fp)}">${escapeHtml(item.title || "未命名報導")}</button>
          </div>
        `;
      })
      .join("");

    els.storyList.innerHTML = `
      <div class="chronicle-axis" aria-label="由下而上大事記時間軸">
        <div class="chronicle-cap chronicle-cap--top">▲ 最新載錄</div>
        ${bodyHtml}
        <div class="chronicle-cap chronicle-cap--bottom">▼ 創站起點・${escapeHtml(originStamp)}</div>
      </div>
    `;
  }

  function renderStories() {
    if (!els.storyList) return;
    const pageScoped = getPageScopedArticles();
    const politicsCount = pageScoped.filter((item) => isPoliticsCategory(item)).length;
    const list = getFilteredArticles();

    if (els.politicsToggleLabel) {
      els.politicsToggleLabel.textContent = `隱藏 ${politicsCount} 篇政治`;
    }

    if (els.editionHeading) {
      els.editionHeading.textContent =
        state.view === "timeline"
          ? "大事記時間軸"
          : state.view === "editions"
            ? (SLOT_LABELS[state.slot] || state.slot)
            : "即時新聞";
    }

    if (els.editionDate) {
      els.editionDate.textContent = state.editionDateYYMMDD
        ? formatFullEditionDate(state.editionDateYYMMDD)
        : formatFullEditionDate(getTaipeiTodayYYMMDD());
    }

    if (state.view === "timeline") {
      renderChronicleTimeline(list);
      return;
    }

    if (!list.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有符合的報導。</div>`;
      return;
    }

    els.storyList.innerHTML = list
      .map((item, idx) => {
        const fp = String(item.fp || `item-${idx}`);
        const cat = getCategory(item);
        const modeMeta = getModeMeta(item.mode);
        const isExpanded = Boolean(fp && state.expandedFp === fp);
        const detailSource = isExpanded && state.detailCache.has(fp) ? state.detailCache.get(fp) : item;
        const srcCount = normalizeSources(detailSource).length;
        const leadText = buildShortLead(item.background);
        const showTracking = isTrackingArticle(detailSource) || isTrackingArticle(item);
        const itemSlot = getItemSlot(item);

        return `
          <article class="story-card ${isExpanded ? "is-expanded" : ""}" data-fp="${escapeHtml(fp)}">
            <div class="story-meta">
              <span class="category-badge" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</span>
              <span class="generation-badge generation-badge--${escapeHtml(modeMeta.modifier)}">${escapeHtml(modeMeta.label)}</span>
              ${showTracking ? `<span class="tracking-badge">追蹤報導</span>` : ""}
              ${itemSlot ? `<span class="story-slot">${escapeHtml(SLOT_LABELS[itemSlot] || itemSlot)}</span>` : ""}
              <time class="story-time">${escapeHtml(formatTime(item.published_at))}</time>
              <span class="story-source-count">${srcCount} 則來源</span>
            </div>
            <h3 class="story-title">${escapeHtml(item.title || "未命名報導")}</h3>
            ${leadText ? `<p class="story-lead">${escapeHtml(leadText)}</p>` : ""}
            ${isExpanded ? renderExpandedBody(detailSource) : ""}
            <div class="story-footer">
              <button type="button" class="further-reading-btn" data-toggle-fp="${escapeHtml(fp)}" aria-expanded="${isExpanded ? "true" : "false"}">
                <span>${isExpanded ? "收合延伸閱讀" : "延伸閱讀"}</span>
                <span class="further-reading-arrow" aria-hidden="true">${isExpanded ? "▲" : "▼"}</span>
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function toggleArticleDetail(fp) {
    if (!fp) return;
    if (state.expandedFp === fp) {
      state.expandedFp = "";
      renderStories();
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

    renderStories();
  }

  function resolveEditionTargets(targetDate) {
    const recent = Array.isArray(state.systemStatus?.recent_editions)
      ? state.systemStatus.recent_editions
      : [];

    if (state.view === "editions" && state.slot !== "all") {
      const matchedRecent = recent.find((e) => e?.date === targetDate && e?.slot === state.slot);
      return [
        {
          date: targetDate,
          slot: state.slot,
          path: matchedRecent?.edition_file || `./editions/${targetDate}/${state.slot}.json`,
        },
      ];
    }

    const targets = [];
    const seenPaths = new Set();
    const pushTarget = (dateStr, slotStr, filePath) => {
      const p = normalizeRelPath(filePath || (dateStr && slotStr ? `./editions/${dateStr}/${slotStr}.json` : ""));
      if (!p || seenPaths.has(p)) return;
      seenPaths.add(p);
      targets.push({ date: dateStr || targetDate, slot: slotStr || "", path: p });
    };

    for (const s of SLOT_ORDER) {
      const found = recent.find((e) => e?.date === targetDate && e?.slot === s);
      pushTarget(targetDate, s, found?.edition_file || `./editions/${targetDate}/${s}.json`);
    }

    if (state.view === "live" || state.view === "timeline") {
      for (const e of recent.slice(0, 12)) {
        if (!e || typeof e !== "object") continue;
        pushTarget(e.date || targetDate, e.slot || "", e.edition_file);
      }
    }

    return targets;
  }

  async function loadDataForCurrentMode() {
    const latest = state.systemStatus?.latest_edition || {};
    const targetDate = latest.date || getTaipeiTodayYYMMDD();
    state.editionDateYYMMDD = targetDate;

    const targets = resolveEditionTargets(targetDate);
    const editions = await Promise.all(targets.map((t) => fetchJsonOrNull(t.path)));

    const seen = new Set();
    const merged = [];

    for (let i = 0; i < targets.length; i += 1) {
      const ed = editions[i];
      if (!ed || !Array.isArray(ed.articles)) continue;
      for (const art of ed.articles) {
        if (!art || typeof art !== "object") continue;
        const key = String(art.fp || `${art.title}|${art.published_at}`);
        if (seen.has(key)) continue;
        seen.add(key);
        const resolvedSlot = art.slot || ed.slot || targets[i].slot || inferSlotFromTimestamp(art.published_at);
        merged.push({ ...art, slot: resolvedSlot });
      }
    }

    if (!merged.length && latest.edition_file) {
      const fallbackEd = await fetchJsonOrNull(latest.edition_file);
      if (fallbackEd && Array.isArray(fallbackEd.articles)) {
        state.editionDateYYMMDD = fallbackEd.date || targetDate;
        for (const art of fallbackEd.articles) {
          if (!art || typeof art !== "object") continue;
          const key = String(art.fp || `${art.title}|${art.published_at}`);
          if (seen.has(key)) continue;
          seen.add(key);
          const resolvedSlot = art.slot || fallbackEd.slot || inferSlotFromTimestamp(art.published_at);
          merged.push({ ...art, slot: resolvedSlot });
        }
      }
    }

    merged.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")));
    state.articles = merged;
    renderStories();
  }

  async function init() {
    if (initialized) return;
    initialized = true;

    applyPreferences();
    syncNavUI();

    state.systemStatus = await fetchJsonOrNull("./system_status.json");
    state.slot = state.view === "editions"
      ? (state.systemStatus?.latest_edition?.slot || detectCurrentSlot())
      : "all";

    syncNavUI();
    renderDashboard();
    await loadDataForCurrentMode();
    renderDashboard();
  }

  if (els.readerToolsToggle) {
    els.readerToolsToggle.addEventListener("click", () => {
      state.readerToolsOpen = !state.readerToolsOpen;
      syncNavUI();
    });
  }

  for (const btn of els.viewButtons) {
    btn.addEventListener("click", async () => {
      const nextView = btn.getAttribute("data-view");
      const nextSlot = btn.getAttribute("data-slot");
      if (!nextView) return;
      state.view = nextView;
      if (nextView === "editions" && nextSlot) {
        state.slot = nextSlot;
      } else {
        state.slot = "all";
      }
      syncNavUI();
      await loadDataForCurrentMode();
    });
  }

  for (const btn of els.slotButtons) {
    btn.addEventListener("click", async () => {
      const nextSlot = btn.getAttribute("data-slot");
      if (!nextSlot) return;
      if (btn.getAttribute("data-view") === "timeline") {
        state.view = "timeline";
        state.slot = "all";
      } else if (nextSlot === "all") {
        state.view = "live";
        state.slot = "all";
      } else {
        state.view = "editions";
        state.slot = nextSlot;
      }
      syncNavUI();
      await loadDataForCurrentMode();
    });
  }

  for (const btn of els.catButtons) {
    btn.addEventListener("click", () => {
      const nextCat = btn.getAttribute("data-cat");
      if (!nextCat) return;
      state.category = nextCat;
      syncNavUI();
      renderStories();
    });
  }

  for (const btn of els.zoomButtons) {
    btn.addEventListener("click", () => {
      const nextZoom = btn.getAttribute("data-zoom");
      if (!nextZoom || nextZoom === state.timelineZoom) return;
      state.timelineZoom = nextZoom;
      syncNavUI();
      renderStories();
    });
  }

  for (const btn of els.prefButtons) {
    btn.addEventListener("click", () => {
      const prop = btn.getAttribute("data-pref");
      const val = btn.getAttribute("data-value");
      if (!prop || !val) return;
      if (prop === "theme") state.theme = val;
      if (prop === "font") state.font = val;
      if (prop === "text-size") state.textSize = val;
      applyPreferences();
    });
  }

  if (els.politicsToggle) {
    els.politicsToggle.addEventListener("change", () => {
      state.hidePolitics = Boolean(els.politicsToggle.checked);
      renderStories();
    });
  }

  if (els.storyList) {
    els.storyList.addEventListener("click", async (e) => {
      const timelineLink = e.target.closest("[data-open-from-timeline]");
      if (timelineLink) {
        const fp = timelineLink.getAttribute("data-open-from-timeline");
        state.view = "live";
        state.slot = "all";
        syncNavUI();
        if (fp) {
          await toggleArticleDetail(fp);
          const targetCard = els.storyList.querySelector(`[data-fp="${CSS.escape(fp)}"]`);
          if (targetCard) targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          renderStories();
        }
        return;
      }

      const btn = e.target.closest("[data-toggle-fp]");
      if (!btn) return;
      const fp = btn.getAttribute("data-toggle-fp");
      await toggleArticleDetail(fp);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") {
    init();
  }
})();
