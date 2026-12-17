# Firestore Security Specification (`tw-news-neutralizer`)

## Architecture & Trust Boundary
- All writes to Firestore come exclusively from the GitHub Actions Python pipeline authenticating with a Firebase Service Account (OAuth2 `datastore` scope / Firebase Admin credentials), which bypasses Firestore client Security Rules.
- The public web reader (`docs/`) is strictly read-only and unauthenticated.
- Therefore, **ALL client-side writes (`create`, `update`, `delete`) across ALL collections MUST be unconditionally denied (`if false`)**.
- Internal pipeline operational collections (`topic_pool`, `run_logs`, `stage_cache`) MUST deny both client `read` and `write`.
- Public reader collections (`articles`, `topics`, `sync_meta`, `system_status`, `test/connection`) permit bounded `get`/`list` only where required by the reader UI, with resource shape validation on `list` and `isValidId()` validation on single-document `get`.

## 1. Data Invariants
1. No client SDK (unauthenticated or authenticated) may ever create, update, or delete any document in any collection.
2. Internal collections (`topic_pool`, `run_logs`, `stage_cache`) are completely inaccessible from any client SDK (`allow read, write: if false`).
3. `system_status` only permits single-document `get` (`statusKey == 'main'`); listing `/system_status` is forbidden.
4. `test` only permits `get` on `/test/connection` for startup SDK connectivity verification; listing `/test` or accessing arbitrary IDs is forbidden.
5. `articles`, `topics`, and `sync_meta` reject oversized/malformed path IDs (`!isValidId(id)`) on `get`, and enforce bounded query limits (`request.query.limit != null && request.query.limit <= cap`) on `list` while prohibiting all client writes.
6. Any unlisted collection path falls through to the leading catch-all `match /{document=**} { allow read, write: if false; }`.

## 2. The "Dirty Dozen" Payloads & Adversarial Vectors
1. **Unauthenticated Article Injection**: `create` on `/articles/fake_1` with `{ fp: "fake_1", title: "injected", ... }` -> `PERMISSION_DENIED`.
2. **Authenticated Client Article Forgery**: `create` on `/articles/fake_2` with valid `auth` token -> `PERMISSION_DENIED`.
3. **Sync Lock Tampering (`sync_meta`)**: `update` on `/sync_meta/pipeline_write_state` setting `value: "idle"` -> `PERMISSION_DENIED`.
4. **System Status Metric Spoofing**: `set` on `/system_status/main` altering `edition_total_count: 99999` -> `PERMISSION_DENIED`.
5. **Topic Dossier Injection**: `create` on `/topics/iss_fake` with `issue_title: "hijack"` -> `PERMISSION_DENIED`.
6. **Shadow Ghost Field Deletion**: `delete` on `/articles/id_abc123` -> `PERMISSION_DENIED`.
7. **Internal Topic Pool Scrape (`topic_pool`)**: `get` or `list` on `/topic_pool` -> `PERMISSION_DENIED`.
8. **Internal Run Log Scrape (`run_logs`)**: `get` or `list` on `/run_logs` -> `PERMISSION_DENIED`.
9. **Internal Stage Cache Scrape (`stage_cache`)**: `get` or `list` on `/stage_cache` -> `PERMISSION_DENIED`.
10. **Path Variable Poisoning (1.5KB junk ID)**: `get` on `/articles/<1500_char_id>` -> `PERMISSION_DENIED`.
11. **Arbitrary `test` Collection Probe**: `get` on `/test/other_doc` or `list` on `/test` -> `PERMISSION_DENIED`.
12. **Unlisted / Shadow Subcollection Write or Read**: `get` or `create` on `/articles/id_abc/comments/c1` or `/admin/config` -> `PERMISSION_DENIED`.
