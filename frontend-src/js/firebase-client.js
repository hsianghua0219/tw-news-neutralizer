export const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
};

const SYNC_META_STORAGE_KEY = "toner_cf_sync_meta_v2";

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
    Number.isFinite(rawBucket) && rawBucket >= 0 ? Math.floor(rawBucket) : 120;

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
 * 選讀（digest）不推進 GitHub 歸檔、僅保留於 Firestore 待留期間內，故維持向快取代理讀取未歸檔文件。
 */
export function shouldFetchUnarchivedFromFirestore() {
  return true;
}

/**
 * 判斷是否需要從快取代理讀取「議題」：
 * 僅當議題最後更新時間晚於最後 GitHub 同步時間（或尚未有 GitHub 同步紀錄且存在議題更新時間）時才向代理請求；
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
  // 前端不再直連 Firebase，連線驗證由 Cloudflare Worker 負責
  return true;
}

function loadSessionSyncMeta(bucketSec) {
  if (!bucketSec || bucketSec <= 0) return null;
  try {
    const raw = sessionStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Date.now() - Number(parsed.ts || 0) < bucketSec * 1000 && parsed.data) {
      return parsed.data;
    }
  } catch {}
  return null;
}

function saveSessionSyncMeta(data) {
  try {
    sessionStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {}
}

async function fetchCacheableJson(url, { forceRefresh = false } = {}) {
  const res = await fetch(url, {
    method: "GET",
    cache: forceRefresh ? "reload" : "default",
    headers: { Accept: "application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

function normalizeCollectionDocs(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload.filter((d) => d && typeof d === "object");
  if (Array.isArray(payload.documents)) {
    return payload.documents.filter((d) => d && typeof d === "object");
  }
  return [];
}

function normalizeArticlesList(rawDocs) {
  const articles = [];
  for (const raw of rawDocs) {
    if (!raw || typeof raw !== "object") continue;
    const fp = String(raw.fp || "").trim();
    if (!fp) continue;
    if (String(raw.synced_to_github || "").trim() === "1") continue;
    const clean = { ...raw };
    delete clean.synced_to_github;
    delete clean._doc_id;
    clean._fromFirestore = true;
    articles.push(clean);
  }
  return articles;
}

function normalizeTopicsList(rawDocs) {
  const topics = [];
  for (const raw of rawDocs) {
    if (!raw || typeof raw !== "object") continue;
    if (!raw.id && !raw.issue_title) continue;
    const clean = { ...raw };
    delete clean._doc_id;
    topics.push(clean);
  }
  topics.sort((a, b) =>
    String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || ""))
  );
  return topics;
}

function parseSyncMetaPayload(payload) {
  if (payload && typeof payload === "object" && payload.syncMeta && typeof payload.syncMeta === "object") {
    const out = {};
    for (const [k, v] of Object.entries(payload.syncMeta)) {
      const key = String(k || "").trim();
      if (key) out[key] = String(v ?? "");
    }
    return out;
  }
  const out = {};
  for (const item of normalizeCollectionDocs(payload)) {
    const key = String(item.key || item._doc_id || "").trim();
    if (key) out[key] = String(item.value ?? "");
  }
  return out;
}

/**
 * Cloudflare Worker 唯讀快取代理路徑（無 Firebase SDK、無公開 API Key）：
 * 1. 先查 /api/sync-meta（可配合 sessionStorage 短 TTL 快取）
 * 2. 再依 version token（?v=...）向 Worker 取得可邊緣快取的 system-status / articles / topics
 */
async function fetchViaCloudflareCache(cfg, { forceRefresh = false } = {}) {
  const base = cfg.firestoreCacheBaseUrl;
  if (!base) return null;

  let syncMeta = !forceRefresh ? loadSessionSyncMeta(cfg.firestoreCacheBucketSec) : null;
  if (!syncMeta) {
    const metaPayload = await fetchCacheableJson(`${base}/api/sync-meta`, { forceRefresh });
    syncMeta = parseSyncMetaPayload(metaPayload);
    saveSessionSyncMeta(syncMeta);
  }

  const needPipeline = shouldFetchUnarchivedFromFirestore(syncMeta);
  const needTopics = shouldFetchTopicsFromFirestore(syncMeta);

  const pipelineVer =
    [
      toCacheVersionToken(syncMeta.last_pipeline_run_at || ""),
      toCacheVersionToken(syncMeta.last_github_sync_at || ""),
    ]
      .filter(Boolean)
      .join("_") || "live";
  const topicsVer = toCacheVersionToken(syncMeta.topics_updated_at || syncMeta.last_github_sync_at || "live");
  const statusVer = toCacheVersionToken(
    syncMeta.ai_summary_updated_at || syncMeta.last_pipeline_run_at || syncMeta.last_github_sync_at || "live"
  );

  const statusUrl = statusVer
    ? `${base}/api/system-status?v=${encodeURIComponent(statusVer)}`
    : `${base}/api/system-status`;
  const articlesUrl = pipelineVer
    ? `${base}/api/articles?v=${encodeURIComponent(pipelineVer)}`
    : `${base}/api/articles`;
  const topicsUrl = topicsVer
    ? `${base}/api/topics?v=${encodeURIComponent(topicsVer)}`
    : `${base}/api/topics`;

  const [statusPayload, rawArticlePayload, rawTopicPayload] = await Promise.all([
    fetchCacheableJson(statusUrl, { forceRefresh }).catch(() => null),
    needPipeline ? fetchCacheableJson(articlesUrl, { forceRefresh }) : Promise.resolve(null),
    needTopics ? fetchCacheableJson(topicsUrl, { forceRefresh }) : Promise.resolve(null),
  ]);

  let systemStatus = null;
  if (statusPayload && typeof statusPayload === "object") {
    systemStatus = { ...statusPayload };
    delete systemStatus._doc_id;
    if (syncMeta.last_github_sync_at && !systemStatus.last_github_sync_at) {
      systemStatus.last_github_sync_at = syncMeta.last_github_sync_at;
    }
  }

  const articles = needPipeline ? normalizeArticlesList(normalizeCollectionDocs(rawArticlePayload)) : [];
  const topics = needTopics ? normalizeTopicsList(normalizeCollectionDocs(rawTopicPayload)) : [];

  return {
    syncMeta,
    systemStatus,
    articles,
    topics,
    routing: {
      mode: "cloudflare-worker-cache",
      fetchedPipelineFromFirestore: needPipeline,
      fetchedTopicsFromFirestore: needTopics,
    },
  };
}

export async function fetchTopicsFallback() {
  const cfg = await loadFirebaseConfig();
  if (!cfg.firestoreCacheBaseUrl) return [];
  try {
    const payload = await fetchCacheableJson(`${cfg.firestoreCacheBaseUrl}/api/topics`);
    return normalizeTopicsList(normalizeCollectionDocs(payload));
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
