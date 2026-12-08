(() => {
  const SLOT_ORDER = ["morning", "noon", "evening", "night"];
  const SLOT_LABELS = {
    morning: "早刊",
    noon: "午刊",
    evening: "晚刊",
    night: "夜刊",
  };

  const state = {
    viewMode: "edition", // "edition" | "timeline"
    selectedDate: "", // "YY/MM/DD"
    selectedSlot: "", // "morning" | "noon" | "evening" | "night"
    category: "全部",
    search: "",
    editionData: null,
    systemStatus: null,
    timelineArticles: [],
    activeArticle: null,
    fontScale: 1,
    fontSerif: false,
  };

  const els = {
    dateInput: document.getElementById("dateInput"),
    slotSelect: document.getElementById("slotSelect"),
    slotTabs: document.getElementById("slotTabs"),
    viewEditionBtn: document.getElementById("viewEditionBtn"),
    viewTimelineBtn: document.getElementById("viewTimelineBtn"),
    categorySelect: document.getElementById("categorySelect"),
    searchInput: document.getElementById("searchInput"),
    refreshBtn: document.getElementById("refreshBtn"),
    fontDecBtn: document.getElementById("fontDecBtn"),
    fontIncBtn: document.getElementById("fontIncBtn"),
    fontToggleBtn: document.getElementById("fontToggleBtn"),
    statusPanel: document.getElementById("systemStatusPanel"),
    editionMeta: document.getElementById("editionMeta"),
    articleList: document.getElementById("articleList"),
    detailDrawer: document.getElementById("detailDrawer"),
    detailBackdrop: document.getElementById("detailBackdrop"),
    detailCloseBtn: document.getElementById("detailCloseBtn"),
    detailContent: document.getElementById("detailContent"),
  };

  function escapeHtml(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatTime(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr);
    return d.toLocaleString("zh-TW", {
      timeZone: "Asia/Taipei",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  function getTaipeiNowParts() {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "2-digit",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
    const hour = Number(parts.hour || 0);
    let defaultSlot = "night";
    if (hour >= 5 && hour < 11) defaultSlot = "morning";
    else if (hour >= 11 && hour < 16) defaultSlot = "noon";
    else if (hour >= 16 && hour < 21) defaultSlot = "evening";
    return {
      yymmdd: `${parts.year}/${parts.month}/${parts.day}`,
      isoDate: `20${parts.year}-${parts.month}-${parts.day}`,
      defaultSlot,
    };
  }

  function isoToYYMMDD(isoDateStr) {
    if (!isoDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoDateStr)) return "";
    return `${isoDateStr.slice(2, 4)}/${isoDateStr.slice(5, 7)}/${isoDateStr.slice(8, 10)}`;
  }

  function yymmddToIso(yymmddStr) {
    if (!yymmddStr || !/^\d{2}\/\d{2}\/\d{2}$/.test(yymmddStr)) return "";
    return `20${yymmddStr.slice(0, 2)}-${yymmddStr.slice(3, 5)}-${yymmddStr.slice(6, 8)}`;
  }

  async function fetchJsonOrNull(url) {
    try {
      const sep = url.includes("?") ? "&" : "?";
      const res = await fetch(`${url}${sep}t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  function applyTypography() {
    document.documentElement.style.setProperty("--font-scale", String(state.fontScale));
    document.body.classList.toggle("font-serif-mode", state.fontSerif);
    if (els.fontToggleBtn) {
      els.fontToggleBtn.textContent = state.fontSerif ? "字體：襯線明體" : "字體：黑體";
    }
  }

  function renderSlotTabs() {
    if (!els.slotTabs) return;
    els.slotTabs.innerHTML = SLOT_ORDER.map((slot) => {
      const active = state.selectedSlot === slot ? "active" : "";
      const label = SLOT_LABELS[slot] || slot;
      return `<button type="button" class="slot-tab ${active}" data-slot="${escapeHtml(slot)}">${escapeHtml(label)}</button>`;
    }).join("");
  }

  function renderSystemStatus() {
    if (!els.statusPanel) return;
    const st = state.systemStatus;
    if (!st) {
      els.statusPanel.innerHTML = `<span class="muted">尚無系統運作狀態紀錄（docs/system_status.json）</span>`;
      return;
    }
    const latest = st.latest_edition || {};
    const usage = st.total_usage || {};
    const totalTokens = Number(usage.total_tokens || 0).toLocaleString();
    const onlineOk = Number(st.online_ok_count ?? latest.online_ok_count ?? 0);
    const offlineOk = Number(st.offline_ok_count ?? latest.offline_ok_count ?? 0);
    const count = Number(st.latest_article_count ?? latest.article_count ?? 0);

    els.statusPanel.innerHTML = `
      <div class="status-grid">
        <div class="status-cell">
          <span class="status-label">最新更新</span>
          <strong class="status-val">${escapeHtml(formatTime(st.updated_at || latest.generated_at))}</strong>
        </div>
        <div class="status-cell">
          <span class="status-label">最新時段</span>
          <strong class="status-val">${escapeHtml(latest.date || "-")} · ${escapeHtml(SLOT_LABELS[latest.slot] || latest.slot || "-")}</strong>
        </div>
        <div class="status-cell">
          <span class="status-label">收錄報導</span>
          <strong class="status-val">${count} 篇</strong>
        </div>
        <div class="status-cell">
          <span class="status-label">聯網 / 離線</span>
          <strong class="status-val">${onlineOk} / ${offlineOk}</strong>
        </div>
        <div class="status-cell">
          <span class="status-label">Token 用量</span>
          <strong class="status-val">${totalTokens}</strong>
        </div>
        <div class="status-cell">
          <span class="status-label">寫稿模型</span>
          <strong class="status-val">${escapeHtml(st.writer_model || "-")}</strong>
        </div>
      </div>
    `;
  }

  function updateCategoryOptions(articles) {
    if (!els.categorySelect) return;
    const cats = new Set(["全部"]);
    for (const a of articles || []) {
      if (a && a.category) cats.add(String(a.category).trim());
    }
    const current = cats.has(state.category) ? state.category : "全部";
    state.category = current;
    els.categorySelect.innerHTML = [...cats]
      .map((c) => `<option value="${escapeHtml(c)}" ${c === current ? "selected" : ""}>${escapeHtml(c)}</option>`)
      .join("");
  }

  function filterArticles(articles) {
    const q = (state.search || "").trim().toLowerCase();
    return (articles || []).filter((item) => {
      if (!item) return false;
      if (state.category !== "全部" && String(item.category || "綜合") !== state.category) {
        return false;
      }
      if (!q) return true;
      const sideAText = (item.perspectives?.side_a?.points || []).join(" ");
      const sideBText = (item.perspectives?.side_b?.points || []).join(" ");
      const hay = [
        item.title,
        item.category,
        item.background,
        item.perspectives?.side_a?.label,
        sideAText,
        item.perspectives?.side_b?.label,
        sideBText,
        item.notice,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  /**
   * 單一真實來源（Single Source of Truth）：
   * 優先直接使用後端 article_writer.extract_valid_sources 產出的標準化 sources / valid_sources；
   * 僅在相容舊版資料時才由前端做 fallback 解析。
   */
  function normalizeSourcesForRender(detail) {
    const prebuilt = Array.isArray(detail?.sources)
      ? detail.sources
      : Array.isArray(detail?.valid_sources)
        ? detail.valid_sources
        : null;

    if (prebuilt) {
      return prebuilt
        .filter((s) => s && typeof s === "object" && /^https?:\/\//i.test(String(s.url || "").trim()))
        .map((s) => ({
          tag: String(s.tag || "來源").trim(),
          source: String(s.source || "來源").trim(),
          title: String(s.title || s.url).trim(),
          url: String(s.url).trim(),
          publishedAt: String(s.published_at || "").trim(),
        }));
    }

    // 相容舊版單篇或卡片結構的 fallback
    const seenUrls = new Set();
    const validItems = [];
    const pushSource = (tag, entry) => {
      if (!entry || typeof entry !== "object") return;
      const url = String(entry.url || entry.link || entry.href || "").trim();
      if (!/^https?:\/\//i.test(url)) return;
      const normKey = url.replace(/\/+$/, "").toLowerCase();
      if (seenUrls.has(normKey)) return;
      seenUrls.add(normKey);
      validItems.push({
        tag,
        source: String(entry.source || entry.publisher || "來源").trim(),
        title: String(entry.title || entry.headline || url).trim(),
        url,
        publishedAt: String(entry.published_at || "").trim(),
      });
    };

    pushSource("主來源", detail?.primary_source || detail?.primary);
    for (const [key, tag] of [
      ["supplemental_refs", "同事件補充"],
      ["related_coverage", "相關報導"],
      ["citations", "引用來源"],
    ]) {
      if (Array.isArray(detail?.[key])) {
        detail[key].forEach((entry) => pushSource(tag, entry));
      }
    }
    return validItems;
  }

  function renderSourcesHtml(detail) {
    const items = normalizeSourcesForRender(detail);
    if (!items.length) {
      return `<p class="muted">此篇暫無可點擊的原始連結。</p>`;
    }
    return `
      <ul class="source-list">
        ${items
          .map(
            (s) => `
          <li>
            <span class="source-tag">[${escapeHtml(s.tag)}]</span>
            <a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title)}</a>
            <span class="source-meta">（${escapeHtml(s.source)}${s.publishedAt ? " · " + escapeHtml(formatTime(s.publishedAt)) : ""}）</span>
          </li>`
          )
          .join("")}
      </ul>
    `;
  }

  function renderPerspectiveBlock(sideObj, fallbackTitle) {
    const label = escapeHtml(sideObj?.label || fallbackTitle);
    const points = Array.isArray(sideObj?.points) ? sideObj.points : [];
    const listHtml = points.length
      ? `<ul>${points.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul>`
      : `<p class="muted">尚無明確立場重點。</p>`;
    return `
      <div class="perspective-box">
        <h4>${label}</h4>
        ${listHtml}
      </div>
    `;
  }

  function renderArticleCard(item) {
    const modeBadge = item.mode === "online_search" ? "聯網查核" : "離線 RSS";
    const slotLabel = item.slot ? `${SLOT_LABELS[item.slot] || item.slot} · ` : "";
    const timeText = formatTime(item.published_at);
    const sourceCount = Array.isArray(item.sources) ? item.sources.length : 0;

    return `
      <article class="article-card" data-fp="${escapeHtml(item.fp || "")}">
        <div class="card-top">
          <span class="badge category-badge">${escapeHtml(item.category || "綜合")}</span>
          <span class="badge mode-badge">${escapeHtml(modeBadge)}</span>
          <span class="card-time">${escapeHtml(slotLabel)}${escapeHtml(timeText)}</span>
        </div>
        <h3 class="card-title">${escapeHtml(item.title || "未命名報導")}</h3>
        ${item.background ? `<p class="card-summary">${escapeHtml(item.background)}</p>` : ""}
        <div class="card-footer">
          <span class="muted">來源 ${sourceCount} 則</span>
          <button type="button" class="btn-detail" data-open-fp="${escapeHtml(item.fp || "")}">閱讀完整與多方觀點</button>
        </div>
      </article>
    `;
  }

  function renderArticles() {
    if (!els.articleList || !els.editionMeta) return;

    if (state.viewMode === "timeline") {
      updateCategoryOptions(state.timelineArticles);
      const filtered = filterArticles(state.timelineArticles);
      els.editionMeta.textContent = `垂直時間軸彙整｜顯示 ${filtered.length} / ${state.timelineArticles.length} 篇`;
      if (!filtered.length) {
        els.articleList.innerHTML = `<div class="empty-state">目前篩選條件下沒有符合的報導。</div>`;
        return;
      }
      els.articleList.innerHTML = `
        <div class="timeline-stream">
          ${filtered
            .map(
              (item) => `
            <div class="timeline-entry">
              <div class="timeline-axis">
                <span class="timeline-dot"></span>
                <span class="timeline-dt">${escapeHtml(formatTime(item.published_at))}</span>
              </div>
              <div class="timeline-body">
                ${renderArticleCard(item)}
              </div>
            </div>`
            )
            .join("")}
        </div>
      `;
      return;
    }

    const rawArticles = state.editionData?.articles || [];
    updateCategoryOptions(rawArticles);
    const filtered = filterArticles(rawArticles);
    const slotLabel = SLOT_LABELS[state.selectedSlot] || state.selectedSlot;

    if (!state.editionData) {
      els.editionMeta.textContent = `${state.selectedDate} ${slotLabel}｜尚未產生此期版面`;
      els.articleList.innerHTML = `<div class="empty-state">找不到 ./editions/${escapeHtml(state.selectedDate)}/${escapeHtml(state.selectedSlot)}.json，可切換其他時段或日期。</div>`;
      return;
    }

    els.editionMeta.textContent = `${state.selectedDate} ${slotLabel}｜顯示 ${filtered.length} / ${rawArticles.length} 篇（產出時間：${formatTime(state.editionData.generated_at)}）`;
    if (!filtered.length) {
      els.articleList.innerHTML = `<div class="empty-state">此期版面在目前篩選條件下沒有報導。</div>`;
      return;
    }
    els.articleList.innerHTML = `<div class="card-grid">${filtered.map(renderArticleCard).join("")}</div>`;
  }

  async function resolveArticleDetail(cardItem) {
    if (cardItem?.article_file) {
      const rel = cardItem.article_file.startsWith("./")
        ? cardItem.article_file
        : `./${cardItem.article_file.replace(/^\/+/, "")}`;
      const full = await fetchJsonOrNull(rel);
      if (full && typeof full === "object") {
        return { ...cardItem, ...full };
      }
    }
    if (cardItem?.fp) {
      const datePart = cardItem.published_at ? new Date(cardItem.published_at) : null;
      if (datePart && !Number.isNaN(datePart.getTime())) {
        const fmt = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Taipei",
          year: "2-digit",
          month: "2-digit",
          day: "2-digit",
        });
        const parts = Object.fromEntries(fmt.formatToParts(datePart).map((p) => [p.type, p.value]));
        const fallbackPath = `./articles/${parts.year}/${parts.month}/${parts.day}/${encodeURIComponent(cardItem.fp)}.json`;
        const full = await fetchJsonOrNull(fallbackPath);
        if (full && typeof full === "object") {
          return { ...cardItem, ...full };
        }
      }
    }
    return cardItem;
  }

  async function openDetailByFp(fp) {
    if (!fp || !els.detailDrawer || !els.detailContent) return;
    const pool = state.viewMode === "timeline" ? state.timelineArticles : state.editionData?.articles || [];
    const found = pool.find((x) => String(x.fp) === String(fp));
    if (!found) return;

    state.activeArticle = found;
    els.detailContent.innerHTML = `<p class="muted">載入完整報導與來源中…</p>`;
    els.detailDrawer.classList.add("open");
    if (els.detailBackdrop) els.detailBackdrop.classList.add("open");

    const detail = await resolveArticleDetail(found);
    state.activeArticle = detail;

    els.detailContent.innerHTML = `
      <div class="detail-meta">
        <span class="badge category-badge">${escapeHtml(detail.category || "綜合")}</span>
        <span class="badge mode-badge">${escapeHtml(detail.mode === "online_search" ? "聯網查核" : "離線 RSS")}</span>
        <span>${escapeHtml(formatTime(detail.published_at))}</span>
      </div>
      <h2 class="detail-title">${escapeHtml(detail.title || "未命名報導")}</h2>
      ${detail.background ? `<section class="detail-section"><h3>事件背景與事實脈絡</h3><p>${escapeHtml(detail.background)}</p></section>` : ""}
      <section class="detail-section">
        <h3>多方觀點對照</h3>
        <div class="perspectives-grid">
          ${renderPerspectiveBlock(detail.perspectives?.side_a, "相關方甲")}
          ${renderPerspectiveBlock(detail.perspectives?.side_b, "相關方乙")}
        </div>
      </section>
      ${detail.notice ? `<section class="detail-section detail-notice"><h3>查核與判讀提醒</h3><p>${escapeHtml(detail.notice)}</p></section>` : ""}
      <section class="detail-section">
        <h3>報導來源</h3>
        ${renderSourcesHtml(detail)}
      </section>
    `;
  }

  function closeDetail() {
    if (els.detailDrawer) els.detailDrawer.classList.remove("open");
    if (els.detailBackdrop) els.detailBackdrop.classList.remove("open");
    state.activeArticle = null;
  }

  async function loadEditionView() {
    if (!state.selectedDate) {
      const nowParts = getTaipeiNowParts();
      state.selectedDate = nowParts.yymmdd;
      state.selectedSlot = state.selectedSlot || nowParts.defaultSlot;
    }
    if (!state.selectedSlot) {
      state.selectedSlot = getTaipeiNowParts().defaultSlot;
    }

    if (els.dateInput) els.dateInput.value = yymmddToIso(state.selectedDate);
    if (els.slotSelect) els.slotSelect.value = state.selectedSlot;
    renderSlotTabs();

    const editionUrl = `./editions/${state.selectedDate}/${state.selectedSlot}.json`;
    let data = await fetchJsonOrNull(editionUrl);

    // 若指定時段尚無檔案，自動嘗試同日其他時段作為 fallback
    if (!data) {
      for (const candidateSlot of SLOT_ORDER) {
        if (candidateSlot === state.selectedSlot) continue;
        const tryData = await fetchJsonOrNull(`./editions/${state.selectedDate}/${candidateSlot}.json`);
        if (tryData) {
          data = tryData;
          state.selectedSlot = candidateSlot;
          if (els.slotSelect) els.slotSelect.value = candidateSlot;
          renderSlotTabs();
          break;
        }
      }
    }

    state.editionData = data;
    renderArticles();
  }

  async function loadTimelineView() {
    const recentEditions = Array.isArray(state.systemStatus?.recent_editions)
      ? state.systemStatus.recent_editions.slice(0, 8)
      : [];

    const editionUrls = recentEditions.map((e) =>
      e?.edition_file
        ? e.edition_file.startsWith("./")
          ? e.edition_file
          : `./${String(e.edition_file).replace(/^\/+/, "")}`
        : `./editions/${e.date}/${e.slot}.json`
    );

    if (!editionUrls.length) {
      const nowParts = getTaipeiNowParts();
      for (const s of SLOT_ORDER) {
        editionUrls.push(`./editions/${nowParts.yymmdd}/${s}.json`);
      }
    }

    const results = await Promise.all(editionUrls.map((u) => fetchJsonOrNull(u)));
    const seenFp = new Set();
    const merged = [];

    for (const ed of results) {
      if (!ed || !Array.isArray(ed.articles)) continue;
      for (const art of ed.articles) {
        const key = art.fp || `${art.title}|${art.published_at}`;
        if (seenFp.has(key)) continue;
        seenFp.add(key);
        merged.push({ ...art, slot: art.slot || ed.slot || "" });
      }
    }

    merged.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")));
    state.timelineArticles = merged;
    renderArticles();
  }

  function syncViewButtons() {
    const isEdition = state.viewMode === "edition";
    if (els.viewEditionBtn) els.viewEditionBtn.classList.toggle("active", isEdition);
    if (els.viewTimelineBtn) els.viewTimelineBtn.classList.toggle("active", !isEdition);
  }

  async function refreshAll() {
    state.systemStatus = await fetchJsonOrNull("./system_status.json");
    renderSystemStatus();

    if (!state.selectedDate && state.systemStatus?.latest_edition?.date) {
      state.selectedDate = state.systemStatus.latest_edition.date;
    }
    if (!state.selectedSlot && state.systemStatus?.latest_edition?.slot) {
      state.selectedSlot = state.systemStatus.latest_edition.slot;
    }

    syncViewButtons();
    if (state.viewMode === "timeline") {
      await loadTimelineView();
    } else {
      await loadEditionView();
    }
  }

  function bindEvents() {
    if (els.dateInput) {
      els.dateInput.addEventListener("change", async (e) => {
        const nextDate = isoToYYMMDD(e.target.value);
        if (!nextDate) return;
        state.selectedDate = nextDate;
        state.viewMode = "edition";
        syncViewButtons();
        await loadEditionView();
      });
    }

    if (els.slotSelect) {
      els.slotSelect.addEventListener("change", async (e) => {
        state.selectedSlot = e.target.value;
        state.viewMode = "edition";
        syncViewButtons();
        await loadEditionView();
      });
    }

    if (els.slotTabs) {
      els.slotTabs.addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-slot]");
        if (!btn) return;
        state.selectedSlot = btn.getAttribute("data-slot") || "";
        state.viewMode = "edition";
        syncViewButtons();
        await loadEditionView();
      });
    }

    if (els.viewEditionBtn) {
      els.viewEditionBtn.addEventListener("click", async () => {
        state.viewMode = "edition";
        syncViewButtons();
        await loadEditionView();
      });
    }

    if (els.viewTimelineBtn) {
      els.viewTimelineBtn.addEventListener("click", async () => {
        state.viewMode = "timeline";
        syncViewButtons();
        await loadTimelineView();
      });
    }

    if (els.categorySelect) {
      els.categorySelect.addEventListener("change", (e) => {
        state.category = e.target.value;
        renderArticles();
      });
    }

    if (els.searchInput) {
      els.searchInput.addEventListener("input", (e) => {
        state.search = e.target.value || "";
        renderArticles();
      });
    }

    if (els.refreshBtn) {
      els.refreshBtn.addEventListener("click", async () => {
        await refreshAll();
      });
    }

    if (els.fontDecBtn) {
      els.fontDecBtn.addEventListener("click", () => {
        state.fontScale = Math.max(0.85, Number((state.fontScale - 0.05).toFixed(2)));
        applyTypography();
      });
    }

    if (els.fontIncBtn) {
      els.fontIncBtn.addEventListener("click", () => {
        state.fontScale = Math.min(1.3, Number((state.fontScale + 0.05).toFixed(2)));
        applyTypography();
      });
    }

    if (els.fontToggleBtn) {
      els.fontToggleBtn.addEventListener("click", () => {
        state.fontSerif = !state.fontSerif;
        applyTypography();
      });
    }

    if (els.articleList) {
      els.articleList.addEventListener("click", async (e) => {
        const trigger = e.target.closest("[data-open-fp], .article-card");
        if (!trigger) return;
        const fp = trigger.getAttribute("data-open-fp") || trigger.getAttribute("data-fp");
        if (fp) await openDetailByFp(fp);
      });
    }

    if (els.detailCloseBtn) els.detailCloseBtn.addEventListener("click", closeDetail);
    if (els.detailBackdrop) els.detailBackdrop.addEventListener("click", closeDetail);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDetail();
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    applyTypography();
    bindEvents();
    await refreshAll();
  });
})();
