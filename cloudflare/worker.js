/**
 * T.O.N.E.R. Cloudflare Worker — 純推送快取層（Workers KV + 兩層長短 Edge Cache）
 *
 * 架構分工：
 * 1. GitHub Pages 靜態歸檔（每日約 11:45 / 19:15 拉回）為前端主力資料來源。
 * 2. 此 Worker 僅作為兩次歸檔間隔之間的前端補充，完全不連線 Cloud Firestore，亦不持有任何 Firebase 憑證或 Service Account。
 * 3. 資料僅由 GitHub Actions 工作流透過 `POST /internal/push`（Bearer Token 驗證）寫入 `TONER_CACHE` KV。
 * 4. 若 KV 遺漏或未快取到任何項目，直接回傳 404（不額外檢查、不回頭查 Firestore），由前端靜默略過並交由每日兩次 GitHub 歸檔補齊顯示。
 */

const DEFAULT_SHORT_BROWSER_TTL_SEC = 600;   // 10 分鐘（目錄與 24h 焦點）
const DEFAULT_SHORT_EDGE_TTL_SEC = 900;      // 15 分鐘
const DEFAULT_ITEM_BROWSER_TTL_SEC = 86400;  // 24 小時（單篇 / 單議題長快取）
const DEFAULT_ITEM_EDGE_TTL_SEC = 604800;    // 7 天
const DEFAULT_KV_MANIFEST_TTL_SEC = 86400;   // 24 小時
const DEFAULT_KV_ARTICLE_TTL_SEC = 172800;   // 48 小時
const DEFAULT_KV_TOPIC_TTL_SEC = 604800;     // 7 天
const MAX_PUSH_BODY_BYTES = 10 * 1024 * 1024; // 10 MiB 單次推送上限
const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const KV_KEY_MANIFEST = "manifest";
const KV_KEY_VERSIONS = "index:versions";
const KV_PREFIX_ARTICLE = "article:";
const KV_PREFIX_TOPIC = "topic:";

const MEMORY_CACHE_MAX_ENTRIES = 160;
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

function clearMemoryCache() {
  memoryCache.clear();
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

function jsonResponse(
  data,
  { status = 200, browserTtlSec = 0, edgeTtlSec = 0, immutable = false, corsHeaders = {}, extraHeaders = {} } = {}
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": buildCacheControl(browserTtlSec, edgeTtlSec, { immutable }),
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function sanitizeVersionToken(raw) {
  const s = String(raw || "").trim();
  return /^[a-zA-Z0-9_-]{1,32}$/.test(s) ? s : "";
}

async function sha256Bytes(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text || "")));
  return new Uint8Array(buf);
}

async function verifyBearerToken(request, env) {
  const expected = String(env.CLOUDFLARE_PUSH_TOKEN || "").trim();
  if (!expected) return { ok: false, status: 503, error: "Push token not configured" };

  const authHeader = String(request.headers.get("Authorization") || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return { ok: false, status: 401, error: "Missing bearer token" };
  }
  const provided = authHeader.slice(7).trim();
  if (!provided) {
    return { ok: false, status: 401, error: "Empty bearer token" };
  }

  const [expectedHash, providedHash] = await Promise.all([
    sha256Bytes(expected),
    sha256Bytes(provided),
  ]);
  const valid = crypto.subtle.timingSafeEqual(expectedHash, providedHash);
  return valid ? { ok: true } : { ok: false, status: 403, error: "Invalid push token" };
}

function ensureKvBinding(env) {
  if (!env.TONER_CACHE || typeof env.TONER_CACHE.get !== "function" || typeof env.TONER_CACHE.put !== "function") {
    throw new Error("Missing TONER_CACHE KV namespace binding");
  }
  return env.TONER_CACHE;
}

async function serveKvTextWithEdgeCache(
  ctx,
  corsHeaders,
  cachePath,
  kv,
  kvKey,
  { browserTtlSec, edgeTtlSec, immutable = false }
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

  // 純粹從 KV 讀取：未命中即直接 404，不額外檢查也不連線 Firestore
  const kvText = await kv.get(kvKey, "text");
  if (!kvText) {
    return jsonResponse(
      { error: "Not cached" },
      { status: 404, browserTtlSec: 60, edgeTtlSec: 60, corsHeaders, extraHeaders: { "X-Edge-Cache": "MISS-KV" } }
    );
  }

  setMemoryCache(cachePath, kvText, edgeTtlSec);
  const cacheableRes = new Response(kvText, { status: 200, headers: cacheHeaders });
  ctx.waitUntil(cache.put(cacheKey, cacheableRes.clone()));

  return new Response(kvText, {
    status: 200,
    headers: {
      ...cacheHeaders,
      ...corsHeaders,
      "X-Edge-Cache": "HIT-KV",
    },
  });
}


