/**
 * T.O.N.E.R. Cloudflare Worker — 雙層快取代理（短快取目錄與焦點 + 長快取單篇與單議題）
 *
 * 設計目標：
 * 1. 前端與 GitHub 完全不保存 Firebase API Key、Project ID 或 Database ID。
 * 2. 短快取（10–15 分鐘）：`/api/manifest`（含 syncMeta、焦點/系統狀態 systemStatus、
 *    未歸檔文章版本目錄 articlesIndex、議題版本目錄 topicsIndex）。
 * 3. 長快取（瀏覽器 24 小時 / Cloudflare 7 天 immutable）：`/api/article/:id?v=...` 與 `/api/topic/:id?v=...`。
 *    只有後端個別改寫內容導致該筆 `v` 變動時才會向 Firestore 重抓該筆，其餘未異動內容全吃長快取。
 */

const FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const DEFAULT_SHORT_BROWSER_TTL_SEC = 600;   // 10 分鐘
const DEFAULT_SHORT_EDGE_TTL_SEC = 900;      // 15 分鐘
const DEFAULT_ITEM_BROWSER_TTL_SEC = 86400;  // 24 小時
const DEFAULT_ITEM_EDGE_TTL_SEC = 604800;    // 7 天
const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

let cachedAccessToken = "";
let cachedAccessTokenExpMs = 0;
let cachedTokenKeyId = "";
let cachedSigningKeyPromise = null;
let cachedSigningPem = "";
const MEMORY_CACHE_MAX_ENTRIES = 128;
const memoryCache = new Map();

function getMemoryCache(cachePath) {
  const entry = memoryCache.get(cachePath);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAtMs) {
    memoryCache.delete(cachePath);
    return null;
  }
  return entry.body;
}

function setMemoryCache(cachePath, body, ttlSec) {
  if (memoryCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) memoryCache.delete(oldestKey);
  }
  memoryCache.set(cachePath, {
    body,
    expiresAtMs: Date.now() + ttlSec * 1000,
  });
}

function base64UrlEncodeBytes(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlEncodeJson(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  return base64UrlEncodeBytes(bytes);
}

function decodeBase64ToBytes(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function parseServiceAccount(rawSecret) {
  const text = String(rawSecret || "").trim();
  if (!text) {
    throw new Error("Missing FIREBASE_SERVICE_ACCOUNT_JSON secret");
  }

  const candidates = [text];
  if (!text.startsWith("{")) {
    try {
      const bytes = decodeBase64ToBytes(text);
      const decoded = new TextDecoder().decode(bytes).trim();
      if (decoded.startsWith("{")) {
        candidates.push(decoded);
      }
    } catch {
      // ignore non-base64 input
    }
  }

  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      if (parsed && typeof parsed === "object" && parsed.client_email && parsed.private_key) {
        return parsed;
      }
    } catch {
      // try next candidate
    }
  }

  throw new Error("Invalid FIREBASE_SERVICE_ACCOUNT_JSON secret format");
}

