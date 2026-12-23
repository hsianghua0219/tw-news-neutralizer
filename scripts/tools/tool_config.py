"""
站點模組化設定載入器、`.env` 解析器與前端公開設定白名單匯出工具。

職責：
- 載入本地 `.env`（不依賴第三方套件、不覆寫既有系統環境變數）。
- 讀取預設 `site.config.json` 並依 `SITE_CONFIG` 或 `--config` 深層合併自訂地區設定。
- 提供後端各模組一致存取時區、地區語境、RSS 來源、搜尋地區碼、24 小時摘要關鍵字與媒體註冊表覆寫的介面。
- 以嚴格白名單匯出安全無密鑰的 `docs/site.config.json` 供前端靜態閱讀器動態讀取。
"""
from __future__ import annotations

from copy import deepcopy
import json
import os
from pathlib import Path
import threading
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SITE_CONFIG_PATH = REPO_ROOT / "site.config.json"
DEFAULT_TIMEZONE_NAME = "Asia/Taipei"

_BUILTIN_DEFAULT_CONFIG: dict[str, Any] = {
    "version": 1,
    "brand": {
        "name": "臺灣觀聞摘錄",
        "short_name": "觀聞摘錄",
        "english_name": "T.O.N.E.R.",
        "tagline": "TW-ObjNews-Extractor-and-Rewriter",
        "description": "無情緒化改寫與多方觀點平權新聞摘錄",
        "kicker": "客觀摘要 · 多源對照 · 雙邊立場",
        "share_suffix": "臺灣觀聞摘錄",
        "show_mascot_logo": True,
        "pipeline_steps": [
            "RSS / Bing 檢索",
            "篩選去重",
            "AI 整理",
            "三分支即時與歸檔",
            "GitHub Pages 整合",
            "前端閱讀器",
        ],
        "credits": [
            {"name": "Bing / Google News RSS", "role": "新聞線索檢索", "url": "https://www.bing.com/", "anchorTarget": ""},
            {"name": "Gemini API", "role": "摘要與觀點整理", "url": "https://ai.google.dev/", "anchorTarget": ""},
            {"name": "GitHub Actions / Pages", "role": "三分支自動歸檔與靜態託管", "url": "https://docs.github.com/pages", "anchorTarget": ""},
            {"name": "Open-Meteo · NCDR", "role": "全臺七日氣象與公共災防示警", "url": "https://open-meteo.com/", "anchorTarget": ""},
            {"name": "Noto Fonts", "role": "繁體中文襯線與無襯線排版", "url": "https://fonts.google.com/noto", "anchorTarget": ""},
            {"name": "各公開新聞媒體", "role": "跳轉至下方原始媒體 RSS 清單", "url": "#about-media-rss-section", "anchorTarget": "about-media-rss-section"},
        ],
    },
    "region": {
        "id": "tw",
        "name": "台灣",
        "short_name": "台",
        "timezone": DEFAULT_TIMEZONE_NAME,
        "locale": "zh-TW",
        "language": "繁體中文",
        "relevance_required": True,
        "public_interest_scope": "具公共影響之台灣時事（政經法規、政策預算、公安司法、民生權益、科技產業、具體研究發表／食藥署／健保／疾管署公告、重大國際或跨圈層議題）",
        "institution_examples": "食藥署、健保、疾管署、衛福部、立法院、行政院、國健署",
        "external_impact_examples": "點名台灣或台廠關稅／出口管制／軍售、台海安全、邦交協議、國人重大死傷撤僑外交處置",
        "non_relevant_examples": "純他國內政選舉政爭罷工治安司法災難意外；弱關聯套語（外媒轉譯、例行關注慰問無台人傷亡、網友熱議、泛論全球）；外企純財報股價產品裁員併購",
        "social_forum_examples": "改寫微博／小紅書／Dcard／PTT／Threads 熱議、網搜爆料",
        "editorial_standards": "BBC／公視／Constructive Journalism 原則",
        "hard_news_keywords": [
            "台鐵", "高鐵", "捷運", "桃機", "衛福部", "食藥署", "疾管署", "健保署", "國健署",
        ],
        "dedup_stop_words": [
            "台灣", "臺灣", "台北", "新北", "目前", "相關", "宣布", "強調", "討論",
            "問題", "方案", "調查", "影響", "時間", "消息", "原因", "內容", "中心",
            "小時", "上午", "下午", "晚間", "清晨", "可能", "引發", "關注", "進行",
            "提出", "認為", "要求", "呼籲", "預計", "正式", "持續", "擴大",
        ],
        "search": {
            "bing_mkt": "zh-TW",
            "bing_setlang": "zh-Hant",
            "google_hl": "zh-TW",
            "google_gl": "TW",
            "google_ceid": "TW:zh-Hant",
            "accept_language": "zh-TW,zh;q=0.9,en-US;q=0.8",
            "fallback_bing_source": "Bing新聞",
            "fallback_google_source": "Google新聞",
        },
        "summary_24h": {
            "round1_queries": [
                "{region_name} 今日新聞 熱門話題 {date_label}",
                "{region_name} 網路輿論風向 熱門議題",
                "PTT Threads 熱門討論",
            ],
            "fallback_queries": [
                "{region_name} 重點新聞 今日焦點",
                "立法院 行政院 民生 今日",
            ],
            "incremental_queries": [
                "{region_name} 最新焦點新聞 {date_label}",
                "{region_name} 重大政策 民生",
            ],
        },
    },
    "prompts": {
        "profile": "taiwan",
        "dir": "prompts",
        "files": {},
    },
    "sources": {
        "publishers_file": "docs/publishers.json",
        "health_specialty_ids": ["edh", "heho", "top1health", "careonline", "uho", "commonhealth"],
        "feeds": [],
        "publishers": [],
        "aggregators": [],
    },
    "frontend": {
        "github_repo": "yuhow00/TW-ObjNews-Extractor-and-Rewriter",
        "weather": {
            "enabled": True,
            "region_label": "全臺綜合",
            "source_label": "Open-Meteo",
            "empty_message": "暫時無法取得全臺七日氣象資料。",
            "cache_key": "toner_open_meteo_tw_7d_v1",
            "locations": [
                {"name": "台北", "lat": 25.0330, "lon": 121.5654},
                {"name": "台中", "lat": 24.1477, "lon": 120.6736},
                {"name": "高雄", "lat": 22.6273, "lon": 120.3014},
                {"name": "花蓮", "lat": 23.9872, "lon": 121.6016},
            ],
        },
        "alerts": {
            "enabled": True,
            "title": "急難快報",
            "source_name": "NCDR",
            "csv_url": "https://alerts.ncdr.nat.gov.tw/DownLoadActiveAlertCSV.ashx",
            "error_hint": "請確認網路連線或 NCDR 伺服器允許跨來源讀取（CORS）。",
        },
        "covers": {
            "replace_default_presets": False,
        },
    },
}

