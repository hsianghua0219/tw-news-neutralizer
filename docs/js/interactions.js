(() => {
  const {
    VIEW_ORDER,
    state,
    els,
    fetchJsonOrNull,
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
  // 超過此滑動幅度（px）或滑動速度（px/ms）視為大幅快滑，不自動展開也不定位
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

  let activeScrollRafId = null;
  let pendingAlignRafId = null;
  let isAutoScrolling = false;

  // 只要手指一接觸螢幕，立刻停止任何正在進行或排程中的自動捲動，完全讓步給使用者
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

  // 取得目標項目的前一個清單列資訊（在渲染前呼叫）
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

  // 判斷高亮或展開目標是否超過「前五後五」範圍；超過則放棄捲動定位，讓清單原地展開
  function isBeyondFiveRowWindow(targetFp) {
    const list = getFilteredArticles();
    if (!list.length || !targetFp) return false;

    const targetIdx = list.findIndex((it, i) => String(it.fp || `item-${i}`) === targetFp);
    if (targetIdx === -1) return false;

    const anchorFp = state.activeItemFp || detectRowAtFocusLine();
    if (!anchorFp) return false;

    const anchorIdx = list.findIndex((it, i) => String(it.fp || `item-${i}`) === anchorFp);
    if (anchorIdx === -1) return false;

    return Math.abs(targetIdx - anchorIdx) > MAX_AUTO_SCROLL_ROW_OFFSET;
  }

  // 渲染後以實際 DOM 定位：前一個完整清單列留在畫面上方，展開卡片從頭接續不往上過頭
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

  function detectRowAtFocusLine() {
    if (!els.storyList) return "";
    const rows = [...els.storyList.querySelectorAll(".list-two-line[data-fp]")];
    if (!rows.length) return "";

    const focusY = window.innerHeight * 0.35;
    let bestFp = "";
    let bestDist = Infinity;

    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (rect.top <= focusY && rect.bottom >= focusY) {
        return row.getAttribute("data-fp") || "";
      }
      const center = rect.top + rect.height / 2;
      const dist = Math.abs(center - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestFp = row.getAttribute("data-fp") || "";
      }
    }
    return bestFp;
  }

  function switchView(nextView) {
    if (!nextView || !VIEW_ORDER.includes(nextView) || nextView === state.view) return;
    stopAutoScrollForUser();
    state.view = nextView;
    state.freeScrollMode = false;
    state.highlightedFp = "";
    state.editionDetailExpanded = false;
    state.activeItemFp = "";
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

      const stepDy = Math.abs(t.clientY - lastMoveY);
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
        const hitFp = detectRowAtFocusLine();
        if (hitFp && hitFp !== state.activeItemFp) {
          if (hitFp !== state.highlightedFp) {
            state.highlightedFp = hitFp;
            syncHighlightDom();
          }
        } else if (state.highlightedFp) {
          state.highlightedFp = "";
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
          return;
        }
      }

      inContinuousSwipe = false;
      wasFastOrLargeSwipe = false;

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
    await loadFeedsAndTopics(renderStories);
    renderDashboard();
    requestAnimationFrame(updateTabIndicator);
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();