async function importPkcs8PrivateKey(pemRaw) {
  const pem = String(pemRaw || "").replace(/\\n/g, "\n").trim();
  if (cachedSigningKeyPromise && cachedSigningPem === pem) {
    return cachedSigningKeyPromise;
  }

  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");

  if (!body) {
    throw new Error("Service account private_key is empty or not PKCS#8");
  }

  const keyBytes = decodeBase64ToBytes(body);
  cachedSigningPem = pem;
  cachedSigningKeyPromise = crypto.subtle.importKey(
    "pkcs8",
    keyBytes.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return cachedSigningKeyPromise;
}

async function getGoogleAccessToken(sa) {
  const nowMs = Date.now();
  const saKeyId = `${sa.client_email}:${sa.private_key_id || ""}`;
  if (cachedAccessToken && cachedTokenKeyId === saKeyId && nowMs < cachedAccessTokenExpMs - 300_000) {
    return cachedAccessToken;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const tokenUri = String(sa.token_uri || DEFAULT_TOKEN_URI).trim() || DEFAULT_TOKEN_URI;
  const header = {
    alg: "RS256",
    typ: "JWT",
    ...(sa.private_key_id ? { kid: String(sa.private_key_id) } : {}),
  };
  const payload = {
    iss: String(sa.client_email),
    scope: FIRESTORE_SCOPE,
    aud: tokenUri,
    iat: nowSec,
    exp: nowSec + 3600,
  };

  const signingInput = `${base64UrlEncodeJson(header)}.${base64UrlEncodeJson(payload)}`;
  const cryptoKey = await importPkcs8PrivateKey(sa.private_key);
  const sigBuffer = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const assertion = `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(sigBuffer))}`;

  const tokenRes = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => "");
    throw new Error(`OAuth2 token exchange failed (${tokenRes.status}): ${errText.slice(0, 200)}`);
  }

  const tokenData = await tokenRes.json();
  if (!tokenData?.access_token) {
    throw new Error("OAuth2 response missing access_token");
  }

  const expiresInSec = Number(tokenData.expires_in) || 3600;
  cachedAccessToken = String(tokenData.access_token);
  cachedAccessTokenExpMs = nowMs + expiresInSec * 1000;
  cachedTokenKeyId = saKeyId;
  return cachedAccessToken;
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

function decodeFirestoreDocument(rawDoc) {
  if (!rawDoc || typeof rawDoc !== "object" || !rawDoc.fields) return null;
  const out = {};
  for (const [k, v] of Object.entries(rawDoc.fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  if (typeof rawDoc.name === "string" && rawDoc.name.includes("/")) {
    out._doc_id = rawDoc.name.split("/").pop();
  }
  return out;
}

function toCacheVersionToken(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const digits = s.replace(/\D+/g, "");
  if (digits.length >= 8) return digits.slice(0, 14);
  return s.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24);
}

function parseIsoMs(raw) {
  const ms = Date.parse(String(raw || "").trim());
  return Number.isFinite(ms) ? ms : NaN;
}

function resolveFirestoreBase(env, sa) {
  const projectId = String(env.FIREBASE_PROJECT_ID || sa.project_id || "").trim();
  const databaseId = String(env.FIREBASE_DATABASE_ID || "(default)").trim() || "(default)";
  if (!projectId) {
    throw new Error("Missing FIREBASE_PROJECT_ID or service account project_id");
  }
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
}

async function getFirestoreAuthContext(env) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const token = await getGoogleAccessToken(sa);
  const docsBase = resolveFirestoreBase(env, sa);
  return { token, docsBase };
}

async function fetchFirestoreJson(url, accessToken, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      ...(init.headers || {}),
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Firestore API ${res.status}: ${detail.slice(0, 200)}`);
  }
  return res.json();
}

async function listFirestoreCollection(docsBase, accessToken, colName, pageSize, maxPages = 5) {
  const allDocs = [];
  let pageToken = "";
  for (let page = 0; page < maxPages; page += 1) {
    const qs = new URLSearchParams({ pageSize: String(pageSize) });
    if (pageToken) qs.set("pageToken", pageToken);
    const payload = await fetchFirestoreJson(`${docsBase}/${colName}?${qs.toString()}`, accessToken);
    if (!payload) break;
    const docs = Array.isArray(payload.documents) ? payload.documents : [];
    for (const rawDoc of docs) {
      const decoded = decodeFirestoreDocument(rawDoc);
      if (decoded) allDocs.push(decoded);
    }
    pageToken = typeof payload.nextPageToken === "string" ? payload.nextPageToken.trim() : "";
    if (!pageToken) break;
  }
  return allDocs;
}

async function runFirestoreQuery(docsBase, accessToken, structuredQuery) {
  const payload = await fetchFirestoreJson(`${docsBase}:runQuery`, accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery }),
  });
  if (!Array.isArray(payload)) return [];
  const docs = [];
  for (const row of payload) {
    if (row && row.document) {
      const decoded = decodeFirestoreDocument(row.document);
      if (decoded) docs.push(decoded);
    }
  }
  return docs;
}

async function fetchSyncMetaFromFirestore(env) {
  const { token, docsBase } = await getFirestoreAuthContext(env);
  const rows = await listFirestoreCollection(docsBase, token, "sync_meta", 50, 2);
  const syncMeta = {};
  for (const row of rows) {
    const k = String(row.key || row._doc_id || "").trim();
    if (k) syncMeta[k] = String(row.value ?? "");
  }
  return { syncMeta };
}

async function fetchSystemStatusFromFirestore(env) {
  const { token, docsBase } = await getFirestoreAuthContext(env);
  const raw = await fetchFirestoreJson(`${docsBase}/system_status/main`, token);
  if (!raw) return null;
  const decoded = decodeFirestoreDocument(raw);
  if (!decoded) return null;
  delete decoded._doc_id;
  return decoded;
}

function isStoredManifestFresh(manifestDoc, syncMeta) {
  if (!manifestDoc || typeof manifestDoc.value !== "string") return false;
  const mfMs = parseIsoMs(manifestDoc.updated_at);
  if (!Number.isFinite(mfMs)) return false;
  for (const tsKey of ["last_pipeline_run_at", "topics_updated_at", "last_github_sync_at"]) {
    const refMs = parseIsoMs(syncMeta[tsKey]);
    if (Number.isFinite(refMs) && mfMs < refMs) {
      return false;
    }
  }
  return true;
}

async function fetchManifestFromFirestore(env) {
  const { token, docsBase } = await getFirestoreAuthContext(env);
  const [metaRows, rawStatus, rawManifestDoc] = await Promise.all([
    listFirestoreCollection(docsBase, token, "sync_meta", 50, 2),
    fetchFirestoreJson(`${docsBase}/system_status/main`, token).catch(() => null),
    fetchFirestoreJson(`${docsBase}/stage_cache/public_manifest`, token).catch(() => null),
  ]);

  const syncMeta = {};
  for (const row of metaRows) {
    const k = String(row.key || row._doc_id || "").trim();
    if (k) syncMeta[k] = String(row.value ?? "");
  }

  let systemStatus = null;
  if (rawStatus) {
    const decodedStatus = decodeFirestoreDocument(rawStatus);
    if (decodedStatus) {
      delete decodedStatus._doc_id;
      systemStatus = decodedStatus;
      if (syncMeta.last_github_sync_at && !systemStatus.last_github_sync_at) {
        systemStatus.last_github_sync_at = syncMeta.last_github_sync_at;
      }
    }
  }

  let articlesIndex = null;
  let topicsIndex = null;
  const manifestDoc = rawManifestDoc ? decodeFirestoreDocument(rawManifestDoc) : null;
  if (isStoredManifestFresh(manifestDoc, syncMeta)) {
    try {
      const parsed = JSON.parse(manifestDoc.value);
      if (parsed && Array.isArray(parsed.articles) && Array.isArray(parsed.topics)) {
        articlesIndex = parsed.articles
          .filter((x) => x && VALID_DOC_ID_RE.test(String(x.id || "")) && x.fp)
          .map((x) => ({ id: String(x.id), fp: String(x.fp), v: String(x.v || "1") }));
        topicsIndex = parsed.topics
          .filter((x) => x && VALID_DOC_ID_RE.test(String(x.id || "")))
          .map((x) => ({ id: String(x.id), v: String(x.v || "1") }));
      }
    } catch {
      articlesIndex = null;
      topicsIndex = null;
    }
  }

  // Fallback：若尚無預建 public_manifest 或過期，改用欄位投影 runQuery 只取 id 與版本號
  if (!articlesIndex || !topicsIndex) {
    const [artRows, topicRows] = await Promise.all([
      runFirestoreQuery(docsBase, token, {
        select: {
          fields: [
            { fieldPath: "fp" },
            { fieldPath: "updated_at" },
            { fieldPath: "generated_at" },
            { fieldPath: "published_at" },
          ],
        },
        from: [{ collectionId: "articles" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "synced_to_github" },
            op: "EQUAL",
            value: { stringValue: "0" },
          },
        },
        limit: 200,
      }),
      runFirestoreQuery(docsBase, token, {
        select: {
          fields: [{ fieldPath: "id" }, { fieldPath: "updated_at" }, { fieldPath: "created_at" }],
        },
        from: [{ collectionId: "topics" }],
        orderBy: [{ field: { fieldPath: "updated_at" }, direction: "DESCENDING" }],
        limit: 100,
      }),
    ]);

    articlesIndex = [];
    for (const row of artRows) {
      const id = String(row._doc_id || "").trim();
      const fp = String(row.fp || "").trim();
      if (!fp || !VALID_DOC_ID_RE.test(id)) continue;
      const v = toCacheVersionToken(row.updated_at || row.generated_at || row.published_at || "") || "1";
      articlesIndex.push({ id, fp, v });
    }

    topicsIndex = [];
    for (const row of topicRows) {
      const id = String(row._doc_id || "").trim();
      if (!VALID_DOC_ID_RE.test(id)) continue;
      const v = toCacheVersionToken(row.updated_at || row.created_at || "") || "1";
      topicsIndex.push({ id, v });
    }
  }

  return {
    syncMeta,
    systemStatus,
    articlesIndex,
    topicsIndex,
  };
}

async function fetchSingleArticleFromFirestore(env, docId) {
  const { token, docsBase } = await getFirestoreAuthContext(env);
  const raw = await fetchFirestoreJson(`${docsBase}/articles/${encodeURIComponent(docId)}`, token);
  if (!raw) return null;
  const decoded = decodeFirestoreDocument(raw);
  if (!decoded || !String(decoded.fp || "").trim()) return null;
  delete decoded.synced_to_github;
  delete decoded._doc_id;
  decoded._fromFirestore = true;
  return decoded;
}

async function fetchSingleTopicFromFirestore(env, docId) {
  const { token, docsBase } = await getFirestoreAuthContext(env);
  const raw = await fetchFirestoreJson(`${docsBase}/topics/${encodeURIComponent(docId)}`, token);
  if (!raw) return null;
  const decoded = decodeFirestoreDocument(raw);
  if (!decoded || (!decoded.id && !decoded.issue_title)) return null;
  delete decoded._doc_id;
  return decoded;
}

async function fetchArticlesFromFirestore(env) {
  const { token, docsBase } = await getFirestoreAuthContext(env);
  const rawRows = await runFirestoreQuery(docsBase, token, {
    from: [{ collectionId: "articles" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "synced_to_github" },
        op: "EQUAL",
        value: { stringValue: "0" },
      },
    },
    limit: 200,
  });

  const articles = [];
  for (const row of rawRows) {
    const fp = String(row.fp || "").trim();
    if (!fp) continue;
    if (String(row.synced_to_github || "").trim() === "1") continue;
    const clean = { ...row };
    delete clean.synced_to_github;
    delete clean._doc_id;
    clean._fromFirestore = true;
    articles.push(clean);
  }
  return { documents: articles };
}

async function fetchTopicsFromFirestore(env) {
  const { token, docsBase } = await getFirestoreAuthContext(env);
  const rawRows = await runFirestoreQuery(docsBase, token, {
    from: [{ collectionId: "topics" }],
    orderBy: [{ field: { fieldPath: "updated_at" }, direction: "DESCENDING" }],
    limit: 100,
  });

  const topics = [];
  for (const row of rawRows) {
    if (!row.id && !row.issue_title) continue;
    const clean = { ...row };
    delete clean._doc_id;
    topics.push(clean);
  }
  return { documents: topics };
}

function parseAllowedOrigins(env) {
  const raw = String(env.ALLOWED_ORIGINS || "").trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function resolveCorsHeaders(request, env) {
  const allowed = parseAllowedOrigins(env);
  const origin = String(request.headers.get("Origin") || "").trim().replace(/\/+$/, "");

  const baseHeaders = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Accept, Content-Type",
    "Access-Control-Max-Age": "86400",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };

  if (allowed.length === 0) {
    return {
      forbidden: false,
      headers: {
        ...baseHeaders,
        "Access-Control-Allow-Origin": "*",
      },
    };
  }

  if (!origin) {
    return {
      forbidden: false,
      headers: {
        ...baseHeaders,
        Vary: "Origin",
      },
    };
  }

  if (!allowed.includes(origin)) {
    return {
      forbidden: true,
      headers: {
        ...baseHeaders,
        Vary: "Origin",
      },
    };
  }

  return {
    forbidden: false,
    headers: {
      ...baseHeaders,
      "Access-Control-Allow-Origin": origin,
      Vary: "Origin",
    },
  };
}

function buildCacheControl(browserTtlSec, edgeTtlSec, { immutable = false } = {}) {
  if (edgeTtlSec <= 0 && browserTtlSec <= 0) return "no-store";
  const parts = [
    "public",
    `max-age=${Math.max(0, browserTtlSec)}`,
    `s-maxage=${Math.max(0, edgeTtlSec)}`,
  ];
  if (immutable) {
    parts.push("immutable");
  } else {
    parts.push("stale-while-revalidate=120");
  }
  return parts.join(", ");
}

function jsonResponse(data, { status = 200, browserTtlSec = 0, edgeTtlSec = 0, immutable = false, corsHeaders = {} } = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": buildCacheControl(browserTtlSec, edgeTtlSec, { immutable }),
      ...corsHeaders,
    },
  });
}

function sanitizeVersionToken(raw) {
  const s = String(raw || "").trim();
  return /^[a-zA-Z0-9_-]{1,32}$/.test(s) ? s : "";
}

async function handleWithEdgeCache(
  ctx,
  corsHeaders,
  cachePath,
  { browserTtlSec, edgeTtlSec, immutable = false },
  loader
) {
  const cacheHeaders = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": buildCacheControl(browserTtlSec, edgeTtlSec, { immutable }),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };

  const memBody = getMemoryCache(cachePath);
  if (memBody !== null) {
    return new Response(memBody, {
      status: 200,
      headers: {
        ...cacheHeaders,
        ...corsHeaders,
        "X-Edge-Cache": "HIT-MEM",
      },
    });
  }

  const cache = caches.default;
  const cacheKey = new Request(`https://cache.toner.internal${cachePath}`, { method: "GET" });
  const hit = await cache.match(cacheKey);
  if (hit) {
    const bodyText = await hit.text();
    setMemoryCache(cachePath, bodyText, edgeTtlSec);
    return new Response(bodyText, {
      status: hit.status,
      headers: {
        ...cacheHeaders,
        ...corsHeaders,
        "X-Edge-Cache": "HIT-CF",
      },
    });
  }

  const data = await loader();
  if (data === null) {
    return jsonResponse({ error: "Not found" }, { status: 404, browserTtlSec: 30, edgeTtlSec: 60, corsHeaders });
  }

  const bodyText = JSON.stringify(data);
  setMemoryCache(cachePath, bodyText, edgeTtlSec);

  const cacheableRes = new Response(bodyText, {
    status: 200,
    headers: cacheHeaders,
  });

  ctx.waitUntil(cache.put(cacheKey, cacheableRes.clone()));

  return new Response(bodyText, {
    status: 200,
    headers: {
      ...cacheHeaders,
      ...corsHeaders,
      "X-Edge-Cache": "MISS",
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const cors = resolveCorsHeaders(request, env);
    if (request.method === "OPTIONS") {
      if (cors.forbidden) {
        return new Response(null, { status: 403, headers: cors.headers });
      }
      return new Response(null, { status: 204, headers: cors.headers });
    }

    if (cors.forbidden) {
      return jsonResponse({ error: "Origin not allowed" }, { status: 403, corsHeaders: cors.headers });
    }

    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed" }, { status: 405, corsHeaders: cors.headers });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    const ver = sanitizeVersionToken(url.searchParams.get("v"));

    const shortBrowserTtl = Math.max(60, Number(env.SHORT_BROWSER_TTL_SEC) || DEFAULT_SHORT_BROWSER_TTL_SEC);
    const shortEdgeTtl = Math.max(60, Number(env.SHORT_EDGE_TTL_SEC) || DEFAULT_SHORT_EDGE_TTL_SEC);
    const itemBrowserTtl = Math.max(3600, Number(env.ITEM_BROWSER_TTL_SEC) || DEFAULT_ITEM_BROWSER_TTL_SEC);
    const itemEdgeTtl = Math.max(3600, Number(env.ITEM_EDGE_TTL_SEC) || DEFAULT_ITEM_EDGE_TTL_SEC);

    try {
      if (pathname === "/health" || pathname === "/") {
        return jsonResponse(
          { ok: true, mode: "cloudflare-two-tier-cache" },
          { status: 200, browserTtlSec: 60, edgeTtlSec: 60, corsHeaders: cors.headers }
        );
      }

      // 短快取（10-15 分鐘）：目錄 + 24h 焦點 + 系統狀態
      if (pathname === "/api/manifest") {
        const bucket = Math.floor(Date.now() / (shortEdgeTtl * 1000));
        return await handleWithEdgeCache(
          ctx,
          cors.headers,
          `/api/manifest?b=${bucket}`,
          { browserTtlSec: shortBrowserTtl, edgeTtlSec: shortEdgeTtl },
          () => fetchManifestFromFirestore(env)
        );
      }

      if (pathname === "/api/sync-meta") {
        const bucket = Math.floor(Date.now() / (shortEdgeTtl * 1000));
        return await handleWithEdgeCache(
          ctx,
          cors.headers,
          `/api/sync-meta?b=${bucket}`,
          { browserTtlSec: shortBrowserTtl, edgeTtlSec: shortEdgeTtl },
          () => fetchSyncMetaFromFirestore(env)
        );
      }

      if (pathname === "/api/system-status") {
        const key = ver ? `/api/system-status?v=${ver}` : `/api/system-status?b=${Math.floor(Date.now() / (shortEdgeTtl * 1000))}`;
        return await handleWithEdgeCache(
          ctx,
          cors.headers,
          key,
          { browserTtlSec: shortBrowserTtl, edgeTtlSec: shortEdgeTtl },
          () => fetchSystemStatusFromFirestore(env)
        );
      }

      // 長快取（24 小時瀏覽器 / 7 天 Cloudflare）：單篇選讀與正刊
      if (pathname.startsWith("/api/article/")) {
        const docId = decodeURIComponent(pathname.slice("/api/article/".length));
        if (!VALID_DOC_ID_RE.test(docId)) {
          return jsonResponse({ error: "Invalid article id" }, { status: 400, corsHeaders: cors.headers });
        }
        const cacheKey = ver ? `/api/article/${docId}?v=${ver}` : `/api/article/${docId}`;
        return await handleWithEdgeCache(
          ctx,
          cors.headers,
          cacheKey,
          {
            browserTtlSec: ver ? itemBrowserTtl : shortBrowserTtl,
            edgeTtlSec: ver ? itemEdgeTtl : shortEdgeTtl,
            immutable: Boolean(ver),
          },
          () => fetchSingleArticleFromFirestore(env, docId)
        );
      }

      // 長快取（24 小時瀏覽器 / 7 天 Cloudflare）：單一議題
      if (pathname.startsWith("/api/topic/")) {
        const docId = decodeURIComponent(pathname.slice("/api/topic/".length));
        if (!VALID_DOC_ID_RE.test(docId)) {
          return jsonResponse({ error: "Invalid topic id" }, { status: 400, corsHeaders: cors.headers });
        }
        const cacheKey = ver ? `/api/topic/${docId}?v=${ver}` : `/api/topic/${docId}`;
        return await handleWithEdgeCache(
          ctx,
          cors.headers,
          cacheKey,
          {
            browserTtlSec: ver ? itemBrowserTtl : shortBrowserTtl,
            edgeTtlSec: ver ? itemEdgeTtl : shortEdgeTtl,
            immutable: Boolean(ver),
          },
          () => fetchSingleTopicFromFirestore(env, docId)
        );
      }

      // 舊集合整包端點（相容保留）
      if (pathname === "/api/articles") {
        const cacheKey = ver ? `/api/articles?v=${ver}` : `/api/articles?b=${Math.floor(Date.now() / (shortEdgeTtl * 1000))}`;
        return await handleWithEdgeCache(
          ctx,
          cors.headers,
          cacheKey,
          { browserTtlSec: ver ? 3600 : shortBrowserTtl, edgeTtlSec: ver ? itemBrowserTtl : shortEdgeTtl },
          () => fetchArticlesFromFirestore(env)
        );
      }

      if (pathname === "/api/topics") {
        const cacheKey = ver ? `/api/topics?v=${ver}` : `/api/topics?b=${Math.floor(Date.now() / (shortEdgeTtl * 1000))}`;
        return await handleWithEdgeCache(
          ctx,
          cors.headers,
          cacheKey,
          { browserTtlSec: ver ? 3600 : shortBrowserTtl, edgeTtlSec: ver ? itemBrowserTtl : shortEdgeTtl },
          () => fetchTopicsFromFirestore(env)
        );
      }

      return jsonResponse({ error: "Endpoint not found" }, { status: 404, corsHeaders: cors.headers });
    } catch (err) {
      console.error("[TonerWorker] Error:", err instanceof Error ? err.message : String(err));
      return jsonResponse(
        { error: "Upstream cache service unavailable" },
        { status: 502, corsHeaders: cors.headers }
      );
    }
  },
};
