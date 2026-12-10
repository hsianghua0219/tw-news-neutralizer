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
    normalizeSources,
    getPrimaryDigestLink,
    getFilteredArticles,
    getLongTermTopics,
    getTimelineNodes,
  } = window.TonerApp;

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

    requestAnimationFrame(updateTabIndicator);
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

        const catText =
          node.nodeType === "short_term"
            ? `[短期現象] ${node.category}`
            : node.category;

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
            <span class="chronicle-cat">${escapeHtml(catText)}</span>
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