_PROMPT_FILENAMES: dict[str, str] = {
    "pre_triage": "pre_triage.md",
    "scout": "scout.md",
    "editor": "editor.md",
    "topic": "topic.md",
    "summary_round1": "summary_round1.md",
    "summary_round2": "summary_round2.md",
    "summary_incremental": "summary_incremental.md",
}

_GENERIC_DEFAULTS: dict[str, Any] = {
    "profile": "generic",
    "dir": "prompts/generic",
    "public_interest_scope": (
        "public-interest affairs (government policy, budgets, legislation, public safety, justice, "
        "economy and livelihood, technology and industry, scientific research, official agency notices, "
        "and major international or cross-domain developments)"
    ),
    "institution_examples": "ministries, legislature or parliament, courts, central bank, regulators, public health and transit authorities",
    "external_impact_examples": (
        "tariffs, export controls, or supply-chain shocks affecting local firms or residents, "
        "cross-border agreements, or major overseas incidents impacting local nationals"
    ),
    "non_relevant_examples": (
        "unrelated foreign domestic trivia, unverified social rumors, weak generic commentary, "
        "or routine corporate PR and earnings promos"
    ),
    "social_forum_examples": "rewritten social-forum chatter, crowd-sourced rumors, or unverified viral posts",
    "editorial_standards": (
        "international public-broadcasting editorial standards and Constructive Journalism principles "
        "(public interest, accuracy, balance, and factual context)"
    ),
    "hard_news_keywords": [
        "government", "parliament", "congress", "court", "central bank", "ministry", "regulator",
        "政府", "議會", "國會", "法院", "央行", "財政", "衛生部門", "交通部門", "機場", "地鐵",
    ],
    "dedup_stop_words": [
        "the", "and", "for", "with", "that", "this", "from", "said", "says", "after", "over", "into",
        "目前", "相關", "宣布", "強調", "討論", "問題", "方案", "調查", "影響",
        "時間", "消息", "原因", "內容", "中心", "小時", "上午", "下午", "晚間",
        "清晨", "可能", "引發", "關注", "進行", "提出", "認為", "要求", "呼籲",
        "預計", "正式", "持續", "擴大",
    ],
    "summary_24h": {
        "round1_queries": [
            "{region_name} top news today {date_label}",
            "{region_name} public policy economy news",
            "{region_name} major developments",
        ],
        "fallback_queries": [
            "{region_name} breaking news headlines",
            "{region_name} policy society today",
        ],
        "incremental_queries": [
            "{region_name} latest news updates {date_label}",
            "{region_name} policy economy updates",
        ],
    },
    "scout_sample_json": (
        '[{"match_existing":false,"action":"new","fp":"1211_public_transit_budget",'
        '"primary_id":"N1","duplicate_ids":["N2"],"category":"Policy","tag":"Transit",'
        '"title":"Transport Authority Submits Rail Expansion Budget for Legislative Review",'
        '"digest":"The transport ministry submitted an annual rail and bus network budget bill for parliamentary review, prompting debate over funding and timelines.",'
        '"region_relevant":true,"region_link":"Public transit budget bill","promote_to_edition":false,"search_keywords":[]}]'
    ),
}

