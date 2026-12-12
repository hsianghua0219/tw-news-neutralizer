(() => {
  const { state, escapeHtml, isSafeHttpUrl, getCategory, getTags } = window.TonerApp || {};

  const CATEGORY_QUERY_MAP = {
    政治: "parliament government building architecture",
    財經: "stock exchange finance chart office",
    科技: "semiconductor circuit board server technology",
    環境: "forest mountain nature conservation",
    生活: "city street daily life community",
    國際: "world globe diplomacy harbor",
  };

  const COMMONS_CACHE = new Map();
  const COVER_DATA_URL_CACHE = new Map();

  // 1. 從 RSS 條目物件中抓出新聞直接關聯的圖片網址
  function extractRssMediaUrl(item) {
    if (!item || typeof item !== "object") return "";
    const candidates = [
      item.image,
      item.image_url,
      item.thumbnail,
      item.enclosure?.url,
      item.media_content?.url,
      Array.isArray(item.media_thumbnails) ? item.media_thumbnails[0]?.url : "",
      item.primary?.image,
    ];
    for (const u of candidates) {
      const clean = String(u || "").trim();
      if (isSafeHttpUrl(clean)) return clean;
    }
    return "";
  }

  // 2. 向 Wikimedia Commons 搜尋開源示意圖（前端免金鑰、帶 origin=* 支援 CORS）
  async function searchWikimediaIllustration(queryText) {
    const q = String(queryText || "").trim();
    if (!q) return "";
    if (COMMONS_CACHE.has(q)) return COMMONS_CACHE.get(q);

    try {
      const params = new URLSearchParams({
        action: "query",
        format: "json",
        origin: "*",
        generator: "search",
        gsrnamespace: "6", // File:
        gsrsearch: `${q} filetype:bitmap`,
        gsrlimit: "6",
        prop: "imageinfo",
        iiprop: "url|mime",
        iiurlwidth: "960",
      });

      const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        COMMONS_CACHE.set(q, "");
        return "";
      }

      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {});
      for (const p of pages) {
        const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
        const mime = String(info?.mime || "").toLowerCase();
        const url = String(info?.thumburl || info?.url || "").trim();
        if (
          url &&
          isSafeHttpUrl(url) &&
          (mime.includes("jpeg") || mime.includes("jpg") || mime.includes("png") || mime.includes("webp"))
        ) {
          COMMONS_CACHE.set(q, url);
          return url;
        }
      }
    } catch {}

    COMMONS_CACHE.set(q, "");
    return "";
  }

  function loadCorsImage(url) {
    return new Promise((resolve) => {
      if (!url || !isSafeHttpUrl(url)) return resolve(null);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.referrerPolicy = "no-referrer";
      const timer = setTimeout(() => {
        img.src = "";
        resolve(null);
      }, 4500);

      img.onload = () => {
        clearTimeout(timer);
        if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img);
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

  // 3. 在前端 Canvas 即時合成「示意圖 + 字」封面（純記憶體 Data URL，不存檔）
  async function generateCoverDataUrl(item, fp = "") {
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.title || "新聞摘要").trim();
    const cacheKey = `${fp || title}|${cat}|${state?.theme || "light"}`;

    if (COVER_DATA_URL_CACHE.has(cacheKey)) {
      return COVER_DATA_URL_CACHE.get(cacheKey);
    }

    const query = CATEGORY_QUERY_MAP[cat] || `${cat} ${tags[0] || "news"}`;
    const stockUrl = await searchWikimediaIllustration(query);
    const bgImg = stockUrl ? await loadCorsImage(stockUrl) : null;

    const width = 960;
    const height = 500;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    // 底層背景：有抓到開源示意圖就畫底圖，否則用報刊紙/深色底紋
    if (bgImg) {
      const scale = Math.max(width / bgImg.naturalWidth, height / bgImg.naturalHeight);
      const dw = bgImg.naturalWidth * scale;
      const dh = bgImg.naturalHeight * scale;
      const dx = (width - dw) / 2;
      const dy = (height - dh) / 2;
      ctx.drawImage(bgImg, dx, dy, dw, dh);

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, "rgba(18, 20, 23, 0.35)");
      grad.addColorStop(0.55, "rgba(18, 20, 23, 0.68)");
      grad.addColorStop(1, "rgba(18, 20, 23, 0.90)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else {
      const isDark = state?.theme === "dark";
      ctx.fillStyle = isDark ? "#1c1f24" : "#f4efe6";
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.08)" : "rgba(24,24,27,0.10)";
      ctx.lineWidth = 1;
      for (let y = 36; y < height; y += 36) {
        ctx.beginPath();
        ctx.moveTo(32, y);
        ctx.lineTo(width - 32, y);
        ctx.stroke();
      }
    }

    // 頂部「示意圖卡」與分類標籤
    const hasPhoto = Boolean(bgImg);
    ctx.fillStyle = hasPhoto ? "rgba(255, 255, 255, 0.92)" : "#18181b";
    ctx.fillRect(40, 36, 112, 32);
    ctx.fillStyle = hasPhoto ? "#18181b" : "#f4efe6";
    ctx.font = "700 16px sans-serif";
    ctx.fillText(hasPhoto ? `示意・${cat.slice(0, 3)}` : `摘要・${cat.slice(0, 3)}`, 52, 58);

    ctx.fillStyle = hasPhoto ? "rgba(255,255,255,0.82)" : "rgba(24,24,27,0.65)";
    ctx.font = "500 15px sans-serif";
    ctx.fillText("前端即時合成封面（未存檔）", 166, 57);

    // 疊加新聞標題文字
    ctx.fillStyle = hasPhoto ? "#ffffff" : "#141416";
    ctx.font = "700 40px sans-serif";
    const lines = wrapCanvasText(ctx, title, width - 88, 3);
    let textY = height - 68 - (lines.length - 1) * 52;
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

    if (dataUrl) {
      COVER_DATA_URL_CACHE.set(cacheKey, dataUrl);
    }
    return dataUrl;
  }

  // 4. 渲染「連結導外」區的新聞關聯圖（直接連外，不經 Canvas）
  function renderExternalRelatedMediaHtml(item) {
    const imgUrl = extractRssMediaUrl(item);
    const linkObj = window.TonerApp?.getDigestLink ? window.TonerApp.getDigestLink(item) : null;
    const href = linkObj?.url || imgUrl;
    if (!imgUrl || !isSafeHttpUrl(imgUrl) || !isSafeHttpUrl(href)) return "";

    const altText = escapeHtml(item?.title || "新聞相關圖片");
    return `
      <a class="rss-external-media-card" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">
        <img class="rss-external-media-img" src="${escapeHtml(imgUrl)}" alt="${altText}" loading="lazy" referrerpolicy="no-referrer" />
        <span class="rss-external-media-caption">新聞關聯圖・前往原站檢視 ↗</span>
      </a>
    `;
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    extractRssMediaUrl,
    generateCoverDataUrl,
    renderExternalRelatedMediaHtml,
  });
})();