/**
 * T.O.N.E.R. Cloudflare Worker — Firestore Service Account Edge Cache Proxy
 *
 * 設計目標：
 * 1. 前端與 GitHub 完全不保存 Firebase API Key、Project ID 或 Database ID。
 * 2. Worker 使用 Cloudflare Secret 內的 Service Account JSON 簽發 OAuth2 JWT Token，
 *    成為全球唯一可讀取 Cloud Firestore（搭配 firestore.rules 全面鎖死）的邊緣代理層。
 * 3. 所有公開查詢皆經過 Cloudflare Edge Cache（caches.default），
 *    並嚴格限制僅允許唯讀白名單路徑（sync-meta / system-status / articles / topics）。
 */

const FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const DEFAULT_SYNC_META_TTL_SEC = 120;
const DEFAULT_VERSIONED_TTL_SEC = 3600;
const DEFAULT_UNVERSIONED_TTL_SEC = 120;

let cachedAccessToken = "";
let cachedAccessTokenExpMs = 0;
let cachedTokenKeyId = "";
let cachedSigningKeyPromise = null;
let cachedSigningPem = "";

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

function resolveFirestoreBase(env, sa) {
  const projectId = String(env.FIREBASE_PROJECT_ID || sa.project_id || "").trim();
  const databaseId = String(env.FIREBASE_DATABASE_ID || "(default)").trim() || "(default)";
  if (!projectId) {
    throw new Error("Missing FIREBASE_PROJECT_ID or service account project_id");
  }
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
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
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const token = await getGoogleAccessToken(sa);
  const docsBase = resolveFirestoreBase(env, sa);
  const rows = await listFirestoreCollection(docsBase, token, "sync_meta", 50, 2);
  const syncMeta = {};
  for (const row of rows) {
    const k = String(row.key || row._doc_id || "").trim();
    if (k) syncMeta[k] = String(row.value ?? "");
  }
  return { syncMeta };
}

async function fetchSystemStatusFromFirestore(env) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const token = await getGoogleAccessToken(sa);
  const docsBase = resolveFirestoreBase(env, sa);
  const raw = await fetchFirestoreJson(`${docsBase}/system_status/main`, token);
  if (!raw) return null;
  const decoded = decodeFirestoreDocument(raw);
  if (!decoded) return null;
  delete decoded._doc_id;
  return decoded;
}

async function fetchArticlesFromFirestore(env) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const token = await getGoogleAccessToken(sa);
  const docsBase = resolveFirestoreBase(env, sa);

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
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const token = await getGoogleAccessToken(sa);
  const docsBase = resolveFirestoreBase(env, sa);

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

function jsonResponse(data, { status = 200, ttlSec = 0, corsHeaders = {} } = {}) {
  const cacheControl =
    ttlSec > 0
      ? `public, max-age=${Math.min(ttlSec, 120)}, s-maxage=${ttlSec}, stale-while-revalidate=60`
      : "no-store";

  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl,
      ...corsHeaders,
    },
  });
}

function sanitizeVersionToken(raw) {
  const s = String(raw || "").trim();
  return /^[a-zA-Z0-9_-]{1,32}$/.test(s) ? s : "";
}

async function handleWithEdgeCache(request, ctx, env, corsHeaders, cachePath, ttlSec, loader) {
  const cache = caches.default;
  const cacheKey = new Request(`https://cache.toner.internal${cachePath}`, { method: "GET" });

  const bypassCache = request.headers.get("Cache-Control")?.includes("no-cache");
  if (!bypassCache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const headers = new Headers(hit.headers);
      for (const [k, v] of Object.entries(corsHeaders)) {
        headers.set(k, v);
      }
      headers.set("X-Edge-Cache", "HIT");
      return new Response(hit.body, { status: hit.status, headers });
    }
  }

  const data = await loader();
  if (data === null) {
    return jsonResponse({ error: "Not found" }, { status: 404, ttlSec: 30, corsHeaders });
  }

  const cacheableRes = new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${Math.min(ttlSec, 120)}, s-maxage=${ttlSec}, stale-while-revalidate=60`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });

  ctx.waitUntil(cache.put(cacheKey, cacheableRes.clone()));

  const clientHeaders = new Headers(cacheableRes.headers);
  for (const [k, v] of Object.entries(corsHeaders)) {
    clientHeaders.set(k, v);
  }
  clientHeaders.set("X-Edge-Cache", "MISS");
  return new Response(cacheableRes.body, { status: 200, headers: clientHeaders });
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

    const metaTtl = Math.max(30, Number(env.SYNC_META_TTL_SEC) || DEFAULT_SYNC_META_TTL_SEC);
    const dataTtl = ver
      ? Math.max(60, Number(env.VERSIONED_DATA_TTL_SEC) || DEFAULT_VERSIONED_TTL_SEC)
      : Math.max(30, Number(env.UNVERSIONED_DATA_TTL_SEC) || DEFAULT_UNVERSIONED_TTL_SEC);

    try {
      if (pathname === "/health" || pathname === "/") {
        return jsonResponse(
          { ok: true, mode: "cloudflare-service-account-cache" },
          { status: 200, ttlSec: 60, corsHeaders: cors.headers }
        );
      }

      // 忽略客戶端傳來的 cb 參數，統一用後端固定時間桶快取，防止 cache-busting 消耗 Firestore 額度
      if (pathname === "/api/sync-meta") {
        const bucket = Math.floor(Date.now() / (metaTtl * 1000));
        return await handleWithEdgeCache(
          request,
          ctx,
          env,
          cors.headers,
          `/api/sync-meta?b=${bucket}`,
          metaTtl,
          () => fetchSyncMetaFromFirestore(env)
        );
      }

      if (pathname === "/api/system-status") {
        const key = ver ? `/api/system-status?v=${ver}` : "/api/system-status";
        return await handleWithEdgeCache(
          request,
          ctx,
          env,
          cors.headers,
          key,
          dataTtl,
          () => fetchSystemStatusFromFirestore(env)
        );
      }

      if (pathname === "/api/articles") {
        const key = ver ? `/api/articles?v=${ver}` : "/api/articles";
        return await handleWithEdgeCache(
          request,
          ctx,
          env,
          cors.headers,
          key,
          dataTtl,
          () => fetchArticlesFromFirestore(env)
        );
      }

      if (pathname === "/api/topics") {
        const key = ver ? `/api/topics?v=${ver}` : "/api/topics";
        return await handleWithEdgeCache(
          request,
          ctx,
          env,
          cors.headers,
          key,
          dataTtl,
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
