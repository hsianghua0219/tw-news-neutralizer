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
    getSoftToneClass,
    getTags,
    getContentType,
    buildShortLead,
    formatTime,
    formatFullEditionDate,
    getTaipeiTodayYYMMDD,
    getResetAnchorInfo,
    normalizeSourceUrlKey,
    articleMatchesFp,
    normalizeSources,
    normalizeStructuredPerspectives,
    parseTopicPerspectives,
    getDigestLink,
    getRelatedNewsLinks,
    findGeneratedEdition,
    getFilteredArticles,
    getLongTermTopics,
    getTimelineNodes,
    getFilteredEmergencyAlerts,
    getIntroFocusItems,
    normalizeSafeArticleFile,
    getSiteConfig,
    getSiteBrand,
    getSiteTimezone,
    getCoreRssPublishers,
    resolvePublisherInfo,
    resolvePublisherDisplayName,
  } = window.TonerApp;

  const DEFAULT_STORAGE_CAP_MB = 1024;

  const TECH_PIPELINE_STEPS = [
    "RSS / Search Ingestion",
    "Deduplication & Routing",
    "AI Neutralization",
    "Branch / Local Archive",
    "Static Reader",
  ];

  const RESOURCE_CREDITS = [
    { name: "Bing / Google News RSS", role: "Public news discovery", url: "https://www.bing.com/", anchorTarget: "" },
    { name: "Gemini API", role: "Neutral summarization & perspectives", url: "https://ai.google.dev/", anchorTarget: "" },
    { name: "Open-Meteo", role: "Optional regional weather forecast", url: "https://open-meteo.com/", anchorTarget: "" },
    { name: "Public Newsrooms", role: "Jump to configured RSS sources", url: "#about-media-rss-section", anchorTarget: "about-media-rss-section" },
  ];

  let indicatorEl = null;
  let scrollSentinelObserver = null;
  let cardViewportObserver = null;
  let focusViewportObserver = null;
  const scheduledPreloadFps = new Set();
  const scheduledPrepareFps = new Set();

  function disconnectViewportObservers() {
    if (scrollSentinelObserver) {
      scrollSentinelObserver.disconnect();
      scrollSentinelObserver = null;
    }
    if (cardViewportObserver) {
      cardViewportObserver.disconnect();
      cardViewportObserver = null;
    }
  }

  function observeScrollSentinel() {
    const sentinel = document.getElementById("story-scroll-sentinel");
    if (!sentinel || typeof IntersectionObserver !== "function") return;
    scrollSentinelObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (scrollSentinelObserver) {
          scrollSentinelObserver.disconnect();
          scrollSentinelObserver = null;
        }
        handleScrollSentinelReached();
      },
      { rootMargin: "420px 0px", threshold: 0 }
    );
    scrollSentinelObserver.observe(sentinel);
  }

  function handleScrollSentinelReached() {
    if (state.view === "live") {
      const list = getFilteredArticles();
      const currentLimit = Math.max(18, Number(state.visibleStoryCount) || 18);
      if (list.length > currentLimit) {
        state.visibleStoryCount = currentLimit + 18;
        renderStories();
        return;
      }
      if (
        Array.isArray(state.archivePendingPaths) &&
        state.archivePendingPaths.length &&
        typeof window.TonerApp?.loadMoreArchiveEditions === "function"
      ) {
        window.TonerApp.loadMoreArchiveEditions({ batchSize: 4 }).then((added) => {
          if (added > 0) {
            state.visibleStoryCount = Math.max(currentLimit + 18, Number(state.visibleStoryCount) || 18);
            renderStories();
          }
        });
      }
      return;
    }

    if (state.view === "topics") {
      const topics = getLongTermTopics();
      const currentLimit = Math.max(16, Number(state.visibleTopicCount) || 16);
      if (topics.length > currentLimit) {
        state.visibleTopicCount = currentLimit + 16;
        renderStories();
      }
      return;
    }

    if (state.view === "timeline") {
      const currentLimit = Math.max(36, Number(state.visibleTimelineCount) || 36);
      const nodes = getTimelineNodes();
      const keepThreshold =
        state.timelineZoom === "year"
          ? 55
          : state.timelineZoom === "month"
          ? 36
          : state.timelineZoom === "week"
          ? 18
          : 0;
      const totalVisibleCount =
        keepThreshold > 0 ? nodes.filter((n) => n.weight >= keepThreshold).length : nodes.length;
      if (totalVisibleCount > currentLimit) {
        state.visibleTimelineCount = currentLimit + 36;
        renderStories();
        return;
      }
      if (
        Array.isArray(state.archivePendingPaths) &&
        state.archivePendingPaths.length &&
        typeof window.TonerApp?.loadMoreArchiveEditions === "function"
      ) {
        window.TonerApp.loadMoreArchiveEditions({ batchSize: 6 }).then((added) => {
          if (added > 0) {
            state.visibleTimelineCount = Math.max(currentLimit + 36, Number(state.visibleTimelineCount) || 36);
            renderStories();
          }
        });
      }
    }
  }

  function scheduleIdleCoverPreload(item, fp) {
    if (!item || !fp || scheduledPreloadFps.has(fp)) return;
    if (typeof window.TonerApp?.preloadCoverForItem !== "function") return;
    scheduledPreloadFps.add(fp);
    const run = () => {
      window.TonerApp.preloadCoverForItem(item, fp, { priority: "low", isHero: true });
    };
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(run, { timeout: 1500 });
    } else {
      setTimeout(run, 180);
    }
  }

  function scheduleIdleCoverPrepare(item, fp) {
    if (!item || !fp || scheduledPrepareFps.has(fp)) return;
    const prepFn = window.TonerApp?.prepareCoverCandidates || window.TonerApp?.resolveCoverPhotoCandidates;
    if (typeof prepFn !== "function") return;
    scheduledPrepareFps.add(fp);
    const run = () => {
      prepFn(item, fp);
    };
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(run, { timeout: 1800 });
    } else {
      setTimeout(run, 220);
    }
  }

  function renderSoftPill(label, extraClass = "") {
    const clean = String(label || "").trim();
    if (!clean) return "";
    const toneClass = typeof getSoftToneClass === "function" ? getSoftToneClass(clean) : "tone-0";
    const cls = ["soft-pill", toneClass, extraClass].filter(Boolean).join(" ");
    return `<span class="${cls}">${escapeHtml(clean)}</span>`;
  }

  function renderTopicKeywords(tags) {
    if (!tags.length) return "";
    return `<div class="tag-row">${tags.map((t) => renderSoftPill(`#${t}`, "tag-chip")).join("")}</div>`;
  }

  function updateTabIndicator(options) {
    const immediate = Boolean(options && typeof options === "object" && options.immediate);
    if (!els.navInner) return;
    if (!indicatorEl) {
      indicatorEl = els.navInner.querySelector(".pub-tab-indicator") || document.createElement("span");
      indicatorEl.className = "pub-tab-indicator";
      indicatorEl.setAttribute("aria-hidden", "true");
      if (!indicatorEl.parentElement) els.navInner.appendChild(indicatorEl);
    }
    const activeBtn = els.viewButtons.find((btn) => btn.getAttribute("data-view") === state.view);
    if (!activeBtn) return;

    const left = Math.max(0, Math.round(activeBtn.offsetLeft + 10));
    const width = Math.max(16, Math.round(activeBtn.offsetWidth - 20));

    if (immediate) {
      indicatorEl.classList.add("is-repositioning");
      indicatorEl.style.setProperty("--indicator-w", `${width}px`);
      indicatorEl.style.setProperty("--indicator-x", `${left}px`);
      void indicatorEl.offsetWidth;
      indicatorEl.classList.remove("is-repositioning");
      return;
    }

    indicatorEl.style.setProperty("--indicator-w", `${width}px`);
    indicatorEl.style.setProperty("--indicator-x", `${left}px`);
  }

  function applyPreferences() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-font", state.font);
    document.documentElement.setAttribute("data-text-size", state.textSize);

    const themeMeta = document.getElementById("theme-color-meta");
    if (themeMeta) {
      themeMeta.setAttribute("content", state.theme === "dark" ? "#151619" : "#f7f5f0");
    }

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
  }

  function isAllCategoriesSelected() {
    const defaults = state.defaultCategoryList || [];
    if (!defaults.length) return true;
    return defaults.every((cat) => state.activeCategories.has(cat));
  }

  function syncNavUI() {
    const isAbout = state.view === "about";
    const allSelected = isAllCategoriesSelected();

    for (const btn of els.viewButtons) {
      btn.setAttribute("aria-current", btn.getAttribute("data-view") === state.view ? "true" : "false");
    }

    if (els.catAllButton) {
      els.catAllButton.setAttribute("aria-pressed", allSelected ? "true" : "false");
      els.catAllButton.classList.toggle("is-active", allSelected);
    }

    for (const btn of els.catButtons) {
      const cat = String(btn.getAttribute("data-cat") || "").trim();
      const active = !allSelected && isCategoryEnabled(cat);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.classList.toggle("is-active", active);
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
    const resolvedPub =
      typeof resolvePublisherDisplayName === "function"
        ? resolvePublisherDisplayName(publisher, { fallbackUrl: url, fallback: "原站" })
        : String(publisher || "原站").trim();
    const label = `訪問${resolvedPub || "原站"}閱讀全文 ↗`;
    return `<a class="visit-source-btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
  }

  function renderRelatedReportRow(entry) {
    const href = isSafeHttpUrl(entry.url) ? entry.url : "";
    const pubInfo =
      typeof resolvePublisherInfo === "function"
        ? resolvePublisherInfo(
            {
              publisher_id: entry.publisherId || entry.publisher_id,
              canonical_publisher: entry.canonical_publisher,
              source: entry.source,
              publisher: entry.publisher,
              title: entry.title,
              url: entry.url,
            },
            entry.url || "",
            entry.title || ""
          )
        : null;
    const publisher = String(pubInfo?.displayName || entry.source || "新聞來源").trim() || "新聞來源";
    const headline = String(entry.title || href || "查看報導").trim();
    const toneSeed = pubInfo?.id || entry.publisherId || publisher;
    const toneClass = typeof getSoftToneClass === "function" ? getSoftToneClass(toneSeed) : "tone-0";

    const innerHtml = `
      <span class="related-report-pub soft-pill ${toneClass}" title="${escapeHtml(publisher)}">${escapeHtml(publisher)}</span>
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
    const safeFile =
      typeof normalizeSafeArticleFile === "function"
        ? normalizeSafeArticleFile(edition.articleFile || edition.article_file || "")
        : "";
    return `
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${escapeHtml(edition.fp)}" data-open-edition-fp="${escapeHtml(edition.fp)}"${safeFile ? ` data-open-edition-file="${escapeHtml(safeFile)}"` : ""} title="${escapeHtml(edition.title)}">
          <span class="topic-edition-badge">原始報導</span>
          <span class="topic-edition-title">${escapeHtml(edition.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">→</span>
        </a>
      </div>
    `;
  }

  function renderPreviousEditionLink(prevEdition) {
    if (!prevEdition || typeof prevEdition !== "object") return "";
    const prevFp = String(prevEdition.fp || "").trim();
    if (!prevFp) return "";
    const linked = (state.articles || []).find((a) => String(a?.fp || "").trim() === prevFp) || null;
    const title = String(prevEdition.title || linked?.title || "查看前一階段報導").trim();
    const rawFile = String(prevEdition.article_file || linked?.article_file || "").trim();
    const safeFile = /^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(rawFile) && !rawFile.includes("..")
      ? rawFile
      : "";
    const timeText = prevEdition.published_at ? formatTime(prevEdition.published_at) : "";
    const badgeText = timeText ? `新階段・前篇 ${timeText}` : "新階段・前篇";
    return `
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${escapeHtml(prevFp)}" data-open-edition-fp="${escapeHtml(prevFp)}"${safeFile ? ` data-open-edition-file="${escapeHtml(safeFile)}"` : ""} title="${escapeHtml(title)}">
          <span class="topic-edition-badge">${escapeHtml(badgeText)}</span>
          <span class="topic-edition-title">${escapeHtml(title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">→</span>
        </a>
      </div>
    `;
  }

  function renderStageUpdatesBlock(updates, backgroundText) {
    if (!Array.isArray(updates) || !updates.length) return "";
    const bgStr = String(backgroundText || "");
    const missing = updates.filter((u) => {
      if (!u || typeof u !== "object") return false;
      const note = String(u.note || u.update_note || "").trim();
      if (!note) return false;
      return !bgStr.includes(note);
    });
    if (!missing.length) return "";
    const rowsHtml = missing
      .map((u) => {
        const note = String(u.note || u.update_note || "").trim();
        const rawTs = u.updated_at || u.at || "";
        const tsText = rawTs ? formatTime(rawTs) : "";
        const label = tsText ? `後續進展・${tsText}` : "後續進展";
        return `
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${escapeHtml(label)}</span></div>
            <div class="topic-perspective-content">${formatParagraphsHtml(note, "topic-para") || `<p class="topic-para">${escapeHtml(note)}</p>`}</div>
          </div>
        `;
      })
      .join("");
    return `
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">後續進展</h4>
        <div class="topic-perspectives-list">${rowsHtml}</div>
      </div>
    `;
  }

  const MAX_COMMUNITY_COMMENT_CHARS = 100;
  const MAX_COMMUNITY_COMMENT_ITEMS = 40;
  const ALLOWED_COMMENT_PLATFORMS = new Set(["youtube", "ptt", "plurk", "bahamut", "dcard", "threads"]);
  const ALLOWED_COMMENT_HOSTS = new Set([
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "youtu.be",
    "www.ptt.cc",
    "ptt.cc",
    "www.plurk.com",
    "plurk.com",
    "forum.gamer.com.tw",
    "www.dcard.tw",
    "dcard.tw",
    "www.threads.net",
    "threads.net",
    "www.threads.com",
    "threads.com",
  ]);
  const COMMENT_PLATFORM_META = {
    youtube: { fallbackLabel: "YouTube", pillClass: "tone-2" },
    ptt: { fallbackLabel: "PTT", pillClass: "tone-1" },
    plurk: { fallbackLabel: "Plurk 噗浪", pillClass: "tone-3" },
    bahamut: { fallbackLabel: "巴哈姆特", pillClass: "tone-4" },
    dcard: { fallbackLabel: "Dcard", pillClass: "tone-5" },
    threads: { fallbackLabel: "Threads", pillClass: "tone-6" },
  };
  const DCARD_POST_PATH_RE = /^\/f\/[A-Za-z0-9_]+\/p\/\d{6,12}(?:#b\d+)?$/;
  const THREADS_POST_PATH_RE = /^\/(?:@[A-Za-z0-9._]{1,32}\/post\/[A-Za-z0-9_-]{6,32}|t\/[A-Za-z0-9_-]{6,32})\/?$/;
  const PUBLIC_DOMAIN_RE = /^(?!localhost$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
  const IPV4_HOST_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

  function isSafeCommunityCommentUrl(rawUrl, platform = "", sourceLabel = "") {
    if (!isSafeHttpUrl(rawUrl)) return false;
    try {
      const parsed = new URL(String(rawUrl).trim());
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) return false;
      const host = parsed.hostname.toLowerCase();
      if (platform === "dcard" && String(sourceLabel || "").startsWith("Dcard 轉引") && !ALLOWED_COMMENT_HOSTS.has(host)) {
        if (!host || IPV4_HOST_RE.test(host) || !PUBLIC_DOMAIN_RE.test(host)) return false;
        if (host.includes("bing.com") || host.includes("docomo.ne.jp")) return false;
        return true;
      }
      if (!ALLOWED_COMMENT_HOSTS.has(host)) return false;
      if (platform === "ptt" && !parsed.pathname.startsWith("/bbs/")) return false;
      if (platform === "plurk" && !parsed.pathname.startsWith("/p/")) return false;
      if (platform === "bahamut" && (host !== "forum.gamer.com.tw" || !parsed.pathname.startsWith("/C.php"))) return false;
      if (platform === "dcard" && !DCARD_POST_PATH_RE.test(parsed.pathname + (parsed.hash || ""))) return false;
      if (platform === "threads" && !THREADS_POST_PATH_RE.test(parsed.pathname)) return false;
      return true;
    } catch {
      return false;
    }
  }

  function normalizeCommunityCommentDedupKey(platform, excerpt) {
    return `${String(platform || "").trim().toLowerCase()}:${String(excerpt || "").replace(/\s+/g, " ").trim().slice(0, 32)}`;
  }

  function renderCommunityCommentsSection(rawComments, options = {}) {
    if (!Array.isArray(rawComments) || !rawComments.length) return "";
    const heading = String(options.heading || "社群風向").trim() || "社群風向";
    const ariaLabel = String(options.ariaLabel || `${heading}（原文片段）`).trim();
    const extraClass = options.extraClass ? ` ${String(options.extraClass).trim()}` : "";
    const excludeKeys = options.excludeKeys instanceof Set ? options.excludeKeys : new Set();
    const valid = [];
    const seen = new Set(excludeKeys);
    for (const c of rawComments) {
      if (!c || typeof c !== "object") continue;
      const platform = String(c.platform || "").trim().toLowerCase();
      if (!ALLOWED_COMMENT_PLATFORMS.has(platform)) continue;
      const meta = COMMENT_PLATFORM_META[platform] || { fallbackLabel: "社群", pillClass: "tone-1" };
      const sourceLabel = String(c.source_label || meta.fallbackLabel).trim().slice(0, 28);
      const url = String(c.url || "").trim();
      if (!isSafeCommunityCommentUrl(url, platform, sourceLabel)) continue;
      let excerpt = String(c.excerpt || "").replace(/\s+/g, " ").trim();
      if (!excerpt) continue;
      let truncated = Boolean(c.truncated);
      if (excerpt.length > MAX_COMMUNITY_COMMENT_CHARS) {
        excerpt = excerpt.slice(0, MAX_COMMUNITY_COMMENT_CHARS).trimEnd();
        truncated = true;
      }
      const dedupKey = normalizeCommunityCommentDedupKey(platform, excerpt);
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      const author = String(c.author || "").replace(/[\u0000-\u001f\u007f]+/g, "").replace(/\s+/g, " ").trim().replace(/[:：]+$/, "").trim().slice(0, 36);
      const title = String(c.title || "").replace(/\s+/g, " ").trim().slice(0, 80);
      valid.push({ platform, pillClass: meta.pillClass, sourceLabel, author, excerpt, truncated, url, title });
      if (valid.length >= MAX_COMMUNITY_COMMENT_ITEMS) break;
    }
    if (!valid.length) return "";

    const rowsHtml = valid
      .map((c) => {
        const ellipsisHtml = c.truncated
          ? `<a class="community-comment-ellipsis" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" title="後續內容未送入 AI 篩選，點擊前往原站查看完整留言" aria-label="後續內容未送入 AI 篩選，前往原站查看">…</a>`
          : "";
        const authorHtml = c.author
          ? `<strong class="community-comment-author">${escapeHtml(c.author)}：</strong>`
          : "";
        const metaTitle = c.title ? `${c.sourceLabel}｜${c.title}` : c.sourceLabel;
        return `
          <li class="community-comment-item">
            <div class="community-comment-meta">
              <span class="soft-pill ${c.pillClass} community-comment-source" title="${escapeHtml(metaTitle)}">${escapeHtml(c.sourceLabel)}</span>
              <a class="community-comment-origin" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(metaTitle)}">查看原文 ↗</a>
            </div>
            <p class="community-comment-text">${authorHtml}${escapeHtml(c.excerpt)}${ellipsisHtml}</p>
          </li>
        `;
      })
      .join("");

    return `
      <section class="community-comments-panel${extraClass}" aria-label="${escapeHtml(ariaLabel)}">
        <div class="community-comments-head">
          <h4 class="detail-subheading community-comments-heading">${escapeHtml(heading)}（${valid.length}）</h4>
        </div>
        <ul class="community-comments-list">${rowsHtml}</ul>
      </section>
    `;
  }

  function formatMb(mbVal) {
    const num = Number(mbVal);
    if (!Number.isFinite(num) || num < 0) return "—";
    if (num >= 1024) return `${(num / 1024).toFixed(2)} GB`;
    return `${num.toFixed(1)} MB`;
  }

  function ensureStandaloneStorageCard() {
    const card = document.getElementById("standalone-storage-card");
    if (!card) return null;

    return {
      sourceEl: document.getElementById("storage-card-source"),
      figuresEl: document.getElementById("storage-card-figures"),
      trackEl: document.getElementById("storage-card-track"),
      fillEl: document.getElementById("storage-card-fill"),
      metaEl: document.getElementById("storage-card-meta"),
    };
  }

  function renderDashboard() {
    const metricArticles = document.getElementById("metric-articles");
    const metricModes = document.getElementById("metric-modes");
    const metricTokens = document.getElementById("metric-tokens");
    const metricUpdated = document.getElementById("metric-updated");
    const metricMonthlyTokens = document.getElementById("metric-monthly-tokens");
    const metricMonthlyNote = document.getElementById("metric-monthly-note");

    const storageUi = ensureStandaloneStorageCard();
    if (!metricArticles && !storageUi) return;

    const st = state.systemStatus;
    const anchor = getResetAnchorInfo(Date.now(), st?.daily_reset_hour ?? st?.quota_reset_hour ?? 0);

    if (metricArticles) {
      if (!st) {
        metricArticles.textContent = "—";
        if (metricModes) metricModes.textContent = "—";
        if (metricTokens) metricTokens.textContent = "0 tokens";
        if (metricUpdated) metricUpdated.textContent = `本日用量 · ${anchor.resetLabel}`;
        if (metricMonthlyTokens) metricMonthlyTokens.textContent = "0 tokens";
        if (metricMonthlyNote) metricMonthlyNote.textContent = `本月用量 · ${anchor.resetLabel}`;
      } else {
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
          if (Number.isFinite(ts) && ts >= cutoffMs) {
            if (getContentType(item) === "edition") edition24h += 1;
            else digest24h += 1;
          }
        }

        const recent = Array.isArray(st.recent_editions) ? st.recent_editions : [];
        const entryCycleDate = (e) => String(e?.cycle_date || e?.date || "").trim();
        const cycleEntries = recent.filter((e) => e && entryCycleDate(e) === anchor.cycleYYMMDD);
        const recentDailySum = cycleEntries.reduce((sum, e) => sum + Number(e.total_tokens || 0), 0);
        const rawDailyMapVal =
          st.daily_usage && typeof st.daily_usage === "object"
            ? st.daily_usage[anchor.cycleYYMMDD]
            : undefined;
        const dailyTokens =
          rawDailyMapVal !== undefined && Number.isFinite(Number(rawDailyMapVal))
            ? Math.max(Number(rawDailyMapVal), recentDailySum)
            : cycleEntries.length
              ? recentDailySum
              : 0;

        const monthEntries = recent.filter((e) => e && entryCycleDate(e).startsWith(`${anchor.cycleYM}/`));
        const recentMonthSum = monthEntries.reduce((acc, e) => acc + Number(e.total_tokens || 0), 0);
        const rawMonthlyMapVal =
          st.monthly_usage && typeof st.monthly_usage === "object"
            ? st.monthly_usage[anchor.cycleYM]
            : undefined;
        const monthlyTokens =
          rawMonthlyMapVal !== undefined && Number.isFinite(Number(rawMonthlyMapVal))
            ? Math.max(Number(rawMonthlyMapVal), recentMonthSum)
            : monthEntries.length
              ? recentMonthSum
              : 0;

        metricArticles.textContent = `${editionTotal} 篇`;
        if (metricModes) metricModes.textContent = `${edition24h} / ${digest24h}`;
        if (metricTokens) metricTokens.textContent = `${Number(dailyTokens || 0).toLocaleString()} tokens`;
        if (metricUpdated) {
          const ts = st.updated_at || latest.generated_at;
          metricUpdated.textContent = ts
            ? `本日用量（${anchor.resetLabel}）· ${formatTime(ts)}`
            : `本日用量（${anchor.resetLabel}）`;
        }
        if (metricMonthlyTokens) metricMonthlyTokens.textContent = `${Number(monthlyTokens || 0).toLocaleString()} tokens`;
        if (metricMonthlyNote) metricMonthlyNote.textContent = `本月用量（${anchor.cycleYM} · ${anchor.resetLabel}）`;
      }
    }

    if (storageUi) {
      const stStorage = st?.storage || {};
      const storageMode = String(stStorage.mode || "").trim().toLowerCase();
      const isLocalJson = storageMode === "local_json";
      const gh = state.githubMeta;
      const capMb = Number(
        stStorage.quota_mb ?? stStorage.total_mb ?? st?.repo_quota_mb ?? DEFAULT_STORAGE_CAP_MB
      );
      const safeCap = Number.isFinite(capMb) && capMb > 0 ? capMb : DEFAULT_STORAGE_CAP_MB;

      const rawUsed =
        gh && typeof gh.usedMb === "number" && Number.isFinite(gh.usedMb)
          ? gh.usedMb
          : Number(stStorage.used_mb ?? st?.repo_used_mb ?? NaN);

      if (Number.isFinite(rawUsed) && rawUsed >= 0) {
        const clampedUsed = Math.min(safeCap, rawUsed);
        const remainingMb = Math.max(0, safeCap - clampedUsed);
        const pct = Math.min(100, Math.max(0, (clampedUsed / safeCap) * 100));

        storageUi.sourceEl.textContent = gh?.fullName
          ? `GitHub · ${gh.fullName}`
          : isLocalJson
            ? "本地 JSON"
            : "系統紀錄";
        storageUi.figuresEl.textContent = `已使用 ${formatMb(clampedUsed)}（${pct.toFixed(1)}%）／ 剩餘 ${formatMb(remainingMb)}（基準 ${formatMb(safeCap)}）`;
        storageUi.fillEl.style.width = `${pct.toFixed(1)}%`;
        storageUi.trackEl.setAttribute("aria-valuenow", pct.toFixed(1));
      } else {
        storageUi.sourceEl.textContent = state.githubRepo
          ? `GitHub · ${state.githubRepo}`
          : isLocalJson
            ? "本地 JSON"
            : "本地靜態檔案";
        storageUi.figuresEl.textContent = isLocalJson
          ? `本地檔案模式 · 基準 ${formatMb(safeCap)}`
          : `已使用 — ／ 剩餘 —（基準 ${formatMb(safeCap)}）`;
        storageUi.fillEl.style.width = "0%";
        storageUi.trackEl.setAttribute("aria-valuenow", "0");
      }

      const updatedTs = st?.updated_at || st?.latest_edition?.generated_at || gh?.pushedAt || gh?.updatedAt;
      const updatedStr = updatedTs ? formatTime(updatedTs) : "—";
      const syncTs = st?.last_github_sync_at || gh?.pushedAt || "";
      const syncStr = syncTs ? formatTime(syncTs) : "待每日同步";
      const retentionStr = String(stStorage.retention_policy || st?.retention_policy || "滾動歸檔").trim();
      const quotaStatusStr = String(st?.quota_status || "正常 · 達上限時停更並保留既有歸檔").trim();
      if (isLocalJson || (!state.githubRepo && !gh && !st?.last_github_sync_at)) {
        storageUi.metaEl.textContent = `最近更新：${updatedStr} · 儲存模式：本地 JSON · 保留：${retentionStr}`;
      } else {
        storageUi.metaEl.textContent = `最近更新：${updatedStr} · GitHub 日同步：${syncStr} · 保留：${retentionStr} · 配額：${quotaStatusStr}`;
      }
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

  function renderExpandedBodySkeleton() {
    return `
      <div class="story-expanded-body" aria-busy="true" aria-label="正在載入完整報導內容">
        <div class="story-expanded-skeleton">
          <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
          <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
          <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
          <div class="perspectives-grid skeleton-perspectives-grid">
            <div class="side-box skeleton-side-box">
              <span class="skeleton-line skeleton-line--sm skeleton-w-35 skeleton-gap-lg"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-90 skeleton-gap-sm"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
            </div>
            <div class="side-box skeleton-side-box">
              <span class="skeleton-line skeleton-line--sm skeleton-w-35 skeleton-gap-lg"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-90 skeleton-gap-sm"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderExpandedBody(item, shareBtnHtml = "") {
    const mediaInfo = typeof window.TonerApp?.extractRssMediaInfo === "function"
      ? window.TonerApp.extractRssMediaInfo(item)
      : null;
    let sources = normalizeSources(item);

    const primaryLink = getDigestLink(item);
    if (mediaInfo && !mediaInfo.isPrimarySource && primaryLink && isSafeHttpUrl(primaryLink.url)) {
      const primaryNorm = primaryLink.url.replace(/\/+$/, "").toLowerCase();
      const exists = sources.some((s) => String(s.url || "").replace(/\/+$/, "").toLowerCase() === primaryNorm);
      if (!exists) {
        sources = [
          {
            publisherId: primaryLink.publisherId || "",
            source: primaryLink.publisher || "主要來源",
            title: item.title || "報導原文",
            url: primaryLink.url,
          },
          ...sources,
        ];
      }
    }

    const perspList = normalizeStructuredPerspectives(item.perspectives);
    const perspHtml = renderTopicPerspectivesList(perspList, "觀點整理");

    const sourcesHtml = sources.length
      ? `<div class="related-report-list">${sources.map((s) => renderRelatedReportRow(s)).join("")}</div>`
      : `<p class="muted">此篇暫無相關報導。</p>`;

    const tags = getTags(item);
    const tagsHtml = renderTopicKeywords(tags);
    const readerBtnHtml = `<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="切換純淨閱讀排版"><span>${document.body.classList.contains("is-focus-reading-mode") ? "退出閱讀" : "閱讀"}</span></button>`;
    const tagActionsHtml = `
      <div class="story-tag-actions-row">
        ${tagsHtml}
        <div class="story-inline-actions">
          ${readerBtnHtml}
          ${shareBtnHtml}
        </div>
      </div>
    `;

    const prevStageHtml = renderPreviousEditionLink(item.previous_edition);
    const bgHtml = formatParagraphsHtml(item.background, "story-paragraph");
    const updatesHtml = renderStageUpdatesBlock(item.updates, item.background);
    const noticeHtml = formatParagraphsHtml(item.notice, "notice-paragraph");
    const externalMediaHtml =
      typeof window.TonerApp?.renderExternalRelatedMediaHtml === "function"
        ? window.TonerApp.renderExternalRelatedMediaHtml(item)
        : "";
    const baseCommentKeys = new Set(
      (Array.isArray(item.community_comments) ? item.community_comments : [])
        .filter((c) => c && typeof c === "object")
        .map((c) => normalizeCommunityCommentDedupKey(c.platform, c.excerpt))
    );
    const communityCommentsHtml = renderCommunityCommentsSection(item.community_comments, {
      heading: "社群風向",
      ariaLabel: "社群風向（原文片段）",
    });
    const followupCommentsHtml = renderCommunityCommentsSection(item.followup_comments, {
      heading: "網友熱評",
      ariaLabel: "網友熱評（續報原文片段）",
      extraClass: "community-comments-panel--followup",
      excludeKeys: baseCommentKeys,
    });

    return `
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${tagActionsHtml}
        ${prevStageHtml}
        ${bgHtml ? `<div class="story-background">${bgHtml}</div>` : ""}
        ${updatesHtml}
        ${perspHtml}
        ${noticeHtml ? `<aside class="notice-card" aria-label="判讀提醒"><span class="notice-title">判讀提醒</span>${noticeHtml}</aside>` : ""}
        ${communityCommentsHtml}
        ${followupCommentsHtml}
        ${externalMediaHtml}
        <section class="sources-panel" aria-label="相關報導">
          <span class="sources-heading">相關報導（${sources.length}）</span>
          ${sourcesHtml}
        </section>
      </div>
    `;
  }

  function renderAboutPage() {
    if (!els.storyList) return;

    const brandCfg = typeof getSiteBrand === "function" ? getSiteBrand() : state.siteConfig?.brand || {};
    const pipelineSteps =
      Array.isArray(brandCfg.pipeline_steps) && brandCfg.pipeline_steps.length
        ? brandCfg.pipeline_steps
        : TECH_PIPELINE_STEPS;
    const credits =
      Array.isArray(brandCfg.credits) && brandCfg.credits.length
        ? brandCfg.credits
        : RESOURCE_CREDITS;

    const pipelineHtml = pipelineSteps.map(
      (step, idx) =>
        `<span class="pipeline-step">${escapeHtml(step)}</span>${
          idx < pipelineSteps.length - 1 ? `<span class="pipeline-arrow" aria-hidden="true">→</span>` : ""
        }`
    ).join("");

    const creditCardsHtml = credits.map((c) => {
      if (c.anchorTarget) {
        return `
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${escapeHtml(c.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${escapeHtml(c.name)}</strong>
              <span class="about-item-sub">${escapeHtml(c.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">↓</span>
          </button>
        `;
      }
      if (!isSafeHttpUrl(c.url)) {
        return `
        <div class="about-item-card">
          <div class="about-item-main">
            <strong class="about-item-title">${escapeHtml(c.name)}</strong>
            <span class="about-item-sub">${escapeHtml(c.role)}</span>
          </div>
        </div>
      `;
      }
      return `
        <a class="about-item-card" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${escapeHtml(c.name)}</strong>
            <span class="about-item-sub">${escapeHtml(c.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">↗</span>
        </a>
      `;
    }).join("");

    const rssList = typeof getCoreRssPublishers === "function" ? getCoreRssPublishers() : [];
    const rssCardsHtml = rssList.length
      ? rssList
          .map((m) =>
            isSafeHttpUrl(m.url)
              ? `
      <a class="about-item-card about-item-card--rss" href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(`${m.name} — ${m.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${m.tag ? renderSoftPill(m.tag, "badge") : ""}
            <strong class="about-item-title">${escapeHtml(m.name)}</strong>
          </div>
          <span class="about-item-url">${escapeHtml(m.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">↗</span>
      </a>`
              : `
      <div class="about-item-card about-item-card--rss">
        <div class="about-item-main">
          <div class="about-item-head">
            ${m.tag ? renderSoftPill(m.tag, "badge") : ""}
            <strong class="about-item-title">${escapeHtml(m.name)}</strong>
          </div>
        </div>
      </div>`
          )
          .join("")
      : `<p class="muted">正在載入公開媒體來源註冊表…</p>`;

    els.storyList.innerHTML = `
      <div class="about-stack">
        <section class="panel-card about-section">
          <h3 class="panel-title">理念與原則</h3>
          <div class="about-principles-grid">
            <div class="about-principle-item">
              <strong class="about-principle-name">據事直書</strong>
              <p class="about-principle-desc">摒除浮誇煽情與情緒渲染，平實記載事實本末與公共脈絡。</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">兼聽則明</strong>
              <p class="about-principle-desc">平權並陳多元立場與各方論述，不預設結論，由讀者自為裁斷。</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">循跡溯源</strong>
              <p class="about-principle-desc">嚴格標註發布時戳與原始出處，確保報導行文皆有跡可循、存案留痕。</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">無偏自動彙編</strong>
              <p class="about-principle-desc">無人運作、沒有管理員主觀傾向的彙整報導，純粹依可溯源新聞事實進行自動化整理。</p>
            </div>
          </div>
        </section>

        <section class="panel-card about-section">
          <h3 class="panel-title">技術流程</h3>
          <div class="pipeline-flow" role="list" aria-label="技術流程">${pipelineHtml}</div>
        </section>

        <section class="panel-card about-section system-status-section" aria-labelledby="status-title">
          <h3 id="status-title" class="panel-title">報社印務與儲存庫計量</h3>
          <div class="dashboard" aria-live="polite">
            <div class="metric">
              <span>載錄篇目</span>
              <strong id="metric-articles">—</strong>
              <span id="metric-articles-note" class="status-note">多源彙整累積</span>
            </div>
            <div class="metric">
              <span>體例分佈</span>
              <strong id="metric-modes">—</strong>
              <span id="metric-modes-note" class="status-note">近 24 小時（多源彙整 / 選讀）</span>
            </div>
            <div class="metric">
              <span>本日耗用字元量</span>
              <strong id="metric-tokens">—</strong>
              <span id="metric-updated" class="status-note"></span>
            </div>
            <div class="metric">
              <span>本月計量</span>
              <strong id="metric-monthly-tokens">—</strong>
              <span id="metric-monthly-note" class="status-note">當月累積</span>
            </div>
          </div>
          <div id="standalone-storage-card" class="storage-metric-card" aria-label="儲存庫容量">
            <div class="metric-head">
              <span class="storage-card-label">儲存庫容量</span>
              <span class="storage-card-source" id="storage-card-source">GitHub</span>
            </div>
            <div class="storage-card-figures" id="storage-card-figures">已使用 — ／ 剩餘 —</div>
            <div class="repo-storage-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="storage-card-track">
              <div class="repo-storage-fill" id="storage-card-fill"></div>
            </div>
            <div class="repo-storage-meta" id="storage-card-meta">最近更新：— · 保留：滾動歸檔 · 配額：正常</div>
          </div>
        </section>

        <section class="panel-card about-section">
          <h3 class="panel-title">感謝與工具</h3>
          <div class="about-cards-list">${creditCardsHtml}</div>
        </section>

        <section id="about-media-rss-section" class="panel-card about-section">
          <h3 class="panel-title">原始媒體 RSS 清單</h3>
          <div class="about-cards-list">${rssCardsHtml}</div>
        </section>
      </div>
    `;

    renderDashboard();
  }

  function getDateStampInfo(isoStr, zoom) {
    const d = new Date(isoStr || "");
    if (Number.isNaN(d.getTime())) {
      const fallback = state.editionDateYYMMDD || getTaipeiTodayYYMMDD();
      return { key: fallback, label: fallback, level: "day" };
    }
    const tz = typeof getSiteTimezone === "function" ? getSiteTimezone() : "Asia/Taipei";
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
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
    if (!state.feedsLoaded) {
      els.storyList.innerHTML = renderStoryListSkeleton(5);
      return;
    }

    const nodes = getTimelineNodes();
    if (!nodes.length) {
      els.storyList.innerHTML = `<div class="empty-state">目前篩選條件下沒有可載入的多源彙整節點。</div>`;
      if (els.zoomHint) els.zoomHint.textContent = "";
      return;
    }

    const total = nodes.length;
    const keepThreshold =
      state.timelineZoom === "year" ? 55 :
      state.timelineZoom === "month" ? 36 :
      state.timelineZoom === "week" ? 18 : 0;

    let visible = keepThreshold > 0
      ? nodes.filter((n) => n.weight >= keepThreshold)
      : nodes;

    let fallbackUsed = false;
    if (!visible.length) {
      const peakWeight = Math.max(...nodes.map((n) => n.weight));
      const topIds = new Set(
        [...nodes]
          .sort((a, b) => b.weight - a.weight)
          .slice(0, Math.min(3, total))
          .filter((n) => n.weight >= peakWeight * 0.85)
          .map((n) => n.id)
      );
      visible = nodes.filter((n) => topIds.has(n.id));
      fallbackUsed = true;
    }

    if (els.zoomHint) {
      const omitted = total - visible.length;
      if (keepThreshold === 0) {
        els.zoomHint.textContent = `顯示 ${visible.length} 個節點`;
      } else if (fallbackUsed) {
        els.zoomHint.textContent = `顯示代表性 ${visible.length} / ${total} 個節點`;
      } else {
        els.zoomHint.textContent = omitted > 0
          ? `顯示 ${visible.length} / ${total} 個重點節點`
          : `顯示 ${visible.length} 個重點節點`;
      }
    }

    const totalVisibleCount = visible.length;
    const timelineLimit = Math.max(36, Number(state.visibleTimelineCount) || 36);
    const renderedVisible = visible.slice(0, timelineLimit);
    const hasMoreTimeline =
      totalVisibleCount > renderedVisible.length ||
      (Array.isArray(state.archivePendingPaths) && state.archivePendingPaths.length > 0);

    const oldest = nodes[total - 1];
    const tz = typeof getSiteTimezone === "function" ? getSiteTimezone() : "Asia/Taipei";
    const originStamp = oldest?.timestamp
      ? (() => {
          const parts = Object.fromEntries(
            new Intl.DateTimeFormat("en-CA", {
              timeZone: tz,
              year: "2-digit",
              month: "2-digit",
              day: "2-digit",
            })
              .formatToParts(new Date(oldest.timestamp))
              .map((p) => [p.type, p.value])
          );
          return formatFullEditionDate(`${parts.year}/${parts.month}/${parts.day}`);
        })()
      : formatFullEditionDate(state.editionDateYYMMDD || getTaipeiTodayYYMMDD());

    const expandedFp = String(state.timelineExpandedFp || "").trim();
    const articleByFp = new Map();
    if (expandedFp) {
      for (const art of state.articles || []) {
        const afp = String(art?.fp || "").trim();
        if (afp && !articleByFp.has(afp)) articleByFp.set(afp, art);
      }
    }

    let prevStampKey = "";
    const bodyHtml = renderedVisible
      .map((node) => {
        const stamp = getDateStampInfo(node.timestamp, state.timelineZoom);
        const stampHtml = stamp.key !== prevStampKey
          ? ((prevStampKey = stamp.key), `<div class="chronicle-stamp chronicle-stamp--${stamp.level}" role="heading" aria-level="3">${escapeHtml(stamp.label)}</div>`)
          : "";

        const isExpanded = Boolean(expandedFp && expandedFp === node.id);

        const tierClass = [
          `chronicle-item--tier-${node.tier}`,
          node.tier === "xl" ? "chronicle-item--prominent chronicle-item--spotlight" : "",
          node.tier === "lg" ? "chronicle-item--prominent" : "",
          isExpanded ? "chronicle-item--expanded" : "",
        ].filter(Boolean).join(" ");

        const cues = [];
        if (node.inTopic) cues.push(`<span class="chronicle-cue chronicle-cue--topic">議題</span>`);
        if (node.isNewStage) cues.push(`<span class="chronicle-cue">新階段</span>`);
        else if (node.updateCount > 0) cues.push(`<span class="chronicle-cue">續報</span>`);
        if (node.outletCount >= 3) cues.push(`<span class="chronicle-cue">${node.outletCount}源</span>`);

        const titleTooltip = node.inTopic && node.topicTitle
          ? `收錄議題：${node.topicTitle}（權重 ${node.weight}）`
          : `${node.outletCount || 1} 個媒體來源（權重 ${node.weight}）`;

        let bubbleHtml = "";
        if (isExpanded) {
          const baseItem = articleByFp.get(node.id) || {
            fp: node.id,
            title: node.title,
            category: node.category,
            published_at: node.timestamp,
          };
          const detailSource = state.detailCache.has(node.id) ? state.detailCache.get(node.id) : baseItem;
          const isLoadingDetail = state.detailLoadingFp === node.id && !state.detailCache.has(node.id);
          const shareBtnHtml = renderEditionShareButtonHtml(detailSource, node.id, { expanded: true });
          const leadText = buildShortLead(detailSource.background || detailSource.digest || detailSource.summary || "");
          const safeFile = /^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(String(detailSource.article_file || "").trim()) &&
            !String(detailSource.article_file || "").includes("..")
            ? String(detailSource.article_file).trim()
            : "";
          const bubbleBodyHtml = isLoadingDetail
            ? `${leadText ? `<p class="story-lead">${escapeHtml(leadText)}</p>` : ""}${renderExpandedBodySkeleton()}`
            : renderExpandedBody(detailSource, shareBtnHtml);
          const srcCount = normalizeSources(detailSource).length;

          bubbleHtml = `
            <article class="chronicle-bubble-card is-hydrating-in" data-timeline-bubble-fp="${escapeHtml(node.id)}" role="region" aria-label="${escapeHtml(`${node.title} 內文`)}">
              <div class="chronicle-bubble-header">
                <span class="chronicle-bubble-meta">${escapeHtml(formatTime(detailSource.published_at || node.timestamp))} ・ ${srcCount} 則來源</span>
                <div class="chronicle-bubble-actions">
                  <button type="button" class="chronicle-bubble-action" data-open-edition-fp="${escapeHtml(node.id)}"${safeFile ? ` data-open-edition-file="${escapeHtml(safeFile)}"` : ""} title="於閱讀頁面開啟">完整閱讀</button>
                  <button type="button" class="chronicle-bubble-close" data-close-timeline-bubble="${escapeHtml(node.id)}" aria-label="收合內文">收合 ×</button>
                </div>
              </div>
              <div class="chronicle-bubble-content">${bubbleBodyHtml}</div>
              <div class="chronicle-bubble-footer">
                <button type="button" class="chronicle-bubble-close chronicle-bubble-close--footer" data-close-timeline-bubble="${escapeHtml(node.id)}">收合內文 ↑</button>
              </div>
            </article>
          `;
        }

        const subItems = [];
        const safeSubFile = (rawFile) => {
          const clean = String(rawFile || "").trim();
          return /^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(clean) && !clean.includes("..")
            ? clean
            : "";
        };

        for (const child of Array.isArray(node.nextStages) ? node.nextStages : []) {
          const cFile = safeSubFile(child.articleFile);
          const cTime = child.publishedAt ? formatTime(child.publishedAt) : "";
          subItems.push(`
            <li class="chronicle-subitem chronicle-subitem--next">
              <button type="button" class="chronicle-sub-link" data-jump-timeline-fp="${escapeHtml(child.fp)}"${cFile ? ` data-jump-timeline-file="${escapeHtml(cFile)}"` : ""} title="${escapeHtml(`跳轉至新階段時間點：${child.title}`)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--next">新階段</span>
                ${cTime ? `<span class="chronicle-sub-time">${escapeHtml(cTime)}</span>` : ""}
                <span class="chronicle-sub-title">${escapeHtml(child.title)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">↗</span>
              </button>
            </li>
          `);
        }

        for (const upd of Array.isArray(node.updates) ? node.updates : []) {
          const uTime = upd.updatedAt ? formatTime(upd.updatedAt) : "";
          const rawNote = String(upd.note || "").replace(/\s+/g, " ").trim();
          const preview = rawNote.length > 48 ? `${rawNote.slice(0, 48)}…` : rawNote;
          subItems.push(`
            <li class="chronicle-subitem chronicle-subitem--update">
              <button type="button" class="chronicle-sub-link" data-open-from-timeline="${escapeHtml(node.id)}" data-open-timeline-force="1" aria-expanded="${isExpanded ? "true" : "false"}" title="${escapeHtml(rawNote)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--update">續報</span>
                ${uTime ? `<span class="chronicle-sub-time">${escapeHtml(uTime)}</span>` : ""}
                <span class="chronicle-sub-title">${escapeHtml(preview)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">→</span>
              </button>
            </li>
          `);
        }

        if (node.previousEdition && node.previousEdition.fp) {
          const p = node.previousEdition;
          const pFile = safeSubFile(p.articleFile);
          const pTime = p.publishedAt ? formatTime(p.publishedAt) : "";
          subItems.push(`
            <li class="chronicle-subitem chronicle-subitem--prev">
              <button type="button" class="chronicle-sub-link" data-jump-timeline-fp="${escapeHtml(p.fp)}"${pFile ? ` data-jump-timeline-file="${escapeHtml(pFile)}"` : ""} title="${escapeHtml(`跳轉至原事件時間點：${p.title}`)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--prev">原事件</span>
                ${pTime ? `<span class="chronicle-sub-time">${escapeHtml(pTime)}</span>` : ""}
                <span class="chronicle-sub-title">${escapeHtml(p.title)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">↘</span>
              </button>
            </li>
          `);
        }

        const subListHtml = subItems.length
          ? `<ul class="chronicle-sublist" aria-label="關聯時間點與續報">${subItems.join("")}</ul>`
          : "";

        return `
          ${stampHtml}
          <div class="chronicle-node-group${isExpanded ? " chronicle-node-group--expanded" : ""}">
            <div class="chronicle-item ${tierClass}" data-timeline-node-fp="${escapeHtml(node.id)}">
              <div class="chronicle-meta-inline">
                <span class="chronicle-time">${escapeHtml(formatTime(node.timestamp))}</span>
                ${renderSoftPill(node.category, "chronicle-cat-pill")}
                ${cues.join("")}
              </div>
              <button type="button" class="chronicle-link" data-open-from-timeline="${escapeHtml(node.id)}" aria-expanded="${isExpanded ? "true" : "false"}" title="${escapeHtml(titleTooltip)}">${escapeHtml(node.title)}</button>
            </div>
            ${bubbleHtml}
            ${subListHtml}
          </div>
        `;
      })
      .join("");

    els.storyList.innerHTML = `
      <div class="chronicle-axis" aria-label="由下而上大事記時間軸">
        <div class="chronicle-cap chronicle-cap--top">▲ 最新節點</div>
        ${bodyHtml}
        ${hasMoreTimeline ? `<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>` : ""}
        <div class="chronicle-cap chronicle-cap--bottom">▼ 記錄起點・${escapeHtml(originStamp)}</div>
      </div>
    `;
    observeScrollSentinel();
  }

  function buildTopicExternalSourceEntries(topic, linkedArticles = []) {
    const mergedSources = [];
    const byKey = new Map();
    const appendEntries = (entries) => {
      for (const entry of entries) {
        if (!entry || !entry.url) continue;
        const key =
          typeof normalizeSourceUrlKey === "function"
            ? normalizeSourceUrlKey(entry.url)
            : String(entry.url).replace(/\/+$/, "").toLowerCase();
        if (!key) continue;
        const prev = byKey.get(key);
        if (prev) {
          if ((!prev.title || prev.title === prev.url) && entry.title && entry.title !== entry.url) {
            prev.title = entry.title;
          }
          if ((!prev.publisherId && entry.publisherId) || (prev.source === "新聞來源" && entry.source !== "新聞來源")) {
            prev.publisherId = entry.publisherId || prev.publisherId;
            prev.source = entry.source || prev.source;
          }
          if (!prev.publishedAt && entry.publishedAt) prev.publishedAt = entry.publishedAt;
          if (!prev.image && entry.image) prev.image = entry.image;
          continue;
        }
        const clone = { ...entry };
        byKey.set(key, clone);
        mergedSources.push(clone);
      }
    };

    appendEntries(normalizeSources(topic));
    if (Array.isArray(linkedArticles)) {
      for (const art of linkedArticles) {
        if (art && typeof art === "object") {
          appendEntries(normalizeSources(art));
        }
      }
    }
    if (mergedSources.length) return mergedSources;

    const recentTitles = Array.isArray(topic.recent_titles)
      ? topic.recent_titles.map((t) => String(t || "").trim()).filter(Boolean)
      : [];
    const sourceNames = Array.isArray(topic.sources)
      ? topic.sources.map((s) => String(s || "").trim()).filter(Boolean)
      : [];

    const pubIds = Array.isArray(topic.publisher_ids)
      ? topic.publisher_ids.map((id) => String(id || "").trim()).filter(Boolean)
      : [];

    return recentTitles.map((t, i) => {
      const rawSrc = pubIds[i] || sourceNames[i] || sourceNames[0] || "";
      const pubInfo =
        typeof resolvePublisherInfo === "function"
          ? resolvePublisherInfo(rawSrc, "", t)
          : { id: "", displayName: rawSrc || "媒體來源" };
      return {
        publisherId: pubInfo.id || pubIds[i] || "",
        source: pubInfo.displayName || rawSrc || "媒體來源",
        title: t,
        url: "",
        publishedAt: "",
      };
    });
  }

  function renderTopicPerspectivesList(perspectives, heading = "各方立場與觀點") {
    if (!Array.isArray(perspectives) || !perspectives.length) return "";
    return `
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${escapeHtml(heading)}</h4>
        <div class="topic-perspectives-list">
          ${perspectives
            .map((p) => {
              const rawActor = String(p?.actor || "").trim();
              const points = Array.isArray(p?.points)
                ? p.points.map((pt) => String(pt || "").trim()).filter(Boolean)
                : [];
              const actorTone = rawActor && typeof getSoftToneClass === "function" ? getSoftToneClass(rawActor) : "tone-0";
              const actorHtml = rawActor
                ? `<div class="topic-perspective-actor"><span class="soft-pill ${actorTone}">${escapeHtml(rawActor)}</span></div>`
                : "";
              const bodyHtml = points.length
                ? points.map((pt) => `<p class="topic-para">${escapeHtml(pt)}</p>`).join("")
                : "";
              if (!actorHtml && !bodyHtml) return "";
              return `
                <div class="topic-perspective-row">
                  ${actorHtml}
                  ${bodyHtml ? `<div class="topic-perspective-content">${bodyHtml}</div>` : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function formatReflectionItemHtml(raw) {
    const html = formatParagraphsHtml(raw, "topic-para");
    if (!html) return "";
    // 去掉 [小標題] 或 【小標題】 外框括號並加上粗體樣式（formatParagraphsHtml 已先做 escapeHtml）
    return html.replace(
      /[\[【]([^\[\]【】\n]{1,48})[\]】]/g,
      '<strong class="reflection-subheading">$1</strong>'
    );
  }

  function renderTopicReflectionBlock(reflList) {
    if (!Array.isArray(reflList) || !reflList.length) return "";
    return `
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">延伸思考與觀察</h4>
        <div class="topic-reflection-list">
          ${reflList
            .map((r) => {
              const inner = formatReflectionItemHtml(r);
              return inner ? `<div class="topic-reflection-item">${inner}</div>` : "";
            })
            .filter(Boolean)
            .join("")}
        </div>
      </div>
    `;
  }

  function renderLongTermTopics() {
    if (!els.storyList) return;
    if (!state.feedsLoaded && !(state.topics || []).length) {
      els.storyList.innerHTML = renderStoryListSkeleton(4);
      return;
    }

    const topics = getLongTermTopics();
    if (!topics.length) {
      const showReset = !isAllCategoriesSelected();
      els.storyList.innerHTML = `
        <div class="empty-state">
          <p>目前篩選條件下尚無議題追蹤紀錄。</p>
          ${showReset ? `<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">顯示全部分類</button></div>` : ""}
        </div>
      `;
      return;
    }

    let topicLimit = Math.max(16, Number(state.visibleTopicCount) || 16);
    if (state.expandedTopicId) {
      const selIdx = topics.findIndex((t, idx) => String(t.id || `topic-${idx}`) === state.expandedTopicId);
      if (selIdx >= topicLimit) {
        topicLimit = selIdx + 4;
        state.visibleTopicCount = topicLimit;
      }
    }
    const visibleTopics = topics.slice(0, topicLimit);
    const hasMoreTopics = topics.length > visibleTopics.length;

    const cardsHtml = visibleTopics
      .map((topic, idx) => {
        const id = String(topic.id || `topic-${idx}`);
        const reportCount = Number(topic.report_count ?? topic.hit_count ?? 1);
        const isSelected = state.expandedTopicId === id;
        const timeStr = formatTime(topic.updated_at || topic.created_at);
        const extraMeta = `<time class="story-time">${escapeHtml(timeStr)}</time><span class="story-gradient-tag">${reportCount} 則</span>`;
        const gradientCoverHtml = typeof window.TonerApp?.renderGradientCoverCardHtml === "function"
          ? window.TonerApp.renderGradientCoverCardHtml(topic, id, "議題", extraMeta)
          : "";

        return `
          <button
            type="button"
            class="poker-topic-card ${isSelected ? "is-selected" : ""}"
            data-toggle-topic="${escapeHtml(id)}"
            aria-expanded="${isSelected ? "true" : "false"}"
          >
            ${gradientCoverHtml}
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
      const linkedArt = generatedEdition?.fp
        ? state.detailCache.get(generatedEdition.fp) ||
          (state.articles || []).find((a) => String(a?.fp || "") === generatedEdition.fp) ||
          null
        : null;
      const linkedRefFps = [
        String(selectedTopic.edition_fp || selectedTopic.article_fp || "").trim(),
        ...(Array.isArray(selectedTopic.source_fps)
          ? selectedTopic.source_fps.map((x) => String(x || "").trim())
          : []),
      ].filter(Boolean);
      const linkedSourceArticles = [];
      const seenLinkedArtFps = new Set();
      const pushLinkedArt = (art) => {
        if (!art || typeof art !== "object") return;
        const afp = String(art.fp || "").trim();
        if (afp && seenLinkedArtFps.has(afp)) return;
        if (afp) seenLinkedArtFps.add(afp);
        linkedSourceArticles.push(art);
      };
      pushLinkedArt(linkedArt);
      for (const refFp of linkedRefFps) {
        const hit =
          state.detailCache.get(refFp) ||
          (state.articles || []).find((a) =>
            typeof articleMatchesFp === "function"
              ? articleMatchesFp(a, refFp)
              : String(a?.fp || "").trim() === refFp
          ) ||
          null;
        pushLinkedArt(hit);
      }
      const sourceEntries = buildTopicExternalSourceEntries(selectedTopic, linkedSourceArticles);
      const rawTopicPersp = selectedTopic.perspectives ?? selectedTopic.stances ?? selectedTopic.viewpoints ?? null;
      const topicPerspectives = parseTopicPerspectives(rawTopicPersp);
      const linkedPerspectives = linkedArt?.perspectives
        ? normalizeStructuredPerspectives(linkedArt.perspectives)
        : [];
      const perspectives = [];
      const perspByActor = new Map();
      for (const entry of [...topicPerspectives, ...linkedPerspectives]) {
        const actor = String(entry?.actor || "").trim();
        const pts = Array.isArray(entry?.points)
          ? entry.points.map((pt) => String(pt || "").trim()).filter(Boolean)
          : [];
        if (!actor && !pts.length) continue;
        if (actor && perspByActor.has(actor)) {
          const target = perspByActor.get(actor);
          for (const pt of pts) {
            if (!target.points.includes(pt)) target.points.push(pt);
          }
        } else {
          const mergedEntry = { actor, points: [...new Set(pts)] };
          perspectives.push(mergedEntry);
          if (actor) perspByActor.set(actor, mergedEntry);
        }
      }
      const linkedBgText = String(linkedArt?.background || "").trim();
      const linkedBgHtml = linkedBgText ? formatParagraphsHtml(linkedBgText, "story-paragraph") : "";
      const linkedUpdatesHtml = linkedArt?.updates
        ? renderStageUpdatesBlock(linkedArt.updates, linkedBgText)
        : "";
      const reflection = Array.isArray(selectedTopic.reflection) ? selectedTopic.reflection : [];

      const sourceItemsHtml = sourceEntries.length
        ? `<div class="related-report-list">${sourceEntries.map((entry) => renderRelatedReportRow(entry)).join("")}</div>`
        : `<p class="muted">尚無相關報導。</p>`;

      const topicIso = toSafeIsoDateTime(selectedTopic.updated_at || selectedTopic.created_at);
      expandedPanelHtml = `
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${escapeHtml(state.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">議題檔案</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>整合 ${reportCount} 則報導</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <time class="story-time"${topicIso ? ` datetime="${escapeHtml(topicIso)}"` : ""} itemprop="datePublished">${escapeHtml(formatTime(selectedTopic.updated_at || selectedTopic.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${escapeHtml(title)}</h1>
          ${renderTopicKeywords(tags)}
          ${contextText ? `<div class="story-background" itemprop="articleBody">${formatParagraphsHtml(contextText, "story-paragraph")}</div>` : ""}
          ${renderTopicGeneratedEditionLink(generatedEdition)}
          <div class="story-expanded-body topic-expanded-body">
            ${linkedBgHtml ? `<section class="topic-linked-edition-body"><h3 class="detail-subheading">事件脈絡（來自正刊報導）</h3><div class="story-background">${linkedBgHtml}</div>${linkedUpdatesHtml}</section>` : ""}
            ${renderTopicPerspectivesList(perspectives, "各方立場與議論")}
            ${renderTopicReflectionBlock(reflection)}
            <div class="sources-panel">
              <span class="sources-heading">相關報導（${sourceEntries.length}）</span>
              ${sourceItemsHtml}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${escapeHtml(state.expandedTopicId)}" aria-expanded="true">
              <span>收合議題檔案</span>
            </button>
          </div>
        </article>
      `;
    }

    els.storyList.innerHTML = `
      <div class="poker-topic-grid" role="list" aria-label="議題迷你牌組">
        ${cardsHtml}
      </div>
      ${hasMoreTopics ? `<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>` : ""}
      ${expandedPanelHtml}
    `;
    return visibleTopics;
  }

  function renderDigestRelatedLinks(item, extraPrependLinks = []) {
    const rawList = [...(Array.isArray(extraPrependLinks) ? extraPrependLinks : []), ...getRelatedNewsLinks(item)];
    if (!rawList.length) return "";
    const seen = new Set();
    const unique = [];
    for (const r of rawList) {
      const u = String(r.url || "").replace(/\/+$/, "").toLowerCase();
      if (u && !seen.has(u)) {
        seen.add(u);
        unique.push(r);
      }
    }
    const rowsHtml = unique
      .slice(0, 4)
      .map((r) =>
        renderRelatedReportRow({
          publisherId: r.publisherId || r.publisher_id || "",
          source: r.source || "相關媒體",
          title: r.title,
          url: r.url,
        })
      )
      .join("");
    return `<div class="related-report-list related-report-list--digest" aria-label="相關報導">${rowsHtml}</div>`;
  }

  function renderStoryListSkeleton(count = 6) {
    const rows = Array.from({ length: count }, (_, idx) => {
      const wClass = idx % 2 === 0 ? "skeleton-w-90" : "skeleton-w-80";
      return `
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${wClass}"></span>
        </div>
      `;
    }).join("");
    return `<div aria-busy="true" aria-label="正在載入報導清單" class="story-list">${rows}</div>`;
  }

  function renderTwoLineDigestRow(item, fp) {
    const cat = getCategory(item);
    const title = item.title || "未命名選讀";
    const timeStr = formatTime(item.published_at);

    return `
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${escapeHtml(fp)}">
        <button type="button" class="digest-row-trigger" data-list-open="${escapeHtml(fp)}">
          ${renderSoftPill(cat, "digest-cat-pill")}
          <span class="digest-row-title">${escapeHtml(title)}</span>
          ${timeStr ? `<time class="digest-row-time story-time">${escapeHtml(timeStr)}</time>` : ""}
        </button>
      </div>
    `;
  }

  function renderEditionShareButtonHtml(item, fp, { expanded = false } = {}) {
    const safeFile =
      typeof normalizeSafeArticleFile === "function"
        ? normalizeSafeArticleFile(item?.article_file || "")
        : "";
    const cls = expanded
      ? "action-btn edition-share-btn edition-share-btn--expanded"
      : "edition-share-btn";
    const label = "分享";
    return `
      <button
        type="button"
        class="${cls}"
        data-share-fp="${escapeHtml(fp)}"
        ${safeFile ? `data-share-file="${escapeHtml(safeFile)}"` : ""}
        aria-label="分享「${escapeHtml(item?.title || "此篇新聞")}」的定位連結"
        title="複製分享連結（可直接定位到此篇新聞）"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">${label}</span>
      </button>
    `;
  }

  function toSafeIsoDateTime(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString();
  }

  function renderTwoLineEditionRow(item, fp) {
    const cat = getCategory(item);
    const srcCount = normalizeSources(item).length;
    const title = item.title || "未命名多源彙整";
    const lead = buildShortLead(item.background);
    const timeStr = formatTime(item.published_at);
    const isoStr = toSafeIsoDateTime(item.published_at);

    return `
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${escapeHtml(fp)}">
        <button type="button" class="edition-card-trigger" data-list-open="${escapeHtml(fp)}">
          <div class="edition-card-meta">
            ${renderSoftPill(cat, "edition-cat-pill")}
            ${srcCount > 0 ? `<span class="story-source-count">${srcCount} 則來源</span>` : ""}
            ${timeStr ? `<time class="edition-card-time story-time"${isoStr ? ` datetime="${escapeHtml(isoStr)}"` : ""}>${escapeHtml(timeStr)}</time>` : ""}
          </div>
          <span class="edition-card-title">${escapeHtml(title)}</span>
          ${lead ? `<span class="edition-card-lead">${escapeHtml(lead)}</span>` : ""}
        </button>
        <div class="edition-card-foot">
          ${renderEditionShareButtonHtml(item, fp, { expanded: false })}
          <button type="button" class="edition-card-cta-btn" data-list-open="${escapeHtml(fp)}">
            <span>閱讀完整整理</span>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      </div>
    `;
  }

  function activateExternalMediaFallback(imgEl) {
    if (!imgEl) return;
    const card = imgEl.closest("[data-external-media-card]");
    imgEl.hidden = true;
    if (card) {
      card.classList.add("is-fallback-card");
      const fb = card.querySelector(".rss-external-fallback-card");
      if (fb) fb.hidden = false;
      const cap = card.querySelector(".rss-external-media-caption");
      if (cap && !cap.dataset.fallbackApplied) {
        cap.dataset.fallbackApplied = "1";
        cap.textContent = cap.textContent.replace("新聞關聯圖", "外連圖片暫時無法載入");
      }
    }
  }

  function bindMediaFallbackHandlers(container) {
    if (!container) return;
    for (const img of container.querySelectorAll("img[data-external-media-img]")) {
      img.addEventListener("error", () => activateExternalMediaFallback(img), { once: true });
      img.addEventListener(
        "load",
        () => {
          if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
            activateExternalMediaFallback(img);
          }
        },
        { once: true }
      );
      if (img.complete && img.naturalWidth === 0) {
        activateExternalMediaFallback(img);
      }
    }

    for (const coverImg of container.querySelectorAll("img[data-cover-fp]")) {
      coverImg.addEventListener(
        "error",
        () => {
          coverImg.hidden = true;
          const slot = coverImg.closest("[data-cover-slot-fp]");
          const grad = slot?.querySelector(".story-gradient-cover");
          if (grad) grad.hidden = false;
        },
        { once: true }
      );
    }

    for (const bgImg of container.querySelectorAll("img[data-cover-bg-fp]")) {
      bgImg.onerror = () => {
        bgImg.hidden = true;
        const grad = bgImg.closest(".story-gradient-cover");
        grad?.classList.remove("has-bg-photo");
        const badge = grad?.querySelector(".story-gradient-badge");
        if (badge) badge.hidden = true;
      };
    }
  }

  function renderReadingNavFooter(fp, prevFp, nextFp, shareBtnHtml = "") {
    return `
      <nav class="story-footer story-footer--reading${shareBtnHtml ? " has-share" : ""}" aria-label="篇目切換導覽">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${escapeHtml(prevFp)}" ${prevFp ? "" : "disabled"}>
          <span>← 上一篇</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${escapeHtml(fp)}" title="收合並返回列表">
            <span>收合</span>
          </button>
          <button type="button" class="action-btn reader-mode-toggle-btn reader-mode-exit-btn" data-toggle-reader-mode title="退出純淨閱讀排版">
            <span>退出閱讀</span>
          </button>
          ${shareBtnHtml}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${escapeHtml(nextFp)}" ${nextFp ? "" : "disabled"}>
          <span>下一篇 →</span>
        </button>
      </nav>
    `;
  }

  function renderExpandedActiveCard(item, fp, prevFp = "", nextFp = "") {
    const ctype = getContentType(item);
    const renderCoverSlot = window.TonerApp?.renderCoverSlotHtml;
    const renderExternalMedia = window.TonerApp?.renderExternalRelatedMediaHtml;
    const shareBtnHtml = renderEditionShareButtonHtml(item, fp, { expanded: true });

    if (ctype === "digest") {
      const digestText = item.background || item.digest || item.summary || "";
      const primaryLink = getDigestLink(item);
      const mediaInfo = typeof window.TonerApp?.extractRssMediaInfo === "function"
        ? window.TonerApp.extractRssMediaInfo(item)
        : null;
      const externalMediaHtml = typeof renderExternalMedia === "function" ? renderExternalMedia(item) : "";
      const digestParasHtml = formatParagraphsHtml(digestText, "story-paragraph");
      const tagsHtml = renderTopicKeywords(getTags(item));
      const readerBtnHtml = `<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="切換純淨閱讀排版"><span>${document.body.classList.contains("is-focus-reading-mode") ? "退出閱讀" : "閱讀"}</span></button>`;

      const timeStr = formatTime(item.published_at);
      const isoStr = toSafeIsoDateTime(item.published_at);
      const extraMeta = `<time class="story-time"${isoStr ? ` datetime="${escapeHtml(isoStr)}"` : ""} itemprop="datePublished">${escapeHtml(timeStr)}</time>`;
      const coverHtml = typeof renderCoverSlot === "function"
        ? renderCoverSlot(item, fp, "選讀", extraMeta, { headingTag: "h1", itemprop: "headline" })
        : "";

      const prependList = [];
      if (mediaInfo && !mediaInfo.isPrimarySource && primaryLink && isSafeHttpUrl(primaryLink.url)) {
        prependList.push({
          publisherId: primaryLink.publisherId || "",
          source: primaryLink.publisher || "原始來源",
          title: item.title || "報導原文",
          url: primaryLink.url,
        });
      }
      const relatedHtml = renderDigestRelatedLinks(item, prependList);
      const showStandaloneBtn = !externalMediaHtml && primaryLink && isSafeHttpUrl(primaryLink.url);

      const digestHasTags = getTags(item).length > 0;
      const digestClass = "story-card list-active-card list-active-card--digest is-hydrating-in";
      return `
        <article class="${digestClass}" data-fp="${escapeHtml(fp)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${coverHtml}
          <div class="story-tag-actions-row${digestHasTags ? "" : " is-tags-empty"}">
            ${tagsHtml}
            <div class="story-inline-actions">
              ${readerBtnHtml}
              ${shareBtnHtml}
            </div>
          </div>
          ${digestParasHtml ? `<div class="story-background story-digest-body" itemprop="articleBody">${digestParasHtml}</div>` : ""}
          ${
            showStandaloneBtn || externalMediaHtml || relatedHtml
              ? `
            <div class="story-footer--digest">
              ${showStandaloneBtn ? renderExternalLinkHtml(primaryLink.url, primaryLink.publisher) : ""}
              ${externalMediaHtml}
              ${relatedHtml}
            </div>
          `
              : ""
          }
          ${renderReadingNavFooter(fp, prevFp, nextFp, shareBtnHtml)}
        </article>
      `;
    }

    const isLoadingDetail = state.detailLoadingFp === fp && !state.detailCache.has(fp);
    const detailSource = state.detailCache.has(fp) ? state.detailCache.get(fp) : item;
    const isFull = Boolean(state.editionDetailExpanded);
    const srcCount = normalizeSources(detailSource).length;
    const leadText = buildShortLead(detailSource.background);
    const timeStr = formatTime(detailSource.published_at);
    const isoStr = toSafeIsoDateTime(detailSource.published_at);
    const extraMeta = `<time class="story-time"${isoStr ? ` datetime="${escapeHtml(isoStr)}"` : ""} itemprop="datePublished">${escapeHtml(timeStr)}</time><span class="story-source-count">${srcCount} 則來源</span>`;
    const coverHtml = typeof renderCoverSlot === "function"
      ? renderCoverSlot(detailSource, fp, "", extraMeta, { headingTag: "h1", itemprop: "headline" })
      : "";

    let bodySectionHtml = "";
    if (isLoadingDetail) {
      bodySectionHtml = `
        ${leadText ? `<p class="story-lead" itemprop="articleBody">${escapeHtml(leadText)}</p>` : ""}
        ${renderExpandedBodySkeleton()}
      `;
    } else if (isFull) {
      bodySectionHtml = renderExpandedBody(detailSource, shareBtnHtml);
    } else if (leadText) {
      bodySectionHtml = `<p class="story-lead" itemprop="articleBody">${escapeHtml(leadText)}</p>`;
    }

    const isShareTarget = state.highlightedFp === fp;

    return `
      <article class="story-card list-active-card ${isFull && !isLoadingDetail ? "is-expanded" : ""} ${isShareTarget ? "is-share-target" : ""} is-hydrating-in" data-fp="${escapeHtml(fp)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${coverHtml}
        ${bodySectionHtml}
        ${renderReadingNavFooter(fp, prevFp, nextFp, shareBtnHtml)}
      </article>
    `;
  }

  function setMetaContent(selector, attrName, attrValue, content) {
    let meta = document.querySelector(selector);
    if (!meta && content) {
      meta = document.createElement("meta");
      meta.setAttribute(attrName, attrValue);
      document.head.appendChild(meta);
    }
    if (meta) {
      meta.setAttribute("content", String(content || ""));
    }
  }

  function syncReaderDocumentMeta() {
    const brand = typeof getSiteBrand === "function" ? getSiteBrand() : state.siteConfig?.brand || {};
    const brandName = String(brand?.name || "Public News Excerpt Reader").trim();
    const defaultDesc = String(brand?.description || "").trim();

    let activeTitle = "";
    let activeDesc = "";
    let isArticle = false;

    if (state.view === "live" && state.activeItemFp) {
      const fp = state.activeItemFp;
      const item =
        state.detailCache.get(fp) ||
        (state.articles || []).find((a, i) => String(a?.fp || `item-${i}`) === fp) ||
        null;
      if (item && item.title) {
        activeTitle = String(item.title).trim();
        activeDesc = buildShortLead(item.background || item.digest || item.summary || "") || defaultDesc;
        isArticle = true;
      }
    } else if (state.view === "topics" && state.expandedTopicId) {
      const topic = (state.topics || []).find(
        (t, idx) => String(t?.id || `topic-${idx}`) === state.expandedTopicId
      );
      if (topic) {
        activeTitle = String(topic.issue_title || topic.title || "").trim();
        activeDesc = buildShortLead(topic.summary || topic.context || topic.latest_observation || "") || defaultDesc;
        isArticle = Boolean(activeTitle);
      }
    }

    const dashEl = els.introDashboard || document.getElementById("intro-dashboard");
    const weatherEl = els.introWeatherBlock || document.getElementById("intro-weather-block");
    const emergencyEl = els.introEmergencyBlock || document.getElementById("intro-emergency-block");
    if (weatherEl) weatherEl.setAttribute("role", "complementary");
    if (emergencyEl) emergencyEl.setAttribute("role", "complementary");

    if (isArticle && activeTitle) {
      document.title = `${activeTitle}｜${brandName}`;
      document.documentElement.setAttribute("data-reader-article", "true");
      if (dashEl) dashEl.setAttribute("role", "complementary");
      setMetaContent('meta[property="og:type"]', "property", "og:type", "article");
      setMetaContent('meta[property="og:title"]', "property", "og:title", activeTitle);
      if (activeDesc) {
        setMetaContent('meta[property="og:description"]', "property", "og:description", activeDesc);
        setMetaContent('meta[name="description"]', "name", "description", activeDesc);
      }
    } else {
      document.title = brandName;
      document.documentElement.removeAttribute("data-reader-article");
      if (dashEl) dashEl.removeAttribute("role");
      setMetaContent('meta[property="og:type"]', "property", "og:type", "website");
      setMetaContent('meta[property="og:title"]', "property", "og:title", brandName);
      if (defaultDesc) {
        setMetaContent('meta[property="og:description"]', "property", "og:description", defaultDesc);
        setMetaContent('meta[name="description"]', "name", "description", defaultDesc);
      }
    }
  }

  function renderStories() {
    if (!els.storyList) return;
    disconnectViewportObservers();
    syncReaderDocumentMeta();

    if (els.editionHeading) els.editionHeading.textContent = VIEW_LABELS[state.view] || "新聞";
    if (els.editionDate) {
      els.editionDate.textContent = state.editionDateYYMMDD
        ? formatFullEditionDate(state.editionDateYYMMDD)
        : formatFullEditionDate(getTaipeiTodayYYMMDD());
    }

    if (state.view === "about") return renderAboutPage();
    if (state.view === "timeline") return renderChronicleTimeline();
    if (state.view === "topics") {
      const visibleTopics = renderLongTermTopics() || [];
      bindMediaFallbackHandlers(els.storyList);
      observeScrollSentinel();

      const resolveCandidates =
        window.TonerApp?.resolveCoverPhotoCandidates || window.TonerApp?.resolveCoverPhotoUrl;
      if (typeof resolveCandidates === "function" && visibleTopics.length) {
        const topicById = new Map();
        visibleTopics.forEach((topic, idx) => {
          topicById.set(String(topic.id || `topic-${idx}`), topic);
        });

        const loadTopicCover = (cardEl) => {
          const id = cardEl?.getAttribute("data-toggle-topic") || "";
          const topic = topicById.get(id);
          if (!topic || cardEl.dataset.coverRequested === "1") return;
          cardEl.dataset.coverRequested = "1";
          resolveCandidates(topic, id).then((candidates) => {
            if (!candidates || (Array.isArray(candidates) && !candidates.length) || state.view !== "topics") return;
            const gradCard = cardEl.querySelector(".story-gradient-cover");
            if (gradCard && typeof window.TonerApp?.applyPhotoToCover === "function") {
              window.TonerApp.applyPhotoToCover(gradCard, candidates, "", { isHero: false });
            }
          });
        };

        const cards = [...els.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];
        if (typeof IntersectionObserver === "function") {
          cardViewportObserver = new IntersectionObserver(
            (entries, obs) => {
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                obs.unobserve(entry.target);
                loadTopicCover(entry.target);
              }
            },
            { rootMargin: "260px 0px", threshold: 0 }
          );
          for (const c of cards) cardViewportObserver.observe(c);
        } else {
          cards.slice(0, 8).forEach(loadTopicCover);
        }
      }
      return;
    }

    if (!state.feedsLoaded && !(state.articles || []).length) {
      els.storyList.innerHTML = renderStoryListSkeleton(6);
      return;
    }

    const list = getFilteredArticles();
    if (!list.length) {
      const showReset = !isAllCategoriesSelected();
      els.storyList.innerHTML = `
        <div class="empty-state">
          <p>目前篩選條件下沒有符合的報導。</p>
          ${showReset ? `<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">顯示全部分類</button></div>` : ""}
        </div>
      `;
      return;
    }

    const activeFp = state.activeItemFp;
    let storyLimit = Math.max(18, Number(state.visibleStoryCount) || 18);
    if (activeFp) {
      const activeIdx = list.findIndex((it, i) => String(it.fp || `item-${i}`) === activeFp);
      if (activeIdx >= storyLimit) {
        storyLimit = activeIdx + 6;
        state.visibleStoryCount = storyLimit;
      }
    }
    const visibleList = list.slice(0, storyLimit);
    const hasMoreStories =
      list.length > visibleList.length ||
      (Array.isArray(state.archivePendingPaths) && state.archivePendingPaths.length > 0);

    const isFocusReading = document.body.classList.contains("is-focus-reading-mode");
    const blocks = [];
    let digestBuffer = [];
    const flushDigests = () => {
      if (!digestBuffer.length) return;
      blocks.push(`<div class="digest-group" role="list" aria-label="新聞選讀清單">${digestBuffer.join("")}</div>`);
      digestBuffer = [];
    };

    const itemByFp = new Map();
    if (isFocusReading && activeFp) {
      const activeIdx = list.findIndex((it, i) => String(it.fp || `item-${i}`) === activeFp);
      if (activeIdx >= 0) {
        const activeItem = list[activeIdx];
        itemByFp.set(activeFp, activeItem);
        const prevItem = activeIdx > 0 ? list[activeIdx - 1] : null;
        const nextItem = activeIdx < list.length - 1 ? list[activeIdx + 1] : null;
        const prevFp = prevItem ? String(prevItem.fp || `item-${activeIdx - 1}`) : "";
        const nextFp = nextItem ? String(nextItem.fp || `item-${activeIdx + 1}`) : "";
        blocks.push(renderExpandedActiveCard(activeItem, activeFp, prevFp, nextFp));
      } else {
        blocks.push(renderStoryListSkeleton(1));
      }
    } else {
      visibleList.forEach((item, idx) => {
        const fp = String(item.fp || `item-${idx}`);
        itemByFp.set(fp, item);
        if (state.activeItemFp === fp) {
          flushDigests();
          const prevItem = idx > 0 ? list[idx - 1] : null;
          const nextItem = idx < list.length - 1 ? list[idx + 1] : null;
          const prevFp = prevItem ? String(prevItem.fp || `item-${idx - 1}`) : "";
          const nextFp = nextItem ? String(nextItem.fp || `item-${idx + 1}`) : "";
          blocks.push(renderExpandedActiveCard(item, fp, prevFp, nextFp));
          return;
        }
        if (getContentType(item) === "edition") {
          flushDigests();
          blocks.push(renderTwoLineEditionRow(item, fp));
        } else {
          digestBuffer.push(renderTwoLineDigestRow(item, fp));
        }
      });
      flushDigests();

      if (hasMoreStories) {
        blocks.push(`<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>`);
      }
    }

    els.storyList.innerHTML = blocks.join("");

    bindMediaFallbackHandlers(els.storyList);
    observeScrollSentinel();

    // 長文正刊於視窗附近非同步預載壓縮開源圖；其餘選讀僅先做好搜尋候選圖預備工作，點擊時再載圖
    const observeCards = [...els.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];
    if (typeof IntersectionObserver === "function" && observeCards.length) {
      cardViewportObserver = new IntersectionObserver(
        (entries, obs) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            obs.unobserve(entry.target);
            const fp = entry.target.getAttribute("data-fp") || "";
            const item = itemByFp.get(fp);
            if (!item) continue;
            if (getContentType(item) === "edition") {
              scheduleIdleCoverPreload(item, fp);
            } else {
              scheduleIdleCoverPrepare(item, fp);
            }
          }
        },
        { rootMargin: "160px 0px", threshold: 0 }
      );
      let digestObservedCount = 0;
      for (const card of observeCards) {
        const fp = card.getAttribute("data-fp") || "";
        if (!fp) continue;
        if (card.classList.contains("edition-preview-card")) {
          if (!scheduledPreloadFps.has(fp)) cardViewportObserver.observe(card);
        } else if (digestObservedCount < 16 && !scheduledPrepareFps.has(fp)) {
          digestObservedCount += 1;
          cardViewportObserver.observe(card);
        }
      }
    }

    if (activeFp) {
      const activeIdx = list.findIndex((it, i) => String(it.fp || `item-${i}`) === activeFp);
      const activeItem = activeIdx >= 0 ? list[activeIdx] : null;
      const targetItem =
        activeItem && state.detailCache.has(activeFp)
          ? state.detailCache.get(activeFp)
          : activeItem;

      const resolveCandidates =
        window.TonerApp?.resolveCoverPhotoCandidates || window.TonerApp?.resolveCoverPhotoUrl;
      if (targetItem && typeof resolveCandidates === "function") {
        resolveCandidates(targetItem, activeFp).then((candidates) => {
          if (!candidates || (Array.isArray(candidates) && !candidates.length) || state.activeItemFp !== activeFp) return;
          const slot = els.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(activeFp)}"]`);
          const gradCard = slot?.querySelector(".story-gradient-cover");
          if (gradCard && typeof window.TonerApp?.applyPhotoToCover === "function") {
            window.TonerApp.applyPhotoToCover(gradCard, candidates, "", { isHero: true });
          }
        });
      }

      // 長文正刊預載相鄰篇目圖片，其餘僅預備搜尋結果不提前載圖
      const prevItem = activeIdx > 0 ? list[activeIdx - 1] : null;
      const nextItem = activeIdx >= 0 && activeIdx < list.length - 1 ? list[activeIdx + 1] : null;
      for (const [adjItem, adjIdx] of [
        [nextItem, activeIdx + 1],
        [prevItem, activeIdx - 1],
      ]) {
        if (!adjItem) continue;
        const adjFp = String(adjItem.fp || `item-${adjIdx}`);
        if (getContentType(adjItem) === "edition") {
          scheduleIdleCoverPreload(adjItem, adjFp);
        } else {
          scheduleIdleCoverPrepare(adjItem, adjFp);
        }
      }
    }
  }

  function renderWeatherSvgIcon(iconType) {
    switch (iconType) {
      case "sun":
        return `<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>`;
      case "partly":
        return `<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>`;
      case "fog":
        return `<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>`;
      case "rain":
        return `<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>`;
      case "storm":
        return `<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>`;
      case "cloud":
      default:
        return `<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>`;
    }
  }

  function clearEmergencyBlockInteractiveAttrs(block) {
    if (!block) return;
    block.removeAttribute("role");
    block.removeAttribute("tabindex");
    block.removeAttribute("aria-expanded");
    block.removeAttribute("aria-label");
  }

  function renderIntroEmergencyBlock() {
    const block = els.introEmergencyBlock;
    const listEl = els.introEmergencyList;
    const metaEl = els.introEmergencyMeta;
    const toggleBtn = els.introEmergencyToggle;
    const controlsEl = els.introEmergencyControls;
    const catsEl = els.introEmergencyCats;
    const expiredBtn = els.introEmergencyExpiredToggle;
    if (!block || !listEl) return;

    const alertsCfg = (typeof getSiteConfig === "function" ? getSiteConfig() : state.siteConfig)?.frontend?.alerts || {};
    if (alertsCfg.enabled === false) {
      block.hidden = true;
      return;
    }
    block.hidden = false;
    const srcName = String(alertsCfg.source_name || "").trim();

    if (!state.introEmergencyLoaded) {
      block.classList.add("is-collapsed");
      block.classList.remove("is-clickable");
      clearEmergencyBlockInteractiveAttrs(block);
      if (metaEl) metaEl.textContent = "載入即時示警中";
      if (toggleBtn) toggleBtn.hidden = true;
      if (controlsEl) controlsEl.hidden = true;
      listEl.innerHTML = `
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="正在載入急難快報">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;
      return;
    }

    const errInfo = state.introEmergencyError;
    if (errInfo) {
      block.classList.remove("is-collapsed", "is-clickable");
      clearEmergencyBlockInteractiveAttrs(block);
      const errTime = errInfo.timestamp ? formatTime(errInfo.timestamp) : "";
      if (metaEl) {
        metaEl.textContent = errTime ? `來源讀取異常 · ${errTime}` : "來源讀取異常";
      }
      if (toggleBtn) toggleBtn.hidden = true;
      if (controlsEl) controlsEl.hidden = true;

      listEl.innerHTML = `
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">無法取得急難快報來源資料</div>
          <p class="intro-emergency-error-msg">${escapeHtml(errInfo.message || `${srcName || "示警"} ${errInfo.mode === "rss" ? "RSS" : "CSV"} 讀取失敗。`)}</p>
          <pre class="intro-emergency-error-detail">${escapeHtml(
            `[ERROR LOG] ${errInfo.timestamp || ""}\nURL: ${errInfo.url || ""}\nDetail: ${errInfo.detail || "Unknown error"}`
          )}</pre>
        </div>
      `;
      return;
    }

    const allAlerts = Array.isArray(state.introEmergencyAllAlerts) ? state.introEmergencyAllAlerts : [];
    const activeAlerts = Array.isArray(state.introEmergencyAlerts) ? state.introEmergencyAlerts : [];
    const expiredCount = allAlerts.filter((item) => item.isExpired).length;

    if (!state.introEmergencyExpanded) {
      const canExpand = allAlerts.length > 0;
      block.classList.add("is-collapsed");
      block.classList.toggle("is-clickable", canExpand);
      if (canExpand) {
        block.setAttribute("role", "button");
        block.setAttribute("tabindex", "0");
        block.setAttribute("aria-expanded", "false");
        block.setAttribute("aria-label", "急難快報，點擊展開完整示警清單");
      } else {
        clearEmergencyBlockInteractiveAttrs(block);
      }

      if (toggleBtn) {
        toggleBtn.hidden = true;
        toggleBtn.setAttribute("aria-expanded", "false");
      }
      if (controlsEl) controlsEl.hidden = true;

      if (!activeAlerts.length) {
        if (metaEl) {
          metaEl.textContent = expiredCount > 0 ? `目前無有效示警 · 含 ${expiredCount} 則逾期（點擊查看）` : "目前無有效示警";
        }
        listEl.innerHTML = `<div class="intro-emergency-empty">目前無有效示警</div>`;
        return;
      }

      const total = activeAlerts.length;
      const rawIdx = Number(state.introEmergencyTickerIdx) || 0;
      const tickerIdx = ((rawIdx % total) + total) % total;
      state.introEmergencyTickerIdx = tickerIdx;
      const current = activeAlerts[tickerIdx];
      const summaryText = current.summary || current.title || "";

      if (metaEl) {
        metaEl.textContent =
          total > 1 ? `生效中 ${total} 則 · ${tickerIdx + 1}/${total} · 點擊展開` : "生效中 1 則 · 點擊展開";
      }

      listEl.innerHTML = `
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${total > 1 ? "is-flipping" : ""}" data-ticker-index="${tickerIdx}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${escapeHtml(current.category)}</span>
            <p class="intro-emergency-ticker-summary">${escapeHtml(summaryText)}</p>
          </div>
        </div>
      `;
      return;
    }

    block.classList.remove("is-collapsed", "is-clickable");
    clearEmergencyBlockInteractiveAttrs(block);

    const categorySource = state.introEmergencyShowExpired ? allAlerts : activeAlerts;
    const categories = [];
    for (const item of categorySource) {
      const c = String(item?.category || "").trim();
      if (c && !categories.includes(c)) categories.push(c);
    }
    if (state.introEmergencyCategory !== "all" && !categories.includes(state.introEmergencyCategory)) {
      state.introEmergencyCategory = "all";
    }

    const filteredAlerts =
      typeof getFilteredEmergencyAlerts === "function" ? getFilteredEmergencyAlerts() : activeAlerts;

    const updatedStr = state.introEmergencyUpdatedAt ? formatTime(state.introEmergencyUpdatedAt) : "";
    if (metaEl) {
      const prefix = srcName ? `${srcName} ` : "";
      const baseMeta = activeAlerts.length
        ? `${prefix}生效中 ${activeAlerts.length} 則`
        : "目前無有效示警";
      metaEl.textContent = updatedStr ? `${baseMeta} · 更新 ${updatedStr}` : baseMeta;
    }

    if (controlsEl) {
      const showControls = allAlerts.length > 0;
      controlsEl.hidden = !showControls;
      if (showControls) {
        if (catsEl) {
          const chips = [
            { value: "all", label: `全部（${categorySource.length}）` },
            ...categories.map((catName) => ({
              value: catName,
              label: `${catName}（${categorySource.filter((it) => it.category === catName).length}）`,
            })),
          ];
          catsEl.innerHTML = chips
            .map(
              (chip) =>
                `<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${escapeHtml(chip.value)}" aria-pressed="${
                  state.introEmergencyCategory === chip.value ? "true" : "false"
                }">${escapeHtml(chip.label)}</button>`
            )
            .join("");
        }

        if (expiredBtn) {
          expiredBtn.hidden = expiredCount === 0;
          expiredBtn.setAttribute("aria-pressed", state.introEmergencyShowExpired ? "true" : "false");
          expiredBtn.textContent = state.introEmergencyShowExpired
            ? "僅看有效示警"
            : `顯示已過期（${expiredCount}）`;
        }
      }
    }

    if (toggleBtn) {
      toggleBtn.hidden = false;
      toggleBtn.setAttribute("aria-expanded", "true");
      toggleBtn.textContent = "收合快報";
    }

    if (!filteredAlerts.length) {
      const hasUserFilter =
        state.introEmergencyCategory !== "all" || Boolean(String(state.introEmergencyKeyword || "").trim());
      let emptyMsg = "目前無有效示警";
      if (hasUserFilter && categorySource.length > 0) {
        emptyMsg = "沒有符合目前類別或關鍵字條件的示警";
      } else if (!state.introEmergencyShowExpired && expiredCount > 0) {
        emptyMsg = `目前無有效示警（共 ${expiredCount} 筆資料皆已逾期）`;
      }
      listEl.innerHTML = `<div class="intro-emergency-empty">${escapeHtml(emptyMsg)}</div>`;
      return;
    }

    listEl.innerHTML = filteredAlerts
      .map((item) => {
        const updatedText = item.updatedAt ? `更新 ${formatTime(item.updatedAt)}` : "";
        const metaParts = [item.author || item.source, updatedText].filter(Boolean);
        const effStr = item.effectiveStr || item.effective || "";
        const expStr = item.expiresStr || item.expires || "";
        const windowStr =
          effStr && expStr
            ? `${effStr} ～ ${expStr}`
            : effStr
              ? `${effStr} 起`
              : expStr
                ? `至 ${expStr}`
                : "";
        const capHref = item.cap_url || item.url || "";
        const isCapAlert = /\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(capHref);
        const linkLabel = isCapAlert ? "查看原始 CAP 示警 ↗" : "查看原始示警 ↗";
        const linkHtml =
          capHref && isSafeHttpUrl(capHref)
            ? `<a class="intro-emergency-link" href="${escapeHtml(capHref)}" target="_blank" rel="noopener noreferrer">${linkLabel}</a>`
            : "";

        return `
          <div class="intro-emergency-item ${item.isExpired ? "is-expired" : ""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${escapeHtml(item.category)}</span>
              ${item.isExpired ? `<span class="intro-emergency-expired-tag">已過期</span>` : ""}
              <span>${escapeHtml(metaParts.join(" · "))}</span>
            </div>
            <h3 class="intro-emergency-title">${escapeHtml(item.title)}</h3>
            ${windowStr ? `<p class="intro-emergency-window">有效時段：${escapeHtml(windowStr)}</p>` : ""}
            ${item.summary ? `<p class="intro-emergency-summary">${escapeHtml(item.summary)}</p>` : ""}
            ${linkHtml}
          </div>
        `;
      })
      .join("");
  }

  function renderIntroWeatherBlock() {
    const weatherBlock = els.introWeatherBlock || document.getElementById("intro-weather-block");
    const gridEl = els.introWeatherGrid;
    const metaEl = els.introWeatherMeta;
    const noteEl = els.introWeatherNote;
    if (!gridEl) return;

    const weatherCfg = (typeof getSiteConfig === "function" ? getSiteConfig() : state.siteConfig)?.frontend?.weather || {};
    const hasLocations = Array.isArray(weatherCfg.locations) && weatherCfg.locations.length > 0;
    if (weatherCfg.enabled === false || !hasLocations) {
      if (weatherBlock) weatherBlock.hidden = true;
      return;
    }
    if (weatherBlock) weatherBlock.hidden = false;

    const regionLabel = String(weatherCfg.region_label || (typeof getSiteConfig === "function" ? getSiteConfig() : state.siteConfig)?.region?.name || "").trim() || "區域";
    const sourceLabel = String(weatherCfg.source_label || "Open-Meteo").trim() || "Open-Meteo";
    const emptyMsg = String(weatherCfg.empty_message || `暫時無法取得${regionLabel}七日氣象資料。`).trim();

    const w = state.introWeather;
    if (!w || !Array.isArray(w.days) || !w.days.length) {
      if (metaEl) metaEl.textContent = `${sourceLabel} · ${regionLabel}`;
      if (noteEl) {
        noteEl.hidden = true;
        noteEl.textContent = "";
      }
      if (!state.introWeatherLoaded) {
        gridEl.innerHTML = Array.from({ length: 7 }, (_, i) => `
          <div class="intro-weather-day is-skeleton ${i === 0 ? "is-today" : ""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");
        return;
      }
      gridEl.innerHTML = `<div class="intro-weather-empty">${escapeHtml(emptyMsg)}</div>`;
      return;
    }

    if (metaEl) {
      metaEl.textContent = `${w.regionLabel || regionLabel} · ${w.source || sourceLabel}`;
    }
    if (noteEl) {
      if (w.summaryNote) {
        noteEl.hidden = false;
        noteEl.textContent = w.summaryNote;
      } else {
        noteEl.hidden = true;
        noteEl.textContent = "";
      }
    }

    gridEl.innerHTML = w.days
      .slice(0, 7)
      .map((d) => {
        const tempStr =
          Number.isFinite(Number(d.tempLow)) && Number.isFinite(Number(d.tempHigh))
            ? `${d.tempLow}°–${d.tempHigh}°`
            : "—";
        const popStr = Number.isFinite(Number(d.popMax)) ? `降雨 ${d.popMax}%` : "";
        return `
          <div class="intro-weather-day ${d.isToday ? "is-today" : ""}">
            <span class="intro-weather-wd">${escapeHtml(d.weekday || "")}</span>
            <span class="intro-weather-date">${escapeHtml(d.dateLabel || d.date || "")}</span>
            ${renderWeatherSvgIcon(d.icon)}
            <span class="intro-weather-cond">${escapeHtml(d.condition || "")}</span>
            <span class="intro-weather-temp">${escapeHtml(tempStr)}</span>
            ${popStr ? `<span class="intro-weather-pop">${escapeHtml(popStr)}</span>` : ""}
          </div>
        `;
      })
      .join("");
  }

  function renderIntroSummaryBlock() {
    const bodyEl = els.introSummaryBody;
    const metaEl = els.introSummaryMeta;
    const toggleBtn = els.introSummaryToggle;
    const footEl = els.introSummaryFoot || document.getElementById("intro-summary-foot");
    if (!bodyEl) return;

    const data = state.introSummary;
    if (!data) {
      if (metaEl) metaEl.textContent = state.introSummaryLoaded ? "" : "載入彙整提要中";
      if (toggleBtn) toggleBtn.hidden = true;
      if (footEl) footEl.hidden = true;
      if (!state.introSummaryLoaded) {
        bodyEl.innerHTML = `
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="正在載入即時焦點新聞">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;
        return;
      }
      bodyEl.innerHTML = `<p class="intro-summary-lead">目前暫無即時焦點新聞紀錄。</p>`;
      return;
    }

    if (metaEl) {
      const timeLabel = data.updated_at ? ` · ${formatTime(data.updated_at)}` : "";
      metaEl.textContent = `${data.window_label || "過去 24 小時"}${timeLabel}`;
    }

    const highlights = Array.isArray(data.highlights) ? data.highlights : [];
    const fullSections = Array.isArray(data.full_sections) ? data.full_sections : [];
    const hasFull = fullSections.length > 0;

    if (footEl) {
      footEl.hidden = !hasFull;
    }
    if (toggleBtn) {
      toggleBtn.hidden = !hasFull;
      toggleBtn.setAttribute("aria-expanded", state.introSummaryExpanded ? "true" : "false");
      toggleBtn.textContent = state.introSummaryExpanded ? "收合完整彙整" : "展開完整彙整";
    }

    const highlightsHtml = highlights.length
      ? `<ul class="intro-summary-highlights">${highlights
          .slice(0, 3)
          .map(
            (h) => `
          <li class="intro-summary-highlight-item">
            ${renderSoftPill(h.category || "重點", "intro-summary-cat")}
            <span>${escapeHtml(h.text || h.summary || "")}</span>
          </li>`
          )
          .join("")}</ul>`
      : "";

    const fullHtml = hasFull
      ? `<div class="intro-summary-full" ${state.introSummaryExpanded ? "" : "hidden"}>
          ${fullSections
            .map(
              (sec) => `
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${renderSoftPill(sec.category || "綜合", "intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${escapeHtml(sec.headline || "")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${escapeHtml(sec.summary || "")}</p>
            </div>`
            )
            .join("")}
        </div>`
      : "";

    bodyEl.innerHTML = `
      <p class="intro-summary-lead">${escapeHtml(data.lead_summary || "")}</p>
      ${highlightsHtml}
      ${fullHtml}
    `;
  }

  function renderIntroFocusBlock() {
    const listEl = els.introFocusList;
    const metaEl = els.introFocusMeta;
    if (!listEl) return;

    if (!state.introFocusLocked) {
      if (metaEl) metaEl.textContent = "多源彙整精選";
      if (listEl.dataset.focusRenderKey === "skeleton") return;
      listEl.dataset.focusRenderKey = "skeleton";
      listEl.innerHTML = Array.from({ length: 4 }, () => `
        <div class="intro-focus-card is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <div class="intro-focus-skeleton-lines">
            <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
          </div>
        </div>
      `).join("");
      return;
    }

    const items = typeof getIntroFocusItems === "function" ? getIntroFocusItems(4) : [];
    const renderKey = items.length
      ? `items:${items.map((it) => `${it.fp}|${it.title}|${it.category}|${it.outletCount}`).join("||")}`
      : "empty";

    if (metaEl) {
      metaEl.textContent = items.length ? `高權重多源彙整精選 ${items.length} 則` : "近 72 小時內尚無精選";
    }

    if (listEl.dataset.focusRenderKey === renderKey) return;
    listEl.dataset.focusRenderKey = renderKey;

    if (!items.length) {
      if (focusViewportObserver) {
        focusViewportObserver.disconnect();
        focusViewportObserver = null;
      }
      listEl.innerHTML = `<div class="intro-focus-empty">近 72 小時內尚無可呈現的多源彙整焦點。</div>`;
      return;
    }

    const renderCover = window.TonerApp?.renderGradientCoverCardHtml;
    const resolveCandidates =
      window.TonerApp?.resolveCoverPhotoCandidates || window.TonerApp?.resolveCoverPhotoUrl;

    listEl.innerHTML = items
      .map((item) => {
        const coverTarget = item.sourceItem || item;
        const timeStr = item.publishedAt ? formatTime(item.publishedAt) : "";
        const extraMetaParts = [];
        if (timeStr) extraMetaParts.push(`<time class="story-time">${escapeHtml(timeStr)}</time>`);
        if (item.outletCount > 0) extraMetaParts.push(`<span class="story-gradient-tag">${item.outletCount} 則</span>`);
        const extraMeta = extraMetaParts.join("");

        const coverHtml =
          typeof renderCover === "function"
            ? renderCover(coverTarget, item.fp, item.category || "焦點", extraMeta)
            : `
              <div class="story-gradient-cover" data-gradient-cover-fp="${escapeHtml(item.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${escapeHtml(item.category || "焦點")}</span>
                  </div>
                  <div class="story-gradient-head-right">${extraMeta}</div>
                </div>
                <div class="story-gradient-cover-title">${escapeHtml(item.title)}</div>
              </div>
            `;

        return `
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${escapeHtml(item.fp)}">
            ${coverHtml}
          </button>
        `;
      })
      .join("");

    bindMediaFallbackHandlers(listEl);

    if (focusViewportObserver) {
      focusViewportObserver.disconnect();
      focusViewportObserver = null;
    }

    if (typeof resolveCandidates === "function") {
      const focusByFp = new Map();
      items.forEach((item) => {
        const fp = String(item.fp || "").trim();
        if (fp) focusByFp.set(fp, item);
      });

      const loadFocusCover = (cardEl) => {
        const fp = cardEl?.getAttribute("data-intro-focus-fp") || "";
        const item = focusByFp.get(fp);
        if (!item || cardEl.dataset.coverRequested === "1") return;
        cardEl.dataset.coverRequested = "1";
        const coverTarget = item.sourceItem || item;
        resolveCandidates(coverTarget, fp).then((candidates) => {
          if (!candidates || (Array.isArray(candidates) && !candidates.length)) return;
          const gradCard = cardEl.querySelector(".story-gradient-cover");
          if (gradCard && typeof window.TonerApp?.applyPhotoToCover === "function") {
            window.TonerApp.applyPhotoToCover(gradCard, candidates, "", { isHero: false });
          }
        });
      };

      const focusCards = [...listEl.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];
      if (typeof IntersectionObserver === "function" && focusCards.length) {
        focusViewportObserver = new IntersectionObserver(
          (entries, obs) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              obs.unobserve(entry.target);
              loadFocusCover(entry.target);
            }
          },
          { rootMargin: "280px 0px", threshold: 0 }
        );
        for (const fc of focusCards) focusViewportObserver.observe(fc);
      } else {
        focusCards.forEach(loadFocusCover);
      }
    }
  }

  function renderIntroDashboard() {
    renderIntroEmergencyBlock();
    renderIntroWeatherBlock();
    renderIntroSummaryBlock();
    renderIntroFocusBlock();
    if (typeof window.TonerApp?.syncNavDockState === "function") {
      requestAnimationFrame(() => window.TonerApp.syncNavDockState());
    }
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    applyPreferences,
    syncNavUI,
    updateTabIndicator,
    renderDashboard,
    renderStories,
    renderIntroDashboard,
    renderIntroEmergencyBlock,
    renderIntroWeatherBlock,
    renderIntroSummaryBlock,
    renderIntroFocusBlock,
  });
})();