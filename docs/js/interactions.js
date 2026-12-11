(() => {
  const {
    VIEW_ORDER,
    state,
    els,
    fetchJsonOrNull,
    toggleArticleDetail,
    loadFeedsAndTopics,
    applyPreferences,
    syncNavUI,
    updateTabIndicator,
    renderDashboard,
    renderStories,
  } = window.TonerApp;

  function scrollCardIntoView(selector) {
    if (!els.storyList || !selector) return;
    requestAnimationFrame(() => {
      const card = els.storyList.querySelector(selector);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  }

  function switchView(nextView) {
    if (!nextView || !VIEW_ORDER.includes(nextView) || nextView === state.view) return;
    state.view = nextView;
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
    if (state.expandedFp !== fp) {
      await toggleArticleDetail(fp, renderStories);
    } else {
      renderStories();
    }
    scrollCardIntoView(`[data-fp="${CSS.escape(fp)}"]`);
  }

  function syncReaderToolsScrollPosition() {
    if (!els.controlsWrap) return;
    if (state.view === "about" || els.controlsWrap.hidden) {
      els.controlsWrap.classList.remove("is-scrolled-floating");
      return;
    }
    const shouldFloat = window.scrollY > 180;
    els.controlsWrap.classList.toggle("is-scrolled-floating", shouldFloat);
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
          state.expandedTopicId = wasExpanded ? "" : id;
          renderStories();
          if (wasExpanded && id) {
            scrollCardIntoView(`[data-topic-id="${CSS.escape(id)}"]`);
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
          return;
        }

        const btn = e.target.closest("[data-toggle-fp]");
        if (!btn) return;
        const fp = btn.getAttribute("data-toggle-fp") || "";
        const wasExpanded = state.expandedFp === fp;
        await toggleArticleDetail(fp, renderStories);
        if (wasExpanded && fp) {
          scrollCardIntoView(`[data-fp="${CSS.escape(fp)}"]`);
        }
      });
    }

    let touchStartX = 0;
    let touchStartY = 0;
    let swipeLocked = false;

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

    window.addEventListener("scroll", syncReaderToolsScrollPosition, { passive: true });
    window.addEventListener("resize", () => {
      requestAnimationFrame(updateTabIndicator);
      syncReaderToolsScrollPosition();
    });
  }

  async function init() {
    if (state.initialized) return;
    state.initialized = true;

    applyPreferences();
    bindEvents();
    syncNavUI();
    syncReaderToolsScrollPosition();

    state.systemStatus = await fetchJsonOrNull("./system_status.json");
    renderDashboard();
    await loadFeedsAndTopics(renderStories);
    renderDashboard();
    requestAnimationFrame(updateTabIndicator);
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();