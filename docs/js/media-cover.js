(() => {
  const { state, escapeHtml, isSafeHttpUrl, getCategory, getTags, getDigestLink } = window.TonerApp || {};

  const CATEGORY_QUERY_MAP = {
    政策: ["Legislative Yuan Taipei", "Taipei government building"],
    民生: ["Taipei street market", "Taipei MRT station"],
    社會: ["Taipei cityscape", "Taiwan street architecture"],
    政治: ["Presidential Office Building Taipei", "Taiwan parliament"],
    科技: ["semiconductor wafer", "silicon microchip"],
    國際: ["United Nations assembly", "international harbor"],
    焦點: ["Taipei 101 skyline", "newspaper press"],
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

  const NON_PHOTO_TOKEN_RE =
    /(?:^|[\/_.-])(commons-logo|wikipedia-logo|wikimedia-logo|mediawiki|favicon|icon|icons|logo|logos|flag_of|coat_of_arms|emblem|seal_of|house_number|diagram|chart|map_of)(?:[\/_.-]|$)/i;

  const COMMONS_LIST_CACHE = new Map();
  const WIKI_TAG_CACHE = new Map();
  const INFLIGHT_QUERY_MAP = new Map();
  const COVER_RESULT_CACHE = new Map();
  const FAILED_URL_SET = new Set();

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

  function isUsablePhotoUrl(url, mime = "", width = 0, height = 0) {
    const clean = String(url || "").trim();
    if (!clean || (isSafeHttpUrl && !isSafeHttpUrl(clean))) return false;
    const lowerUrl = clean.toLowerCase();
    if (lowerUrl.includes(".svg") || NON_PHOTO_TOKEN_RE.test(lowerUrl)) return false;
    const lowerMime = String(mime || "").toLowerCase();
    if (
      lowerMime &&
      !lowerMime.includes("jpeg") &&
      !lowerMime.includes("jpg") &&
      !lowerMime.includes("png") &&
      !lowerMime.includes("webp")
    ) {
      return false;
    }
    const w = Number(width || 0);
    const h = Number(height || 0);
    if (w > 0 && w < 320) return false;
    if (h > 0 && h < 180) return false;
    if (w > 0 && h > 0 && h > w * 1.35) return false;
    return true;
  }

  // 1. 精準比對新聞圖片與所屬媒體來源（嚴格對應來源出處與外連文章網址，防止來源誤植）
  function extractRssMediaInfo(item) {
    if (!item || typeof item !== "object") return null;

    const directImage = String(
      item.image ||
      item.image_url ||
      item.thumbnail ||
      item.cover_image ||
      item.enclosure?.url ||
      item.media_content?.url ||
      (Array.isArray(item.media_thumbnails) ? item.media_thumbnails[0]?.url : "") ||
      ""
    ).trim();

    const itemImgSrc = String(item.image_source || "").trim();
    const itemImgLink = String(item.image_link || "").trim();

    // 收集所有補充來源供嚴格交叉比對 (sources, related_links, supplemental_refs)
    const subSources = [];
    if (Array.isArray(item.sources)) subSources.push(...item.sources);
    if (Array.isArray(item.related_links)) subSources.push(...item.related_links);
    if (Array.isArray(item.supplemental_refs)) subSources.push(...item.supplemental_refs);

    if (directImage && isSafeHttpUrl && isSafeHttpUrl(directImage)) {
      if (itemImgSrc && isSafeHttpUrl(itemImgLink)) {
        return {
          imageUrl: directImage,
          publisher: itemImgSrc,
          articleUrl: itemImgLink,
          isPrimarySource: itemImgLink === String(item.url || item.primary?.url || ""),
        };
      }

      // 檢查 directImage 是否來自特定的補充媒體
      for (const entry of subSources) {
        if (!entry || typeof entry !== "object") continue;
        const entryImg = String(entry.image || entry.image_url || entry.thumbnail || "").trim();
        if (entryImg && entryImg === directImage) {
          const entryPub = String(entry.source || entry.publisher || entry.name || "").trim();
          const entryUrl = String(entry.url || entry.link || entry.href || "").trim();
          if (entryPub && isSafeHttpUrl(entryUrl)) {
            const primaryUrl = String(item.url || item.primary?.url || "").trim();
            return {
              imageUrl: directImage,
              publisher: entryPub,
              articleUrl: entryUrl,
              isPrimarySource: entryUrl === primaryUrl,
            };
          }
        }
      }

      const linkObj = getDigestLink ? getDigestLink(item) : null;
      const primaryPub = String(item.primary_source?.publisher || item.primary?.source || item.source || linkObj?.publisher || "原站").trim();
      const primaryUrl = String(linkObj?.url || item.url || "").trim();
      return {
        imageUrl: directImage,
        publisher: primaryPub,
        articleUrl: isSafeHttpUrl(primaryUrl) ? primaryUrl : directImage,
        isPrimarySource: true,
      };
    }

    // 若主鍵未帶圖，尋找子來源中附帶合法圖片的第一筆
    for (const entry of subSources) {
      if (!entry || typeof entry !== "object") continue;
      const u = String(entry.image || entry.image_url || entry.thumbnail || "").trim();
      if (isSafeHttpUrl && isSafeHttpUrl(u)) {
        const pub = String(entry.source || entry.publisher || entry.name || "").trim() || "媒體來源";
        const aUrl = String(entry.url || entry.link || entry.href || "").trim();
        return {
          imageUrl: u,
          publisher: pub,
          articleUrl: isSafeHttpUrl(aUrl) ? aUrl : u,
          isPrimarySource: false,
        };
      }
    }

    return null;
  }

  function extractRssMediaUrl(item) {
    const info = extractRssMediaInfo(item);
    return info ? info.imageUrl : "";
  }

  // 2a. 優先以新聞標籤向中文維基百科取得條目代表圖（免金鑰、直接導外 Wikimedia URL）
  async function searchWikipediaTagCandidates(tagText) {
    const q = String(tagText || "")
      .replace(/^#/, "")
      .trim();
    if (q.length < 2) return [];
    if (WIKI_TAG_CACHE.has(q)) return WIKI_TAG_CACHE.get(q);

    const inflightKey = `wiki:${q}`;
    if (INFLIGHT_QUERY_MAP.has(inflightKey)) {
      return INFLIGHT_QUERY_MAP.get(inflightKey);
    }

    const promise = (async () => {
      try {
        const params = new URLSearchParams({
          action: "query",
          format: "json",
          origin: "*",
          generator: "search",
          gsrsearch: q,
          gsrlimit: "6",
          prop: "pageimages",
          piprop: "thumbnail",
          pithumbsize: "960",
        });
        const res = await fetch(`https://zh.wikipedia.org/w/api.php?${params.toString()}`);
        if (!res.ok) {
          WIKI_TAG_CACHE.set(q, []);
          return [];
        }
        const data = await res.json();
        const pages = Object.values(data?.query?.pages || {}).sort(
          (a, b) => Number(a?.index || 99) - Number(b?.index || 99)
        );
        const urls = [];
        for (const p of pages) {
          const thumb = p?.thumbnail;
          const url = String(thumb?.source || "").trim();
          if (isUsablePhotoUrl(url, "", thumb?.width, thumb?.height) && !urls.includes(url)) {
            urls.push(url);
          }
        }
        WIKI_TAG_CACHE.set(q, urls);
        return urls;
      } catch {
        WIKI_TAG_CACHE.set(q, []);
        return [];
      } finally {
        INFLIGHT_QUERY_MAP.delete(inflightKey);
      }
    })();

    INFLIGHT_QUERY_MAP.set(inflightKey, promise);
    return promise;
  }

  // 2b. 向 Wikimedia Commons 搜尋分類開源示意圖（前端免金鑰、帶 origin=* 支援 CORS）
  async function searchWikimediaCandidates(queryText) {
    const q = String(queryText || "").trim();
    if (!q) return [];
    if (COMMONS_LIST_CACHE.has(q)) return COMMONS_LIST_CACHE.get(q);

    const inflightKey = `commons:${q}`;
    if (INFLIGHT_QUERY_MAP.has(inflightKey)) {
      return INFLIGHT_QUERY_MAP.get(inflightKey);
    }

    const promise = (async () => {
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

        const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
        if (!res.ok) {
          COMMONS_LIST_CACHE.set(q, []);
          return [];
        }

        const data = await res.json();
        const pages = Object.values(data?.query?.pages || {});
        const urls = [];
        for (const p of pages) {
          const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
          const url = String(info?.thumburl || info?.url || "").trim();
          const width = info?.thumbwidth || info?.width;
          const height = info?.thumbheight || info?.height;
          if (isUsablePhotoUrl(url, info?.mime, width, height) && !urls.includes(url)) {
            urls.push(url);
          }
        }
        COMMONS_LIST_CACHE.set(q, urls);
        return urls;
      } catch {
        COMMONS_LIST_CACHE.set(q, []);
        return [];
      } finally {
        INFLIGHT_QUERY_MAP.delete(inflightKey);
      }
    })();

    INFLIGHT_QUERY_MAP.set(inflightKey, promise);
    return promise;
  }

  async function searchWikimediaIllustration(queryText, seedKey = "") {
    const list = await searchWikimediaCandidates(queryText);
    if (!list.length) return "";
    const idx = hashText(seedKey || queryText) % list.length;
    return list[idx] || list[0] || "";
  }

  async function gatherOpenSourcePhotoCandidates(item, cat, tags, seed) {
    const ordered = [];
    const seen = new Set();
    const pushUnique = (list) => {
      for (const u of list || []) {
        if (u && !seen.has(u) && !FAILED_URL_SET.has(u)) {
          seen.add(u);
          ordered.push(u);
        }
      }
    };

    const primaryTag = String(item?.tag || tags[0] || "").trim();
    if (primaryTag && primaryTag !== cat) {
      const tagUrls = await searchWikipediaTagCandidates(primaryTag);
      pushUnique(tagUrls);
    }

    const queries = CATEGORY_QUERY_MAP[cat] || CATEGORY_QUERY_MAP["焦點"];
    const queryList = Array.isArray(queries) ? queries : [queries];
    for (const q of queryList) {
      const commonsUrls = await searchWikimediaCandidates(q);
      if (commonsUrls.length) {
        const offset = hashText(seed) % commonsUrls.length;
        const rotated = [...commonsUrls.slice(offset), ...commonsUrls.slice(0, offset)];
        pushUnique(rotated);
        break;
      }
    }

    if (!ordered.length && cat !== "焦點") {
      const fallbackQueries = CATEGORY_QUERY_MAP["焦點"] || ["Taipei 101 skyline"];
      const fallbackUrls = await searchWikimediaCandidates(fallbackQueries[0]);
      pushUnique(fallbackUrls);
    }

    return ordered;
  }

  function loadCorsImage(url) {
    return new Promise((resolve) => {
      if (!url || FAILED_URL_SET.has(url) || (isSafeHttpUrl && !isSafeHttpUrl(url))) {
        return resolve(null);
      }
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.referrerPolicy = "no-referrer";
      const timer = setTimeout(() => {
        img.src = "";
        FAILED_URL_SET.add(url);
        resolve(null);
      }, 7000);

      img.onload = () => {
        clearTimeout(timer);
        if (img.naturalWidth >= 200 && img.naturalHeight >= 120) {
          resolve(img);
        } else {
          FAILED_URL_SET.add(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        FAILED_URL_SET.add(url);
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

  // 3. 在前端 Canvas 合成「開源示意圖 + 字」封面；外連或 CORS 受限時保留圖片網址或自動繪製漸層底色字卡
  async function generateCoverResult(item, fp = "") {
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.title || "新聞摘要").trim();
    const seed = fp || title;
    const cacheKey = `${seed}|${cat}|${title.slice(0, 32)}`;

    if (COVER_RESULT_CACHE.has(cacheKey)) {
      return COVER_RESULT_CACHE.get(cacheKey);
    }

    const candidates = await gatherOpenSourcePhotoCandidates(item, cat, tags, seed);
    let bgImg = null;
    let selectedPhotoUrl = "";
    for (let i = 0; i < Math.min(4, candidates.length); i += 1) {
      const pickUrl = candidates[i];
      if (!selectedPhotoUrl) selectedPhotoUrl = pickUrl;
      bgImg = await loadCorsImage(pickUrl);
      if (bgImg) {
        selectedPhotoUrl = pickUrl;
        break;
      }
    }

    const width = 960;
    const height = 460;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        dataUrl: "",
        photoUrl: selectedPhotoUrl,
        hasPhoto: Boolean(selectedPhotoUrl),
        isGradientFallback: !selectedPhotoUrl,
      };
    }

    const hasCorsBitmap = Boolean(bgImg);
    if (bgImg) {
      const scale = Math.max(width / bgImg.naturalWidth, height / bgImg.naturalHeight);
      const dw = bgImg.naturalWidth * scale;
      const dh = bgImg.naturalHeight * scale;
      const dx = (width - dw) / 2;
      const dy = (height - dh) / 2;
      ctx.drawImage(bgImg, dx, dy, dw, dh);

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, "rgba(18, 20, 23, 0.28)");
      grad.addColorStop(0.55, "rgba(18, 20, 23, 0.66)");
      grad.addColorStop(1, "rgba(18, 20, 23, 0.92)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else {
      drawGradientBackdrop(ctx, width, height, cat, seed);
    }

    const badgeLabel = hasCorsBitmap ? `示意・${cat.slice(0, 4)}` : `字卡・${cat.slice(0, 4)}`;
    ctx.font = "700 16px sans-serif";
    const badgeWidth = Math.max(112, Math.ceil(ctx.measureText(badgeLabel).width) + 24);
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillRect(42, 34, badgeWidth, 32);
    ctx.fillStyle = "#18181b";
    ctx.fillText(badgeLabel, 54, 56);

    const subText = tags[0] ? `#${tags[0]}` : "T.O.N.E.R. 閱讀摘要";
    ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
    ctx.font = "500 16px sans-serif";
    ctx.fillText(subText, 42 + badgeWidth + 16, 56);

    ctx.fillStyle = "#f8f5ef";
    ctx.font = "700 38px serif";
    const lines = wrapCanvasText(ctx, title, width - 88, 3);
    let textY = height - 62 - (lines.length - 1) * 52;
    for (const line of lines) {
      ctx.fillText(line, 44, textY);
      textY += 52;
    }

    let dataUrl = "";
    if (hasCorsBitmap) {
      try {
        dataUrl = canvas.toDataURL("image/png");
      } catch {
        dataUrl = "";
      }
    }

    const result = {
      dataUrl,
      photoUrl: dataUrl ? selectedPhotoUrl : candidates[0] || "",
      hasPhoto: Boolean(dataUrl || candidates[0]),
      isGradientFallback: !dataUrl && !candidates[0],
    };
    if (result.hasPhoto) {
      COVER_RESULT_CACHE.set(cacheKey, result);
    }
    return result;
  }

  async function generateCoverDataUrl(item, fp = "") {
    const res = await generateCoverResult(item, fp);
    return res?.dataUrl || "";
  }

  // 4. 漸層底色字卡 HTML（可立即展示，並作為開源圖或外連圖片失效時的備援視覺）
  function renderGradientCoverCardHtml(item, fp = "", badgePrefix = "字卡", extraMetaHtml = "") {
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.title || item?.issue_title || "新聞摘要").trim();
    const [c1, c2, c3] = getCategoryGradient(cat);
    const tagText = tags[0] ? `#${tags[0]}` : "T.O.N.E.R.";
    const subLabel = `${badgePrefix}・${cat}`;

    return `
      <div class="story-gradient-cover" data-gradient-cover-fp="${escapeHtml(fp)}" style="--cover-c1:${c1};--cover-c2:${c2};--cover-c3:${c3};">
        <img class="story-cover-bg-img" data-cover-bg-fp="${escapeHtml(fp)}" alt="${escapeHtml(title)}" loading="lazy" referrerpolicy="no-referrer" hidden />
        <div class="story-gradient-cover-head">
          <div class="story-gradient-head-left">
            <span class="story-gradient-badge">${escapeHtml(subLabel)}</span>
            <span class="story-gradient-tag">${escapeHtml(tagText)}</span>
          </div>
          <div class="story-gradient-head-right">
            ${extraMetaHtml}
          </div>
        </div>
        <div class="story-gradient-cover-title">${escapeHtml(title)}</div>
      </div>
    `;
  }

  function renderCoverSlotHtml(item, fp = "", badgePrefix = "示意", extraMetaHtml = "") {
    const title = escapeHtml(item?.title || item?.issue_title || "新聞封面字卡");
    return `
      <div class="story-cover-slot" data-cover-slot-fp="${escapeHtml(fp)}">
        ${renderGradientCoverCardHtml(item, fp, badgePrefix, extraMetaHtml)}
        <img class="story-auto-cover" data-cover-fp="${escapeHtml(fp)}" alt="${title}" loading="lazy" referrerpolicy="no-referrer" hidden />
      </div>
    `;
  }

  // 5. 渲染「連結導外」區的新聞關聯圖（直接導外不存檔；圖片整合取代外連按鈕，精準對應圖片發布媒體）
  function renderExternalRelatedMediaHtml(item) {
    const mediaInfo = extractRssMediaInfo(item);
    if (!mediaInfo || !mediaInfo.imageUrl || !isSafeHttpUrl || !isSafeHttpUrl(mediaInfo.imageUrl)) return "";

    const imgUrl = mediaInfo.imageUrl;
    const href = mediaInfo.articleUrl;
    const publisher = mediaInfo.publisher || "原站";
    const title = String(item?.title || "查看新聞原圖與報導").trim();
    const cat = getCategory ? getCategory(item) : "焦點";
    const [c1, c2, c3] = getCategoryGradient(cat);

    return `
      <a class="rss-external-media-card" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" data-external-media-card title="前往${escapeHtml(publisher)}檢視報導">
        <img class="rss-external-media-img" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(title)}" loading="lazy" referrerpolicy="no-referrer" data-external-media-img />
        <div class="rss-external-fallback-card" style="--cover-c1:${c1};--cover-c2:${c2};--cover-c3:${c3};" hidden>
          <div class="story-gradient-cover-head">
            <span class="story-gradient-badge">${escapeHtml(cat)}・${escapeHtml(publisher)}</span>
            <span class="story-gradient-tag">原圖外連備援</span>
          </div>
          <div class="rss-external-fallback-title">${escapeHtml(title)}</div>
        </div>
        <span class="rss-external-media-caption">新聞關聯圖（${escapeHtml(publisher)}）· 前往原站檢視全文 ↗</span>
      </a>
    `;
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    extractRssMediaInfo,
    extractRssMediaUrl,
    searchWikipediaTagCandidates,
    searchWikimediaCandidates,
    searchWikimediaIllustration,
    generateCoverResult,
    generateCoverDataUrl,
    renderGradientCoverCardHtml,
    renderCoverSlotHtml,
    renderExternalRelatedMediaHtml,
  });
})();