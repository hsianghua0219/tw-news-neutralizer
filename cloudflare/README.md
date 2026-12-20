# Cloudflare Worker 快取代理部署指南（兩層長短快取・零公開 API Key）

此 Worker 作為前端與 Cloud Firestore 之間的唯一邊緣代理與雙層快取層：
- 使用 **Service Account OAuth2 JWT**（Web Crypto `RS256`）向 Firestore 讀取資料。
- **短快取（10–15 分鐘）**：`/api/manifest`（目錄索引 + 24 小時焦點 + 系統狀態）。
- **長快取（瀏覽器 24 小時 / Cloudflare 7 天 `immutable`）**：`/api/article/:id?v=...`、`/api/topic/:id?v=...`；只有後端個別改寫內容導致該筆 `v` 變動時，才會向 Firestore 重抓該筆。
- 前端完全不載入 Firebase SDK、不帶任何 `apiKey`、也不直連 `firestore.googleapis.com`，`firestore.rules` 可維持全部鎖死。

## 部署步驟

1. 進入 `cloudflare/` 目錄並登入 Wrangler：
   ```bash
   cd cloudflare
   npx wrangler login
   ```

2. 設定機密環境變數（不會寫入 GitHub）：
   ```bash
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
   npx wrangler secret put FIREBASE_DATABASE_ID
   # 若 Service Account 跨專案讀取，才需要額外設定：
   # npx wrangler secret put FIREBASE_PROJECT_ID
   ```

3. 確認 `wrangler.toml` 內的 `ALLOWED_ORIGINS` 包含你的前端網域（例如 `https://hsianghua0219.github.io`），接著部署：
   ```bash
   npx wrangler deploy
   ```

4. 部署完成後會取得一個 Worker 網址（例如 `https://toner-firestore-cache.<你的帳號>.workers.dev`）：
   - 將該網址填入 GitHub Repository Secrets 的 `FIREBASE_CACHE_BASE_URL`。
   - GitHub Actions 會在下次同步時自動寫入 `docs/firebase-config.json`（僅含 `firestoreCacheBaseUrl` 與 `firestoreCacheBucketSec`，無任何敏感金鑰）。