_config_lock = threading.Lock()
_cached_key: tuple[str, int] | None = None
_cached_config: dict[str, Any] | None = None
_env_loaded_paths: set[str] = set()


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    """遞迴合併字典；串列與純量以覆寫端為主。"""
    merged = deepcopy(base)
    for key, val in override.items():
        if isinstance(val, dict) and isinstance(merged.get(key), dict):
            merged[key] = _deep_merge(merged[key], val)
        else:
            merged[key] = deepcopy(val)
    return merged


def _strip_env_quotes(raw_val: str) -> str:
    val = raw_val.strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
        inner = val[1:-1]
        if val[0] == '"':
            inner = inner.replace("\\n", "\n").replace('\\"', '"')
        return inner
    return val


def load_local_env(dotenv_path: str | Path | None = None, *, override: bool = False) -> dict[str, str]:
    """
    載入本地 `.env` 檔案至 `os.environ`（純標準函式庫實作，無需 python-dotenv）。

    預設僅填入尚未定義（或為空字串）的環境變數，不會覆蓋外部傳入設定。
    """
    target = Path(dotenv_path) if dotenv_path else (REPO_ROOT / ".env")
    if not target.is_absolute():
        target = (REPO_ROOT / target).resolve()
    else:
        target = target.resolve()

    if not target.is_file():
        return {}

    loaded: dict[str, str] = {}
    for raw_line in target.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        key, raw_val = line.split("=", 1)
        clean_key = key.strip()
        if not clean_key:
            continue
        clean_val = _strip_env_quotes(raw_val)
        loaded[clean_key] = clean_val
        if override or not (os.environ.get(clean_key) or "").strip():
            os.environ[clean_key] = clean_val

    _env_loaded_paths.add(str(target))
    return loaded


