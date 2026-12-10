(() => {
  const {
    VIEW_ORDER,
    state,
    els,
    fetchJsonOrNull,
    toggleArticleDetail,
    loadFeedsAndPhenomena,
    applyPreferences,
    syncNavUI,
    updateTabIndicator,
    renderDashboard,
    renderStories,
  } = window.TonerApp;

  function switchView(nextView) {
    if (!nextView || !VIEW_ORDER.includes(nextView) || nextView === state.view) return;
    state.view = nextView;
    syncNavUI();
    renderStories();
  }

  function bindEvents() {
    if (els.readerToolsToggle) {
      els.readerToolsToggle.addEventListener("click", () => {
        state.readerToolsOpen = !state.readerToolsOpen;
        syncNavUI();
      });
    }

    for (const btn of els.viewButtons) {
      btn.addEventListener("click", () => {
        switchView(btn.getAttribute("data-view"));
      });
    }

    for (const btn of els.catButtons) {
      btn.addEventListener("click", () => {
        const nextCat = btn.getAttribute("data-cat");
        if (!nextCat) return;
        state.category = nextCat;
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

    if (els.politicsToggle) {
      els.politicsToggle.addEventListener("change", () => {
        state.hidePolitics = Boolean(els.politicsToggle.checked);
        renderStories();
      });
    }

    if (els.storyList) {
      els.storyList.addEventListener("click", async (e) => {
        const digestBox = e.target.closest("[data-open-url]");
        if (digestBox) {
          const url = digestBox.getAttribute("data-open-url") || "";
          if (/^https?:\/\//i.test(url)) {
            window.open(url, "_blank", "noopener,noreferrer");
          }
          return;
        }

        const phBtn = e.target.closest("[data-toggle-phenomenon]");
        if (phBtn) {
          const id = phBtn.getAttribute("data-toggle-phenomenon") || "";
          state.expandedPhenomenonId = state.expandedPhenomenonId === id ? "" : id;
          renderStories();
          return;
        }

        const timelineLink = e.target.closest("[data-open-from-timeline]");
        if (timelineLink) {
          const fp = timelineLink.getAttribute("data-open-from-timeline");
          state.view = "editions";
          syncNavUI();
          if (fp) {
            await toggleArticleDetail(fp, renderStories);
            const targetCard = els.storyList.querySelector(`[data-fp="${CSS.escape(fp)}"]`);
            if (targetCard) targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
          } else {
            renderStories();
          }
          return;
        }

        const btn = e.target.closest("[data-toggle-fp]");
        if (!btn) return;
        const fp = btn.getAttribute("data-toggle-fp");
        await toggleArticleDetail(fp, renderStories);
      });

      els.storyList.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const digestBox = e.target.closest("[data-open-url]");
        if (!digestBox) return;
        e.preventDefault();
        const url = digestBox.getAttribute("data-open-url") || "";
        if (/^https?:\/\//i.test(url)) {
          window.open(url, "_blank", "noopener,noreferrer");
        }
      });
    }

    // 全頁觸控左右滑移切換分頁（即時 / 正刊 / 議題 / 時間軸 / 關於）
    let touchStartX = 0;
    let touchStartY = 0;
    let swipeLocked = false;

    document.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        swipeLocked = false;
      },
      { passive: true }
    );

    document.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length !== 1 || swipeLocked) return;
        const t = e.touches[0];
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;
        if (Math.abs(dy) > Math.abs(dx) * 1.15) {
          swipeLocked = true;
        }
      },
      { passive: true }
    );

    document.addEventListener(
      "touchend",
      (e) => {
        if (swipeLocked || !e.changedTouches.length) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;

        if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.45) return;

        const currentIdx = VIEW_ORDER.indexOf(state.view);
        if (currentIdx === -1) return;

        if (dx < 0 && currentIdx < VIEW_ORDER.length - 1) {
          switchView(VIEW_ORDER[currentIdx + 1]);
        } else if (dx > 0 && currentIdx > 0) {
          switchView(VIEW_ORDER[currentIdx - 1]);
        }
      },
      { passive: true }
    );

    window.addEventListener("resize", () => {
      requestAnimationFrame(updateTabIndicator);
    });
  }

  async function init() {
    if (state.initialized) return;
    state.initialized = true;

    applyPreferences();
    bindEvents();
    syncNavUI();

    state.systemStatus = await fetchJsonOrNull("./system_status.json");
    renderDashboard();
    await loadFeedsAndPhenomena(renderStories);
    renderDashboard();
    requestAnimationFrame(updateTabIndicator);
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") {
    init();
  }
})();