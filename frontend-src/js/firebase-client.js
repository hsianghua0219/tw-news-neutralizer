let firebaseSdkPromise = null;

async function loadFirebaseSdk() {
  if (!firebaseSdkPromise) {
    firebaseSdkPromise = Promise.all([
      import("https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js"),
    ]).then(([appMod, fsMod]) => ({ ...appMod, ...fsMod }));
  }
  return firebaseSdkPromise;
}

export const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
};

const SYNC_META_STORAGE_KEY = "toner_fs_sync_meta_v1";

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: null,
      email: null,
      emailVerified: null,
      isAnonymous: null,
      tenantId: null,
      providerInfo: [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function sanitizePublicApiKey(raw) {
  const val = String(raw || "").trim();
  if (!val || val.startsWith("{") || val.includes("PRIVATE KEY")) return "";
  return val;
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
let cachedDb = null;
let connectionTested = false;

export async function loadFirebaseConfig() {
  if (cachedConfig) return cachedConfig;

  const params = new URLSearchParams(window.location.search);
  const metaProjectId = document.querySelector('meta[name="firebase-project-id"]')?.getAttribute("content") || "";
  const metaDatabaseId = document.querySelector('meta[name="firebase-database-id"]')?.getAttribute("content") || "";
  const metaApiKey = document.querySelector('meta[name="firebase-api-key"]')?.getAttribute("content") || "";
  const metaCacheBase = document.querySelector('meta[name="firebase-cache-base"]')?.getAttribute("content") || "";

  const fileCfg =
    (await fetchConfigJson("./firebase-config.json")) ||
    (await fetchConfigJson("./firebase-applet-config.json")) ||
    (await fetchConfigJson("../firebase-applet-config.json")) ||
    {};

  const projectId = String(
    params.get("projectId") || metaProjectId || fileCfg.projectId || ""
  ).trim();
  const firestoreDatabaseId = String(
    params.get("databaseId") ||
      params.get("firestoreDatabaseId") ||
      metaDatabaseId ||
      fileCfg.firestoreDatabaseId ||
      ""
  ).trim();
  const apiKey = sanitizePublicApiKey(
    params.get("apiKey") || metaApiKey || fileCfg.apiKey || ""
  );
  const firestoreCacheBaseUrl = sanitizeCacheBaseUrl(
    params.get("cacheBase") || metaCacheBase || fileCfg.firestoreCacheBaseUrl || ""
  );
  const rawBucket = Number(fileCfg.firestoreCacheBucketSec);
  const firestoreCacheBucketSec = Number.isFinite(rawBucket) && rawBucket >= 0 ? Math.floor(rawBucket) : 120;

  cachedConfig = {
    ...fileCfg,
    projectId,
    firestoreDatabaseId,
    apiKey,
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
 * 判斷是否需要讀取歸檔前 Firestore 的「文章 / 系統狀態」：
 * 選讀（digest）不推進 GitHub 歸檔、僅保留於 Firestore 待留期間內，故維持讀取未歸檔文件。
 */
export function shouldFetchUnarchivedFromFirestore() {
  return true;
}

/**
 * 判斷是否需要從 Firestore 讀取「議題」：
 * 僅當議題最後更新時間晚於最後 GitHub 同步時間（或尚未有 GitHub 同步紀錄且存在議題更新時間）時才抓 Firestore；
 * 否則議題沒有新異動，一律走 GitHub 靜態 topics.json。
 */
export function shouldFetchTopicsFromFirestore(syncMeta = {}) {
  const topicsMs = parseIsoTimestampMs(syncMeta.topics_updated_at);
  if (!Number.isFinite(topicsMs)) return false;
  const lastSyncMs = parseIsoTimestampMs(syncMeta.last_github_sync_at);
  if (!Number.isFinite(lastSyncMs)) return true;
  return topicsMs > lastSyncMs;
}

export async function testConnection(dbInstance) {
  if (!dbInstance) return;
  try {
    const { doc, getDocFromServer } = await loadFirebaseSdk();
    await getDocFromServer(doc(dbInstance, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

async function getFirestoreDb(cfg) {
  if (cachedDb) return cachedDb;
  if (!cfg?.projectId || !cfg?.apiKey) return null;

  const { initializeApp, getApps, getApp, getFirestore } = await loadFirebaseSdk();
  const app = getApps().length ? getApp() : initializeApp(cfg);
  const db = cfg.firestoreDatabaseId
    ? getFirestore(app, cfg.firestoreDatabaseId)
    : getFirestore(app);

  cachedDb = db;
  if (!connectionTested && typeof window !== "undefined") {
    connectionTested = true;
    testConnection(db);
  }
  return db;
}

function decodeFirestoreValue(fv) {
  if (fv === null || fv === undefined || typeof fv !== "object") return fv;
  if ("stringValue" in fv) return String(fv.stringValue ?? "");
  if ("integerValue" in fv) {
    const n = Number(fv.integerValue);
    return Number.isFinite(n) ? n : 0;
  }
  if ("doubleValue" in fv) {
    const n = Number(fv.doubleValue);
    return Number.isFinite(n) ? n : 0;
  }
  if ("booleanValue" in fv) return Boolean(fv.booleanValue);
  if ("nullValue" in fv) return null;
  if ("timestampValue" in fv) return String(fv.timestampValue ?? "");
  if ("arrayValue" in fv) {
    const vals = fv.arrayValue?.values;
    return Array.isArray(vals) ? vals.map((item) => decodeFirestoreValue(item)) : [];
  }
  if ("mapValue" in fv) {
    const fields = fv.mapValue?.fields || {};
    const out = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeRestDocument(rawDoc) {
  if (!rawDoc || typeof rawDoc !== "object") return null;
  if (rawDoc.fields && typeof rawDoc.fields === "object") {
    const out = {};
    for (const [k, v] of Object.entries(rawDoc.fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    if (typeof rawDoc.name === "string" && rawDoc.name.includes("/")) {
      out._doc_id = rawDoc.name.split("/").pop();
    }
    return out;
  }
  // 相容已由 Cloudflare Worker 扁平化後回傳的純 JSON 文件
  return { ...rawDoc };
}

function buildRestDocumentsPrefix(cfg) {
  const base = cfg.firestoreCacheBaseUrl;
  const dbId = encodeURIComponent(cfg.firestoreDatabaseId || "(default)");
  const projId = encodeURIComponent(cfg.projectId);
  if (base.endsWith("/documents")) {
    return base;
  }
  if (base.endsWith("/v1")) {
    return `${base}/projects/${projId}/databases/${dbId}/documents`;
  }
  return `${base}/v1/projects/${projId}/databases/${dbId}/documents`;
}

async function fetchCacheableRestJson(url, { forceRefresh = false } = {}) {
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

function normalizeCollectionDocsFromRest(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) {
    return payload.map(decodeRestDocument).filter(Boolean);
  }
  if (Array.isArray(payload.documents)) {
    return payload.documents.map(decodeRestDocument).filter(Boolean);
  }
  return [];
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

/**
 * Cloudflare CDN 靜態快取優先路徑：
 * 使用標準 HTTP GET（無隨機 Date.now() 與 no-store），先取短 TTL 的 sync_meta，
 * 再依 version token（?v=...）對需抓 Firestore 的資料發起可長期邊緣快取的 GET 請求。
 */
async function fetchViaCloudflareCache(cfg, { forceRefresh = false } = {}) {
  const prefix = buildRestDocumentsPrefix(cfg);
  const keyParam = cfg.apiKey ? `key=${encodeURIComponent(cfg.apiKey)}` : "";
  const bucketSec = cfg.firestoreCacheBucketSec || 120;
  const bucketParam = bucketSec > 0 ? `cb=${Math.floor(Date.now() / (bucketSec * 1000))}` : "";

  const metaQuery = [ "pageSize=50", keyParam, bucketParam ].filter(Boolean).join("&");
  const metaPayload = await fetchCacheableRestJson(`${prefix}/sync_meta?${metaQuery}`, { forceRefresh });
  const syncMeta = {};
  for (const docItem of normalizeCollectionDocsFromRest(metaPayload)) {
    const k = String(docItem.key || docItem._doc_id || "").trim();
    if (k) syncMeta[k] = String(docItem.value ?? "");
  }

  const needPipeline = shouldFetchUnarchivedFromFirestore(syncMeta);
  const needTopics = shouldFetchTopicsFromFirestore(syncMeta);
  const pipelineVer = [
    toCacheVersionToken(syncMeta.last_pipeline_run_at || ""),
    toCacheVersionToken(syncMeta.last_github_sync_at || ""),
  ].filter(Boolean).join("_") || "live";
  const topicsVer = toCacheVersionToken(syncMeta.topics_updated_at || syncMeta.last_github_sync_at || "live");

  const statusVer = toCacheVersionToken(
    syncMeta.ai_summary_updated_at || syncMeta.last_pipeline_run_at || syncMeta.last_github_sync_at || "live"
  );
  const fetchRestCollectionAll = async (colName, pageSize, verToken) => {
    const allDocs = [];
    let pageToken = "";
    for (let page = 0; page < 5; page += 1) {
      const qs = [
        `pageSize=${pageSize}`,
        keyParam,
        verToken ? `v=${encodeURIComponent(verToken)}` : "",
        pageToken ? `pageToken=${encodeURIComponent(pageToken)}` : "",
      ].filter(Boolean).join("&");
      const payload = await fetchCacheableRestJson(`${prefix}/${colName}?${qs}`, { forceRefresh });
      allDocs.push(...normalizeCollectionDocsFromRest(payload));
      pageToken = typeof payload?.nextPageToken === "string" ? payload.nextPageToken.trim() : "";
      if (!pageToken) break;
    }
    return allDocs;
  };

  const [statusPayload, rawArticleDocs, rawTopicDocs] = await Promise.all([
    fetchCacheableRestJson(
      `${prefix}/system_status/main?${[keyParam, statusVer ? `v=${encodeURIComponent(statusVer)}` : ""].filter(Boolean).join("&")}`,
      { forceRefresh }
    ).catch(() => null),
    needPipeline ? fetchRestCollectionAll("articles", 200, pipelineVer) : Promise.resolve([]),
    needTopics ? fetchRestCollectionAll("topics", 100, topicsVer) : Promise.resolve([]),
  ]);

  let systemStatus = null;
  if (statusPayload) {
    const decodedStatus = decodeRestDocument(statusPayload);
    if (decodedStatus && typeof decodedStatus === "object") {
      delete decodedStatus._doc_id;
      systemStatus = decodedStatus;
      if (syncMeta.last_github_sync_at && !systemStatus.last_github_sync_at) {
        systemStatus.last_github_sync_at = syncMeta.last_github_sync_at;
      }
    }
  }

  const articles = needPipeline ? normalizeArticlesList(rawArticleDocs) : [];
  const topics = needTopics ? normalizeTopicsList(rawTopicDocs) : [];

  return {
    syncMeta,
    systemStatus,
    articles,
    topics,
    routing: {
      mode: "cloudflare-rest-cache",
      fetchedPipelineFromFirestore: needPipeline,
      fetchedTopicsFromFirestore: needTopics,
    },
  };
}

/**
 * Firebase Web Modular SDK 讀取路徑：
 * 1. 先查 sync_meta（可透過 sessionStorage 做短 TTL 快取）
 * 2. articles 嚴格只抓歸檔前（synced_to_github == "0"）
 * 3. topics 僅在 topics_updated_at > last_github_sync_at 時才查詢 Firestore
 */
async function fetchViaFirestoreSdk(cfg, { forceRefresh = false } = {}) {
  const [db, sdk] = await Promise.all([getFirestoreDb(cfg), loadFirebaseSdk()]);
  if (!db) return null;
  const { collection, doc, query, where, orderBy, limit, getDoc, getDocs } = sdk;

  let syncMeta = !forceRefresh ? loadSessionSyncMeta(cfg.firestoreCacheBucketSec) : null;
  if (!syncMeta) {
    let syncMetaSnap;
    try {
      syncMetaSnap = await getDocs(query(collection(db, "sync_meta"), limit(50)));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, "sync_meta");
    }
    syncMeta = {};
    if (syncMetaSnap) {
      syncMetaSnap.forEach((docSnap) => {
        const data = docSnap.data();
        const k = String(data?.key || docSnap.id || "").trim();
        if (k) syncMeta[k] = String(data?.value ?? "");
      });
    }
    saveSessionSyncMeta(syncMeta);
  }

  const needPipeline = shouldFetchUnarchivedFromFirestore(syncMeta);
  const needTopics = shouldFetchTopicsFromFirestore(syncMeta);

  const statusPromise = getDoc(doc(db, "system_status", "main")).catch((error) =>
    handleFirestoreError(error, OperationType.GET, "system_status/main")
  );

  const articlesPromise = needPipeline
    ? getDocs(
        query(collection(db, "articles"), where("synced_to_github", "==", "0"), limit(200))
      ).catch((error) => handleFirestoreError(error, OperationType.LIST, "articles"))
    : Promise.resolve(null);

  const topicsPromise = needTopics
    ? getDocs(
        query(collection(db, "topics"), orderBy("updated_at", "desc"), limit(100))
      ).catch((error) => handleFirestoreError(error, OperationType.LIST, "topics"))
    : Promise.resolve(null);

  const [statusSnap, articlesSnap, topicsSnap] = await Promise.all([
    statusPromise,
    articlesPromise,
    topicsPromise,
  ]);

  let systemStatus = null;
  if (statusSnap && statusSnap.exists()) {
    const rawStatus = statusSnap.data();
    if (rawStatus && typeof rawStatus === "object") {
      systemStatus = { ...rawStatus };
      if (syncMeta.last_github_sync_at && !systemStatus.last_github_sync_at) {
        systemStatus.last_github_sync_at = syncMeta.last_github_sync_at;
      }
    }
  }

  const rawArticleDocs = [];
  if (articlesSnap) {
    articlesSnap.forEach((docSnap) => rawArticleDocs.push(docSnap.data()));
  }
  const articles = normalizeArticlesList(rawArticleDocs);

  const rawTopicDocs = [];
  if (topicsSnap) {
    topicsSnap.forEach((docSnap) => rawTopicDocs.push(docSnap.data()));
  }
  const topics = normalizeTopicsList(rawTopicDocs);

  return {
    syncMeta,
    systemStatus,
    articles,
    topics,
    routing: {
      mode: "firebase-web-sdk",
      fetchedPipelineFromFirestore: needPipeline,
      fetchedTopicsFromFirestore: needTopics,
    },
  };
}

export async function fetchTopicsFallback() {
  const cfg = await loadFirebaseConfig();
  if (!cfg.projectId || !cfg.apiKey) return [];
  const [db, sdk] = await Promise.all([getFirestoreDb(cfg), loadFirebaseSdk()]);
  if (!db) return [];
  const { collection, query, orderBy, limit, getDocs } = sdk;
  try {
    const topicsSnap = await getDocs(
      query(collection(db, "topics"), orderBy("updated_at", "desc"), limit(100))
    );
    const rawDocs = [];
    topicsSnap.forEach((docSnap) => rawDocs.push(docSnap.data()));
    return normalizeTopicsList(rawDocs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, "topics");
  }
}

export async function fetchFirestoreData({ forceRefresh = false } = {}) {
  const cfg = await loadFirebaseConfig();
  if (!cfg.projectId || (!cfg.apiKey && !cfg.firestoreCacheBaseUrl)) return null;

  if (cfg.firestoreCacheBaseUrl) {
    try {
      const cfResult = await fetchViaCloudflareCache(cfg, { forceRefresh });
      if (cfResult) return cfResult;
    } catch (cfErr) {
      console.warn("[TonerFirebase] Cloudflare 快取代理讀取失敗，改用 Firebase SDK：", cfErr);
    }
  }

  return fetchViaFirestoreSdk(cfg, { forceRefresh });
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
