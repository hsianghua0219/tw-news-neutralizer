(() => {
  const {
    VIEW_ORDER,
    state,
    els,
    fetchJsonOrNull,
    fetchGitHubRepoInfo,
    ensureArticleDetail,
    loadFeedsAndTopics,
    applyPreferences,
    syncNavUI,
    updateTabIndicator,
    renderDashboard,
    renderStories,
    getFilteredArticles,
  } = window.TonerApp;

  const titleScrollByFp = new Map();
  const MAX_AUTO_SCROLL_ROW_OFFSET = 5;
  const FAST_SWIPE_DISTANCE_PX = 260;
  const FAST_SWIPE_SPEED_PX_PER_MS = 1.15;
  const CONTINUOUS_SWIPE_WINDOW_MS = 350;

  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let lastMoveY = 0;
  let lastMoveTime = 0;
  let swipeLocked = false;
  let wasFastOrLargeSwipe = false;
  let lastTouchEndTime = 0;
  let inContinuousSwipe = false;
  let scrollDirection = 0; // 1 = 手指往下拉（頁面往上捲，看更上方新聞）, -1 = 手指往上推（頁面往下捲，看更下方新聞）

  let activeScrollRafId = null;
  let pendingAlignRafId = null;
  let isAutoScrolling = false;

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

  function smoothScrollToY(targetY, duration = 240) {
    stopAutoScrollForUser();
    const startY = window.scrollY || window.pageYOffset || 0;
    const clampedTargetY = Math.max(0, targetY);
    const delta = clampedTargetY - startY;

    if (Math.abs(delta) < 2 || duration <= 0) {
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

  function getTopMargin() {
    const navEl = document.getElementById("slot-nav");
    const isFixedTop = navEl && getComputedStyle(navEl).position === "fixed";
    const navHeight = isFixedTop && navEl ? navEl.getBoundingClientRect().height : 0;
    return navHeight + 10;
  }

  function capturePrevRowInfo(targetFp) {
    if (!els.storyList || !targetFp) return null;
    const rows = [...els.storyList.children];
    const targetIdx = rows.findIndex((el) => el.getAttribute("data-fp") === targetFp);
    if (targetIdx <= 0) return { isFirst: targetIdx === 0, prevFp: "", targetIdx };
    const prevEl = rows[targetIdx - 1];
    return {
      isFirst: false,
      prevFp: prevEl?.getAttribute("data-fp") || "",
      targetIdx,
    };
  }

  function getArticleIndexByFp(fp) {
    if (!fp) return -1;
    const list = getFilteredArticles();
    return list.findIndex((it, i) => String(it.fp || `item-${i}`) === fp);
  }

  function isBeyondFiveRowWindow(targetFp) {
    const targetIdx = getArticleIndexByFp(targetFp);
    if (targetIdx === -1) return false;

    const anchorFp = state.activeItemFp || detectTargetVisibleRowFp(scrollDirection);
    const anchorIdx = getArticleIndexByFp(anchorFp);
    if (anchorIdx === -1) return false;

    return Math.abs(targetIdx - anchorIdx) > MAX_AUTO_SCROLL_ROW_OFFSET;
  }

  function alignExpandedCardBelowPrevRow(targetFp, prevInfo, options = {}) {
    if (!els.storyList || !targetFp) return;
    if (options.skipScroll) return;

    stopAutoScrollForUser();
    const topMargin = getTopMargin();

    pendingAlignRafId = requestAnimationFrame(() => {
      pendingAlignRafId = requestAnimationFrame(() => {
        pendingAlignRafId = null;
        const targetEl = els.storyList.querySelector(`[data-fp="${CSS.escape(targetFp)}"]`);
        if (!targetEl) return;

        const targetTopDocY = targetEl.getBoundingClientRect().top + window.scrollY;
        const currentScrollY = window.scrollY || window.pageYOffset || 0;

        let desiredY = targetTopDocY - topMargin;

        if (prevInfo && !prevInfo.isFirst && prevInfo.prevFp) {
          const prevEl = els.storyList.querySelector(`[data-fp="${CSS.escape(prevInfo.prevFp)}"]`);
          if (prevEl) {
            const prevRect = prevEl.getBoundingClientRect();
            const prevTopDocY = prevRect.top + window.scrollY;
            const prevBottomDocY = prevRect.bottom + window.scrollY;

            const keepPrevTopY = prevTopDocY - topMargin;
            const keepPrevAndTargetStartY = prevBottomDocY - topMargin + 8;
            desiredY = Math.min(keepPrevTopY, keepPrevAndTargetStartY);
          }
        }

        if (desiredY < currentScrollY - window.innerHeight * 0.65) {
          desiredY = Math.max(0, targetTopDocY - topMargin);
        }

        smoothScrollToY(desiredY, 240);
      });
    });
  }

  function scrollToSavedTitlePosition(fp) {
    const savedY = fp && titleScrollByFp.has(fp) ? titleScrollByFp.get(fp) : null;
    if (fp) titleScrollByFp.delete(fp);
    if (typeof savedY === "number") {
      stopAutoScrollForUser();
      pendingAlignRafId = requestAnimationFrame(() => {
        pendingAlignRafId = null;
        smoothScrollToY(savedY, 220);
      });
    }
  }

  function syncHighlightDom() {
    if (!els.storyList) return;
    const rows = els.storyList.querySelectorAll(".list-two-line[data-fp]");
    for (const row of rows) {
      const fp = row.getAttribute("data-fp") || "";
      row.classList.toggle("is-swipe-highlight", Boolean(state.highlightedFp && fp === state.highlightedFp));
    }
  }

  // 依據捲動方向篩選安全區內的完整清單列：
  // 1. 往下捲（dir < 0）：排除目前展開列及更上方的列，直接選第一筆完整可見列（不跳篇抓第二個）
  // 2. 往上捲（dir > 0）：排除目前展開列及更下方的列，選最靠近基準列上方的那一筆
  function detectTargetVisibleRowFp(dir = scrollDirection) {
    if (!els.storyList) return "";
    const viewHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    const topSafe = getTopMargin();
    const bottomSafe = viewHeight - 8;

    const allChildren = [...els.storyList.children];
    const activeDomIdx = state.activeItemFp
      ? allChildren.findIndex((el) => el.getAttribute("data-fp") === state.activeItemFp)
      : -1;

    const fullyVisibleRows = [];
    for (let i = 0; i < allChildren.length; i += 1) {
      const el = allChildren[i];
      if (!el.classList.contains("list-two-line")) continue;

      if (activeDomIdx !== -1) {
        if (dir < 0 && i <= activeDomIdx) continue;
        if (dir > 0 && i >= activeDomIdx) continue;
      }

      const rect = el.getBoundingClientRect();
      const isFullyInsideSafeArea = rect.top >= topSafe && rect.bottom <= bottomSafe;
      if (isFullyInsideSafeArea) {
        fullyVisibleRows.push(el);
      }
    }

    if (!fullyVisibleRows.length) return "";

    if (dir > 0) {
      // 往上捲看上方新聞：取基準列上方最接近的那一筆；若無展開基準列則取安全區第 1 筆
      const picked = activeDomIdx !== -1 ? fullyVisibleRows[fullyVisibleRows.length - 1] : fullyVisibleRows[0];
      return picked.getAttribute("data-fp") || "";
    }

    if (dir < 0) {
      // 往下捲看下方新聞：直接取安全區內第 1 筆合格清單列，避免跳過一篇抓到第二個
      return fullyVisibleRows[0].getAttribute("data-fp") || "";
    }

    const fallback = fullyVisibleRows[1] || fullyVisibleRows[0];
    return fallback.getAttribute("data-fp") || "";
  }

  function switchView(nextView) {
    if (!nextView || !VIEW_ORDER.includes(nextView) || nextView === state.view) return;
    stopAutoScrollForUser();
    state.view = nextView;
    state.freeScrollMode = false;
    state.highlightedFp = "";
    state.editionDetailExpanded = false;
    state.activeItemFp = "";
    scrollDirection = 0;
    syncNavUI();
    renderStories();
  }

  async function openEditionArticleByFp(fp) {
    state.view = "editions";
    state.freeScrollMode = false;
    state.highlightedFp = "";
    syncNavUI();
    if (!fp) {
      renderStories();
      return;
    }
    const skipScroll = isBeyondFiveRowWindow(fp);
    const prevInfo = capturePrevRowInfo(fp);
    titleScrollByFp.set(fp, Math.max(0, window.scrollY));
    state.activeItemFp = fp;
    state.editionDetailExpanded = true;
    await ensureArticleDetail(fp);
    renderStories();
    alignExpandedCardBelowPrevRow(fp, prevInfo, { skipScroll });
  }

  function bindEvents() {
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

    for (const btn of els.viewButtons) {
      btn.addEventListener("click", () => switchView(btn.getAttribute("data-view")));
    }

    for (const btn of els.catButtons) {
      btn.addEventListener("click", () => {
        const cat = String(btn.getAttribute("data-cat") || "").trim();
        if (!cat) return;
        stopAutoScrollForUser();
        if (state.activeCategories.has(cat)) {
          state.activeCategories.delete(cat);
        } else {
          state.activeCategories.add(cat);
        }
        if (state.activeItemFp) {
          const stillExists = getFilteredArticles().some((it, i) => String(it.fp || `item-${i}`) === state.activeItemFp);
          if (!stillExists) {
            state.activeItemFp = "";
            state.editionDetailExpanded = false;
          }
        }
        syncNavUI();
        renderStories();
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
      });
    }

    if (els.storyList) {
      els.storyList.addEventListener("click", async (e) => {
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
            titleScrollByFp.set(`topic:${id}`, Math.max(0, window.scrollY));
          }
          state.expandedTopicId = wasExpanded ? "" : id;
          renderStories();
          if (id && wasExpanded) {
            scrollToSavedTitlePosition(`topic:${id}`);
          }
          return;
        }

        const collapseTitleBtn = e.target.closest("[data-list-collapse]");
        if (collapseTitleBtn) {
          const fp = collapseTitleBtn.getAttribute("data-list-collapse") || "";
          if (state.activeItemFp === fp) {
            state.activeItemFp = "";
          }
          state.highlightedFp = "";
          state.editionDetailExpanded = false;
          state.freeScrollMode = true;
          renderStories();
          scrollToSavedTitlePosition(fp);
          return;
        }

        const listOpenBtn = e.target.closest("[data-list-open]");
        if (listOpenBtn) {
          const fp = listOpenBtn.getAttribute("data-list-open") || "";
          if (!fp) return;
          const skipScroll = isBeyondFiveRowWindow(fp);
          const prevInfo = capturePrevRowInfo(fp);
          titleScrollByFp.set(fp, Math.max(0, window.scrollY));
          state.freeScrollMode = false;
          state.highlightedFp = "";
          state.activeItemFp = fp;
          state.editionDetailExpanded = false;
          renderStories();
          alignExpandedCardBelowPrevRow(fp, prevInfo, { skipScroll });
          return;
        }

        const editionExpandBtn = e.target.closest("[data-edition-expand]");
        if (editionExpandBtn) {
          const fp = editionExpandBtn.getAttribute("data-edition-expand") || "";
          if (!fp) return;
          const isClosing = state.editionDetailExpanded && state.activeItemFp === fp;
          if (!isClosing) {
            const skipScroll = isBeyondFiveRowWindow(fp);
            const prevInfo = capturePrevRowInfo(fp);
            if (!titleScrollByFp.has(fp)) {
              titleScrollByFp.set(fp, Math.max(0, window.scrollY));
            }
            state.activeItemFp = fp;
            state.editionDetailExpanded = true;
            await ensureArticleDetail(fp);
            renderStories();
            alignExpandedCardBelowPrevRow(fp, prevInfo, { skipScroll });
          } else {
            state.editionDetailExpanded = false;
            renderStories();
            scrollToSavedTitlePosition(fp);
          }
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

    document.addEventListener("touchstart", (e) => {
      stopAutoScrollForUser();

      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const now = Date.now();
      inContinuousSwipe = lastTouchEndTime > 0 && now - lastTouchEndTime <= CONTINUOUS_SWIPE_WINDOW_MS;
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      touchStartTime = performance.now();
      lastMoveY = t.clientY;
      lastMoveTime = touchStartTime;
      swipeLocked = false;
      wasFastOrLargeSwipe = false;
      scrollDirection = 0;

      if (inContinuousSwipe && state.highlightedFp) {
        state.highlightedFp = "";
        syncHighlightDom();
      }
    }, { passive: true });

    document.addEventListener("touchmove", (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const now = performance.now();
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      const absDy = Math.abs(dy);

      const deltaFromLast = t.clientY - lastMoveY;
      if (Math.abs(deltaFromLast) > 1) {
        scrollDirection = deltaFromLast > 0 ? 1 : -1;
      } else if (absDy > 2) {
        scrollDirection = dy > 0 ? 1 : -1;
      }

      const stepDy = Math.abs(deltaFromLast);
      const stepDt = Math.max(1, now - lastMoveTime);
      const stepSpeed = stepDy / stepDt;
      const totalDt = Math.max(1, now - touchStartTime);
      const avgSpeed = absDy / totalDt;

      lastMoveY = t.clientY;
      lastMoveTime = now;

      if (!swipeLocked && absDy > Math.abs(dx) * 1.15) {
        swipeLocked = true;
      }

      if (
        swipeLocked &&
        (absDy >= FAST_SWIPE_DISTANCE_PX ||
          stepSpeed >= FAST_SWIPE_SPEED_PX_PER_MS ||
          avgSpeed >= FAST_SWIPE_SPEED_PX_PER_MS)
      ) {
        wasFastOrLargeSwipe = true;
        if (state.highlightedFp) {
          state.highlightedFp = "";
          syncHighlightDom();
        }
        return;
      }

      if (inContinuousSwipe || wasFastOrLargeSwipe) {
        if (state.highlightedFp) {
          state.highlightedFp = "";
          syncHighlightDom();
        }
        return;
      }

      if (swipeLocked && !state.freeScrollMode && (state.view === "live" || state.view === "editions")) {
        const targetFp = detectTargetVisibleRowFp(scrollDirection);
        const nextFp = targetFp && targetFp !== state.activeItemFp ? targetFp : "";
        if (nextFp !== state.highlightedFp) {
          state.highlightedFp = nextFp;
          syncHighlightDom();
        }
      }
    }, { passive: true });

    document.addEventListener("touchend", (e) => {
      if (!e.changedTouches.length) return;
      const t = e.changedTouches[0];
      const nowMs = performance.now();
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      const absDy = Math.abs(dy);
      const totalDt = Math.max(1, nowMs - touchStartTime);
      const releaseSpeed = absDy / totalDt;
      lastTouchEndTime = Date.now();

      const isFastOrLarge =
        wasFastOrLargeSwipe ||
        absDy >= FAST_SWIPE_DISTANCE_PX ||
        releaseSpeed >= FAST_SWIPE_SPEED_PX_PER_MS;

      if (swipeLocked && !state.freeScrollMode && (state.view === "live" || state.view === "editions")) {
        const targetFp = state.highlightedFp;
        state.highlightedFp = "";
        syncHighlightDom();

        if (inContinuousSwipe || isFastOrLarge) {
          inContinuousSwipe = false;
          wasFastOrLargeSwipe = false;
          scrollDirection = 0;
          return;
        }

        if (targetFp && targetFp !== state.activeItemFp) {
          const skipScroll = isBeyondFiveRowWindow(targetFp);
          const prevInfo = capturePrevRowInfo(targetFp);
          titleScrollByFp.set(targetFp, Math.max(0, window.scrollY));
          state.activeItemFp = targetFp;
          state.editionDetailExpanded = false;
          renderStories();
          alignExpandedCardBelowPrevRow(targetFp, prevInfo, { skipScroll });
          scrollDirection = 0;
          return;
        }
      }

      inContinuousSwipe = false;
      wasFastOrLargeSwipe = false;
      scrollDirection = 0;

      if (swipeLocked) return;
      if (Math.abs(dx) < 64 || Math.abs(dx) < absDy * 1.45) return;

      const idx = VIEW_ORDER.indexOf(state.view);
      if (idx === -1) return;
      if (dx < 0 && idx < VIEW_ORDER.length - 1) switchView(VIEW_ORDER[idx + 1]);
      else if (dx > 0 && idx > 0) switchView(VIEW_ORDER[idx - 1]);
    }, { passive: true });

    window.addEventListener("wheel", () => {
      stopAutoScrollForUser();
    }, { passive: true });

    window.addEventListener("resize", () => requestAnimationFrame(updateTabIndicator));
  }

  async function init() {
    if (state.initialized) return;
    state.initialized = true;

    applyPreferences();
    bindEvents();
    syncNavUI();

    state.systemStatus = await fetchJsonOrNull("./system_status.json");
    renderDashboard();

    await Promise.all([
      loadFeedsAndTopics(renderStories),
      fetchGitHubRepoInfo(),
    ]);

    renderDashboard();
    requestAnimationFrame(updateTabIndicator);
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();