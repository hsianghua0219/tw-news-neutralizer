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

  const CURATED_OPEN_SOURCE_FALLBACKS = {
    政策: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Legislative_Yuan_Building_20240626.jpg/960px-Legislative_Yuan_Building_20240626.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Legislative_Yuan_Assembly_Hall_20240626.jpg/960px-Legislative_Yuan_Assembly_Hall_20240626.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Legislative_Yuan_Building_and_cityscape.jpg/960px-Legislative_Yuan_Building_and_cityscape.jpg",
    ],
    民生: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/A_Taipei_Metro_C371_train_leaving_Beitou_Station_toward_Xinbeitou_Station.jpg/960px-A_Taipei_Metro_C371_train_leaving_Beitou_Station_toward_Xinbeitou_Station.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/df/Linjiang_Street_Night_Market_entrance_20170517.jpg/960px-Linjiang_Street_Night_Market_entrance_20170517.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/06/Linjiang_Street_Night_Market_20040610.jpg/960px-Linjiang_Street_Night_Market_20040610.jpg",
    ],
    社會: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2d/Taipei_Taiwan_Taipei-101-Tower-01.jpg/960px-Taipei_Taiwan_Taipei-101-Tower-01.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Taipei_Taiwan_Taipei-Bridge-01.jpg/960px-Taipei_Taiwan_Taipei-Bridge-01.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e4/1_taipei_sunrise_panorama_dxr_edit_pangen_141215_1.jpg/960px-1_taipei_sunrise_panorama_dxr_edit_pangen_141215_1.jpg",
    ],
    政治: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Taipei_Taiwan_Presidential-Office-Building-01.jpg/960px-Taipei_Taiwan_Presidential-Office-Building-01.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Taipei_Taiwan_Presidential-Office-Building-03.jpg/960px-Taipei_Taiwan_Presidential-Office-Building-03.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/80/Taipei_Taiwan_Sun-Yat-sen-Memorial-Hall-02.jpg/960px-Taipei_Taiwan_Sun-Yat-sen-Memorial-Hall-02.jpg",
    ],
    科技: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/63/Micro-chips_wafer_%2869536%29.jpg/960px-Micro-chips_wafer_%2869536%29.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Wafer_scale_integrated_circuit_on_300_mm_wafer.webp/960px-Wafer_scale_integrated_circuit_on_300_mm_wafer.webp",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Wafer-scale_integrated_circuit.png/960px-Wafer-scale_integrated_circuit.png",
    ],
    國際: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/da/Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231001_1103_1006.jpg/960px-Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231001_1103_1006.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Shore_of_the_East_River_with_Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231005_1131_2226.jpg/960px-Shore_of_the_East_River_with_Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231005_1131_2226.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Shore_of_the_East_River_with_Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231005_1131_2224.jpg/960px-Shore_of_the_East_River_with_Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231005_1131_2224.jpg",
    ],
    焦點: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Taipei_101_2009_amk.jpg/960px-Taipei_101_2009_amk.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1a/Taipei_101_2009_amk-EditMylius.jpg/960px-Taipei_101_2009_amk-EditMylius.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Chiang_Kai-shek_memorial_amk.jpg/960px-Chiang_Kai-shek_memorial_amk.jpg",
    ],
  };

  const GENERIC_CATEGORY_SET = new Set(["政策", "民生", "社會", "政治", "科技", "國際", "焦點", "未分類"]);
  const NON_PHOTO_TOKEN_RE =
    /(?:^|[\/_.-])(commons-logo|wikipedia-logo|wikimedia-logo|mediawiki|favicon|icon|icons|logo|logos|flag_of|coat_of_arms|emblem|seal_of|house_number|diagram|chart|map_of)(?:[\/_.-]|$)/i;

  const COMMONS_LIST_CACHE = new Map();
  const WIKI_TAG_CACHE = new Map();
  const INFLIGHT_QUERY_MAP = new Map();
  const COVER_CANDIDATES_CACHE = new Map();
  const COVER_RESULT_CACHE = new Map();
  const FAILED_URL_SET = new Set();

  let activeApiCount = 0;
  const apiQueue = [];
  const MAX_CONCURRENT_API = 3;

  function runWithApiThrottle(taskFn) {
    return new Promise((resolve, reject) => {
      const exec = async () => {
        activeApiCount += 1;
        try {
          resolve(await taskFn());
        } catch (err) {
          reject(err);
        } finally {
          activeApiCount = Math.max(0, activeApiCount - 1);
          if (apiQueue.length > 0) {
            const next = apiQueue.shift();
            if (next) next();
          }
        }
      };

      if (activeApiCount < MAX_CONCURRENT_API) {
        exec();
      } else {
        apiQueue.push(exec);
      }
    });
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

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

  function getCuratedPhotoUrl(cat = "焦點", seedKey = "") {
    const pool = CURATED_OPEN_SOURCE_FALLBACKS[cat] || CURATED_OPEN_SOURCE_FALLBACKS["焦點"];
    const idx = hashText(seedKey || cat) % pool.length;
    return pool[idx] || pool[0];
  }

  function getCuratedPool(cat = "焦點", seedKey = "") {
    const pool = CURATED_OPEN_SOURCE_FALLBACKS[cat] || CURATED_OPEN_SOURCE_FALLBACKS["焦點"];
    const offset = hashText(seedKey || cat) % pool.length;
    return [...pool.slice(offset), ...pool.slice(0, offset)];
  }

  function isUsablePhotoUrl(url, mime = "") {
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
    if (q.length < 2 || GENERIC_CATEGORY_SET.has(q)) return [];
    if (WIKI_TAG_CACHE.has(q)) return WIKI_TAG_CACHE.get(q);

    const inflightKey = `wiki:${q}`;
    if (INFLIGHT_QUERY_MAP.has(inflightKey)) {
      return INFLIGHT_QUERY_MAP.get(inflightKey);
    }

    const promise = runWithApiThrottle(async () => {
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
        const data = await fetchJsonWithTimeout(`https://zh.wikipedia.org/w/api.php?${params.toString()}`);
        if (!data) return [];
        const pages = Object.values(data?.query?.pages || {}).sort(
          (a, b) => Number(a?.index || 99) - Number(b?.index || 99)
        );
        const urls = [];
        for (const p of pages) {
          const thumb = p?.thumbnail;
          const url = String(thumb?.source || "").trim();
          if (isUsablePhotoUrl(url) && !urls.includes(url)) {
            urls.push(url);
          }
        }
        if (urls.length) {
          WIKI_TAG_CACHE.set(q, urls);
        }
        return urls;
      } catch {
        return [];
      } finally {
        INFLIGHT_QUERY_MAP.delete(inflightKey);
      }
    });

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

    const promise = runWithApiThrottle(async () => {
      try {
        const params = new URLSearchParams({
          action: "query",
          format: "json",
          origin: "*",
          generator: "search",
          gsrnamespace: "6",
          gsrsearch: q,
          gsrlimit: "8",
          prop: "imageinfo",
          iiprop: "url|mime|size",
          iiurlwidth: "960",
        });

        const data = await fetchJsonWithTimeout(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
        if (!data) return [];

        const pages = Object.values(data?.query?.pages || {});
        const urls = [];
        for (const p of pages) {
          const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
          const url = String(info?.thumburl || info?.url || "").trim();
          if (isUsablePhotoUrl(url, info?.mime) && !urls.includes(url)) {
            urls.push(url);
          }
        }
        if (urls.length) {
          COMMONS_LIST_CACHE.set(q, urls);
        }
        return urls;
      } catch {
        return [];
      } finally {
        INFLIGHT_QUERY_MAP.delete(inflightKey);
      }
    });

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

    // 1. 精準標籤檢索中文維基百科（跳過「社會」「政策」等純門類名稱避免誤檢無關條目）
    const primaryTag = String(item?.tag || tags[0] || "").trim();
    if (primaryTag && !GENERIC_CATEGORY_SET.has(primaryTag)) {
      const tagUrls = await searchWikipediaTagCandidates(primaryTag);
      pushUnique(tagUrls);
    }

    // 2. 次要標籤檢索
    if (tags[1] && tags[1] !== primaryTag && !GENERIC_CATEGORY_SET.has(tags[1])) {
      const tag2Urls = await searchWikipediaTagCandidates(tags[1]);
      pushUnique(tag2Urls);
    }

    // 3. 議題核心標題或新聞標題詞組檢索（針對議題卡特別有效）
    const rawTitle = String(item?.issue_title || item?.title || "").trim();
    if (rawTitle && ordered.length < 2) {
      const cleanTitle = rawTitle.replace(/[\(（\[【].*?[\)）\]】]/g, "").trim();
      const segments = cleanTitle
        .split(/[:：、，, \s\-\/]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && !GENERIC_CATEGORY_SET.has(s));
      for (const seg of segments.slice(0, 2)) {
        const kw = seg.slice(0, 6);
        if (kw && kw !== primaryTag && kw.length >= 2 && !GENERIC_CATEGORY_SET.has(kw)) {
          const segUrls = await searchWikipediaTagCandidates(kw);
          pushUnique(segUrls);
          if (ordered.length >= 2) break;
        }
      }
    }

    // 4. 分類 Wikimedia Commons 開源照片搜尋
    if (ordered.length < 2) {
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
    }

    // 5. 始終置入高品質已驗證的開源 Wikimedia 示意圖庫（保證永不缺圖、立即可顯示）
    pushUnique(getCuratedPool(cat, seed || rawTitle || cat));
    pushUnique(getCuratedPool("焦點", seed || rawTitle || cat));

    return ordered;
  }

  // 取得完整開源候選圖陣列（含維基百科、Wikimedia Commons 與內建已驗證開源圖庫）
  async function resolveCoverPhotoCandidates(item, fp = "") {
    if (!item) return [];
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.issue_title || item?.title || "新聞摘要").trim();
    const seed = fp || title;
    const cacheKey = `open-source-candidates:${seed}|${cat}|${title.slice(0, 32)}`;

    if (COVER_CANDIDATES_CACHE.has(cacheKey)) {
      const cached = COVER_CANDIDATES_CACHE.get(cacheKey) || [];
      const usable = cached.filter((u) => u && !FAILED_URL_SET.has(u));
      if (usable.length) return usable;
    }

    const candidates = await gatherOpenSourcePhotoCandidates(item, cat, tags, seed);
    if (candidates.length) {
      COVER_CANDIDATES_CACHE.set(cacheKey, candidates);
      return candidates;
    }

    return getCuratedPool(cat, seed);
  }

  // 直接取得高品質開源圖 URL（專屬維基百科／維基共享資源開源示意圖方案，不取用新聞來源圖）
  async function resolveCoverPhotoUrl(item, fp = "") {
    if (!item) return "";
    const cat = getCategory ? getCategory(item) : "焦點";
    const title = String(item?.issue_title || item?.title || "新聞摘要").trim();
    const seed = fp || title;
    const cacheKey = `open-source-photo:${seed}|${cat}|${title.slice(0, 32)}`;

    if (COVER_RESULT_CACHE.has(cacheKey)) {
      const cached = COVER_RESULT_CACHE.get(cacheKey);
      if (cached && !FAILED_URL_SET.has(cached)) {
        return cached;
      }
    }

    const candidates = await resolveCoverPhotoCandidates(item, fp);
    for (const url of candidates) {
      if (url && !FAILED_URL_SET.has(url)) {
        COVER_RESULT_CACHE.set(cacheKey, url);
        return url;
      }
    }

    const fallback = getCuratedPhotoUrl(cat, seed);
    if (fallback) {
      COVER_RESULT_CACHE.set(cacheKey, fallback);
      return fallback;
    }

    return "";
  }

  // 使用 Image 預載驗證後再套用背景圖（避免 hidden + loading="lazy" 導致瀏覽器永不請求圖片）
  function applyPhotoToCover(gradCard, photoUrlOrCandidates, fallbackUrl = "") {
    if (!gradCard || !photoUrlOrCandidates) return;
    const bgImg = gradCard.querySelector("img[data-cover-bg-fp]");
    if (!bgImg) return;

    const rawList = Array.isArray(photoUrlOrCandidates) ? photoUrlOrCandidates : [photoUrlOrCandidates];
    if (fallbackUrl) rawList.push(fallbackUrl);

    const queue = [];
    const seen = new Set();
    for (const u of rawList) {
      const clean = String(u || "").trim();
      if (clean && !seen.has(clean) && !FAILED_URL_SET.has(clean)) {
        seen.add(clean);
        queue.push(clean);
      }
    }
    if (!queue.length) return;

    const badge = gradCard.querySelector(".story-gradient-badge");
    const seq = String((Number(gradCard.dataset.coverApplySeq || 0) || 0) + 1);
    gradCard.dataset.coverApplySeq = seq;

    const tryNext = (idx) => {
      if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
      if (idx >= queue.length) {
        bgImg.hidden = true;
        gradCard.classList.remove("has-bg-photo");
        if (badge) badge.hidden = true;
        return;
      }

      const candidateUrl = queue[idx];
      const probe = new Image();
      probe.referrerPolicy = "no-referrer";

      probe.onload = () => {
        if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
        if (probe.naturalWidth <= 1 || probe.naturalHeight <= 1) {
          FAILED_URL_SET.add(candidateUrl);
          tryNext(idx + 1);
          return;
        }
        bgImg.onload = () => {
          if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
          bgImg.hidden = false;
          gradCard.classList.add("has-bg-photo");
          if (badge) badge.hidden = false;
        };
        bgImg.onerror = () => {
          FAILED_URL_SET.add(candidateUrl);
          tryNext(idx + 1);
        };
        bgImg.src = candidateUrl;
        if (bgImg.complete && bgImg.naturalWidth > 1) {
          bgImg.hidden = false;
          gradCard.classList.add("has-bg-photo");
          if (badge) badge.hidden = false;
        }
      };

      probe.onerror = () => {
        FAILED_URL_SET.add(candidateUrl);
        tryNext(idx + 1);
      };

      probe.src = candidateUrl;
    };

    tryNext(0);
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
        <img class="story-cover-bg-img" data-cover-bg-fp="${escapeHtml(fp)}" alt="${escapeHtml(title)}" referrerpolicy="no-referrer" hidden />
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
    resolveCoverPhotoCandidates,
    resolveCoverPhotoUrl,
    applyPhotoToCover,
    generateCoverResult,
    generateCoverDataUrl,
    renderGradientCoverCardHtml,
    renderCoverSlotHtml,
    renderExternalRelatedMediaHtml,
  });
})();