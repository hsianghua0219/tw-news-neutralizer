# Cloudflare Worker 純推送補充快取部署指南

本架構採「**GitHub 每日兩次靜態歸檔為主力 ＋ Cloudflare KV 純推送補充快取**」：
- **GitHub Pages 靜態歸檔**：每日約 **11:45** 與 **19:15**（台北時間）自 Firestore 拉回一次，寫入 `pages_publisher` 作為前端主力顯示。
- **Cloudflare Worker（`cloudflare/worker.js`）**：僅在兩次歸檔間隔之間補充最新暫存文章、議題與 24 小時焦點；**完全不連線 Firestore，也不存放任何 Firebase 憑證**。
- **工作流主動推送**：由 GitHub Actions 工作流呼叫 `POST /internal/push`（Bearer Token 驗證）將異動寫入 Cloudflare Workers KV（`TONER_CACHE`）。
- **Miss 不回源策略**：若任何文章或目錄尚未被推送或快取遺漏，Worker 直接回傳 `404`，不額外檢查也不連線 Firestore；前端直接靜默隱藏該筆，留待每日兩次 GitHub 靜態歸檔統一顯示。

## 兩層 TTL 設定
- **短快取（10–15 分鐘）**：`/api/manifest`（目錄索引、24 小時焦點 `systemStatus`、`syncMeta`）。
- **長快取（瀏覽器 24 小時 / Cloudflare 7 天 `immutable`）**：`/api/article/:id?v=...`、`/api/topic/:id?v=...`。

## 部署步驟

1. 進入 `cloudflare/` 目錄並登入 Wrangler：
   ```bash
   cd cloudflare
   npx wrangler login
   ```

2. 建立 Cloudflare Workers KV 命名空間並取得 `id`：
   ```bash
   npx wrangler kv namespace create TONER_CACHE
   ```
   將指令輸出的 `id` 貼入 `cloudflare/wrangler.toml` 的 `[[kv_namespaces]]` 區塊中取代 `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`。

3. 產生一組高強度隨機推送密鑰並寫入 Cloudflare Secret（切勿明碼寫入 GitHub）：
   ```bash
   # 例如先產生隨機 token（Linux/macOS）：openssl rand -hex 32
   npx wrangler secret put CLOUDFLARE_PUSH_TOKEN
   ```

4. 確認 `wrangler.toml` 內的 `ALLOWED_ORIGINS` 包含你的前端網域（例如 `https://hsianghua0219.github.io`），接著部署：
   ```bash
   npx wrangler deploy
   ```

5. 到 GitHub Repository Settings → Secrets and variables → Actions 新增兩個機密：
   - `FIREBASE_CACHE_BASE_URL`：你的 Worker 網址（例如 `https://toner-firestore-cache.<你的帳號>.workers.dev`）
   - `CLOUDFLARE_PUSH_TOKEN`：與第 3 步設定相同的推送密鑰

之後工作流會在每次跑完 Pipeline 以及每日兩次（11:45／19:15）歸檔完成後，自動增量推送並更新目錄（已歸檔項目不主動刪除，改由 KV 時限自動失效），並自動將 `FIREBASE_CACHE_BASE_URL` 寫入 `docs/firebase-config.json`。