function normalizeVersionsSnapshot(raw) {
  const nowMs = Date.now();
  const minRemainingMs = 6 * 3600 * 1000; // 若距離 KV 逾期不足 6 小時，視為需要重推續期
  const out = { articles: {}, topics: {}, lastPushedAt: "" };
  if (!raw || typeof raw !== "object") return out;

  if (typeof raw.lastPushedAt === "string") {
    out.lastPushedAt = raw.lastPushedAt;
  }

  for (const bucketName of ["articles", "topics"]) {
    const src = raw[bucketName];
    if (!src || typeof src !== "object") continue;
    for (const [id, meta] of Object.entries(src)) {
      if (!VALID_DOC_ID_RE.test(id)) continue;
      if (typeof meta === "string") {
        const ver = sanitizeVersionToken(meta);
        if (ver) out[bucketName][id] = ver;
      } else if (meta && typeof meta === "object") {
        const ver = sanitizeVersionToken(meta.v);
        const expMs = Number(meta.expMs || 0);
        if (ver && (!expMs || expMs - nowMs > minRemainingMs)) {
          out[bucketName][id] = ver;
        }
      }
    }
  }
  return out;
}

async function handleInternalVersions(env) {
  const kv = ensureKvBinding(env);
  const raw = await kv.get(KV_KEY_VERSIONS, "json");
  return jsonResponse(normalizeVersionsSnapshot(raw), {
    status: 200,
    browserTtlSec: 0,
    edgeTtlSec: 0,
  });
}

