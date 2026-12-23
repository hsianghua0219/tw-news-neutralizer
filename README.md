<div align="center">

# 臺灣觀聞摘錄 T.O.N.E.R.

**Taiwan Observe News Excerpt Record**

*據事直書・兼聽則明・循跡溯源*

一套以 AI 驅動的臺灣新聞多源彙整與去情緒化閱讀系統。<br/>
透過自動化篩選、跨媒體事件聚類、語意去重與多方觀點整理，降低資訊重複與情緒渲染，建立可追溯的公共新聞紀錄。

<sub>Automated Taiwan News Aggregation · Multi-source Perspectives · Traceable Archive</sub>

<p>
  <a href="https://hsianghua0219.github.io/tw-news-neutralizer/"><strong>閱讀網站 ↗</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/hsianghua0219/tw-news-neutralizer"><strong>GitHub Repository</strong></a>
</p>

<p>
  <img src="https://img.shields.io/github/actions/workflow/status/hsianghua0219/tw-news-neutralizer/news_pipeline.yml?label=pipeline" alt="Workflow"/>
  <img src="https://img.shields.io/github/last-commit/hsianghua0219/tw-news-neutralizer" alt="Last Commit"/>
  <img src="https://img.shields.io/github/repo-size/hsianghua0219/tw-news-neutralizer" alt="Repo Size"/>
  <img src="https://img.shields.io/github/issues/hsianghua0219/tw-news-neutralizer" alt="Issues"/>
  <img src="https://img.shields.io/github/stars/hsianghua0219/tw-news-neutralizer" alt="Stars"/>
  <img src="https://img.shields.io/github/forks/hsianghua0219/tw-news-neutralizer" alt="Forks"/>
</p>

<p>
  <img src="https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white" alt="Python 3.11"/>
  <img src="https://img.shields.io/badge/AI-Gemini%20%2F%20Gemma-4285F4?logo=google&logoColor=white" alt="Google AI"/>
  <img src="https://img.shields.io/badge/Automation-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white" alt="GitHub Actions"/>
  <img src="https://img.shields.io/badge/Database-Firestore-FFCA28?logo=firebase&logoColor=black" alt="Firestore"/>
  <img src="https://img.shields.io/badge/Hosting-GitHub%20Pages-222222?logo=github&logoColor=white" alt="GitHub Pages"/>
  <img src="https://img.shields.io/badge/PWA-Supported-5A0FC8?logo=pwa&logoColor=white" alt="PWA"/>
  <img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT License"/>
</p>

</div>

---

## 專案介紹

新聞資訊往往分散於不同媒體，報導角度、標題措辭與脈絡完整度各有差異。**臺灣觀聞摘錄**透過自動化管線，將分散的線索整理成具備事件脈絡、來源依據與多方觀點的閱讀內容。

本專案以減少主觀選題干預為設計方向，但不宣稱 AI 能完全消除偏見或保證絕對客觀。專案現已將公版系統核心與各地區套件（`profiles/zh-tw`、`profiles/zh-hk`、`profiles/en-us`、`profiles/global`）完全分離，同時完整保留「臺灣觀聞摘錄 T.O.N.E.R.」線上版本與品牌識別。

### 核心理念

| 原則 | 說明 |
| :--- | :--- |
| **據事直書** | 減少煽情修辭，回歸事實、數據與事件脈絡。 |
| **兼聽則明** | 整理不同利害關係人的實際立場，不預設正反結論。 |
| **循跡溯源** | 保留原始報導、發布時間與來源連結。 |
| **持續追蹤** | 記錄事件後續進展，避免新聞只留下片段資訊。 |

---

## 功能特色

<details>
<summary><strong>新聞整理與閱讀</strong></summary>

- 整合臺灣主要媒體 RSS 與新聞搜尋來源。
- AI 多階段篩選與事件分類。
- 跨媒體事件聚類及語意二次去重。
- 多來源交叉比對與相關報導補充。
- 依實際資料整理多方觀點及事件脈絡。

</details>

<details>
<summary><strong>事件追蹤與公共議題</strong></summary>

- 新事件建立獨立導讀或長文正刊。
- 既有事件出現新進展時追加時間軸紀錄。
- 重大階段轉折建立新篇章並串聯前篇。
- 公共必要性評估與長期議題追蹤。
- 每日 24 小時新聞焦點摘要。

</details>

<details>
<summary><strong>閱讀器與 PWA</strong></summary>

