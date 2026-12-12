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
  let touchStartX = 0;
  let touchStartY = 0;
  let swipeLocked = false;

  function getHeaderSafeOffset() {
    const navEl = document.getElementById("slot-nav");
    const navHeight = navEl ? navEl.getBoundingClientRect().height : 48;
    const isFixedTop = navEl && getComputedStyle(navEl).position === "fixed";
    return (isFixedTop ? navHeight : 0) + 12;
  }

  function scrollElementTopIntoView(el) {
    if (!el) return;
    requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      const targetY = Math.max(0, rect.top + window.scrollY - getHeaderSafeOffset());
      window.scrollTo({ top: targetY, behavior: "smooth" });
    });
  }

  function scrollToSavedTitlePosition(fp) {
    const savedY = fp && titleScrollByFp.has(fp) ? titleScrollByFp.get(fp) : null;
    if (fp) titleScrollByFp.delete(fp);
    if (typeof savedY === "number") {
      requestAnimationFrame(() => {
        window.scrollTo({ top: Math.max(0, savedY), behavior: "smooth" });
      });
      return;
    }
    const targetEl = els.storyList?.querySelector(`[data-fp="${CSS.escape(fp)}"]`);
    if (targetEl) {
      scrollElementTopIntoView(targetEl);
    }
  }

  function switchView(nextView) {
    if (!nextView || !VIEW_ORDER.includes(nextView) || nextView === state.view) return;
    state.view = nextView;
    state.editionDetailExpanded = false;
    state.activeItemFp = "";
    syncNavUI();
    renderStories();
  }

  async function openEditionArticleByFp(fp) {
    state.view = "editions";
    syncNavUI();
    if (!fp) {
      renderStories();
      return;
    }
    titleScrollByFp.set(fp, Math.max(0, window.scrollY));
    state.activeItemFp = fp;
    state.editionDetailExpanded = true;
    await ensureArticleDetail(fp);
    renderStories();
    scrollElementTopIntoView(els.storyList?.querySelector(`[data-fp="${CSS.escape(fp)}"]`));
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
          if (id) {
            if (!wasExpanded) {
              scrollElementTopIntoView(els.storyList.querySelector(`[data-topic-panel="${CSS.escape(id)}"]`));
            } else {
              scrollToSavedTitlePosition(`topic:${id}`);
            }
          }
          return;
        }

        // 點擊標題收合：自動跳回原本標題位置
        const collapseTitleBtn = e.target.closest("[data-list-collapse]");
        if (collapseTitleBtn) {
          const fp = collapseTitleBtn.getAttribute("data-list-collapse") || "";
          if (state.activeItemFp === fp) {
            state.activeItemFp = "";
          }
          state.editionDetailExpanded = false;
          renderStories();
          scrollToSavedTitlePosition(fp);
          return;
        }

        // 點擊清單列展開：記錄標題位置並讓卡片頂部從頭對齊
        const listOpenBtn = e.target.closest("[data-list-open]");
        if (listOpenBtn) {
          const fp = listOpenBtn.getAttribute("data-list-open") || "";
          if (!fp) return;
          titleScrollByFp.set(fp, Math.max(0, window.scrollY));
          state.activeItemFp = fp;
          state.editionDetailExpanded = false;
          renderStories();
          scrollElementTopIntoView(els.storyList.querySelector(`[data-fp="${CSS.escape(fp)}"]`));
          return;
        }

        // 正刊「展開 / 收合」切換完整內文
        const editionExpandBtn = e.target.closest("[data-edition-expand]");
        if (editionExpandBtn) {
          const fp = editionExpandBtn.getAttribute("data-edition-expand") || "";
          if (!fp) return;
          const isClosing = state.editionDetailExpanded && state.activeItemFp === fp;
          if (!isClosing) {
            if (!titleScrollByFp.has(fp)) {
              titleScrollByFp.set(fp, Math.max(0, window.scrollY));
            }
            state.activeItemFp = fp;
            state.editionDetailExpanded = true;
            await ensureArticleDetail(fp);
            renderStories();
            scrollElementTopIntoView(els.storyList.querySelector(`[data-fp="${CSS.escape(fp)}"]`));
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

    // 僅保留水平左右滑動切換分頁，垂直滑動完全交由瀏覽器原生捲動
    document.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      swipeLocked = false;
    }, { passive: true });

    document.addEventListener("touchmove", (e) => {
      if (e.touches.length !== 1 || swipeLocked) return;
      const t = e.touches[0];
      if (Math.abs(t.clientY - touchStartY) > Math.abs(t.clientX - touchStartX) * 1.15) {
        swipeLocked = true;
      }
    }, { passive: true });

    document.addEventListener("touchend", (e) => {
      if (swipeLocked || !e.changedTouches.length) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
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
    requestAnimationFrame(updateTabIndicator);
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();