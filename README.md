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

本專案以減少主觀選題干預為設計方向，但不宣稱 AI 能完全消除偏見或保證絕對客觀。目前仍處於自洽運作的獨立站點階段，尚未公版化。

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

採用**雙分支**與**雙層儲存**架構，將自動化處理、即時閱讀與歷史歸檔分離管理。

```mermaid
flowchart LR
    A["新聞 RSS / 搜尋來源"] --> B["Python 自動化管線"]
    B <--> C["Gemini / Gemma AI"]
    B --> D["Cloud Firestore"]
    D --> E["即時閱讀器"]
    D --> F["每日歸檔同步"]
    F --> G["GitHub 歷史資料"]
    E --> H["GitHub Pages / PWA"]
    G --> H
```

- **`main` 分支**：程式碼、提示詞、安全規則與前端原始碼。
- **`pages_publisher` 分支**：網站發布、長文正刊與歷史歸檔。
- **運作節奏**：後端管線預設每 20 分鐘（非整點 `:07`／`:27`／`:47`）自動執行一次，單次抓取近 25 分鐘 RSS；長文正刊及歷史資料每日歸檔同步。

### 技術選型與分工

| 類別 | 技術／來源 | 主要用途 |
| :--- | :--- | :--- |
| **後端** | Python 3.11 | 新聞收集、篩選、去重、編寫與發布 |
| **AI** | Google Gemini / Gemma | 事件判讀、語意分析及內容整理 |
| **自動化** | GitHub Actions | 定時排程執行與雙分支自動發布 |
| **資料庫** | Cloud Firestore | 即時新聞、焦點摘要、議題與系統狀態 |
| **前端** | HTML5 / CSS3 / Vanilla JS | 原生 ES Modules 閱讀器與 PWA，免框架與打包工具 |
| **託管** | GitHub Pages | 靜態網站發布與歷史資料展示 |
| **快取** | Cloudflare Workers（選用） | Firestore CDN 邊緣快取代理 |
| **氣象／災防** | Open-Meteo API · NCDR 公開資料 | 全臺七日預報與急難示警資訊 |
| **新聞來源** | PTS、CNA、Rti、E-info、上下游、Google News | 公開 RSS 訂閱與熱度對照 |

---

## 資料安全與隱私

- **唯讀公開存取**：前端僅能讀取明確開放的集合與欄位。
- **禁止客戶端寫入**：新增、修改及刪除一律由後端服務執行。
- **Default Deny**：未明確授權的資料路徑一律拒絕存取。
- **查詢與鍵值限制**：限制公開查詢筆數及文件識別碼格式。
- **無會員機制**：不設帳號註冊、登入或追蹤分析。
- **本機偏好設定**：閱讀主題、字體與字級僅保存在使用者瀏覽器。

完整安全規格見 [security_spec.md](./security_spec.md)。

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