- 新聞、公共議題、歷史時間軸及專案資訊四分頁。
- 政策、民生、社會、政治、科技、國際六大分類。
- 明暗閱讀主題、字體風格及字級調整。
- 手機主畫面安裝與靜態頁面離線支援。
- 全臺七日天氣預報與公開災防示警資訊。

</details>

---

## 系統架構

採用**三分支滾動歸檔**與 **GitHub Pages 整合發布**架構，將主程式、當日即時資料與歷史按日單檔分離管理，並以 Cloud Firestore 作為僅限工作流存取的推送失敗暫存救援備援。

```mermaid
flowchart LR
    A["新聞 RSS / 搜尋來源"] --> B["Python 自動化管線"]
    B <--> C["Gemini / Gemma AI"]
    B --> D["pages_publisher（當日資料）"]
    B -. 換日 / 推送失敗暫存救援 .-> F["Cloud Firestore（僅限工作流 OAuth2）"]
    D -->|跨日無父重置| E["archive_data（按日單檔歸檔）"]
    M["main（主程式與純前端）"] --> P["靜態整合 _site"]
    D --> P
    E --> P
    P --> H["GitHub Pages / PWA"]
```

- **`main` 分支**：後端管線程式碼、提示詞、安全規則與純前端靜態資源。
- **`pages_publisher` 分支**：僅存放當日即時資料（導讀、正刊、議題、狀態），跨日時將前日正刊精簡整合進歸檔分支並以無父提交重置。
- **`archive_data` 分支**：按日整合為單一檔案（`editions/YY/MM/DD/latest.json`）與長期議題追蹤庫。
- **運作節奏**：後端管線於日間至夜間（臺灣時間 06:25～23:25）避開正點每小時自動執行一次（避開午夜至清晨 00:00～06:00），RSS 抓取時間窗自動以「本次時間減去上次時間 ＋ 5 分鐘，上限 1 小時」動態計算，並整合三分支成純靜態站點部署至 GitHub Pages；前端全程僅同源讀取 JSON，不連接任何資料庫端點。

### 技術選型與分工

| 類別 | 技術／來源 | 主要用途 |
| :--- | :--- | :--- |
| **後端** | Python 3.11 | 新聞收集、篩選、去重、編寫與三分支整合 |
| **AI** | Google Gemini / Gemma | 事件判讀、語意分析及內容整理 |
| **自動化** | GitHub Actions | 定時排程、三分支推送與 GitHub Pages 部署 |
| **推送救援備援** | Cloud Firestore（僅工作流） | Git 推送失敗時暫存待補推套件，由工作流 Service Account OAuth2 專責存取 |
| **前端** | HTML5 / CSS3 / Vanilla JS | 純同源靜態閱讀器與 PWA |
| **託管** | GitHub Pages | 靜態網站發布與歷史資料展示 |
| **氣象／災防** | Open-Meteo API · NCDR 公開資料 | 全臺七日預報與急難示警資訊 |
| **新聞來源** | PTS、CNA、Rti、E-info、上下游、Google News | 公開 RSS 訂閱與熱度對照 |

---

## 資料安全與隱私

- **零客戶端資料庫連線**：Cloud Firestore 安全規則一律 `allow read, write: if false;`，前端不包含任何 Firebase SDK、Web API Key 或設定檔。
- **工作流最小權限存取**：Firestore 僅允許 GitHub Actions 透過 `FIREBASE_SERVICE_ACCOUNT_JSON`（Google OAuth2 服務帳號權杖）於推送失敗救援或相容備援模式存取。
- **無會員機制**：不設帳號註冊、登入或追蹤分析。
- **本機偏好設定**：閱讀主題、字體與字級僅保存在使用者瀏覽器。

完整安全規格見 [security_spec.md](./security_spec.md)。

---

## 本地自建與公版異地部署（Bring Your Own Key）
（老實說目前只搭了框架出來，部署/復刻能不能跑通我沒測，歡迎有興趣的朋友跑通了再推完善的檔案上來）
除了官方「臺灣觀聞摘錄（T.O.N.E.R.）」線上版之外，整個專案（主程式、公版提示詞 [`prompts/`](./prompts/) 與純靜態閱讀器 [`docs/`](./docs/)）已全面公版化，地區設定皆透過 [`profiles/`](./profiles/) 獨立封裝：