async function handleInternalPush(request, env) {
  const kv = ensureKvBinding(env);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_PUSH_BODY_BYTES) {
    return jsonResponse({ error: "Payload too large" }, { status: 413 });
  }

  const rawText = await request.text();
  if (rawText.length > MAX_PUSH_BODY_BYTES) {
    return jsonResponse({ error: "Payload too large" }, { status: 413 });
  }

  let body;
  try {
    body = JSON.parse(rawText);
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return jsonResponse({ error: "Payload must be a JSON object" }, { status: 400 });
  }

  const kvManifestTtl = Math.max(3600, Number(env.KV_MANIFEST_TTL_SEC) || DEFAULT_KV_MANIFEST_TTL_SEC);
  const kvArticleTtl = Math.max(3600, Number(env.KV_ARTICLE_TTL_SEC) || DEFAULT_KV_ARTICLE_TTL_SEC);
  const kvTopicTtl = Math.max(3600, Number(env.KV_TOPIC_TTL_SEC) || DEFAULT_KV_TOPIC_TTL_SEC);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const existingVersionsRaw = await kv.get(KV_KEY_VERSIONS, "json").catch(() => null);
  const nextVersions = {
    articles: {},
    topics: {},
    lastPushedAt: nowIso,
  };
  if (existingVersionsRaw && typeof existingVersionsRaw === "object") {
    if (existingVersionsRaw.articles && typeof existingVersionsRaw.articles === "object") {
      nextVersions.articles = { ...existingVersionsRaw.articles };
    }
    if (existingVersionsRaw.topics && typeof existingVersionsRaw.topics === "object") {
      nextVersions.topics = { ...existingVersionsRaw.topics };
    }
  }

  const writePromises = [];
  let wroteArticles = 0;
  let wroteTopics = 0;

  // 1. 寫入有異動／新增之單篇新聞或正刊
  const articles = Array.isArray(body.articles) ? body.articles : [];
  for (const item of articles) {
    const id = String(item?.id || "").trim();
    const ver = sanitizeVersionToken(item?.v) || "1";
    const data = item?.data;
    if (!VALID_DOC_ID_RE.test(id) || !data || typeof data !== "object") continue;

    const clean = { ...data };
    delete clean.synced_to_github;
    delete clean._doc_id;
    clean._fromFirestore = true;

    writePromises.push(
      kv.put(`${KV_PREFIX_ARTICLE}${id}`, JSON.stringify(clean), { expirationTtl: kvArticleTtl })
    );
    nextVersions.articles[id] = { v: ver, expMs: nowMs + kvArticleTtl * 1000 };
    wroteArticles += 1;
  }

  // 2. 寫入有異動／新增之單一議題
  const topics = Array.isArray(body.topics) ? body.topics : [];
  for (const item of topics) {
    const id = String(item?.id || "").trim();
    const ver = sanitizeVersionToken(item?.v) || "1";
    const data = item?.data;
    if (!VALID_DOC_ID_RE.test(id) || !data || typeof data !== "object") continue;

    const clean = { ...data };
    delete clean._doc_id;

    writePromises.push(
      kv.put(`${KV_PREFIX_TOPIC}${id}`, JSON.stringify(clean), { expirationTtl: kvTopicTtl })
    );
    nextVersions.topics[id] = { v: ver, expMs: nowMs + kvTopicTtl * 1000 };
    wroteTopics += 1;
  }

  // 3. 驗證並更新 manifest（目錄 + 24h 焦點 + syncMeta）
  let validArticleIds = null;
  let validTopicIds = null;
  if (body.manifest && typeof body.manifest === "object") {
    const rawSyncMeta = body.manifest.syncMeta && typeof body.manifest.syncMeta === "object" ? body.manifest.syncMeta : {};
    const syncMeta = {};
    for (const [k, v] of Object.entries(rawSyncMeta)) {
      const cleanKey = String(k || "").trim();
      if (cleanKey) syncMeta[cleanKey] = String(v ?? "");
    }

    let systemStatus = null;
    if (body.manifest.systemStatus && typeof body.manifest.systemStatus === "object") {
      systemStatus = { ...body.manifest.systemStatus };
      delete systemStatus._doc_id;
    }

    const rawArtIdx = Array.isArray(body.manifest.articlesIndex) ? body.manifest.articlesIndex : [];
    const articlesIndex = [];
    validArticleIds = new Set();
    for (const row of rawArtIdx) {
      const id = String(row?.id || "").trim();
      const fp = String(row?.fp || "").trim();
      const v = sanitizeVersionToken(row?.v) || "1";
      if (!VALID_DOC_ID_RE.test(id) || !fp) continue;
      articlesIndex.push({ id, fp, v });
      validArticleIds.add(id);
    }

    const rawTopicIdx = Array.isArray(body.manifest.topicsIndex) ? body.manifest.topicsIndex : [];
    const topicsIndex = [];
    validTopicIds = new Set();
    for (const row of rawTopicIdx) {
      const id = String(row?.id || "").trim();
      const v = sanitizeVersionToken(row?.v) || "1";
      if (!VALID_DOC_ID_RE.test(id)) continue;
      topicsIndex.push({ id, v });
      validTopicIds.add(id);
    }

    const manifestPayload = {
      syncMeta,
      systemStatus,
      articlesIndex,
      topicsIndex,
      pushedAt: nowIso,
    };
    writePromises.push(
      kv.put(KV_KEY_MANIFEST, JSON.stringify(manifestPayload), { expirationTtl: kvManifestTtl })
    );
  }

  // 4. 不主動呼叫 kv.list / kv.delete 刪除舊快取鍵，讓單篇／單議題依 KV expirationTtl 自然失效；
  //    僅於 index:versions JSON 內移除已過期或已移出 manifest 目錄的索引紀錄以保持索引精簡。
  for (const [id, meta] of Object.entries(nextVersions.articles)) {
    const expMs = Number(meta?.expMs || 0);
    if ((expMs && expMs <= nowMs) || (validArticleIds !== null && !validArticleIds.has(id))) {
      delete nextVersions.articles[id];
    }
  }
  for (const [id, meta] of Object.entries(nextVersions.topics)) {
    const expMs = Number(meta?.expMs || 0);
    if ((expMs && expMs <= nowMs) || (validTopicIds !== null && validTopicIds.size > 0 && !validTopicIds.has(id))) {
      delete nextVersions.topics[id];
    }
  }

  writePromises.push(
    kv.put(KV_KEY_VERSIONS, JSON.stringify(nextVersions), {
      expirationTtl: Math.max(kvArticleTtl, kvTopicTtl),
    })
  );

  await Promise.all(writePromises);
  clearMemoryCache();

  return jsonResponse(
    {
      ok: true,
      pushedAt: nowIso,
      wroteArticles,
      wroteTopics,
    },
    { status: 200, browserTtlSec: 0, edgeTtlSec: 0 }
  );
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    // 工作流內部寫入端點（不開放瀏覽器 CORS，須驗證 Bearer Token）
    if (pathname.startsWith("/internal/")) {
      if (request.headers.has("Origin")) {
        return jsonResponse({ error: "Browser origin not allowed on internal route" }, { status: 403 });
      }
      const auth = await verifyBearerToken(request, env);
      if (!auth.ok) {
        return jsonResponse({ error: auth.error }, { status: auth.status });
      }
      try {
        if (pathname === "/internal/versions" && request.method === "GET") {
          return await handleInternalVersions(env);
        }
        if (pathname === "/internal/push" && request.method === "POST") {
          return await handleInternalPush(request, env);
        }
        return jsonResponse({ error: "Internal endpoint not found" }, { status: 404 });
      } catch (err) {
        console.error("[TonerWorker:Internal] Error:", err instanceof Error ? err.message : String(err));
        return jsonResponse({ error: "Internal cache push failed" }, { status: 500 });
      }
    }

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

    const ver = sanitizeVersionToken(url.searchParams.get("v"));
    const shortBrowserTtl = Math.max(60, Number(env.SHORT_BROWSER_TTL_SEC) || DEFAULT_SHORT_BROWSER_TTL_SEC);
    const shortEdgeTtl = Math.max(60, Number(env.SHORT_EDGE_TTL_SEC) || DEFAULT_SHORT_EDGE_TTL_SEC);
    const itemBrowserTtl = Math.max(3600, Number(env.ITEM_BROWSER_TTL_SEC) || DEFAULT_ITEM_BROWSER_TTL_SEC);
    const itemEdgeTtl = Math.max(3600, Number(env.ITEM_EDGE_TTL_SEC) || DEFAULT_ITEM_EDGE_TTL_SEC);

    try {
      if (pathname === "/health" || pathname === "/") {
        return jsonResponse(
          { ok: true, mode: "cloudflare-kv-push-cache" },
          { status: 200, browserTtlSec: 60, edgeTtlSec: 60, corsHeaders: cors.headers }
        );
      }

      const kv = ensureKvBinding(env);

      // 短快取（10–15 分鐘）：目錄 + 24h 焦點 + 系統狀態
      if (pathname === "/api/manifest") {
        const bucket = Math.floor(Date.now() / (shortEdgeTtl * 1000));
        return await serveKvTextWithEdgeCache(
          ctx,
          cors.headers,
          `/api/manifest?b=${bucket}`,
          kv,
          KV_KEY_MANIFEST,
          { browserTtlSec: shortBrowserTtl, edgeTtlSec: shortEdgeTtl }
        );
      }

      if (pathname === "/api/sync-meta" || pathname === "/api/system-status") {
        const mf = await kv.get(KV_KEY_MANIFEST, "json");
        if (!mf || typeof mf !== "object") {
          return jsonResponse({ error: "Not cached" }, { status: 404, browserTtlSec: 60, edgeTtlSec: 60, corsHeaders: cors.headers });
        }
        const payload = pathname === "/api/sync-meta" ? { syncMeta: mf.syncMeta || {} } : mf.systemStatus || null;
        if (payload === null) {
          return jsonResponse({ error: "Not cached" }, { status: 404, browserTtlSec: 60, edgeTtlSec: 60, corsHeaders: cors.headers });
        }
        return jsonResponse(payload, {
          status: 200,
          browserTtlSec: shortBrowserTtl,
          edgeTtlSec: shortEdgeTtl,
          corsHeaders: cors.headers,
        });
      }

      // 長快取（24 小時瀏覽器 / 7 天 Cloudflare）：單篇選讀與正刊（純讀 KV，漏失直接 404）
      if (pathname.startsWith("/api/article/")) {
        const docId = decodeURIComponent(pathname.slice("/api/article/".length));
        if (!VALID_DOC_ID_RE.test(docId)) {
          return jsonResponse({ error: "Invalid article id" }, { status: 400, corsHeaders: cors.headers });
        }
        const cacheKey = ver ? `/api/article/${docId}?v=${ver}` : `/api/article/${docId}`;
        return await serveKvTextWithEdgeCache(
          ctx,
          cors.headers,
          cacheKey,
          kv,
          `${KV_PREFIX_ARTICLE}${docId}`,
          {
            browserTtlSec: ver ? itemBrowserTtl : shortBrowserTtl,
            edgeTtlSec: ver ? itemEdgeTtl : shortEdgeTtl,
            immutable: Boolean(ver),
          }
        );
      }

      // 長快取（24 小時瀏覽器 / 7 天 Cloudflare）：單一議題（純讀 KV，漏失直接 404）
      if (pathname.startsWith("/api/topic/")) {
        const docId = decodeURIComponent(pathname.slice("/api/topic/".length));
        if (!VALID_DOC_ID_RE.test(docId)) {
          return jsonResponse({ error: "Invalid topic id" }, { status: 400, corsHeaders: cors.headers });
        }
        const cacheKey = ver ? `/api/topic/${docId}?v=${ver}` : `/api/topic/${docId}`;
        return await serveKvTextWithEdgeCache(
          ctx,
          cors.headers,
          cacheKey,
          kv,
          `${KV_PREFIX_TOPIC}${docId}`,
          {
            browserTtlSec: ver ? itemBrowserTtl : shortBrowserTtl,
            edgeTtlSec: ver ? itemEdgeTtl : shortEdgeTtl,
            immutable: Boolean(ver),
          }
        );
      }

      return jsonResponse({ error: "Endpoint not found" }, { status: 404, corsHeaders: cors.headers });
    } catch (err) {
      console.error("[TonerWorker] Error:", err instanceof Error ? err.message : String(err));
      return jsonResponse(
        { error: "Cache service unavailable" },
        { status: 502, corsHeaders: cors.headers }
      );
    }
  },
};
