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

  const savedScrollByFp = new Map();
  let touchStartX = 0;
  let touchStartY = 0;
  let swipeLocked = false;
  let swipeHudTimer = null;

  function captureFirstCardAnchorIfNeeded() {
    if (typeof state.anchorTopY === "number") return;
    if (!els.storyList) return;
    const firstCard = els.storyList.querySelector(".list-active-card");
    if (!firstCard) return;
    state.anchorTopY = Math.max(0, firstCard.getBoundingClientRect().top + window.scrollY);
  }

  function jumpToFixedAnchor(fp = "") {
    const snapY = fp && savedScrollByFp.has(fp) ? savedScrollByFp.get(fp) : null;
    if (fp) savedScrollByFp.delete(fp);

    const targetY =
      typeof state.anchorTopY === "number"
        ? state.anchorTopY
        : typeof snapY === "number"
          ? snapY
          : 0;

    requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: "smooth" });
    });
  }

  function showSwipeHud(progressRatio, targetTitle) {
    if (!els.swipeHud || !els.swipeBar || !els.swipeLabel) return;
    if (state.view !== "live" && state.view !== "editions") return;
    const clamped = Math.max(0, Math.min(1, progressRatio));
    els.swipeHud.hidden = false;
    els.swipeBar.style.width = `${Math.round(clamped * 100)}%`;
    els.swipeLabel.textContent = targetTitle ? `放開展開 → ${targetTitle}` : "滑動選取文章";

    clearTimeout(swipeHudTimer);
    swipeHudTimer = setTimeout(() => {
      if (els.swipeHud) els.swipeHud.hidden = true;
    }, 900);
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
    if (!els.storyList) return null;
    const rows = [...els.storyList.querySelectorAll(".list-two-line[data-fp]")];
    if (!rows.length) return null;

    // 視窗中段偏上約 35% 處作為高亮感測線
    const focusY = window.innerHeight * 0.35;
    let hitRow = null;
    let bestDist = Infinity;

    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (rect.top <= focusY && rect.bottom >= focusY) {
        return {
          fp: row.getAttribute("data-fp") || "",
          title: row.querySelector(".two-line-title")?.textContent?.trim() || "",
        };
      }
      const center = rect.top + rect.height / 2;
      const dist = Math.abs(center - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        hitRow = {
          fp: row.getAttribute("data-fp") || "",
          title: row.querySelector(".two-line-title")?.textContent?.trim() || "",
        };
      }
    }

    return hitRow;
  }

  function switchView(nextView) {
    if (!nextView || !VIEW_ORDER.includes(nextView) || nextView === state.view) return;
    state.view = nextView;
    state.freeScrollMode = false;
    state.editionDetailExpanded = false;
    state.highlightedFp = "";
    const list = getFilteredArticles();
    state.activeItemFp = list[0] ? String(list[0].fp || "item-0") : "";
    syncNavUI();
    renderStories();
    requestAnimationFrame(() => {
      captureFirstCardAnchorIfNeeded();
      jumpToFixedAnchor();
    });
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
    savedScrollByFp.set(fp, window.scrollY);
    state.activeItemFp = fp;
    state.editionDetailExpanded = true;
    await ensureArticleDetail(fp);
    renderStories();
    jumpToFixedAnchor(fp);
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
        if (state.activeCategories.has(cat)) {
          state.activeCategories.delete(cat);
        } else {
          state.activeCategories.add(cat);
        }
        state.freeScrollMode = false;
        state.highlightedFp = "";
        const list = getFilteredArticles();
        state.activeItemFp = list[0] ? String(list[0].fp || "item-0") : "";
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

    if (els.storyList) {
      els.storyList.addEventListener("click", async (e) => {
        const topicBtn = e.target.closest("[data-toggle-topic]");
        if (topicBtn) {
          const id = topicBtn.getAttribute("data-toggle-topic") || "";
          const wasExpanded = state.expandedTopicId === id;
          if (!wasExpanded && id) {
            savedScrollByFp.set(`topic:${id}`, window.scrollY);
          }
          state.expandedTopicId = wasExpanded ? "" : id;
          renderStories();
          if (id) {
            if (!wasExpanded) {
              jumpToFixedAnchor(`topic:${id}`);
            } else {
              const snapY = savedScrollByFp.get(`topic:${id}`);
              savedScrollByFp.delete(`topic:${id}`);
              if (typeof snapY === "number") {
                window.scrollTo({ top: snapY, behavior: "smooth" });
              }
            }
          }
          return;
        }

        // 點標題收合：讓滑動自由
        const collapseTitleBtn = e.target.closest("[data-list-collapse]");
        if (collapseTitleBtn) {
          const fp = collapseTitleBtn.getAttribute("data-list-collapse") || "";
          savedScrollByFp.set(fp, window.scrollY);
          if (state.activeItemFp === fp) {
            state.activeItemFp = "";
          }
          state.highlightedFp = "";
          state.editionDetailExpanded = false;
          state.freeScrollMode = true;
          if (els.swipeHud) els.swipeHud.hidden = true;
          renderStories();
          return;
        }

        // 清單列點擊展開：回到固定首篇高度
        const listOpenBtn = e.target.closest("[data-list-open]");
        if (listOpenBtn) {
          const fp = listOpenBtn.getAttribute("data-list-open") || "";
          if (!fp) return;
          savedScrollByFp.set(fp, window.scrollY);
          state.freeScrollMode = false;
          state.highlightedFp = "";
          state.activeItemFp = fp;
          state.editionDetailExpanded = false;
          renderStories();
          jumpToFixedAnchor(fp);
          return;
        }

        // 清單正刊的「展開 / 收合」切換完整內文
        const editionExpandBtn = e.target.closest("[data-edition-expand]");
        if (editionExpandBtn) {
          const fp = editionExpandBtn.getAttribute("data-edition-expand") || "";
          if (!fp) return;
          const nextFull = !(state.editionDetailExpanded && state.activeItemFp === fp);
          state.activeItemFp = fp;
          state.editionDetailExpanded = nextFull;
          if (nextFull) {
            await ensureArticleDetail(fp);
          }
          renderStories();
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
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      swipeLocked = false;
    }, { passive: true });

    document.addEventListener("touchmove", (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;

      if (!swipeLocked && Math.abs(dy) > Math.abs(dx) * 1.15) {
        swipeLocked = true;
      }

      if (swipeLocked && !state.freeScrollMode && (state.view === "live" || state.view === "editions")) {
        // 如果目前展開的是長文且尚未滑到底部，讓使用者正常往下讀長文
        const activeCard = els.storyList?.querySelector(".list-active-card.is-expanded");
        const isReadingLongArticle =
          activeCard &&
          dy < 0 &&
          activeCard.getBoundingClientRect().bottom > window.innerHeight + 40;

        if (!isReadingLongArticle && Math.abs(dy) > 18) {
          const hit = detectRowAtFocusLine();
          if (hit?.fp && hit.fp !== state.activeItemFp) {
            state.highlightedFp = hit.fp;
            syncHighlightDom();
            showSwipeHud(Math.abs(dy) / 140, hit.title);
          } else if (state.highlightedFp) {
            state.highlightedFp = "";
            syncHighlightDom();
          }
        }
      }
    }, { passive: true });

    document.addEventListener("touchend", (e) => {
      if (!e.changedTouches.length) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;

      if (swipeLocked && !state.freeScrollMode && (state.view === "live" || state.view === "editions")) {
        if (els.swipeHud) els.swipeHud.hidden = true;
        const targetFp = state.highlightedFp;
        state.highlightedFp = "";

        if (targetFp && targetFp !== state.activeItemFp) {
          state.activeItemFp = targetFp;
          state.editionDetailExpanded = false;
          renderStories();
          jumpToFixedAnchor();
          return;
        }
        syncHighlightDom();
      }

      if (swipeLocked) return;
      if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.45) return;

      const idx = VIEW_ORDER.indexOf(state.view);
      if (idx === -1) return;
      if (dx < 0 && idx < VIEW_ORDER.length - 1) switchView(VIEW_ORDER[idx + 1]);
      else if (dx > 0 && idx > 0) switchView(VIEW_ORDER[idx - 1]);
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
    requestAnimationFrame(() => {
      captureFirstCardAnchorIfNeeded();
      updateTabIndicator();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();