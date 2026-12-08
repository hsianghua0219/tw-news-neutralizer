(() => {
  const STORAGE_KEY = "toner_newsroom_prefs_v1";
  const DATA_SOURCES = ["./data/neutralized_articles.json"];

  const CATEGORY_MAP = {
    社會: "社會",
    社會公共: "社會",
    民生: "民生",
    民生經濟: "民生",
    政治: "政治",
    台灣政治: "政治",
    臺灣政治: "政治",
    科技: "科技",
    科技產業: "科技",
    國際: "國際",
    國際動態: "國際",
  };

  const NOTICE_CARD_RULES = [
    {
      keywords: ["165", "詐騙", "反詐", "假投資"],
      tone: "alert",
      title: "165 反詐騙提醒",
      body: "遇可疑投資、不明連結或匯款要求，請撥打警政署 165 反詐騙諮詢專線查證。",
    },
    {
      keywords: ["自殺", "輕生", "心理", "輔導", "情緒", "安心"],
      tone: "alert",
      title: "心理關懷與求助專線",
      body: "若您或身邊親友正經歷情緒低潮，請撥打衛福部 1925 安心專線、生命線 1995 或張老師 1980。",
    },
    {
      keywords: ["災情", "地震", "颱風", "淹水", "火災", "警戒", "避難"],
      tone: "alert",
      title: "防災與安全提醒",
      body: "請留意中央氣象署與地方政府最新警戒通報，避免前往危險區域並注意自身安全。",
    },
    {
      keywords: ["弱勢", "社福", "救助", "兒少", "長者", "家暴"],
      tone: "info",
      title: "社會福利與關懷資源",
      body: "如需急難救助或家庭支持服務，可撥打 1957 福利諮詢專線或 113 保護專線。",
    },
  ];

  const state = {
    view: "live",
    slot: "all",
    category: "ALL",
    hidePolitics: false,
    report: null,
  };

  function normalizeCategory(rawCat) {
    const c = String(rawCat || "").trim();
    return CATEGORY_MAP[c] || c || "綜合";
  }

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      const root = document.documentElement;
      if (saved.theme) root.dataset.theme = saved.theme;
      if (saved.font) root.dataset.font = saved.font;
      if (saved.textSize) root.dataset.textSize = saved.textSize;
    } catch (_) {}
    syncPrefButtons();
  }

  function savePrefs() {
    const root = document.documentElement;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          theme: root.dataset.theme,
          font: root.dataset.font,
          textSize: root.dataset.textSize,
        })
      );
    } catch (_) {}
  }

  function syncPrefButtons() {
    const root = document.documentElement;
    document.querySelectorAll(".preference-button").forEach((btn) => {
      const pref = btn.dataset.pref;
      const val = btn.dataset.value;
      const current =
        pref === "theme"
          ? root.dataset.theme
          : pref === "font"
          ? root.dataset.font
          : root.dataset.textSize;
      btn.setAttribute("aria-pressed", String(current === val));
    });
  }

  function bindKickerExpansion() {
    const kicker = document.querySelector(".kicker[data-abbr][data-full]");
    if (!kicker) return;

    const abbrText = kicker.dataset.abbr;
    const fullText = kicker.dataset.full;
    let longPressTimer = null;
    let isLongPressed = false;

    const expand = () => {
      kicker.textContent = fullText;
      kicker.classList.add("is-expanded");
    };

    const restore = () => {
      kicker.textContent = abbrText;
      kicker.classList.remove("is-expanded");
    };

    kicker.addEventListener("mouseenter", expand);
    kicker.addEventListener("mouseleave", () => {
      if (!isLongPressed) restore();
    });
    kicker.addEventListener("focus", expand);
    kicker.addEventListener("blur", restore);

    kicker.addEventListener(
      "touchstart",
      (e) => {
        isLongPressed = false;
        clearTimeout(longPressTimer);
        longPressTimer = setTimeout(() => {
          isLongPressed = true;
          expand();
        }, 350);
        e.stopPropagation();
      },
      { passive: true }
    );

    const endTouch = (e) => {
      clearTimeout(longPressTimer);
      if (isLongPressed) {
        e.preventDefault();
        isLongPressed = false;
        restore();
      }
    };

    kicker.addEventListener("touchend", endTouch, { passive: false });
    kicker.addEventListener("touchcancel", endTouch, { passive: false });
  }

  function resolveNoticeCard(noticeText) {
    const text = (noticeText || "").trim();
    if (!text) return null;
    for (const rule of NOTICE_CARD_RULES) {
      if (rule.keywords.some((kw) => text.includes(kw))) {
        return { tone: rule.tone, title: `${rule.title}（${text}）`, body: rule.body };
      }
    }
    return { tone: "info", title: "編輯查核提示", body: text };
  }

  function getTimeSlot(isoStr) {
    if (!isoStr) return "night";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "night";
    const h = d.getHours();
    if (h >= 5 && h < 10) return "morning";
    if (h >= 10 && h < 15) return "noon";
    if (h >= 15 && h < 20) return "evening";
    return "night";
  }

  function formatTime(isoStr) {
    if (!isoStr) return "時間未標註";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleString("zh-TW", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderSideBox(sideObj, fallbackLabel) {
    const label = (sideObj && sideObj.label) || fallbackLabel;
    const points = Array.isArray(sideObj && sideObj.points) ? sideObj.points : [];
    const body =
      points.length > 0
        ? `<ul>${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`
        : `<p class="side-empty">目前尚無公開回應或對立陳述</p>`;
    return `<div class="side-box"><span class="side-label">${escapeHtml(label)}</span>${body}</div>`;
  }

  function renderSources(item) {
    const list = [];
    if (item.primary && item.primary.url) {
      list.push({ tag: "主來源", ...item.primary });
    }
    (item.supplemental_refs || []).forEach((r) => list.push({ tag: "同事件補充", ...r }));
    (item.related_coverage || []).forEach((r) => list.push({ tag: "相關報導", ...r }));
    if (list.length === 0) return "";

    const rows = list
      .map(
        (s) =>
          `<li><strong>[${escapeHtml(s.tag)}]</strong> ${escapeHtml(s.source || "來源")}・` +
          `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title || s.url)}</a> ` +
          `<span>(${escapeHtml(formatTime(s.published_at))})</span></li>`
      )
      .join("");

    return `<details class="sources-details"><summary>可追溯來源與時間軸（共 ${list.length} 筆）</summary><ul class="source-timeline">${rows}</ul></details>`;
  }

  function renderArticles() {
    const listEl = document.getElementById("story-list");
    const statusEl = document.getElementById("feed-status");
    const rawArticles = (state.report && state.report.articles) || [];

    const filtered = rawArticles.filter((item) => {
      if (item.status !== "ok" || !item.article) return false;
      const art = item.article;
      const cat = normalizeCategory(art.category);
      if (state.hidePolitics && cat === "政治") return false;
      if (state.category !== "ALL" && cat !== state.category) return false;
      if (state.view === "editions" && state.slot !== "all") {
        const pub = item.primary && item.primary.published_at;
        if (getTimeSlot(pub) !== state.slot) return false;
      }
      return true;
    });

    statusEl.textContent = `${filtered.length} 則`;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="story-card"><p class="muted">目前篩選條件下尚無已歸檔報導。</p></div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((item) => {
        const art = item.article;
        const cat = normalizeCategory(art.category);
        const pubTime = item.primary && item.primary.published_at;
        const modeLabel = item.mode === "online_search" ? "聯網查證" : "離線文本";
        const noticeCard = resolveNoticeCard(art.notice);
        const noticeHtml = noticeCard
          ? `<div class="notice-card ${noticeCard.tone === "info" ? "info" : ""}"><div><span class="notice-title">${escapeHtml(
              noticeCard.title
            )}</span><span>${escapeHtml(noticeCard.body)}</span></div></div>`
          : "";

        return `
          <article class="story-card">
            <div class="story-meta">
              <span class="badge-cat">${escapeHtml(cat)}</span>
              <span class="badge-mode">${modeLabel}</span>
              <span>${escapeHtml(formatTime(pubTime))}</span>
              <span>・指紋 <code>${escapeHtml(item.fp || "")}</code></span>
              ${art.needs_followup ? `<span class="badge-followup">持續追蹤</span>` : ""}
            </div>
            <h3 class="story-title">${escapeHtml(art.title || "")}</h3>
            <p class="story-background">${escapeHtml(art.background || "")}</p>
            <div class="perspectives-grid">
              ${renderSideBox(art.perspectives && art.perspectives.side_a, "相關方甲")}
              ${renderSideBox(art.perspectives && art.perspectives.side_b, "相關方乙")}
            </div>
            ${noticeHtml}
            ${renderSources(item)}
          </article>
        `;
      })
      .join("");
  }

  function renderMetrics(report) {
    if (!report) return;
    const okCount = (report.online_ok_count || 0) + (report.offline_ok_count || 0);
    document.getElementById("metric-articles").textContent = `${okCount} 篇`;
    document.getElementById("metric-modes").textContent = `${report.online_ok_count || 0} 聯網 / ${report.offline_ok_count || 0} 離線`;
    const tokens = report.total_usage && report.total_usage.total_tokens;
    document.getElementById("metric-tokens").textContent = tokens != null ? tokens.toLocaleString() : "—";
    document.getElementById("metric-updated").textContent = `模型：${report.writer_model || "Gemini"}`;
  }

  async function initData() {
    document.getElementById("edition-date").textContent = new Date().toLocaleDateString("zh-TW", {
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "long",
    });

    for (const url of DATA_SOURCES) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) continue;
        state.report = await res.json();
        renderMetrics(state.report);
        renderArticles();
        return;
      } catch (_) {}
    }
    document.getElementById("feed-status").textContent = "0 則";
  }

  function bindEvents() {
    document.querySelectorAll(".preference-button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pref = btn.dataset.pref;
        const val = btn.dataset.value;
        const root = document.documentElement;
        if (pref === "theme") root.dataset.theme = val;
        if (pref === "font") root.dataset.font = val;
        if (pref === "text-size") root.dataset.textSize = val;
        syncPrefButtons();
        savePrefs();
      });
    });

    document.querySelectorAll(".news-nav-link").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.view = btn.dataset.view;
        document.querySelectorAll(".news-nav-link").forEach((b) =>
          b.setAttribute("aria-current", b === btn ? "page" : "false")
        );
        document.getElementById("slot-nav").hidden = state.view !== "editions";
        renderArticles();
      });
    });

    document.querySelectorAll(".text-nav-link").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.slot = btn.dataset.slot;
        document.querySelectorAll(".text-nav-link").forEach((b) =>
          b.setAttribute("aria-current", String(b === btn))
        );
        renderArticles();
      });
    });

    document.querySelectorAll(".cat-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.cat;
        document.querySelectorAll(".cat-chip").forEach((b) =>
          b.setAttribute("aria-pressed", String(b === btn))
        );
        renderArticles();
      });
    });

    document.getElementById("politics-toggle").addEventListener("change", (e) => {
      state.hidePolitics = e.target.checked;
      renderArticles();
    });
  }

  loadPrefs();
  bindKickerExpansion();
  bindEvents();
  initData();
})();
