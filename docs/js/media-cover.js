(() => {
  const { state, escapeHtml, isSafeHttpUrl, getCategory, getTags, getDigestLink } = window.TonerApp || {};

  const CATEGORY_QUERY_MAP = {
    政策: "taiwan government parliament legislature building",
    民生: "taipei city market street daily life economy",
    社會: "city street community architecture urban twilight",
    政治: "civic hall parliament architecture diplomacy",
    科技: "semiconductor microchip server technology",
    國際: "world map harbor diplomacy international airport",
    焦點: "newspaper journalism desk editorial",
  };

  const CATEGORY_GRADIENTS = {
    政策: ["#1d2d44", "#3e5c76", "#748cab"],
    民生: ["#5c3d2e", "#8c5e3c", "#b08968"],
    社會: ["#2b2d42", "#4a4e69", "#6c757d"],
    政治: ["#4a1c24", "#72323d", "#9e4756"],
    科技: ["#143642", "#265c6b", "#3a7ca5"],
    國際: ["#1b3b36", "#2f5d50", "#4f7766"],
    預設: ["#23211d", "#464037", "#6b6254"],
  };

  const COMMONS_LIST_CACHE = new Map();
  const COVER_RESULT_CACHE = new Map();

  function hashText(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function getCategoryGradient(cat) {
    return CATEGORY_GRADIENTS[cat] || CATEGORY_GRADIENTS["預設"];
  }

  // 1. 從文章物件或來源中抓出新聞直接關聯的外部圖片網址（僅導外，不存檔）
  function extractRssMediaUrl(item) {
    if (!item || typeof item !== "object") return "";
    const candidates = [
      item.image,
      item.image_url,
      item.thumbnail,
      item.cover_image,
      item.enclosure?.url,
      item.media_content?.url,
      Array.isArray(item.media_thumbnails) ? item.media_thumbnails[0]?.url : "",
      item.primary_source?.image,
      item.primary_source?.image_url,
      item.primary?.image,
      item.primary?.image_url,
    ];

    for (const arrKey of ["sources", "related_links", "supplemental_refs"]) {
      const list = item[arrKey];
      if (Array.isArray(list)) {
        for (const entry of list) {
          if (entry && typeof entry === "object") {
            candidates.push(entry.image, entry.image_url, entry.thumbnail);
          }
        }
      }
    }

    for (const u of candidates) {
      const clean = String(u || "").trim();
      if (isSafeHttpUrl && isSafeHttpUrl(clean)) return clean;
    }
    return "";
  }

  // 2. 向 Wikimedia Commons 搜尋開源示意圖（前端免金鑰、帶 origin=* 支援 CORS）
  async function searchWikimediaCandidates(queryText) {
    const q = String(queryText || "").trim();
    if (!q) return [];
    if (COMMONS_LIST_CACHE.has(q)) return COMMONS_LIST_CACHE.get(q);

    try {
      const params = new URLSearchParams({
        action: "query",
        format: "json",
        origin: "*",
        generator: "search",
        gsrnamespace: "6",
        gsrsearch: `${q} filetype:bitmap`,
        gsrlimit: "10",
        prop: "imageinfo",
        iiprop: "url|mime|size",
        iiurlwidth: "960",
      });

      const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        COMMONS_LIST_CACHE.set(q, []);
        return [];
      }

      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {});
      const urls = [];
      for (const p of pages) {
        const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
        const mime = String(info?.mime || "").toLowerCase();
        const width = Number(info?.thumbwidth || info?.width || 0);
        const height = Number(info?.thumbheight || info?.height || 0);
        const url = String(info?.thumburl || info?.url || "").trim();
        if (
          url &&
          isSafeHttpUrl &&
          isSafeHttpUrl(url) &&
          (mime.includes("jpeg") || mime.includes("jpg") || mime.includes("png") || mime.includes("webp")) &&
          (width === 0 || width >= 400) &&
          (height === 0 || height >= 220)
        ) {
          urls.push(url);
        }
      }
      COMMONS_LIST_CACHE.set(q, urls);
      return urls;
    } catch {
      COMMONS_LIST_CACHE.set(q, []);
      return [];
    }
  }

  async function searchWikimediaIllustration(queryText, seedKey = "") {
    const list = await searchWikimediaCandidates(queryText);
    if (!list.length) return "";
    const idx = hashText(seedKey || queryText) % list.length;
    return list[idx] || list[0] || "";
  }

  function loadCorsImage(url) {
    return new Promise((resolve) => {
      if (!url || (isSafeHttpUrl && !isSafeHttpUrl(url))) return resolve(null);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.referrerPolicy = "no-referrer";
      const timer = setTimeout(() => {
        img.src = "";
        resolve(null);
      }, 4500);

      img.onload = () => {
        clearTimeout(timer);
        if (img.naturalWidth >= 200 && img.naturalHeight >= 120) resolve(img);
        else resolve(null);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines = 3) {
    const chars = [...String(text || "").trim()];
    if (!chars.length) return [];
    const lines = [];
    let current = "";

    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
          return lines;
        }
      } else {
        current = test;
      }
    }
    if (current) {
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
      } else {
        lines.push(current);
      }
    }
    return lines;
  }

  function drawGradientBackdrop(ctx, width, height, cat, seedText) {
    const [c1, c2, c3] = getCategoryGradient(cat);
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, c1);
    grad.addColorStop(0.62, c2);
    grad.addColorStop(1, c3);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const glowX = width * (0.72 + (hashText(seedText) % 16) / 100);
    const glowY = height * 0.18;
    const radial = ctx.createRadialGradient(glowX, glowY, 20, glowX, glowY, width * 0.55);
    radial.addColorStop(0, "rgba(255, 255, 255, 0.16)");
    radial.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(40, 88);
    ctx.lineTo(width - 40, 88);
    ctx.stroke();
  }

  // 3. 在前端 Canvas 合成「開源示意圖 + 字」封面；外連失敗時自動繪製漸層底色字卡
  async function generateCoverResult(item, fp = "") {
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.title || "新聞摘要").trim();
    const seed = fp || title;
    const cacheKey = `${seed}|${cat}|${state?.theme || "light"}`;

    if (COVER_RESULT_CACHE.has(cacheKey)) {
      return COVER_RESULT_CACHE.get(cacheKey);
    }

    const query = CATEGORY_QUERY_MAP[cat] || CATEGORY_QUERY_MAP["焦點"];
    const candidates = await searchWikimediaCandidates(query);
    let bgImg = null;
    if (candidates.length) {
      const startIdx = hashText(seed) % candidates.length;
      for (let offset = 0; offset < Math.min(2, candidates.length); offset += 1) {
        const pickUrl = candidates[(startIdx + offset) % candidates.length];
        bgImg = await loadCorsImage(pickUrl);
        if (bgImg) break;
      }
    }

    const width = 960;
    const height = 460;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { dataUrl: "", hasPhoto: false, isGradientFallback: true };

    const hasPhoto = Boolean(bgImg);
    if (bgImg) {
      const scale = Math.max(width / bgImg.naturalWidth, height / bgImg.naturalHeight);
      const dw = bgImg.naturalWidth * scale;
      const dh = bgImg.naturalHeight * scale;
      const dx = (width - dw) / 2;
      const dy = (height - dh) / 2;
      ctx.drawImage(bgImg, dx, dy, dw, dh);

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, "rgba(18, 20, 23, 0.30)");
      grad.addColorStop(0.55, "rgba(18, 20, 23, 0.68)");
      grad.addColorStop(1, "rgba(18, 20, 23, 0.92)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else {
      drawGradientBackdrop(ctx, width, height, cat, seed);
    }

    const badgeLabel = hasPhoto
      ? `示意・${cat.slice(0, 4)}`
      : `字卡・${cat.slice(0, 4)}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillRect(42, 34, 122, 32);
    ctx.fillStyle = "#18181b";
    ctx.font = "700 16px sans-serif";
    ctx.fillText(badgeLabel, 54, 56);

    const subText = tags[0] ? `#${tags[0]}` : "T.O.N.E.R. 閱讀摘要";
    ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
    ctx.font = "500 16px sans-serif";
    ctx.fillText(subText, 180, 56);

    ctx.fillStyle = "#f8f5ef";
    ctx.font = "700 38px serif";
    const lines = wrapCanvasText(ctx, title, width - 88, 3);
    let textY = height - 62 - (lines.length - 1) * 52;
    for (const line of lines) {
      ctx.fillText(line, 44, textY);
      textY += 52;
    }

    let dataUrl = "";
    try {
      dataUrl = canvas.toDataURL("image/png");
    } catch {
      dataUrl = "";
    }

    const result = {
      dataUrl,
      hasPhoto,
      isGradientFallback: !hasPhoto,
    };
    if (dataUrl) {
      COVER_RESULT_CACHE.set(cacheKey, result);
    }
    return result;
  }

  async function generateCoverDataUrl(item, fp = "") {
    const res = await generateCoverResult(item, fp);
    return res?.dataUrl || "";
  }

  // 4. 漸層底色字卡 HTML（可立即展示，並作為開源圖或外連圖片失效時的備援視覺）
  function renderGradientCoverCardHtml(item, fp = "", badgePrefix = "字卡") {
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.title || "新聞摘要").trim();
    const [c1, c2, c3] = getCategoryGradient(cat);
    const tagText = tags[0] ? `#${tags[0]}` : "T.O.N.E.R.";
    const subLabel = `${badgePrefix}・${cat}`;

    return `
      <div class="story-gradient-cover" data-gradient-cover-fp="${escapeHtml(fp)}" style="--cover-c1:${c1};--cover-c2:${c2};--cover-c3:${c3};">
        <div class="story-gradient-cover-head">
          <span class="story-gradient-badge">${escapeHtml(subLabel)}</span>
          <span class="story-gradient-tag">${escapeHtml(tagText)}</span>
        </div>
        <div class="story-gradient-cover-title">${escapeHtml(title)}</div>
      </div>
    `;
  }

  function renderCoverSlotHtml(item, fp = "") {
    const title = escapeHtml(item?.title || "新聞封面字卡");
    return `
      <div class="story-cover-slot" data-cover-slot-fp="${escapeHtml(fp)}">
        ${renderGradientCoverCardHtml(item, fp, "示意")}
        <img class="story-auto-cover" data-cover-fp="${escapeHtml(fp)}" alt="${title}" loading="lazy" referrerpolicy="no-referrer" hidden />
      </div>
    `;
  }

  // 5. 渲染「連結導外」區的新聞關聯圖（直接導外不存檔；外連圖片載入失敗時退回漸層底色字卡）
  function renderExternalRelatedMediaHtml(item) {
    const imgUrl = extractRssMediaUrl(item);
    const linkObj = getDigestLink ? getDigestLink(item) : null;
    const href = linkObj?.url || imgUrl;
    if (!imgUrl || !isSafeHttpUrl || !isSafeHttpUrl(imgUrl) || !isSafeHttpUrl(href)) return "";

    const publisher = String(linkObj?.publisher || item?.source_names?.[0] || "原站").trim();
    const title = String(item?.title || "查看新聞原圖與報導").trim();
    const cat = getCategory ? getCategory(item) : "焦點";
    const [c1, c2, c3] = getCategoryGradient(cat);

    return `
      <a class="rss-external-media-card" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" data-external-media-card>
        <img class="rss-external-media-img" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(title)}" loading="lazy" referrerpolicy="no-referrer" data-external-media-img />
        <div class="rss-external-fallback-card" style="--cover-c1:${c1};--cover-c2:${c2};--cover-c3:${c3};" hidden>
          <div class="story-gradient-cover-head">
            <span class="story-gradient-badge">${escapeHtml(cat)}・${escapeHtml(publisher)}</span>
            <span class="story-gradient-tag">原圖外連備援</span>
          </div>
          <div class="rss-external-fallback-title">${escapeHtml(title)}</div>
        </div>
        <span class="rss-external-media-caption">新聞關聯圖（${escapeHtml(publisher)}）・前往原站檢視 ↗</span>
      </a>
    `;
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    extractRssMediaUrl,
    searchWikimediaIllustration,
    generateCoverResult,
    generateCoverDataUrl,
    renderGradientCoverCardHtml,
    renderCoverSlotHtml,
    renderExternalRelatedMediaHtml,
  });
})();