def resolve_site_config_path(config_path: str | Path | None = None) -> Path:
    """解析生效中的站點設定檔路徑（優先參數 -> `SITE_CONFIG` 環境變數 -> 根目錄 `site.config.json`）。"""
    load_local_env()
    raw = str(config_path or os.environ.get("SITE_CONFIG") or "").strip()
    if raw:
        p = Path(raw)
        return p if p.is_absolute() else (REPO_ROOT / p).resolve()
    return DEFAULT_SITE_CONFIG_PATH.resolve()


def _read_json_dict(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"站點設定檔格式必須為 JSON 物件：{path}")
    return data


def get_site_config(config_path: str | Path | None = None) -> dict[str, Any]:
    """讀取並快取生效中的站點設定（內建預設 -> `site.config.json` -> 自訂覆寫檔）。"""
    global _cached_key, _cached_config

    target = resolve_site_config_path(config_path)
    mtime_ns = target.stat().st_mtime_ns if target.is_file() else -1
    cache_key = (str(target), mtime_ns)

    with _config_lock:
        if _cached_config is not None and _cached_key == cache_key:
            return deepcopy(_cached_config)

        merged = deepcopy(_BUILTIN_DEFAULT_CONFIG)
        base_json: dict[str, Any] = {}
        if DEFAULT_SITE_CONFIG_PATH.is_file():
            base_json = _read_json_dict(DEFAULT_SITE_CONFIG_PATH)
            merged = _deep_merge(merged, base_json)

        custom_json: dict[str, Any] = {}
        if target != DEFAULT_SITE_CONFIG_PATH.resolve():
            if not target.is_file():
                raise FileNotFoundError(f"找不到指定的站點設定檔：{target}")
            custom_json = _read_json_dict(target)
            merged = _deep_merge(merged, custom_json)

        effective_override = custom_json if custom_json else base_json
        region_id = str((merged.get("region") or {}).get("id") or "tw").strip().lower()
        explicit_prompts = (
            effective_override.get("prompts")
            if isinstance(effective_override.get("prompts"), dict)
            else {}
        )
        explicit_region = (
            effective_override.get("region")
            if isinstance(effective_override.get("region"), dict)
            else {}
        )

        # 非台灣站點（例如香港或全球公版）若未顯式覆寫 prompts 或台灣例詞欄位，自動切換至公版提示詞與無地域偏見預設
        if region_id != "tw":
            merged.setdefault("prompts", {})
            if not str(explicit_prompts.get("dir") or "").strip():
                merged["prompts"]["dir"] = _GENERIC_DEFAULTS["dir"]
            if not str(explicit_prompts.get("profile") or "").strip():
                merged["prompts"]["profile"] = _GENERIC_DEFAULTS["profile"]

            merged.setdefault("region", {})
            for rkey in (
                "public_interest_scope",
                "institution_examples",
                "external_impact_examples",
                "non_relevant_examples",
                "social_forum_examples",
                "editorial_standards",
                "hard_news_keywords",
                "dedup_stop_words",
                "summary_24h",
            ):
                if rkey not in explicit_region or not explicit_region.get(rkey):
                    merged["region"][rkey] = deepcopy(_GENERIC_DEFAULTS[rkey])
        else:
            prompts_dir = str((merged.get("prompts") or {}).get("dir") or "prompts").strip()
            if prompts_dir != "prompts" and not str(explicit_prompts.get("profile") or "").strip():
                merged.setdefault("prompts", {})["profile"] = _GENERIC_DEFAULTS["profile"]

        active_profile = str((merged.get("prompts") or {}).get("profile") or "").strip().lower()
        if active_profile == "generic":
            merged.setdefault("region", {})
            for rkey in ("social_forum_examples", "editorial_standards"):
                if rkey not in explicit_region or not explicit_region.get(rkey):
                    merged["region"][rkey] = _GENERIC_DEFAULTS[rkey]

        _cached_key = cache_key
        _cached_config = merged
        return deepcopy(merged)


def reload_site_config(config_path: str | Path | None = None) -> dict[str, Any]:
    """清除快取並重新載入站點設定（同時若指定 `config_path` 則同步更新執行期快取）。"""
    global _cached_key, _cached_config
    with _config_lock:
        _cached_key = None
        _cached_config = None
    return get_site_config(config_path=config_path)


