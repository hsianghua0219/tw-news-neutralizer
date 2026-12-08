(() => {
  const SLOT_ORDER = ["morning", "noon", "evening", "night"];
  const SLOT_LABELS = {
    all: "全日總覽",
    morning: "早刊",
    noon: "午刊",
    evening: "晚刊",
    night: "夜刊",
  };
  const CATEGORY_ALIASES = {
    社會: "社會安全",
    社會安全: "社會安全",
    民生: "民生經濟",
    民生經濟: "民生經濟",
    經濟: "民生經濟",
    政治: "政治局勢",
    政治局勢: "政治局勢",
    科技: "科技產業",
    科技產業: "科技產業",
    國際: "國際新聞",
    國際新聞: "國際新聞",
  };
  const PREF_STORAGE_KEY = "toner_reader_prefs_v1";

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
      // 忽略無痕模式或儲存限制錯誤
    }
  }

  const storedPrefs = loadStoredPrefs();

  const state = {
    view: "live", // "live" | "editions"
    slot: "all", // "all" | "morning" | "noon" | "evening" | "night"
    category: "ALL",
    hidePolitics: false,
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
    editionDate: document.getElementById("edition-date"),
    viewButtons: [...document.querySelectorAll(".news-nav-link[data-view]")],
    slotNav: document.getElementById("slot-nav"),
    slotButtons: [...document.querySelectorAll("#slot-nav [data-slot]")],
    catButtons: [...document.querySelectorAll(".category-bar [data-cat]")],
    prefButtons: [...document.querySelectorAll(".preference-button[data-pref]")],
    politicsToggle: document.getElementById("politics-toggle"),
    feedStatus: document.getElementById("feed-status"),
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
    return String(val ?? "")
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
    if (!raw) return "綜合新聞";
    return CATEGORY_ALIASES[raw] || raw;
  }

  function getModeInfo(mode) {
    if (mode === "online_search" || mode === "full_ai" || mode === "deep_ai") {
      return { code: "deep", label: "深編綜述" };
    }
    if (mode === "direct_rss" || mode === "quake_alert") {
      return { code: "direct", label: "直錄快訊" };
    }
    return { code: "polish", label: "據聞潤色" };
  }

  function buildShortLead(text) {
    const clean = String(text || "").trim();
    if (!clean) return "";
    const firstSentence = clean.split(/[。！？!?]/)[0]?.trim();
    if (!firstSentence) return clean.slice(0, 88);
    return firstSentence.length > 92 ? `${firstSentence.slice(0, 92)}…` : `${firstSentence}。`;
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
      btn.setAttribute("aria-current", state.view === v ? "page" : "false");
    }

    if (els.slotNav) {
      els.slotNav.hidden = state.view !== "editions";
    }
    for (const btn of els.slotButtons) {
      const s = btn.getAttribute("data-slot");
      btn.setAttribute("aria-current", state.slot === s ? "true" : "false");
    }

    for (const btn of els.catButtons) {
      const c = btn.getAttribute("data-cat");
      btn.setAttribute("aria-pressed", state.category === c ? "true" : "false");
    }

    if (els.politicsToggle) {
      els.politicsToggle.checked = state.hidePolitics;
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

  function renderSideList(sideObj, fallbackLabel) {
    const label = escapeHtml(sideObj?.label || fallbackLabel);
    const points = Array.isArray(sideObj?.points) ? sideObj.points : [];
    const items = points.length
      ? `<ul>${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`
      : `<p class="side-empty">尚無明確立場重點。</p>`;
    return `<div class="perspective-col"><span class="side-label">${label}</span>${items}</div>`;
  }

  function renderDetailBody(item) {
    const sources = normalizeSources(item);
    const sourceHtml = sources.length
      ? `<ul class="story-sources">${sources
          .map(
            (s) => `
          <li>
            <span class="source-tag">[${escapeHtml(s.tag)}]</span>
            <a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title)}</a>
            <span class="source-meta">（${escapeHtml(s.source)}${s.publishedAt ? " · " + escapeHtml(formatTime(s.publishedAt)) : ""}）</span>
          </li>`
          )
          .join("")}</ul>`
      : `<p class="muted">此篇暫無可點擊的原始連結。</p>`;

    return `
      <div class="story-detail">
        ${item.background ? `<div class="detail-block"><h3>事件背景</h3><p>${escapeHtml(item.background)}</p></div>` : ""}
        <div class="detail-block">
          <h3>多方觀點對照</h3>
          <div class="perspectives-row">
            ${renderSideList(item.perspectives?.side_a, "相關方甲")}
            ${renderSideList(item.perspectives?.side_b, "相關方乙")}
          </div>
        </div>
        ${item.notice ? `<div class="detail-block detail-notice"><h3>判讀提醒</h3><p>${escapeHtml(item.notice)}</p></div>` : ""}
        <div class="detail-block">
          <h3>可追溯來源</h3>
          ${sourceHtml}
        </div>
      </div>
    `;
  }

  function getFilteredArticles() {
    return (state.articles || []).filter((item) => {
      if (!item) return false;
      const cat = getCategory(item);
      if (state.hidePolitics && cat === "政治局勢") return false;
      if (state.category !== "ALL" && cat !== state.category) return false;
      return true;
    });
  }

  function renderStories() {
    if (!els.storyList) return;
    const list = getFilteredArticles();

    if (els.feedStatus) {
      els.feedStatus.textContent = `${list.length} 則`;
    }
    if (els.editionDate) {
      const slotText = state.view === "editions" ? ` · ${SLOT_LABELS[state.slot] || state.slot}` : " · 即時新聞";
      els.editionDate.textContent = state.editionDateYYMMDD ? `${state.editionDateYYMMDD}${slotText}` : "";
    }

    if (!list.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有符合的報導。</div>`;
      return;
    }

    els.storyList.innerHTML = list
      .map((item, idx) => {
        const fp = String(item.fp || `item-${idx}`);
        const domId = `story-${encodeURIComponent(fp)}`;
        const cat = getCategory(item);
        const modeInfo = getModeInfo(item.mode);
        const isExpanded = Boolean(fp && state.expandedFp === fp);
        const detailSource = isExpanded && state.detailCache.has(fp) ? state.detailCache.get(fp) : item;
        const srcCount = normalizeSources(detailSource).length;
        const shortLead = buildShortLead(item.background);

        return `
          <article id="${escapeHtml(domId)}" class="story-card ${isExpanded ? "is-expanded" : ""}" data-fp="${escapeHtml(fp)}">
            <div class="story-meta">
              <span class="story-cat" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</span>
              <span class="story-mode mode-${escapeHtml(modeInfo.code)}">${escapeHtml(modeInfo.label)}</span>
              ${item.slot ? `<span class="story-slot">${escapeHtml(SLOT_LABELS[item.slot] || item.slot)}</span>` : ""}
              <time class="story-time">${escapeHtml(formatTime(item.published_at))}</time>
              <span class="story-source-count">${srcCount} 則來源</span>
            </div>
            <h3 class="story-title">
              <a href="#${escapeHtml(domId)}" class="story-title-link" data-open-fp="${escapeHtml(fp)}">
                ${escapeHtml(item.title || "未命名報導")}
              </a>
            </h3>
            ${!isExpanded && shortLead ? `<p class="story-excerpt">${escapeHtml(shortLead)}</p>` : ""}
            ${isExpanded ? renderDetailBody(detailSource) : ""}
            <div class="story-actions">
              <button type="button" class="story-expand-btn" data-toggle-fp="${escapeHtml(fp)}" aria-expanded="${isExpanded ? "true" : "false"}">
                ${isExpanded ? "收合內文" : "延伸閱讀"}
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function ensureDetailLoaded(fp) {
    if (!fp || state.detailCache.has(fp)) return;
    const baseItem = (state.articles || []).find((x) => String(x.fp) === fp);
    if (!baseItem) return;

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

  async function toggleArticleDetail(fp) {
    if (!fp) return;
    if (state.expandedFp === fp) {
      state.expandedFp = "";
      renderStories();
      return;
    }
    state.expandedFp = fp;
    await ensureDetailLoaded(fp);
    renderStories();
  }

  async function openArticleByTitle(fp) {
    if (!fp) return;
    state.expandedFp = fp;
    await ensureDetailLoaded(fp);
    renderStories();
    const targetCard = els.storyList?.querySelector(`[data-fp="${CSS.escape(fp)}"]`);
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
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

    if (state.view === "live") {
      for (const e of recent.slice(0, 6)) {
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
        merged.push({ ...art, slot: art.slot || ed.slot || targets[i].slot || "" });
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
          merged.push({ ...art, slot: art.slot || fallbackEd.slot || "" });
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

  for (const btn of els.viewButtons) {
    btn.addEventListener("click", async () => {
      const nextView = btn.getAttribute("data-view");
      if (!nextView || nextView === state.view) return;
      state.view = nextView;
      if (state.view === "editions" && state.slot === "all") {
        state.slot = state.systemStatus?.latest_edition?.slot || detectCurrentSlot();
      }
      syncNavUI();
      await loadDataForCurrentMode();
    });
  }

  for (const btn of els.slotButtons) {
    btn.addEventListener("click", async () => {
      const nextSlot = btn.getAttribute("data-slot");
      if (!nextSlot || nextSlot === state.slot) return;
      state.slot = nextSlot;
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
      const expandBtn = e.target.closest("[data-toggle-fp]");
      if (expandBtn) {
        const fp = expandBtn.getAttribute("data-toggle-fp");
        await toggleArticleDetail(fp);
        return;
      }

      const titleLink = e.target.closest("[data-open-fp]");
      if (titleLink) {
        e.preventDefault();
        const fp = titleLink.getAttribute("data-open-fp");
        await openArticleByTitle(fp);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") {
    init();
  }
})();
