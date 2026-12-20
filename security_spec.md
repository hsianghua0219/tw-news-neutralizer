# Firestore Security Specification (`tw-news-neutralizer`)

## Architecture & Trust Boundary
- **Zero-Trust Server-Only Access**: ALL reads and writes to Firestore occur exclusively server-side using Google Cloud Service Account OAuth2 (`datastore` scope), which bypasses client Security Rules:
  1. **GitHub Actions Python pipeline**: writes articles, topics, sync metadata, and system status, and reads archives for daily sync.
  2. **Cloudflare Worker edge cache proxy** (`cloudflare/worker.js`): authenticates via Service Account OAuth2 JWT to read public-facing collections (`sync_meta`, `system_status`, `articles`, `topics`) and caches them at Cloudflare's edge.
- **No Direct Client Access**: The public web reader (`docs/`) does NOT include any Firebase SDK, does NOT hold any Firebase `apiKey` / `projectId` / `databaseId`, and NEVER connects to `firestore.googleapis.com`.
- Therefore, **ALL client-side reads AND writes (`read`, `write`) across ALL collections MUST be unconditionally denied (`if false`)**.

## 1. Data Invariants
1. No client SDK (unauthenticated or authenticated) may ever read (`get`, `list`) or write (`create`, `update`, `delete`) any document in any collection.
2. Public collections (`articles`, `topics`, `system_status`, `sync_meta`) are served exclusively through the Cloudflare Worker cache proxy, which filters out internal fields (`synced_to_github`, `_doc_id`) and enforces endpoint allowlisting.
3. Internal operational collections (`topic_pool`, `run_logs`, `stage_cache`) are strictly inaccessible both to client SDKs and to the Cloudflare Worker endpoint allowlist.
4. Any unlisted collection path falls through to the leading catch-all `match /{document=**} { allow read, write: if false; }`.

## 2. The "Dirty Dozen" Payloads & Adversarial Vectors
1. **Unauthenticated Article Read**: `get` or `list` on `/articles/id_sample1` without auth -> `PERMISSION_DENIED`.
2. **Authenticated Client Article Read**: `get` or `list` on `/articles/id_sample1` with valid `auth` token -> `PERMISSION_DENIED`.
3. **Unauthenticated Article Injection**: `create` on `/articles/fake_1` with `{ fp: "fake_1", title: "injected" }` -> `PERMISSION_DENIED`.
4. **Authenticated Client Article Forgery**: `create` on `/articles/fake_2` with valid `auth` token -> `PERMISSION_DENIED`.
5. **Sync Lock Read / Tampering (`sync_meta`)**: `get`, `list`, or `update` on `/sync_meta/last_github_sync_at` -> `PERMISSION_DENIED`.
6. **System Status Read / Spoofing (`system_status`)**: `get` or `update` on `/system_status/main` -> `PERMISSION_DENIED`.
7. **Topic Dossier Read / Injection (`topics`)**: `get`, `list`, or `create` on `/topics/iss_fake` -> `PERMISSION_DENIED`.
8. **Shadow Ghost Field Deletion**: `delete` on `/articles/id_sample1` -> `PERMISSION_DENIED`.
9. **Internal Topic Pool Scrape (`topic_pool`)**: `get` or `list` on `/topic_pool` -> `PERMISSION_DENIED`.
10. **Internal Run Log Scrape (`run_logs`)**: `get` or `list` on `/run_logs` -> `PERMISSION_DENIED`.
11. **Internal Stage Cache Scrape (`stage_cache`)**: `get` or `list` on `/stage_cache` -> `PERMISSION_DENIED`.
12. **Unlisted / Shadow Collection & Probe Access**: `get` on `/test/connection`, `/articles/id_sample1/comments/c1`, or `create` on `/admin/config` -> `PERMISSION_DENIED`.
