(() => {
  const VIEW_LABELS = {
    live: "即時",
    editions: "正刊",
    topics: "議題",
    timeline: "時間軸",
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
    國際局勢: "國際動態",
    國際新聞: "國際動態",
    國際: "國際動態",
  };
  const PREF_STORAGE_KEY = "toner_reader_prefs_v2";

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
    view: "live", // "live" | "editions" | "topics" | "timeline"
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
  };

  const els = {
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
    if (!raw) return "社會公共";
    return CATEGORY_ALIASES[raw] || raw;
  }

  function isPoliticsCategory(item) {
    const raw = String(item?.category || "").trim();
    const mapped = getCategory(item);
    return mapped === "台灣政治" || raw === "政治" || raw === "政治局勢";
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
      btn.setAttribute("aria-current", v === state.view ? "true" : "false");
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
      return;
    }

    const latest = st.latest_edition || {};
    const todayYYMMDD = getTaipeiTodayYYMMDD();
    const editionCount = Number(st.edition_count ?? latest.edition_count ?? 0);
    const digestCount = Number(st.digest_count ?? latest.digest_count ?? 0);
    const totalArticles = Number(st.latest_article_count ?? editionCount + digestCount ?? state.articles.length ?? 0);
    const dailyTokens = computeDailyTokens(st, todayYYMMDD);

    if (els.metricArticles) els.metricArticles.textContent = `${totalArticles} 篇`;
    if (els.metricArticlesNote) {
      els.metricArticlesNote.textContent = `${latest.date || state.editionDateYYMMDD} · 摘要與正刊歸檔`;
    }
    if (els.metricModes) els.metricModes.textContent = `${editionCount} / ${digestCount}`;
    if (els.metricModesNote) els.metricModesNote.textContent = "正刊長文 / 即時摘要";
    if (els.metricTokens) els.metricTokens.textContent = dailyTokens.toLocaleString();
    if (els.metricUpdated) {
      const ts = st.updated_at || latest.generated_at;
      els.metricUpdated.textContent = ts ? `本日累積 · 更新於 ${formatTime(ts)}` : "本日累積";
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

    const mediaName = String(primary?.source || firstSrc?.source || "新聞來源").trim();
    const origTitle = String(primary?.title || firstSrc?.title || item?.title || "查看原文").trim();
    return {
      url: rawUrl,
      label: `【［${mediaName}］${origTitle}】`,
    };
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

  function getDateStampInfo(isoStr, zoom) {
    const d = new Date(isoStr || "");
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

  function renderChronicleTimeline() {
    if (!els.storyList) return;
    const nodes = getTimelineNodes();
    if (!nodes.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有可載入的正刊或短期現象時間節點。</div>`;
      if (els.zoomHint) els.zoomHint.textContent = "";
      return;
    }

    const total = nodes.length;
    const zoom = state.timelineZoom;
    const keepThreshold = zoom === "year" ? 9 : zoom === "month" ? 7 : zoom === "week" ? 5 : 0;

    const visible = nodes.filter((n, idx) => {
      if (idx === 0 || idx === total - 1) return true;
      return n.scoreBase >= keepThreshold;
    });

    if (els.zoomHint) {
      const omitted = total - visible.length;
      els.zoomHint.textContent =
        omitted > 0
          ? `顯示 ${visible.length} / ${total} 個節點（此級距省略 ${omitted} 個節點）`
          : `完整顯示 ${visible.length} 個節點（正刊＋短期現象）`;
    }

    const oldest = nodes[total - 1];
    const originStamp = oldest?.timestamp
      ? formatFullEditionDate(
          new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Taipei",
            year: "2-digit",
            month: "2-digit",
            day: "2-digit",
          })
            .format(new Date(oldest.timestamp))
            .replace(/-/g, "/")
        )
      : formatFullEditionDate(state.editionDateYYMMDD || getTaipeiTodayYYMMDD());

    let prevStampKey = "";
    const bodyHtml = visible
      .map((node) => {
        const stamp = getDateStampInfo(node.timestamp, zoom);
        const stampHtml =
          stamp.key !== prevStampKey
            ? ((prevStampKey = stamp.key),
              `<div class="chronicle-stamp chronicle-stamp--${stamp.level}" role="heading" aria-level="3">${escapeHtml(stamp.label)}</div>`)
            : "";

        const badgeText = node.nodeType === "short_term" ? "短期現象" : "正刊";
        const tierClass =
          node.scoreBase >= 9 ? "chronicle-item--tier-lg chronicle-item--prominent" : "chronicle-item--tier-md";

        const actionAttr =
          node.nodeType === "edition"
            ? `data-open-from-timeline="${escapeHtml(node.id)}"`
            : `data-toggle-phenomenon="${escapeHtml(node.id)}"`;

        const isPhenomenonExpanded =
          node.nodeType === "short_term" && state.expandedPhenomenonId === node.id;

        return `
          ${stampHtml}
          <div class="chronicle-item ${tierClass}">
            <span class="chronicle-time">${escapeHtml(formatTime(node.timestamp))}</span>
            <span class="chronicle-cat">[${escapeHtml(badgeText)}] ${escapeHtml(node.category)}</span>
            <button type="button" class="chronicle-link" ${actionAttr}>${escapeHtml(node.title)}</button>
          </div>
          ${
            isPhenomenonExpanded && node.observation
              ? `<div class="timeline-phenomenon-note">${escapeHtml(node.observation)}</div>`
              : ""
          }
        `;
      })
      .join("");

    els.storyList.innerHTML = `
      <div class="chronicle-axis" aria-label="由下而上大事記時間軸">
        <div class="chronicle-cap chronicle-cap--top">▲ 最新節點</div>
        ${bodyHtml}
        <div class="chronicle-cap chronicle-cap--bottom">▼ 記錄起點・${escapeHtml(originStamp)}</div>
      </div>
    `;
  }

  function renderLongTermTopics() {
    if (!els.storyList) return;
    const topics = getLongTermTopics();
    if (!topics.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前尚無符合條件的長期結構性議題紀錄。</div>`;
      return;
    }

    els.storyList.innerHTML = topics
      .map((topic, idx) => {
        const id = String(topic.id || `topic-${idx}`);
        const cat = getCategory(topic);
        const isExpanded = state.expandedPhenomenonId === id;
        const kws = Array.isArray(topic.keywords) ? topic.keywords : [];
        const sources = normalizeSources(topic);

        return `
          <article class="story-card ${isExpanded ? "is-expanded" : ""}" data-topic-id="${escapeHtml(id)}">
            <div class="story-meta">
              <span class="category-badge" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</span>
              <span class="generation-badge generation-badge--edition">長期議題</span>
              <span class="tracking-badge">追蹤 ${Number(topic.hit_count || 1)} 次</span>
              <time class="story-time">${escapeHtml(formatTime(topic.updated_at || topic.created_at))}</time>
            </div>
            <h3 class="story-title">${escapeHtml(topic.title || "未命名長期議題")}</h3>
            ${topic.latest_observation ? `<p class="story-lead">${escapeHtml(topic.latest_observation)}</p>` : ""}
            ${
              kws.length
                ? `<div class="topic-keywords">${kws.map((k) => `<span class="topic-kw-chip"># ${escapeHtml(k)}</span>`).join("")}</div>`
                : ""
            }
            ${
              isExpanded
                ? `
              <div class="story-expanded-body">
                ${topic.latest_observation ? `<p class="story-background">${escapeHtml(topic.latest_observation)}</p>` : ""}
                <div class="sources-panel">
                  <span class="sources-heading">近期相關新聞報導</span>
                  ${
                    sources.length
                      ? `<ul class="source-timeline">${sources
                          .map(
                            (s) => `
                        <li>
                          <span class="source-tag">${escapeHtml(s.source)}</span>
                          <a class="source-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title)}</a>
                        </li>`
                          )
                          .join("")}</ul>`
                      : `<p class="muted">尚無相關報導連結。</p>`
                  }
                </div>
              </div>
            `
                : ""
            }
            <div class="story-footer">
              <button type="button" class="further-reading-btn" data-toggle-phenomenon="${escapeHtml(id)}" aria-expanded="${isExpanded ? "true" : "false"}">
                <span>${isExpanded ? "收合脈絡詳情" : "查看脈絡詳情"}</span>
                <span class="further-reading-arrow" aria-hidden="true">${isExpanded ? "▲" : "▼"}</span>
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderStories() {
    if (!els.storyList) return;

    const politicsCount = (state.articles || []).filter(
      (item) => item && (state.view !== "editions" || getContentType(item) === "edition") && isPoliticsCategory(item)
    ).length;

    if (els.politicsToggleLabel) {
      els.politicsToggleLabel.textContent = `隱藏 ${politicsCount} 篇政治`;
    }

    if (els.editionHeading) {
      els.editionHeading.textContent = VIEW_LABELS[state.view] || "即時";
    }

    if (els.editionDate) {
      els.editionDate.textContent = state.editionDateYYMMDD
        ? formatFullEditionDate(state.editionDateYYMMDD)
        : formatFullEditionDate(getTaipeiTodayYYMMDD());
    }

    if (state.view === "timeline") {
      renderChronicleTimeline();
      return;
    }

    if (state.view === "topics") {
      renderLongTermTopics();
      return;
    }

    const list = getFilteredArticles();
    if (!list.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有符合的報導。</div>`;
      return;
    }

    els.storyList.innerHTML = list
      .map((item, idx) => {
        const fp = String(item.fp || `item-${idx}`);
        const cat = getCategory(item);
        const ctype = getContentType(item);

        if (ctype === "digest") {
          const digestSummary = escapeHtml(item.background || item.title || "");
          const srcLink = getPrimaryDigestLink(item);
          return `
            <article class="story-card" data-fp="${escapeHtml(fp)}">
              <div class="story-meta">
                <span class="category-badge" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</span>
                <span class="generation-badge generation-badge--digest">摘要</span>
                <time class="story-time">${escapeHtml(formatTime(item.published_at))}</time>
              </div>
              <h3 class="story-title">${escapeHtml(item.title || "未命名摘要")}</h3>
              ${digestSummary ? `<p class="story-lead">${digestSummary}</p>` : ""}
              ${
                srcLink
                  ? `<div class="digest-source-box" role="button" tabindex="0" data-open-url="${escapeHtml(srcLink.url)}" aria-label="前往原文：${escapeHtml(srcLink.label)}"><span class="digest-source-label">${escapeHtml(srcLink.label)}</span><span class="digest-source-arrow" aria-hidden="true">↗</span></div>`
                  : ""
              }
            </article>
          `;
        }

        const isExpanded = Boolean(fp && state.expandedFp === fp);
        const detailSource = isExpanded && state.detailCache.has(fp) ? state.detailCache.get(fp) : item;
        const srcCount = normalizeSources(detailSource).length;
        const leadText = buildShortLead(item.background);

        return `
          <article class="story-card ${isExpanded ? "is-expanded" : ""}" data-fp="${escapeHtml(fp)}">
            <div class="story-meta">
              <span class="category-badge" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</span>
              <span class="generation-badge generation-badge--edition">正刊</span>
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

  async function loadFeedsAndPhenomena() {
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

    renderStories();
  }

  async function init() {
    if (initialized) return;
    initialized = true;

    applyPreferences();
    syncNavUI();

    state.systemStatus = await fetchJsonOrNull("./system_status.json");
    renderDashboard();
    await loadFeedsAndPhenomena();
    renderDashboard();
  }

  if (els.readerToolsToggle) {
    els.readerToolsToggle.addEventListener("click", () => {
      state.readerToolsOpen = !state.readerToolsOpen;
      syncNavUI();
    });
  }

  for (const btn of els.viewButtons) {
    btn.addEventListener("click", () => {
      const nextView = btn.getAttribute("data-view");
      if (!nextView) return;
      state.view = nextView;
      syncNavUI();
      renderStories();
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
      const digestBox = e.target.closest("[data-open-url]");
      if (digestBox) {
        const url = digestBox.getAttribute("data-open-url") || "";
        if (/^https?:\/\//i.test(url)) {
          window.open(url, "_blank", "noopener,noreferrer");
        }
        return;
      }

      const phBtn = e.target.closest("[data-toggle-phenomenon]");
      if (phBtn) {
        const id = phBtn.getAttribute("data-toggle-phenomenon") || "";
        state.expandedPhenomenonId = state.expandedPhenomenonId === id ? "" : id;
        renderStories();
        return;
      }

      const timelineLink = e.target.closest("[data-open-from-timeline]");
      if (timelineLink) {
        const fp = timelineLink.getAttribute("data-open-from-timeline");
        state.view = "editions";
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

    els.storyList.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const digestBox = e.target.closest("[data-open-url]");
      if (!digestBox) return;
      e.preventDefault();
      const url = digestBox.getAttribute("data-open-url") || "";
      if (/^https?:\/\//i.test(url)) {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") {
    init();
  }
})();