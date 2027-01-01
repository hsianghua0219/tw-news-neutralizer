"""
站點模組化設定載入器、`.env` 解析器與前端公開設定白名單匯出工具。

職責：
- 載入本地 `.env`（不依賴第三方套件、不覆寫既有系統環境變數）。
- 內建純淨無地區偏見的公版基底設定，依 `SITE_CONFIG` / `SITE_PROFILE` / 預設 Profile 載入對應地區套件。
- 提供後端各模組一致存取時區、地區語境、RSS 來源、搜尋地區碼、24 小時摘要關鍵字與媒體註冊表覆寫的介面。
- 以嚴格白名單匯出安全無密鑰的 `site.config.json` 與 `publishers.json` 供前端靜態閱讀器動態讀取。
"""
from __future__ import annotations

from copy import deepcopy
import json
import os
from pathlib import Path
import shutil
import threading
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

REPO_ROOT = Path(__file__).resolve().parents[2]
PROFILES_DIR = REPO_ROOT / "profiles"
DEFAULT_PROFILE_NAME = "zh-tw"
DEFAULT_SITE_CONFIG_PATH = REPO_ROOT / "site.config.json"
DEFAULT_TIMEZONE_NAME = "UTC"

_BUILTIN_DEFAULT_CONFIG: dict[str, Any] = {
    "version": 1,
    "brand": {
        "name": "Public News Excerpt Reader",
        "short_name": "News Reader",
        "english_name": "O.N.E.R.",
        "tagline": "Open-ObjNews-Extractor-and-Rewriter",
        "description": "Multi-source, neutral, and traceable public-interest news digest.",
        "kicker": "Factual Context · Multi-Source Perspectives · Open Archive",
        "share_suffix": "Public News Excerpt Reader",
        "show_mascot_logo": False,
        "pipeline_steps": [
            "RSS / Search Ingestion",
            "Deduplication & Routing",
            "AI Neutralization",
            "Branch / Local Archive",
            "Static Reader",
        ],
        "credits": [
            {"name": "Bing / Google News RSS", "role": "Public news discovery", "url": "https://www.bing.com/", "anchorTarget": ""},
            {"name": "Gemini API", "role": "Neutral summarization & perspectives", "url": "https://ai.google.dev/", "anchorTarget": ""},
            {"name": "Open-Meteo", "role": "Optional regional weather forecast", "url": "https://open-meteo.com/", "anchorTarget": ""},
            {"name": "Public Newsrooms", "role": "Jump to configured RSS sources", "url": "#about-media-rss-section", "anchorTarget": "about-media-rss-section"},
        ],
    },
    "region": {
        "id": "global",
        "name": "Global",
        "short_name": "GLB",
        "timezone": DEFAULT_TIMEZONE_NAME,
        "locale": "en",
        "language": "English",
        "relevance_required": False,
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
            "government", "parliament", "congress", "court", "central bank", "ministry", "regulator", "safety",
        ],
        "dedup_stop_words": [
            "the", "and", "for", "with", "that", "this", "from", "said", "says", "after", "over", "into",
        ],
        "search": {
            "bing_mkt": "en-US",
            "bing_setlang": "en",
            "google_hl": "en-US",
            "google_gl": "US",
            "google_ceid": "US:en",
            "accept_language": "en-US,en;q=0.9",
            "fallback_bing_source": "Bing News",
            "fallback_google_source": "Google News",
        },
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
    },
    "prompts": {
        "profile": "generic",
        "dir": "prompts",
        "files": {},
    },
    "sources": {
        "publishers_file": "",
        "health_specialty_ids": [],
        "feeds": [],
        "publishers": [],
        "aggregators": [],
    },
    "frontend": {
        "github_repo": "",
        "shell_dir": "",
        "weather": {
            "enabled": False,
            "region_label": "",
            "source_label": "Open-Meteo",
            "empty_message": "Weather forecast data is temporarily unavailable.",
            "cache_key": "oner_open_meteo_7d_v1",
            "locations": [],
        },
        "alerts": {
            "enabled": False,
            "mode": "rss",
            "title": "Public Alerts",
            "source_name": "",
            "csv_url": "",
            "rss_url": "",
            "max_items": 20,
            "error_hint": "",
        },
        "covers": {
            "replace_default_presets": True,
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
    "comment_filter": "comment_filter.md",
}

_GENERIC_DEFAULTS: dict[str, Any] = {
    "profile": "generic",
    "dir": "prompts",
    "public_interest_scope": _BUILTIN_DEFAULT_CONFIG["region"]["public_interest_scope"],
    "institution_examples": _BUILTIN_DEFAULT_CONFIG["region"]["institution_examples"],
    "external_impact_examples": _BUILTIN_DEFAULT_CONFIG["region"]["external_impact_examples"],
    "non_relevant_examples": _BUILTIN_DEFAULT_CONFIG["region"]["non_relevant_examples"],
    "social_forum_examples": _BUILTIN_DEFAULT_CONFIG["region"]["social_forum_examples"],
    "editorial_standards": _BUILTIN_DEFAULT_CONFIG["region"]["editorial_standards"],
    "hard_news_keywords": list(_BUILTIN_DEFAULT_CONFIG["region"]["hard_news_keywords"]),
    "dedup_stop_words": list(_BUILTIN_DEFAULT_CONFIG["region"]["dedup_stop_words"]),
    "summary_24h": deepcopy(_BUILTIN_DEFAULT_CONFIG["region"]["summary_24h"]),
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


def list_available_profiles() -> list[str]:
    """列舉 `profiles/` 下所有包含 `site.config.json` 的設定套件名稱。"""
    if not PROFILES_DIR.is_dir():
        return []
    return sorted(
        d.name
        for d in PROFILES_DIR.iterdir()
        if d.is_dir() and (d / "site.config.json").is_file()
    )


def resolve_profile_config_path(profile_name: str) -> Path:
    """將套件名稱（如 `zh-tw`、`zh-hk`、`en-us`、`global`）解析為對應 `site.config.json` 路徑。"""
    clean = str(profile_name or "").strip()
    if not clean:
        raise ValueError("Profile 名稱不可為空")
    root = PROFILES_DIR.resolve()
    cand = (root / clean / "site.config.json").resolve()
    if not cand.is_relative_to(root):
        raise ValueError(f"非法 Profile 名稱：{clean}")
    if not cand.is_file():
        available = ", ".join(list_available_profiles()) or "(none)"
        raise FileNotFoundError(f"找不到站點設定套件 '{clean}'（可用：{available}）：{cand}")
    return cand


def _resolve_config_or_profile(raw_ref: str | Path) -> Path:
    raw = str(raw_ref or "").strip()
    p = Path(raw)
    if p.is_absolute():
        return p.resolve()
    if "/" not in raw and "\\" not in raw and not raw.endswith(".json"):
        prof_cand = PROFILES_DIR / raw / "site.config.json"
        if prof_cand.is_file():
            return prof_cand.resolve()
    repo_cand = (REPO_ROOT / p).resolve()
    if repo_cand.is_file():
        return repo_cand
    cwd_cand = p.resolve()
    if cwd_cand.is_file():
        return cwd_cand
    return repo_cand


def resolve_site_config_path(config_path: str | Path | None = None) -> Path:
    """
    解析生效中的站點設定檔路徑。
    優先順序：
    1. 明確傳入 `config_path`（支援路徑或 profile 名稱）
    2. `SITE_CONFIG` 環境變數（支援路徑或 profile 名稱）
    3. `SITE_PROFILE` 環境變數（對應 `profiles/<name>/site.config.json`）
    4. 根目錄 `site.config.json`（若存在且非純指標檔；若內容為 `{"profile":"..."}` 則轉指對應套件）
    5. 預設 `profiles/zh-tw/site.config.json`（完整保留線上臺灣版）
    """
    load_local_env()
    explicit = str(config_path or "").strip()
    if explicit:
        return _resolve_config_or_profile(explicit)

    env_cfg = str(os.environ.get("SITE_CONFIG") or "").strip()
    if env_cfg:
        return _resolve_config_or_profile(env_cfg)

    env_profile = str(os.environ.get("SITE_PROFILE") or "").strip()
    if env_profile:
        return resolve_profile_config_path(env_profile)

    if DEFAULT_SITE_CONFIG_PATH.is_file():
        try:
            root_data = json.loads(DEFAULT_SITE_CONFIG_PATH.read_text(encoding="utf-8"))
        except Exception:
            root_data = {}
        if isinstance(root_data, dict):
            ptr_profile = str(root_data.get("profile") or root_data.get("default_profile") or "").strip()
            if ptr_profile and not any(k in root_data for k in ("brand", "region", "sources")):
                return resolve_profile_config_path(ptr_profile)
        return DEFAULT_SITE_CONFIG_PATH.resolve()

    default_profile_path = PROFILES_DIR / DEFAULT_PROFILE_NAME / "site.config.json"
    if default_profile_path.is_file():
        return default_profile_path.resolve()
    return DEFAULT_SITE_CONFIG_PATH.resolve()


def _read_json_dict(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"站點設定檔格式必須為 JSON 物件：{path}")
    return data


def get_site_config(config_path: str | Path | None = None) -> dict[str, Any]:
    """
    讀取並快取生效中的站點設定（純淨公版內建基底 -> 指定站點設定檔）。
    確保自訂或異地設定檔絕不意外混入臺灣專屬 RSS、氣象座標或災防警報。
    """
    global _cached_key, _cached_config

    target = resolve_site_config_path(config_path)
    explicit_override = bool(
        str(config_path or "").strip()
        or str(os.environ.get("SITE_CONFIG") or "").strip()
        or str(os.environ.get("SITE_PROFILE") or "").strip()
    )
    mtime_ns = target.stat().st_mtime_ns if target.is_file() else -1
    cache_key = (str(target), mtime_ns)

    with _config_lock:
        if _cached_config is not None and _cached_key == cache_key:
            return deepcopy(_cached_config)

        merged = deepcopy(_BUILTIN_DEFAULT_CONFIG)
        selected_json: dict[str, Any] = {}
        if target.is_file():
            selected_json = _read_json_dict(target)
            merged = _deep_merge(merged, selected_json)
        elif explicit_override:
            raise FileNotFoundError(f"找不到指定的站點設定檔：{target}")

        region_id = str((merged.get("region") or {}).get("id") or "global").strip().lower()
        explicit_region = (
            selected_json.get("region")
            if isinstance(selected_json.get("region"), dict)
            else {}
        )
        if "relevance_required" not in explicit_region:
            merged.setdefault("region", {})["relevance_required"] = region_id != "global"
        explicit_prompts = (
            selected_json.get("prompts")
            if isinstance(selected_json.get("prompts"), dict)
            else {}
        )
        if region_id == "tw":
            if not str(explicit_prompts.get("profile") or "").strip():
                merged.setdefault("prompts", {})["profile"] = "taiwan"
            if not str(explicit_prompts.get("dir") or "").strip():
                tw_prompts = PROFILES_DIR / "zh-tw" / "prompts"
                merged.setdefault("prompts", {})["dir"] = (
                    "profiles/zh-tw/prompts" if tw_prompts.is_dir() else "prompts"
                )
        else:
            if not str(explicit_prompts.get("profile") or "").strip():
                merged.setdefault("prompts", {})["profile"] = "generic"
            if not str(explicit_prompts.get("dir") or "").strip():
                merged.setdefault("prompts", {})["dir"] = "prompts"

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

    region_id = str(region.get("id") or default_region["id"]).strip()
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
    default_profile = "taiwan" if region_id.lower() == "tw" else "generic"
    prompt_profile = str(prompts_cfg.get("profile") or default_profile).strip().lower()
    if prompt_profile not in {"taiwan", "generic"}:
        prompt_profile = default_profile

    relevance_required = bool(region.get("relevance_required", region_id.lower() != "global"))
    social_forum_examples = str(
        region.get("social_forum_examples") or _GENERIC_DEFAULTS["social_forum_examples"]
    ).strip()
    editorial_standards = str(
        region.get("editorial_standards") or _GENERIC_DEFAULTS["editorial_standards"]
    ).strip()
    scout_sample_json = str(
        region.get("scout_sample_json") or _GENERIC_DEFAULTS["scout_sample_json"]
    ).strip()

    return {
        "region_id": region_id,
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
    return str(get_region_context(cfg).get("prompt_profile") or "generic")


def get_prompt_file(role: str, cfg: dict[str, Any] | None = None) -> str:
    """
    依角色與生效站點設定解析提示詞檔案路徑（支援 `prompts.files.<role>` 覆寫或 `prompts.dir` 目錄）。
    預設臺灣站點回傳 `profiles/zh-tw/prompts/<file>`；公版與其他地區站點回傳根目錄 `prompts/<file>`。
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


def get_frontend_shell_dir(cfg: dict[str, Any] | None = None) -> Path | None:
    """若啟用中的站點設定指定了專屬前端覆寫目錄（例如 `profiles/zh-tw/frontend`），回傳其實體路徑。"""
    data = cfg if isinstance(cfg, dict) else get_site_config()
    frontend = data.get("frontend") if isinstance(data.get("frontend"), dict) else {}
    raw = str(frontend.get("shell_dir") or "").strip()
    if not raw:
        return None
    p = Path(raw)
    resolved = p if p.is_absolute() else (REPO_ROOT / p).resolve()
    return resolved if resolved.is_dir() else None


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
        "publishers_file": str(sources.get("publishers_file") or "").strip(),
        "health_specialty_ids": {
            str(x).strip().lower()
            for x in (sources.get("health_specialty_ids") or [])
            if str(x).strip()
        },
        "publishers": [dict(x) for x in (sources.get("publishers") or []) if isinstance(x, dict)],
        "aggregators": [dict(x) for x in (sources.get("aggregators") or []) if isinstance(x, dict)],
    }


def get_alerts_config(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """回傳正規化後的站點示警（CSV / RSS）設定。"""
    data = cfg if isinstance(cfg, dict) else get_site_config()
    frontend = data.get("frontend") if isinstance(data.get("frontend"), dict) else {}
    raw = frontend.get("alerts") if isinstance(frontend.get("alerts"), dict) else {}

    csv_url = str(raw.get("csv_url") or "").strip()
    rss_url = str(raw.get("rss_url") or "").strip()
    raw_mode = str(raw.get("mode") or "").strip().lower()
    if raw_mode in {"csv", "rss"}:
        mode = raw_mode
    elif rss_url and not csv_url:
        mode = "rss"
    elif csv_url and not rss_url:
        mode = "csv"
    else:
        mode = "rss"

    try:
        max_items = max(1, min(100, int(raw.get("max_items") or 20)))
    except (TypeError, ValueError):
        max_items = 20

    return {
        "enabled": bool(raw.get("enabled", False)),
        "mode": mode,
        "title": str(raw.get("title") or "Public Alerts").strip() or "Public Alerts",
        "source_name": str(raw.get("source_name") or "").strip(),
        "csv_url": csv_url,
        "rss_url": rss_url,
        "max_items": max_items,
        "error_hint": str(raw.get("error_hint") or "").strip(),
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
    raw_frontend = data.get("frontend") if isinstance(data.get("frontend"), dict) else {}
    frontend = {k: deepcopy(v) for k, v in raw_frontend.items() if k != "shell_dir"}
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
            "id": str(region.get("id") or "global"),
            "name": str(region.get("name") or "Global"),
            "short_name": str(region.get("short_name") or "GLB"),
            "timezone": get_timezone_name(data),
            "locale": str(region.get("locale") or "en"),
            "language": str(region.get("language") or "English"),
        },
        "frontend": frontend,
    }
    if public_sources:
        payload["sources"] = public_sources
    return payload


def export_public_site_config(docs_dir: str | Path = "docs", config_path: str | Path | None = None) -> Path:
    """將安全白名單後的公開站點設定與對應媒體註冊表寫入 `<docs_dir>/site.config.json` 與 `<docs_dir>/publishers.json`。"""
    cfg = get_site_config(config_path=config_path) if config_path else get_site_config()
    public_payload = build_public_site_config(cfg)
    raw_dir = Path(docs_dir)
    docs_root = raw_dir if raw_dir.is_absolute() else (REPO_ROOT / raw_dir)
    docs_root.mkdir(parents=True, exist_ok=True)
    out_path = docs_root / "site.config.json"
    out_path.write_text(json.dumps(public_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # 同步輸出啟用站點的公開 publishers.json（非臺灣站點不會殘留臺灣媒體清單）
    pub_out = docs_root / "publishers.json"
    overrides = get_publisher_overrides(cfg)
    pub_file_rel = str(overrides.get("publishers_file") or "").strip()
    copied_pub = False
    if pub_file_rel:
        cand = Path(pub_file_rel)
        pub_src = cand if cand.is_absolute() else (REPO_ROOT / cand).resolve()
        if pub_src.is_file():
            if pub_src != pub_out.resolve():
                shutil.copy2(pub_src, pub_out)
            copied_pub = True
    if not copied_pub:
        pub_payload = {
            "version": 1,
            "aggregators": list((public_payload.get("sources") or {}).get("aggregators") or []),
            "publishers": list((public_payload.get("sources") or {}).get("publishers") or []),
        }
        pub_out.write_text(json.dumps(pub_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return out_path
