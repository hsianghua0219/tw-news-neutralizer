export const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
};

const MANIFEST_STORAGE_KEY = "toner_cf_manifest_v1";
const ITEM_CACHE_STORAGE_KEY = "toner_cf_item_cache_v1";
const ITEM_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 天長快取（> 24 小時），僅隨個別項目版本號 v 變更失效
const MAX_CACHED_ARTICLES = 160;
const MAX_CACHED_TOPICS = 120;
const FETCH_CONCURRENCY = 6;

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error("Cache Proxy Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function sanitizeCacheBaseUrl(raw) {
  const val = String(raw || "").trim().replace(/\/+$/, "");
  if (!val) return "";
  if (val.startsWith("/") || /^https?:\/\//i.test(val)) return val;
  return "";
}

async function fetchConfigJson(url) {
  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) return null;
    const parsed = await res.json();
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

let cachedConfig = null;

/**
 * 載入前端快取代理設定（完全不包含任何 Firebase API Key、Project ID 或 Database ID）。
 */
export async function loadFirebaseConfig() {
  if (cachedConfig) return cachedConfig;

  const params = new URLSearchParams(window.location.search);
  const metaCacheBase =
    document.querySelector('meta[name="firebase-cache-base"]')?.getAttribute("content") || "";

  const fileCfg = (await fetchConfigJson("./firebase-config.json")) || {};

  const firestoreCacheBaseUrl = sanitizeCacheBaseUrl(
    params.get("cacheBase") || metaCacheBase || fileCfg.firestoreCacheBaseUrl || ""
  );
  const rawBucket = Number(fileCfg.firestoreCacheBucketSec);
  const firestoreCacheBucketSec =
    Number.isFinite(rawBucket) && rawBucket >= 0 ? Math.floor(rawBucket) : 600;

  cachedConfig = {
    firestoreCacheBaseUrl,
    firestoreCacheBucketSec,
  };
  return cachedConfig;
}

export function parseIsoTimestampMs(raw) {
  const s = String(raw || "").trim();
  if (!s) return NaN;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : NaN;
}

export function toCacheVersionToken(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const digits = s.replace(/\D+/g, "");
  if (digits.length >= 8) return digits.slice(0, 14);
  return s.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24);
}

/**
 * 判斷是否需要讀取歸檔前 Firestore 快取的「文章 / 系統狀態」：
 * 選讀（digest）不推進 GitHub 歸檔、僅保留於 Firestore 待留期間內，故維持向快取代理檢查目錄並只重抓有變更的單篇。
 */
export function shouldFetchUnarchivedFromFirestore() {
  return true;
}

/**
 * 判斷是否需要從快取代理讀取「議題」：
 * 僅當議題最後更新時間晚於最後 GitHub 同步時間（或尚未有 GitHub 同步紀錄且存在議題更新時間）時才向代理同步；
 * 否則議題沒有新異動，一律走 GitHub 靜態 topics.json。
 */
export function shouldFetchTopicsFromFirestore(syncMeta = {}) {
  const topicsMs = parseIsoTimestampMs(syncMeta.topics_updated_at);
  if (!Number.isFinite(topicsMs)) return false;
  const lastSyncMs = parseIsoTimestampMs(syncMeta.last_github_sync_at);
  if (!Number.isFinite(lastSyncMs)) return true;
  return topicsMs > lastSyncMs;
}

export async function testConnection() {
  return true;
}

function loadSessionManifest(bucketSec) {
  if (!bucketSec || bucketSec <= 0) return null;
  try {
    const raw = sessionStorage.getItem(MANIFEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Date.now() - Number(parsed.ts || 0) < bucketSec * 1000 && parsed.data) {
      return parsed.data;
    }
  } catch {}
  return null;
}

