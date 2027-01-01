(() => {
  const {
    VIEW_ORDER,
    state,
    els,
    getContentType,
    loadSystemStatus,
    fetchGitHubRepoInfo,
    fetchJsonOrNull,
    ensureArticleDetail,
    loadFeedsAndTopics,
    loadPublisherRegistry,
    loadNcdrActiveAlerts,
    loadOpenMeteoTaiwan7Day,
    loadIntroDashboardData,
    hydrateFromSnapshot,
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
    getFilteredArticles,
    getTimelineNodes,
    getIntroFocusItems,
    lockIntroFocusItems,
    loadMoreArchiveEditions,
    loadAllRemainingArchiveEditions,
    preloadCoverForItem,
    prepareCoverCandidates,
    warmFrequentCoverCache,
    normalizeSafeArticleFile,
    buildArticleShareUrl,
    parseArticleDeepLink,
    loadSiteConfig,
    applySiteConfigToDom,
    getSiteBrand,
    escapeHtml,
  } = window.TonerApp;

  const titleScrollByFp = new Map();

  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let touchStartedInHorizontalScroll = false;

  let activeScrollRafId = null;
  let pendingAlignRafId = null;
  let navDockRafId = null;
  let isAutoScrolling = false;

  let measuredNavHeight = 48;
  let lastNavPhase = "";
  let indicatorTrackRafId = null;
  let emergencyTickerTimerId = null;
  let toastTimerId = null;
  let shareHighlightTimerId = null;
  let pendingDeepLink = null;
  let deepLinkOpenedFp = "";
  let deepLinkUserScrolled = false;
  const SCROLL_RESTORE_KEY = "toner_scroll_restore_v1";
  const VIEW_HASH_SET = new Set(["live", "topics", "timeline", "about"]);
  let scrollSaveTimerId = null;
  let pendingRestoreScroll = null;

  function parseViewFromHash(rawHash = window.location.hash) {
    const clean = String(rawHash || "").trim().replace(/^#/, "").toLowerCase();
    return VIEW_HASH_SET.has(clean) ? clean : "";
  }

  function hasArticleUrlMarker() {
    const hash = String(window.location.hash || "").toLowerCase();
    if (hash.startsWith("#article-") || hash.startsWith("#edition-") || hash.startsWith("#story-")) {
      return true;
    }
    const params = new URLSearchParams(window.location.search || "");
    return params.has("article") || params.has("edition") || params.has("file");
  }

  function getCleanViewUrl(view = state.view) {
    const safeView = VIEW_HASH_SET.has(view) ? view : "live";
    const params = new URLSearchParams(window.location.search || "");
    params.delete("article");
    params.delete("edition");
    params.delete("file");
    params.delete("view");
    const qs = params.toString();
    return `${window.location.pathname}${qs ? `?${qs}` : ""}#${safeView}`;
  }

  function replaceCleanViewUrl(view = state.view) {
    try {
      const target = getCleanViewUrl(view);
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (current !== target) {
        window.history.replaceState(null, "", target);
      }
    } catch {}
  }

  function setReadingModeUrl(fp) {
    if (!fp) return;
    try {
      const params = new URLSearchParams(window.location.search || "");
      params.delete("article");
      params.delete("edition");
      params.delete("file");
      const qs = params.toString();
      const target = `${window.location.pathname}${qs ? `?${qs}` : ""}#article-${encodeURIComponent(fp)}`;
      window.history.replaceState(null, "", target);
    } catch {}
  }

  function saveScrollRestoreState() {
    if (document.body.classList.contains("is-focus-reading-mode")) return;
    try {
      const payload = {
        view: VIEW_HASH_SET.has(state.view) ? state.view : "live",
        scrollY: Math.max(0, Math.round(window.scrollY || window.pageYOffset || 0)),
        ts: Date.now(),
      };
      sessionStorage.setItem(SCROLL_RESTORE_KEY, JSON.stringify(payload));
    } catch {}
  }

  function readScrollRestoreState() {
    try {
      const raw = sessionStorage.getItem(SCROLL_RESTORE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      const view = VIEW_HASH_SET.has(parsed.view) ? parsed.view : "live";
      const scrollY = Math.max(0, Number(parsed.scrollY) || 0);
      return { view, scrollY };
    } catch {
      return null;
    }
  }

  function applyPendingScrollRestore() {
    if (!pendingRestoreScroll) return;
    const target = pendingRestoreScroll;
    if (target.view !== state.view || document.body.classList.contains("is-focus-reading-mode")) {
      pendingRestoreScroll = null;
      return;
    }
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (target.scrollY <= maxY + 40 || state.feedsLoaded) {
      window.scrollTo({ top: Math.min(target.scrollY, Math.max(0, maxY)), behavior: "auto" });
      pendingRestoreScroll = null;
    }
  }

  const preloadedDetailFps = new Set();

  function scheduleDeferredWebFonts() {
    if (document.getElementById("toner-google-fonts-css")) return;
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn) {
      if (conn.saveData) return;
      const eff = String(conn.effectiveType || "").toLowerCase();
      if (eff === "slow-2g" || eff === "2g") return;
    }

    const injectFonts = () => {
      if (document.getElementById("toner-google-fonts-css")) return;
      const link = document.createElement("link");
      link.id = "toner-google-fonts-css";
      link.rel = "stylesheet";
      link.href =
        "https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;600;700&family=Noto+Serif+TC:wght@600;700;900&display=swap";
      document.head.appendChild(link);
    };

    const queueIdleInject = () => {
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(injectFonts, { timeout: 2200 });
      } else {
        setTimeout(injectFonts, 650);
      }
    };

    if (document.readyState === "complete") {
      queueIdleInject();
    } else {
      window.addEventListener("load", queueIdleInject, { once: true });
    }
  }

  function preloadIntentFromElement(targetEl) {
    if (!targetEl || typeof targetEl.closest !== "function") return;
    const topicEl = targetEl.closest("[data-toggle-topic]");
    if (topicEl) {
      const id = topicEl.getAttribute("data-toggle-topic") || "";
      if (!id) return;
      const topic = (state.topics || []).find((t, idx) => String(t?.id || `topic-${idx}`) === id);
      if (topic && typeof prepareCoverCandidates === "function") {
        prepareCoverCandidates(topic, id);
      }
      return;
    }

    const triggerEl = targetEl.closest(
      "[data-list-open], [data-nav-story-fp], [data-intro-focus-fp], [data-open-from-timeline], [data-open-edition-fp]"
    );
    if (!triggerEl) return;

    const fp =
      triggerEl.getAttribute("data-list-open") ||
      triggerEl.getAttribute("data-nav-story-fp") ||
      triggerEl.getAttribute("data-intro-focus-fp") ||
      triggerEl.getAttribute("data-open-from-timeline") ||
      triggerEl.getAttribute("data-open-edition-fp") ||
      "";
    if (!fp) return;

    let item = (state.articles || []).find((it, idx) => String(it?.fp || `item-${idx}`) === fp) || null;
    if (!item && triggerEl.hasAttribute("data-intro-focus-fp") && typeof getIntroFocusItems === "function") {
      const focusHit = getIntroFocusItems(4).find((f) => String(f?.fp || "") === fp);
      item = focusHit?.sourceItem || focusHit || null;
    }
    if (!item) return;

    const isEdition = getContentType(item) === "edition";
    if (isEdition) {
      if (typeof preloadCoverForItem === "function") {
        preloadCoverForItem(item, fp, { priority: "high", isHero: true });
      }
      if (
        !preloadedDetailFps.has(fp) &&
        !state.detailCache.has(fp) &&
        typeof ensureArticleDetail === "function"
      ) {
        preloadedDetailFps.add(fp);
        ensureArticleDetail(fp).catch(() => {});
      }
    } else if (typeof prepareCoverCandidates === "function") {
      // 其餘選讀僅做好搜尋候選圖預備工作，待點擊展開時才實際載入圖片
      prepareCoverCandidates(item, fp);
    }
  }

  const EMERGENCY_TICKER_INTERVAL_MS = 4500;
  const SHARE_ICON_SVG = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>`;
  const CHECK_ICON_SVG = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>`;

  function showToast(message, durationMs = 2400) {
    const toastEl = document.getElementById("site-toast");
    if (!toastEl || !message) return;
    if (toastTimerId !== null) {
      clearTimeout(toastTimerId);
      toastTimerId = null;
    }
    toastEl.textContent = String(message);
    toastEl.hidden = false;
    requestAnimationFrame(() => {
      toastEl.classList.add("is-visible");
    });
    toastTimerId = setTimeout(() => {
      toastEl.classList.remove("is-visible");
      setTimeout(() => {
        if (!toastEl.classList.contains("is-visible")) {
          toastEl.hidden = true;
        }
      }, 220);
      toastTimerId = null;
    }, durationMs);
  }

  async function copyTextToClipboard(text) {
    const value = String(text || "");
    if (!value) return false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  function flashShareButtonCopied(btnEl, label = "已複製連結") {
    if (!btnEl) return;
    const origLabel = btnEl.dataset.origLabel || btnEl.querySelector(".edition-share-label")?.textContent || "分享";
    btnEl.dataset.origLabel = origLabel;
    btnEl.classList.add("is-copied");
    btnEl.innerHTML = `${CHECK_ICON_SVG}<span class="edition-share-label">${label}</span>`;
    if (btnEl._copyResetTimer) clearTimeout(btnEl._copyResetTimer);
    btnEl._copyResetTimer = setTimeout(() => {
      btnEl.classList.remove("is-copied");
      btnEl.innerHTML = `${SHARE_ICON_SVG}<span class="edition-share-label">${btnEl.dataset.origLabel || origLabel}</span>`;
      btnEl._copyResetTimer = null;
    }, 2000);
  }

  async function handleShareArticle(btnEl) {
    const fp = String(btnEl?.getAttribute("data-share-fp") || "").trim();
    if (!fp) return;
    const attrFile = String(btnEl?.getAttribute("data-share-file") || "").trim();
    const cached = state.detailCache.get(fp);
    const listItem = (state.articles || []).find((a) => String(a?.fp || "").trim() === fp);
    const mergedItem = {
      ...(listItem || {}),
      ...(cached || {}),
      fp,
      article_file: cached?.article_file || listItem?.article_file || attrFile || "",
    };
    const shareUrl =
      typeof buildArticleShareUrl === "function" ? buildArticleShareUrl(mergedItem, fp) : window.location.href;
    if (!shareUrl) return;
    const brand = typeof getSiteBrand === "function" ? getSiteBrand() : {};
    const brandName = String(brand?.name || "Public News Excerpt Reader").trim();
    const shareSuffix = String(brand?.share_suffix || brandName).trim();
    const title = String(mergedItem.title || `${brandName}報導`).trim();

    const isCoarsePointer =
      typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

    if (isCoarsePointer && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title,
          text: `${title}｜${shareSuffix}`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    const copied = await copyTextToClipboard(shareUrl);
    if (copied) {
      flashShareButtonCopied(btnEl, "已複製");
      showToast("已複製新聞分享連結");
    } else {
      showToast("無法自動複製連結，請手動複製網址");
    }
  }

  function trackTabIndicatorDuringNavTransition(durationMs = 280) {
    if (indicatorTrackRafId !== null) {
      cancelAnimationFrame(indicatorTrackRafId);
      indicatorTrackRafId = null;
    }
    const startTime = performance.now();
    const tick = (now) => {
      updateTabIndicator({ immediate: true });
      if (now - startTime < durationMs) {
        indicatorTrackRafId = requestAnimationFrame(tick);
      } else {
        indicatorTrackRafId = null;
        updateTabIndicator({ immediate: true });
      }
    };
    indicatorTrackRafId = requestAnimationFrame(tick);
  }

  function syncEmergencyTickerTimer() {
    const canRotate =
      state.introEmergencyLoaded &&
      !state.introEmergencyError &&
      !state.introEmergencyExpanded &&
      Array.isArray(state.introEmergencyAlerts) &&
      state.introEmergencyAlerts.length > 1 &&
      (typeof document === "undefined" || !document.hidden);

    if (!canRotate) {
      if (emergencyTickerTimerId !== null) {
        clearInterval(emergencyTickerTimerId);
        emergencyTickerTimerId = null;
      }
      return;
    }

    if (emergencyTickerTimerId !== null) return;
    emergencyTickerTimerId = setInterval(() => {
      if (
        state.introEmergencyExpanded ||
        state.introEmergencyError ||
        !Array.isArray(state.introEmergencyAlerts) ||
        state.introEmergencyAlerts.length <= 1
      ) {
        syncEmergencyTickerTimer();
        return;
      }
      state.introEmergencyTickerIdx =
        ((Number(state.introEmergencyTickerIdx) || 0) + 1) % state.introEmergencyAlerts.length;
      renderIntroEmergencyBlock();
      requestAnimationFrame(syncNavDockState);
    }, EMERGENCY_TICKER_INTERVAL_MS);
  }

  function stopAutoScrollForUser() {
    if (activeScrollRafId !== null) {
      cancelAnimationFrame(activeScrollRafId);
      activeScrollRafId = null;
    }
    if (pendingAlignRafId !== null) {
      cancelAnimationFrame(pendingAlignRafId);
      pendingAlignRafId = null;
    }
    isAutoScrolling = false;
  }

  function prefersReducedMotion() {
    return typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function smoothScrollToY(targetY, duration = 260) {
    stopAutoScrollForUser();
    const startY = window.scrollY || window.pageYOffset || 0;
    const clampedTargetY = Math.max(0, targetY);
    const delta = clampedTargetY - startY;

    if (Math.abs(delta) < 2 || duration <= 0 || prefersReducedMotion()) {
      window.scrollTo({ top: clampedTargetY, behavior: "auto" });
      return;
    }

    isAutoScrolling = true;
    const startTime = performance.now();

    function step(now) {
      if (!isAutoScrolling) {
        activeScrollRafId = null;
        return;
      }

      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      window.scrollTo({ top: startY + delta * eased, behavior: "auto" });

      if (t < 1) {
        activeScrollRafId = requestAnimationFrame(step);
      } else {
        activeScrollRafId = null;
        isAutoScrolling = false;
      }
    }

    activeScrollRafId = requestAnimationFrame(step);
  }

  function measureLayoutMetrics() {
    const navEl = els.slotNav;
    if (navEl) {
      const nh = Math.round(navEl.getBoundingClientRect().height);
      if (nh > 0) measuredNavHeight = nh;
    }
    document.documentElement.style.setProperty("--nav-height", `${measuredNavHeight}px`);
  }

  function syncNavDockState() {
    const anchorEl = els.navDockAnchor;
    const navEl = els.slotNav;
    const spacerEl = els.navSpacer;
    if (!anchorEl || !navEl || !spacerEl) return;

    const anchorTop = anchorEl.getBoundingClientRect().top;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const navH = measuredNavHeight || 48;

    const bottomThreshold = vh - navH - 0.5;
    let nextPhase = "flowing";
    if (anchorTop > bottomThreshold) {
      nextPhase = "bottom";
    } else if (anchorTop <= 1) {
      nextPhase = "top";
    }

    const prevPhase = lastNavPhase;
    lastNavPhase = nextPhase;
    state.navScrollPhase = nextPhase;
    navEl.setAttribute("data-nav-phase", nextPhase);
    document.body.setAttribute("data-nav-phase", nextPhase);
    spacerEl.classList.toggle("is-active", nextPhase === "bottom" || nextPhase === "top");

    if (prevPhase !== nextPhase) {
      updateTabIndicator({ immediate: true });
      if (prevPhase === "top" || nextPhase === "top") {
        trackTabIndicatorDuringNavTransition(300);
      }
    }
  }

  function scheduleNavDockSync() {
    if (navDockRafId !== null) return;
    navDockRafId = requestAnimationFrame(() => {
      navDockRafId = null;
      syncNavDockState();
    });
  }

  function getTopMargin() {
    return (measuredNavHeight || 48) + 12;
  }

  function scrollToMainContentStart() {
    const anchorEl = els.navDockAnchor;
    if (!anchorEl) return;
    const currentY = window.scrollY || window.pageYOffset || 0;
    const anchorDocY = anchorEl.getBoundingClientRect().top + currentY;
    smoothScrollToY(Math.max(0, Math.round(anchorDocY)), 280);
  }

  function alignElementInView(selector, { forceScrollToTop = false } = {}) {
    if (!selector) return;
    stopAutoScrollForUser();
    const topMargin = getTopMargin();

    pendingAlignRafId = requestAnimationFrame(() => {
      pendingAlignRafId = requestAnimationFrame(() => {
        pendingAlignRafId = null;
        const targetEl = document.querySelector(selector);
        if (!targetEl) return;

        const rect = targetEl.getBoundingClientRect();
        const vh = window.innerHeight || document.documentElement.clientHeight || 0;
        const currentY = window.scrollY || window.pageYOffset || 0;
        const desiredTopY = Math.max(0, Math.round(rect.top + currentY - topMargin));

        if (forceScrollToTop) {
          smoothScrollToY(desiredTopY, 260);
          return;
        }

        const isOutOfComfortZone = rect.top < topMargin - 4 || rect.top > vh * 0.62;
        if (isOutOfComfortZone) {
          smoothScrollToY(desiredTopY, 240);
        }
      });
    });
  }

  function restoreAfterCollapse(fp) {
    const savedY = fp && titleScrollByFp.has(fp) ? titleScrollByFp.get(fp) : null;
    if (fp) titleScrollByFp.delete(fp);

    stopAutoScrollForUser();
    pendingAlignRafId = requestAnimationFrame(() => {
      pendingAlignRafId = null;
      const safeEscape =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(fp)
          : String(fp).replace(/["\\]/g, "\\$&");
      const rowEl = fp && els.storyList ? els.storyList.querySelector(`[data-fp="${safeEscape}"]`) : null;
      const topMargin = getTopMargin();
      const vh = window.innerHeight || document.documentElement.clientHeight || 0;

      if (rowEl) {
        const rect = rowEl.getBoundingClientRect();
        if (rect.top >= topMargin && rect.bottom <= vh - 32) {
          return;
        }
        const rowDocY = rect.top + (window.scrollY || window.pageYOffset || 0);
        const targetY =
          typeof savedY === "number"
            ? savedY
            : Math.max(0, Math.round(rowDocY - topMargin - 16));
        smoothScrollToY(targetY, 220);
        return;
      }

      if (typeof savedY === "number") {
        smoothScrollToY(savedY, 220);
      }
    });
  }

  function scrollToSavedPosition(key) {
    const savedY = key && titleScrollByFp.has(key) ? titleScrollByFp.get(key) : null;
    if (key) titleScrollByFp.delete(key);
    if (typeof savedY === "number") {
      stopAutoScrollForUser();
      pendingAlignRafId = requestAnimationFrame(() => {
        pendingAlignRafId = null;
        smoothScrollToY(savedY, 220);
      });
    }
  }

  function resetCategoriesToAll() {
    const defaults = Array.isArray(state.defaultCategoryList) ? state.defaultCategoryList : [];
    state.activeCategories = new Set(defaults);
    state.visibleStoryCount = 18;
    state.visibleTopicCount = 16;
    state.visibleTimelineCount = 36;
    syncNavUI();
    renderStories();
  }

  function focusCategory(cat) {
    const defaults = Array.isArray(state.defaultCategoryList) ? state.defaultCategoryList : [];
    const wasAll = defaults.length > 0 && defaults.every((c) => state.activeCategories.has(c));

    if (!wasAll && state.activeCategories.size === 1 && state.activeCategories.has(cat)) {
      state.activeCategories = new Set(defaults);
    } else {
      state.activeCategories = new Set([cat]);
    }

    state.visibleStoryCount = 18;
    state.visibleTopicCount = 16;
    state.visibleTimelineCount = 36;

    if (state.activeItemFp) {
      const stillExists = getFilteredArticles().some(
        (it, i) => String(it.fp || `item-${i}`) === state.activeItemFp
      );
      if (!stillExists) {
        state.activeItemFp = "";
        state.detailLoadingFp = "";
        state.editionDetailExpanded = false;
      }
    }

    syncNavUI();
    renderStories();

    if (
      Array.isArray(state.archivePendingPaths) &&
      state.archivePendingPaths.length > 0 &&
      typeof loadMoreArchiveEditions === "function"
    ) {
      const curCount =
        state.view === "live"
          ? getFilteredArticles().length
          : state.view === "timeline" && typeof getTimelineNodes === "function"
            ? getTimelineNodes().length
            : 99;
      if (curCount < 10) {
        loadMoreArchiveEditions({ batchSize: 5 }).catch(() => {});
      }
    }
  }

  async function openListArticleByFp(fp, { forceScrollToTop = false } = {}) {
    if (!fp) return;

    const list = getFilteredArticles();
    const targetItem = list.find((it, i) => String(it.fp || `item-${i}`) === fp) || null;
    const isEdition = targetItem ? getContentType(targetItem) === "edition" : true;
    const needsDetailLoad =
      isEdition && !state.detailCache.has(fp) && !(targetItem && targetItem.inline_detail === true);

    if (!forceScrollToTop) {
      titleScrollByFp.set(fp, Math.max(0, window.scrollY || window.pageYOffset || 0));
    }

    state.highlightedFp = "";
    state.activeItemFp = fp;
    if (document.body.classList.contains("is-focus-reading-mode")) {
      setReadingModeUrl(fp);
    } else if (hasArticleUrlMarker()) {
      replaceCleanViewUrl(state.view);
    }
    state.editionDetailExpanded = true;
    state.detailLoadingFp = needsDetailLoad ? fp : "";

    renderStories();

    const safeEscape =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(fp)
        : String(fp).replace(/["\\]/g, "\\$&");
    alignElementInView(`#story-list [data-fp="${safeEscape}"]`, { forceScrollToTop });

    if (needsDetailLoad) {
      await ensureArticleDetail(fp);
      if (state.detailLoadingFp === fp) {
        state.detailLoadingFp = "";
      }
      if (state.activeItemFp === fp) {
        renderStories();
        if (forceScrollToTop && !deepLinkUserScrolled) {
          alignElementInView(`#story-list [data-fp="${safeEscape}"]`, { forceScrollToTop: true });
        }
      }
    }
  }

  function switchView(nextView, { ensureMainVisible = false } = {}) {
    if (!nextView || !VIEW_ORDER.includes(nextView)) return;
    if (nextView === state.view) {
      if (ensureMainVisible && state.navScrollPhase !== "top") {
        scrollToMainContentStart();
      }
      return;
    }
    stopAutoScrollForUser();
    deepLinkOpenedFp = "";
    state.view = nextView;
    state.highlightedFp = "";
    state.editionDetailExpanded = false;
    state.timelineExpandedFp = "";
    state.detailLoadingFp = "";
    state.activeItemFp = "";
    document.body.classList.remove("is-focus-reading-mode");
    replaceCleanViewUrl(nextView);
    saveScrollRestoreState();
    syncNavUI();
    if (typeof state.deferredFeedLoader === "function") {
      const runLoader = state.deferredFeedLoader;
      state.deferredFeedLoader = null;
      runLoader();
    }
    renderStories();
    if (
      nextView === "timeline" &&
      Array.isArray(state.archivePendingPaths) &&
      state.archivePendingPaths.length > 0 &&
      typeof getTimelineNodes === "function" &&
      getTimelineNodes().length < 24 &&
      typeof loadMoreArchiveEditions === "function"
    ) {
      loadMoreArchiveEditions({ batchSize: 5 }).catch(() => {});
    }
    if (ensureMainVisible) {
      requestAnimationFrame(() => scrollToMainContentStart());
    }
  }

  async function ensureTopicLinkedEditionLoaded(topic, topicId) {
    if (!topic || typeof topic !== "object") return;
    const findEd = window.TonerApp?.findGeneratedEdition;
    const normSources = window.TonerApp?.normalizeSources;
    if (typeof findEd !== "function") return;

    const cleanId = String(topicId || "").trim();
    const stillActive = () =>
      state.view === "topics" && (!cleanId || state.expandedTopicId === cleanId);

    const hasLinkHints = Boolean(
      String(topic.edition_fp || topic.article_fp || "").trim() ||
      (Array.isArray(topic.source_fps) && topic.source_fps.some((x) => String(x || "").trim())) ||
      (typeof normSources === "function" && normSources(topic).length > 0)
    );

    let linkedEd = findEd(topic);
    if (
      !linkedEd &&
      hasLinkHints &&
      typeof loadMoreArchiveEditions === "function"
    ) {
      while (
        stillActive() &&
        !linkedEd &&
        Array.isArray(state.archivePendingPaths) &&
        state.archivePendingPaths.length > 0
      ) {
        const added = await loadMoreArchiveEditions({
          batchSize: 6,
          silentIfExpanded: true,
        }).catch(() => 0);
        if (!added && (!state.archivePendingPaths || !state.archivePendingPaths.length)) {
          break;
        }
        linkedEd = findEd(topic);
      }
    }

    if (!stillActive()) return;

    let shouldRender = Boolean(linkedEd?.fp);
    if (linkedEd?.fp && typeof ensureArticleDetail === "function") {
      const cached = state.detailCache.get(linkedEd.fp);
      if (!cached || !String(cached.background || "").trim()) {
        await ensureArticleDetail(linkedEd.fp).catch(() => null);
        shouldRender = true;
      }
    }

    if (shouldRender && stillActive()) {
      renderStories();
    }
  }

  let timelineJumpHighlightTimerId = null;

  function findTimelineNodeEl(fp) {
    if (!fp || !els.storyList) return null;
    const candidates = els.storyList.querySelectorAll("[data-timeline-node-fp]");
    for (const el of candidates) {
      if (el.getAttribute("data-timeline-node-fp") === fp) {
        return el;
      }
    }
    return null;
  }

  function findTimelineBubbleEl(fp) {
    if (!fp || !els.storyList) return null;
    const candidates = els.storyList.querySelectorAll("[data-timeline-bubble-fp]");
    for (const el of candidates) {
      if (el.getAttribute("data-timeline-bubble-fp") === fp) {
        return el;
      }
    }
    return null;
  }

  function alignTimelineBubbleArrow(fp) {
    const nodeEl = findTimelineNodeEl(fp);
    const bubbleEl = findTimelineBubbleEl(fp);
    if (!nodeEl || !bubbleEl) return;
    const linkEl = nodeEl.querySelector(".chronicle-link");
    if (!linkEl) return;
    const bubbleRect = bubbleEl.getBoundingClientRect();
    const linkRect = linkEl.getBoundingClientRect();
    if (bubbleRect.width <= 0) return;
    const rawOffset = Math.round(linkRect.left - bubbleRect.left + 16);
    const clamped = Math.max(18, Math.min(rawOffset, Math.round(bubbleRect.width - 36)));
    bubbleEl.style.setProperty("--bubble-arrow-left", `${clamped}px`);
  }

  async function toggleTimelineBubbleByFp(fp, { forceOpen = false } = {}) {
    const cleanFp = String(fp || "").trim();
    if (!cleanFp) return;

    const prevNodeEl = findTimelineNodeEl(cleanFp);
    const anchorTopBefore = prevNodeEl ? prevNodeEl.getBoundingClientRect().top : null;

    if (!forceOpen && state.timelineExpandedFp === cleanFp) {
      state.timelineExpandedFp = "";
      if (state.detailLoadingFp === cleanFp) state.detailLoadingFp = "";
      renderStories();
      const afterEl = findTimelineNodeEl(cleanFp);
      if (afterEl && anchorTopBefore !== null) {
        const delta = afterEl.getBoundingClientRect().top - anchorTopBefore;
        if (Math.abs(delta) > 1) window.scrollBy(0, delta);
      }
      return;
    }

    const baseItem = (state.articles || []).find(
      (it, i) => String(it?.fp || `item-${i}`).trim() === cleanFp
    ) || null;
    const isEdition = baseItem ? getContentType(baseItem) === "edition" : true;
    const needsDetailLoad =
      isEdition && !state.detailCache.has(cleanFp) && !(baseItem && baseItem.inline_detail === true);

    state.timelineExpandedFp = cleanFp;
    state.detailLoadingFp = needsDetailLoad ? cleanFp : "";
    renderStories();
    alignTimelineBubbleArrow(cleanFp);

    const afterEl = findTimelineNodeEl(cleanFp);
    if (afterEl && anchorTopBefore !== null) {
      const delta = afterEl.getBoundingClientRect().top - anchorTopBefore;
      if (Math.abs(delta) > 1) {
        window.scrollBy(0, delta);
      }
    }

    if (forceOpen) {
      const bubbleEl = findTimelineBubbleEl(cleanFp);
      if (bubbleEl) {
        const rect = bubbleEl.getBoundingClientRect();
        if (rect.top < 12 || rect.top > window.innerHeight - 120) {
          const prefersReduced =
            typeof window !== "undefined" &&
            typeof window.matchMedia === "function" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          (afterEl || bubbleEl).scrollIntoView({
            behavior: prefersReduced ? "auto" : "smooth",
            block: "start",
          });
        }
      }
    }

    if (needsDetailLoad) {
      await ensureArticleDetail(cleanFp);
      if (state.detailLoadingFp === cleanFp) {
        state.detailLoadingFp = "";
      }
      if (state.timelineExpandedFp === cleanFp && state.view === "timeline") {
        const currentEl = findTimelineNodeEl(cleanFp);
        const topBeforeHydrate = currentEl ? currentEl.getBoundingClientRect().top : null;
        renderStories();
        alignTimelineBubbleArrow(cleanFp);
        const afterHydrateEl = findTimelineNodeEl(cleanFp);
        if (afterHydrateEl && topBeforeHydrate !== null) {
          const delta = afterHydrateEl.getBoundingClientRect().top - topBeforeHydrate;
          if (Math.abs(delta) > 1) {
            window.scrollBy(0, delta);
          }
        }
      }
    }
  }

  async function jumpToTimelineNodeByFp(fp, articleFile = "") {
    const cleanFp = String(fp || "").trim();
    if (!cleanFp) return false;

    const safeFile =
      typeof normalizeSafeArticleFile === "function" ? normalizeSafeArticleFile(articleFile) : "";

    state.view = "timeline";
    state.timelineExpandedFp = "";
    state.detailLoadingFp = "";

    let nodes = getTimelineNodes();
    let targetIdx = nodes.findIndex((n) => n.id === cleanFp);

    if (targetIdx === -1) {
      const existsInAll = (state.articles || []).some(
        (it) => it && getContentType(it) === "edition" && String(it.fp || "").trim() === cleanFp
      );
      if (existsInAll && Array.isArray(state.defaultCategoryList) && state.defaultCategoryList.length) {
        state.activeCategories = new Set(state.defaultCategoryList);
        nodes = getTimelineNodes();
        targetIdx = nodes.findIndex((n) => n.id === cleanFp);
      }
    }

    if (targetIdx === -1 && safeFile && typeof fetchJsonOrNull === "function") {
      const loaded = await fetchJsonOrNull(`./${safeFile}`, { cache: "default" });
      if (loaded && typeof loaded === "object") {
        const doc = {
          ...loaded,
          fp: String(loaded.fp || cleanFp),
          content_type: loaded.content_type || "edition",
          article_file: loaded.article_file || `./${safeFile}`,
        };
        state.articles = [...(state.articles || []), doc].sort((a, b) =>
          String(b.published_at || "").localeCompare(String(a.published_at || ""))
        );
        state.detailCache.set(String(doc.fp), doc);
        nodes = getTimelineNodes();
        targetIdx = nodes.findIndex((n) => n.id === cleanFp);
        if (targetIdx === -1 && Array.isArray(state.defaultCategoryList) && state.defaultCategoryList.length) {
          state.activeCategories = new Set(state.defaultCategoryList);
          nodes = getTimelineNodes();
          targetIdx = nodes.findIndex((n) => n.id === cleanFp);
        }
      }
    }

    if (
      targetIdx === -1 &&
      Array.isArray(state.archivePendingPaths) &&
      state.archivePendingPaths.length > 0 &&
      typeof loadAllRemainingArchiveEditions === "function"
    ) {
      await loadAllRemainingArchiveEditions();
      nodes = getTimelineNodes();
      targetIdx = nodes.findIndex((n) => n.id === cleanFp);
      if (targetIdx === -1 && Array.isArray(state.defaultCategoryList) && state.defaultCategoryList.length) {
        state.activeCategories = new Set(state.defaultCategoryList);
        nodes = getTimelineNodes();
        targetIdx = nodes.findIndex((n) => n.id === cleanFp);
      }
    }

    if (targetIdx === -1) {
      return openEditionArticleByFp(cleanFp, safeFile);
    }

    const targetNode = nodes[targetIdx];
    const keepThreshold =
      state.timelineZoom === "year" ? 55 :
      state.timelineZoom === "month" ? 36 :
      state.timelineZoom === "week" ? 18 : 0;

    if (keepThreshold > 0 && Number(targetNode.weight || 0) < keepThreshold) {
      state.timelineZoom = "day";
    }

    const filteredNodes =
      state.timelineZoom === "year" ? nodes.filter((n) => n.weight >= 55) :
      state.timelineZoom === "month" ? nodes.filter((n) => n.weight >= 36) :
      state.timelineZoom === "week" ? nodes.filter((n) => n.weight >= 18) : nodes;

    const visibleIdx = filteredNodes.findIndex((n) => n.id === cleanFp);
    const effectiveIdx = visibleIdx >= 0 ? visibleIdx : targetIdx;
    if (visibleIdx === -1) {
      state.timelineZoom = "day";
    }

    const curLimit = Math.max(36, Number(state.visibleTimelineCount) || 36);
    if (effectiveIdx >= curLimit) {
      state.visibleTimelineCount = effectiveIdx + 8;
    }

    syncNavUI();
    renderStories();

    let targetEl = null;
    if (els.storyList) {
      const candidates = els.storyList.querySelectorAll("[data-timeline-node-fp]");
      for (const el of candidates) {
        if (el.getAttribute("data-timeline-node-fp") === cleanFp) {
          targetEl = el;
          break;
        }
      }
    }

    if (!targetEl) {
      return openEditionArticleByFp(cleanFp, safeFile);
    }

    if (timelineJumpHighlightTimerId !== null) {
      clearTimeout(timelineJumpHighlightTimerId);
      timelineJumpHighlightTimerId = null;
    }
    if (els.storyList) {
      for (const prev of els.storyList.querySelectorAll(".chronicle-item--jump-target")) {
        prev.classList.remove("chronicle-item--jump-target");
      }
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    targetEl.classList.add("chronicle-item--jump-target");
    targetEl.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "center" });
    const focusBtn = targetEl.querySelector(".chronicle-link");
    if (focusBtn && typeof focusBtn.focus === "function") {
      try {
        focusBtn.focus({ preventScroll: true });
      } catch {
        // ignore focus errors
      }
    }

    timelineJumpHighlightTimerId = setTimeout(() => {
      targetEl.classList.remove("chronicle-item--jump-target");
      timelineJumpHighlightTimerId = null;
    }, 2400);

    return true;
  }

  async function openEditionArticleByFp(fp, articleFile = "", { fromDeepLink = false } = {}) {
    const cleanFp = String(fp || "").trim();
    const safeFile =
      typeof normalizeSafeArticleFile === "function" ? normalizeSafeArticleFile(articleFile) : "";

    state.view = "live";
    state.highlightedFp = "";

    if (!cleanFp) {
      syncNavUI();
      renderStories();
      scrollToMainContentStart();
      return false;
    }

    let foundInAll = (state.articles || []).some((it, i) => String(it.fp || `item-${i}`) === cleanFp);
    if (!foundInAll && safeFile) {
      const loaded =
        typeof fetchJsonOrNull === "function" ? await fetchJsonOrNull(`./${safeFile}`, { cache: "default" }) : null;
      if (loaded && typeof loaded === "object") {
        const doc = {
          ...loaded,
          fp: String(loaded.fp || cleanFp),
          content_type: loaded.content_type || "edition",
          article_file: loaded.article_file || `./${safeFile}`,
        };
        state.articles = [...(state.articles || []), doc].sort((a, b) =>
          String(b.published_at || "").localeCompare(String(a.published_at || ""))
        );
        state.detailCache.set(String(doc.fp), doc);
        foundInAll = true;
      }
    }

    if (
      !foundInAll &&
      !safeFile &&
      Array.isArray(state.archivePendingPaths) &&
      state.archivePendingPaths.length > 0 &&
      typeof loadAllRemainingArchiveEditions === "function"
    ) {
      await loadAllRemainingArchiveEditions();
      foundInAll = (state.articles || []).some((it, i) => String(it.fp || `item-${i}`) === cleanFp);
    }

    if (!foundInAll) {
      syncNavUI();
      renderStories();
      return false;
    }

    const visibleNow = getFilteredArticles().some(
      (it, i) => String(it.fp || `item-${i}`) === cleanFp
    );
    if (!visibleNow && Array.isArray(state.defaultCategoryList) && state.defaultCategoryList.length) {
      state.activeCategories = new Set(state.defaultCategoryList);
    }

    if (fromDeepLink) {
      deepLinkUserScrolled = false;
      deepLinkOpenedFp = cleanFp;
      state.highlightedFp = cleanFp;
      document.body.classList.add("is-focus-reading-mode");
      if (shareHighlightTimerId !== null) {
        clearTimeout(shareHighlightTimerId);
      }
      shareHighlightTimerId = setTimeout(() => {
        if (state.highlightedFp === cleanFp) {
          state.highlightedFp = "";
          const escFp =
            typeof CSS !== "undefined" && typeof CSS.escape === "function"
              ? CSS.escape(cleanFp)
              : cleanFp.replace(/["\\]/g, "\\$&");
          const el = els.storyList?.querySelector(`[data-fp="${escFp}"]`);
          el?.classList.remove("is-share-target");
        }
        shareHighlightTimerId = null;
      }, 2400);
    }

    syncNavUI();
    await openListArticleByFp(cleanFp, { forceScrollToTop: true });
    requestAnimationFrame(() => {
      syncNavDockState();
      updateTabIndicator({ immediate: true });
    });
    return true;
  }

  async function forceClearCacheAndReload() {
    try {
      showToast("正在清除瀏覽器快取並重新載入...");
      if ("serviceWorker" in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.unregister();
        }
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        for (const key of keys) {
          await caches.delete(key);
        }
      }
      try {
        localStorage.removeItem("toner_swr_snapshot_v1");
      } catch {}
    } catch {}
    setTimeout(() => {
      window.location.reload();
    }, 280);
  }

  let ptrRefreshing = false;

  function ensurePullToRefreshIndicator() {
    let el = document.getElementById("ptr-indicator");
    if (el) return el;
    el = document.createElement("div");
    el.id = "ptr-indicator";
    el.className = "ptr-indicator";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.innerHTML = `
      <svg class="ptr-indicator-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
        <path d="M21 3v6h-6"/>
      </svg>
      <span class="ptr-indicator-text">下拉清除快取並重新整理</span>
    `;
    document.body.appendChild(el);
    return el;
  }

  function initPullToRefresh() {
    const PTR_THRESHOLD_PX = 68;
    const PTR_MAX_PX = 104;
    let tracking = false;
    let pulling = false;
    let startX = 0;
    let startY = 0;
    let pullPx = 0;

    const resetIndicator = () => {
      const el = document.getElementById("ptr-indicator");
      if (!el || ptrRefreshing) return;
      el.classList.remove("is-dragging", "is-visible", "is-ready");
      el.style.transform = "translate(-50%, -120%)";
      const icon = el.querySelector(".ptr-indicator-icon");
      if (icon) icon.style.transform = "";
      const text = el.querySelector(".ptr-indicator-text");
      if (text) text.textContent = "下拉清除快取並重新整理";
    };

    document.addEventListener(
      "touchstart",
      (e) => {
        if (ptrRefreshing || e.touches.length !== 1) return;
        const scrollTop = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
        if (scrollTop > 0) return;
        if (e.target.closest?.("dialog, input, textarea, select, pre, .intro-emergency-controls, .intro-weather-grid, .category-bar, .publication-tabs-track, .publication-nav-inner")) {
          return;
        }
        tracking = true;
        pulling = false;
        pullPx = 0;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
      },
      { passive: true }
    );

    document.addEventListener(
      "touchmove",
      (e) => {
        if (!tracking || ptrRefreshing || e.touches.length !== 1) return;
        const scrollTop = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
        if (scrollTop > 0 && !pulling) {
          tracking = false;
          return;
        }
        const t = e.touches[0];
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;

        if (!pulling && Math.abs(dx) > Math.abs(dy) * 1.2 && dy < 16) {
          tracking = false;
          return;
        }
        if (dy <= 0) {
          if (pulling) {
            pullPx = 0;
            resetIndicator();
          }
          return;
        }

        if (dy > 8 && e.cancelable) {
          e.preventDefault();
        }
        pulling = true;
        pullPx = Math.min(PTR_MAX_PX, dy * 0.48);

        const el = ensurePullToRefreshIndicator();
        const ready = pullPx >= PTR_THRESHOLD_PX;
        el.classList.add("is-dragging", "is-visible");
        el.classList.toggle("is-ready", ready);
        el.style.transform = `translate(-50%, ${Math.round(pullPx - 46)}px)`;

        const icon = el.querySelector(".ptr-indicator-icon");
        if (icon) {
          const deg = Math.min(270, Math.round((pullPx / PTR_THRESHOLD_PX) * 240));
          icon.style.transform = `rotate(${deg}deg)`;
        }
        const text = el.querySelector(".ptr-indicator-text");
        if (text) {
          text.textContent = ready ? "放開以清除快取並重新整理" : "下拉清除快取並重新整理";
        }
      },
      { passive: false }
    );

    const finishPull = () => {
      if (!tracking) return;
      tracking = false;
      if (!pulling) return;
      pulling = false;

      if (pullPx >= PTR_THRESHOLD_PX && !ptrRefreshing) {
        ptrRefreshing = true;
        const el = ensurePullToRefreshIndicator();
        el.classList.remove("is-dragging", "is-ready");
        el.classList.add("is-visible", "is-refreshing");
        el.style.transform = "translate(-50%, 16px)";
        const icon = el.querySelector(".ptr-indicator-icon");
        if (icon) icon.style.transform = "";
        const text = el.querySelector(".ptr-indicator-text");
        if (text) text.textContent = "正在清除快取並重新整理…";
        forceClearCacheAndReload();
      } else {
        pullPx = 0;
        resetIndicator();
      }
    };

    document.addEventListener("touchend", finishPull, { passive: true });
    document.addEventListener("touchcancel", finishPull, { passive: true });
  }

  function bindEvents() {
    initPullToRefresh();

    document.addEventListener("click", async (e) => {
      const clearCacheBtn = e.target.closest?.("#clear-cache-reload-btn, [data-clear-cache-reload]");
      if (!clearCacheBtn) return;
      e.preventDefault();
      await forceClearCacheAndReload();
    });

    const brandLink = document.querySelector(".brand-lockup");
    if (brandLink) {
      brandLink.addEventListener("click", (e) => {
        if ((window.scrollY || window.pageYOffset || 0) > 16) {
          e.preventDefault();
          smoothScrollToY(0, 280);
        }
      });
    }

    if (els.navBackTopBtn) {
      els.navBackTopBtn.addEventListener("click", () => {
        smoothScrollToY(0, 280);
      });
    }

    if (els.introEmergencyBlock) {
      els.introEmergencyBlock.addEventListener("click", (e) => {
        if (!state.introEmergencyLoaded || state.introEmergencyError) return;
        if (!Array.isArray(state.introEmergencyAllAlerts) || !state.introEmergencyAllAlerts.length) return;

        if (!state.introEmergencyExpanded) {
          state.introEmergencyExpanded = true;
          renderIntroEmergencyBlock();
          syncEmergencyTickerTimer();
          requestAnimationFrame(syncNavDockState);
          return;
        }

        if (e.target.closest("a, button, input, .intro-emergency-controls, .intro-emergency-item")) {
          return;
        }
        if (e.target.closest(".intro-block-head")) {
          state.introEmergencyExpanded = false;
          renderIntroEmergencyBlock();
          syncEmergencyTickerTimer();
          requestAnimationFrame(syncNavDockState);
        }
      });

      els.introEmergencyBlock.addEventListener("keydown", (e) => {
        if (state.introEmergencyExpanded) return;
        if (e.key !== "Enter" && e.key !== " ") return;
        if (!state.introEmergencyLoaded || state.introEmergencyError) return;
        if (!Array.isArray(state.introEmergencyAllAlerts) || !state.introEmergencyAllAlerts.length) return;
        e.preventDefault();
        state.introEmergencyExpanded = true;
        renderIntroEmergencyBlock();
        syncEmergencyTickerTimer();
        requestAnimationFrame(syncNavDockState);
      });
    }

    if (els.introEmergencyToggle) {
      els.introEmergencyToggle.addEventListener("click", (e) => {
        e.stopPropagation();
        state.introEmergencyExpanded = !state.introEmergencyExpanded;
        renderIntroEmergencyBlock();
        syncEmergencyTickerTimer();
        requestAnimationFrame(syncNavDockState);
      });
    }

    if (els.introEmergencyCats) {
      els.introEmergencyCats.addEventListener("click", (e) => {
        const catBtn = e.target.closest("[data-emergency-cat]");
        if (!catBtn) return;
        state.introEmergencyCategory = catBtn.getAttribute("data-emergency-cat") || "all";
        renderIntroEmergencyBlock();
        requestAnimationFrame(syncNavDockState);
      });
    }

    if (els.introEmergencySearch) {
      els.introEmergencySearch.addEventListener("input", (e) => {
        state.introEmergencyKeyword = String(e.target.value || "");
        renderIntroEmergencyBlock();
        requestAnimationFrame(syncNavDockState);
      });
    }

    if (els.introEmergencyExpiredToggle) {
      els.introEmergencyExpiredToggle.addEventListener("click", () => {
        state.introEmergencyShowExpired = !state.introEmergencyShowExpired;
        renderIntroEmergencyBlock();
        requestAnimationFrame(syncNavDockState);
      });
    }

    document.addEventListener("visibilitychange", syncEmergencyTickerTimer);

    if (els.introSummaryToggle) {
      els.introSummaryToggle.addEventListener("click", () => {
        state.introSummaryExpanded = !state.introSummaryExpanded;
        renderIntroSummaryBlock();
        requestAnimationFrame(syncNavDockState);
      });
    }

    if (els.introFocusList) {
      els.introFocusList.addEventListener("pointerover", (e) => preloadIntentFromElement(e.target));
      els.introFocusList.addEventListener("focusin", (e) => preloadIntentFromElement(e.target));
      els.introFocusList.addEventListener("touchstart", (e) => preloadIntentFromElement(e.target), { passive: true });
      els.introFocusList.addEventListener("click", async (e) => {
        const focusBtn = e.target.closest("[data-intro-focus-fp]");
        if (!focusBtn) return;
        const fp = focusBtn.getAttribute("data-intro-focus-fp") || "";
        await openEditionArticleByFp(fp);
      });
    }

    const closeToolsBtn = document.querySelector(".reader-tools-close");
    if (closeToolsBtn) {
      closeToolsBtn.addEventListener("click", () => {
        const detailsEl = closeToolsBtn.closest("details.news-controls-wrap");
        if (detailsEl) detailsEl.open = false;
      });
    }

    document.addEventListener("click", (e) => {
      const controlsWrap = els.controlsWrap || document.querySelector(".news-controls-wrap");
      if (controlsWrap && controlsWrap.open && !controlsWrap.contains(e.target)) {
        controlsWrap.open = false;
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const controlsWrap = els.controlsWrap || document.querySelector(".news-controls-wrap");
        if (controlsWrap && controlsWrap.open) {
          controlsWrap.open = false;
          return;
        }
        if (state.view === "timeline" && state.timelineExpandedFp) {
          const closingFp = state.timelineExpandedFp;
          state.timelineExpandedFp = "";
          if (state.detailLoadingFp === closingFp) state.detailLoadingFp = "";
          renderStories();
          const btn = findTimelineNodeEl(closingFp)?.querySelector(".chronicle-link");
          if (btn && typeof btn.focus === "function") {
            try {
              btn.focus({ preventScroll: true });
            } catch {}
          }
        }
      }
    });

    for (const btn of els.viewButtons) {
      btn.addEventListener("click", () =>
        switchView(btn.getAttribute("data-view"), { ensureMainVisible: true })
      );
    }

    if (els.catAllButton) {
      els.catAllButton.addEventListener("click", () => {
        stopAutoScrollForUser();
        resetCategoriesToAll();
      });
    }

    for (const btn of els.catButtons) {
      btn.addEventListener("click", () => {
        const cat = String(btn.getAttribute("data-cat") || "").trim();
        if (!cat) return;
        stopAutoScrollForUser();
        focusCategory(cat);
      });
    }

    for (const btn of els.zoomButtons) {
      btn.addEventListener("click", () => {
        const nextZoom = btn.getAttribute("data-zoom");
        if (!nextZoom || nextZoom === state.timelineZoom) return;
        stopAutoScrollForUser();
        state.timelineZoom = nextZoom;
        state.timelineExpandedFp = "";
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
        measureLayoutMetrics();
        syncNavDockState();
        requestAnimationFrame(updateTabIndicator);
      });
    }

    if (els.storyList) {
      els.storyList.addEventListener("pointerover", (e) => preloadIntentFromElement(e.target));
      els.storyList.addEventListener("focusin", (e) => preloadIntentFromElement(e.target));
      els.storyList.addEventListener("touchstart", (e) => preloadIntentFromElement(e.target), { passive: true });
      els.storyList.addEventListener("click", async (e) => {
        const resetCatBtn = e.target.closest("[data-cat-reset]");
        if (resetCatBtn) {
          stopAutoScrollForUser();
          resetCategoriesToAll();
          return;
        }

        const anchorBtn = e.target.closest("[data-scroll-anchor]");
        if (anchorBtn) {
          const targetId = anchorBtn.getAttribute("data-scroll-anchor") || "";
          const targetEl = targetId ? document.getElementById(targetId) : null;
          if (targetEl) {
            const desiredY = targetEl.getBoundingClientRect().top + window.scrollY - getTopMargin();
            smoothScrollToY(desiredY, 240);
          }
          return;
        }

        const topicBtn = e.target.closest("[data-toggle-topic]");
        if (topicBtn) {
          const id = topicBtn.getAttribute("data-toggle-topic") || "";
          const wasExpanded = state.expandedTopicId === id;
          if (!wasExpanded && id) {
            titleScrollByFp.set(`topic:${id}`, Math.max(0, window.scrollY || window.pageYOffset || 0));
          }
          state.expandedTopicId = wasExpanded ? "" : id;
          renderStories();
          if (id && wasExpanded) {
            scrollToSavedPosition(`topic:${id}`);
          } else if (id && !wasExpanded) {
            alignElementInView("#topic-dossier-panel", { forceScrollToTop: false });
            const targetTopic = (state.topics || []).find((t, idx) => String(t?.id || `topic-${idx}`) === id);
            if (targetTopic) {
              ensureTopicLinkedEditionLoaded(targetTopic, id);
            }
          }
          return;
        }

        const collapseTitleBtn = e.target.closest("[data-list-collapse]");
        if (collapseTitleBtn) {
          const fp = collapseTitleBtn.getAttribute("data-list-collapse") || "";
          deepLinkOpenedFp = "";
          if (state.activeItemFp === fp) {
            state.activeItemFp = "";
          }
          state.detailLoadingFp = "";
          state.highlightedFp = "";
          state.editionDetailExpanded = false;
          document.body.classList.remove("is-focus-reading-mode");
          replaceCleanViewUrl(state.view);
          if (typeof state.deferredFeedLoader === "function") {
            const runLoader = state.deferredFeedLoader;
            state.deferredFeedLoader = null;
            runLoader();
          }
          renderStories();
          restoreAfterCollapse(fp);
          return;
        }

        const readerToggleBtn = e.target.closest("[data-toggle-reader-mode]");
        if (readerToggleBtn) {
          e.preventDefault();
          const isFocus = document.body.classList.toggle("is-focus-reading-mode");
          if (isFocus && state.activeItemFp) {
            setReadingModeUrl(state.activeItemFp);
          } else {
            replaceCleanViewUrl(state.view);
            if (typeof state.deferredFeedLoader === "function") {
              const runLoader = state.deferredFeedLoader;
              state.deferredFeedLoader = null;
              runLoader();
            }
          }
          renderStories();
          if (isFocus) {
            const activeCard = document.querySelector(".story-card.list-active-card");
            if (activeCard) {
              activeCard.scrollIntoView({ behavior: "smooth", block: "start" });
            }
          }
          return;
        }

        const navStoryBtn = e.target.closest("[data-nav-story-fp]");
        if (navStoryBtn && !navStoryBtn.disabled) {
          const nextFp = navStoryBtn.getAttribute("data-nav-story-fp") || "";
          if (nextFp) {
            await openListArticleByFp(nextFp, { forceScrollToTop: true });
          }
          return;
        }

        const listOpenBtn = e.target.closest("[data-list-open]");
        if (listOpenBtn) {
          const fp = listOpenBtn.getAttribute("data-list-open") || "";
          if (!fp) return;
          await openListArticleByFp(fp, { forceScrollToTop: false });
          return;
        }

        const editionJumpLink = e.target.closest("[data-open-edition-fp]");
        if (editionJumpLink) {
          e.preventDefault();
          const fp = editionJumpLink.getAttribute("data-open-edition-fp") || "";
          const articleFile = editionJumpLink.getAttribute("data-open-edition-file") || "";
          await openEditionArticleByFp(fp, articleFile);
          return;
        }

        const shareBtn = e.target.closest("[data-share-fp]");
        if (shareBtn) {
          e.preventDefault();
          e.stopPropagation();
          await handleShareArticle(shareBtn);
          return;
        }

        const closeTimelineBubbleBtn = e.target.closest("[data-close-timeline-bubble]");
        if (closeTimelineBubbleBtn) {
          e.preventDefault();
          const closingFp = closeTimelineBubbleBtn.getAttribute("data-close-timeline-bubble") || state.timelineExpandedFp;
          state.timelineExpandedFp = "";
          if (state.detailLoadingFp === closingFp) state.detailLoadingFp = "";
          renderStories();
          const btn = findTimelineNodeEl(closingFp)?.querySelector(".chronicle-link");
          if (btn && typeof btn.focus === "function") {
            try {
              btn.focus({ preventScroll: true });
            } catch {}
          }
          return;
        }

        const timelineJumpNode = e.target.closest("[data-jump-timeline-fp]");
        if (timelineJumpNode) {
          e.preventDefault();
          const fp = timelineJumpNode.getAttribute("data-jump-timeline-fp") || "";
          const articleFile = timelineJumpNode.getAttribute("data-jump-timeline-file") || "";
          await jumpToTimelineNodeByFp(fp, articleFile);
          return;
        }

        const timelineLink = e.target.closest("[data-open-from-timeline]");
        if (timelineLink) {
          e.preventDefault();
          const fp = timelineLink.getAttribute("data-open-from-timeline") || "";
          const forceOpen = timelineLink.getAttribute("data-open-timeline-force") === "1";
          await toggleTimelineBubbleByFp(fp, { forceOpen });
        }
      });
    }

    document.addEventListener(
      "touchstart",
      (e) => {
        stopAutoScrollForUser();
        if (deepLinkOpenedFp) deepLinkUserScrolled = true;
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        touchStartedInHorizontalScroll = Boolean(
          e.target.closest(
            ".intro-emergency-controls, .intro-weather-grid, .category-bar, .publication-tabs-track, .publication-nav-inner, input, textarea, select, pre"
          )
        );
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        touchStartTime = performance.now();
      },
      { passive: true }
    );

    document.addEventListener(
      "touchend",
      (e) => {
        if (touchStartedInHorizontalScroll || !e.changedTouches.length) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;
        const totalDt = Math.max(1, performance.now() - touchStartTime);

        if (totalDt > 650) return;
        if (Math.abs(dx) < 75 || Math.abs(dx) < Math.abs(dy) * 1.8) return;

        const idx = VIEW_ORDER.indexOf(state.view);
        if (idx === -1) return;
        if (dx < 0 && idx < VIEW_ORDER.length - 1) {
          switchView(VIEW_ORDER[idx + 1]);
        } else if (dx > 0 && idx > 0) {
          switchView(VIEW_ORDER[idx - 1]);
        }
      },
      { passive: true }
    );

    window.addEventListener(
      "wheel",
      () => {
        stopAutoScrollForUser();
        if (deepLinkOpenedFp) deepLinkUserScrolled = true;
      },
      { passive: true }
    );

    window.addEventListener(
      "scroll",
      () => {
        scheduleNavDockSync();
        if (pendingRestoreScroll) {
          // 使用者主動滑動後不再強制拉回原儲存位置
          pendingRestoreScroll = null;
        }
        if (!document.body.classList.contains("is-focus-reading-mode")) {
          if (hasArticleUrlMarker()) {
            const activeFp = state.activeItemFp;
            if (!activeFp) {
              replaceCleanViewUrl(state.view);
            } else {
              const safeEsc =
                typeof CSS !== "undefined" && typeof CSS.escape === "function"
                  ? CSS.escape(activeFp)
                  : String(activeFp).replace(/["\\]/g, "\\$&");
              const cardEl = els.storyList?.querySelector(`[data-fp="${safeEsc}"]`);
              if (!cardEl) {
                replaceCleanViewUrl(state.view);
              } else {
                const rect = cardEl.getBoundingClientRect();
                if (rect.bottom < 0 || rect.top > window.innerHeight) {
                  replaceCleanViewUrl(state.view);
                }
              }
            }
          }
          if (scrollSaveTimerId !== null) clearTimeout(scrollSaveTimerId);
          scrollSaveTimerId = setTimeout(saveScrollRestoreState, 120);
        }
      },
      { passive: true }
    );

    window.addEventListener("pagehide", saveScrollRestoreState);
    window.addEventListener("beforeunload", saveScrollRestoreState);

    window.addEventListener("resize", () => {
      measureLayoutMetrics();
      scheduleNavDockSync();
      updateTabIndicator({ immediate: true });
    });

    window.addEventListener("hashchange", async () => {
      const nextView = parseViewFromHash();
      if (nextView) {
        if (nextView !== state.view || document.body.classList.contains("is-focus-reading-mode")) {
          switchView(nextView);
        }
        return;
      }
      const nextDeepLink = typeof parseArticleDeepLink === "function" ? parseArticleDeepLink() : null;
      if (!nextDeepLink?.fp) return;
      pendingDeepLink = nextDeepLink;
      const opened = await openEditionArticleByFp(nextDeepLink.fp, nextDeepLink.articleFile, {
        fromDeepLink: true,
      });
      if (opened) {
        pendingDeepLink = null;
      } else {
        showToast("找不到該篇新聞存檔，可能尚未同步或已移除");
      }
    });

    if (els.navBackTopBtn) {
      els.navBackTopBtn.addEventListener("transitionend", (e) => {
        if (e.propertyName === "width" || e.propertyName === "margin-right") {
          updateTabIndicator({ immediate: true });
        }
      });
    }

    if (typeof ResizeObserver === "function") {
      if (els.introDashboard) {
        const ro = new ResizeObserver(() => {
          scheduleNavDockSync();
        });
        ro.observe(els.introDashboard);
      }
      if (els.navInner) {
        const tabsRo = new ResizeObserver(() => {
          updateTabIndicator({ immediate: true });
        });
        tabsRo.observe(els.navInner);
      }
    }

    if (document.fonts && typeof document.fonts.ready?.then === "function") {
      document.fonts.ready.then(() => {
        updateTabIndicator({ immediate: true });
      });
    }

    bindSiteDialogsAndPWA();
  }

  let deferredInstallPrompt = null;

  function isRunningStandalone() {
    return (
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true
    );
  }

  function syncPwaInstalledUI(installed) {
    document.documentElement.setAttribute("data-pwa-installed", installed ? "true" : "false");
    const installBtns = document.querySelectorAll("[data-pwa-install]");
    for (const btn of installBtns) {
      btn.hidden = Boolean(installed);
    }
  }

  function renderPwaGuideHtml() {
    const ua = String(window.navigator.userAgent || "").toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    const isAndroid = /android/.test(ua);
    const isLineOrInApp = /line\/|fbav|fban|instagram|micromessenger/.test(ua);

    if (isLineOrInApp) {
      return `
        <p class="site-dialog-lead">您目前可能正在應用程式內建瀏覽器中開啟本網站。</p>
        <ol class="site-dialog-steps">
          <li>點擊右上角或右下角選單，選擇<strong>「以預設瀏覽器開啟」</strong>（Safari 或 Chrome）。</li>
          <li>切換至外部瀏覽器後，再點選<strong>「加入主畫面」</strong>即可像 App 一樣快速開啟。</li>
        </ol>
      `;
    }

    const brand = typeof getSiteBrand === "function" ? getSiteBrand() : {};
    const brandName = escapeHtml(String(brand?.name || "Public News Excerpt Reader").trim());
    const shortName = escapeHtml(String(brand?.short_name || brand?.name || "News Reader").trim());

    if (isIOS) {
      return `
        <p class="site-dialog-lead">將「${brandName}」加入 iPhone／iPad 主畫面，開啟更像原生閱讀器：</p>
        <ol class="site-dialog-steps">
          <li>點擊 Safari 工具列上的<strong>「分享」</strong>圖示
            <svg class="inline-guide-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L8 8m4-4l4 4"/><path d="M5 13v6a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6"/></svg>。
          </li>
          <li>往下滑動選單，選擇<strong>「加入主畫面」</strong>。</li>
          <li>確認名稱「${shortName}」後點擊右上角<strong>「新增」</strong>。</li>
        </ol>
      `;
    }

    if (isAndroid) {
      return `
        <p class="site-dialog-lead">將「${brandName}」安裝至手機主畫面，方便隨時閱讀即時焦點新聞：</p>
        <ol class="site-dialog-steps">
          <li>點擊瀏覽器右上角的<strong>「⋮」選單</strong>。</li>
          <li>選擇<strong>「加到主畫面」</strong>或<strong>「安裝應用程式」</strong>。</li>
          <li>依照畫面確認即可在桌面看到「${shortName}」圖示。</li>
        </ol>
      `;
    }

    return `
      <p class="site-dialog-lead">將「${brandName}」加入主畫面或桌面捷徑：</p>
      <ol class="site-dialog-steps">
        <li>點擊瀏覽器網址列右側的<strong>「安裝」圖示</strong>，或開啟瀏覽器選單。</li>
        <li>選擇<strong>「安裝${brandName}」</strong>或<strong>「加入主畫面」</strong>即可快速啟動。</li>
      </ol>
    `;
  }

  function openSiteDialog(dialogEl) {
    if (!dialogEl) return;
    if (typeof dialogEl.showModal === "function") {
      if (!dialogEl.open) dialogEl.showModal();
    } else {
      dialogEl.setAttribute("open", "");
    }
  }

  function closeSiteDialog(dialogEl) {
    if (!dialogEl) return;
    if (typeof dialogEl.close === "function") {
      if (dialogEl.open) dialogEl.close();
    } else {
      dialogEl.removeAttribute("open");
    }
  }

  function bindSiteDialogsAndPWA() {
    const aiDialog = document.getElementById("ai-notice-dialog");
    const pwaDialog = document.getElementById("pwa-install-dialog");
    const pwaBody = document.getElementById("pwa-install-dialog-body");

    syncPwaInstalledUI(isRunningStandalone());

    for (const btn of document.querySelectorAll("[data-ai-notice-open]")) {
      btn.addEventListener("click", () => {
        openSiteDialog(aiDialog);
      });
    }

    for (const dialog of [aiDialog, pwaDialog]) {
      if (!dialog) continue;
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog || e.target.closest("[data-dialog-close]")) {
          closeSiteDialog(dialog);
        }
      });
    }

    for (const btn of document.querySelectorAll("[data-pwa-install]")) {
      btn.addEventListener("click", async () => {
        if (deferredInstallPrompt) {
          const promptEvt = deferredInstallPrompt;
          deferredInstallPrompt = null;
          try {
            await promptEvt.prompt();
            const choice = await promptEvt.userChoice;
            if (choice && choice.outcome === "accepted") {
              syncPwaInstalledUI(true);
            }
            return;
          } catch {
            // 若原生安裝提示無法喚起，改以教學視窗引導
          }
        }
        if (pwaBody) {
          pwaBody.innerHTML = renderPwaGuideHtml();
        }
        openSiteDialog(pwaDialog);
      });
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (!isRunningStandalone()) {
        syncPwaInstalledUI(false);
      }
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      syncPwaInstalledUI(true);
      closeSiteDialog(pwaDialog);
    });

    if (
      "serviceWorker" in navigator &&
      (window.location.protocol === "https:" ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1")
    ) {
      const hadSwController = Boolean(navigator.serviceWorker.controller);
      let swRegistration = null;
      let lastSwUpdateCheckAt = 0;

      const checkSwUpdate = () => {
        if (!swRegistration) return;
        const now = Date.now();
        if (now - lastSwUpdateCheckAt < 60 * 1000) return;
        lastSwUpdateCheckAt = now;
        swRegistration.update().catch(() => {});
      };

      window.addEventListener("load", () => {
        lastSwUpdateCheckAt = Date.now();
        navigator.serviceWorker
          .register("./sw.js", { scope: "./", updateViaCache: "none" })
          .then((reg) => {
            swRegistration = reg;
          })
          .catch(() => {});
      });
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          checkSwUpdate();
        }
      });
      navigator.serviceWorker.addEventListener("message", (event) => {
        if (event.data?.type === "TONER_SW_UPDATED") {
          const nextVersion = String(event.data?.version || "").trim();
          if (!nextVersion) return;
          let prevVersion = "";
          try {
            prevVersion = localStorage.getItem("toner_sw_version") || "";
            localStorage.setItem("toner_sw_version", nextVersion);
          } catch {}
          if ((hadSwController || prevVersion) && nextVersion !== prevVersion) {
            const displayVersion = nextVersion.replace(/^toner-shell-/, "") || nextVersion;
            showToast(`已更新至最新版本 (${displayVersion})`);
          }
        }
      });
    }
  }

  async function init() {
    if (state.initialized) return;
    state.initialized = true;

    applyPreferences();
    bindEvents();
    if (typeof window.TonerApp?.initNotifications === "function") {
      window.TonerApp.initNotifications();
    }

    // 若有本機 12 小時內 SWR 快照，立即水合；否則先繪製骨架避免空白等待
    hydrateFromSnapshot();
    pendingDeepLink = typeof parseArticleDeepLink === "function" ? parseArticleDeepLink() : null;
    if (pendingDeepLink?.fp) {
      state.activeItemFp = pendingDeepLink.fp;
      document.body.classList.add("is-focus-reading-mode");
    } else {
      try {
        if ("scrollRestoration" in window.history) {
          window.history.scrollRestoration = "manual";
        }
      } catch {}
      const hashView = parseViewFromHash();
      const savedRestore = readScrollRestoreState();
      if (hashView) {
        state.view = hashView;
        if (savedRestore && savedRestore.view === hashView && savedRestore.scrollY > 0) {
          pendingRestoreScroll = savedRestore;
        }
      } else if (savedRestore) {
        state.view = savedRestore.view;
        if (savedRestore.scrollY > 0) {
          pendingRestoreScroll = savedRestore;
        }
      }
      replaceCleanViewUrl(state.view);
    }
    syncNavUI();
    measureLayoutMetrics();
    renderIntroDashboard();
    renderStories();
    renderDashboard();
    syncNavDockState();
    syncEmergencyTickerTimer();
    updateTabIndicator({ immediate: true });
    scheduleDeferredWebFonts();

    const tryResolvePendingDeepLink = async ({ isFinalAttempt = false } = {}) => {
      if (!pendingDeepLink?.fp) return;
      const target = pendingDeepLink;
      const opened = await openEditionArticleByFp(target.fp, target.articleFile, {
        fromDeepLink: true,
      });
      if (opened) {
        pendingDeepLink = null;
      } else if (isFinalAttempt) {
        pendingDeepLink = null;
        showToast("找不到該篇新聞存檔，可能尚未同步或已移除");
      }
    };

    if (pendingDeepLink?.fp) {
      await tryResolvePendingDeepLink({ isFinalAttempt: false });
    }

    if (typeof loadSiteConfig === "function") {
      await loadSiteConfig().catch(() => null);
    }
    if (typeof applySiteConfigToDom === "function") {
      applySiteConfigToDom();
    }
    if (typeof window.TonerApp?.syncNotificationUI === "function") {
      window.TonerApp.syncNotificationUI();
    }
    renderIntroDashboard();
    if (state.view === "about") {
      renderStories();
    }
    syncEmergencyTickerTimer();
    requestAnimationFrame(syncNavDockState);

    const isDeepLinkFocus = Boolean(pendingDeepLink?.fp);

    const startBackgroundFeedsAndDashboard = async () => {
      const ncdrPromise = loadNcdrActiveAlerts(() => {
        renderIntroEmergencyBlock();
        syncEmergencyTickerTimer();
        requestAnimationFrame(syncNavDockState);
      }).catch(() => {
        state.introEmergencyLoaded = true;
        renderIntroEmergencyBlock();
      });

      const weatherPromise = loadOpenMeteoTaiwan7Day(() => {
        renderIntroWeatherBlock();
        requestAnimationFrame(syncNavDockState);
      }).catch(() => {
        state.introWeatherLoaded = true;
        renderIntroWeatherBlock();
      });

      const githubPromise = fetchGitHubRepoInfo().catch(() => null);
      const statusPromise = loadSystemStatus().catch(() => null);
      const pubRegistryPromise =
        typeof loadPublisherRegistry === "function"
          ? loadPublisherRegistry()
              .then(() => {
                renderStories();
                renderIntroDashboard();
              })
              .catch(() => null)
          : Promise.resolve(null);

      await statusPromise;
      renderDashboard();

      const introSummaryPromise = loadIntroDashboardData(() => {
        renderIntroSummaryBlock();
        renderIntroWeatherBlock();
        requestAnimationFrame(syncNavDockState);
      }).catch(() => {
        state.introSummaryLoaded = true;
        renderIntroSummaryBlock();
      });

      const feedsPromise = loadFeedsAndTopics(async (info) => {
        if (!(info?.silentIfExpanded && state.activeItemFp)) {
          renderStories();
        }
        if (info?.isInitialStage || !state.introFocusLocked) {
          if (typeof lockIntroFocusItems === "function") {
            lockIntroFocusItems(4);
          }
          renderIntroFocusBlock();
        }
        renderDashboard();
        if (pendingDeepLink?.fp) {
          await tryResolvePendingDeepLink({ isFinalAttempt: false });
        }
        requestAnimationFrame(syncNavDockState);
      }).catch(() => {
        state.feedsLoaded = true;
        if (typeof lockIntroFocusItems === "function") {
          lockIntroFocusItems(4);
        }
        renderStories();
        renderIntroFocusBlock();
      });

      await Promise.all([
        pubRegistryPromise,
        introSummaryPromise,
        feedsPromise,
        githubPromise,
        ncdrPromise,
        weatherPromise,
      ]);
    };

    if (isDeepLinkFocus && !pendingDeepLink) {
      // 分享連結已直接取得該篇檔案，預設維持閱讀模式不載入清單；待使用者退出閱讀模式再載入
      state.deferredFeedLoader = () => {
        startBackgroundFeedsAndDashboard().catch(() => {});
      };
      if (typeof loadPublisherRegistry === "function") {
        await loadPublisherRegistry().catch(() => null);
      }
      renderStories();
    } else {
      await startBackgroundFeedsAndDashboard();
    }

    renderDashboard();
    renderIntroDashboard();
    if (pendingDeepLink?.fp) {
      await tryResolvePendingDeepLink({ isFinalAttempt: true });
    } else if (deepLinkOpenedFp && state.activeItemFp === deepLinkOpenedFp && !deepLinkUserScrolled) {
      const safeEscape =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(deepLinkOpenedFp)
          : String(deepLinkOpenedFp).replace(/["\\]/g, "\\$&");
      alignElementInView(`#story-list [data-fp="${safeEscape}"]`, { forceScrollToTop: true });
    } else {
      await handleNotificationTarget(window.location.href, { fromInit: true });
    }
    syncNavDockState();
    updateTabIndicator({ immediate: true });
    if (pendingRestoreScroll) {
      requestAnimationFrame(() => applyPendingScrollRestore());
    }

    if (typeof window.TonerApp?.evaluateAndNotify === "function") {
      window.TonerApp.evaluateAndNotify({ reason: "load" }).catch(() => {});
    }

    if (typeof warmFrequentCoverCache === "function") {
      const runWarm = () => {
        warmFrequentCoverCache().catch(() => {});
      };
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(runWarm, { timeout: 2500 });
      } else {
        setTimeout(runWarm, 1200);
      }
    }
  }

  async function handleNotificationTarget(rawUrl, { fromInit = false } = {}) {
    if (!rawUrl) return false;
    let parsed;
    try {
      parsed = new URL(rawUrl, window.location.href);
    } catch {
      return false;
    }
    if (parsed.origin !== window.location.origin) return false;

    const params = parsed.searchParams;
    const articleFp = String(params.get("article") || params.get("edition") || "").trim();
    const articleFile = String(params.get("file") || "").trim();
    const targetView = String(params.get("view") || "").trim().toLowerCase();
    const topicId = String(params.get("topic") || "").trim();
    const openAlerts = params.get("alerts") === "1";

    if (openAlerts) {
      state.introEmergencyExpanded = true;
      renderIntroEmergencyBlock();
      syncEmergencyTickerTimer();
      smoothScrollToY(0, 260);
      if (!fromInit) {
        try {
          window.history.replaceState(null, "", parsed.pathname + parsed.search);
        } catch {}
      }
      return true;
    }

    if (articleFp && !fromInit) {
      const opened = await openEditionArticleByFp(articleFp, articleFile, { fromDeepLink: true });
      if (opened) {
        try {
          window.history.replaceState(null, "", parsed.pathname + parsed.search);
        } catch {}
      }
      return opened;
    }

    if (targetView === "topics" || topicId) {
      state.view = "topics";
      state.activeItemFp = "";
      state.editionDetailExpanded = false;
      state.highlightedFp = "";
      if (topicId) {
        const hit = (state.topics || []).find(
          (t, idx) =>
            String(t?.id || `topic-${idx}`) === topicId ||
            String(t?.issue_title || t?.title || "").trim() === topicId
        );
        if (hit) {
          const hitIdx = (state.topics || []).indexOf(hit);
          state.expandedTopicId = String(hit.id || `topic-${hitIdx}`);
        } else {
          state.expandedTopicId = topicId;
        }
      }
      syncNavUI();
      renderStories();
      if (topicId) {
        alignElementInView("#topic-dossier-panel", { forceScrollToTop: true });
        const targetTopic = (state.topics || []).find(
          (t, idx) => String(t?.id || `topic-${idx}`) === state.expandedTopicId
        );
        if (targetTopic) {
          ensureTopicLinkedEditionLoaded(targetTopic, state.expandedTopicId);
        }
      } else {
        scrollToMainContentStart();
      }
      if (!fromInit) {
        try {
          window.history.replaceState(null, "", parsed.pathname + parsed.search);
        } catch {}
      }
      return true;
    }

    return false;
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    syncNavDockState,
    measureLayoutMetrics,
    scrollToMainContentStart,
    showToast,
    handleNotificationTarget,
  });

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();