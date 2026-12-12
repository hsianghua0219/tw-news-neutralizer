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

  function getTopMargin() {
    const navEl = document.getElementById("slot-nav");
    const isFixedTop = navEl && getComputedStyle(navEl).position === "fixed";
    const navHeight = isFixedTop && navEl ? navEl.getBoundingClientRect().height : 0;
    return navHeight + 10;
  }

  // 計算捲動目標：讓目標項目的「前一個完整清單列」留在畫面上方，展開新聞緊接在其下方
  function computeScrollYKeepingPrevRow(targetFp) {
    if (!els.storyList || !targetFp) return null;
    const rows = [...els.storyList.children];
    const targetIdx = rows.findIndex((el) => el.getAttribute("data-fp") === targetFp);
    const topMargin = getTopMargin();

    if (targetIdx > 0) {
      const prevEl = rows[targetIdx - 1];
      const prevRect = prevEl.getBoundingClientRect();
      const isPrevEdition = prevEl.classList.contains("list-two-line--edition");
      // 無論前一個是導讀（單行）或正刊（可能多行換行），都以 prevEl 實際高度與頂部位置為準，
      // 讓前一個完整清單列頂部對齊 topMargin，完整出現在畫面上方，展開卡片緊接其後
      const prevTopDocY = prevRect.top + window.scrollY;
      return Math.max(0, prevTopDocY - topMargin);
    }

    const targetEl = rows[targetIdx];
    if (targetEl) {
      return Math.max(0, targetEl.getBoundingClientRect().top + window.scrollY - topMargin);
    }
    return null;
  }

  function scrollToAnchorY(anchorY) {
    if (typeof anchorY !== "number" || !Number.isFinite(anchorY)) return;
    requestAnimationFrame(() => {
      window.scrollTo({ top: Math.max(0, anchorY), behavior: "smooth" });
    });
  }

  function scrollToSavedTitlePosition(fp) {
    const savedY = fp && titleScrollByFp.has(fp) ? titleScrollByFp.get(fp) : null;
    if (fp) titleScrollByFp.delete(fp);
    if (typeof savedY === "number") {
      requestAnimationFrame(() => {
        window.scrollTo({ top: Math.max(0, savedY), behavior: "smooth" });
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
    const anchorY = computeScrollYKeepingPrevRow(fp);
    titleScrollByFp.set(fp, Math.max(0, window.scrollY));
    state.activeItemFp = fp;
    state.editionDetailExpanded = true;
    await ensureArticleDetail(fp);
    renderStories();
    scrollToAnchorY(anchorY);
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
          const anchorY = computeScrollYKeepingPrevRow(fp);
          titleScrollByFp.set(fp, Math.max(0, window.scrollY));
          state.freeScrollMode = false;
          state.highlightedFp = "";
          state.activeItemFp = fp;
          state.editionDetailExpanded = false;
          renderStories();
          scrollToAnchorY(anchorY);
          return;
        }

        const editionExpandBtn = e.target.closest("[data-edition-expand]");
        if (editionExpandBtn) {
          const fp = editionExpandBtn.getAttribute("data-edition-expand") || "";
          if (!fp) return;
          const isClosing = state.editionDetailExpanded && state.activeItemFp === fp;
          if (!isClosing) {
            const anchorY = computeScrollYKeepingPrevRow(fp);
            if (!titleScrollByFp.has(fp)) {
              titleScrollByFp.set(fp, Math.max(0, window.scrollY));
            }
            state.activeItemFp = fp;
            state.editionDetailExpanded = true;
            await ensureArticleDetail(fp);
            renderStories();
            scrollToAnchorY(anchorY);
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
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;

      if (swipeLocked && !state.freeScrollMode && (state.view === "live" || state.view === "editions")) {
        const targetFp = state.highlightedFp;
        state.highlightedFp = "";
        syncHighlightDom();

        if (targetFp && targetFp !== state.activeItemFp) {
          const anchorY = computeScrollYKeepingPrevRow(targetFp);
          titleScrollByFp.set(targetFp, Math.max(0, window.scrollY));
          state.activeItemFp = targetFp;
          state.editionDetailExpanded = false;
          renderStories();
          scrollToAnchorY(anchorY);
          return;
        }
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
    requestAnimationFrame(updateTabIndicator);
  }

  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();