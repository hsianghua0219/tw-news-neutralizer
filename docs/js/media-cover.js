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

  async function gatherOpenSourcePhotoCandidates(item, cat, tags = [], seed = "") {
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

    // 1. 標籤精準檢索中文維基百科
    const primaryTag = String(item?.tag || tags[0] || "").trim();
    if (primaryTag && primaryTag !== cat) {
      const tagUrls = await searchWikipediaTagCandidates(primaryTag);
      pushUnique(tagUrls);
    }

    // 2. 次要標籤檢索
    if (tags[1] && tags[1] !== cat && tags[1] !== primaryTag) {
      const tag2Urls = await searchWikipediaTagCandidates(tags[1]);
      pushUnique(tag2Urls);
    }

    // 3. 議題核心標題或新聞標題詞組檢索（針對議題卡特別有效）
    const rawTitle = String(item?.issue_title || item?.title || "").trim();
    if (!ordered.length && rawTitle) {
      const cleanTitle = rawTitle.replace(/[\(（\[【].*?[\)）\]】]/g, "").trim();
      const firstSegment = cleanTitle.split(/[:：、，, \s\-\/]/)[0] || "";
      if (firstSegment.length >= 2 && firstSegment.length <= 14 && firstSegment !== primaryTag) {
        const titleUrls = await searchWikipediaTagCandidates(firstSegment);
        pushUnique(titleUrls);
      }
    }

    // 4. 分類 Wikimedia Commons 開源照片搜尋
    const queries = CATEGORY_QUERY_MAP[cat] || CATEGORY_QUERY_MAP["焦點"];
    const queryList = Array.isArray(queries) ? queries : [queries];
    for (const q of queryList) {
      const commonsUrls = await searchWikimediaCandidates(q);
      if (commonsUrls.length) {
        const offset = hashText(seed || rawTitle || cat) % commonsUrls.length;
        const rotated = [...commonsUrls.slice(offset), ...commonsUrls.slice(0, offset)];
        pushUnique(rotated);
        break;
      }
    }

    // 5. 焦點城市開源背景保底
    if (!ordered.length) {
      const fallbackUrls = await searchWikimediaCandidates("Taipei 101 skyline");
      pushUnique(fallbackUrls);
    }

    return ordered;
  }

  // 直接取得高品質開源圖 URL（免去 Canvas 繪製造成的樣式遺失與 CORS 阻塞）
  async function resolveCoverPhotoUrl(item, fp = "") {
    if (!item) return "";
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.issue_title || item?.title || "新聞摘要").trim();
    const seed = fp || title;
    const cacheKey = `photo:${seed}|${cat}|${title.slice(0, 32)}`;

    if (COVER_RESULT_CACHE.has(cacheKey)) {
      return COVER_RESULT_CACHE.get(cacheKey);
    }

    // 1. 若新聞自帶可用合法圖片（如媒體原始 RSS 提供），優先採用
    const directInfo = extractRssMediaInfo(item);
    if (directInfo && directInfo.imageUrl && isSafeHttpUrl(directInfo.imageUrl)) {
      COVER_RESULT_CACHE.set(cacheKey, directInfo.imageUrl);
      return directInfo.imageUrl;
    }

    // 2. 檢索維基百科與維基共享資源開源示意照片
    const candidates = await gatherOpenSourcePhotoCandidates(item, cat, tags, seed);
    for (const url of candidates) {
      if (url && !FAILED_URL_SET.has(url)) {
        COVER_RESULT_CACHE.set(cacheKey, url);
        return url;
      }
    }

    return "";
  }

  // 將載入成功的圖片套用為字卡背景，圖片成功載入後才顯示「示意圖」標籤
  function applyPhotoToCover(gradCard, photoUrl) {
    if (!gradCard || !photoUrl) return;
    const bgImg = gradCard.querySelector("img[data-cover-bg-fp]");
    if (!bgImg) return;

    const badge = gradCard.querySelector(".story-gradient-badge");

    const onImageSuccess = () => {
      bgImg.hidden = false;
      gradCard.classList.add("has-bg-photo");
      if (badge) badge.hidden = false;
    };

    bgImg.onload = onImageSuccess;
    bgImg.onerror = () => {
      FAILED_URL_SET.add(photoUrl);
      bgImg.hidden = true;
      gradCard.classList.remove("has-bg-photo");
      if (badge) badge.hidden = true;
    };

    bgImg.src = photoUrl;
    if (bgImg.complete && bgImg.naturalWidth > 1) {
      onImageSuccess();
    }
  }

  // 相容舊介面呼叫
  async function generateCoverResult(item, fp = "") {
    const photoUrl = await resolveCoverPhotoUrl(item, fp);
    return {
      dataUrl: "",
      photoUrl,
      hasPhoto: Boolean(photoUrl),
      isGradientFallback: !photoUrl,
    };
  }

  async function generateCoverDataUrl(item, fp = "") {
    return "";
  }

  // 4. 漸層底色字卡 HTML（漸變狀態下預設隱藏「示意圖」，圖片成功載入後才渲染出「示意圖」）
  function renderGradientCoverCardHtml(item, fp = "", badgePrefix = "字卡", extraMetaHtml = "") {
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.issue_title || item?.title || "新聞摘要").trim();
    const [c1, c2, c3] = getCategoryGradient(cat);
    const primaryTag = tags[0] || cat;

    return `
      <div class="story-gradient-cover" data-gradient-cover-fp="${escapeHtml(fp)}" style="--cover-c1:${c1};--cover-c2:${c2};--cover-c3:${c3};">
        <img class="story-cover-bg-img" data-cover-bg-fp="${escapeHtml(fp)}" alt="${escapeHtml(title)}" loading="lazy" referrerpolicy="no-referrer" hidden />
        <div class="story-gradient-cover-head">
          <div class="story-gradient-head-left">
            <span class="story-gradient-badge" hidden>示意圖</span>
            <span class="story-gradient-tag">${escapeHtml(badgePrefix)} · ${escapeHtml(primaryTag)}</span>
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
    return `
      <div class="story-cover-slot" data-cover-slot-fp="${escapeHtml(fp)}">
        ${renderGradientCoverCardHtml(item, fp, badgePrefix, extraMetaHtml)}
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
    resolveCoverPhotoUrl,
    applyPhotoToCover,
    generateCoverResult,
    generateCoverDataUrl,
    renderGradientCoverCardHtml,
    renderCoverSlotHtml,
    renderExternalRelatedMediaHtml,
  });
})();