# Firestore Security Specification (`tw-news-neutralizer`)

## Architecture & Trust Boundary
- **Workflow-Only Service Account Access**:
  - Primary data lives exclusively inside GitHub branches assembled into a single same-origin GitHub Pages site (`_site/`):
    - `main`: Pipeline code, prompts, tests, and frontend shell (`docs/`).
    - `pages_publisher`: Today-only workflow JSON data (no frontend code). Reset via orphan commit after each midnight rollover once `archive_data` push succeeds.
    - `archive_data`: Consolidated single-file-per-day JSON archives (`editions/YY/MM/DD/latest.json`).
  - **Normal workflow runs (`STORAGE_MODE=git_branches`) make zero Firestore writes**. Firestore is only contacted with a lightweight single-document read on `stage_cache/git_push_recovery_meta` at run start, and only writes gzip+base64 recovery chunks (`stage_cache/git_push_recovery_NNN`) when a Git push (`archive_data` or `pages_publisher`) fails.
  - Legacy full-Firestore pipeline mode remains available behind `STORAGE_MODE=firestore`.
- **Service Account OAuth2 Only (Zero Web API Key)**:
  - `scripts/tools/tool_firestore.py` strictly requires Google Cloud Service Account OAuth2 (`FIREBASE_SERVICE_ACCOUNT_JSON` with `datastore` scope) for all reads and writes. All Web API Key (`AIza...`) code paths have been removed.
  - The public web reader (`docs/` -> `_site/`) contains NO Firebase SDK, NO `firebase-client.js`, NO `firebase-config.json`, NO Cloudflare proxy, NO Firebase credentials, and NEVER connects to `firestore.googleapis.com`.
- Therefore, **ALL client-side reads AND writes (`read`, `write`) across ALL collections MUST be unconditionally denied (`if false`)**.

## 1. Data Invariants
1. No client SDK, unauthenticated request, Firebase Auth user, or Web API Key may ever read (`get`, `list`) or write (`create`, `update`, `delete`) any document in any collection.
2. Recovery spool chunks (`stage_cache/git_push_recovery_meta`, `stage_cache/git_push_recovery_NNN`) contain only server-managed JSON bundles and are deleted once the deferred Git pushes succeed.
3. Internal operational collections (`topic_pool`, `run_logs`, `stage_cache`) remain strictly confined to workflow Service Account access.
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
11. **Internal Stage Cache / Recovery Spool Scrape (`stage_cache`)**: `get` or `list` on `/stage_cache/git_push_recovery_meta` or `/stage_cache` -> `PERMISSION_DENIED`.
12. **Unlisted / Shadow Collection & Probe Access**: `get` on `/test/connection`, `/articles/id_sample1/comments/c1`, or `create` on `/admin/config` -> `PERMISSION_DENIED`.
