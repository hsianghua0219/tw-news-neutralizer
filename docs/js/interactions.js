(() => {
  const {
    VIEW_ORDER,
    state,
    els,
    getContentType,
    loadSystemStatus,
    fetchGitHubRepoInfo,
    ensureArticleDetail,
    loadFeedsAndTopics,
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
  let emergencyTickerTimerId = null;

  const EMERGENCY_TICKER_INTERVAL_MS = 4500;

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

    state.navScrollPhase = nextPhase;
    navEl.setAttribute("data-nav-phase", nextPhase);
    document.body.setAttribute("data-nav-phase", nextPhase);
    spacerEl.classList.toggle("is-active", nextPhase === "bottom" || nextPhase === "top");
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
  }

  async function openListArticleByFp(fp, { forceScrollToTop = false } = {}) {
    if (!fp) return;

    const list = getFilteredArticles();
    const targetItem = list.find((it, i) => String(it.fp || `item-${i}`) === fp) || null;
    const isEdition = targetItem ? getContentType(targetItem) === "edition" : true;
    const needsDetailLoad =
      isEdition && !state.detailCache.has(fp) && !(targetItem && targetItem._fromFirestore);

    if (!forceScrollToTop) {
      titleScrollByFp.set(fp, Math.max(0, window.scrollY || window.pageYOffset || 0));
    }

    state.highlightedFp = "";
    state.activeItemFp = fp;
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
    state.view = nextView;
    state.highlightedFp = "";
    state.editionDetailExpanded = false;
    state.detailLoadingFp = "";
    state.activeItemFp = "";
    syncNavUI();
    renderStories();
    if (ensureMainVisible) {
      requestAnimationFrame(() => scrollToMainContentStart());
    }
  }

  async function openEditionArticleByFp(fp) {
    state.view = "live";
    state.highlightedFp = "";
    if (fp) {
      const visibleNow = getFilteredArticles().some(
        (it, i) => String(it.fp || `item-${i}`) === fp
      );
      if (!visibleNow && Array.isArray(state.defaultCategoryList) && state.defaultCategoryList.length) {
        state.activeCategories = new Set(state.defaultCategoryList);
      }
    }
    syncNavUI();
    if (!fp) {
      renderStories();
      scrollToMainContentStart();
      return;
    }
    await openListArticleByFp(fp, { forceScrollToTop: true });
  }

  function bindEvents() {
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
          }
          return;
        }

        const collapseTitleBtn = e.target.closest("[data-list-collapse]");
        if (collapseTitleBtn) {
          const fp = collapseTitleBtn.getAttribute("data-list-collapse") || "";
          if (state.activeItemFp === fp) {
            state.activeItemFp = "";
          }
          state.detailLoadingFp = "";
          state.highlightedFp = "";
          state.editionDetailExpanded = false;
          renderStories();
          restoreAfterCollapse(fp);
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
          await openEditionArticleByFp(fp);
          return;
        }

        const timelineLink = e.target.closest("[data-open-from-timeline]");
        if (timelineLink) {
          const fp = timelineLink.getAttribute("data-open-from-timeline") || "";
          await openEditionArticleByFp(fp);
        }
      });
    }

    document.addEventListener(
      "touchstart",
      (e) => {
        stopAutoScrollForUser();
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
      },
      { passive: true }
    );

    window.addEventListener("scroll", scheduleNavDockSync, { passive: true });

    window.addEventListener("resize", () => {
      measureLayoutMetrics();
      scheduleNavDockSync();
      requestAnimationFrame(updateTabIndicator);
    });

    if (typeof ResizeObserver === "function" && els.introDashboard) {
      const ro = new ResizeObserver(() => {
        scheduleNavDockSync();
      });
      ro.observe(els.introDashboard);
    }
  }

  async function init() {
    if (state.initialized) return;
    state.initialized = true;

    applyPreferences();
    bindEvents();

    // 若有本機 12 小時內 SWR 快照，立即水合；否則先繪製骨架避免空白等待
    hydrateFromSnapshot();
    syncNavUI();
    measureLayoutMetrics();
    renderIntroDashboard();
    renderStories();
    renderDashboard();
    syncNavDockState();
    syncEmergencyTickerTimer();
    requestAnimationFrame(updateTabIndicator);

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

    await statusPromise;
    renderDashboard();

    const introSummaryPromise = loadIntroDashboardData(() => {
      renderIntroSummaryBlock();
      renderIntroWeatherBlock();
      renderIntroFocusBlock();
      requestAnimationFrame(syncNavDockState);
    }).catch(() => {
      state.introSummaryLoaded = true;
      renderIntroSummaryBlock();
    });

    const feedsPromise = loadFeedsAndTopics(() => {
      renderStories();
      renderIntroFocusBlock();
      renderDashboard();
      requestAnimationFrame(syncNavDockState);
    }).catch(() => {
      state.feedsLoaded = true;
      renderStories();
      renderIntroFocusBlock();
    });

    await Promise.all([
      introSummaryPromise,
      feedsPromise,
      githubPromise,
      ncdrPromise,
      weatherPromise,
    ]);

    renderDashboard();
    renderIntroDashboard();
    syncNavDockState();
    requestAnimationFrame(updateTabIndicator);
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    syncNavDockState,
    measureLayoutMetrics,
    scrollToMainContentStart,
  });

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();