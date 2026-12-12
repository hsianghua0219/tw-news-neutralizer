(() => {
  const {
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
    normalizeSources,
    parseTopicPerspectives,
    getDigestLink,
    getRelatedNewsLinks,
    findGeneratedEdition,
    getFilteredArticles,
    getLongTermTopics,
    getTimelineNodes,
  } = window.TonerApp;

  const TECH_PIPELINE_STEPS = [
    "RSS / Bing 檢索",
    "篩選去重",
    "AI 整理",
    "靜態 JSON 歸檔（GitHub Actions / Pages）",
    "前端閱讀器",
  ];

  const MEDIA_RSS_LIST = [
    { name: "中央通訊社（CNA）", url: "https://www.cna.com.tw/about/rss.aspx" },
    { name: "公視新聞網（PTS）", url: "https://news.pts.org.tw/xml/newsfeed.xml" },
    { name: "環境資訊中心", url: "https://e-info.org.tw/rss/all.xml" },
    { name: "上下游（News&Market）", url: "https://www.newsmarket.com.tw/feed/" },
    { name: "中央廣播電臺（Rti）", url: "https://www.rti.org.tw/rss/news" },
  ];

  const RESOURCE_CREDITS = [
    { name: "Bing API / 檢索工具", role: "新聞線索檢索", url: "https://www.bing.com/" },
    { name: "Google Gemini API", role: "摘要與觀點整理", url: "https://ai.google.dev/" },
    { name: "GitHub Actions / Pages", role: "排程與靜態發布", url: "https://docs.github.com/pages" },
    { name: "原始媒體 RSS 與開源工具", role: "來源訂閱與 Noto 字型排版", url: "https://fonts.google.com/noto" },
  ];

  let indicatorEl = null;

  function hashTag(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function getComfortTagStyle(tagText) {
    const h = hashTag(tagText) % 360;
    const satBucket = hashTag(`${tagText}:s`) % 13;
    const lumBucket = hashTag(`${tagText}:l`) % 5;

    if (state.theme === "dark") {
      const s = 20 + satBucket;
      const bgL = 18 + lumBucket;
      const fgL = 77 + lumBucket * 2;
      const bdL = 29 + lumBucket;
      return `--tag-bg:hsl(${h} ${s}% ${bgL}%);--tag-fg:hsl(${h} ${s + 4}% ${fgL}%);--tag-bd:hsl(${h} ${s}% ${bdL}%);`;
    }

    const s = 24 + satBucket;
    const bgL = 89 + Math.min(4, lumBucket);
    const fgL = 25 + lumBucket * 2;
    const bdL = 77 + Math.min(4, lumBucket);
    return `--tag-bg:hsl(${h} ${s}% ${bgL}%);--tag-fg:hsl(${h} ${s + 5}% ${fgL}%);--tag-bd:hsl(${h} ${s}% ${bdL}%);`;
  }

  function renderArticleTagBadges(item) {
    const tags = getTags(item);
    const labels = tags.length ? tags : [getCategory(item)];
    return labels
      .map(
        (t) =>
          `<span class="badge tag-badge" style="${escapeHtml(getComfortTagStyle(t))}">${escapeHtml(t)}</span>`
      )
      .join("");
  }

  function renderTopicKeywords(tags) {
    if (!tags.length) return "";
    return `<div class="tag-row">${tags.map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join("")}</div>`;
  }

  function updateTabIndicator() {
    if (!els.navInner) return;
    if (!indicatorEl) {
      indicatorEl = els.navInner.querySelector(".pub-tab-indicator") || document.createElement("span");
      indicatorEl.className = "pub-tab-indicator";
      indicatorEl.setAttribute("aria-hidden", "true");
      if (!indicatorEl.parentElement) els.navInner.appendChild(indicatorEl);
    }
    const activeBtn = els.viewButtons.find((btn) => btn.getAttribute("data-view") === state.view);
    if (!activeBtn) return;
    const left = Math.max(0, activeBtn.offsetLeft + 10);
    const width = Math.max(16, activeBtn.offsetWidth - 20);
    indicatorEl.style.width = `${width}px`;
    indicatorEl.style.transform = `translateX(${left}px)`;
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

    saveStoredPrefs({ theme: state.theme, font: state.font, textSize: state.textSize });
    if (state.view === "live" || state.view === "editions") {
      renderStories();
    }
  }

  function syncNavUI() {
    const isAbout = state.view === "about";

    for (const btn of els.viewButtons) {
      btn.setAttribute("aria-current", btn.getAttribute("data-view") === state.view ? "true" : "false");
    }
    for (const btn of els.catButtons) {
      const cat = String(btn.getAttribute("data-cat") || "").trim();
      const enabled = isCategoryEnabled(cat);
      btn.setAttribute("aria-pressed", enabled ? "true" : "false");
      btn.classList.toggle("is-active", enabled);
    }

    if (els.categoryBar) els.categoryBar.hidden = isAbout;
    if (els.controlsWrap) els.controlsWrap.hidden = isAbout;
    if (els.zoomBar) els.zoomBar.hidden = state.view !== "timeline";

    for (const btn of els.zoomButtons) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-zoom") === state.timelineZoom ? "true" : "false");
    }

    requestAnimationFrame(updateTabIndicator);
  }

  function renderExternalLinkHtml(url, publisher) {
    if (!isSafeHttpUrl(url)) return "";
    const label = `訪問${String(publisher || "原站").trim()}閱讀全文 ↗`;
    return `<a class="visit-source-btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
  }

  function renderRelatedReportRow(entry) {
    const href = isSafeHttpUrl(entry.url) ? entry.url : "";
    const publisher = String(entry.source || "新聞來源").trim();
    const headline = String(entry.title || href || "查看報導").trim();

    const innerHtml = `
      <span class="related-report-pub">${escapeHtml(publisher)}</span>
      <span class="related-report-title">${escapeHtml(headline)}</span>
    `;

    if (href) {
      return `
        <a class="related-report-item" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(`${publisher}：${headline}`)}">
          ${innerHtml}
        </a>
      `;
    }

    return `
      <div class="related-report-item is-unlinked" title="${escapeHtml(`${publisher}：${headline}`)}">
        ${innerHtml}
      </div>
    `;
  }

  function renderTopicGeneratedEditionLink(edition) {
    if (!edition || !edition.fp) return "";
    return `
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${escapeHtml(edition.fp)}" data-open-edition-fp="${escapeHtml(edition.fp)}" title="${escapeHtml(edition.title)}">
          <span class="topic-edition-badge">原始報導</span>
          <span class="topic-edition-title">${escapeHtml(edition.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">→</span>
        </a>
      </div>
    `;
  }

  function formatMb(mbVal) {
    const num = Number(mbVal);
    if (!Number.isFinite(num) || num < 0) return "—";
    if (num >= 1024) return `${(num / 1024).toFixed(2)} GB`;
    return `${num.toFixed(1)} MB`;
  }

  function ensureStorageBarElements() {
    if (!els.metricMonthlyNote || !els.metricMonthlyNote.parentElement) return null;
    let wrap = document.getElementById("repo-storage-summary");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "repo-storage-summary";
      wrap.className = "repo-storage-box";
      wrap.innerHTML = `
        <div class="repo-storage-head">
          <span class="repo-storage-label">儲存庫空間</span>
          <span class="repo-storage-text" id="repo-storage-text">—</span>
        </div>
        <div class="repo-storage-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="repo-storage-track">
          <div class="repo-storage-fill" id="repo-storage-fill" style="width: 0%;"></div>
        </div>
        <div class="repo-storage-meta" id="repo-storage-meta">最近更新・保留範圍・配額狀態</div>
      `;
      els.metricMonthlyNote.parentElement.appendChild(wrap);
    }
    return {
      textEl: document.getElementById("repo-storage-text"),
      trackEl: document.getElementById("repo-storage-track"),
      fillEl: document.getElementById("repo-storage-fill"),
      metaEl: document.getElementById("repo-storage-meta"),
    };
  }

  function renderDashboard() {
    const st = state.systemStatus;
    const anchor = getResetAnchorInfo(Date.now(), st?.daily_reset_hour ?? st?.quota_reset_hour ?? 0);
    const storageUi = ensureStorageBarElements();

    if (!st) {
      if (els.metricArticles) els.metricArticles.textContent = "—";
      if (els.metricModes) els.metricModes.textContent = "—";
      if (els.metricTokens) els.metricTokens.textContent = "0 tokens";
      if (els.metricUpdated) els.metricUpdated.textContent = `本日用量 · ${anchor.resetLabel}`;
      if (els.metricMonthlyTokens) els.metricMonthlyTokens.textContent = "0 tokens";
      if (els.metricMonthlyNote) els.metricMonthlyNote.textContent = `本月用量 · ${anchor.resetLabel}`;
      if (storageUi) {
        storageUi.textEl.textContent = "已使用 — / 剩餘 —";
        storageUi.fillEl.style.width = "0%";
        storageUi.trackEl.setAttribute("aria-valuenow", "0");
        storageUi.metaEl.textContent = "最近更新：— · 歸檔依靜態儲存上限保留 · 配額達標時停更並保留既有歸檔";
      }
      return;
    }

    const latest = st.latest_edition || {};
    const editionTotal = Number.isFinite(Number(st.edition_total_count))
      ? Number(st.edition_total_count)
      : (state.articles || []).filter((item) => item && getContentType(item) === "edition").length;

    const cutoffMs = Date.now() - 86400000;
    let edition24h = 0;
    let digest24h = 0;
    for (const item of state.articles || []) {
      if (!item) continue;
      const ts = new Date(item.published_at || "").getTime();
      if (!Number.isFinite(ts) || ts >= cutoffMs) {
        if (getContentType(item) === "edition") edition24h += 1;
        else digest24h += 1;
      }
    }

    const recent = Array.isArray(st.recent_editions) ? st.recent_editions : [];
    const cycleEntries = recent.filter((e) => e && e.date === anchor.cycleYYMMDD);
    const dailyTokens = cycleEntries.length
      ? cycleEntries.reduce((sum, e) => sum + Number(e.total_tokens || 0), 0)
      : st.latest_edition?.date && st.latest_edition.date !== anchor.cycleYYMMDD
        ? 0
        : Number(st.total_usage?.total_tokens || 0);

    const monthEntries = recent.filter((e) => e && String(e.date || "").startsWith(`${anchor.cycleYM}/`));
    const monthlyTokens =
      st.monthly_usage && typeof st.monthly_usage === "object" && Number.isFinite(Number(st.monthly_usage[anchor.cycleYM]))
        ? Number(st.monthly_usage[anchor.cycleYM])
        : monthEntries.length
          ? monthEntries.reduce((acc, e) => acc + Number(e.total_tokens || 0), 0)
          : st.latest_edition?.date && !String(st.latest_edition.date).startsWith(`${anchor.cycleYM}/`)
            ? 0
            : Number(st.total_usage?.total_tokens || 0);

    if (els.metricArticles) els.metricArticles.textContent = `${editionTotal} 篇`;
    if (els.metricModes) els.metricModes.textContent = `${edition24h} / ${digest24h}`;
    if (els.metricTokens) els.metricTokens.textContent = `${Number(dailyTokens || 0).toLocaleString()} tokens`;
    if (els.metricUpdated) {
      const ts = st.updated_at || latest.generated_at;
      els.metricUpdated.textContent = ts
        ? `本日用量（${anchor.resetLabel}）· ${formatTime(ts)}`
        : `本日用量（${anchor.resetLabel}）`;
    }
    if (els.metricMonthlyTokens) els.metricMonthlyTokens.textContent = `${Number(monthlyTokens || 0).toLocaleString()} tokens`;
    if (els.metricMonthlyNote) els.metricMonthlyNote.textContent = `本月用量（${anchor.cycleYM} · ${anchor.resetLabel}）`;

    if (storageUi) {
      const storage = st.storage || {};
      const usedMb = Number(storage.used_mb ?? st.repo_used_mb ?? 0);
      const totalMb = Number(storage.quota_mb ?? storage.total_mb ?? st.repo_quota_mb ?? 1024);
      const safeTotal = Number.isFinite(totalMb) && totalMb > 0 ? totalMb : 1024;
      const safeUsed = Number.isFinite(usedMb) && usedMb >= 0 ? Math.min(safeTotal, usedMb) : 0;
      const remainingMb = Math.max(0, safeTotal - safeUsed);
      const pct = Math.min(100, Math.max(0, (safeUsed / safeTotal) * 100));

      storageUi.textEl.textContent = `已使用 ${formatMb(safeUsed)}（${pct.toFixed(1)}%）／ 剩餘 ${formatMb(remainingMb)}`;
      storageUi.fillEl.style.width = `${pct.toFixed(1)}%`;
      storageUi.trackEl.setAttribute("aria-valuenow", pct.toFixed(1));

      const updatedStr = formatTime(st.updated_at || latest.generated_at) || "—";
      const retentionStr = String(storage.retention_policy || st.retention_policy || "滾動歸檔").trim();
      const quotaStatusStr = String(st.quota_status || "正常 · 達上限時停更並保留既有歸檔").trim();
      storageUi.metaEl.textContent = `最近更新：${updatedStr} · 保留：${retentionStr} · 配額：${quotaStatusStr}`;
    }
  }

  function renderPerspectiveCard(sideObj, fallbackLabel) {
    const label = escapeHtml(sideObj?.label || fallbackLabel);
    const points = Array.isArray(sideObj?.points)
      ? sideObj.points.map((p) => String(p || "").trim()).filter(Boolean)
      : [];
    const body = points.length
      ? `<ul>${points.map((p) => `<li>${formatParagraphsHtml(p, "side-point-para") || escapeHtml(p)}</li>`).join("")}</ul>`
      : `<p class="side-empty">尚無明確立場重點。</p>`;
    return `<div class="side-box"><span class="side-label">${label}</span>${body}</div>`;
  }

  function renderExpandedBody(item) {
    const sources = normalizeSources(item);
    const persp = item.perspectives || {};
    const hasA = Array.isArray(persp.side_a?.points) && persp.side_a.points.some((p) => String(p || "").trim());
    const hasB = Array.isArray(persp.side_b?.points) && persp.side_b.points.some((p) => String(p || "").trim());

    let perspHtml = "";
    if (hasA && hasB) {
      perspHtml = renderPerspectiveCard(persp.side_a, "甲說法") + renderPerspectiveCard(persp.side_b, "乙說法");
    } else if (hasA) {
      perspHtml = renderPerspectiveCard(persp.side_a, "甲說法");
    } else if (hasB) {
      perspHtml = renderPerspectiveCard(persp.side_b, "乙說法");
    }

    const sourcesHtml = sources.length
      ? `<div class="related-report-list">${sources.map((s) => renderRelatedReportRow(s)).join("")}</div>`
      : `<p class="muted">此篇暫無相關報導。</p>`;

    const bgHtml = formatParagraphsHtml(item.background, "story-paragraph");
    const noticeHtml = formatParagraphsHtml(item.notice, "notice-paragraph");

    return `
      <div class="story-expanded-body">
        ${bgHtml ? `<div class="story-background">${bgHtml}</div>` : ""}
        ${perspHtml ? `<h4 class="detail-subheading">觀點整理</h4><div class="perspectives-grid">${perspHtml}</div>` : ""}
        ${noticeHtml ? `<div class="notice-card"><span class="notice-title">判讀提醒</span>${noticeHtml}</div>` : ""}
        <div class="sources-panel">
          <span class="sources-heading">相關報導</span>
          ${sourcesHtml}
        </div>
      </div>
    `;
  }

  function renderAboutPage() {
    if (!els.storyList) return;

    const pipelineHtml = TECH_PIPELINE_STEPS.map(
      (step, idx) =>
        `<span class="pipeline-step">${escapeHtml(step)}</span>${
          idx < TECH_PIPELINE_STEPS.length - 1 ? `<span class="pipeline-arrow" aria-hidden="true">→</span>` : ""
        }`
    ).join("");

    const rssListHtml = MEDIA_RSS_LIST.map(
      (m) => `
      <li class="rss-list-item">
        <span class="rss-media-name">${escapeHtml(m.name)}</span>
        <a class="rss-media-link" href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(m.url)}</a>
      </li>`
    ).join("");

    const creditCardsHtml = RESOURCE_CREDITS.map(
      (c) => `
      <a class="credit-link-card" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">
        <span>
          <strong class="credit-name">${escapeHtml(c.name)}</strong>
          <span class="credit-role">${escapeHtml(c.role)}</span>
        </span>
        <span aria-hidden="true">↗</span>
      </a>`
    ).join("");

    els.storyList.innerHTML = `
      <div class="about-stack">
        <section class="panel-card">
          <h3 class="panel-title">理念與原則</h3>
          <ul class="about-list">
            <li><strong>低干擾閱讀：</strong>少雜訊、少情緒渲染，專注事實與脈絡。</li>
            <li><strong>多方對照：</strong>呈現不同立場，不替讀者下定論。</li>
            <li><strong>可溯源留痕：</strong>保留來源與時間，讓資訊可回看。</li>
            <li><strong>界線透明：</strong>整理摘要不等於原文全文或人工採訪。</li>
          </ul>
        </section>

        <section class="panel-card">
          <h3 class="panel-title">技術流程與邊界</h3>
          <div class="pipeline-flow" role="list" aria-label="技術流程">${pipelineHtml}</div>
          <p class="about-boundary"><strong>邊界：</strong>排程更新非即時直播；摘要僅供脈絡參考，詳情以原站為準；歸檔受儲存容量與保留規則限制。</p>
        </section>

        <section class="panel-card">
          <h3 class="panel-title">感謝與工具</h3>
          <div class="credits-grid">${creditCardsHtml}</div>
        </section>

        <section class="panel-card">
          <h3 class="panel-title">原始媒體 RSS 清單</h3>
          <ul class="rss-list">${rssListHtml}</ul>
        </section>
      </div>
    `;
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
    const wdLabel = WEEKDAY_LABELS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] || "";

    if (zoom === "year") return { key: `${y}`, label: `${y} 年`, level: "year" };
    if (zoom === "month") return { key: `${y}-${m}`, label: `${y} 年 ${String(m).padStart(2, "0")} 月`, level: "month" };
    if (zoom === "week") {
      const weekNum = Math.ceil((day + new Date(Date.UTC(y, m - 1, 1)).getUTCDay()) / 7);
      return { key: `${y}-${m}-W${weekNum}`, label: `${y} 年 ${String(m).padStart(2, "0")} 月 第 ${weekNum} 週`, level: "week" };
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
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有可載入的多源彙整節點。</div>`;
      if (els.zoomHint) els.zoomHint.textContent = "";
      return;
    }

    const total = nodes.length;
    const keepThreshold = state.timelineZoom === "year" ? 9 : state.timelineZoom === "month" ? 7 : state.timelineZoom === "week" ? 5 : 0;
    const visible = nodes.filter((n, idx) => idx === 0 || idx === total - 1 || n.scoreBase >= keepThreshold);

    if (els.zoomHint) {
      const omitted = total - visible.length;
      els.zoomHint.textContent = omitted > 0
        ? `顯示 ${visible.length} / ${total} 個節點（此級距省略 ${omitted} 個節點）`
        : `完整顯示 ${visible.length} 個多源彙整節點`;
    }

    const oldest = nodes[total - 1];
    const originStamp = oldest?.timestamp
      ? formatFullEditionDate(
          new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "2-digit", month: "2-digit", day: "2-digit" })
            .format(new Date(oldest.timestamp))
            .replace(/-/g, "/")
        )
      : formatFullEditionDate(state.editionDateYYMMDD || getTaipeiTodayYYMMDD());

    let prevStampKey = "";
    const bodyHtml = visible
      .map((node) => {
        const stamp = getDateStampInfo(node.timestamp, state.timelineZoom);
        const stampHtml = stamp.key !== prevStampKey
          ? ((prevStampKey = stamp.key), `<div class="chronicle-stamp chronicle-stamp--${stamp.level}" role="heading" aria-level="3">${escapeHtml(stamp.label)}</div>`)
          : "";
        const tierClass = node.scoreBase >= 9 ? "chronicle-item--tier-lg chronicle-item--prominent" : "chronicle-item--tier-md";
        return `
          ${stampHtml}
          <div class="chronicle-item ${tierClass}">
            <span class="chronicle-time">${escapeHtml(formatTime(node.timestamp))}</span>
            <span class="chronicle-cat">${escapeHtml(node.category)}</span>
            <button type="button" class="chronicle-link" data-open-from-timeline="${escapeHtml(node.id)}">${escapeHtml(node.title)}</button>
          </div>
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

  function buildTopicExternalSourceEntries(topic) {
    const objectSources = normalizeSources(topic);
    if (objectSources.length) return objectSources;

    const recentTitles = Array.isArray(topic.recent_titles)
      ? topic.recent_titles.map((t) => String(t || "").trim()).filter(Boolean)
      : [];
    const sourceNames = Array.isArray(topic.sources)
      ? topic.sources.map((s) => String(s || "").trim()).filter(Boolean)
      : [];

    return recentTitles.map((t, i) => ({
      source: sourceNames[i] || sourceNames[0] || "媒體來源",
      title: t,
      url: "",
      publishedAt: "",
    }));
  }

  function renderTopicPerspectivesList(perspectives) {
    if (!perspectives.length) return "";
    return `
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">各方立場與觀點</h4>
        <div class="topic-perspectives-list">
          ${perspectives
            .map(
              (p) => `
            <div class="topic-perspective-row">
              <div class="topic-perspective-actor">${escapeHtml(p.actor)}</div>
              ${p.content ? `<div class="topic-perspective-content">${formatParagraphsHtml(p.content, "topic-para")}</div>` : ""}
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function renderLongTermTopics() {
    if (!els.storyList) return;
    const topics = getLongTermTopics();
    if (!topics.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前尚無符合條件的議題追蹤紀錄。</div>`;
      return;
    }

    const cardsHtml = topics
      .map((topic, idx) => {
        const id = String(topic.id || `topic-${idx}`);
        const title = topic.issue_title || topic.title || "未命名議題";
        const reportCount = Number(topic.report_count ?? topic.hit_count ?? 1);
        const isSelected = state.expandedTopicId === id;
        const cat = getCategory(topic);
        const tag = String(topic.tag || "").trim();

        return `
          <button
            type="button"
            class="poker-topic-card ${isSelected ? "is-selected" : ""}"
            data-toggle-topic="${escapeHtml(id)}"
            aria-expanded="${isSelected ? "true" : "false"}"
          >
            <div class="poker-top">
              <span class="poker-cat">${escapeHtml(cat)}</span>
              ${tag ? `<span class="poker-tag">${escapeHtml(tag)}</span>` : ""}
            </div>
            <div class="poker-title">${escapeHtml(title)}</div>
            <div class="poker-foot">
              <span>${reportCount} 則</span>
              <span>${isSelected ? "收合" : "展開"}</span>
            </div>
          </button>
        `;
      })
      .join("");

    const selectedTopic = topics.find((t, idx) => String(t.id || `topic-${idx}`) === state.expandedTopicId);
    let expandedPanelHtml = "";

    if (selectedTopic) {
      const tags = getTags(selectedTopic);
      const title = selectedTopic.issue_title || selectedTopic.title || "未命名議題";
      const contextText = selectedTopic.summary || selectedTopic.context || selectedTopic.latest_observation || "";
      const reportCount = Number(selectedTopic.report_count ?? selectedTopic.hit_count ?? 1);
      const generatedEdition = findGeneratedEdition(selectedTopic);
      const sourceEntries = buildTopicExternalSourceEntries(selectedTopic);
      const perspectives = parseTopicPerspectives(selectedTopic.perspectives);

      const sourceItemsHtml = sourceEntries.length
        ? `<div class="related-report-list">${sourceEntries.map((entry) => renderRelatedReportRow(entry)).join("")}</div>`
        : `<p class="muted">尚無相關報導。</p>`;

      expandedPanelHtml = `
        <article class="story-card topic-dossier-card is-expanded" data-topic-panel="${escapeHtml(state.expandedTopicId)}">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">議題檔案</span>
            <span class="badge">整合 ${reportCount} 則報導</span>
            <time class="story-time">${escapeHtml(formatTime(selectedTopic.updated_at || selectedTopic.created_at))}</time>
          </div>
          <h3 class="story-title topic-dossier-title">${escapeHtml(title)}</h3>
          ${renderTopicKeywords(tags)}
          ${contextText ? `<div class="story-background">${formatParagraphsHtml(contextText, "story-paragraph")}</div>` : ""}
          ${renderTopicGeneratedEditionLink(generatedEdition)}
          <div class="story-expanded-body topic-expanded-body">
            ${renderTopicPerspectivesList(perspectives)}
            <div class="sources-panel">
              <span class="sources-heading">相關報導（${sourceEntries.length}）</span>
              ${sourceItemsHtml}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${escapeHtml(state.expandedTopicId)}" aria-expanded="true">
              <span>收合</span>
            </button>
          </div>
        </article>
      `;
    }

    els.storyList.innerHTML = `
      <div class="poker-topic-grid" role="list" aria-label="議題迷你牌組">
        ${cardsHtml}
      </div>
      ${expandedPanelHtml}
    `;
  }

  function renderDigestRelatedLinks(item) {
    const related = getRelatedNewsLinks(item);
    if (!related.length) return "";
    const rowsHtml = related
      .slice(0, 3)
      .map((r) =>
        renderRelatedReportRow({
          source: r.source || "相關媒體",
          title: r.title,
          url: r.url,
        })
      )
      .join("");
    return `<div class="related-report-list related-report-list--digest" aria-label="相關報導">${rowsHtml}</div>`;
  }

  function renderTwoLineDigestRow(item, fp) {
    const tagBadgesHtml = renderArticleTagBadges(item);
    const title = item.title || "未命名選讀";
    const isHighlighted = state.highlightedFp === fp;

    return `
      <div class="list-two-line list-two-line--digest ${isHighlighted ? "is-swipe-highlight" : ""}" data-fp="${escapeHtml(fp)}">
        <button type="button" class="two-line-trigger" data-list-open="${escapeHtml(fp)}">
          <div class="two-line-info">
            ${tagBadgesHtml}
            <span class="badge">選讀</span>
            <time class="story-time">${escapeHtml(formatTime(item.published_at))}</time>
          </div>
          <div class="two-line-title two-line-title--digest">${escapeHtml(title)}</div>
        </button>
      </div>
    `;
  }

  function renderTwoLineEditionRow(item, fp) {
    const tagBadgesHtml = renderArticleTagBadges(item);
    const srcCount = normalizeSources(item).length;
    const title = item.title || "未命名多源彙整";
    const isHighlighted = state.highlightedFp === fp;

    return `
      <div class="list-two-line list-two-line--edition ${isHighlighted ? "is-swipe-highlight" : ""}" data-fp="${escapeHtml(fp)}">
        <button type="button" class="two-line-trigger" data-list-open="${escapeHtml(fp)}">
          <div class="two-line-info">
            ${tagBadgesHtml}
            <span class="badge badge--strong">多源彙整</span>
            <time class="story-time">${escapeHtml(formatTime(item.published_at))}</time>
            <span class="story-source-count">${srcCount} 則來源</span>
          </div>
          <div class="two-line-title two-line-title--edition">${escapeHtml(title)}</div>
        </button>
      </div>
    `;
  }

  function renderExpandedActiveCard(item, fp) {
    const ctype = getContentType(item);
    const tagBadgesHtml = renderArticleTagBadges(item);

    if (ctype === "digest") {
      const digestText = item.background || item.digest || item.summary || "";
      const link = getDigestLink(item);
      const relatedHtml = renderDigestRelatedLinks(item);
      const digestParasHtml = formatParagraphsHtml(digestText, "story-paragraph");

      return `
        <article class="story-card list-active-card" data-fp="${escapeHtml(fp)}">
          <div class="story-meta">
            ${tagBadgesHtml}
            <span class="badge">選讀</span>
            <time class="story-time">${escapeHtml(formatTime(item.published_at))}</time>
          </div>
          <button type="button" class="title-collapse-btn" data-list-collapse="${escapeHtml(fp)}" title="點擊收合">
            <h3 class="story-title story-title--digest">${escapeHtml(item.title || "未命名選讀")}</h3>
          </button>
          ${digestParasHtml ? `<div class="story-lead">${digestParasHtml}</div>` : ""}
          ${
            link || relatedHtml
              ? `
            <div class="story-footer story-footer--digest">
              ${link ? renderExternalLinkHtml(link.url, link.publisher) : ""}
              ${relatedHtml}
            </div>
          `
              : ""
          }
        </article>
      `;
    }

    const isFull = state.editionDetailExpanded && state.activeItemFp === fp;
    const detailSource = isFull && state.detailCache.has(fp) ? state.detailCache.get(fp) : item;
    const srcCount = normalizeSources(detailSource).length;
    const leadText = buildShortLead(item.background);

    return `
      <article class="story-card list-active-card ${isFull ? "is-expanded" : ""}" data-fp="${escapeHtml(fp)}">
        <div class="story-meta">
          ${tagBadgesHtml}
          <span class="badge badge--strong">多源彙整</span>
          <time class="story-time">${escapeHtml(formatTime(item.published_at))}</time>
          <span class="story-source-count">${srcCount} 則來源</span>
        </div>
        <button type="button" class="title-collapse-btn" data-list-collapse="${escapeHtml(fp)}" title="點擊收合">
          <h3 class="story-title story-title--edition">${escapeHtml(item.title || "未命名多源彙整")}</h3>
        </button>
        ${!isFull && leadText ? `<p class="story-lead">${escapeHtml(leadText)}</p>` : ""}
        ${isFull ? renderExpandedBody(detailSource) : ""}
        <div class="story-footer">
          <button type="button" class="action-btn" data-edition-expand="${escapeHtml(fp)}" aria-expanded="${isFull ? "true" : "false"}">
            <span>${isFull ? "收合" : "展開"}</span>
          </button>
        </div>
      </article>
    `;
  }

  function renderStories() {
    if (!els.storyList) return;

    if (els.editionHeading) els.editionHeading.textContent = VIEW_LABELS[state.view] || "即時";
    if (els.editionDate) {
      els.editionDate.textContent = state.editionDateYYMMDD
        ? formatFullEditionDate(state.editionDateYYMMDD)
        : formatFullEditionDate(getTaipeiTodayYYMMDD());
    }

    if (state.view === "about") return renderAboutPage();
    if (state.view === "timeline") return renderChronicleTimeline();
    if (state.view === "topics") return renderLongTermTopics();

    const list = getFilteredArticles();
    if (!list.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有符合的報導。</div>`;
      return;
    }

    els.storyList.innerHTML = list
      .map((item, idx) => {
        const fp = String(item.fp || `item-${idx}`);
        if (state.activeItemFp === fp) {
          return renderExpandedActiveCard(item, fp);
        }
        return getContentType(item) === "edition"
          ? renderTwoLineEditionRow(item, fp)
          : renderTwoLineDigestRow(item, fp);
      })
      .join("");
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    applyPreferences,
    syncNavUI,
    updateTabIndicator,
    renderDashboard,
    renderStories,
  });
})();