def get_timezone_name(cfg: dict[str, Any] | None = None) -> str:
    data = cfg if isinstance(cfg, dict) else get_site_config()
    tz_name = str(((data.get("region") or {}).get("timezone")) or DEFAULT_TIMEZONE_NAME).strip()
    return tz_name or DEFAULT_TIMEZONE_NAME


def get_timezone(cfg: dict[str, Any] | None = None) -> ZoneInfo:
    tz_name = get_timezone_name(cfg)
    try:
        return ZoneInfo(tz_name)
    except Exception:
        return ZoneInfo(DEFAULT_TIMEZONE_NAME)


def get_region_context(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """回傳後端分類、搜尋語系、防漏詞表與提示詞模板所需的地區參數。"""
    data = cfg if isinstance(cfg, dict) else get_site_config()
    region = data.get("region") if isinstance(data.get("region"), dict) else {}
    search = region.get("search") if isinstance(region.get("search"), dict) else {}
    default_region = _BUILTIN_DEFAULT_CONFIG["region"]
    default_search = default_region["search"]

    region_name = str(region.get("name") or default_region["name"]).strip()
    region_short = str(region.get("short_name") or region_name[:1] or default_region["short_name"]).strip()
    stop_words = {
        str(w).strip().lower()
        for w in (region.get("dedup_stop_words") or default_region["dedup_stop_words"])
        if str(w).strip()
    }
    hard_news_keywords = [
        str(kw).strip()
        for kw in (region.get("hard_news_keywords") or default_region["hard_news_keywords"])
        if str(kw).strip()
    ]

    prompts_cfg = data.get("prompts") if isinstance(data.get("prompts"), dict) else {}
    prompts_dir = str(prompts_cfg.get("dir") or "prompts").strip()
    prompt_profile = str(prompts_cfg.get("profile") or ("generic" if prompts_dir != "prompts" else "taiwan")).strip().lower()
    if prompt_profile not in {"taiwan", "generic"}:
        prompt_profile = "generic" if prompts_dir != "prompts" else "taiwan"
    relevance_required = bool(region.get("relevance_required", True))
    social_forum_examples = str(
        region.get("social_forum_examples")
        or (
            _GENERIC_DEFAULTS["social_forum_examples"]
            if prompt_profile == "generic"
            else default_region["social_forum_examples"]
        )
    ).strip()
    editorial_standards = str(
        region.get("editorial_standards")
        or (
            _GENERIC_DEFAULTS["editorial_standards"]
            if prompt_profile == "generic"
            else default_region["editorial_standards"]
        )
    ).strip()
    scout_sample_json = str(
        region.get("scout_sample_json") or _GENERIC_DEFAULTS["scout_sample_json"]
    ).strip()

    return {
        "region_id": str(region.get("id") or default_region["id"]).strip(),
        "region_name": region_name,
        "region_short": region_short,
        "timezone": get_timezone_name(data),
        "locale": str(region.get("locale") or default_region["locale"]).strip(),
        "language": str(region.get("language") or default_region["language"]).strip(),
        "relevance_required": relevance_required,
        "prompt_profile": prompt_profile,
        "prompts_dir": prompts_dir,
        "public_interest_scope": str(
            region.get("public_interest_scope") or default_region["public_interest_scope"]
        ).strip(),
        "institution_examples": str(
            region.get("institution_examples") or default_region["institution_examples"]
        ).strip(),
        "external_impact_examples": str(
            region.get("external_impact_examples") or default_region["external_impact_examples"]
        ).strip(),
        "non_relevant_examples": str(
            region.get("non_relevant_examples") or default_region["non_relevant_examples"]
        ).strip(),
        "social_forum_examples": social_forum_examples,
        "editorial_standards": editorial_standards,
        "scout_sample_json": scout_sample_json,
        "hard_news_keywords": hard_news_keywords,
        "dedup_stop_words": stop_words,
        "bing_mkt": str(search.get("bing_mkt") or default_search["bing_mkt"]).strip(),
        "bing_setlang": str(search.get("bing_setlang") or default_search["bing_setlang"]).strip(),
        "google_hl": str(search.get("google_hl") or default_search["google_hl"]).strip(),
        "google_gl": str(search.get("google_gl") or default_search["google_gl"]).strip(),
        "google_ceid": str(search.get("google_ceid") or default_search["google_ceid"]).strip(),
        "accept_language": str(search.get("accept_language") or default_search["accept_language"]).strip(),
        "fallback_bing_source": str(
            search.get("fallback_bing_source") or default_search["fallback_bing_source"]
        ).strip(),
        "fallback_google_source": str(
            search.get("fallback_google_source") or default_search["fallback_google_source"]
        ).strip(),
    }


def get_prompt_profile(cfg: dict[str, Any] | None = None) -> str:
    """回傳生效中的提示詞模式（`taiwan` 或 `generic`）。"""
    return str(get_region_context(cfg).get("prompt_profile") or "taiwan")


def get_prompt_file(role: str, cfg: dict[str, Any] | None = None) -> str:
    """
    依角色與生效站點設定解析提示詞檔案路徑（支援 `prompts.files.<role>` 覆寫或 `prompts.dir` 目錄）。
    預設台灣站點回傳 `prompts/<file>`；公版或其他地區站點回傳 `prompts/generic/<file>`。
    """
    data = cfg if isinstance(cfg, dict) else get_site_config()
    prompts_cfg = data.get("prompts") if isinstance(data.get("prompts"), dict) else {}
    files_map = prompts_cfg.get("files") if isinstance(prompts_cfg.get("files"), dict) else {}
    role_key = str(role or "").strip()
    custom_path = str(files_map.get(role_key) or "").strip()
    if custom_path:
        return custom_path
    prompts_dir = str(prompts_cfg.get("dir") or "prompts").strip().rstrip("/") or "prompts"
    filename = _PROMPT_FILENAMES.get(role_key, f"{role_key}.md")
    return f"{prompts_dir}/{filename}"


def build_google_news_site_rss(domain: str, cfg: dict[str, Any] | None = None) -> str:
    ctx = get_region_context(cfg)
    query = quote(f"site:{domain.strip()}")
    return (
        f"https://news.google.com/rss/search?q={query}"
        f"&hl={quote(ctx['google_hl'])}&gl={quote(ctx['google_gl'])}&ceid={ctx['google_ceid']}"
    )


def get_rss_feeds(cfg: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """將設定檔中的 `sources.feeds` 展開為 `tool_rss.fetch_recent_rss` 相容格式。"""
    data = cfg if isinstance(cfg, dict) else get_site_config()
    sources = data.get("sources") if isinstance(data.get("sources"), dict) else {}
    raw_feeds = sources.get("feeds")
    if not isinstance(raw_feeds, list):
        return []

    resolved: list[dict[str, Any]] = []
    for raw in raw_feeds:
        if not isinstance(raw, dict) or raw.get("enabled") is False:
            continue
        feed = deepcopy(raw)
        fallbacks: list[str] = []
        for fb in feed.get("fallback_urls") or []:
            if isinstance(fb, dict):
                dom = str(fb.get("google_news_site_domain") or fb.get("domain") or "").strip()
                if dom:
                    fallbacks.append(build_google_news_site_rss(dom, data))
            elif isinstance(fb, str) and fb.strip():
                fb_str = fb.strip()
                if fb_str.startswith("google_news_site:"):
                    dom = fb_str.split(":", 1)[1].strip()
                    if dom:
                        fallbacks.append(build_google_news_site_rss(dom, data))
                else:
                    fallbacks.append(fb_str)
        if fallbacks:
            feed["fallback_urls"] = fallbacks
        resolved.append(feed)
    return resolved


def get_publisher_overrides(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    data = cfg if isinstance(cfg, dict) else get_site_config()
    sources = data.get("sources") if isinstance(data.get("sources"), dict) else {}
    return {
        "publishers_file": str(sources.get("publishers_file") or "docs/publishers.json").strip(),
        "health_specialty_ids": {
            str(x).strip().lower()
            for x in (sources.get("health_specialty_ids") or [])
            if str(x).strip()
        },
        "publishers": [dict(x) for x in (sources.get("publishers") or []) if isinstance(x, dict)],
        "aggregators": [dict(x) for x in (sources.get("aggregators") or []) if isinstance(x, dict)],
    }


def get_summary_24h_queries(date_label: str, cfg: dict[str, Any] | None = None) -> dict[str, list[str]]:
    data = cfg if isinstance(cfg, dict) else get_site_config()
    region = data.get("region") if isinstance(data.get("region"), dict) else {}
    ctx = get_region_context(data)
    raw_s24 = region.get("summary_24h") if isinstance(region.get("summary_24h"), dict) else {}
    default_s24 = _BUILTIN_DEFAULT_CONFIG["region"]["summary_24h"]

    def _expand(key: str) -> list[str]:
        templates = raw_s24.get(key) if isinstance(raw_s24.get(key), list) and raw_s24.get(key) else default_s24[key]
        out: list[str] = []
        for tpl in templates:
            text = (
                str(tpl or "")
                .replace("{date_label}", date_label)
                .replace("{region_name}", ctx["region_name"])
                .replace("{region_short}", ctx["region_short"])
                .strip()
            )
            if text:
                out.append(text)
        return out

    return {
        "round1": _expand("round1_queries"),
        "fallback": _expand("fallback_queries"),
        "incremental": _expand("incremental_queries"),
    }


def get_prompt_template_vars(cfg: dict[str, Any] | None = None) -> dict[str, str]:
    """回傳系統提示詞模板替換所需的地區語境與公版變數。"""
    ctx = get_region_context(cfg)
    if ctx.get("prompt_profile") == "taiwan":
        if ctx["relevance_required"]:
            region_relevance_rule = (
                f"僅①主體發生於{ctx['region_name']}或由{ctx['region_name']}機構主導／承受後果"
                f"②海外但直接具體衝擊{ctx['region_name']}（{ctx['external_impact_examples']}）為 true；"
                f"其餘（{ctx['non_relevant_examples']}）皆 false。"
            )
            scope_label = ctx["region_name"]
        else:
            region_relevance_rule = (
                "本站採跨區域／公共議題導向，不設單一地區限制：凡具明確公共價值、政策產業影響或重大國際事件皆設 true；"
                f"僅純無公共意義娛樂花邊或{ctx['non_relevant_examples']}設 false。"
            )
            scope_label = ctx["region_name"] if ctx["region_id"] not in {"global", "world", "template"} else "跨區域"
    else:
        if ctx["relevance_required"]:
            region_relevance_rule = (
                f"true ONLY if (1) the event occurs in {ctx['region_name']} or is led/borne by {ctx['region_name']} institutions, "
                f"OR (2) an overseas event with direct concrete impact on {ctx['region_name']} ({ctx['external_impact_examples']}); "
                f"false for {ctx['non_relevant_examples']}."
            )
            scope_label = ctx["region_name"]
        else:
            region_relevance_rule = (
                "Global/topic mode (no single-country restriction): true for events with clear public impact, "
                "policy/economic/tech significance, or major international developments; "
                f"false ONLY for trivial gossip or {ctx['non_relevant_examples']}."
            )
            scope_label = ctx["region_name"] if ctx["region_id"] not in {"global", "world", "template"} else "Global"

    return {
        "REGION_NAME": ctx["region_name"],
        "REGION_SHORT": ctx["region_short"],
        "REGION_LOCALE": ctx["locale"],
        "REGION_LANG": ctx["language"],
        "REGION_SCOPE_LABEL": scope_label,
        "REGION_PUBLIC_SCOPE": ctx["public_interest_scope"],
        "REGION_INSTITUTION_EXAMPLES": ctx["institution_examples"],
        "REGION_EXTERNAL_IMPACT_EXAMPLES": ctx["external_impact_examples"],
        "REGION_NON_RELEVANT_EXAMPLES": ctx["non_relevant_examples"],
        "REGION_SOCIAL_FORUM_EXAMPLES": ctx["social_forum_examples"],
        "REGION_EDITORIAL_STANDARDS": ctx["editorial_standards"],
        "REGION_RELEVANCE_RULE": region_relevance_rule,
        "REGION_SCOUT_SAMPLE_JSON": ctx["scout_sample_json"],
    }


def render_prompt_template(template_text: str, extra_vars: dict[str, str] | None = None, cfg: dict[str, Any] | None = None) -> str:
    """安全套用 `{{KEY}}`（及已知的 `{KEY}`）地區模板變數，保留其餘未定義佔位符不動。"""
    text = str(template_text or "")
    mapping = get_prompt_template_vars(cfg)
    if extra_vars:
        for k, v in extra_vars.items():
            mapping[str(k)] = str(v)
    for key, val in mapping.items():
        text = text.replace(f"{{{{{key}}}}}", val)
        text = text.replace(f"{{{key}}}", val)
    return text


def build_public_site_config(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """
    以嚴格白名單產出可安全公開給前端閱讀器讀取的 `site.config.json` 內容。
    絕不包含任何環境變數名稱、API 金鑰、後端憑證或私有參數。
    """
    data = cfg if isinstance(cfg, dict) else get_site_config()
    brand = deepcopy(data.get("brand") or {})
    region = data.get("region") if isinstance(data.get("region"), dict) else {}
    frontend = deepcopy(data.get("frontend") or {})
    sources = data.get("sources") if isinstance(data.get("sources"), dict) else {}

    public_sources: dict[str, Any] = {}
    if isinstance(sources.get("publishers"), list) and sources.get("publishers"):
        public_sources["publishers"] = [
            {
                k: v
                for k, v in p.items()
                if k in {"id", "display_name", "short_name", "is_core_rss", "tag", "home_url", "rss_url", "domains", "aliases"}
            }
            for p in sources["publishers"]
            if isinstance(p, dict) and p.get("id")
        ]
        if isinstance(sources.get("feeds"), list) and sources.get("feeds"):
            public_sources["feeds"] = [
                {
                    k: v
                    for k, v in f.items()
                    if k in {"source", "url", "urls", "is_aggregator"}
                }
                for f in sources["feeds"]
                if isinstance(f, dict) and f.get("enabled") is not False and f.get("source")
            ]
    if isinstance(sources.get("aggregators"), list) and sources.get("aggregators"):
        public_sources["aggregators"] = [
            {
                k: v
                for k, v in a.items()
                if k in {"id", "display_name", "short_name", "domains", "aliases"}
            }
            for a in sources["aggregators"]
            if isinstance(a, dict) and a.get("id")
        ]

    payload: dict[str, Any] = {
        "version": int(data.get("version") or 1),
        "brand": brand,
        "region": {
            "id": str(region.get("id") or "tw"),
            "name": str(region.get("name") or "台灣"),
            "short_name": str(region.get("short_name") or "台"),
            "timezone": get_timezone_name(data),
            "locale": str(region.get("locale") or "zh-TW"),
            "language": str(region.get("language") or "繁體中文"),
        },
        "frontend": frontend,
    }
    if public_sources:
        payload["sources"] = public_sources
    return payload


def export_public_site_config(docs_dir: str | Path = "docs", config_path: str | Path | None = None) -> Path:
    """將安全白名單後的公開站點設定寫入 `<docs_dir>/site.config.json`。"""
    cfg = get_site_config(config_path=config_path) if config_path else get_site_config()
    public_payload = build_public_site_config(cfg)
    raw_dir = Path(docs_dir)
    docs_root = raw_dir if raw_dir.is_absolute() else (REPO_ROOT / raw_dir)
    docs_root.mkdir(parents=True, exist_ok=True)
    out_path = docs_root / "site.config.json"
    out_path.write_text(json.dumps(public_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return out_path
