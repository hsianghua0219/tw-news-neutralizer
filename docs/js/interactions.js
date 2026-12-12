(() => {
  const {
    VIEW_ORDER,
    state,
    els,
    fetchJsonOrNull,
    ensureArticleDetail,
    toggleArticleDetail,
    loadFeedsAndTopics,
    applyPreferences,
    syncNavUI,
    updateTabIndicator,
    renderDashboard,
    renderStories,
  } = window.TonerApp;

  const savedScrollByFp = new Map();
  let scrollSpyTimer = null;
  let lockScrollSpyUntil = 0;

  function lockScrollSpy(ms = 650) {
    lockScrollSpyUntil = Date.now() + ms;
  }

  function scrollToElementWithOffset(el, topOffset = 76) {
    if (!el) return;
    requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      const targetY = Math.max(0, rect.top + window.scrollY - topOffset);
      lockScrollSpy(700);
      window.scrollTo({ top: targetY, behavior: "smooth" });
    });
  }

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

  function setListMode(nextMode) {
    if (!nextMode || nextMode === state.listMode) return;
    state.listMode = nextMode;
    if (nextMode === "overview" && !state.overviewActiveFp && state.articles.length) {
      state.overviewActiveFp = String(state.articles[0].fp || "");
    }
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
    if (state.listMode === "overview") {
      savedScrollByFp.set(fp, window.scrollY);
      state.overviewActiveFp = fp;
      state.overviewFullFp = fp;
      await ensureArticleDetail(fp);
      renderStories();
      scrollToElementWithOffset(els.storyList?.querySelector(`[data-fp="${CSS.escape(fp)}"]`));
      return;
    }
    if (state.expandedFp !== fp) {
      await toggleArticleDetail(fp, renderStories);
    } else {
      renderStories();
    }
    scrollCardIntoView(`[data-fp="${CSS.escape(fp)}"]`);
  }

  function runMobileScrollSpy() {
    if (state.listMode !== "overview") return;
    if (state.view !== "live" && state.view !== "editions") return;
    if (Date.now() < lockScrollSpyUntil) return;
    if (window.innerWidth > 768) return;
    if (!els.storyList) return;

    const rows = [...els.storyList.querySelectorAll(".overview-list [data-fp]")];
    if (!rows.length) return;

    // 若目前有全展開項目且仍停留在畫面中，不強制收起
    if (state.overviewFullFp) {
      const fullEl = els.storyList.querySelector(`.overview-list [data-fp="${CSS.escape(state.overviewFullFp)}"]`);
      if (fullEl) {
        const r = fullEl.getBoundingClientRect();
        if (r.top < window.innerHeight * 0.72 && r.bottom > window.innerHeight * 0.12) {
          return;
        }
      }
    }

    const anchorY = window.innerHeight * 0.32;
    let bestFp = "";
    let bestDist = Infinity;

    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      const dist = Math.abs(rect.top + rect.height * 0.35 - anchorY);
      if (dist < bestDist) {
        bestDist = dist;
        bestFp = row.getAttribute("data-fp") || "";
      }
    }

    if (bestFp && bestFp !== state.overviewActiveFp) {
      state.overviewActiveFp = bestFp;
      renderStories();
    }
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

    for (const btn of els.listModeButtons || []) {
      btn.addEventListener("click", () => setListMode(btn.getAttribute("data-list-mode")));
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
          if (!wasExpanded && id) {
            savedScrollByFp.set(`topic:${id}`, window.scrollY);
          }
          state.expandedTopicId = wasExpanded ? "" : id;
          renderStories();
          if (id) {
            if (!wasExpanded) {
              scrollToElementWithOffset(els.storyList.querySelector(`[data-topic-panel="${CSS.escape(id)}"]`));
            } else {
              const snapY = savedScrollByFp.get(`topic:${id}`);
              savedScrollByFp.delete(`topic:${id}`);
              if (typeof snapY === "number") {
                lockScrollSpy(700);
                window.scrollTo({ top: snapY, behavior: "smooth" });
              } else {
                scrollCardIntoView(`[data-toggle-topic="${CSS.escape(id)}"]`);
              }
            }
          }
          return;
        }

        const selectOverviewBtn = e.target.closest("[data-overview-select]");
        if (selectOverviewBtn) {
          const fp = selectOverviewBtn.getAttribute("data-overview-select") || "";
          if (!fp) return;
          savedScrollByFp.set(fp, window.scrollY);
          state.overviewActiveFp = fp;
          if (state.overviewFullFp && state.overviewFullFp !== fp) {
            state.overviewFullFp = "";
          }
          renderStories();
          scrollToElementWithOffset(els.storyList.querySelector(`.overview-list [data-fp="${CSS.escape(fp)}"]`));
          return;
        }

        const expandFullBtn = e.target.closest("[data-overview-expand-full]");
        if (expandFullBtn) {
          const fp = expandFullBtn.getAttribute("data-overview-expand-full") || "";
          if (!fp) return;
          const isCurrentlyFull = state.overviewFullFp === fp;
          if (!isCurrentlyFull) {
            if (!savedScrollByFp.has(fp)) {
              savedScrollByFp.set(fp, window.scrollY);
            }
            state.overviewActiveFp = fp;
            state.overviewFullFp = fp;
            await ensureArticleDetail(fp);
            renderStories();
            scrollToElementWithOffset(els.storyList.querySelector(`.overview-list [data-fp="${CSS.escape(fp)}"]`));
          } else {
            state.overviewFullFp = "";
            state.overviewActiveFp = fp;
            renderStories();
            const snapY = savedScrollByFp.get(fp);
            savedScrollByFp.delete(fp);
            if (typeof snapY === "number") {
              lockScrollSpy(700);
              window.scrollTo({ top: snapY, behavior: "smooth" });
            }
          }
          return;
        }

        const collapseOverviewBtn = e.target.closest("[data-overview-collapse]");
        if (collapseOverviewBtn) {
          const fp = collapseOverviewBtn.getAttribute("data-overview-collapse") || "";
          if (!fp) return;
          if (state.overviewFullFp === fp) state.overviewFullFp = "";
          if (state.overviewActiveFp === fp) state.overviewActiveFp = "";
          renderStories();
          const snapY = savedScrollByFp.get(fp);
          savedScrollByFp.delete(fp);
          if (typeof snapY === "number") {
            lockScrollSpy(700);
            window.scrollTo({ top: snapY, behavior: "smooth" });
          } else {
            scrollCardIntoView(`.overview-list [data-fp="${CSS.escape(fp)}"]`);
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

    window.addEventListener(
      "scroll",
      () => {
        clearTimeout(scrollSpyTimer);
        scrollSpyTimer = setTimeout(runMobileScrollSpy, 80);
      },
      { passive: true }
    );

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