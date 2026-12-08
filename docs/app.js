(() => {
  const STORAGE_KEY = "toner_newsroom_prefs_v1";
  const INDEX_SOURCES = [
    "./articles/index.json",
    "./data/neutralized_articles.json",
  ];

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
    meta: null,
    entries: [],
  };

  const detailCache = new Map();

  function sanitizeTitleFilename(title, maxLen = 180) {
    let cleaned = String(title || "")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "＿")
      .replace(/\s+/g, " ")
      .replace(/^[ .]+|[ .]+$/g, "");
    if (!cleaned) cleaned = "untitled";
    if (cleaned.length > maxLen) {
      cleaned = cleaned.slice(0, maxLen);
    }
    return `${cleaned}.json`;
  }

  function formatGenerationMode(mode) {
    return mode === "online_search" ? "聯網生成" : "RSS 生成";
  }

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

  function normalizeSideData(sideObj, fallbackLabel, fallbackPoints = []) {
    const label = (sideObj && sideObj.label) || fallbackLabel || "相關方";
    const rawPoints = Array.isArray(sideObj && sideObj.points)
      ? sideObj.points
      : Array.isArray(fallbackPoints)
      ? fallbackPoints
      : [];
    const points = rawPoints.map((p) => String(p || "").trim()).filter(Boolean);
    return { label, points };
  }

  function renderSideBox(sideObj, fallbackLabel, fallbackPoints = []) {
    const { label, points } = normalizeSideData(sideObj, fallbackLabel, fallbackPoints);
    const body =
      points.length > 0
        ? `<ul>${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`
        : `<p class="side-empty">目前尚無公開回應或對立陳述</p>`;
    return `<div class="side-box"><span class="side-label">${escapeHtml(label)}</span>${body}</div>`;
  }

  function extractSourceUrl(entry) {
    if (!entry) return "";
    if (typeof entry === "string") return entry.trim();
    if (typeof entry === "object") {
      return String(
        entry.url ||
          entry.link ||
          entry.href ||
          entry.source_url ||
          entry.uri ||
          ""
      ).trim();
    }
    return "";
  }

  function renderSourcesFromDetail(detailItem) {
    if (!detailItem) {
      return `<p class="muted">展開後將讀取該篇標題對應的 JSON 來源與時間軸。</p>`;
    }

    const art =
      detailItem && typeof detailItem.article === "object" && detailItem.article !== null
        ? detailItem.article
        : {};

    const candidates = [];
    const pushItem = (tag, raw) => {
      if (!raw) return;
      if (typeof raw === "string") {
        const u = raw.trim();
        if (u) candidates.push({ tag, url: u, title: u, source: "來源" });
        return;
      }
      if (typeof raw === "object") {
        const u = extractSourceUrl(raw);
        if (u) {
          candidates.push({
            tag,
            ...raw,
            url: u,
            title: raw.title || raw.headline || raw.name || u,
            source: raw.source || raw.publisher || raw.media || "來源",
          });
        }
      }
    };

    pushItem(
      "主來源",
      detailItem.primary || detailItem.primary_source || art.primary || art.primary_source
    );

    const arrayFields = [
      ["同事件補充", detailItem.supplemental_refs],
      ["同事件補充", art.supplemental_refs],
      ["相關報導", detailItem.related_coverage],
      ["相關報導", art.related_coverage],
      ["參考來源", detailItem.sources],
      ["參考來源", art.sources],
      ["引用來源", detailItem.citations],
      ["引用來源", art.citations],
      ["參考資料", detailItem.references],
      ["參考資料", art.references],
      ["相關連結", detailItem.links],
      ["相關連結", art.links],
      ["來源網址", detailItem.urls],
      ["來源網址", art.urls],
    ];

    for (const [tag, arr] of arrayFields) {
      if (Array.isArray(arr)) {
        arr.forEach((item) => pushItem(tag, item));
      }
    }

    const seenUrls = new Set();
    const dedupedList = [];
    for (const s of candidates) {
      const key = s.url.replace(/\/+$/, "").toLowerCase();
      if (!key || seenUrls.has(key)) continue;
      seenUrls.add(key);
      dedupedList.push(s);
    }

    if (dedupedList.length === 0) {
      return `<p class="muted">此篇 JSON 尚未附帶外部來源連結。</p>`;
    }

    const rows = dedupedList
      .map(
        (s) =>
          `<li><strong>[${escapeHtml(s.tag)}]</strong> ${escapeHtml(s.source)}・` +
          `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title)}</a> ` +
          `${s.published_at ? `<span>(${escapeHtml(formatTime(s.published_at))})</span>` : ""}</li>`
      )
      .join("");

    return `<ul class="source-timeline">${rows}</ul>`;
  }

  async function fetchArticleByTitleFile(fileUrl) {
    if (!fileUrl) return null;
    if (detailCache.has(fileUrl)) {
      return detailCache.get(fileUrl);
    }
    const res = await fetch(fileUrl, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    detailCache.set(fileUrl, data);
    return data;
  }

  function normalizeIndexEntries(rawJson) {
    if (Array.isArray(rawJson.items)) {
      return rawJson.items.map((it) => {
        const title = it.title || (it.article && it.article.title) || "未命名報導";
        const file = it.file || `./articles/${encodeURIComponent(sanitizeTitleFilename(title))}`;
        const art = it.article || {};
        const persp = art.perspectives || it.perspectives || {};
        const sideA = normalizeSideData(
          persp.side_a,
          it.side_a_label || "相關方甲",
          it.side_a_points || []
        );
        const sideB = normalizeSideData(
          persp.side_b,
          it.side_b_label || "相關方乙",
          it.side_b_points || []
        );

        return {
          fp: it.fp || "",
          title,
          category: it.category || art.category || "綜合",
          mode: it.mode || "offline_rss",
          published_at: it.published_at || (it.primary && it.primary.published_at) || "",
          background: art.background || it.background || it.background_preview || "",
          side_a: sideA,
          side_b: sideB,
          notice: it.notice || art.notice || "",
          needs_followup: Boolean(it.needs_followup ?? art.needs_followup),
          file,
        };
      });
    }

    if (Array.isArray(rawJson.articles)) {
      return rawJson.articles
        .filter((it) => it && it.status === "ok" && it.article)
        .map((it) => {
          const art = it.article;
          const title = art.title || it.title || "未命名報導";
          const file = it.json_file || `./articles/${encodeURIComponent(sanitizeTitleFilename(title))}`;
          detailCache.set(file, it);
          const persp = art.perspectives || {};
          return {
            fp: it.fp || "",
            title,
            category: art.category || "綜合",
            mode: it.mode || "offline_rss",
            published_at: (it.primary && it.primary.published_at) || it.published_at || "",
            background: art.background || "",
            side_a: normalizeSideData(persp.side_a, "相關方甲"),
            side_b: normalizeSideData(persp.side_b, "相關方乙"),
            notice: art.notice || "",
            needs_followup: Boolean(art.needs_followup),
            file,
          };
        });
    }

    return [];
  }

  function renderArticles() {
    const listEl = document.getElementById("story-list");
    const statusEl = document.getElementById("feed-status");
    const entries = state.entries || [];

    const filtered = entries.filter((entry) => {
      const cat = normalizeCategory(entry.category);
      if (state.hidePolitics && cat === "政治") return false;
      if (state.category !== "ALL" && cat !== state.category) return false;
      if (state.view === "editions" && state.slot !== "all") {
        if (getTimeSlot(entry.published_at) !== state.slot) return false;
      }
      return true;
    });

    statusEl.textContent = `${filtered.length} 則`;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="story-card"><p class="muted">目前篩選條件下尚無已歸檔報導。</p></div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((entry) => {
        const cat = normalizeCategory(entry.category);
        const modeLabel = formatGenerationMode(entry.mode);
        const followupHtml = entry.needs_followup
          ? `<span class="badge-followup">持續追蹤</span>`
          : "";

        const noticeCard = resolveNoticeCard(entry.notice);
        const noticeHtml = noticeCard
          ? `<div class="notice-card ${noticeCard.tone === "info" ? "info" : ""}"><div><span class="notice-title">${escapeHtml(
              noticeCard.title
            )}</span><span>${escapeHtml(noticeCard.body)}</span></div></div>`
          : "";

        const cachedDetail = detailCache.get(entry.file);
        const cachedArt =
          cachedDetail && typeof cachedDetail.article === "object" && cachedDetail.article !== null
            ? cachedDetail.article
            : cachedDetail;

        const backgroundText =
          cachedArt && cachedArt.background ? cachedArt.background : entry.background;
        const persp = (cachedArt && cachedArt.perspectives) || {};

        const sideAHtml = renderSideBox(
          persp.side_a,
          entry.side_a?.label || "相關方甲",
          entry.side_a?.points || []
        );
        const sideBHtml = renderSideBox(
          persp.side_b,
          entry.side_b?.label || "相關方乙",
          entry.side_b?.points || []
        );

        const sourcesBodyHtml = cachedDetail
          ? renderSourcesFromDetail(cachedDetail)
          : `<p class="muted">展開後將抓取 <code>${escapeHtml(entry.file)}</code></p>`;

        return `
          <article class="story-card" data-file="${escapeHtml(entry.file)}">
            <div class="story-meta">
              <span class="badge-cat">${escapeHtml(cat)}</span>
              <span class="badge-mode">${modeLabel}</span>
              ${followupHtml}
              <span>${escapeHtml(formatTime(entry.published_at))}</span>
              ${entry.fp ? `<span>・指紋 <code>${escapeHtml(entry.fp)}</code></span>` : ""}
            </div>
            <h3 class="story-title">${escapeHtml(entry.title || "")}</h3>
            <p class="story-background">${escapeHtml(backgroundText || "")}</p>
            <div class="perspectives-grid">
              ${sideAHtml}
              ${sideBHtml}
            </div>
            ${noticeHtml}
            <details class="sources-details" data-file="${escapeHtml(entry.file)}">
              <summary>載入完整報導與可追溯來源（${escapeHtml(entry.file)}）</summary>
              <div class="detail-body">${sourcesBodyHtml}</div>
            </details>
          </article>
        `;
      })
      .join("");

    listEl.querySelectorAll("details.sources-details").forEach((detailsEl) => {
      detailsEl.addEventListener("toggle", async () => {
        if (!detailsEl.open) return;
        const fileUrl = detailsEl.dataset.file;
        const bodyEl = detailsEl.querySelector(".detail-body");
        const cardEl = detailsEl.closest(".story-card");
        if (!bodyEl || !fileUrl) return;

        if (detailCache.has(fileUrl)) {
          bodyEl.innerHTML = renderSourcesFromDetail(detailCache.get(fileUrl));
          return;
        }

        bodyEl.innerHTML = `<p class="muted">正在讀取 ${escapeHtml(fileUrl)} ...</p>`;
        try {
          const fullItem = await fetchArticleByTitleFile(fileUrl);
          bodyEl.innerHTML = renderSourcesFromDetail(fullItem);

          const fullArt =
            fullItem && typeof fullItem.article === "object" && fullItem.article !== null
              ? fullItem.article
              : fullItem;

          if (fullArt && cardEl) {
            const bgEl = cardEl.querySelector(".story-background");
            const gridEl = cardEl.querySelector(".perspectives-grid");
            if (bgEl && fullArt.background) {
              bgEl.textContent = fullArt.background;
            }
            if (gridEl && fullArt.perspectives) {
              gridEl.innerHTML =
                renderSideBox(fullArt.perspectives.side_a, "相關方甲") +
                renderSideBox(fullArt.perspectives.side_b, "相關方乙");
            }
          }
        } catch (_) {
          bodyEl.innerHTML = `<p class="muted">無法載入 ${escapeHtml(fileUrl)}，請確認該標題 JSON 檔是否存在於 docs/articles/。</p>`;
        }
      });
    });
  }

  function renderMetrics(report) {
    if (!report) return;
    const okCount =
      (report.online_ok_count || 0) + (report.offline_ok_count || 0) ||
      (Array.isArray(report.items) ? report.items.length : 0);
    document.getElementById("metric-articles").textContent = `${okCount} 篇`;
    document.getElementById("metric-modes").textContent = `${report.online_ok_count || 0} 聯網 / ${report.offline_ok_count || 0} RSS`;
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

    for (const url of INDEX_SOURCES) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) continue;
        const json = await res.json();
        state.meta = json;
        state.entries = normalizeIndexEntries(json);
        renderMetrics(json);
        renderArticles();
        return;
      } catch (_) {}
    }

    state.entries = [];
    document.getElementById("feed-status").textContent = "0 則";
    renderArticles();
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
  bindEvents();
  initData();
})();