- [`profiles/zh-tw/`](./profiles/zh-tw/)：臺灣線上版專屬套件（含 `site.config.json`、臺灣媒體註冊表、臺灣專屬提示詞及品牌前端覆寫與 PWA 圖示）。
- [`profiles/zh-hk/`](./profiles/zh-hk/)：香港版範例套件（「香江觀聞摘錄」，使用公版提示詞與香港 RSS／氣象／封面設定）。
- [`profiles/en-us/`](./profiles/en-us/)：美國全英文範例套件（`U.S. News Excerpt Observer`，使用全英文提示詞、美國公共媒體 RSS 與時區）。
- [`profiles/global/`](./profiles/global/)：跨區域無國別限制全英文公版範本。

### 1. 本地一鍵初始化與啟動（不影響主線 `docs/`）

```bash
# 一鍵建立 .env 並選擇要使用的地區套件（例如 zh-tw / zh-hk / en-us / global）
python3 local_run.py --init --profile en-us
```

或手動複製 `.env.example` 為 `.env`，填入 `GEMINI_API_KEY` 與 `SITE_PROFILE`（本地執行預設輸出至 `.local_site/`，不會污染 Git 追蹤的 `docs/`）：

```bash
# 啟動預設設定（臺灣線上版套件）執行一輪收集並開啟本地預覽 http://127.0.0.1:8080/
python3 local_run.py

# 套用香港或美國英文套件執行測試抓取（不消耗 AI 額度）
python3 local_run.py --profile zh-hk --dry-run --once
python3 local_run.py --profile en-us --dry-run --once

# 套用指定套件執行完整收集並啟動本地預覽伺服器
python3 local_run.py --profile zh-hk

# 每 60 分鐘自動收集並持續提供本地預覽
python3 local_run.py --profile en-us --loop 60

# 僅啟動靜態閱讀器預覽（不執行後端收集）
python3 local_run.py --profile zh-tw --serve-only --port 8080
```

### 2. 異地復刻一鍵雲端部署（GitHub Actions + Pages）

Fork 或套用本儲存庫後無需修改任何程式碼或工作流 YAML：

1. 至 **Settings → Pages** 將來源設為 **GitHub Actions**。
2. 至 **Settings → Secrets and variables → Actions** 新增 Secret：`GEMINI_API_KEY`。
3. 如需切換地區版本，新增 Repository Variable：`SITE_PROFILE`（例如 `zh-hk`、`en-us` 或 `global`；留空則預設 `zh-tw`）或 `SITE_CONFIG`。
4. 至 **Actions → Balanced News Pipeline & Pages Deploy** 手動執行一次（首次可選 `init-branches` 或直接 `full`），工作流會自動初始化 `pages_publisher` 與 `archive_data` 兩個資料分支並發布至 GitHub Pages。

---

## 專案揭露

### AI 生成聲明

- 本站新聞導讀、摘要、正刊、立場整理、分類與議題觀察，均由自動化 AI 管線生成或改寫，**沒有人工逐篇審稿**。
- AI 可能產生資訊遺漏、語意偏差、誤分類或脈絡不完整等問題；重要資訊請回到原始報導及主管機關公告核對。
- 本站內容不應作為法律、醫療、投資或重大公共決策的唯一依據。

### 新聞來源與著作權

原始新聞文字、圖片、商標及相關內容均歸原媒體與權利人所有。本專案以結構化整理、摘要及原始連結呈現，不以鏡像複製全文為目的。

### 服務限制

系統依賴第三方 API、雲端服務及免費或低成本配額，可能因外部服務異常、模型限流或資料來源中斷而延遲更新。

---

## 授權與品牌權利

### 程式碼授權

本儲存庫的程式碼及明確納入授權範圍的技術成果採用 **MIT License**，允許自由使用、複製、修改、散布及商業利用，惟須保留原始著作權聲明與授權條款（詳見 `LICENSE`）。

### 品牌與視覺識別保留

MIT License **不包含**以下品牌資產，相關權利仍由原權利人保留：

- 「臺灣觀聞摘錄」及「T.O.N.E.R.」名稱。
- 專案 Logo、App 圖標及品牌視覺設計。
- 官方網站身分及其他可識別本專案的品牌素材。

程式碼開源不代表取得品牌使用權、官方授權或與原專案的從屬關係。第三方套件、字型、新聞內容及外部素材依各自授權與使用條款規範；品牌排除項目及相關說明另見 `NOTICE`。

---

<div align="center">

**臺灣觀聞摘錄 T.O.N.E.R.**<br/>
<sub>據事直書・兼聽則明・循跡溯源</sub>

</div>
