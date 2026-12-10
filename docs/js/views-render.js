(() => {
  const {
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
    normalizeSources,
    getPrimaryDigestLink,
    getFilteredArticles,
    getLongTermTopics,
    getTimelineNodes,
  } = window.TonerApp;

  const RESOURCE_CREDITS = [
    {
      name: "GitHub Pages & Actions",
      role: "靜態發布與自動化排程工作流",
      url: "https://docs.github.com/pages",
      icon: "git",
    },
    {
      name: "Google Gemini API",
      role: "新聞彙整、觀點整理與脈絡歸納",
      url: "https://ai.google.dev/",
      icon: "spark",
    },
    {
      name: "各新聞媒體與公開 RSS／報導來源",
      role: "即時快訊、正刊多方觀點與原文溯源",
      url: "https://news.google.com/",
      icon: "news",
    },
    {
      name: "Noto 字型與開源 Web 規範",
      role: "繁體中文襯線／黑體排版與無障礙互動",
      url: "https://fonts.google.com/noto",
      icon: "type",
    },
  ];

  let indicatorEl = null;

  function ensureTabIndicator() {
    if (!els.navInner) return null;
    if (!indicatorEl) {
      indicatorEl = els.navInner.querySelector(".pub-tab-indicator");
      if (!indicatorEl) {
        indicatorEl = document.createElement("span");
        indicatorEl.className = "pub-tab-indicator";
        indicatorEl.setAttribute("aria-hidden", "true");
        els.navInner.appendChild(indicatorEl);
      }
    }
    return indicatorEl;
  }

  function updateTabIndicator() {
    const ind = ensureTabIndicator();
    if (!ind || !els.navInner) return;
    const activeBtn = els.viewButtons.find((btn) => btn.getAttribute("data-view") === state.view);
    if (!activeBtn) return;

    const inset = 10;
    const left = Math.max(0, activeBtn.offsetLeft + inset);
    const width = Math.max(16, activeBtn.offsetWidth - inset * 2);
    ind.style.width = `${width}px`;
    ind.style.transform = `translateX(${left}px)`;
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
    const isAbout = state.view === "about";

    for (const btn of els.viewButtons) {
      const v = btn.getAttribute("data-view");
      btn.setAttribute("aria-current", v === state.view ? "true" : "false");
    }

    for (const btn of els.catButtons) {
      const c = btn.getAttribute("data-cat");
      btn.setAttribute("aria-pressed", state.category === c ? "true" : "false");
    }

    if (els.categoryBar) {
      els.categoryBar.hidden = isAbout;
    }
    if (els.controlsWrap) {
      els.controlsWrap.hidden = isAbout;
    }

    if (els.readerToolsToggle) {
      els.readerToolsToggle.setAttribute("aria-expanded", state.readerToolsOpen ? "true" : "false");
    }
    if (els.readerToolControls) {
      els.readerToolControls.hidden = !state.readerToolsOpen;
    }

    const showPoliticsControl = state.category === "ALL" && state.view !== "timeline" && !isAbout;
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

    requestAnimationFrame(updateTabIndicator);
  }

  function computeEditionTotal(st) {
    const direct = Number(st?.edition_total_count ?? st?.total_edition_count ?? NaN);
    if (Number.isFinite(direct) && direct >= 0) {
      return direct;
    }
    const recent = Array.isArray(st?.recent_editions) ? st.recent_editions : [];
    if (recent.length > 0) {
      const fromRecent = recent.reduce((sum, e) => sum + Number(e?.edition_count || 0), 0);
      if (fromRecent > 0) return fromRecent;
    }
    return (state.articles || []).filter((item) => item && getContentType(item) === "edition").length;
  }

  function computeLast24hBreakdown() {
    const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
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
    return { edition24h, digest24h };
  }

  function computeDailyTokens(st, cycleYYMMDD) {
    const recent = Array.isArray(st?.recent_editions) ? st.recent_editions : [];
    const cycleEntries = recent.filter((e) => e && typeof e === "object" && e.date === cycleYYMMDD);
    if (cycleEntries.length > 0) {
      return cycleEntries.reduce((sum, e) => sum + Number(e.total_tokens || 0), 0);
    }
    const latestDate = st?.latest_edition?.date || "";
    if (latestDate && latestDate !== cycleYYMMDD) {
      return 0;
    }
    return Number((st?.total_usage || {}).total_tokens || 0);
  }

  function computeMonthlyTokens(st, cycleYM) {
    if (cycleYM && st?.monthly_usage && typeof st.monthly_usage === "object") {
      const directVal = Number(
        st.monthly_usage[cycleYM] ?? st.monthly_usage[cycleYM.replace("/", "-")] ?? NaN
      );
      if (Number.isFinite(directVal) && directVal >= 0) {
        return directVal;
      }
    }

    const recent = Array.isArray(st?.recent_editions) ? st.recent_editions : [];
    const monthEntries = recent.filter(
      (e) => e && typeof e === "object" && String(e.date || "").startsWith(`${cycleYM}/`)
    );
    if (monthEntries.length > 0) {
      return monthEntries.reduce((acc, e) => acc + Number(e.total_tokens || 0), 0);
    }

    const latestDate = st?.latest_edition?.date || "";
    if (latestDate && !String(latestDate).startsWith(`${cycleYM}/`)) {
      return 0;
    }
    return Number((st?.total_usage || {}).total_tokens || 0);
  }

  function renderDashboard() {
    const st = state.systemStatus;
    const resetHour = st?.daily_reset_hour ?? st?.quota_reset_hour ?? 0;
    const anchor = getResetAnchorInfo(Date.now(), resetHour);

    if (!st) {
      if (els.metricArticles) els.metricArticles.textContent = "—";
      if (els.metricArticlesNote) els.metricArticlesNote.textContent = "歷史正刊累積";
      if (els.metricModes) els.metricModes.textContent = "—";
      if (els.metricModesNote) els.metricModesNote.textContent = "近 24 小時（正刊 / 摘要）";
      if (els.metricTokens) els.metricTokens.textContent = "0 tokens";
      if (els.metricUpdated) els.metricUpdated.textContent = `本日用量 · ${anchor.resetLabel}`;
      if (els.metricMonthlyTokens) els.metricMonthlyTokens.textContent = "0 tokens";
      if (els.metricMonthlyNote) els.metricMonthlyNote.textContent = `本月用量 · ${anchor.resetLabel}`;
      return;
    }

    const latest = st.latest_edition || {};
    const editionTotal = computeEditionTotal(st);
    const { edition24h, digest24h } = computeLast24hBreakdown();
    const dailyTokens = computeDailyTokens(st, anchor.cycleYYMMDD);
    const monthlyTokens = computeMonthlyTokens(st, anchor.cycleYM);

    if (els.metricArticles) els.metricArticles.textContent = `${editionTotal} 篇`;
    if (els.metricArticlesNote) {
      els.metricArticlesNote.textContent = "歷史正刊累積";
    }
    if (els.metricModes) els.metricModes.textContent = `${edition24h} / ${digest24h}`;
    if (els.metricModesNote) {
      els.metricModesNote.textContent = "近 24 小時（正刊 / 摘要）";
    }
    if (els.metricTokens) {
      els.metricTokens.textContent = `${Number(dailyTokens || 0).toLocaleString()} tokens`;
    }
    if (els.metricUpdated) {
      const ts = st.updated_at || latest.generated_at;
      els.metricUpdated.textContent = ts
        ? `本日用量（${anchor.resetLabel}）· ${formatTime(ts)}`
        : `本日用量（${anchor.resetLabel}）`;
    }
    if (els.metricMonthlyTokens) {
      els.metricMonthlyTokens.textContent = `${Number(monthlyTokens || 0).toLocaleString()} tokens`;
    }
    if (els.metricMonthlyNote) {
      els.metricMonthlyNote.textContent = `本月用量（${anchor.cycleYM} · ${anchor.resetLabel}）`;
    }
  }

  function renderPerspectiveCard(sideObj, fallbackLabel) {
    const label = escapeHtml(sideObj?.label || fallbackLabel);
    const points = Array.isArray(sideObj?.points)
      ? sideObj.points.map((p) => String(p || "").trim()).filter(Boolean)
      : [];
    return `<div class="side-box"><span class="side-label">${label}</span><ul>${points
      .map((p) => `<li>${escapeHtml(p)}</li>`)
      .join("")}</ul></div>`;
  }

  function renderPerspectivesSection(perspectives) {
    const sideA = perspectives?.side_a || null;
    const sideB = perspectives?.side_b || null;
    const pointsA = Array.isArray(sideA?.points)
      ? sideA.points.map((p) => String(p || "").trim()).filter(Boolean)
      : [];
    const pointsB = Array.isArray(sideB?.points)
      ? sideB.points.map((p) => String(p || "").trim()).filter(Boolean)
      : [];

    const hasA = pointsA.length > 0;
    const hasB = pointsB.length > 0;

    let cardsHtml = "";
    if (hasA && hasB) {
      cardsHtml =
        renderPerspectiveCard({ ...sideA, points: pointsA }, "甲說法") +
        renderPerspectiveCard({ ...sideB, points: pointsB }, "乙說法");
    } else if (hasA && !hasB) {
      cardsHtml = renderPerspectiveCard({ ...sideA, points: pointsA }, "甲說法");
    } else if (!hasA && hasB) {
      cardsHtml = renderPerspectiveCard({ ...sideB, points: pointsB }, "乙說法");
    } else {
      cardsHtml = `<div class="side-box"><span class="side-label">${escapeHtml(
        sideA?.label || "甲說法"
      )}</span><p class="side-empty">尚無明確立場重點。</p></div>`;
    }

    return `
      <h4 class="detail-subheading">觀點整理</h4>
      <div class="perspectives-grid">
        ${cardsHtml}
      </div>
    `;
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
        ${renderPerspectivesSection(item.perspectives)}
        ${item.notice ? `<div class="notice-card"><span class="notice-title">判讀提醒</span><span>${escapeHtml(item.notice)}</span></div>` : ""}
        <div class="sources-panel">
          <span class="sources-heading">可追溯來源</span>
          ${sourcesHtml}
        </div>
      </div>
    `;
  }

  function renderResourceIcon(type) {
    if (type === "git") {
      return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M12 8.5v7"/></svg>`;
    }
    if (type === "spark") {
      return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>`;
    }
    if (type === "type") {
      return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14M12 6v13M8 19h8"/></svg>`;
    }
    return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 9h8M8 13h5"/></svg>`;
  }

  function renderAboutPage() {
    if (!els.storyList) return;

    const creditCardsHtml = RESOURCE_CREDITS.map(
      (c) => `
      <a class="credit-link-card" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">
        <span class="credit-link-main">
          <span class="credit-icon">${renderResourceIcon(c.icon)}</span>
          <span class="credit-text">
            <span class="credit-name">${escapeHtml(c.name)}</span>
            <span class="credit-role">${escapeHtml(c.role)}</span>
          </span>
        </span>
        <span class="credit-arrow" aria-hidden="true">↗</span>
      </a>`
    ).join("");

    els.storyList.innerHTML = `
      <div class="about-stack">
        <section class="about-panel">
          <h3 class="about-panel-title">本站理念</h3>
          <p>以低干擾的報刊閱讀節奏整理公共資訊，區分即時快訊摘要與正刊深度脈絡，降低情緒渲染與單一視角盲點，讓日常閱讀能回到事實本身與多方說法對照。</p>
        </section>

        <section class="about-panel">
          <h3 class="about-panel-title">技術概要</h3>
          <ul class="about-list">
            <li>採自動化排程與靜態 JSON 歸檔架構，前端以原生 HTML、拆分 CSS 與模組化 JavaScript 渲染，無需重型框架即可快速載入。</li>
            <li>整合即時快訊、正刊長文、長期公共議題與由下而上大事記時間軸，並支援低彩度紙本／深色夜讀主題與字體字級調整。</li>
          </ul>
        </section>

        <section class="about-panel">
          <h3 class="about-panel-title">溯源與足跡保存</h3>
          <ul class="about-list">
            <li>正刊報導保留可追溯來源清單與發布時間紀錄，摘要卡片則直接對應原始媒體連結，方便讀者回查原始報導。</li>
            <li>透過分期歸檔與時間軸節點保存事件演變足跡，讓重要政策、產業動態與公共議題能跨日、跨月回看。</li>
          </ul>
        </section>

        <section class="about-panel">
          <h3 class="about-panel-title">資源感謝</h3>
          <p>感謝所有公開新聞媒體、原始報導作者與開源基礎設施提供的資訊與技術支持，使本刊得以持續彙整與保存公共紀錄。</p>
          <div class="credits-grid">
            ${creditCardsHtml}
          </div>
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
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有可載入的正刊時間節點。</div>`;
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
          : `完整顯示 ${visible.length} 個正刊節點`;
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

        const tierClass =
          node.scoreBase >= 9 ? "chronicle-item--tier-lg chronicle-item--prominent" : "chronicle-item--tier-md";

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

  function renderLongTermTopics() {
    if (!els.storyList) return;
    const topics = getLongTermTopics();
    if (!topics.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前尚無符合條件的議題追蹤紀錄。</div>`;
      return;
    }

    els.storyList.innerHTML = topics
      .map((topic, idx) => {
        const id = String(topic.id || `topic-${idx}`);
        const cat = getCategory(topic);
        const tag = String(topic.tag || "").trim();
        const title = topic.issue_title || topic.title || "未命名議題";
        const summary = topic.summary || topic.latest_observation || "";
        const reportCount = Number(topic.report_count ?? topic.hit_count ?? 1);
        const isExpanded = state.expandedTopicId === id;
        const sources = normalizeSources(topic);
        const recentTitles = Array.isArray(topic.recent_titles)
          ? topic.recent_titles.map((t) => String(t || "").trim()).filter(Boolean)
          : [];
        const sourceNames = Array.isArray(topic.sources)
          ? topic.sources.map((s) => String(s || "").trim()).filter(Boolean)
          : [];

        return `
          <article class="story-card ${isExpanded ? "is-expanded" : ""}" data-topic-id="${escapeHtml(id)}">
            <div class="story-meta">
              <span class="category-badge" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</span>
              ${tag ? `<span class="topic-kw-chip"># ${escapeHtml(tag)}</span>` : ""}
              <span class="tracking-badge">整合 ${reportCount} 則報導</span>
              <time class="story-time">${escapeHtml(formatTime(topic.updated_at || topic.created_at))}</time>
            </div>
            <h3 class="story-title">${escapeHtml(title)}</h3>
            ${summary ? `<p class="story-lead">${escapeHtml(summary)}</p>` : ""}
            ${
              isExpanded
                ? `
              <div class="story-expanded-body">
                ${summary ? `<p class="story-background">${escapeHtml(summary)}</p>` : ""}
                ${
                  sourceNames.length
                    ? `<div class="topic-keywords">${sourceNames.map((s) => `<span class="topic-kw-chip">${escapeHtml(s)}</span>`).join("")}</div>`
                    : ""
                }
                <div class="sources-panel">
                  <span class="sources-heading">相關報導脈絡</span>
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
                      : recentTitles.length
                        ? `<ul class="source-timeline">${recentTitles
                            .map((t) => `<li><span class="source-tag">報導</span><span>${escapeHtml(t)}</span></li>`)
                            .join("")}</ul>`
                        : `<p class="muted">尚無相關報導明細。</p>`
                  }
                </div>
              </div>
            `
                : ""
            }
            <div class="story-footer">
              <button type="button" class="further-reading-btn" data-toggle-topic="${escapeHtml(id)}" aria-expanded="${isExpanded ? "true" : "false"}">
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

    if (state.view === "about") {
      renderAboutPage();
      return;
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
                  ? `<div class="digest-source-box" role="button" tabindex="0" data-open-url="${escapeHtml(srcLink.url)}" aria-label="${escapeHtml(srcLink.publisher)}：${escapeHtml(srcLink.title)}"><span class="digest-source-title">${escapeHtml(srcLink.title)}</span><div class="digest-source-meta"><span class="digest-source-publisher">${escapeHtml(srcLink.publisher)}</span><span class="digest-source-arrow" aria-hidden="true">↗</span></div></div>`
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

  window.TonerApp = window.TonerApp || {};
  Object.assign(window.TonerApp, {
    applyPreferences,
    syncNavUI,
    updateTabIndicator,
    renderDashboard,
    renderStories,
  });
})();