function saveSessionManifest(data) {
  try {
    sessionStorage.setItem(MANIFEST_STORAGE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {}
}

function loadItemCache() {
  try {
    const raw = localStorage.getItem(ITEM_CACHE_STORAGE_KEY);
    if (!raw) return { articles: {}, topics: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { articles: {}, topics: {} };
    return {
      articles: parsed.articles && typeof parsed.articles === "object" ? parsed.articles : {},
      topics: parsed.topics && typeof parsed.topics === "object" ? parsed.topics : {},
    };
  } catch {
    return { articles: {}, topics: {} };
  }
}

function pruneBucket(bucket, activeIds, maxEntries, nowMs) {
  const entries = Object.entries(bucket || {}).filter(([, val]) => {
    if (!val || typeof val !== "object" || !val.data) return false;
    return nowMs - Number(val.ts || 0) < ITEM_CACHE_TTL_MS;
  });

  // 優先保留仍在最新目錄中的項目，其次保留最近存取者
  entries.sort((a, b) => {
    const aActive = activeIds ? (activeIds.has(a[0]) ? 1 : 0) : 0;
    const bActive = activeIds ? (activeIds.has(b[0]) ? 1 : 0) : 0;
    if (aActive !== bActive) return bActive - aActive;
    return Number(b[1]?.ts || 0) - Number(a[1]?.ts || 0);
  });

  const out = {};
  for (const [k, v] of entries.slice(0, maxEntries)) {
    out[k] = v;
  }
  return out;
}

function saveItemCache(cacheObj, activeArticleIds = null, activeTopicIds = null) {
  const nowMs = Date.now();
  const payload = {
    articles: pruneBucket(cacheObj.articles, activeArticleIds, MAX_CACHED_ARTICLES, nowMs),
    topics: pruneBucket(cacheObj.topics, activeTopicIds, MAX_CACHED_TOPICS, nowMs),
  };

  try {
    localStorage.setItem(ITEM_CACHE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // 若 localStorage 空間接近上限，減半保留筆數重試寫入
    try {
      const reduced = {
        articles: pruneBucket(payload.articles, activeArticleIds, Math.floor(MAX_CACHED_ARTICLES / 3), nowMs),
        topics: pruneBucket(payload.topics, activeTopicIds, Math.floor(MAX_CACHED_TOPICS / 2), nowMs),
      };
      localStorage.setItem(ITEM_CACHE_STORAGE_KEY, JSON.stringify(reduced));
    } catch {}
  }
}

async function fetchCacheableJson(url, { forceRefresh = false } = {}) {
  const res = await fetch(url, {
    method: "GET",
    cache: forceRefresh ? "reload" : "default",
    headers: { Accept: "application/json" },
  });
  // Cloudflare KV 未快取或已隨時限失效回傳 404/204 時直接靜默略過，不重試、不回查 Firestore
  if (res.status === 404 || res.status === 204) return null;
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function mapWithConcurrency(items, limit, workerFn) {
  const results = new Array(items.length);
  let cursor = 0;
  const runWorker = async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await workerFn(items[idx], idx);
    }
  };
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

function normalizeArticleDoc(raw) {
  if (!raw || typeof raw !== "object") return null;
  const fp = String(raw.fp || "").trim();
  if (!fp) return null;
  if (String(raw.synced_to_github || "").trim() === "1") return null;
  const clean = { ...raw };
  delete clean.synced_to_github;
  delete clean._doc_id;
  clean._fromFirestore = true;
  return clean;
}

function normalizeTopicDoc(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!raw.id && !raw.issue_title) return null;
  const clean = { ...raw };
  delete clean._doc_id;
  return clean;
}

function sortTopicsList(topics) {
  return [...topics].sort((a, b) =>
    String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || ""))
  );
}

async function resolveItemsWithLongCache(entries, cacheBucket, fetchPathPrefix, base, normalizer) {
  const nowMs = Date.now();
  const resolved = new Array(entries.length).fill(null);
  const missingJobs = [];
  let cacheMutated = false;

  entries.forEach((entry, idx) => {
    const id = String(entry?.id || "").trim();
    const ver = String(entry?.v || "1").trim();
    if (!id) return;

    const hit = cacheBucket[id];
    if (
      hit &&
      hit.v === ver &&
      hit.data &&
      nowMs - Number(hit.ts || 0) < ITEM_CACHE_TTL_MS
    ) {
      const normalized = normalizer(hit.data);
      if (normalized) {
        resolved[idx] = normalized;
        return;
      }
    }
    missingJobs.push({ idx, id, ver });
  });

  if (missingJobs.length > 0) {
    await mapWithConcurrency(missingJobs, FETCH_CONCURRENCY, async ({ idx, id, ver }) => {
      const qs = ver ? `?v=${encodeURIComponent(ver)}` : "";
      const url = `${base}${fetchPathPrefix}/${encodeURIComponent(id)}${qs}`;
      try {
        // 單篇／單議題帶版本號為不可變資源，瀏覽器直接吃 24h HTTP 快取，僅在 v 變動時抓新檔
        const doc = await fetchCacheableJson(url, { forceRefresh: false });
        const normalized = normalizer(doc);
        if (normalized) {
          resolved[idx] = normalized;
          cacheBucket[id] = { v: ver, ts: nowMs, data: normalized };
          cacheMutated = true;
        }
      } catch (err) {
        console.warn(`[TonerCache] 讀取項目失敗 (${url}):`, err);
      }
    });
  }

  return {
    items: resolved.filter(Boolean),
    cacheMutated,
    fetchedCount: missingJobs.length,
    cachedCount: entries.length - missingJobs.length,
  };
}

async function fetchManifest(cfg, { forceRefresh = false } = {}) {
  const base = cfg.firestoreCacheBaseUrl;
  if (!base) return null;

  if (!forceRefresh) {
    const sessionHit = loadSessionManifest(cfg.firestoreCacheBucketSec);
    if (sessionHit) return sessionHit;
  }

  const manifest = await fetchCacheableJson(`${base}/api/manifest`, { forceRefresh });
  if (manifest && typeof manifest === "object") {
    saveSessionManifest(manifest);
  }
  return manifest;
}

/**
 * Cloudflare Workers KV 純推送補充快取路徑（不連線 Firestore、無公開 API Key）：
 * 1. GitHub 每日兩次靜態歸檔（11:45 / 19:15）為主力；此層僅補充兩次歸檔間隔內的新文章／議題與 24h 焦點。
 * 2. 短快取（10–15 分鐘）讀取 /api/manifest，長快取（24h+）依版本號 v 個別讀取 /api/article/:id?v=...、/api/topic/:id?v=...。
 * 3. 若任何項目在 Cloudflare KV 遺漏（404），直接靜默隱藏不顯示，待每日兩次 GitHub 靜態歸檔補齊。
 */
async function fetchViaCloudflareCache(cfg, { forceRefresh = false } = {}) {
  const base = cfg.firestoreCacheBaseUrl;
  if (!base) return null;

  const manifest = await fetchManifest(cfg, { forceRefresh });
  if (!manifest || typeof manifest !== "object") return null;

  const rawSyncMeta = manifest.syncMeta && typeof manifest.syncMeta === "object" ? manifest.syncMeta : {};
  const syncMeta = {};
  for (const [k, v] of Object.entries(rawSyncMeta)) {
    const key = String(k || "").trim();
    if (key) syncMeta[key] = String(v ?? "");
  }

  let systemStatus = null;
  if (manifest.systemStatus && typeof manifest.systemStatus === "object") {
    systemStatus = { ...manifest.systemStatus };
    delete systemStatus._doc_id;
    if (syncMeta.last_github_sync_at && !systemStatus.last_github_sync_at) {
      systemStatus.last_github_sync_at = syncMeta.last_github_sync_at;
    }
  }

  const needPipeline = shouldFetchUnarchivedFromFirestore(syncMeta);
  const needTopics = shouldFetchTopicsFromFirestore(syncMeta);

  const articlesIndex = Array.isArray(manifest.articlesIndex) ? manifest.articlesIndex : [];
  const topicsIndex = Array.isArray(manifest.topicsIndex) ? manifest.topicsIndex : [];

  const itemCache = loadItemCache();

  const [articlesRes, topicsRes] = await Promise.all([
    needPipeline
      ? resolveItemsWithLongCache(
          articlesIndex,
          itemCache.articles,
          "/api/article",
          base,
          normalizeArticleDoc
        )
      : Promise.resolve({ items: [], cacheMutated: false, fetchedCount: 0, cachedCount: 0 }),
    needTopics
      ? resolveItemsWithLongCache(
          topicsIndex,
          itemCache.topics,
          "/api/topic",
          base,
          normalizeTopicDoc
        )
      : Promise.resolve({ items: [], cacheMutated: false, fetchedCount: 0, cachedCount: 0 }),
  ]);

  const activeArticleIds = new Set(articlesIndex.map((x) => String(x?.id || "")).filter(Boolean));
  const activeTopicIds = new Set(topicsIndex.map((x) => String(x?.id || "")).filter(Boolean));
  if (articlesRes.cacheMutated || topicsRes.cacheMutated) {
    saveItemCache(itemCache, activeArticleIds, activeTopicIds);
  }

  return {
    syncMeta,
    systemStatus,
    articles: articlesRes.items,
    topics: sortTopicsList(topicsRes.items),
    routing: {
      mode: "cloudflare-two-tier-cache",
      fetchedPipelineFromFirestore: needPipeline,
      fetchedTopicsFromFirestore: needTopics,
      articlesCacheHits: articlesRes.cachedCount,
      articlesNetworkFetches: articlesRes.fetchedCount,
      topicsCacheHits: topicsRes.cachedCount,
      topicsNetworkFetches: topicsRes.fetchedCount,
    },
  };
}

export async function fetchTopicsFallback() {
  const cfg = await loadFirebaseConfig();
  if (!cfg.firestoreCacheBaseUrl) return [];
  try {
    const manifest = await fetchManifest(cfg, { forceRefresh: false });
    const topicsIndex = Array.isArray(manifest?.topicsIndex) ? manifest.topicsIndex : [];
    if (!topicsIndex.length) return [];

    const itemCache = loadItemCache();
    const res = await resolveItemsWithLongCache(
      topicsIndex,
      itemCache.topics,
      "/api/topic",
      cfg.firestoreCacheBaseUrl,
      normalizeTopicDoc
    );
    if (res.cacheMutated) {
      saveItemCache(
        itemCache,
        null,
        new Set(topicsIndex.map((x) => String(x?.id || "")).filter(Boolean))
      );
    }
    return sortTopicsList(res.items);
  } catch (error) {
    console.warn("[TonerCache] 議題快取代理讀取失敗：", error);
    return [];
  }
}

export async function fetchFirestoreData({ forceRefresh = false } = {}) {
  const cfg = await loadFirebaseConfig();
  if (!cfg.firestoreCacheBaseUrl) return null;

  try {
    return await fetchViaCloudflareCache(cfg, { forceRefresh });
  } catch (cfErr) {
    console.warn("[TonerCache] Cloudflare 快取代理讀取失敗，改讀 GitHub 靜態歸檔：", cfErr);
    return null;
  }
}

if (typeof window !== "undefined") {
  window.TonerFirebase = {
    OperationType,
    handleFirestoreError,
    loadFirebaseConfig,
    parseIsoTimestampMs,
    toCacheVersionToken,
    shouldFetchUnarchivedFromFirestore,
    shouldFetchTopicsFromFirestore,
    testConnection,
    fetchTopicsFallback,
    fetchFirestoreData,
  };
  const warmConfig = () => {
    loadFirebaseConfig().catch(() => {});
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(warmConfig, { timeout: 1000 });
  } else {
    setTimeout(warmConfig, 0);
  }
}
