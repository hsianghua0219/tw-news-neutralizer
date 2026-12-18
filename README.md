# 臺灣觀聞摘錄（T.O.N.E.R.）— `tw-news-neutralizer`

> **Taiwan Observe News Excerpt Record｜據事直書・兼聽則明・循跡溯源**
>
> 全自動、無人運營的台灣新聞去情緒化與多源平衡彙整引擎。透過多階段 AI 分流、跨媒體事件聚類、語意二次去重與編輯準則過濾，平等並陳各方立場，以 **Cloud Firestore** 承載即時內容，並每日透過 **GitHub Actions** 兩階段提交將長文正刊歸檔至不可竄改的 Git 歷史。
>
> *Automated, zero-human Taiwan news neutralizer & balanced public archive with immutable Git history.*

![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/Hosting-GitHub%20Pages-222222?logo=github&logoColor=white)
![Firebase Firestore](https://img.shields.io/badge/Database-Cloud%20Firestore-FFCA28?logo=firebase&logoColor=black)
![Google GenAI](https://img.shields.io/badge/AI-Gemini%20%2F%20Gemma%204-4285F4?logo=google&logoColor=white)
![PWA](https://img.shields.io/badge/Web-Vanilla%20JS%20PWA-5A0FC8?logo=pwa&logoColor=white)

---

## 目錄

- [專案簡介與編輯理念](#專案簡介與編輯理念)
- [核心特色](#核心特色)
- [系統架構與資料流](#系統架構與資料流)
- [自動化管線流程](#自動化管線流程)
- [AI 模型調度與降級策略](#ai-模型調度與降級策略)
- [前端閱讀器與 PWA](#前端閱讀器與-pwa)
- [資料儲存與資安設計](#資料儲存與資安設計)
- [專案目錄結構](#專案目錄結構)
- [開源工具、免費服務與資料來源](#開源工具免費服務與資料來源)
- [環境變數與 GitHub Secrets](#環境變數與-github-secrets)
- [排程、部署與本地指令](#排程部署與本地指令)
- [揭露事項、免責聲明與隱私說明](#揭露事項免責聲明與隱私說明)
- [授權與貢獻](#授權與貢獻)

---

## 專案簡介與編輯理念

本專案以「**無偏自動彙編**」為目標，嘗試在極低成本、全免費／低配額工具鏈上，建立一個可長期運作、無管理員主觀選題介入的公共新聞閱讀器與歷史記憶庫。

管線內的提示詞（`prompts/`）與編輯規則參考 **BBC 編輯準則**、**公視製播準則**與 **Constructive Journalism（建設性新聞）** 框架，聚焦四大原則：

| 原則 | 說明 |
| :--- | :--- |
| **據事直書** | 摒除煽情標題、問嘆號與情緒修辭，平實記載可查證事實、數據與制度脈絡。 |
| **兼聽則明** | 以結構化觀點陣列 `[{ actor, points }]` 具名並陳利害關係人立場，不硬湊正反、不預設結論。 |
| **循跡溯源** | 每篇文章嚴格記錄 `published_at` 與原始出處，並區分「整合採納」與「相關新聞」連結。 |
| **無偏自動彙編** | 全流程由 GitHub Actions 定時排程執行，無人介入改稿；已歸檔正刊僅限後續實質進展以時間軸追加註記。 |

---

## 核心特色

- **雙層去重與跨媒體聚類**：結合 URL 正規化（移除追蹤參數）、垃圾／樂透開獎規則過濾、Gemma 4 標題預篩、事件指紋（`MMDD_主體_錨點`）三路決策，以及 24 小時內語意二次去重裁決。
- **Google 新聞熱度對照加權**：將 Google 新聞台灣焦點榜單獨立抓取排名，對既有源頭媒體新聞進行熱度加權，僅於未覆蓋時作為候補線索補入。
- **三路事件生命週期管理**：
  - `new`：建立全新導讀（`digest`）或長文正刊（`edition`）。
  - `append_update`：同事件出現新數據、新裁決或新回應時，於既有正刊末尾追加【後續進展】時間軸註記，不覆蓋主文。
  - `new_stage`：重大跨階段轉折時開立新正刊，並以 `previous_edition` 串聯前篇脈絡。
- **雙輪 24 小時焦點摘要**：透過兩顆 Gemma 4 模型交替審查當日新聞充足度（最多兩輪，不足時自動補搜關鍵字並強制收斂終稿），僅存於 Firestore 供進站看板即時瀏覽，不回寫 Git 倉儲。
- **長線公共議題追蹤**：以候選權重池跨輪累積（政治類權重乘以 `0.5` 抑制口水新聞佔比），並設有 **Public Necessity Gate（公共必要性閘門）**，每日最多產出 1 個值得長期追蹤的公共議題，附帶建設性延伸思考（`reflection`）。
- **零寫入風險的靜態前端與 PWA**：前端完全為原生 HTML/CSS/ES Modules，免建置工具、可安裝為手機主畫面 PWA，且支援 **Cloudflare CDN REST 快取代理** 與 **Firebase Web SDK** 雙軌讀取。

---

## 系統架構與資料流

專案採用 **雙分支分離**（程式碼分支 `main`／部署與歸檔分支 `pages_publisher`）與 **雙層儲存**（Cloud Firestore 即時資料庫 + GitHub 定期歸檔）架構：

```mermaid
flowchart LR
    subgraph Sources["外部公開資料源"]
        RSS["台灣主要媒體 RSS<br/>(公視/中央社/央廣/環資/上下游)"]
        GNews["Google News 台灣焦點<br/>(熱度榜單對照)"]
        Search["Bing / Google News RSS<br/>(關鍵字雙引擎線索)"]
        OpenData["Open-Meteo 氣象 API<br/>NCDR 示警公開 CSV"]
    end

    subgraph Actions["GitHub Actions (main 分支 / 每 2 小時)"]
        Pipe["Python 3.11 管線<br/>triage → dedup → edition → topic → summary_24h"]
        AI["Google GenAI SDK<br/>(Gemini / Gemma 4 輪替與降級)"]
        Sync["sync_github.py<br/>兩階段歸檔同步 (每日一次)"]
        Pipe <--> AI
    end

    subgraph Storage["雙層儲存"]
        FS[("Cloud Firestore<br/>(即時文章 / 議題 / 狀態 / 內部鎖與快取)")]
        GH[("GitHub pages_publisher 分支<br/>(長文正刊 / 議題庫 / 診斷日誌 / 前端靜態檔)")]
    end

    subgraph Client["前端閱讀器 (GitHub Pages / PWA)"]
        CF["可選 Cloudflare Worker<br/>CDN REST 快取層"]
        Web["臺灣觀聞摘錄 PWA<br/>(docs/index.html + sw.js)"]
    end

    RSS --> Pipe
    GNews --> Pipe
    Search --> Pipe
    Pipe -- "Service Account OAuth2" --> FS
    FS -- "--prepare" --> Sync
    Sync -- "push 成功後 --finalize" --> GH
    FS -- "公開唯讀 (rules 限流)" --> CF
    CF --> Web
    FS -. "預設直連 SDK" .-> Web
    GH --> Web
    OpenData -- "瀏覽器端直接讀取" --> Web
```

### 為什麼這樣設計？

- **`main` 分支保持乾淨**：透過 `.gitignore` 排除 `docs/articles/`、`docs/editions/`、`docs/topics.json`、`docs/system_status.json`、`output/` 等運行產物，僅追蹤程式碼、提示詞、規則與前端原始碼。
- **`pages_publisher` 分支專職託管與歷史歸檔**：保存前端靜態檔與每日歸檔的長文正刊 JSON（`digest` 選讀不歸檔 GitHub，逾期自動自 Firestore 清理以控制容量與提交頻率）。
- **前端修改即時上線**：推送 `docs/**` 至 `main` 時，工作流程會略過 Python 管線，直接同步前端檔案與公開設定至 `pages_publisher`。

---

## 自動化管線流程

主控入口為 `scripts/pipeline/main.py`，標準 `--full` 流程依序執行下列階段：

1. **抓取與歷史對照（`tool_rss.py` + `triage.py`）**
   - 依優先序抓取預設 RSS 來源（支援 `requests` 與 `curl_cffi` Chrome 指紋備援通道、Reader 通道及 fallback URLs）。
   - 自 `pages_publisher` 種子與 Firestore 載入既有指紋與已發正規化 URL，排除重複連結。
   - 以 `tool_filter.py` 移除追蹤參數（`utm_*`、`fbclid`、`gclid` 等）與純廣告／樂透開獎雜訊。
   - 單獨解析 **Google 新聞台灣焦點** 榜單，依排名計算熱度分數（`1.0 ~ 20.0`）加權既有源頭條目，或補入未覆蓋的新鮮熱點。

2. **標題級預篩（`triage.py` + `prompts/pre_triage.md`）**
   - 以 **Gemma 4（31B / 26B 輪替）**、`thinking_level="MINIMAL"` 每批 15 則執行 KEEP / DROP 預篩，降低下游模型 Token 耗用；遇載入失敗採 Fail-Open 保底保留。

3. **Scout 初篩、聚類與分流（`triage.py` + `prompts/scout.md`）**
   - 分批送入 **Gemini 3.1 Flash Lite** 進行事件聚類、指紋命名（`MMDD_主體_錨點`）、六大分類（國際、科技、民生、社會、政策、政治）、2–4 字短標籤、導讀摘要，並判斷是否升級為長文正刊（`promote_to_edition`）。
   - 比對既有指紋後執行三路決策：命中 `digest` 略過、命中 `edition` 且無進展略過、有新進展走 `append_update`、跨階段轉折走 `new_stage`。

4. **語意二次去重與雙引擎線索補全（`triage.py` + `tool_web.py`）**
   - 維護 72 小時 TTL 的 `dedup_state`（存於 Firestore `stage_cache`），於同批及 24 小時歷史窗口內針對疑似重複事件群組交由 Gemma 4 進行語意裁決（`merge` / `keep_separate`），防止跨切角重複報導。
   - 依 `search_keywords` 查詢 **Bing News RSS** 與 **Google News RSS**，補齊相關新聞連結、對照線索與交叉視角；必要時可啟用 `--enable-fulltext`（透過選用套件 `trafilatura` 擷取正文摘錄）。
   - 若 RSS 無附圖，嘗試擷取目標網頁前 64KB HTML 的 `og:image` / `twitter:image`。

5. **正刊編寫與進展追加（`edition.py` + `prompts/editor.md`）**
   - 單輪依配額挑選高權重正刊候選，將素材標記為 `[ID: main]`、`[ID: supp_1..N]`。
   - 依據模型回傳的 `used_ref_ids` **嚴格回篩**實際採納與相關連結，防止未採用來源誤掛標籤；長文內文上限為 750 字。
   - 支援 `new`、`new_stage`（帶入前篇脈絡）、`append_update`（若判定無實質新進展則安全跳過）。

6. **發布寫入與重要性計分（`publish.py`）**
   - 計算文章基礎重要性權重（媒體廣度、交叉印證、追蹤延續性、多元立場深度與 Google 熱度加權）。
   - 有設定 Firestore Service Account 時，執行過程先透過 `sync_meta/pipeline_write_state` 上鎖（`writing` → `finally` 釋放為 `idle`），資料寫入 `articles`、`system_status/main` 與 `run_logs`。

7. **長線公共議題追蹤（`topic.py` + `prompts/topic.md`）**
   - 將事件與正刊累積至候選權重池（淘汰逾 7 日且權重 `< 3.0` 項目，最多保留 150 筆）。
   - 受每日一次節流閘門控管（可用 `--force-topic` 覆寫），通過 **公共必要性閘門** 後才新增或更新 `topics` 集合。

8. **24 小時新聞摘要（`summary_24h.py` + `prompts/summary_round1.md` / `summary_round2.md`）**
   - 以台北當日日期組合固定關鍵字搜尋 Bing News RSS（無結果時自動改用 Google News RSS 補檢），嚴格過濾僅保留當日報導。
   - 第 1 棒 Gemma 評估充足度，充足即輸出終稿；不足時回傳 `interim_context` 與 1–3 組新關鍵字，交由第 2 棒補搜並強制收斂終稿。
   - 結果僅寫入 Firestore `system_status/main.ai_summary_24h`，**明確排除於 GitHub 歸檔之外**。

9. **每日一次兩階段歸檔同步（`sync_github.py`）**
   - `--prepare`：確認 `pipeline_write_state` 非寫入中、無重複 `sync_state` 鎖且今日尚未同步（或傳入 `--force`），自 Firestore 讀出 `content_type == "edition"` 的長文正刊（排除 `digest` 與已合併指紋）、`topics`、`system_status`（排除 `ai_summary_24h` 與 `intro_dashboard`）、`topic_pool` 與 `run_logs`，嚴格依文件自身日期寫回 `docs/` 與 `output/`。
   - `--finalize`：Git push 成功後寫入 `last_github_sync_at` / `last_github_sync_date`，標記已同步並清理逾期待留天數的舊暫存文件（保留 `dedup_state`）。
   - `--abort`：推送失敗時僅解除 `sync_state` 鎖，保留原同步時間供下次重試。

---

## AI 模型調度與降級策略

所有模型呼叫統一經由 `scripts/tools/tool_ai.py` 封裝，採 **404 / 429 快速轉移備援**、**503 指數退避重試（3 / 6 / 12 / 20 秒）**，並為 `gemini-4-*` 自動移除不支援的取樣參數、為 `gemini-3-flash-preview` 自動切換 `v1beta` 端點。

| 管線階段 | 預設／輪替模型 | 提示詞檔案 | 備註 |
| :--- | :--- | :--- | :--- |
| 標題級預篩 | `gemma-4-31b-it` ⇄ `gemma-4-26b-a4b-it` | `prompts/pre_triage.md` | 輪替無重試等待，`thinking_level="MINIMAL"` |
| Scout 初篩與聚類 | `gemini-3.1-flash-lite` | `prompts/scout.md` | 輸出 JSON Array，`temperature=0.1` |
| 語意二次去重 | `gemma-4-31b-it` ⇄ `gemma-4-26b-a4b-it` | 內建系統指令 | 單輪最多裁決 15 組疑似重複對 |
| Editor 正刊編寫 | `gemini-3.5-flash-lite` → `gemini-3.6-flash` → `gemini-3-flash-preview` | `prompts/editor.md` | 依候補序輪替，`temperature=0.2` |
| 長線議題追蹤 | `gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.6-flash` | `prompts/topic.md` | 每日最多 1 次，`temperature=0.15` |
| 24 小時焦點摘要 | 第 1 棒 `gemma-4-31b-it` → 第 2 棒 `gemma-4-26b-a4b-it` | `prompts/summary_round1.md`<br/>`prompts/summary_round2.md` | 最多兩輪，強制收斂終稿 |
| **全域總備援鏈** | `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` | — | 所有階段鏈路末尾自動銜接 |

> API Key 優先順序：初篩／議題／摘要優先讀取 `GEMINI_KEY_SCOUT`，正刊編輯優先讀取 `GEMINI_KEY_WRITER`，皆未設定時回退共用 `GEMINI_API_KEY`。

---

## 前端閱讀器與 PWA

前端位於 `docs/`，採用無框架、零打包的現代原生 Web 技術（HTML5 + CSS Variables + ES Modules）：

- **進站首頁看板（Intro Dashboard）**
  - **急難快報**：前端直接解析公開 NCDR 示警 CSV，支援類別篩選、關鍵字搜尋與顯示已過期切換。
  - **全臺七日天氣概況**：前端整合 Open-Meteo 臺北／臺中／高雄／花蓮四區七日預報，含 30 分鐘本地快取。
  - **即時焦點新聞**：讀取 Firestore `system_status/main.ai_summary_24h` 渲染導讀、要點與可展開完整彙整。
  - **重點關注**：自動挑選高權重的多源彙整報導。
- **四大閱讀分頁**：`新聞`（即時選讀與多源正刊）、`議題`（長線公共議題檔案）、`時間軸`（支援年／月／週／日四級距縮放）、`關於`（理念、技術流程、印務計量與 GitHub 儲存庫容量條、來源揭露）。
- **六大門類篩選**：全部、政策、民生、社會、政治、科技、國際。
- **個人化閱讀設定**：明亮紙本／深色夜讀主題、字體風格（典雅襯線／混合／現代無襯線）、四段字級（`A−` / `A` / `A+` / `A++`）。
- **PWA 離線與安裝支援**：`manifest.webmanifest`（短名稱「觀聞摘錄」）與 Service Worker（`sw.js`，`toner-shell-v2`），靜態殼檔案採網路優先並支援離線回退，新聞資料確保即時性。
- **CDN 快取相容層**：若配置 `firestoreCacheBaseUrl`（如 Cloudflare Worker 代理），優先透過標準 HTTP GET 與版本 token（`?v=...`、`cb=...`）進行可邊緣快取讀取，失敗時無縫退回 Firebase Web SDK。

---

## 資料儲存與資安設計

完整安全規格見 [`security_spec.md`](./security_spec.md)，資料結構定義見 [`firebase-blueprint.json`](./firebase-blueprint.json)，規則檔案見 [`firestore.rules`](./firestore.rules)。

### Firestore 集合權限與留存政策

| 集合路徑 | 客戶端權限 | 寫入來源 | GitHub 歸檔 | 說明 |
| :--- | :--- | :--- | :--- | :--- |
| `/articles/{articleId}` | 公開 `get`、`list`（`limit <= 300`） | 僅 Service Account | 僅 `edition` | 近期選讀與正刊；`digest` 逾期直接清理，不入 Git |
| `/topics/{topicId}` | 公開 `get`、`list`（`limit <= 200`） | 僅 Service Account | 是 | 長線追蹤公共議題（最多 150 筆） |
| `/system_status/main` | 僅單檔 `get`（禁止 `list`） | 僅 Service Account | 部分排除 | 系統計量與狀態；`ai_summary_24h` 與 `intro_dashboard` 僅存 Firestore |
| `/sync_meta/{metaKey}` | 公開 `get`、`list`（`limit <= 100`） | 僅 Service Account | 否 | 寫入鎖（`pipeline_write_state`）、同步鎖（`sync_state`）與同步時間戳 |
| `/topic_pool/{itemId}` | **完全禁止** | 僅 Service Account | 是（`output/`） | 議題候選權重池 |
| `/run_logs/{logId}` | **完全禁止** | 僅 Service Account | 是（`output/`） | 執行診斷日誌與 Token 用量 |
| `/stage_cache/{cacheKey}` | **完全禁止** | 僅 Service Account | 否 | 階段間暫存分塊與 72 小時去重狀態（`dedup_state`） |
| `/test/connection` | 僅單檔 `get` | 僅 Service Account | 否 | 前端 SDK 啟動連線探測文件 |

### 安全防護重點

- **Default Deny**：開頭以 `match /{document=**} { allow read, write: if false; }` 封鎖一切未列出集合與子集合。
- **Zero Client Write**：無論是否登入，所有客戶端 `create` / `update` / `delete` 一律拒絕。
- **ID 硬防護與查詢限流**：所有 `get` 檢核 `^[a-zA-Z0-9_\-]{1,128}$` 防止異常長鍵值攻擊，所有 `list` 強制檢查 `request.query.limit` 上限。
- **安全測試套件**：`firestore.rules.test.ts` 提供針對 12 種惡意載荷（Dirty Dozen）的規則驗證案例。

---

## 專案目錄結構

```text
tw-news-neutralizer/
├── .github/workflows/
│   └── news_pipeline.yml        # GitHub Actions 排程、手動調度、前端即時同步與雙分支發布
├── prompts/                     # AI 系統提示詞（與程式碼解耦）
│   ├── pre_triage.md            # Gemma 4 標題級 KEEP/DROP 預篩
│   ├── scout.md                 # 初篩、聚類、指紋與路由規則
│   ├── editor.md                # 正刊平衡報導與 append_update 規範
│   ├── topic.md                 # 公共必要性閘門與長線議題追蹤
│   ├── summary_round1.md        # 24 小時摘要第 1 棒審查
│   └── summary_round2.md        # 24 小時摘要第 2 棒收斂定稿
├── scripts/
│   ├── pipeline/
│   │   ├── main.py              # CLI 主控入口
│   │   ├── triage.py            # RSS 收集、熱度加權、預篩、聚類與二次去重
│   │   ├── edition.py           # 正刊長文生成、新階段續寫與進展追加
│   │   ├── topic.py             # 候選權重池維護與議題研判
│   │   ├── summary_24h.py       # 雙輪 Gemma 24 小時摘要管線（僅寫 Firestore）
│   │   ├── publish.py           # 規範 JSON 建檔、重要性計分與狀態統計
│   │   └── sync_github.py       # Firestore → GitHub 兩階段歸檔與逾期待留清理
│   ├── tools/
│   │   ├── tool_ai.py           # Google GenAI SDK 封裝、輪替、降級與 JSON 解析
│   │   ├── tool_rss.py          # RSS/Atom 抓取（含 curl_cffi 通道）與外連圖抽取
│   │   ├── tool_web.py          # Bing/Google News RSS 搜尋、og:image 與選用正文摘錄
│   │   ├── tool_filter.py       # 純規則網址正規化、雜訊過濾與指紋相似度演算
│   │   ├── tool_firestore.py    # 無狀態 Firestore REST API v1 讀寫封裝
│   │   └── tool_storage.py      # 本地 JSON 讀寫與安全清理工具
│   └── tests/
│       └── test_dedup_and_perspectives.py  # 去重與多元觀點正規化單元測試
├── docs/                        # 前端靜態站點與 PWA（同步至 pages_publisher）
│   ├── index.html               # 閱讀器主頁、看板與聲明對話框
│   ├── manifest.webmanifest     # PWA 清單
│   ├── sw.js                    # Service Worker（離線殼快取）
│   ├── firebase-config.json     # 前端公開 Firebase 設定（由工作流程產生）
│   ├── intro_dashboard.json     # 進站看板預設結構
│   ├── assets/                  # CSS 樣式（tokens-layout / cards-reader / timeline）
│   └── js/                      # firebase-client / state-data / media-cover / views-render / interactions
├── firebase-blueprint.json      # Firestore 實體與集合綱要藍圖
├── firebase-applet-config.json  # 本地 Firebase 公開設定參照
├── firestore.rules              # Firestore 安全規則
├── firestore.rules.test.ts      # 安全規則驗證測試套件
├── security_spec.md             # 資安不變量與對抗向量規格
├── requirements.txt             # Python 依賴清單
└── .gitignore
```

---

## 開源工具、免費服務與資料來源

### Python 後端依賴

| 套件 | 用途 | 授權／備註 |
| :--- | :--- | :--- |
| [`google-genai`](https://pypi.org/project/google-genai/) `>=1.0.0` | 呼叫 Gemini / Gemma 4 模型 | Apache-2.0（官方 SDK） |
| [`google-auth`](https://pypi.org/project/google-auth/) `>=2.0.0` | Service Account OAuth2 存取憑證更新 | Apache-2.0 |
| [`pydantic`](https://pypi.org/project/pydantic/) `>=2.0.0` | 資料驗證與 SDK 相依 | MIT |
| [`requests`](https://pypi.org/project/requests/) `>=2.31.0` | HTTP 請求（RSS 與 Firestore REST API） | Apache-2.0 |
| [`curl_cffi`](https://pypi.org/project/curl_cffi/) | 模擬瀏覽器 TLS 指紋，提升部分媒體 RSS 抓取穩定度 | MIT |
| [`trafilatura`](https://pypi.org/project/trafilatura/)（選用） | `--enable-fulltext` 模式下進行網頁正文摘錄 | Apache-2.0（需另行安裝） |

### 前端與開發工具

- **原生 Web 技術（零建置相依）**：HTML5、CSS3 Custom Properties、Vanilla ES Modules、Web App Manifest、Service Worker。
- **Firebase Web Modular SDK v11.4.0**：自 Google 官方 CDN（`www.gstatic.com/firebasejs`）載入。
- **Google Fonts（Noto 字型家族）**：`Noto Serif TC` 與 `Noto Sans TC`（SIL Open Font License 1.1）。
- **`@firebase/rules-unit-testing`**：用於驗證 `firestore.rules`（見 `firestore.rules.test.ts`）。

### 免費／雲端基礎設施與公開 API

| 服務 | 用途 |
| :--- | :--- |
| **GitHub Actions** | 每 2 小時自動排程執行管線、手動調度與前端即時同步 |
| **GitHub Pages & REST API** | 靜態網站託管（`pages_publisher` 分支）與「關於」頁面儲存庫容量查詢 |
| **Google AI Studio / Gemini API** | 提供 Gemini 與 Gemma 4 模型免費／配額推論接口 |
| **Firebase Cloud Firestore** | 即時文章、24 小時摘要、議題庫、執行鎖與診斷日誌儲存 |
| **Cloudflare Workers（選用）** | 若設定 `FIREBASE_CACHE_BASE_URL`，可作為 Firestore REST 邊緣快取代理 |
| **Open-Meteo API** | 免金鑰全臺七日氣象預報資料（臺北、臺中、高雄、花蓮綜合彙整） |
| **NCDR 示警公開資料（CSV）** | 透過公開發布的 Google 試算表 CSV 提供急難快報 |
| **Bing News RSS / Google News RSS** | 關鍵字交叉線索搜尋與補充報導來源 |

### 預設新聞 RSS 媒體清單

> 依抓取優先序排列（定義於 `scripts/tools/tool_rss.py`）：

1. **公視新聞網（PTS）** — `https://news.pts.org.tw/xml/newsfeed.xml`（公共媒體）
2. **環境資訊中心（E-info）** — `https://e-info.org.tw/rss/eic.xml`（環境生態）
3. **上下游 News&Market** — `https://www.newsmarket.com.tw/feed/`（農業食安；附 Atom / site RSS 備援）
4. **中央廣播電臺（Rti）** — `https://www.rti.org.tw/rss`（公共廣播；附備援網址）
5. **中央通訊社（CNA）** — FeedBurner 分版 RSS（政治、國際、兩岸、生活健康、社會、地方、文化）
6. **Google 新聞台灣焦點** — 聚合熱度榜單對照（`is_aggregator: true`，用於排名加權與缺口補檢）

---

## 環境變數與 GitHub Secrets

於 GitHub 儲存庫的 **Settings → Secrets and variables → Actions** 中設定以下機密與參數：

| 名稱 | 必填 | 用途 |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | 條件必填 | 共用 Gemini / Gemma 4 API Key（若未分拆填寫下列專用 Key） |
| `GEMINI_KEY_SCOUT` | 選填 | 初篩、議題追蹤與 24 小時摘要專用 Key（可分散免費配額） |
| `GEMINI_KEY_WRITER` | 選填 | 正刊長文編輯專用 Key |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | 是（寫入時） | Firebase Service Account JSON（支援純 JSON 或 Base64 編碼），供後端管線寫入與讀取內部集合 |
| `FIREBASE_PROJECT_ID` | 是 | GCP / Firebase 專案 ID |
| `FIREBASE_DATABASE_ID` | 是 | 具名 Firestore 資料庫 ID（絕不硬寫預設值） |
| `FIREBASE_WEB_CONFIG_JSON` | 選填 | 前端公開 Web Config JSON（自動產出至 `docs/firebase-config.json`，嚴禁含 `private_key`） |
| `FIREBASE_WEB_API_KEY` | 選填 | 前端公開 Web API Key（亦會自動剔除誤填入的 Service Account JSON） |
| `FIREBASE_CACHE_BASE_URL` | 選填 | Cloudflare Worker / CDN REST 快取代理基底網址（留空則直連 Firebase SDK） |

> ⚠️ **安全提醒**：`docs/firebase-config.json` 僅會包含公開的 Web 識別設定；`FIREBASE_SERVICE_ACCOUNT_JSON` 僅存在於 GitHub Actions 執行環境中，絕不會寫入任何前端檔案或提交至 Git。

---

## 排程、部署與本地指令

### GitHub Actions 自動排程與手動觸發

- **定時排程**：`.github/workflows/news_pipeline.yml` 以 UTC `0 */2 * * *`（**每 2 小時**）執行一次 `full` 模式（預設 `hours=4`、`batch_size=20`、`max_integrate=3`、`max_editions=3`）。
- **前端即時同步**：推送至 `main` 分支且異動 `docs/**` 時，僅同步前端檔案與公開設定至 `pages_publisher`。
- **手動觸發（`workflow_dispatch`）**：支援以下輸入參數：
  - `mode`：`full` / `digest` / `neutralize` / `summary` / `dry-run`
  - `hours`：RSS 回溯時間窗（工作流程預設 `4`）
  - `batch_size`：每批候選篇數（工作流程預設 `20`）
  - `max_integrate`：第一階段最多處理批次數，`0` 為全數（工作流程預設 `3`）
  - `max_editions`：單輪最多產出正刊長文篇數（工作流程預設 `3`）
  - `force_github_sync`：忽略每日一次限制，立即歸檔回 GitHub
  - `clean_test_env`：執行前清理測試環境 `.json` 檔（**僅限測試用途**）

### 本地安裝與常用指令

```bash
# 安裝 Python 依賴（建議 Python 3.11+）
pip install -r requirements.txt

# 僅做本地 RSS 抓取與去重預覽（不呼叫 AI、不寫入雲端）
python scripts/pipeline/main.py --dry-run --hours 4

# 執行完整管線（需設定 Gemini 與 Firebase 環境變數）
python scripts/pipeline/main.py --full --hours 4 --batch-size 20 --max-integrate 3 --max-editions 3

# 單獨執行各階段
python scripts/pipeline/main.py --digest --hours 4
python scripts/pipeline/main.py --neutralize --max-editions 3
python scripts/pipeline/main.py --summary --dry-run

# 檢查每日歸檔同步狀態
python scripts/pipeline/sync_github.py --check

# 預覽可清理的測試 JSON 檔案
python scripts/pipeline/main.py --reset --dry-run
```

> 註：CLI 直接呼叫時，`main.py` 參數預設值為 `--hours 1`、`--batch-size 10`、`--max-integrate 6`、`--max-editions 6`；GitHub Actions 工作流程會明確帶入排程參數覆蓋之。

### 測試

```bash
# 執行去重、指紋配對與多元觀點正規化測試
python -m unittest scripts/tests/test_dedup_and_perspectives.py
```

Firestore 安全規則測試檔案為 `firestore.rules.test.ts`（需搭配 Firebase Emulator 與 `@firebase/rules-unit-testing` 執行）。

---

## 揭露事項、免責聲明與隱私說明

1. **AI 自動化生成與查證聲明**
   - 本站即時焦點摘要、事件導讀、正刊平衡報導草稿、立場整理、議題延伸觀察與分類標籤，皆由自動化管線搭配大型語言模型（Google Gemini / Gemma 4）協助生成與改寫，**無人工編輯逐篇審稿**。
   - 生成內容仍可能出現語意簡化、脈絡偏差、誤歸類、遺漏或時效落差，**請勿作為法律、醫療、投資或重大公共決策之唯一依據**。
   - 涉及司法判決、政府公告、統計數據與急難快報等關鍵資訊，概以原始媒體報導與主管機關官方文件為準，請點擊各篇「前往原始來源」核對原文。

2. **著作權與第三方內容歸屬**
   - 本專案所整理之新聞線索均取自公開 RSS 訂閱源與公開新聞搜尋索引，所有原始報導之文字、數據、商標與外連縮圖著作權均歸原媒體與著作權人所有。
   - 本站僅儲存經結構化摘要／多源重寫後的客觀資訊並保留原始超連結導回來源網站，不鏡像複製全文或託管原媒體圖片檔案。

3. **瀏覽器儲存與隱私聲明**
   - 本閱讀器**不設會員註冊、不蒐集個人資料、不植入第三方廣告追蹤碼或分析 Cookie**。
   - 前端僅於使用者本機使用：
     - `localStorage`：保存閱讀偏好（色彩主題、字體風格、字級）、近期文章快照與全臺七日天氣快取（30 分鐘 TTL）。
     - `sessionStorage`：短時間快取 `sync_meta` 以減少重複查詢 Firestore。
   - 由於網站以靜態託管於 GitHub Pages，並會連線至 Google Fonts、Firebase Firestore、Open-Meteo、NCDR 示警試算表及 GitHub REST API，連線過程中的標準 HTTP 請求（如 IP 位址）仍受各第三方平台自身隱私權政策規範。

4. **資料保存與配額限制**
   - 本專案完全依賴免費／低成本雲端配額運作；當外部 RSS 異常、API 觸發限流或模型全鏈路不可用時，可能出現短暫更新延遲、缺少圖片或摘要未產出。
   - 選讀摘要（`digest`）與 24 小時焦點摘要僅短期存放於 Cloud Firestore，不會永久留存；僅 `edition` 長文正刊、議題庫與執行日誌會每日歸檔至 `pages_publisher` 分支。

5. **安全與負責任揭露**
   - 公開網頁僅具有限度的唯讀權限，並無後台管理頁面或寫入接口。若您發現內容誤植、侵權疑慮、資安漏洞或安全規則問題，歡迎透過本儲存庫的 Issues 通報。

---

## 授權與貢獻

- **授權狀態**：本儲存庫目前**尚未指定開源授權條款（All Rights Reserved by default）**。若欲重用、修改或部署為公開服務，請先聯繫維護者確認授權方式；第三方開源套件、字型與新聞來源則各依其原授權與使用條款規範。
- **歡迎交流與改進**：若您對更佳的台灣公共新聞 RSS 來源、去情緒化提示詞優化、語意去重演算法或前端無障礙排版有建議，歡迎提交 Issue 或 Pull Request。
