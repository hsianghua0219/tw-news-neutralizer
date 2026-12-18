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

  async function openEditionArticleByFp(fp, articleFile = "") {
    state.view = "live";
    state.highlightedFp = "";
    if (fp) {
      const hasInAll = (state.articles || []).some((it, i) => String(it.fp || `item-${i}`) === fp);
      if (!hasInAll && articleFile && /^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(articleFile) && !articleFile.includes("..")) {
        const loaded = typeof fetchJsonOrNull === "function" ? await fetchJsonOrNull(articleFile, { cache: "default" }) : null;
        if (loaded && typeof loaded === "object") {
          const doc = { ...loaded, fp: String(loaded.fp || fp), content_type: loaded.content_type || "edition" };
          state.articles = [...(state.articles || []), doc].sort((a, b) =>
            String(b.published_at || "").localeCompare(String(a.published_at || ""))
          );
          state.detailCache.set(fp, doc);
        }
      }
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
          const articleFile = editionJumpLink.getAttribute("data-open-edition-file") || "";
          await openEditionArticleByFp(fp, articleFile);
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

    if (isIOS) {
      return `
        <p class="site-dialog-lead">將「臺灣觀聞摘錄」加入 iPhone／iPad 主畫面，開啟更像原生閱讀器：</p>
        <ol class="site-dialog-steps">
          <li>點擊 Safari 工具列上的<strong>「分享」</strong>圖示
            <svg class="inline-guide-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L8 8m4-4l4 4"/><path d="M5 13v6a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6"/></svg>。
          </li>
          <li>往下滑動選單，選擇<strong>「加入主畫面」</strong>。</li>
          <li>確認名稱「臺灣觀聞」後點擊右上角<strong>「新增」</strong>。</li>
        </ol>
      `;
    }

    if (isAndroid) {
      return `
        <p class="site-dialog-lead">將「臺灣觀聞摘錄」安裝至手機主畫面，方便隨時閱讀即時焦點新聞：</p>
        <ol class="site-dialog-steps">
          <li>點擊瀏覽器右上角的<strong>「⋮」選單</strong>。</li>
          <li>選擇<strong>「加到主畫面」</strong>或<strong>「安裝應用程式」</strong>。</li>
          <li>依照畫面確認即可在桌面看到「臺灣觀聞」圖示。</li>
        </ol>
      `;
    }

    return `
      <p class="site-dialog-lead">將「臺灣觀聞摘錄」加入主畫面或桌面捷徑：</p>
      <ol class="site-dialog-steps">
        <li>點擊瀏覽器網址列右側的<strong>「安裝」圖示</strong>，或開啟瀏覽器選單。</li>
        <li>選擇<strong>「安裝臺灣觀聞摘錄」</strong>或<strong>「加入主畫面」</strong>即可快速啟動。</li>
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
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
      });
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