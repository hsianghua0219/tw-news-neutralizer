"""
社群熱門留言（YouTube / PTT / Plurk 噗浪 / 巴哈姆特 / Dcard）擷取、前百字切片與 AI 純 ID 過濾模組。

職責：
- 整合 YouTube（`yt-dlp`＋InnerTube 備援）、PTT 多看板推文、Plurk 噗浪、巴哈姆特與 Dcard（API v2＋搜尋引擎挖掘＋Playwright 備援＋新聞轉引）。
- 共用事件關鍵詞正規化、分類導向看板排序、去重鍵、公開 HTML 安全擷取與單則百字切片邏輯。
- 嚴格擷取每則留言**前 100 字**送入 AI，並標記是否超過百字（`truncated`）。
- 呼叫 AI 僅判讀「與新聞事件高度正相關」，並剔除引流、偏激、不當語言與帶風向內容；AI **不改寫**、僅回覆保留清單 `kept_ids`。
- 由後端依 `kept_ids` 回查原始註冊表組裝最終物件，且**絕不儲存超過百字的未審原文**。
  未進入 AI 的後續內容於前端以 `…` 導外至原平台連結。

邊界條件：
- 所有外部請求皆設 host 白名單、HTTPS 限制與逾時保護；任一來源失敗時靜默降級回傳空串列，不阻斷主流程。
- 當候選留言為 0 筆時不呼叫 AI、不讀取 API Key。
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import html
import json
import os
import re
import shutil
import subprocess
import time
from typing import Any
from urllib.error import HTTPError
from urllib.parse import parse_qs, quote, urlparse
from urllib.request import Request, urlopen

from tools.tool_ai import (
    call_gemma_semantic_judge,
    compact_text,
    load_prompt_text,
)
from tools.tool_config import (
    get_prompt_file,
    get_site_config,
    render_prompt_template,
)

MAX_COMMENT_SNIPPET_CHARS = 100
DEFAULT_MAX_CANDIDATES_PER_PLATFORM = 6
DEFAULT_MAX_TOTAL_CANDIDATES = 0  # 0 = 不限則數，改以 max_total_candidate_chars 控制送 AI 總字數
DEFAULT_MAX_TOTAL_CANDIDATE_CHARS = 900
DEFAULT_MAX_KEPT_COMMENTS = 0  # 0 = 不限最終保留／顯示則數
DEFAULT_MAX_YT_VIDEOS = 2
DEFAULT_MAX_PTT_BOARDS = 6
DEFAULT_MAX_PTT_POSTS_PER_BOARD = 2
DEFAULT_MAX_BAHAMUT_BOARDS = 2
DEFAULT_MAX_DCARD_BOARDS = 5
DEFAULT_MAX_COMMENT_AGE_DAYS = 90
_PLURK_MIN_INTERVAL_SEC = 2.0
_PLURK_COOLDOWN_SEC = 60.0
_PLURK_LAST_REQ_TS = 0.0
_PLURK_COOLDOWN_UNTIL = 0.0
DEFAULT_PTT_BOARDS: tuple[str, ...] = (
    "Gossiping",
    "HatePolitics",
    "Stock",
    "Tech_Job",
    "Lifeismoney",
    "home-sale",
    "Salary",
    "WomenTalk",
    "Military",
    "car",
    "MobileComm",
    "Railway",
    "Finance",
    "PublicServan",
)
DEFAULT_BAHAMUT_BOARDS: tuple[int, ...] = (60561, 60030, 60559, 60545)
DEFAULT_DCARD_BOARDS: tuple[str, ...] = (
    "trending",
    "stock",
    "tech_job",
    "talk",
    "money",
    "job",
    "house",
    "car",
    "creditcard",
    "3c",
)
_BAHAMUT_BOARD_LABELS: dict[int, str] = {
    60561: "職場",
    60030: "電腦應用",
    60559: "手機",
    60545: "汽機車",
}
_DCARD_BOARD_LABELS: dict[str, str] = {
    "trending": "時事",
    "stock": "股票",
    "tech_job": "科技業",
    "talk": "閒聊",
    "money": "理財",
    "job": "工作",
    "house": "購屋",
    "car": "汽機車",
    "creditcard": "信用卡",
    "3c": "3C",
}
_PTT_CATEGORY_BOARDS: dict[str, tuple[str, ...]] = {
    "政治": ("HatePolitics", "Gossiping", "Military", "PublicServan"),
    "政策": ("HatePolitics", "Gossiping", "PublicServan", "home-sale", "Salary", "Finance", "Stock"),
    "民生": ("Lifeismoney", "home-sale", "Salary", "WomenTalk", "car", "Railway", "Gossiping"),
    "社會": ("Gossiping", "WomenTalk", "car", "Railway", "Salary"),
    "國際": ("Military", "Gossiping", "Stock", "Finance"),
    "科技": ("Tech_Job", "Stock", "MobileComm", "car", "Gossiping"),
}
_BAHAMUT_CATEGORY_BOARDS: dict[str, tuple[int, ...]] = {
    "科技": (60030, 60559, 60561, 60545),
    "民生": (60561, 60545, 60559, 60030),
    "社會": (60561, 60545, 60559, 60030),
}
_DCARD_CATEGORY_BOARDS: dict[str, tuple[str, ...]] = {
    "政治": ("trending", "talk", "money", "house", "job"),
    "政策": ("trending", "talk", "money", "house", "job"),
    "國際": ("trending", "talk", "stock", "money"),
    "民生": ("money", "house", "creditcard", "car", "talk", "trending"),
    "社會": ("talk", "trending", "job", "car"),
    "科技": ("tech_job", "3c", "stock", "job", "trending"),
}
_FORMAL_NEWS_SUFFIX_RE = re.compile(
    r"(?:修正草案|修正案|補助方案|配套措施|審議條例|管理辦法|實施辦法|擴廠計畫|開發計畫|"
    r"草案|條例|辦法|法案|計畫|方案|措施|政策|"
    r"爭議|說明|回應|最新|曝光|公布|公告|宣布|研議|規劃|啟動|審議|表決|拍板|三讀|通過|"
    r"推動|實施|上路|出爐|開罰|上修|下修|喊卡|引熱議|掀討論)$"
)
_FORMAL_NEWS_FRAGMENT_RE = re.compile(r"(?:修正|草案|條例|辦法|法案|三讀|審議|表決)")
DEFAULT_COMMENT_FILTER_PROMPT = "prompts/comment_filter.md"

_SUPPORTED_PLATFORMS: tuple[str, ...] = ("youtube", "ptt", "plurk", "bahamut", "dcard", "threads")
_PLATFORM_ID_PREFIX: dict[str, str] = {
    "youtube": "YT",
    "ptt": "PTT",
    "plurk": "PLK",
    "bahamut": "BH",
    "dcard": "DC",
    "threads": "TH",
}
_PLATFORM_DEFAULT_LABEL: dict[str, str] = {
    "youtube": "YouTube",
    "ptt": "PTT",
    "plurk": "Plurk 噗浪",
    "bahamut": "巴哈姆特",
    "dcard": "Dcard",
    "threads": "Threads",
}
DEFAULT_FOLLOWUP_MIN_HEAT: dict[str, int] = {
    "youtube": 10,   # 至少 10 讚
    "ptt": 20,       # 文章至少 20 推
    "plurk": 10,     # 讚＋轉噗＋回應合計至少 10
    "bahamut": 10,   # 必須為 HOT 熱門標記（一般回覆 likes=1）
    "dcard": 15,     # 至少 15 愛心（且排除無熱度數字的轉引片段）
    "threads": 15,   # 讚＋回覆＋轉貼合計至少 15
}

_ALLOWED_YOUTUBE_HOSTS = frozenset({
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "youtu.be",
})
_ALLOWED_PTT_HOSTS = frozenset({
    "www.ptt.cc",
    "ptt.cc",
})
_ALLOWED_PLURK_HOSTS = frozenset({
    "www.plurk.com",
    "plurk.com",
})
_ALLOWED_BAHAMUT_HOSTS = frozenset({
    "forum.gamer.com.tw",
})
_ALLOWED_DCARD_HOSTS = frozenset({
    "www.dcard.tw",
    "dcard.tw",
})
_ALLOWED_THREADS_HOSTS = frozenset({
    "www.threads.net",
    "threads.net",
    "www.threads.com",
    "threads.com",
})
_SAFE_BOARD_RE = re.compile(r"^[A-Za-z0-9_\-]{2,32}$")
_SAFE_YT_ID_RE = re.compile(r"^[A-Za-z0-9_\-]{6,20}$")
_SAFE_COMMENT_ID_RE = re.compile(r"^(?:YT|PTT|PLK|BH|DC|TH)\d{1,3}$")
_DCARD_POST_PATH_RE = re.compile(r"^/f/([A-Za-z0-9_]+)/p/(\d{6,12})(?:#b\d+)?$")
_DCARD_URL_EXTRACT_RE = re.compile(r"https?://(?:www\.)?dcard\.tw/f/([A-Za-z0-9_]+)/p/(\d{6,12})")
_THREADS_POST_PATH_RE = re.compile(r"^/(?:@[A-Za-z0-9._]{1,32}/post/[A-Za-z0-9_\-]{6,32}|t/[A-Za-z0-9_\-]{6,32})/?$")
_SAFE_APIFY_ACTOR_RE = re.compile(r"^[A-Za-z0-9_\-]{1,64}~[A-Za-z0-9_\-]{1,64}$")
DEFAULT_APIFY_THREADS_ACTOR = "socialscrape~threads-search-scraper"
_PUBLIC_DOMAIN_RE = re.compile(r"^(?!localhost$)(?:[a-z0-9](?:[a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$")
_IPV4_RE = re.compile(r"^\d{1,3}(?:\.\d{1,3}){3}$")
_URL_ONLY_RE = re.compile(r"^(?:https?://\S+\s*)+$", re.IGNORECASE)
_INVISIBLE_CHARS_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_PTT_TRIVIAL_SET = frozenset({
    "推", "噓", "箭頭", "閱", "卡", "卡位", "卡一個", "路過", "幫推", "推一個",
    "1f", "頭香", "搶頭香", "已閱", "純推", "先推", "幫高調", "高調", "朝聖",
    "簽到", "報到", "mark", "gg", "rip", "ok", "yes", "no", "lol", "xd", "w",
    "笑死", "嘻嘻", "哈哈", "哈哈哈", "靠北", "扯", "誇張", "推爆", "首推",
})
_STOP_QUERY_TOKENS = frozenset({
    "台灣", "臺灣", "台北", "新北", "桃園", "台中", "台南", "高雄",
    "報導", "表示", "指出", "強調", "宣布", "公布", "回應", "質疑", "呼籲",
    "引發", "關注", "討論", "熱議", "曝光", "出爐", "今日", "昨日", "最新",
    "新聞", "消息", "目前", "相關", "進行", "提出", "認為", "要求", "預計",
    "正式", "持續", "擴大", "如何", "為何", "什麼", "這個", "可以", "沒有",
})

_PTT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Cookie": "over18=1",
    "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
}

_PTT_RENT_RE = re.compile(r'<div\s+class="r-ent">(.*?)(?=<div\s+class="r-ent">|<div\s+class="r-list-sep">|</div>\s*</div>\s*<div\s+class="bbs-screen">|$)', re.DOTALL | re.IGNORECASE)
_PTT_NREC_RE = re.compile(r'<div\s+class="nrec">\s*(?:<span[^>]*>(.*?)</span>)?\s*</div>', re.DOTALL | re.IGNORECASE)
_PTT_TITLE_LINK_RE = re.compile(r'<div\s+class="title">\s*<a\s+href="(/bbs/[A-Za-z0-9_\-]+/M\.\d+\.A\.[A-Za-z0-9]+\.html)"[^>]*>(.*?)</a>', re.DOTALL | re.IGNORECASE)
_PTT_PUSH_RE = re.compile(
    r'<div\s+class="push">\s*'
    r'<span\s+class="[^"]*push-tag[^"]*">(.*?)</span>\s*'
    r'<span\s+class="[^"]*push-userid[^"]*">(.*?)</span>\s*'
    r'<span\s+class="[^"]*push-content[^"]*">(.*?)</span>',
    re.DOTALL | re.IGNORECASE,
)
_PTT_POST_TS_RE = re.compile(r"/M\.(\d{9,11})\.A\.")
_PTT_PUSH_IPDATETIME_RE = re.compile(
    r'<span\s+class="[^"]*push-ipdatetime[^"]*">(.*?)</span>',
    re.DOTALL | re.IGNORECASE,
)
_REL_TIME_ZH_RE = re.compile(
    r"(\d+)\s*(秒|分鐘?|小時|時|天|日|週|周|個?月|年)前"
)
_REL_TIME_EN_RE = re.compile(
    r"(\d+)\s*(second|sec|minute|min|hour|hr|day|week|wk|month|mo|year|yr)s?\s+ago",
    re.IGNORECASE,
)
_ABS_DATETIME_YMD_RE = re.compile(
    r"(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?"
)
_ABS_DATETIME_MD_RE = re.compile(r"(?<!\d)(\d{1,2})/(\d{1,2})\s+(\d{1,2}):(\d{2})(?!\d)")
_TAIPEI_TZ = timezone(timedelta(hours=8))


def _strip_html(raw: str) -> str:
    text = html.unescape(str(raw or ""))
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def normalize_comment_text(raw: Any) -> str:
    """正規化留言純文字：移除不可見控制字元並壓縮多餘空白。"""
    text = _INVISIBLE_CHARS_RE.sub("", str(raw or ""))
    text = html.unescape(text)
    text = text.replace("\r\n", " ").replace("\r", " ").replace("\n", " ")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _sanitize_comment_author(raw: Any, max_chars: int = 36) -> str:
    """正規化留言原用戶 ID／名稱：移除控制字元與尾端冒號並限制長度。"""
    author = normalize_comment_text(raw)
    author = author.rstrip(":：").strip()
    if len(author) > max_chars:
        author = author[:max_chars].rstrip()
    return author


def slice_comment_excerpt(raw: Any, max_chars: int = MAX_COMMENT_SNIPPET_CHARS) -> tuple[str, bool]:
    """
    嚴格擷取留言前 N 字（預設 100 字），不加任何改寫或省略符號。

    回傳：
    - `(excerpt, truncated)`：`truncated=True` 表示原文超過 `max_chars` 字，
      未進入 AI 的尾端內容嚴禁寫入 JSON，由前端補上導外 `…` 連結。
    """
    limit = max(1, int(max_chars or MAX_COMMENT_SNIPPET_CHARS))
    normalized = normalize_comment_text(raw)
    if not normalized:
        return "", False
    if len(normalized) > limit:
        return normalized[:limit].rstrip(), True
    return normalized, False


def is_safe_youtube_url(url: str) -> bool:
    """嚴格驗證是否為允許的 YouTube HTTPS 連結。"""
    raw = str(url or "").strip()
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    return parsed.scheme == "https" and (parsed.hostname or "").lower() in _ALLOWED_YOUTUBE_HOSTS


def is_safe_ptt_url(url: str) -> bool:
    """嚴格驗證是否為允許的 PTT HTTPS 連結。"""
    raw = str(url or "").strip()
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    return (
        parsed.scheme == "https"
        and (parsed.hostname or "").lower() in _ALLOWED_PTT_HOSTS
        and parsed.path.startswith("/bbs/")
    )


def is_safe_plurk_url(url: str) -> bool:
    """嚴格驗證是否為允許的 Plurk 噗浪 HTTPS 單篇貼文連結。"""
    raw = str(url or "").strip()
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    return (
        parsed.scheme == "https"
        and (parsed.hostname or "").lower() in _ALLOWED_PLURK_HOSTS
        and bool(re.fullmatch(r"/p/[0-9a-zA-Z]+", parsed.path))
    )


def is_safe_bahamut_url(url: str) -> bool:
    """嚴格驗證是否為允許的巴哈姆特哈啦區 HTTPS 討論串連結。"""
    raw = str(url or "").strip()
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in _ALLOWED_BAHAMUT_HOSTS:
        return False
    if parsed.path != "/C.php":
        return False
    qs = parsed.query or ""
    return bool(re.search(r"(?:^|&)bsn=\d+(?:&|$)", qs) and re.search(r"(?:^|&)snA=\d+(?:&|$)", qs))


def is_safe_dcard_url(url: str) -> bool:
    """嚴格驗證是否為允許的 Dcard 單篇文章 HTTPS 連結。"""
    raw = str(url or "").strip()
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in _ALLOWED_DCARD_HOSTS:
        return False
    path_with_frag = parsed.path + (f"#{parsed.fragment}" if parsed.fragment else "")
    return bool(_DCARD_POST_PATH_RE.fullmatch(path_with_frag))


def is_safe_dcard_cited_news_url(url: str) -> bool:
    """驗證來自搜尋／新聞轉引 Dcard 討論片段的公開 HTTPS 網址（禁 IP、localhost 與重導向包裝）。"""
    raw = str(url or "").strip()
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    if parsed.scheme != "https" or parsed.username or parsed.password:
        return False
    host = (parsed.hostname or "").lower()
    if not host or _IPV4_RE.fullmatch(host) or not _PUBLIC_DOMAIN_RE.fullmatch(host):
        return False
    if host.endswith(".local") or host.endswith(".internal") or "bing.com" in host or "docomo.ne.jp" in host:
        return False
    return True


def is_safe_threads_url(url: str) -> bool:
    """嚴格驗證是否為允許的 Threads 單篇貼文 HTTPS 連結（支援 threads.net 與 threads.com）。"""
    raw = str(url or "").strip()
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    if parsed.scheme != "https" or parsed.username or parsed.password:
        return False
    if (parsed.hostname or "").lower() not in _ALLOWED_THREADS_HOSTS:
        return False
    return bool(_THREADS_POST_PATH_RE.fullmatch(parsed.path))


def _is_safe_comment_external_url(url: str, *, platform: str = "", source_label: str = "") -> bool:
    if (
        is_safe_youtube_url(url)
        or is_safe_ptt_url(url)
        or is_safe_plurk_url(url)
        or is_safe_bahamut_url(url)
        or is_safe_dcard_url(url)
        or is_safe_threads_url(url)
    ):
        return True
    if platform == "dcard" and str(source_label or "").startswith("Dcard 轉引"):
        return is_safe_dcard_cited_news_url(url)
    return False


def get_community_comments_config(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """讀取站點設定中的 `region.community_comments` 參數並填入安全預設值。"""
    data = cfg if isinstance(cfg, dict) else get_site_config()
    region = data.get("region") if isinstance(data.get("region"), dict) else {}
    raw = region.get("community_comments") if isinstance(region.get("community_comments"), dict) else {}

    raw_boards = raw.get("ptt_boards")
    if isinstance(raw_boards, list) and raw_boards:
        boards = [
            b.strip()
            for b in (str(x or "") for x in raw_boards)
            if _SAFE_BOARD_RE.fullmatch(b.strip())
        ]
    else:
        boards = list(DEFAULT_PTT_BOARDS)

    raw_baha_boards = raw.get("bahamut_boards")
    baha_boards: list[int] = []
    if isinstance(raw_baha_boards, list) and raw_baha_boards:
        for x in raw_baha_boards:
            try:
                bid = int(x)
                if 1 <= bid <= 999999:
                    baha_boards.append(bid)
            except (TypeError, ValueError):
                continue
    if not baha_boards:
        baha_boards = list(DEFAULT_BAHAMUT_BOARDS)

    raw_dcard_boards = raw.get("dcard_boards")
    if isinstance(raw_dcard_boards, list) and raw_dcard_boards:
        dcard_boards = [
            b.strip().lower()
            for b in (str(x or "") for x in raw_dcard_boards)
            if re.fullmatch(r"[A-Za-z0-9_]{2,32}", b.strip())
        ]
    else:
        dcard_boards = list(DEFAULT_DCARD_BOARDS)

    def _clamped_int(key: str, default: int, lo: int, hi: int) -> int:
        try:
            return max(lo, min(hi, int(raw.get(key, default))))
        except (TypeError, ValueError):
            return default

    def _clamped_int_from(mapping: Any, key: str, default: int, lo: int, hi: int) -> int:
        if not isinstance(mapping, dict):
            return default
        try:
            return max(lo, min(hi, int(mapping.get(key, default))))
        except (TypeError, ValueError):
            return default

    return {
        "enabled": bool(raw.get("enabled", False)),
        "youtube_enabled": bool(raw.get("youtube_enabled", True)),
        "ptt_enabled": bool(raw.get("ptt_enabled", True)),
        "plurk_enabled": bool(raw.get("plurk_enabled", True)),
        "bahamut_enabled": bool(raw.get("bahamut_enabled", True)),
        "dcard_enabled": bool(raw.get("dcard_enabled", True)),
        "dcard_playwright_enabled": bool(raw.get("dcard_playwright_enabled", True)),
        "threads_enabled": bool(raw.get("threads_enabled", True)),
        "ptt_boards": boards or list(DEFAULT_PTT_BOARDS),
        "bahamut_boards": baha_boards,
        "dcard_boards": dcard_boards or list(DEFAULT_DCARD_BOARDS),
        "snippet_max_chars": _clamped_int("snippet_max_chars", MAX_COMMENT_SNIPPET_CHARS, 20, MAX_COMMENT_SNIPPET_CHARS),
        "max_candidates_per_platform": _clamped_int(
            "max_candidates_per_platform", DEFAULT_MAX_CANDIDATES_PER_PLATFORM, 1, 12
        ),
        "max_total_candidates": _clamped_int("max_total_candidates", DEFAULT_MAX_TOTAL_CANDIDATES, 0, 40),
        "max_total_candidate_chars": _clamped_int(
            "max_total_candidate_chars", DEFAULT_MAX_TOTAL_CANDIDATE_CHARS, 200, 3000
        ),
        "max_kept_comments": _clamped_int("max_kept_comments", DEFAULT_MAX_KEPT_COMMENTS, 0, 40),
        "max_yt_videos": _clamped_int("max_yt_videos", DEFAULT_MAX_YT_VIDEOS, 1, 3),
        "max_ptt_boards": _clamped_int("max_ptt_boards", DEFAULT_MAX_PTT_BOARDS, 1, 14),
        "max_ptt_posts_per_board": _clamped_int("max_ptt_posts_per_board", DEFAULT_MAX_PTT_POSTS_PER_BOARD, 1, 3),
        "max_bahamut_boards": _clamped_int("max_bahamut_boards", DEFAULT_MAX_BAHAMUT_BOARDS, 1, 4),
        "max_dcard_boards": _clamped_int("max_dcard_boards", DEFAULT_MAX_DCARD_BOARDS, 1, 10),
        "timeout_sec": _clamped_int("timeout_sec", 20, 5, 45),
        "max_comment_age_days": _clamped_int(
            "max_comment_age_days", DEFAULT_MAX_COMMENT_AGE_DAYS, 0, 3650
        ),
        "followup_enabled": bool(raw.get("followup_enabled", True)),
        "followup_min_heat": {
            plat: _clamped_int_from(
                raw.get("followup_min_heat"),
                plat,
                default_val,
                1,
                10000,
            )
            for plat, default_val in DEFAULT_FOLLOWUP_MIN_HEAT.items()
        },
    }


def _extract_event_title(ev: dict[str, Any]) -> str:
    return normalize_comment_text(
        ev.get("title")
        or ((ev.get("primary") or {}).get("title") if isinstance(ev.get("primary"), dict) else "")
    )


def _parse_comment_timestamp(
    raw: Any,
    *,
    now_ts: float | None = None,
    default_year: int | None = None,
) -> float | None:
    """將各平台時間格式（Unix epoch、ISO-8601、RFC-2822、PTT 檔名、中英文相對時間、MM/DD HH:MM）統一轉成 Unix 秒。"""
    if raw is None or isinstance(raw, bool):
        return None
    ref = float(now_ts) if now_ts is not None else time.time()

    if isinstance(raw, (int, float)):
        ts = float(raw)
        if ts > 1e12:
            ts /= 1000.0
        return ts if 946684800.0 <= ts <= ref + 86400.0 * 7 else None

    s = normalize_comment_text(raw)
    if not s:
        return None

    # 純數字字串（Unix 秒或毫秒、yt-dlp upload_date YYYYMMDD）
    if re.fullmatch(r"\d{8}", s):
        try:
            dt = datetime(int(s[:4]), int(s[4:6]), int(s[6:8]), 12, 0, tzinfo=_TAIPEI_TZ)
            return dt.timestamp()
        except ValueError:
            return None
    if re.fullmatch(r"\d{9,13}(?:\.\d+)?", s):
        try:
            ts = float(s)
            if ts > 1e12:
                ts /= 1000.0
            return ts if 946684800.0 <= ts <= ref + 86400.0 * 7 else None
        except ValueError:
            return None

    # PTT 文章網址 /M.<epoch>.A.
    m_ptt = _PTT_POST_TS_RE.search(s)
    if m_ptt:
        try:
            ts = float(m_ptt.group(1))
            if 946684800.0 <= ts <= ref + 86400.0 * 7:
                return ts
        except ValueError:
            pass

    # 相對時間（中文）
    lower = s.lower()
    if any(tok in s for tok in ("剛剛", "方才", "數秒前")):
        return ref
    if "just now" in lower or "moments ago" in lower:
        return ref
    ref_dt = datetime.fromtimestamp(ref, tz=_TAIPEI_TZ)
    if "昨天" in s or "yesterday" in lower:
        m_hm = re.search(r"(\d{1,2}):(\d{2})", s)
        base = ref_dt - timedelta(days=1)
        if m_hm:
            try:
                base = base.replace(hour=int(m_hm.group(1)), minute=int(m_hm.group(2)), second=0, microsecond=0)
            except ValueError:
                pass
        return base.timestamp()
    if "前天" in s:
        m_hm = re.search(r"(\d{1,2}):(\d{2})", s)
        base = ref_dt - timedelta(days=2)
        if m_hm:
            try:
                base = base.replace(hour=int(m_hm.group(1)), minute=int(m_hm.group(2)), second=0, microsecond=0)
            except ValueError:
                pass
        return base.timestamp()
    if "今天" in s or "today" in lower:
        m_hm = re.search(r"(\d{1,2}):(\d{2})", s)
        if m_hm:
            try:
                return ref_dt.replace(hour=int(m_hm.group(1)), minute=int(m_hm.group(2)), second=0, microsecond=0).timestamp()
            except ValueError:
                pass
        return ref

    m_zh = _REL_TIME_ZH_RE.search(s)
    if m_zh:
        val = max(0, int(m_zh.group(1)))
        unit = m_zh.group(2)
        if unit == "秒":
            delta = val
        elif unit.startswith("分"):
            delta = val * 60
        elif unit in ("小時", "時"):
            delta = val * 3600
        elif unit in ("天", "日"):
            delta = val * 86400
        elif unit in ("週", "周"):
            delta = val * 86400 * 7
        elif "月" in unit:
            delta = val * 86400 * 30
        else:
            delta = val * 86400 * 365
        return max(946684800.0, ref - delta)

    m_en = _REL_TIME_EN_RE.search(s)
    if m_en:
        val = max(0, int(m_en.group(1)))
        unit = m_en.group(2).lower()
        if unit.startswith("sec"):
            delta = val
        elif unit.startswith("min"):
            delta = val * 60
        elif unit.startswith(("hour", "hr")):
            delta = val * 3600
        elif unit.startswith("day"):
            delta = val * 86400
        elif unit.startswith(("week", "wk")):
            delta = val * 86400 * 7
        elif unit.startswith("mo"):
            delta = val * 86400 * 30
        else:
            delta = val * 86400 * 365
        return max(946684800.0, ref - delta)

    # ISO-8601
    try:
        iso_cand = s[:-1] + "+00:00" if s.endswith("Z") else s
        dt = datetime.fromisoformat(iso_cand)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=_TAIPEI_TZ)
        ts = dt.timestamp()
        if 946684800.0 <= ts <= ref + 86400.0 * 7:
            return ts
    except (ValueError, TypeError):
        pass

    # RFC-2822（Plurk posted、RSS pubDate）
    try:
        dt = parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        ts = dt.timestamp()
        if 946684800.0 <= ts <= ref + 86400.0 * 7:
            return ts
    except (ValueError, TypeError, IndexError):
        pass

    # YYYY-MM-DD[ HH:MM[:SS]]
    m_ymd = _ABS_DATETIME_YMD_RE.search(s)
    if m_ymd:
        try:
            dt = datetime(
                int(m_ymd.group(1)),
                int(m_ymd.group(2)),
                int(m_ymd.group(3)),
                int(m_ymd.group(4) or 12),
                int(m_ymd.group(5) or 0),
                int(m_ymd.group(6) or 0),
                tzinfo=_TAIPEI_TZ,
            )
            ts = dt.timestamp()
            if 946684800.0 <= ts <= ref + 86400.0 * 7:
                return ts
        except ValueError:
            pass

    # MM/DD HH:MM（PTT 推文、巴哈姆特短日期）
    m_md = _ABS_DATETIME_MD_RE.search(s)
    if m_md:
        yr = default_year if default_year is not None else ref_dt.year
        try:
            dt = datetime(yr, int(m_md.group(1)), int(m_md.group(2)), int(m_md.group(3)), int(m_md.group(4)), tzinfo=_TAIPEI_TZ)
            # 若推文年份推算到未來超過 2 天，自動回退一年
            if dt.timestamp() > ref + 86400.0 * 2:
                dt = dt.replace(year=yr - 1)
            return dt.timestamp()
        except ValueError:
            pass

    return None


def _extract_event_ref_ts(ev: dict[str, Any]) -> tuple[float, bool]:
    """回傳 `(參考時間戳, 是否有明確新聞發布時間)`。"""
    primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
    for raw in (ev.get("published_at"), ev.get("updated_at"), primary.get("published_at"), primary.get("pubDate")):
        ts = _parse_comment_timestamp(raw)
        if ts is not None:
            return ts, True
    return time.time(), False


def _compute_comment_recency_bonus(ts: float | None, *, ref_ts: float | None = None) -> int:
    """依留言距參考時間的新舊程度給予權重加減分（近期加分、過舊扣分、無時間戳為 0）。"""
    if ts is None:
        return 0
    ref = float(ref_ts) if ref_ts is not None else time.time()
    age_days = max(0.0, (ref - float(ts)) / 86400.0)
    if age_days <= 1.0:
        return 25
    if age_days <= 3.0:
        return 18
    if age_days <= 7.0:
        return 10
    if age_days <= 30.0:
        return 2
    if age_days <= 90.0:
        return -10
    if age_days <= 365.0:
        return -25
    return -40


def _format_comment_age_label(ts: float | None, *, ref_ts: float | None = None) -> str:
    """將留言時間戳轉為精簡中文時間標籤，供 AI 審核參考時間一致性。"""
    if ts is None:
        return ""
    ref = float(ref_ts) if ref_ts is not None else time.time()
    diff_sec = ref - float(ts)
    if diff_sec < 0:
        return datetime.fromtimestamp(float(ts), tz=_TAIPEI_TZ).strftime("%Y-%m-%d")
    if diff_sec < 3600:
        return f"{max(1, int(diff_sec // 60))}分鐘前"
    if diff_sec < 86400:
        return f"{max(1, int(diff_sec // 3600))}小時前"
    days = int(diff_sec // 86400)
    if days <= 30:
        return f"{days}天前"
    return datetime.fromtimestamp(float(ts), tz=_TAIPEI_TZ).strftime("%Y-%m-%d")


def _filter_comments_by_recency(
    items: list[dict[str, Any]],
    *,
    ref_ts: float | None = None,
    max_age_days: int = DEFAULT_MAX_COMMENT_AGE_DAYS,
    has_explicit_event_ts: bool = False,
    force_cutoff: bool = False,
) -> list[dict[str, Any]]:
    """
    留言日期權重篩選與排序：
    - 啟用 `max_age_days > 0` 且（新聞具備明確發布時間或 `force_cutoff=True`）時，淘汰超過天數上限的過舊留言。
    - 始終依「近期權重 + 熱度」重新排序，讓近期留言優先送入 AI 審核。
    """
    if not items:
        return []
    ref = float(ref_ts) if ref_ts is not None else time.time()
    apply_cutoff = int(max_age_days or 0) > 0 and (has_explicit_event_ts or force_cutoff)
    cutoff_sec = int(max_age_days) * 86400.0 if apply_cutoff else 0.0

    ranked: list[tuple[float, int, dict[str, Any]]] = []
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        raw_ts = item.get("posted_ts")
        ts = float(raw_ts) if isinstance(raw_ts, (int, float)) else _parse_comment_timestamp(item.get("posted_at"), now_ts=ref)
        if apply_cutoff and ts is not None and (ref - ts) > cutoff_sec:
            continue
        recency = _compute_comment_recency_bonus(ts, ref_ts=ref)
        try:
            likes = max(0, int(item.get("likes") or 0))
        except (TypeError, ValueError):
            likes = 0
        # 保留原有平台順序的微弱穩定性，同時讓近期權重明顯優先
        priority = recency * 10.0 + min(300.0, likes * 0.5) - idx * 0.01
        ranked.append((priority, idx, item))
    ranked.sort(key=lambda pair: pair[0], reverse=True)
    return [row for _, _, row in ranked]


def _strip_internal_comment_fields(item: dict[str, Any]) -> dict[str, Any]:
    """移除僅供排序與提示詞審核使用的內部時間欄位，避免污染最終輸出 JSON schema。"""
    return {k: v for k, v in item.items() if k not in ("posted_ts", "posted_at")}


def _comment_dedup_key(text: str, length: int = 32) -> str:
    return re.sub(r"[\s\W_]+", "", str(text or "")).lower()[: max(12, int(length))]


def _append_unique_comment(
    target: list[dict[str, Any]],
    seen_keys: set[str],
    row: dict[str, Any],
    *,
    limit: int,
    key_len: int = 32,
) -> bool:
    if len(target) >= limit:
        return False
    dedup_key = _comment_dedup_key(row.get("excerpt") or "", length=key_len)
    if not dedup_key or dedup_key in seen_keys:
        return False
    seen_keys.add(dedup_key)
    target.append(row)
    return True


def _fetch_public_html(
    url: str,
    *,
    headers: dict[str, str],
    timeout_sec: int = 10,
    max_bytes: int = 512_000,
) -> str:
    """各平台共用的 HTML 文字安全讀取（呼叫端須先通過自家網域白名單驗證）。"""
    req = Request(url, headers=headers)
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            ctype = str(resp.headers.get("Content-Type") or "").lower()
            if "html" not in ctype and "text" not in ctype:
                return ""
            return resp.read(max_bytes).decode("utf-8", errors="ignore")
    except Exception:
        return ""


def _prioritize_boards_by_category(
    boards: tuple[Any, ...] | list[Any],
    category: str,
    category_map: dict[str, tuple[Any, ...]],
) -> list[Any]:
    """依新聞分類將關聯性較高的看板排在前面，同時保留其餘看板作為補位。"""
    raw_list = list(boards or [])
    if not raw_list:
        return []
    preferred = category_map.get(normalize_comment_text(category))
    if not preferred:
        return raw_list
    avail_lookup: dict[str, Any] = {}
    for b in raw_list:
        k = str(b).strip().lower()
        if k not in avail_lookup:
            avail_lookup[k] = b
    ordered: list[Any] = []
    used: set[str] = set()
    for p in preferred:
        pk = str(p).strip().lower()
        if pk in avail_lookup and pk not in used:
            ordered.append(avail_lookup[pk])
            used.add(pk)
    for b in raw_list:
        bk = str(b).strip().lower()
        if bk not in used:
            ordered.append(b)
            used.add(bk)
    return ordered


def _strip_formal_news_suffix(term: str) -> str:
    """剝離正式公文／新聞標題尾綴（如「修正草案」「三讀」「回應」），保留口語核心詞。"""
    cleaned = re.sub(r"[^\u4e00-\u9fffA-Za-z0-9]", "", normalize_comment_text(term))
    for _ in range(2):
        stripped = _FORMAL_NEWS_SUFFIX_RE.sub("", cleaned).strip()
        if len(stripped) >= 2 and stripped != cleaned:
            cleaned = stripped
        else:
            break
    return cleaned


def _extract_event_keywords(ev: dict[str, Any], max_terms: int = 6) -> list[str]:
    """從新聞事件抽取較完整且具區辨力的搜尋關鍵詞。"""
    title = _extract_event_title(ev)
    # 優先使用上游明確提供的搜尋關鍵詞（若存在）
    explicit = [
        normalize_comment_text(k)
        for k in (ev.get("search_keywords") or [])
        if len(normalize_comment_text(k)) >= 2
    ]
    tokens: list[str] = []
    seen: set[str] = set()
    for term in explicit:
        cleaned = re.sub(r"[^\u4e00-\u9fffA-Za-z0-9]", "", term)
        if len(cleaned) >= 2 and cleaned.lower() not in seen and cleaned not in _STOP_QUERY_TOKENS:
            seen.add(cleaned.lower())
            tokens.append(cleaned)

    # 從標題擷取 2-10 字關鍵中文詞片段與 2-20 字英數專名詞，降低長標題誤切造成的語意失真
    for seg in re.findall(r"[\u4e00-\u9fff]{2,10}|[A-Za-z][A-Za-z0-9\-]{2,20}", title):
        if seg.lower() in seen or seg in _STOP_QUERY_TOKENS:
            continue
        seen.add(seg.lower())
        tokens.append(seg)
        if len(tokens) >= max_terms:
            break
    return tokens[:max_terms]


def _build_match_terms(ev: dict[str, Any], max_terms: int = 6) -> tuple[list[str], str]:
    """統一各平台共用的比對關鍵詞清單與新聞短標籤 `(match_terms, tag)`。"""
    keywords = _extract_event_keywords(ev, max_terms=max_terms)
    explicit_kws = [
        normalize_comment_text(k)
        for k in (ev.get("search_keywords") or [])
        if len(normalize_comment_text(k)) >= 2
    ]
    match_terms: list[str] = []
    seen: set[str] = set()
    for term in [*explicit_kws, *keywords]:
        low = term.lower()
        if low not in seen:
            seen.add(low)
            match_terms.append(term)
    tag = normalize_comment_text(ev.get("tag") or "")
    return match_terms, tag


def _build_dcard_search_queries(ev: dict[str, Any], match_terms: list[str], tag: str) -> list[str]:
    """
    建立貼近 Dcard 用戶搜尋習慣且具事件辨識度的關鍵字清單：
    - 優先保留完整實體／複合詞（支援至 12 字），避免過短詞撈出大量無關貼文。
    - 剝離公文／新聞尾綴（如「修正草案」「三讀」「計畫」「爭議」），維持命中率。
    """
    queries: list[str] = []
    seen: set[str] = set()

    def _push(raw: str, *, allow_formal_word: bool = False) -> None:
        cleaned = re.sub(r"[^\u4e00-\u9fffA-Za-z0-9]", "", normalize_comment_text(raw))
        if not (2 <= len(cleaned) <= 12) or cleaned in _STOP_QUERY_TOKENS:
            return
        if not allow_formal_word and _FORMAL_NEWS_FRAGMENT_RE.search(cleaned):
            return
        low = cleaned.lower()
        if low not in seen:
            seen.add(low)
            queries.append(cleaned)

    explicit = ev.get("search_keywords") if isinstance(ev.get("search_keywords"), list) else []
    raw_pool: list[str] = [str(raw or "") for raw in explicit]
    if tag:
        raw_pool.append(tag)
    # 僅在缺乏明確關鍵字與短標籤時才借用 match_terms（避免混入從長標題硬切出的殘片）
    if not raw_pool:
        raw_pool.extend(match_terms)

    # 1. 第一優先：剝離尾綴後為 2–12 字的完整乾淨核心詞
    for raw in raw_pool:
        core = _strip_formal_news_suffix(raw)
        if 2 <= len(core) <= 12:
            _push(core)

    # 2. 若仍不足，允許保留含政策名詞的 2–12 字詞（例如「電價審議條例」）
    if len(queries) < 2:
        for raw in raw_pool:
            core = _strip_formal_news_suffix(raw)
            if 2 <= len(core) <= 12:
                _push(core, allow_formal_word=True)

    # 3. 仍無任何候選時，才對標題做標點切詞或取長詞前段作為保底
    if not queries:
        title = _extract_event_title(ev)
        for chunk in re.split(r"[｜|／/：:「」『』【】（）()、，,。.！!？?\s]+", title):
            core = _strip_formal_news_suffix(chunk)
            if 2 <= len(core) <= 12:
                _push(core, allow_formal_word=True)
            if len(queries) >= 4:
                break
    if not queries:
        for raw in raw_pool:
            core = _strip_formal_news_suffix(raw)
            if len(core) >= 2:
                _push(core[:8], allow_formal_word=True)
                if queries:
                    break

    return queries[:4]


def _build_youtube_search_queries(ev: dict[str, Any]) -> list[str]:
    """
    建立較長且精準的 YouTube 搜尋詞清單（優先組合最多 3 個上游 `search_keywords`），
    提高對應新聞影片精準度並降低無關影片混入機率。
    """
    queries: list[str] = []
    seen: set[str] = set()

    def _add(raw_q: str) -> None:
        q = normalize_comment_text(raw_q)[:48].strip()
        if len(q) >= 2 and q.lower() not in seen:
            seen.add(q.lower())
            queries.append(q)

    explicit = ev.get("search_keywords")
    tag = normalize_comment_text(ev.get("tag") or "")
    if isinstance(explicit, list):
        clean_explicit = [
            re.sub(r"[^\u4e00-\u9fffA-Za-z0-9\s\-]", " ", normalize_comment_text(k)).strip()
            for k in explicit
        ]
        clean_explicit = [re.sub(r"\s+", " ", k) for k in clean_explicit if len(k) >= 2]
        if clean_explicit:
            _add(" ".join(clean_explicit[:3]))
            if len(clean_explicit) >= 2:
                _add(" ".join(clean_explicit[:2]))
            if len(clean_explicit[0]) >= 2:
                _add(clean_explicit[0])

    if tag and len(tag) >= 2 and tag not in _STOP_QUERY_TOKENS:
        kws = _extract_event_keywords(ev, max_terms=4)
        extras = [kw for kw in kws if kw != tag and kw not in tag and tag not in kw][:2]
        if extras:
            combo = f"{tag} {' '.join(extras)}"
            if len(combo) <= 40:
                _add(combo)
            elif len(f"{tag} {extras[0]}") <= 40:
                _add(f"{tag} {extras[0]}")
        _add(tag)

    title = _extract_event_title(ev)
    if title:
        cleaned_title = re.sub(r"[｜|／/：:「」『』【】（）()、，,。.！!？?]+", " ", title)
        cleaned_title = re.sub(r"\s+", " ", cleaned_title).strip()
        if cleaned_title:
            _add(cleaned_title[:32].strip())

    return queries[:4]


def _build_search_query(ev: dict[str, Any]) -> str:
    queries = _build_youtube_search_queries(ev)
    return queries[0] if queries else ""


def _extract_keyword_overlap_score(text: str, keywords: list[str], tag: str = "") -> int:
    hay = normalize_comment_text(text).lower()
    if not hay:
        return 0
    score = 0
    if tag and len(tag) >= 2 and tag.lower() in hay:
        score += 3
    for kw in keywords:
        low_kw = kw.lower()
        if len(low_kw) >= 2 and low_kw in hay:
            score += 2
        elif len(low_kw) >= 4:
            # 滑動視窗比對二字詞片段（步長 1，避免中文切詞錯位漏判）
            matched = 0
            for idx in range(0, len(low_kw) - 1):
                chunk = low_kw[idx : idx + 2]
                if len(chunk) == 2 and re.fullmatch(r"[\u4e00-\u9fff]{2}", chunk) and chunk in hay:
                    matched += 1
                    if matched >= 2:
                        break
            score += matched
    return score


def _is_low_signal_comment(text: str, *, is_ptt: bool = False) -> bool:
    norm = normalize_comment_text(text)
    if len(norm) < (6 if is_ptt else 8):
        return True
    if _URL_ONLY_RE.fullmatch(norm):
        return True
    compact = re.sub(r"[\s\W_]+", "", norm).lower()
    if len(compact) < 4 or compact in _PTT_TRIVIAL_SET:
        return True
    # 剔除純重複單字（如「哈哈哈哈哈」）
    if len(set(compact)) <= 1:
        return True
    return False


def _extract_existing_youtube_urls(ev: dict[str, Any]) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    sources: list[Any] = []
    if isinstance(ev.get("primary"), dict):
        sources.append(ev["primary"])
    for key in ("supplemental_refs", "related_links", "sources"):
        arr = ev.get(key)
        if isinstance(arr, list):
            sources.extend(arr)
    for src in sources:
        if not isinstance(src, dict):
            continue
        url = str(src.get("url") or src.get("link") or "").strip()
        if is_safe_youtube_url(url) and url not in seen:
            seen.add(url)
            found.append(url)
    return found


def _detect_yt_dlp_js_runtime() -> str:
    """偵測可用於 yt-dlp YouTube 挑戰求解的 JS runtime（不拋錯）。"""
    for runtime in ("deno", "node", "bun"):
        if shutil.which(runtime):
            return runtime
    return ""


def _summarize_stderr(raw: str, max_chars: int = 180) -> str:
    lines = [ln.strip() for ln in str(raw or "").splitlines() if ln.strip()]
    if not lines:
        return "no stderr"
    err_line = next((ln for ln in lines if "ERROR:" in ln or "Sign in" in ln or "bot" in ln.lower()), lines[-1])
    return err_line[:max_chars]


def _run_yt_dlp_json(args: list[str], timeout_sec: int = 20) -> dict[str, Any] | None:
    """
    安全執行 `yt-dlp` 取得 JSON（優先使用已安裝的 `yt-dlp` CLI 且強制 `shell=False`；
    若無 CLI 但已安裝 Python 套件 `yt_dlp` 則改用套件介面）。
    """
    target = args[-1] if args else ""
    is_search = target.startswith("ytsearch")
    js_runtime = _detect_yt_dlp_js_runtime()

    yt_dlp_bin = shutil.which("yt-dlp")
    if yt_dlp_bin:
        cmd = [
            yt_dlp_bin,
            "--no-warnings",
            "--ignore-no-formats-error",
            "--dump-single-json",
            "--skip-download",
        ]
        if not is_search:
            cmd.append("--no-playlist")
        if js_runtime:
            cmd.extend(["--js-runtimes", js_runtime])
        cmd.extend(args)
        try:
            proc = subprocess.run(
                cmd,
                shell=False,
                capture_output=True,
                text=True,
                timeout=timeout_sec,
                check=False,
            )
            if proc.returncode != 0 or not (proc.stdout or "").strip():
                reason = _summarize_stderr(proc.stderr or proc.stdout)
                print(f"[診斷] yt-dlp 失敗（rc={proc.returncode}，target={target[:40]}）：{reason}")
                return None
            # 僅取最後一個 JSON 行以防偶發前綴訊息
            raw_out = proc.stdout.strip()
            try:
                parsed = json.loads(raw_out)
            except json.JSONDecodeError:
                last_brace = raw_out.rfind("\n{")
                if last_brace == -1:
                    print(f"[診斷] yt-dlp 回傳非 JSON（target={target[:40]}）")
                    return None
                parsed = json.loads(raw_out[last_brace + 1 :])
            return parsed if isinstance(parsed, dict) else None
        except subprocess.TimeoutExpired:
            print(f"[診斷] yt-dlp 逾時（>{timeout_sec}s，target={target[:40]}）")
            return None
        except (OSError, json.JSONDecodeError) as exc:
            print(f"[診斷] yt-dlp 執行例外（target={target[:40]}）：{exc}")
            return None

    try:
        import yt_dlp  # type: ignore
    except Exception:
        return None

    if not target:
        return None
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "ignore_no_formats_error": True,
        "noplaylist": not is_search,
        "socket_timeout": timeout_sec,
    }
    if js_runtime:
        opts["js_runtimes"] = {js_runtime: {}}
    if "--flat-playlist" in args:
        opts["extract_flat"] = True
    if "--write-comments" in args:
        opts["getcomments"] = True
        opts["extractor_args"] = {
            "youtube": {
                "max_comments": ["25", "15", "0", "0"],
                "comment_sort": ["top"],
            }
        }
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(target, download=False)
        return info if isinstance(info, dict) else None
    except Exception as exc:
        print(f"[診斷] yt_dlp 套件失敗（target={target[:40]}）：{str(exc)[:180]}")
        return None


def _build_youtube_comment_url(video_id: str, comment_id: str = "") -> str:
    vid = str(video_id or "").strip()
    if not _SAFE_YT_ID_RE.fullmatch(vid):
        return ""
    base = f"https://www.youtube.com/watch?v={vid}"
    cid = str(comment_id or "").strip()
    if cid and re.fullmatch(r"[A-Za-z0-9_\-\.]{1,80}", cid):
        return f"{base}&lc={quote(cid)}"
    return base


def _is_youtube_live_video(title: str, live_status: str = "", badges_text: str = "") -> bool:
    status = str(live_status or "").strip().lower()
    if status in ("is_live", "is_upcoming"):
        return True
    if "LIVE" in str(badges_text or "") or "直播中" in str(badges_text or ""):
        return True
    t = str(title or "")
    if re.search(r"(?:【\s*LIVE\s*】|\[\s*LIVE\s*\]|24\s*小時直播|重點直播|整點新聞.*直播|🔴)", t, re.IGNORECASE):
        return True
    return False


def _parse_youtube_like_count(raw: Any) -> int:
    if isinstance(raw, (int, float)):
        return max(0, int(raw))
    s = normalize_comment_text(raw).replace(",", "")
    if not s:
        return 0
    m = re.match(r"^(\d+(?:\.\d+)?)\s*([萬億KkMm]?)", s)
    if not m:
        return 0
    val = float(m.group(1))
    unit = m.group(2)
    if unit == "萬":
        val *= 10_000
    elif unit == "億":
        val *= 100_000_000
    elif unit in ("k", "K"):
        val *= 1_000
    elif unit in ("m", "M"):
        val *= 1_000_000
    return max(0, int(val))


def _fetch_youtube_html(url: str, timeout_sec: int = 10) -> str:
    if not is_safe_youtube_url(url):
        return ""
    return _fetch_public_html(
        url,
        headers={
            "User-Agent": _PTT_HEADERS["User-Agent"],
            "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
            "Cookie": "CONSENT=YES+cb.20210328-17-p0.en+FX+417",
        },
        timeout_sec=timeout_sec,
        max_bytes=2_500_000,
    )


def _extract_yt_initial_data(html_text: str) -> dict[str, Any] | None:
    if not html_text:
        return None
    m = re.search(r"var\s+ytInitialData\s*=\s*(\{.*?\});</script>", html_text, re.DOTALL)
    if not m:
        m = re.search(r'window\["ytInitialData"\]\s*=\s*(\{.*?\});</script>', html_text, re.DOTALL)
    if not m:
        return None
    try:
        parsed = json.loads(m.group(1))
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def parse_youtube_search_html(html_text: str, max_items: int = 10) -> list[dict[str, str]]:
    """從 YouTube 搜尋結果 HTML 的 `ytInitialData` 解析非直播影片清單。"""
    data = _extract_yt_initial_data(html_text)
    if not data:
        return []
    out: list[dict[str, str]] = []
    seen: set[str] = set()

    def _walk(node: Any) -> None:
        if len(out) >= max_items:
            return
        if isinstance(node, dict):
            vr = node.get("videoRenderer")
            if isinstance(vr, dict):
                vid = str(vr.get("videoId") or "").strip()
                title = "".join(
                    str(r.get("text") or "")
                    for r in ((vr.get("title") or {}).get("runs") or [])
                    if isinstance(r, dict)
                )
                channel = "".join(
                    str(r.get("text") or "")
                    for r in ((vr.get("ownerText") or {}).get("runs") or [])
                    if isinstance(r, dict)
                )
                badges_text = json.dumps(vr.get("badges") or [], ensure_ascii=False)
                if (
                    vid
                    and _SAFE_YT_ID_RE.fullmatch(vid)
                    and vid not in seen
                    and not _is_youtube_live_video(title, badges_text=badges_text)
                ):
                    seen.add(vid)
                    vurl = _build_youtube_comment_url(vid)
                    if vurl:
                        out.append({
                            "id": vid,
                            "url": vurl,
                            "title": normalize_comment_text(title),
                            "channel": normalize_comment_text(channel),
                        })
                        return
            for val in node.values():
                _walk(val)
        elif isinstance(node, list):
            for elem in node:
                _walk(elem)

    _walk(data)
    return out


def _find_comment_continuation_token(node: Any) -> str:
    if isinstance(node, dict):
        if node.get("sectionIdentifier") == "comment-item-section" or node.get("targetId") == "comments-section":
            m = re.search(r'"token"\s*:\s*"([^"]+)"', json.dumps(node))
            if m:
                return m.group(1)
        for val in node.values():
            found = _find_comment_continuation_token(val)
            if found:
                return found
    elif isinstance(node, list):
        for elem in node:
            found = _find_comment_continuation_token(elem)
            if found:
                return found
    return ""


def parse_youtube_innertube_comments(
    payload: dict[str, Any],
    *,
    video_id: str,
    video_url: str,
    video_title: str,
    channel: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_comments: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
) -> list[dict[str, Any]]:
    """解析 YouTube InnerTube `youtubei/v1/next` 回傳的頂層熱門留言（嚴格只留前 N 字）。"""
    if not isinstance(payload, dict):
        return []
    mutations = (
        ((payload.get("frameworkUpdates") or {}).get("entityBatchUpdate") or {}).get("mutations")
        or []
    )
    if not isinstance(mutations, list):
        return []

    raw_rows: list[dict[str, Any]] = []
    for mu in mutations:
        if not isinstance(mu, dict):
            continue
        cp = (mu.get("payload") or {}).get("commentEntityPayload")
        if not isinstance(cp, dict):
            continue
        props = cp.get("properties") if isinstance(cp.get("properties"), dict) else {}
        cid = str(props.get("commentId") or "").strip()
        # 跳過回覆留言（YouTube 回覆 ID 必含 `.`）
        if "." in cid:
            continue
        content_obj = props.get("content") if isinstance(props.get("content"), dict) else {}
        raw_text = str(content_obj.get("content") or "").strip()
        if _is_low_signal_comment(raw_text, is_ptt=False):
            continue
        author_obj = cp.get("author") if isinstance(cp.get("author"), dict) else {}
        toolbar = cp.get("toolbar") if isinstance(cp.get("toolbar"), dict) else {}
        likes = _parse_youtube_like_count(toolbar.get("likeCountNotliked") or 0)
        posted_ts = _parse_comment_timestamp(props.get("publishedTimeText") or "")
        raw_rows.append({
            "id": cid,
            "text": raw_text,
            "author": _sanitize_comment_author(author_obj.get("displayName") or ""),
            "likes": likes,
            "posted_ts": posted_ts,
        })

    raw_rows.sort(
        key=lambda x: x["likes"] + _compute_comment_recency_bonus(x.get("posted_ts")) * 5,
        reverse=True,
    )
    results: list[dict[str, Any]] = []
    seen_texts: set[str] = set()
    for c in raw_rows:
        excerpt, truncated = slice_comment_excerpt(c["text"], max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = _comment_dedup_key(excerpt)
        if not dedup_key or dedup_key in seen_texts:
            continue
        seen_texts.add(dedup_key)
        comment_url = _build_youtube_comment_url(video_id, c["id"]) or video_url
        if not is_safe_youtube_url(comment_url):
            comment_url = video_url
        entry: dict[str, Any] = {
            "platform": "youtube",
            "source_label": f"YouTube · {channel[:12]}" if channel else "YouTube",
            "excerpt": excerpt,
            "truncated": truncated,
            "url": comment_url,
            "title": normalize_comment_text(video_title)[:80],
            "likes": c["likes"],
        }
        if c.get("author"):
            entry["author"] = c["author"]
        if c.get("posted_ts") is not None:
            entry["posted_ts"] = c["posted_ts"]
        results.append(entry)
        if len(results) >= max_comments:
            break
    return results


def _fetch_youtube_comments_via_innertube(
    video_url: str,
    *,
    fallback_title: str = "",
    fallback_channel: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_comments: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
    timeout_sec: int = 12,
) -> list[dict[str, Any]]:
    """不依賴 JS runtime 或影片格式求解，直接透過 YouTube InnerTube 讀取頂層留言。"""
    if not is_safe_youtube_url(video_url):
        return []
    watch_url = video_url if "hl=" in video_url else f"{video_url}{'&' if '?' in video_url else '?'}hl=zh-TW"
    watch_html = _fetch_youtube_html(watch_url, timeout_sec=timeout_sec)
    if not watch_html:
        return []
    if "Sign in to confirm" in watch_html or "confirm you’re not a bot" in watch_html:
        print(f"[診斷] YouTube watch 頁觸發機器人驗證（url={video_url[:55]}）")
        return []

    key_m = re.search(r'"INNERTUBE_API_KEY":"([^"]+)"', watch_html)
    ver_m = re.search(r'"INNERTUBE_CLIENT_VERSION":"([^"]+)"', watch_html)
    init_data = _extract_yt_initial_data(watch_html)
    if not (key_m and ver_m and init_data):
        return []

    token = _find_comment_continuation_token(init_data)
    if not token:
        return []

    vid_m = re.search(r"[?&]v=([A-Za-z0-9_\-]{6,20})", video_url)
    video_id = vid_m.group(1) if vid_m else ""
    next_url = f"https://www.youtube.com/youtubei/v1/next?key={quote(key_m.group(1))}"
    payload = {
        "context": {
            "client": {
                "clientName": "WEB",
                "clientVersion": ver_m.group(1),
                "hl": "zh-TW",
                "gl": "TW",
            }
        },
        "continuation": token,
    }
    req = Request(
        next_url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "User-Agent": _PTT_HEADERS["User-Agent"],
            "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
        },
    )
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            ndata = json.loads(resp.read(1_500_000).decode("utf-8", errors="ignore"))
    except Exception:
        return []

    return parse_youtube_innertube_comments(
        ndata,
        video_id=video_id,
        video_url=video_url,
        video_title=fallback_title,
        channel=fallback_channel,
        snippet_max_chars=snippet_max_chars,
        max_comments=max_comments,
    )


def _extract_yt_dlp_comments_from_info(
    info: dict[str, Any],
    *,
    video_url: str,
    fallback_title: str,
    snippet_max_chars: int,
    max_comments: int,
    seen_texts: set[str],
) -> list[dict[str, Any]]:
    vid = str(info.get("id") or "").strip()
    video_title = normalize_comment_text(info.get("title") or fallback_title)
    channel = normalize_comment_text(info.get("channel") or info.get("uploader") or "")
    raw_comments = info.get("comments") if isinstance(info.get("comments"), list) else []
    video_fallback_ts = _parse_comment_timestamp(info.get("timestamp") or info.get("upload_date"))

    top_level: list[dict[str, Any]] = []
    for c in raw_comments:
        if not isinstance(c, dict):
            continue
        parent = str(c.get("parent") or "root").strip()
        if parent and parent != "root":
            continue
        raw_text = str(c.get("text") or "").strip()
        if _is_low_signal_comment(raw_text, is_ptt=False):
            continue
        c_ts = _parse_comment_timestamp(c.get("timestamp") or c.get("_time_text"))
        if c_ts is None:
            c_ts = video_fallback_ts
        top_level.append({
            "text": raw_text,
            "id": str(c.get("id") or "").strip(),
            "author": _sanitize_comment_author(c.get("author") or ""),
            "likes": _parse_youtube_like_count(c.get("like_count") or 0),
            "posted_ts": c_ts,
        })

    top_level.sort(
        key=lambda x: x["likes"] + _compute_comment_recency_bonus(x.get("posted_ts")) * 5,
        reverse=True,
    )
    out: list[dict[str, Any]] = []
    for c in top_level:
        excerpt, truncated = slice_comment_excerpt(c["text"], max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = _comment_dedup_key(excerpt)
        if not dedup_key or dedup_key in seen_texts:
            continue
        seen_texts.add(dedup_key)
        comment_url = _build_youtube_comment_url(vid, c["id"]) or video_url
        if not is_safe_youtube_url(comment_url):
            comment_url = video_url
        entry: dict[str, Any] = {
            "platform": "youtube",
            "source_label": f"YouTube · {channel[:12]}" if channel else "YouTube",
            "excerpt": excerpt,
            "truncated": truncated,
            "url": comment_url,
            "title": video_title[:80],
            "likes": c["likes"],
        }
        if c.get("author"):
            entry["author"] = c["author"]
        if c.get("posted_ts") is not None:
            entry["posted_ts"] = c["posted_ts"]
        out.append(entry)
        if len(out) >= max_comments:
            break
    return out


def fetch_youtube_hot_comments(
    ev: dict[str, Any],
    *,
    max_videos: int = DEFAULT_MAX_YT_VIDEOS,
    max_comments: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    timeout_sec: int = 20,
) -> list[dict[str, Any]]:
    """
    搜尋相關非直播新聞影片並擷取熱門頂層留言（嚴格只留前 N 字）：
    - 優先使用 `yt-dlp`（含 `--ignore-no-formats-error` 與 JS runtime 自動偵測）。
    - 若 `yt-dlp` 無法搜尋或留言擷取受阻，自動降級為直連 YouTube 搜尋 HTML + InnerTube API。
    """
    match_terms, tag = _build_match_terms(ev, max_terms=6)
    candidate_videos: list[tuple[str, str, str]] = []
    seen_urls: set[str] = set()

    for u in _extract_existing_youtube_urls(ev):
        candidate_videos.append((u, normalize_comment_text(ev.get("title") or ""), ""))
        seen_urls.add(u)

    if not candidate_videos:
        queries = _build_youtube_search_queries(ev)
        if not queries:
            return []
        max_scan = max(4, max_videos * 3)
        for query in queries:
            raw_entries: list[dict[str, str]] = []
            search_target = f"ytsearch{max_scan}:{query}"
            search_data = _run_yt_dlp_json(["--flat-playlist", search_target], timeout_sec=timeout_sec)
            yt_entries = (search_data or {}).get("entries") if isinstance(search_data, dict) else []
            for entry in yt_entries or []:
                if not isinstance(entry, dict):
                    continue
                vid = str(entry.get("id") or "").strip()
                vtitle = normalize_comment_text(entry.get("title") or "")
                vchan = normalize_comment_text(entry.get("channel") or entry.get("uploader") or "")
                if _is_youtube_live_video(vtitle, str(entry.get("live_status") or "")):
                    continue
                vurl = _build_youtube_comment_url(vid)
                if vurl:
                    raw_entries.append({"url": vurl, "title": vtitle, "channel": vchan})

            # 若 yt-dlp 搜尋失敗或無結果，改以直連 YouTube 搜尋 HTML 備援
            if not raw_entries:
                search_url = f"https://www.youtube.com/results?search_query={quote(query)}&hl=zh-TW&gl=TW"
                search_html = _fetch_youtube_html(search_url, timeout_sec=min(12, timeout_sec))
                for entry in parse_youtube_search_html(search_html, max_items=max_scan):
                    raw_entries.append({
                        "url": entry["url"],
                        "title": entry["title"],
                        "channel": entry.get("channel", ""),
                    })

            scored: list[tuple[int, str, str, str]] = []
            for entry in raw_entries:
                vurl = entry["url"]
                if vurl in seen_urls:
                    continue
                overlap = _extract_keyword_overlap_score(entry["title"], match_terms, tag=tag)
                if overlap <= 0 and match_terms:
                    continue
                scored.append((overlap, vurl, entry["title"], entry.get("channel", "")))
            scored.sort(key=lambda row: row[0], reverse=True)
            for _, vurl, vtitle, vchan in scored[:max_scan]:
                seen_urls.add(vurl)
                candidate_videos.append((vurl, vtitle, vchan))
            if len(candidate_videos) >= max_videos:
                break

    if not candidate_videos:
        print(f"[診斷] YouTube 搜尋無符合非直播影片（tag={tag or '無'}）")
        return []

    results: list[dict[str, Any]] = []
    seen_texts: set[str] = set()
    attempted_videos = 0
    yt_dlp_hits = 0
    innertube_hits = 0
    max_attempts = max(max_videos, min(len(candidate_videos), max_videos + 2))

    for vurl, fallback_title, fallback_channel in candidate_videos:
        if attempted_videos >= max_attempts or len(results) >= max_comments:
            break
        if not is_safe_youtube_url(vurl):
            continue
        attempted_videos += 1
        needed = max_comments - len(results)

        got: list[dict[str, Any]] = []
        info = _run_yt_dlp_json(
            [
                "--write-comments",
                "--extractor-args",
                "youtube:max_comments=25,15,0,0",
                "--extractor-args",
                "youtube:comment_sort=top",
                vurl,
            ],
            timeout_sec=timeout_sec,
        )
        if isinstance(info, dict):
            got = _extract_yt_dlp_comments_from_info(
                info,
                video_url=vurl,
                fallback_title=fallback_title,
                snippet_max_chars=snippet_max_chars,
                max_comments=needed,
                seen_texts=seen_texts,
            )
            if got:
                yt_dlp_hits += len(got)

        # yt-dlp 未取得留言時（如雲端 IP 格式/挑戰受阻），以 InnerTube 頂層留言 API 備援
        if not got:
            it_got = _fetch_youtube_comments_via_innertube(
                vurl,
                fallback_title=fallback_title,
                fallback_channel=fallback_channel,
                snippet_max_chars=snippet_max_chars,
                max_comments=needed,
                timeout_sec=min(12, timeout_sec),
            )
            for row in it_got:
                if _append_unique_comment(got, seen_texts, row, limit=needed):
                    pass
            if got:
                innertube_hits += len(got)

        results.extend(got)

    print(
        f"[社群留言] YouTube：候選影片={len(candidate_videos)}｜實查={attempted_videos}"
        f"｜yt-dlp={yt_dlp_hits}｜InnerTube={innertube_hits}｜保留={len(results)}"
    )
    results.sort(
        key=lambda x: int(x.get("likes") or 0) + _compute_comment_recency_bonus(x.get("posted_ts")) * 5,
        reverse=True,
    )
    return results[:max_comments]


def _parse_ptt_nrec(raw_nrec: str) -> int:
    text = _strip_html(raw_nrec).strip()
    if not text:
        return 0
    if text == "爆":
        return 100
    if text.startswith("X"):
        # 噓爆文章直接降權為負值
        return -100 if text == "XX" else -10
    try:
        return int(text)
    except ValueError:
        return 0


def _fetch_ptt_html(url: str, timeout_sec: int = 10) -> str:
    if not is_safe_ptt_url(url):
        return ""
    return _fetch_public_html(url, headers=_PTT_HEADERS, timeout_sec=timeout_sec, max_bytes=512_000)


def parse_ptt_search_results(html_text: str, board: str) -> list[dict[str, Any]]:
    """從 PTT 看板搜尋頁 HTML 解析文章清單與推文數。"""
    if not html_text or not _SAFE_BOARD_RE.fullmatch(board):
        return []
    posts: list[dict[str, Any]] = []
    for block in _PTT_RENT_RE.findall(html_text):
        m_link = _PTT_TITLE_LINK_RE.search(block)
        if not m_link:
            continue
        rel_path = m_link.group(1).strip()
        title = _strip_html(m_link.group(2))
        if not title or title.startswith("Re:") or "[公告]" in title:
            continue
        m_nrec = _PTT_NREC_RE.search(block)
        nrec = _parse_ptt_nrec(m_nrec.group(1) if m_nrec else "")
        if nrec < 0:
            # 跳過噓爆爭議文
            continue
        full_url = f"https://www.ptt.cc{rel_path}"
        if not is_safe_ptt_url(full_url):
            continue
        post_entry: dict[str, Any] = {
            "board": board,
            "title": title,
            "url": full_url,
            "nrec": nrec,
        }
        post_ts = _parse_comment_timestamp(rel_path)
        if post_ts is not None:
            post_entry["posted_ts"] = post_ts
        posts.append(post_entry)
    return posts


def parse_ptt_push_comments(
    html_text: str,
    *,
    post_url: str,
    post_title: str,
    board: str,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_per_post: int = 4,
) -> list[dict[str, Any]]:
    """
    解析 PTT 文章 HTML 中的熱門推文：
    - 合併同一帳號緊鄰的接續推文（`推`/`→`），避免長論述被斷成半句。
    - 嚴格只取前 `snippet_max_chars`（100）字並標記 `truncated`。
    """
    if not html_text or not is_safe_ptt_url(post_url):
        return []

    post_ts = _parse_comment_timestamp(post_url)
    default_year = datetime.fromtimestamp(post_ts, tz=_TAIPEI_TZ).year if post_ts is not None else None
    grouped_pushes: list[dict[str, Any]] = []
    for m in _PTT_PUSH_RE.finditer(html_text):
        tag = _strip_html(m.group(1)).strip()
        userid = _strip_html(m.group(2)).strip()
        raw_content = _strip_html(m.group(3)).strip()
        if raw_content.startswith(":"):
            raw_content = raw_content[1:].strip()
        elif raw_content.startswith("："):
            raw_content = raw_content[1:].strip()
        if not raw_content:
            continue
        tail_slice = html_text[m.end() : m.end() + 200]
        end_div = tail_slice.find("</div>")
        if end_div >= 0:
            tail_slice = tail_slice[:end_div]
        m_dt = _PTT_PUSH_IPDATETIME_RE.search(tail_slice)
        push_ts = _parse_comment_timestamp(_strip_html(m_dt.group(1)), default_year=default_year) if m_dt else None
        if push_ts is None:
            push_ts = post_ts
        # 若為同帳號緊鄰且前則未滿 100 字的接續推文，視同同一段留言合併（上限仍會在切片時截斷於 100 字）
        if (
            grouped_pushes
            and grouped_pushes[-1]["userid"] == userid
            and tag in ("→", "推")
            and grouped_pushes[-1]["tag"] in ("→", "推")
            and len(grouped_pushes[-1]["text"]) < snippet_max_chars
        ):
            grouped_pushes[-1]["text"] = f"{grouped_pushes[-1]['text']} {raw_content}".strip()
            grouped_pushes[-1]["line_count"] += 1
            if push_ts is not None:
                grouped_pushes[-1]["posted_ts"] = push_ts
        else:
            grouped_pushes.append({
                "userid": userid,
                "tag": tag,
                "text": raw_content,
                "line_count": 1,
                "posted_ts": push_ts,
            })

    # 計算重複相似詞句出現次數作為熱度輔助，並優先保留「推」、具實質語意且較近期的留言
    text_counts = Counter(
        _comment_dedup_key(g["text"])
        for g in grouped_pushes
        if not _is_low_signal_comment(g["text"], is_ptt=True)
    )
    candidates: list[tuple[int, dict[str, Any]]] = []
    seen_keys: set[str] = set()
    for g in grouped_pushes:
        if g["tag"] == "噓":
            # 略過純噓文，降低情緒對立與辱罵噪音進入候選池
            continue
        if _is_low_signal_comment(g["text"], is_ptt=True):
            continue
        excerpt, truncated = slice_comment_excerpt(g["text"], max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = _comment_dedup_key(excerpt)
        if not dedup_key or dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)
        c_ts = g.get("posted_ts")
        score = (
            (3 if g["tag"] == "推" else 1)
            + min(3, g["line_count"])
            + min(3, text_counts.get(dedup_key, 1) - 1)
            + (2 if 14 <= len(excerpt) <= 100 else 0)
            + _compute_comment_recency_bonus(c_ts)
        )
        ptt_entry: dict[str, Any] = {
            "platform": "ptt",
            "source_label": f"PTT {board}",
            "excerpt": excerpt,
            "truncated": truncated,
            "url": post_url,
            "title": normalize_comment_text(post_title)[:80],
            "likes": max(1, text_counts.get(dedup_key, 1)),
        }
        author = _sanitize_comment_author(g.get("userid") or "")
        if author:
            ptt_entry["author"] = author
        if c_ts is not None:
            ptt_entry["posted_ts"] = c_ts
        candidates.append((score, ptt_entry))

    candidates.sort(key=lambda pair: pair[0], reverse=True)
    return [row for _, row in candidates[:max_per_post]]


def _pick_forum_search_term(ev: dict[str, Any], keywords: list[str], tag: str) -> str:
    """選擇適合論壇／社群搜尋的完整關鍵字（優先使用明確 `search_keywords`，放寬至 16 字）。"""
    explicit = ev.get("search_keywords")
    if isinstance(explicit, list):
        for raw_k in explicit:
            cleaned = re.sub(r"[^\u4e00-\u9fffA-Za-z0-9]", "", normalize_comment_text(raw_k))
            if 2 <= len(cleaned) <= 16 and cleaned not in _STOP_QUERY_TOKENS:
                return cleaned
    if 2 <= len(tag) <= 10 and tag not in _STOP_QUERY_TOKENS:
        return tag
    if keywords:
        return keywords[0]
    return tag


def _build_forum_search_queries(
    ev: dict[str, Any],
    keywords: list[str],
    tag: str,
    *,
    max_queries: int = 3,
    max_len: int = 26,
) -> list[str]:
    """
    建立由長而精準到短而保底的論壇搜尋詞清單：
    1. 多詞組合查詢（例如「電價審議 立法院」），提高事件精準度。
    2. 單一完整關鍵詞（最長 16 字）。
    3. 剝離新聞尾綴後的核心詞作為最終保底。
    """
    queries: list[str] = []
    seen: set[str] = set()

    def _add(raw_q: str) -> None:
        q = normalize_comment_text(raw_q)[:max_len].strip()
        if len(q) >= 2 and q not in _STOP_QUERY_TOKENS and q.lower() not in seen:
            seen.add(q.lower())
            queries.append(q)

    clean_terms: list[str] = []
    term_seen: set[str] = set()
    explicit = ev.get("search_keywords") if isinstance(ev.get("search_keywords"), list) else []
    for raw_k in [*explicit, tag, *keywords]:
        cleaned = re.sub(r"[^\u4e00-\u9fffA-Za-z0-9\-]", "", normalize_comment_text(raw_k))
        if 2 <= len(cleaned) <= 16 and cleaned not in _STOP_QUERY_TOKENS and cleaned.lower() not in term_seen:
            term_seen.add(cleaned.lower())
            clean_terms.append(cleaned)

    if len(clean_terms) >= 2:
        t1, t2 = clean_terms[0], clean_terms[1]
        if t1 not in t2 and t2 not in t1 and len(f"{t1} {t2}") <= max_len:
            _add(f"{t1} {t2}")

    primary = _pick_forum_search_term(ev, keywords, tag)
    if primary:
        _add(primary)
        stripped = _strip_formal_news_suffix(primary)
        if stripped and stripped != primary and len(stripped) >= 2:
            _add(stripped)

    for term in clean_terms:
        if len(queries) >= max_queries:
            break
        _add(term)

    return queries[:max_queries]


def fetch_ptt_hot_comments(
    ev: dict[str, Any],
    *,
    boards: tuple[str, ...] | list[str] = DEFAULT_PTT_BOARDS,
    max_boards: int = DEFAULT_MAX_PTT_BOARDS,
    max_posts_per_board: int = DEFAULT_MAX_PTT_POSTS_PER_BOARD,
    max_comments: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    timeout_sec: int = 10,
) -> list[dict[str, Any]]:
    """
    依新聞分類動態排序 PTT 多看板並交錯取樣：
    - 優先以較長的多詞組合查詢精準命中事件，無結果時才退回單詞／去尾綴核心詞。
    - 避免被單一看板（如 Gossiping）單篇文章塞滿全部名額，並納入發文日期近期權重。
    """
    match_terms, tag = _build_match_terms(ev, max_terms=6)
    search_terms = _build_forum_search_queries(ev, match_terms, tag, max_queries=3, max_len=26)
    if not search_terms:
        return []
    search_term = search_terms[0]

    valid_boards = [b.strip() for b in boards if _SAFE_BOARD_RE.fullmatch(str(b or "").strip())]
    prioritized_boards = _prioritize_boards_by_category(
        valid_boards,
        str(ev.get("category") or ""),
        _PTT_CATEGORY_BOARDS,
    )
    scanned_boards = prioritized_boards[:max_boards]

    posts_by_board: dict[str, list[tuple[int, dict[str, Any]]]] = {}
    used_term = search_term
    for term in search_terms:
        used_term = term
        term_terms = match_terms if term in match_terms else [*match_terms, term]
        for board in scanned_boards:
            search_url = f"https://www.ptt.cc/bbs/{quote(board)}/search?q={quote(term)}"
            search_html = _fetch_ptt_html(search_url, timeout_sec=timeout_sec)
            if not search_html:
                continue
            posts = parse_ptt_search_results(search_html, board=board)
            scored_board: list[tuple[int, dict[str, Any]]] = []
            for post in posts:
                overlap = _extract_keyword_overlap_score(post["title"], term_terms, tag=tag)
                if overlap <= 0:
                    continue
                recency = _compute_comment_recency_bonus(post.get("posted_ts"))
                rank_score = overlap * 10 + min(100, int(post.get("nrec") or 0)) + recency
                scored_board.append((rank_score, post))
            if scored_board:
                scored_board.sort(key=lambda row: row[0], reverse=True)
                posts_by_board[board] = scored_board[:max_posts_per_board]
        if posts_by_board:
            break

    # 依看板交錯挑選文章（每板先取最高分第 1 篇，再補第 2 篇），確保多板能被實查
    ordered_posts: list[dict[str, Any]] = []
    board_order = sorted(posts_by_board.keys(), key=lambda b: posts_by_board[b][0][0], reverse=True)
    max_depth = max((len(v) for v in posts_by_board.values()), default=0)
    for depth in range(max_depth):
        for board in board_order:
            bucket = posts_by_board[board]
            if depth < len(bucket):
                ordered_posts.append(bucket[depth][1])

    max_fetch_posts = max(3, min(len(ordered_posts), max(max_boards, max_posts_per_board * 3)))
    post_buckets: list[list[dict[str, Any]]] = []
    hit_boards: list[str] = []
    for post in ordered_posts[:max_fetch_posts]:
        post_html = _fetch_ptt_html(post["url"], timeout_sec=timeout_sec)
        if not post_html:
            continue
        parsed = parse_ptt_push_comments(
            post_html,
            post_url=post["url"],
            post_title=post["title"],
            board=post["board"],
            snippet_max_chars=snippet_max_chars,
            max_per_post=max(2, max_comments),
        )
        if not parsed:
            continue
        for row in parsed:
            row["likes"] = max(int(row.get("likes") or 1), int(post.get("nrec") or 0))
        post_buckets.append(parsed)
        if post["board"] not in hit_boards:
            hit_boards.append(post["board"])

    # 第一輪每篇文章最多取 2 則交錯，避免單一熱門文章獨佔全部名額；不足時第二輪補齊
    results: list[dict[str, Any]] = []
    seen_texts: set[str] = set()
    per_post_cap = 2 if len(post_buckets) >= 2 else max_comments
    for idx in range(per_post_cap):
        for bucket in post_buckets:
            if idx < len(bucket):
                _append_unique_comment(results, seen_texts, bucket[idx], limit=max_comments)
                if len(results) >= max_comments:
                    break
        if len(results) >= max_comments:
            break
    if len(results) < max_comments:
        for bucket in post_buckets:
            for row in bucket:
                _append_unique_comment(results, seen_texts, row, limit=max_comments)
                if len(results) >= max_comments:
                    break
            if len(results) >= max_comments:
                break

    print(
        f"[社群留言] PTT：查詢={used_term}｜實查板={','.join(scanned_boards)}"
        f"｜命中板={','.join(hit_boards) or '無'}｜保留={len(results)}"
    )
    return results[:max_comments]


def _plurk_id_to_base36(plurk_id: int) -> str:
    chars = "0123456789abcdefghijklmnopqrstuvwxyz"
    num = int(plurk_id)
    if num <= 0:
        return ""
    out = ""
    while num > 0:
        num, rem = divmod(num, 36)
        out = chars[rem] + out
    return out


def _clean_plurk_text(raw: Any) -> str:
    text = normalize_comment_text(raw)
    text = re.sub(r"\[emo\d+\]", "", text)
    text = re.sub(r"https?://\S+", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def parse_plurk_search_results(
    payload: dict[str, Any],
    *,
    keywords: list[str] | None = None,
    tag: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_items: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
) -> list[dict[str, Any]]:
    """解析 Plurk `Search/search2` JSON 回傳為候選熱評（排除色情標記、純網址與低訊號內容）。"""
    if not isinstance(payload, dict):
        return []
    plurks = payload.get("plurks") if isinstance(payload.get("plurks"), list) else []
    users = payload.get("users") if isinstance(payload.get("users"), dict) else {}
    kws = keywords or []
    scored: list[tuple[int, dict[str, Any]]] = []
    seen_texts: set[str] = set()

    for p in plurks:
        if not isinstance(p, dict):
            continue
        if p.get("porn"):
            continue
        try:
            pid = int(p.get("plurk_id") or 0)
        except (TypeError, ValueError):
            continue
        b36 = _plurk_id_to_base36(pid)
        if not b36:
            continue
        post_url = f"https://www.plurk.com/p/{b36}"
        if not is_safe_plurk_url(post_url):
            continue
        cleaned = _clean_plurk_text(p.get("content_raw") or "")
        if _is_low_signal_comment(cleaned, is_ptt=False):
            continue
        overlap = _extract_keyword_overlap_score(cleaned, kws, tag=tag) if kws else 1
        if kws and overlap <= 0:
            continue
        excerpt, truncated = slice_comment_excerpt(cleaned, max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = _comment_dedup_key(excerpt)
        if not dedup_key or dedup_key in seen_texts:
            continue
        seen_texts.add(dedup_key)

        try:
            fav = max(0, int(p.get("favorite_count") or 0))
            rp = max(0, int(p.get("replurkers_count") or 0))
            resp_cnt = max(0, int(p.get("response_count") or 0))
        except (TypeError, ValueError):
            fav = rp = resp_cnt = 0

        owner_key = str(p.get("owner_id") or p.get("user_id") or "")
        user_obj = users.get(owner_key) if isinstance(users.get(owner_key), dict) else {}
        nick = str(user_obj.get("nick_name") or "").strip()
        disp = str(user_obj.get("display_name") or "").strip()
        author = ""
        if nick.lower() != "anonymous":
            author = _sanitize_comment_author(disp or nick)

        posted_ts = _parse_comment_timestamp(p.get("posted") or "")
        engagement = fav * 2 + rp * 2 + min(20, resp_cnt)
        score = (
            overlap * 10
            + engagement
            + (2 if 14 <= len(excerpt) <= 100 else 0)
            + _compute_comment_recency_bonus(posted_ts)
        )
        entry: dict[str, Any] = {
            "platform": "plurk",
            "source_label": "Plurk 噗浪",
            "excerpt": excerpt,
            "truncated": truncated,
            "url": post_url,
            "title": excerpt[:40],
            "likes": max(1, fav + rp + resp_cnt),
        }
        if author:
            entry["author"] = author
        if posted_ts is not None:
            entry["posted_ts"] = posted_ts
        scored.append((score, entry))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [row for _, row in scored[:max_items]]


def fetch_plurk_hot_comments(
    ev: dict[str, Any],
    *,
    max_comments: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    timeout_sec: int = 10,
) -> list[dict[str, Any]]:
    """透過 Plurk 公開 `Search/search2` JSON API 擷取相關台灣社群貼文候選（含節流與限流冷卻）。"""
    global _PLURK_LAST_REQ_TS, _PLURK_COOLDOWN_UNTIL
    now_mono = time.monotonic()
    if now_mono < _PLURK_COOLDOWN_UNTIL:
        remain = int(max(1, _PLURK_COOLDOWN_UNTIL - now_mono))
        print(f"[診斷] Plurk 冷卻中（剩約 {remain}s），本次略過")
        return []

    match_terms, tag = _build_match_terms(ev, max_terms=6)
    plurk_queries = _build_forum_search_queries(ev, match_terms, tag, max_queries=2, max_len=24)
    search_term = plurk_queries[0] if plurk_queries else ""
    if not search_term or len(search_term) < 2:
        return []

    elapsed = now_mono - _PLURK_LAST_REQ_TS
    if _PLURK_LAST_REQ_TS > 0 and elapsed < _PLURK_MIN_INTERVAL_SEC:
        time.sleep(_PLURK_MIN_INTERVAL_SEC - elapsed)
    _PLURK_LAST_REQ_TS = time.monotonic()

    form_bytes = f"query={quote(search_term)}&offset=0&sort=top".encode("utf-8")
    req = Request(
        "https://www.plurk.com/Search/search2",
        headers={
            "User-Agent": _PTT_HEADERS["User-Agent"],
            "X-Requested-With": "XMLHttpRequest",
            "Content-Type": "application/x-www-form-urlencoded",
            "Referer": "https://www.plurk.com/search",
            "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
        },
        data=form_bytes,
    )
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            payload = json.loads(resp.read(512_000).decode("utf-8", errors="ignore"))
    except HTTPError as exc:
        body = ""
        try:
            body = exc.read(300).decode("utf-8", errors="ignore")
        except Exception:
            pass
        if exc.code in (400, 429) and ("rate-limit" in body.lower() or exc.code == 429):
            _PLURK_COOLDOWN_UNTIL = time.monotonic() + _PLURK_COOLDOWN_SEC
            print(f"[診斷] Plurk 觸發頻率限制（HTTP {exc.code}），進入 {int(_PLURK_COOLDOWN_SEC)}s 冷卻避免連撞")
        else:
            print(f"[診斷] Plurk 搜尋失敗（HTTP {exc.code}，query={search_term}）")
        return []
    except Exception as exc:
        print(f"[診斷] Plurk 搜尋例外（query={search_term}）：{str(exc)[:100]}")
        return []

    parsed = parse_plurk_search_results(
        payload,
        keywords=match_terms,
        tag=tag,
        snippet_max_chars=snippet_max_chars,
        max_items=max_comments,
    )
    print(f"[社群留言] Plurk：查詢={search_term}｜保留={len(parsed)}")
    return parsed


_BAHA_SEARCH_LINK_RE = re.compile(
    r'<h2[^>]*class="[^"]*search-result_title[^"]*"[^>]*>\s*'
    r'<a[^>]*href="(https://forum\.gamer\.com\.tw/C\.php\?bsn=\d+&(?:amp;)?snA=\d+)"[^>]*>(.*?)</a>',
    re.DOTALL | re.IGNORECASE,
)
_BAHA_COMMENT_RE = re.compile(
    r'<a[^>]*class="[^"]*reply-content__user[^"]*"[^>]*>(.*?)</a>\s*'
    r'<article[^>]*class="[^"]*reply-content__article[^"]*"[^>]*>(.*?)</article>',
    re.DOTALL | re.IGNORECASE,
)


def _fetch_bahamut_html(url: str, timeout_sec: int = 10) -> str:
    parsed = urlparse(url)
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in _ALLOWED_BAHAMUT_HOSTS:
        return ""
    return _fetch_public_html(
        url,
        headers={
            "User-Agent": _PTT_HEADERS["User-Agent"],
            "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
        },
        timeout_sec=timeout_sec,
        max_bytes=512_000,
    )


def parse_bahamut_search_results(html_text: str, bsn: int) -> list[dict[str, Any]]:
    """從巴哈姆特哈啦區搜尋頁 HTML 解析討論串清單。"""
    if not html_text or "兒少保護警示" in html_text[:2000]:
        return []
    label = _BAHAMUT_BOARD_LABELS.get(int(bsn), f"板{bsn}")
    posts: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for raw_url, raw_title in _BAHA_SEARCH_LINK_RE.findall(html_text):
        url = html.unescape(raw_url).strip()
        if not is_safe_bahamut_url(url) or url in seen_urls:
            continue
        title = _strip_html(raw_title)
        if not title:
            continue
        seen_urls.add(url)
        posts.append({
            "bsn": int(bsn),
            "board_label": label,
            "title": title,
            "url": url,
        })
    return posts


def parse_bahamut_comments(
    html_text: str,
    *,
    post_url: str,
    post_title: str,
    board_label: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_per_post: int = 4,
) -> list[dict[str, Any]]:
    """解析巴哈姆特討論串 `C.php` 中的留言（優先採用 HOT 熱門留言）。"""
    if not html_text or not is_safe_bahamut_url(post_url) or "兒少保護警示" in html_text[:2000]:
        return []
    scored: list[tuple[int, dict[str, Any]]] = []
    seen_texts: set[str] = set()
    for raw_user, raw_article in _BAHA_COMMENT_RE.findall(html_text):
        is_hot = "comment_hot-tag" in raw_article
        m_content = re.search(
            r'<span[^>]*class="[^"]*comment_content[^"]*"[^>]*>(.*?)</span>',
            raw_article,
            re.DOTALL | re.IGNORECASE,
        )
        raw_text = _strip_html(m_content.group(1) if m_content else re.sub(r'<span[^>]*class="[^"]*comment_hot-tag[^"]*"[^>]*>.*?</span>', "", raw_article, flags=re.DOTALL | re.IGNORECASE))
        raw_text = re.sub(r"^(?:#B\d+:\d+#\s*)+", "", raw_text).strip()
        if _is_low_signal_comment(raw_text, is_ptt=False):
            continue
        excerpt, truncated = slice_comment_excerpt(raw_text, max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = _comment_dedup_key(excerpt)
        if not dedup_key or dedup_key in seen_texts:
            continue
        seen_texts.add(dedup_key)
        author = _sanitize_comment_author(_strip_html(raw_user))
        m_baha_ts = re.search(
            r'(?:data-tip|title)="([^"]*(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}/\d{1,2}\s+\d{1,2}:\d{2}|昨天|前天|今天|前)[^"]*)"|'
            r'<[^>]*class="[^"]*(?:edittime|comment_time|posttime|date)[^"]*"[^>]*>(.*?)</',
            raw_article,
            re.DOTALL | re.IGNORECASE,
        )
        baha_ts = (
            _parse_comment_timestamp(_strip_html(m_baha_ts.group(1) or m_baha_ts.group(2) or ""))
            if m_baha_ts
            else None
        )
        score = (
            (10 if is_hot else 1)
            + (2 if 14 <= len(excerpt) <= 100 else 0)
            + _compute_comment_recency_bonus(baha_ts)
        )
        entry: dict[str, Any] = {
            "platform": "bahamut",
            "source_label": f"巴哈姆特 · {board_label}" if board_label else "巴哈姆特",
            "excerpt": excerpt,
            "truncated": truncated,
            "url": post_url,
            "title": normalize_comment_text(post_title)[:80],
            "likes": 10 if is_hot else 1,
        }
        if author:
            entry["author"] = author
        if baha_ts is not None:
            entry["posted_ts"] = baha_ts
        scored.append((score, entry))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [row for _, row in scored[:max_per_post]]


def fetch_bahamut_hot_comments(
    ev: dict[str, Any],
    *,
    boards: tuple[int, ...] | list[int] = DEFAULT_BAHAMUT_BOARDS,
    max_boards: int = DEFAULT_MAX_BAHAMUT_BOARDS,
    max_comments: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    timeout_sec: int = 10,
) -> list[dict[str, Any]]:
    """搜尋巴哈姆特公開非限制級看板並擷取 HOT 熱門留言候選（優先長複合查詢詞）。"""
    match_terms, tag = _build_match_terms(ev, max_terms=6)
    search_terms = _build_forum_search_queries(ev, match_terms, tag, max_queries=3, max_len=24)
    if not search_terms:
        return []

    prioritized_boards = _prioritize_boards_by_category(
        boards,
        str(ev.get("category") or ""),
        _BAHAMUT_CATEGORY_BOARDS,
    )
    matched_posts: list[tuple[int, dict[str, Any]]] = []
    for search_term in search_terms:
        for raw_bsn in prioritized_boards[:max_boards]:
            try:
                bsn = int(raw_bsn)
            except (TypeError, ValueError):
                continue
            search_url = f"https://forum.gamer.com.tw/search.php?bsn={bsn}&q={quote(search_term)}"
            search_html = _fetch_bahamut_html(search_url, timeout_sec=timeout_sec)
            if not search_html:
                continue
            posts = parse_bahamut_search_results(search_html, bsn=bsn)
            for post in posts:
                overlap = _extract_keyword_overlap_score(post["title"], match_terms, tag=tag)
                if overlap <= 0:
                    continue
                matched_posts.append((overlap, post))
        if matched_posts:
            break

    matched_posts.sort(key=lambda row: row[0], reverse=True)
    results: list[dict[str, Any]] = []
    seen_texts: set[str] = set()
    for _, post in matched_posts[:3]:
        thread_html = _fetch_bahamut_html(post["url"], timeout_sec=timeout_sec)
        if not thread_html:
            continue
        parsed = parse_bahamut_comments(
            thread_html,
            post_url=post["url"],
            post_title=post["title"],
            board_label=post["board_label"],
            snippet_max_chars=snippet_max_chars,
            max_per_post=max(2, max_comments),
        )
        for row in parsed:
            _append_unique_comment(results, seen_texts, row, limit=max_comments)
            if len(results) >= max_comments:
                return results
    return results[:max_comments]


_DCARD_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
    "Referer": "https://www.dcard.tw/f",
}


def _dcard_http_get(url: str, *, timeout_sec: int = 10, expect_json: bool = True) -> Any:
    """
    透過 `curl_cffi`（偽裝瀏覽器 TLS/JA3 指紋以繞過基礎 Cloudflare 防護）優先抓取 Dcard；
    若未安裝 `curl_cffi` 則回退標準 `urllib`。
    """
    if not (
        url.startswith("https://www.dcard.tw/")
        or url.startswith("https://dcard.tw/")
        or url.startswith("https://www.bing.com/")
        or url.startswith("https://html.duckduckgo.com/")
        or url.startswith("https://news.google.com/")
    ):
        return None

    try:
        from curl_cffi import requests as cffi_requests  # type: ignore

        for impersonate in ("chrome131", "chrome124", "chrome"):
            try:
                resp = cffi_requests.get(
                    url,
                    headers=_DCARD_HEADERS if "dcard.tw" in url else {"User-Agent": _DCARD_HEADERS["User-Agent"], "Accept-Language": "zh-TW,zh;q=0.9"},
                    impersonate=impersonate,
                    timeout=timeout_sec,
                )
                if resp.status_code == 200:
                    return resp.json() if expect_json else resp.text
                if resp.status_code in (403, 429):
                    continue
                return None
            except Exception:
                continue
        return None
    except ImportError:
        pass

    req = Request(
        url,
        headers=_DCARD_HEADERS if "dcard.tw" in url else {"User-Agent": _DCARD_HEADERS["User-Agent"], "Accept-Language": "zh-TW,zh;q=0.9"},
    )
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            raw = resp.read(1_000_000).decode("utf-8", errors="ignore")
            return json.loads(raw) if expect_json else raw
    except Exception:
        return None


def _decode_bing_redirect_url(raw_url: str) -> str:
    """解開 Bing 搜尋結果中的 `/ck/a?...&u=a1<base64>` 或 `apiclick.aspx?url=...` 轉址包裝。"""
    import base64
    from urllib.parse import parse_qs

    unesc = html.unescape(str(raw_url or "").strip())
    if "bing.com/news/apiclick.aspx" in unesc:
        qs = parse_qs(urlparse(unesc).query)
        targets = qs.get("url") or []
        if targets:
            return str(targets[0]).strip()
    if "/ck/a" in unesc:
        m = re.search(r"[?&]u=a1([A-Za-z0-9_\-]+)", unesc)
        if m:
            b64 = m.group(1)
            b64 += "=" * (-len(b64) % 4)
            try:
                return base64.urlsafe_b64decode(b64).decode("utf-8", errors="ignore").strip()
            except Exception:
                return ""
    return unesc


def extract_dcard_post_refs_from_text(text: str, max_items: int = 8) -> list[dict[str, str]]:
    """從搜尋引擎 HTML/RSS 或文字中擷取安全的 Dcard 文章 ID 與標準網址。"""
    if not text:
        return []
    out: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    # 先解碼可能出現的 Bing redirect base64
    expanded = [text]
    for m_b64 in re.finditer(r"u=a1([A-Za-z0-9_\-]+)", text):
        decoded = _decode_bing_redirect_url(f"https://www.bing.com/ck/a?u=a1{m_b64.group(1)}")
        if "dcard.tw" in decoded:
            expanded.append(decoded)
    blob = "\n".join(expanded)
    for forum, pid in _DCARD_URL_EXTRACT_RE.findall(blob):
        if pid in seen_ids:
            continue
        forum_clean = forum.strip().lower()
        canonical_url = f"https://www.dcard.tw/f/{forum_clean}/p/{pid}"
        if not is_safe_dcard_url(canonical_url):
            continue
        seen_ids.add(pid)
        out.append({
            "id": pid,
            "forum": forum_clean,
            "url": canonical_url,
            "title": "",
        })
        if len(out) >= max_items:
            break
    return out


def parse_dcard_comments_json(
    raw_comments: Any,
    *,
    post_id: str,
    forum: str = "trending",
    post_title: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_per_post: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
) -> list[dict[str, Any]]:
    """
    解析 Dcard `/service/api/v2/posts/{id}/comments?popular=true` JSON 陣列：
    - 嚴格依 `likeCount`（愛心數）進行降冪排序，精準挑出最熱門留言。
    - 略過隱藏／刪除／低訊號留言，並嚴格截斷至前 `snippet_max_chars`（100）字。
    """
    if not isinstance(raw_comments, list) or not re.fullmatch(r"\d{6,12}", str(post_id or "")):
        return []
    forum_slug = forum.strip().lower() if re.fullmatch(r"[A-Za-z0-9_]{2,32}", str(forum or "").strip()) else "trending"
    board_label = _DCARD_BOARD_LABELS.get(forum_slug, forum_slug)
    post_url = f"https://www.dcard.tw/f/{forum_slug}/p/{post_id}"
    if not is_safe_dcard_url(post_url):
        return []

    rows: list[dict[str, Any]] = []
    for c in raw_comments:
        if not isinstance(c, dict):
            continue
        if c.get("hidden") or c.get("hiddenByAuthor") or c.get("withMeta"):
            continue
        content = normalize_comment_text(c.get("content") or "")
        if _is_low_signal_comment(content, is_ptt=False):
            continue
        try:
            like_count = max(0, int(c.get("likeCount") or 0))
        except (TypeError, ValueError):
            like_count = 0
        try:
            floor = max(0, int(c.get("floor") or 0))
        except (TypeError, ValueError):
            floor = 0
        author_raw = (
            c.get("personaUid")
            or c.get("school")
            or c.get("department")
            or ""
        )
        author = _sanitize_comment_author(author_raw)
        if author and re.fullmatch(r"[A-Za-z0-9_.\-]{2,28}", author) and c.get("personaUid"):
            author = f"@{author}"
        rows.append({
            "content": content,
            "likeCount": like_count,
            "floor": floor,
            "author": author,
            "posted_ts": _parse_comment_timestamp(c.get("createdAt") or c.get("updatedAt") or ""),
        })

    # 依愛心數＋近期日期權重降冪排序
    rows.sort(
        key=lambda x: (x["likeCount"] + _compute_comment_recency_bonus(x.get("posted_ts")) * 2, len(x["content"])),
        reverse=True,
    )

    results: list[dict[str, Any]] = []
    seen_texts: set[str] = set()
    for r in rows:
        excerpt, truncated = slice_comment_excerpt(r["content"], max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = _comment_dedup_key(excerpt)
        if not dedup_key or dedup_key in seen_texts:
            continue
        seen_texts.add(dedup_key)
        comment_url = f"{post_url}#b{r['floor']}" if r["floor"] > 0 else post_url
        if not is_safe_dcard_url(comment_url):
            comment_url = post_url
        entry: dict[str, Any] = {
            "platform": "dcard",
            "source_label": f"Dcard {board_label}",
            "excerpt": excerpt,
            "truncated": truncated,
            "url": comment_url,
            "title": normalize_comment_text(post_title)[:80],
            "likes": r["likeCount"],
        }
        if r["author"]:
            entry["author"] = r["author"]
        if r.get("posted_ts") is not None:
            entry["posted_ts"] = r["posted_ts"]
        results.append(entry)
        if len(results) >= max_per_post:
            break
    return results


def _fetch_dcard_comments_via_playwright(
    post_url: str,
    post_id: str,
    *,
    timeout_sec: int = 18,
) -> list[dict[str, Any]] | None:
    """
    可選的 Playwright 備援（僅在環境已安裝 `playwright` 且 API 直連被 Cloudflare 擋下時啟用）：
    攔截瀏覽器 Network 回傳的 `/service/api/v2/posts/{id}/comments` JSON，或讀取渲染後 DOM 節點。
    """
    try:
        from playwright.sync_api import sync_playwright  # type: ignore
    except ImportError:
        return None
    if not is_safe_dcard_url(post_url):
        return None

    captured_comments: list[dict[str, Any]] = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(
                user_agent=_DCARD_HEADERS["User-Agent"],
                locale="zh-TW",
            )
            page = context.new_page()

            def _on_response(resp: Any) -> None:
                try:
                    if f"/posts/{post_id}/comments" in resp.url and resp.status == 200:
                        data = resp.json()
                        if isinstance(data, list):
                            captured_comments.extend(data)
                except Exception:
                    return

            page.on("response", _on_response)
            page.goto(post_url, wait_until="domcontentloaded", timeout=timeout_sec * 1000)
            page.wait_for_timeout(4000)
            if not captured_comments:
                # DOM 備援：讀取已渲染留言文字節點
                texts = page.evaluate(
                    """() => Array.from(document.querySelectorAll('[data-key*="comment"], article section div[class*="comment"]'))
                    .map(el => (el.innerText || '').trim())
                    .filter(t => t.length >= 10 && t.length <= 500)
                    .slice(0, 20)"""
                )
                for idx, txt in enumerate(texts or []):
                    captured_comments.append({"content": str(txt), "likeCount": 0, "floor": idx + 1})
            browser.close()
        return captured_comments or None
    except Exception as exc:
        print(f"[診斷] Dcard Playwright 備援失敗（post={post_id}）：{str(exc)[:140]}")
        return None


def parse_dcard_bing_news_rss(
    xml_text: str,
    *,
    keywords: list[str],
    tag: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_items: int = 3,
) -> list[dict[str, Any]]:
    """
    從 Bing News RSS（查詢 `"Dcard" {關鍵字}`）解析報導轉引的 Dcard 網友討論片段。
    僅保留明確提及 Dcard／卡友／原PO 且與新聞高度重疊的項目，並標記為 `Dcard 轉引`。
    """
    if not xml_text:
        return []
    scored: list[tuple[int, dict[str, Any]]] = []
    seen_texts: set[str] = set()

    for m in re.finditer(r"<item>(.*?)</item>", xml_text, re.DOTALL | re.IGNORECASE):
        blk = m.group(1)
        m_t = re.search(r"<title>(.*?)</title>", blk, re.DOTALL | re.IGNORECASE)
        m_l = re.search(r"<link>(.*?)</link>", blk, re.DOTALL | re.IGNORECASE)
        m_d = re.search(r"<description>(.*?)</description>", blk, re.DOTALL | re.IGNORECASE)
        m_p = re.search(r"<pubDate>(.*?)</pubDate>", blk, re.DOTALL | re.IGNORECASE)
        title = _strip_html(m_t.group(1)) if m_t else ""
        desc = _strip_html(m_d.group(1)) if m_d else ""
        pub_ts = _parse_comment_timestamp(_strip_html(m_p.group(1))) if m_p else None
        raw_link = _decode_bing_redirect_url(m_l.group(1) if m_l else "")
        if not raw_link or not is_safe_dcard_cited_news_url(raw_link):
            continue
        combined = f"{title} {desc}"
        # 須明確提及 Dcard／卡友／原PO，避免混入一般無關報導
        if not re.search(r"(?:Dcard|dcard|卡友|狄卡|原\s*PO)", combined):
            continue
        overlap = _extract_keyword_overlap_score(combined, keywords, tag=tag)
        if keywords and overlap <= 0:
            continue
        snippet_src = desc if len(desc) >= 16 else title
        snippet_src = re.sub(r"^(?:記者[^／/]{1,12}[／/][^ ]{2,10}\s*)", "", snippet_src).strip()
        if _is_low_signal_comment(snippet_src, is_ptt=False):
            continue
        excerpt, truncated = slice_comment_excerpt(snippet_src, max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = _comment_dedup_key(excerpt)
        if not dedup_key or dedup_key in seen_texts:
            continue
        seen_texts.add(dedup_key)
        entry: dict[str, Any] = {
            "platform": "dcard",
            "source_label": "Dcard 轉引",
            "excerpt": excerpt,
            "truncated": truncated,
            "url": raw_link,
            "title": normalize_comment_text(title)[:80],
            "likes": 1,
        }
        if pub_ts is not None:
            entry["posted_ts"] = pub_ts
        score = overlap * 10 + _compute_comment_recency_bonus(pub_ts)
        scored.append((score, entry))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [row for _, row in scored[:max_items]]


def fetch_dcard_hot_comments(
    ev: dict[str, Any],
    *,
    boards: tuple[str, ...] | list[str] = DEFAULT_DCARD_BOARDS,
    max_boards: int = DEFAULT_MAX_DCARD_BOARDS,
    max_comments: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    timeout_sec: int = 12,
    use_playwright: bool = True,
) -> list[dict[str, Any]]:
    """
    多策略擷取 Dcard 相關熱門留言：
    1. 以去新聞尾綴之口語化多關鍵字呼叫 Dcard API v2（搜尋 API + 依分類排序看板熱門貼文）取得文章 ID。
    2. 若直連受阻，改由 Bing / DuckDuckGo 搜尋 `site:dcard.tw/f` 挖掘文章 ID。
    3. 依文章 ID 呼叫 `.../service/api/v2/posts/{id}/comments?popular=true`（受阻時可選 Playwright 攔截），並依 `likeCount` 降冪排序。
    4. 若 Cloudflare 全面擋下直連，輪替查詢 Bing News RSS（`Dcard` / `卡友` / `Dcard 網友`）擷取明確轉引片段。
    """
    match_terms, tag = _build_match_terms(ev, max_terms=6)
    dcard_queries = _build_dcard_search_queries(ev, match_terms, tag)
    if not dcard_queries:
        return []
    overlap_terms = [*match_terms, *[q for q in dcard_queries if q not in match_terms]]
    # 搜尋 API 與搜尋引擎優先使用較長的多詞組合，提高事件精準度
    dcard_search_terms: list[str] = []
    if len(dcard_queries) >= 2:
        combo = f"{dcard_queries[0]} {dcard_queries[1]}"[:28].strip()
        if combo not in dcard_queries:
            dcard_search_terms.append(combo)
    dcard_search_terms.extend(dcard_queries)

    candidate_posts: list[tuple[int, dict[str, str]]] = []
    seen_pids: set[str] = set()

    def _add_post(pid: str, forum: str, title: str, url: str, bonus: int = 0) -> None:
        if pid in seen_pids or not re.fullmatch(r"\d{6,12}", str(pid)):
            return
        forum_slug = forum.strip().lower() if re.fullmatch(r"[A-Za-z0-9_]{2,32}", str(forum or "").strip()) else "trending"
        post_url = url if is_safe_dcard_url(url) else f"https://www.dcard.tw/f/{forum_slug}/p/{pid}"
        if not is_safe_dcard_url(post_url):
            return
        overlap = _extract_keyword_overlap_score(title, overlap_terms, tag=tag) if title else 1
        if title and overlap_terms and overlap <= 0:
            return
        seen_pids.add(pid)
        candidate_posts.append((overlap * 10 + bonus, {
            "id": str(pid),
            "forum": forum_slug,
            "title": normalize_comment_text(title),
            "url": post_url,
        }))

    # 1A. Dcard v2 搜尋 API（優先組合關鍵字，再退回單詞）
    used_query = dcard_search_terms[0]
    for q in dcard_search_terms[:2]:
        used_query = q
        search_api_url = f"https://www.dcard.tw/service/api/v2/search/posts?query={quote(q)}&limit=10"
        api_posts = _dcard_http_get(search_api_url, timeout_sec=timeout_sec, expect_json=True)
        if isinstance(api_posts, list):
            for p in api_posts:
                if not isinstance(p, dict):
                    continue
                pid = str(p.get("id") or "").strip()
                forum = str(p.get("forumAlias") or "trending").strip()
                title = str(p.get("title") or "").strip()
                likes = int(p.get("likeCount") or 0) if str(p.get("likeCount") or "").isdigit() else 0
                recency = _compute_comment_recency_bonus(_parse_comment_timestamp(p.get("createdAt") or p.get("updatedAt") or ""))
                _add_post(pid, forum, title, f"https://www.dcard.tw/f/{forum}/p/{pid}", bonus=min(20, likes // 5) + recency)
        if candidate_posts:
            break

    # 1B. 若搜尋 API 無結果，依新聞分類優先順序巡覽熱門看板列表
    if not candidate_posts:
        prioritized_boards = _prioritize_boards_by_category(
            boards,
            str(ev.get("category") or ""),
            _DCARD_CATEGORY_BOARDS,
        )
        for raw_board in prioritized_boards[:max_boards]:
            board = str(raw_board or "").strip().lower()
            if not re.fullmatch(r"[A-Za-z0-9_]{2,32}", board):
                continue
            board_url = f"https://www.dcard.tw/service/api/v2/forums/{quote(board)}/posts?popular=true&limit=25"
            b_posts = _dcard_http_get(board_url, timeout_sec=timeout_sec, expect_json=True)
            if not isinstance(b_posts, list):
                continue
            for p in b_posts:
                if not isinstance(p, dict):
                    continue
                likes = int(p.get("likeCount") or 0) if str(p.get("likeCount") or "").isdigit() else 0
                _add_post(
                    str(p.get("id") or "").strip(),
                    board,
                    str(p.get("title") or "").strip(),
                    f"https://www.dcard.tw/f/{board}/p/{p.get('id')}",
                    bonus=min(20, likes // 5),
                )

    # 2. 第三方搜尋引擎（Bing / DuckDuckGo）挖掘 Dcard 文章 ID
    if not candidate_posts:
        for q in dcard_search_terms[:2]:
            for engine_url in (
                f"https://www.bing.com/search?mkt=zh-TW&setlang=zh-Hant&q={quote(f'site:dcard.tw/f {q}')}",
                f"https://html.duckduckgo.com/html/?q={quote(f'site:dcard.tw/f {q}')}",
            ):
                raw_html = _dcard_http_get(engine_url, timeout_sec=min(10, timeout_sec), expect_json=False)
                if isinstance(raw_html, str) and raw_html:
                    for ref in extract_dcard_post_refs_from_text(raw_html, max_items=6):
                        _add_post(ref["id"], ref["forum"], ref.get("title", ""), ref["url"], bonus=1)
                if candidate_posts:
                    used_query = q
                    break
            if candidate_posts:
                break

    candidate_posts.sort(key=lambda row: row[0], reverse=True)
    results: list[dict[str, Any]] = []
    seen_texts: set[str] = set()
    via_api = 0
    via_playwright = 0

    for _, post in candidate_posts[:3]:
        pid = post["id"]
        comments_url = f"https://www.dcard.tw/service/api/v2/posts/{pid}/comments?popular=true&limit=30"
        raw_comments = _dcard_http_get(comments_url, timeout_sec=timeout_sec, expect_json=True)
        used_pw = False
        if not isinstance(raw_comments, list) and use_playwright:
            raw_comments = _fetch_dcard_comments_via_playwright(post["url"], pid, timeout_sec=max(12, timeout_sec))
            used_pw = bool(raw_comments)
        if not isinstance(raw_comments, list):
            continue
        parsed = parse_dcard_comments_json(
            raw_comments,
            post_id=pid,
            forum=post["forum"],
            post_title=post["title"],
            snippet_max_chars=snippet_max_chars,
            max_per_post=max(2, max_comments),
        )
        for row in parsed:
            if _append_unique_comment(results, seen_texts, row, limit=max_comments):
                if used_pw:
                    via_playwright += 1
                else:
                    via_api += 1
            if len(results) >= max_comments:
                break
        if len(results) >= max_comments:
            break

    # 4. 最終保底：輪替查詢 Bing News RSS（Dcard / 卡友 / Dcard 網友）擷取明確轉引片段
    via_news = 0
    if not results:
        rss_queries: list[str] = []
        for q in dcard_queries[:2]:
            rss_queries.append(f"Dcard {q}")
            rss_queries.append(f"Dcard 網友 {q}")
        rss_queries.append(f"卡友 {dcard_queries[0]}")
        for rq in rss_queries[:4]:
            news_rss_url = f"https://www.bing.com/news/search?format=rss&mkt=zh-TW&q={quote(rq)}"
            rss_xml = _dcard_http_get(news_rss_url, timeout_sec=min(10, timeout_sec), expect_json=False)
            if isinstance(rss_xml, str) and rss_xml:
                news_rows = parse_dcard_bing_news_rss(
                    rss_xml,
                    keywords=overlap_terms,
                    tag=tag,
                    snippet_max_chars=snippet_max_chars,
                    max_items=min(3, max_comments),
                )
                for row in news_rows:
                    if _append_unique_comment(results, seen_texts, row, limit=min(3, max_comments)):
                        via_news += 1
            if results:
                used_query = rq
                break

    print(
        f"[社群留言] Dcard：查詢={used_query}｜候選詞={','.join(dcard_search_terms)}｜候選貼文={len(candidate_posts)}"
        f"｜API={via_api}｜Playwright={via_playwright}｜新聞轉引={via_news}｜保留={len(results)}"
    )
    results.sort(
        key=lambda x: int(x.get("likes") or 0) + _compute_comment_recency_bonus(x.get("posted_ts")) * 2,
        reverse=True,
    )
    return results[:max_comments]


def _clean_threads_author(raw_user: Any) -> str:
    username = _sanitize_comment_author(str(raw_user or "").lstrip("@"))
    if not username:
        return ""
    if re.fullmatch(r"[A-Za-z0-9._]{1,32}", username):
        return f"@{username}"
    return username


def _extract_threads_int(val: Any) -> int:
    if isinstance(val, bool):
        return 0
    if isinstance(val, (int, float)):
        return max(0, int(val))
    s = str(val or "").strip().replace(",", "")
    if s.isdigit():
        return int(s)
    return 0


def _threads_json_request(
    url: str,
    *,
    headers: dict[str, str],
    method: str = "GET",
    body: dict[str, Any] | None = None,
    timeout_sec: int = 12,
    provider_label: str = "Threads",
) -> Any:
    """僅以 HTTPS 與 Request Header 傳遞金鑰，嚴禁將金鑰寫入網址或日誌。"""
    if not url.startswith("https://"):
        return None
    data_bytes = json.dumps(body).encode("utf-8") if body is not None else None
    req_headers = dict(headers)
    if data_bytes is not None:
        req_headers["Content-Type"] = "application/json"
    req = Request(url, headers=req_headers, data=data_bytes, method=method)
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            return json.loads(resp.read(1_000_000).decode("utf-8", errors="ignore"))
    except HTTPError as exc:
        print(f"[診斷] Threads（{provider_label}）失敗：HTTP {exc.code}")
        return None
    except Exception as exc:
        print(f"[診斷] Threads（{provider_label}）例外：{type(exc).__name__}")
        return None


def _finalize_threads_entries(
    rows: list[dict[str, Any]],
    *,
    keywords: list[str],
    tag: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_items: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
) -> list[dict[str, Any]]:
    scored: list[tuple[int, dict[str, Any]]] = []
    seen_keys: set[str] = set()
    for r in rows:
        raw_text = normalize_comment_text(r.get("text") or "")
        if _is_low_signal_comment(raw_text, is_ptt=False):
            continue
        post_url = str(r.get("url") or "").strip()
        if not is_safe_threads_url(post_url):
            continue
        overlap = _extract_keyword_overlap_score(raw_text, keywords, tag=tag) if (keywords or tag) else 1
        if (keywords or tag) and overlap <= 0:
            continue
        excerpt, truncated = slice_comment_excerpt(raw_text, max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = _comment_dedup_key(excerpt)
        if not dedup_key or dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)
        likes = max(0, int(r.get("likes") or 0))
        replies = max(0, int(r.get("replies") or 0))
        reposts = max(0, int(r.get("reposts") or 0))
        entry: dict[str, Any] = {
            "platform": "threads",
            "source_label": "Threads",
            "excerpt": excerpt,
            "truncated": truncated,
            "url": post_url,
            "title": excerpt[:40],
            "likes": max(1, likes + replies + reposts),
        }
        author = _clean_threads_author(r.get("author") or "")
        if author:
            entry["author"] = author
        posted_ts = r.get("posted_ts")
        if not isinstance(posted_ts, (int, float)):
            posted_ts = _parse_comment_timestamp(r.get("posted_at"))
        if posted_ts is not None:
            entry["posted_ts"] = float(posted_ts)
        score = (
            overlap * 10
            + min(40, likes // 2 + replies + reposts)
            + (2 if 14 <= len(excerpt) <= 100 else 0)
            + _compute_comment_recency_bonus(posted_ts)
        )
        scored.append((score, entry))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [row for _, row in scored[:max_items]]


def parse_threads_official_results(
    payload: Any,
    *,
    keywords: list[str] | None = None,
    tag: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_items: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
) -> list[dict[str, Any]]:
    """解析 Meta 官方 Threads API `GET /v1.0/keyword_search` 回傳 JSON。"""
    if not isinstance(payload, dict):
        return []
    data = payload.get("data")
    if not isinstance(data, list):
        return []
    rows: list[dict[str, Any]] = []
    for item in data:
        if not isinstance(item, dict):
            continue
        if item.get("is_reply"):
            continue
        text = str(item.get("text") or "").strip()
        url = str(item.get("permalink") or "").strip()
        username = str(item.get("username") or "").strip()
        if not url and username and re.fullmatch(r"[A-Za-z0-9._]{1,32}", username.lstrip("@")):
            code = str(item.get("shortcode") or "").strip()
            if re.fullmatch(r"[A-Za-z0-9_\-]{6,32}", code):
                url = f"https://www.threads.net/@{username.lstrip('@')}/post/{code}"
        rows.append({
            "text": text,
            "url": url,
            "author": username,
            "likes": _extract_threads_int(item.get("like_count") or item.get("likes") or 0),
            "replies": 1 if item.get("has_replies") else _extract_threads_int(item.get("reply_count") or 0),
            "reposts": _extract_threads_int(item.get("repost_count") or 0),
            "posted_ts": _parse_comment_timestamp(item.get("timestamp") or item.get("created_at") or ""),
        })
    return _finalize_threads_entries(
        rows,
        keywords=keywords or [],
        tag=tag,
        snippet_max_chars=snippet_max_chars,
        max_items=max_items,
    )


def _extract_threads_list_from_payload(payload: Any) -> list[dict[str, Any]]:
    if isinstance(payload, list):
        return [x for x in payload if isinstance(x, dict)]
    if isinstance(payload, dict):
        for key in ("posts", "threads", "data", "results", "items"):
            val = payload.get(key)
            if isinstance(val, list):
                return [x for x in val if isinstance(x, dict)]
            if isinstance(val, dict):
                for sub_key in ("posts", "threads", "items", "data"):
                    sub = val.get(sub_key)
                    if isinstance(sub, list):
                        return [x for x in sub if isinstance(x, dict)]
    return []


def parse_threads_third_party_results(
    payload: Any,
    *,
    keywords: list[str] | None = None,
    tag: str = "",
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_items: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
) -> list[dict[str, Any]]:
    """相容解析 ScrapeCreators（`GET /v1/threads/search`）與 Apify Threads Scraper JSON。"""
    items = _extract_threads_list_from_payload(payload)
    if not items:
        return []
    rows: list[dict[str, Any]] = []
    for item in items:
        # 支援嵌套 thread_items[0].post 結構
        post_obj = item
        if isinstance(item.get("post"), dict):
            post_obj = item["post"]
        elif isinstance(item.get("thread_items"), list) and item["thread_items"]:
            first = item["thread_items"][0]
            if isinstance(first, dict) and isinstance(first.get("post"), dict):
                post_obj = first["post"]

        caption_obj = post_obj.get("caption")
        raw_text = (
            post_obj.get("text")
            or (caption_obj.get("text") if isinstance(caption_obj, dict) else caption_obj)
            or post_obj.get("content")
            or item.get("text")
            or ""
        )
        user_obj = post_obj.get("user") if isinstance(post_obj.get("user"), dict) else {}
        author_obj = post_obj.get("author") if isinstance(post_obj.get("author"), dict) else {}
        username = (
            post_obj.get("username")
            or user_obj.get("username")
            or author_obj.get("username")
            or (post_obj.get("author") if isinstance(post_obj.get("author"), str) else "")
            or item.get("username")
            or ""
        )
        raw_url = (
            post_obj.get("permalink")
            or post_obj.get("url")
            or post_obj.get("post_url")
            or post_obj.get("link")
            or item.get("permalink")
            or item.get("url")
            or ""
        )
        url = str(raw_url or "").strip()
        if not url and username:
            code = str(post_obj.get("code") or post_obj.get("shortcode") or "").strip()
            clean_u = str(username).strip().lstrip("@")
            if re.fullmatch(r"[A-Za-z0-9._]{1,32}", clean_u) and re.fullmatch(r"[A-Za-z0-9_\-]{6,32}", code):
                url = f"https://www.threads.net/@{clean_u}/post/{code}"

        tp_info = post_obj.get("text_post_app_info") if isinstance(post_obj.get("text_post_app_info"), dict) else {}
        likes = _extract_threads_int(
            post_obj.get("like_count") or post_obj.get("likeCount") or post_obj.get("likes") or item.get("likes") or 0
        )
        replies = _extract_threads_int(
            post_obj.get("reply_count")
            or post_obj.get("replyCount")
            or post_obj.get("replies")
            or tp_info.get("direct_reply_count")
            or 0
        )
        reposts = _extract_threads_int(
            post_obj.get("repost_count")
            or post_obj.get("repostCount")
            or post_obj.get("reposts")
            or tp_info.get("repost_count")
            or 0
        )
        raw_ts = (
            post_obj.get("timestamp")
            or post_obj.get("taken_at")
            or post_obj.get("created_at")
            or post_obj.get("createdAt")
            or item.get("timestamp")
            or item.get("taken_at")
            or item.get("created_at")
            or ""
        )
        rows.append({
            "text": str(raw_text or "").strip(),
            "url": url,
            "author": str(username or "").strip(),
            "likes": likes,
            "replies": replies,
            "reposts": reposts,
            "posted_ts": _parse_comment_timestamp(raw_ts),
        })
    return _finalize_threads_entries(
        rows,
        keywords=keywords or [],
        tag=tag,
        snippet_max_chars=snippet_max_chars,
        max_items=max_items,
    )


def fetch_threads_hot_comments(
    ev: dict[str, Any],
    *,
    max_comments: int = DEFAULT_MAX_CANDIDATES_PER_PLATFORM,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    timeout_sec: int = 12,
) -> list[dict[str, Any]]:
    """
    依序透過以下已設定的環境變數金鑰擷取 Threads 公開熱門貼文（未設定金鑰時靜默略過）：
    1. 官方 Meta Threads API：`THREADS_ACCESS_TOKEN`（`GET /v1.0/keyword_search`）
    2. 第三方 ScrapeCreators：`SCRAPECREATORS_API_KEY`（`GET /v1/threads/search`）
    3. 第三方 Apify Actor：`APIFY_API_TOKEN`（選填 `APIFY_THREADS_ACTOR`，預設 `socialscrape~threads-search-scraper`）
    """
    official_token = os.environ.get("THREADS_ACCESS_TOKEN", "").strip()
    sc_api_key = os.environ.get("SCRAPECREATORS_API_KEY", "").strip()
    apify_token = os.environ.get("APIFY_API_TOKEN", "").strip()
    if not (official_token or sc_api_key or apify_token):
        return []

    match_terms, tag = _build_match_terms(ev, max_terms=6)
    queries = _build_dcard_search_queries(ev, match_terms, tag)
    if not queries:
        return []
    # 優先組合前 2 個關鍵詞提升 Threads 搜尋精準度
    search_term = " ".join(queries[:2])[:28].strip() if len(queries) >= 2 else queries[0]
    overlap_terms = [*match_terms, *[q for q in queries if q not in match_terms]]

    results: list[dict[str, Any]] = []
    source_used = "none"

    # 1. 官方 Meta Threads Keyword Search API
    if official_token and not results:
        official_url = (
            "https://graph.threads.net/v1.0/keyword_search"
            f"?q={quote(search_term)}&search_type=TOP"
            "&fields=id,text,media_type,permalink,timestamp,username,has_replies,is_quote_post,is_reply"
        )
        payload = _threads_json_request(
            official_url,
            headers={
                "Authorization": f"Bearer {official_token}",
                "Accept": "application/json",
            },
            timeout_sec=timeout_sec,
            provider_label="official",
        )
        if payload is not None:
            results = parse_threads_official_results(
                payload,
                keywords=overlap_terms,
                tag=tag,
                snippet_max_chars=snippet_max_chars,
                max_items=max_comments,
            )
            if results:
                source_used = "official"

    # 2. 第三方 ScrapeCreators REST API
    if sc_api_key and not results:
        sc_url = f"https://api.scrapecreators.com/v1/threads/search?query={quote(search_term)}"
        payload = _threads_json_request(
            sc_url,
            headers={
                "x-api-key": sc_api_key,
                "Accept": "application/json",
            },
            timeout_sec=timeout_sec,
            provider_label="scrapecreators",
        )
        if payload is not None:
            results = parse_threads_third_party_results(
                payload,
                keywords=overlap_terms,
                tag=tag,
                snippet_max_chars=snippet_max_chars,
                max_items=max_comments,
            )
            if results:
                source_used = "scrapecreators"

    # 3. 第三方 Apify Actor（sync dataset items）
    if apify_token and not results:
        raw_actor = os.environ.get("APIFY_THREADS_ACTOR", "").strip() or DEFAULT_APIFY_THREADS_ACTOR
        actor_id = raw_actor if _SAFE_APIFY_ACTOR_RE.fullmatch(raw_actor) else DEFAULT_APIFY_THREADS_ACTOR
        apify_url = f"https://api.apify.com/v2/actors/{quote(actor_id, safe='~')}/run-sync-get-dataset-items"
        payload = _threads_json_request(
            apify_url,
            headers={
                "Authorization": f"Bearer {apify_token}",
                "Accept": "application/json",
            },
            method="POST",
            body={
                "searchQueries": [search_term],
                "maxPosts": max(6, max_comments * 2),
            },
            timeout_sec=max(timeout_sec, 25),
            provider_label="apify",
        )
        if payload is not None:
            results = parse_threads_third_party_results(
                payload,
                keywords=overlap_terms,
                tag=tag,
                snippet_max_chars=snippet_max_chars,
                max_items=max_comments,
            )
            if results:
                source_used = "apify"

    print(f"[社群留言] Threads：查詢={search_term}｜來源={source_used}｜保留={len(results)}")
    return results[:max_comments]


def _interleave_by_platform(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """依出現順序將不同平台交錯排列，避免最終顯示全部擠在同一平台。"""
    if len(items) <= 1:
        return list(items)
    buckets: dict[str, list[dict[str, Any]]] = {}
    order: list[str] = []
    for item in items:
        plat = str(item.get("platform") or "").strip().lower()
        if plat not in buckets:
            buckets[plat] = []
            order.append(plat)
        buckets[plat].append(item)
    if len(order) <= 1:
        return list(items)
    out: list[dict[str, Any]] = []
    max_len = max(len(b) for b in buckets.values())
    for idx in range(max_len):
        for plat in order:
            if idx < len(buckets[plat]):
                out.append(buckets[plat][idx])
    return out


def _select_balanced_candidates(
    platform_buckets: list[list[dict[str, Any]]],
    *,
    max_total: int = DEFAULT_MAX_TOTAL_CANDIDATES,
    max_total_chars: int = DEFAULT_MAX_TOTAL_CANDIDATE_CHARS,
) -> list[dict[str, Any]]:
    """
    交錯挑選多平台候選留言，改以「送 AI 總字數預算」為主控（省 token 且短留言可自動多納）：
    - `max_total <= 0` 時不限制總則數，僅受 `max_total_chars`（預設 900 字）約束。
    - `max_total > 0` 時同時套用則數上限與字數上限（若 `max_total_chars <= 0` 則僅限則數）。
    - 若某平台下一則太長超出剩餘預算，會跳過它繼續檢查其他平台的較短留言以善用預算。
    """
    count_limit = int(max_total) if max_total and int(max_total) > 0 else 0
    char_limit = int(max_total_chars) if max_total_chars and int(max_total_chars) > 0 else 0
    active = [bucket for bucket in platform_buckets if bucket]
    if not active:
        return []
    selected: list[dict[str, Any]] = []
    used_chars = 0
    max_len = max(len(bucket) for bucket in active)
    for idx in range(max_len):
        for bucket in active:
            if idx >= len(bucket):
                continue
            row = bucket[idx]
            row_len = len(normalize_comment_text(row.get("excerpt") or ""))
            if row_len <= 0:
                continue
            if char_limit > 0 and selected and used_chars + row_len > char_limit:
                continue
            selected.append(row)
            used_chars += row_len
            if count_limit > 0 and len(selected) >= count_limit:
                return selected
            if char_limit > 0 and used_chars >= char_limit:
                return selected
    return selected


def build_comment_registry(
    candidates: list[dict[str, Any]],
    *,
    max_total: int = DEFAULT_MAX_TOTAL_CANDIDATES,
    max_total_chars: int = DEFAULT_MAX_TOTAL_CANDIDATE_CHARS,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
) -> tuple[dict[str, dict[str, Any]], list[str]]:
    """
    為候選留言指派確定性短 ID（`YT1..N`、`PTT1..N`、`PLK1..N`、`BH1..N`、`DC1..N`），
    並強制驗證單則百字上限與總送審字數預算。回傳 `(registry, ordered_ids)`。
    """
    registry: dict[str, dict[str, Any]] = {}
    ordered_ids: list[str] = []
    counters = {p: 0 for p in _SUPPORTED_PLATFORMS}
    count_limit = int(max_total) if max_total and int(max_total) > 0 else 0
    char_limit = int(max_total_chars) if max_total_chars and int(max_total_chars) > 0 else 0
    used_chars = 0

    for item in candidates or []:
        if count_limit > 0 and len(ordered_ids) >= count_limit:
            break
        if not isinstance(item, dict):
            continue
        platform = str(item.get("platform") or "").strip().lower()
        if platform not in _PLATFORM_ID_PREFIX:
            continue
        url = str(item.get("url") or "").strip()
        src_label = normalize_comment_text(item.get("source_label") or _PLATFORM_DEFAULT_LABEL[platform])[:28]
        if not _is_safe_comment_external_url(url, platform=platform, source_label=src_label):
            continue
        excerpt, re_truncated = slice_comment_excerpt(item.get("excerpt") or "", max_chars=snippet_max_chars)
        if not excerpt:
            continue
        if char_limit > 0 and ordered_ids and used_chars + len(excerpt) > char_limit:
            continue
        truncated = bool(item.get("truncated", False) or re_truncated)
        counters[platform] += 1
        prefix = _PLATFORM_ID_PREFIX[platform]
        cid = f"{prefix}{counters[platform]}"
        reg_entry: dict[str, Any] = {
            "id": cid,
            "platform": platform,
            "source_label": src_label,
            "excerpt": excerpt,
            "truncated": truncated,
            "url": url,
            "title": normalize_comment_text(item.get("title") or "")[:80],
            "likes": max(0, int(item.get("likes") or 0)),
        }
        author = _sanitize_comment_author(item.get("author") or "")
        if author:
            reg_entry["author"] = author
        raw_ts = item.get("posted_ts")
        if isinstance(raw_ts, (int, float)):
            reg_entry["posted_ts"] = float(raw_ts)
        registry[cid] = reg_entry
        ordered_ids.append(cid)
        used_chars += len(excerpt)

    return registry, ordered_ids


def _format_comment_filter_prompt(
    ev: dict[str, Any],
    registry: dict[str, dict[str, Any]],
    ordered_ids: list[str],
) -> str:
    primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
    title = normalize_comment_text(ev.get("title") or primary.get("title") or "")
    context = compact_text(
        str(ev.get("digest") or primary.get("summary") or ""),
        max_chars=260,
    )
    category = normalize_comment_text(ev.get("category") or "")
    tag = normalize_comment_text(ev.get("tag") or "")
    match_terms, _ = _build_match_terms(ev, max_terms=6)
    ref_ts, has_event_ts = _extract_event_ref_ts(ev)

    lines = [
        f"新聞標題：{title}",
    ]
    if category:
        lines.append(f"新聞分類：{category}")
    if tag:
        lines.append(f"新聞標籤：{tag}")
    if match_terms:
        lines.append(f"比對關鍵詞：{'、'.join(match_terms[:6])}")
    if has_event_ts:
        lines.append(f"新聞時間：{datetime.fromtimestamp(ref_ts, tz=_TAIPEI_TZ).strftime('%Y-%m-%d %H:%M')}")
    if context:
        lines.append(f"新聞摘要：{context}")
    lines.append(
        "\n審核重點提醒：請以「高度相關性」為最高權重，只保留明確針對上述具體事件本身發表討論的留言；"
        "凡僅泛談大主題、只撞到單一關鍵字、討論過去舊聞或無直接對應關係者，一律剔除。"
    )
    lines.append("\n候選熱門留言（僅前百字原文，請勿改寫，僅回覆保留 ID 清單）：")
    for cid in ordered_ids:
        rec = registry[cid]
        age_label = _format_comment_age_label(rec.get("posted_ts"), ref_ts=ref_ts)
        meta = f"{rec['source_label']} | {age_label}" if age_label else rec["source_label"]
        # 以明確標籤包覆不可信外部留言，避免提示詞注入
        lines.append(f"[{cid}] ({meta}) 「{rec['excerpt']}」")
    return "\n".join(lines)


_ANONYMOUS_COMMENT_AUTHORS = frozenset({
    "匿名",
    "匿名用戶",
    "匿名使用者",
    "匿名網友",
    "匿名者",
    "某網友",
    "網友",
    "路人",
    "卡友",
    "dcard卡友",
    "dcard網友",
    "原po",
    "anonymous",
    "anon",
    "unknown",
    "user",
    "guest",
    "deleted",
    "[deleted]",
    "（匿名）",
    "(匿名)",
})


def _author_dedup_key(item: dict[str, Any]) -> str:
    """
    產生「同平台同作者」去重鍵；若作者為空、匿名通用名稱或 Dcard 未具名校系標籤，
    則回傳空字串以避免誤將不同網友合併。
    """
    platform = str(item.get("platform") or "").strip().lower()
    raw_author = _sanitize_comment_author(item.get("author") or "")
    if not raw_author:
        return ""
    # Dcard 僅有具 @ 前綴的卡稱（personaUid）能唯一識別單一作者，純校系名稱可能多人共用
    if platform == "dcard" and not raw_author.startswith("@"):
        return ""
    norm = raw_author.lstrip("@").strip().lower()
    if not norm or norm in _ANONYMOUS_COMMENT_AUTHORS:
        return ""
    return f"{platform}:{norm}"


def _comment_heat_sort_key(item: dict[str, Any]) -> tuple[int, float]:
    """同作者比較熱門度時的排序鍵：優先比較 likes，同分時以較新的 posted_ts 優先。"""
    try:
        likes = max(0, int(item.get("likes") or 0))
    except (TypeError, ValueError):
        likes = 0
    raw_ts = item.get("posted_ts")
    if isinstance(raw_ts, (int, float)) and not isinstance(raw_ts, bool):
        posted_ts = float(raw_ts)
    else:
        posted_ts = 0.0
    return (likes, posted_ts)


def dedupe_comments_by_author(
    comments: list[dict[str, Any]] | None,
) -> list[dict[str, Any]]:
    """
    送進 AI 審核前過濾同一人重複反覆發佈的洗版留言：
    - 同一平台同一具名作者僅保留熱門度（likes，同分比 posted_ts）最高的一則。
    - 跨平台同名帳號視為不同對象，各自保留。
    - 無作者、匿名／通用名稱及 Dcard 純校系標籤不予合併。
    """
    if not comments:
        return []
    out: list[dict[str, Any]] = []
    winner_idx_by_key: dict[str, int] = {}
    winner_score_by_key: dict[str, tuple[int, float]] = {}
    for item in comments:
        if not isinstance(item, dict):
            continue
        key = _author_dedup_key(item)
        if not key:
            out.append(item)
            continue
        score = _comment_heat_sort_key(item)
        if key not in winner_idx_by_key:
            winner_idx_by_key[key] = len(out)
            winner_score_by_key[key] = score
            out.append(item)
        elif score > winner_score_by_key[key]:
            out[winner_idx_by_key[key]] = item
            winner_score_by_key[key] = score
    return out


def filter_comments_with_ai(
    ev: dict[str, Any],
    candidates: list[dict[str, Any]],
    *,
    prompt_file: str | None = None,
    max_total_candidates: int = DEFAULT_MAX_TOTAL_CANDIDATES,
    max_total_candidate_chars: int = DEFAULT_MAX_TOTAL_CANDIDATE_CHARS,
    max_kept: int = DEFAULT_MAX_KEPT_COMMENTS,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_retries: int = 2,
    client: Any = None,
    api_key: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """
    將候選留言各自前百字送入 AI，**AI 不改寫、僅回覆保留清單 `kept_ids`**。
    送審前會先執行同平台同作者去重（洗版防護，同一人僅保留最高熱門度一則）。
    後端嚴格依 ID 白名單從 `registry` 還原原始片段與外連資訊，並跨平台交錯排序。
    `max_kept <= 0` 時不限制最終保留則數。
    """
    empty_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    deduped_candidates = dedupe_comments_by_author(candidates)
    registry, ordered_ids = build_comment_registry(
        deduped_candidates,
        max_total=max_total_candidates,
        max_total_chars=max_total_candidate_chars,
        snippet_max_chars=snippet_max_chars,
    )
    if not ordered_ids:
        return [], empty_usage

    resolved_prompt = prompt_file or get_prompt_file("comment_filter")
    raw_sys, _ = load_prompt_text(resolved_prompt)
    sys_instruction = render_prompt_template(raw_sys)
    user_prompt = _format_comment_filter_prompt(ev, registry, ordered_ids)

    judge_res = call_gemma_semantic_judge(
        prompt=user_prompt,
        system_instruction=sys_instruction,
        expect_json=True,
        temperature=0.0,
        thinking_level="MINIMAL",
        client=client,
        api_key=api_key,
        max_retries=max_retries,
    )
    usage = dict(judge_res.get("usage") or empty_usage)
    data = judge_res.get("data")

    raw_kept_ids: list[Any] = []
    if isinstance(data, dict):
        maybe_list = data.get("kept_ids")
        if isinstance(maybe_list, list):
            raw_kept_ids = maybe_list
    elif isinstance(data, list):
        raw_kept_ids = data

    kept_comments: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for raw_id in raw_kept_ids:
        cid = str(raw_id or "").strip().upper()
        if not _SAFE_COMMENT_ID_RE.fullmatch(cid):
            continue
        if cid in registry and cid not in seen_ids:
            seen_ids.add(cid)
            kept_comments.append(_strip_internal_comment_fields(registry[cid]))

    interleaved = _interleave_by_platform(kept_comments)
    kept_limit = int(max_kept) if max_kept and int(max_kept) > 0 else 0
    return (interleaved[:kept_limit] if kept_limit > 0 else interleaved), usage


def sanitize_community_comments(
    raw_comments: Any,
    *,
    snippet_max_chars: int = MAX_COMMENT_SNIPPET_CHARS,
    max_items: int = DEFAULT_MAX_KEPT_COMMENTS,
) -> list[dict[str, Any]]:
    """
    發布／歸檔／合併階段的防禦性淨化器：
    - 嚴格只保留白名單欄位（`id`, `platform`, `source_label`, `author`, `excerpt`, `truncated`, `url`, `title`, `likes`）。
    - 再次截斷 `excerpt` 至 `snippet_max_chars`（100 字），杜絕未審原文外洩。
    - 驗證外連網址必須為 HTTPS 白名單網域（或 `Dcard 轉引` 公開網域）。
    - `max_items <= 0` 時不限制保留則數（僅設安全上限 40 防異常資料膨脹）。
    """
    if not isinstance(raw_comments, list):
        return []
    hard_limit = int(max_items) if max_items and int(max_items) > 0 else 40
    cleaned: list[dict[str, Any]] = []
    seen: set[str] = set()
    for raw in raw_comments:
        if not isinstance(raw, dict):
            continue
        platform = str(raw.get("platform") or "").strip().lower()
        if platform not in _PLATFORM_ID_PREFIX:
            continue
        url = str(raw.get("url") or "").strip()
        src_label = normalize_comment_text(
            raw.get("source_label") or _PLATFORM_DEFAULT_LABEL[platform]
        )[:28]
        if not _is_safe_comment_external_url(url, platform=platform, source_label=src_label):
            continue
        excerpt, re_trunc = slice_comment_excerpt(raw.get("excerpt") or "", max_chars=snippet_max_chars)
        if not excerpt:
            continue
        dedup_key = f"{platform}:{excerpt[:32]}"
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        cid = str(raw.get("id") or "").strip().upper()
        if not _SAFE_COMMENT_ID_RE.fullmatch(cid):
            cid = f"{_PLATFORM_ID_PREFIX[platform]}{len(cleaned) + 1}"

        item: dict[str, Any] = {
            "id": cid,
            "platform": platform,
            "source_label": normalize_comment_text(
                raw.get("source_label") or _PLATFORM_DEFAULT_LABEL[platform]
            )[:28],
            "excerpt": excerpt,
            "truncated": bool(raw.get("truncated", False) or re_trunc),
            "url": url,
        }
        author = _sanitize_comment_author(raw.get("author") or "")
        if author:
            item["author"] = author
        title = normalize_comment_text(raw.get("title") or "")[:80]
        if title:
            item["title"] = title
        try:
            likes = max(0, int(raw.get("likes") or 0))
        except (TypeError, ValueError):
            likes = 0
        if likes > 0:
            item["likes"] = likes
        cleaned.append(item)
        if len(cleaned) >= hard_limit:
            break
    return cleaned


def _is_unique_comment_url(url: str, platform: str) -> bool:
    """判斷外連網址是否精確對應單則留言／貼文（避免把同串 PTT／巴哈文章內不同留言誤判為重複）。"""
    clean = str(url or "").strip()
    if not clean:
        return False
    try:
        parsed = urlparse(clean)
    except Exception:
        return False
    if platform == "youtube":
        return bool(parse_qs(parsed.query).get("lc"))
    if platform in ("plurk", "threads"):
        return True
    if platform == "dcard":
        return bool(parsed.fragment and re.fullmatch(r"b\d+", parsed.fragment))
    return False


def _build_comment_exclusion_sets(
    exclude_comments: list[dict[str, Any]] | None,
) -> tuple[set[str], set[str], set[str]]:
    seen_norm_keys: set[str] = set()
    seen_prefix_keys: set[str] = set()
    seen_unique_urls: set[str] = set()
    for raw in exclude_comments or []:
        if not isinstance(raw, dict):
            continue
        platform = str(raw.get("platform") or "").strip().lower()
        excerpt = normalize_comment_text(raw.get("excerpt") or "")
        if excerpt:
            norm_key = _comment_dedup_key(excerpt)
            if norm_key:
                seen_norm_keys.add(norm_key)
            if platform:
                seen_prefix_keys.add(f"{platform}:{excerpt[:32]}")
        url = str(raw.get("url") or "").strip()
        if url and _is_unique_comment_url(url, platform):
            seen_unique_urls.add(url.rstrip("/").lower())
    return seen_norm_keys, seen_prefix_keys, seen_unique_urls


def dedupe_comments_against(
    incoming_comments: list[dict[str, Any]] | None,
    existing_comments: list[dict[str, Any]] | None,
) -> list[dict[str, Any]]:
    """排除與既有留言重複的項目（支援續報／追報避免重複展示初次「社群風向」內容）。"""
    if not incoming_comments:
        return []
    seen_norm, seen_prefix, seen_urls = _build_comment_exclusion_sets(existing_comments)
    out: list[dict[str, Any]] = []
    for raw in incoming_comments:
        if not isinstance(raw, dict):
            continue
        platform = str(raw.get("platform") or "").strip().lower()
        excerpt = normalize_comment_text(raw.get("excerpt") or "")
        if not excerpt:
            continue
        norm_key = _comment_dedup_key(excerpt)
        prefix_key = f"{platform}:{excerpt[:32]}" if platform else ""
        url = str(raw.get("url") or "").strip()
        url_key = url.rstrip("/").lower() if url and _is_unique_comment_url(url, platform) else ""
        if (norm_key and norm_key in seen_norm) or (prefix_key and prefix_key in seen_prefix) or (url_key and url_key in seen_urls):
            continue
        if norm_key:
            seen_norm.add(norm_key)
        if prefix_key:
            seen_prefix.add(prefix_key)
        if url_key:
            seen_urls.add(url_key)
        out.append(raw)
    return out


def filter_followup_hot_comments(
    candidates: list[dict[str, Any]],
    *,
    exclude_comments: list[dict[str, Any]] | None = None,
    min_heat_by_platform: dict[str, int] | None = None,
) -> list[dict[str, Any]]:
    """
    續報／追報嚴格熱度過濾（寧缺勿濫）：
    - 剔除與初次／既有留言重複的內容。
    - 剔除無可驗證熱度指標的轉引片段（例如 `Dcard 轉引`）。
    - 依各平台熱度門檻篩選確實具熱度的留言。
    """
    if not candidates:
        return []
    thresholds = dict(DEFAULT_FOLLOWUP_MIN_HEAT)
    if isinstance(min_heat_by_platform, dict):
        for plat, val in min_heat_by_platform.items():
            key = str(plat or "").strip().lower()
            if key in thresholds:
                try:
                    thresholds[key] = max(1, int(val))
                except (TypeError, ValueError):
                    continue
    deduped = dedupe_comments_against(candidates, exclude_comments)
    hot: list[dict[str, Any]] = []
    for item in deduped:
        platform = str(item.get("platform") or "").strip().lower()
        if platform not in thresholds:
            continue
        source_label = str(item.get("source_label") or "").strip()
        if platform == "dcard" and source_label.startswith("Dcard 轉引"):
            continue
        try:
            heat = int(item.get("likes") or 0)
        except (TypeError, ValueError):
            heat = 0
        if heat < thresholds[platform]:
            continue
        hot.append(item)
    return hot


def collect_and_filter_community_comments(
    ev: dict[str, Any],
    *,
    prompt_file: str | None = None,
    max_retries: int = 2,
    client: Any = None,
    api_key: str | None = None,
    config_override: dict[str, Any] | None = None,
    exclude_comments: list[dict[str, Any]] | None = None,
    followup_mode: bool = False,
    min_heat_by_platform: dict[str, int] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """
    端對端執行：抓取 YouTube（yt-dlp＋InnerTube）＋ PTT ＋ Plurk 噗浪 ＋ 巴哈姆特 ＋ Dcard ＋ Threads 熱門留言
    → 多平台交錯並依送 AI 總字數預算取樣 → 各自前百字切片 → AI 純 ID 過濾 → 後端整合。
    `followup_mode=True` 時（續報／追報）改採嚴格模式：排除既有 `exclude_comments` 並強制通過各平台熱度門檻，寧缺勿濫。
    任一環節失敗時回傳安全空清單，不中斷正刊生成主流程。
    """
    empty_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    cfg = config_override if isinstance(config_override, dict) else get_community_comments_config()
    if not cfg.get("enabled", False):
        return [], empty_usage
    if followup_mode and not cfg.get("followup_enabled", True):
        return [], empty_usage

    snippet_max = min(MAX_COMMENT_SNIPPET_CHARS, max(20, int(cfg.get("snippet_max_chars") or MAX_COMMENT_SNIPPET_CHARS)))
    raw_max_total = cfg.get("max_total_candidates")
    max_total = int(raw_max_total) if raw_max_total is not None and int(raw_max_total) > 0 else DEFAULT_MAX_TOTAL_CANDIDATES
    raw_max_chars = cfg.get("max_total_candidate_chars")
    max_total_chars = (
        int(raw_max_chars) if raw_max_chars is not None and int(raw_max_chars) > 0 else DEFAULT_MAX_TOTAL_CANDIDATE_CHARS
    )
    raw_max_kept = cfg.get("max_kept_comments")
    max_kept = int(raw_max_kept) if raw_max_kept is not None and int(raw_max_kept) > 0 else DEFAULT_MAX_KEPT_COMMENTS
    per_platform = max(1, int(cfg.get("max_candidates_per_platform") or DEFAULT_MAX_CANDIDATES_PER_PLATFORM))
    if max_total > 0:
        per_platform = max(per_platform, max_total)
    # 續報模式下每平台多抓少量候選，避免扣掉既有留言與未達熱度後提早見底
    fetch_per_platform = min(12, per_platform * 2) if followup_mode else per_platform
    timeout_sec = max(5, int(cfg.get("timeout_sec") or 20))

    yt_comments: list[dict[str, Any]] = []
    ptt_comments: list[dict[str, Any]] = []
    plurk_comments: list[dict[str, Any]] = []
    bahamut_comments: list[dict[str, Any]] = []
    dcard_comments: list[dict[str, Any]] = []
    threads_comments: list[dict[str, Any]] = []

    if cfg.get("youtube_enabled", True):
        try:
            yt_comments = fetch_youtube_hot_comments(
                ev,
                max_videos=int(cfg.get("max_yt_videos") or DEFAULT_MAX_YT_VIDEOS),
                max_comments=fetch_per_platform,
                snippet_max_chars=snippet_max,
                timeout_sec=timeout_sec,
            )
        except Exception as exc:
            print(f"[警告] YouTube 熱門留言擷取略過：{exc}")

    if cfg.get("ptt_enabled", True):
        try:
            ptt_comments = fetch_ptt_hot_comments(
                ev,
                boards=cfg.get("ptt_boards") or DEFAULT_PTT_BOARDS,
                max_boards=int(cfg.get("max_ptt_boards") or DEFAULT_MAX_PTT_BOARDS),
                max_posts_per_board=int(cfg.get("max_ptt_posts_per_board") or DEFAULT_MAX_PTT_POSTS_PER_BOARD),
                max_comments=fetch_per_platform,
                snippet_max_chars=snippet_max,
                timeout_sec=min(12, timeout_sec),
            )
        except Exception as exc:
            print(f"[警告] PTT 熱門留言擷取略過：{exc}")

    if cfg.get("plurk_enabled", True):
        try:
            plurk_comments = fetch_plurk_hot_comments(
                ev,
                max_comments=fetch_per_platform,
                snippet_max_chars=snippet_max,
                timeout_sec=min(12, timeout_sec),
            )
        except Exception as exc:
            print(f"[警告] Plurk 熱門貼文擷取略過：{exc}")

    if cfg.get("bahamut_enabled", True):
        try:
            bahamut_comments = fetch_bahamut_hot_comments(
                ev,
                boards=cfg.get("bahamut_boards") or DEFAULT_BAHAMUT_BOARDS,
                max_boards=int(cfg.get("max_bahamut_boards") or DEFAULT_MAX_BAHAMUT_BOARDS),
                max_comments=fetch_per_platform,
                snippet_max_chars=snippet_max,
                timeout_sec=min(12, timeout_sec),
            )
        except Exception as exc:
            print(f"[警告] 巴哈姆特熱門留言擷取略過：{exc}")

    if cfg.get("dcard_enabled", True):
        try:
            dcard_comments = fetch_dcard_hot_comments(
                ev,
                boards=cfg.get("dcard_boards") or DEFAULT_DCARD_BOARDS,
                max_boards=int(cfg.get("max_dcard_boards") or DEFAULT_MAX_DCARD_BOARDS),
                max_comments=fetch_per_platform,
                snippet_max_chars=snippet_max,
                timeout_sec=min(12, timeout_sec),
                use_playwright=bool(cfg.get("dcard_playwright_enabled", True)),
            )
        except Exception as exc:
            print(f"[警告] Dcard 熱門留言擷取略過：{exc}")

    if cfg.get("threads_enabled", True):
        try:
            threads_comments = fetch_threads_hot_comments(
                ev,
                max_comments=fetch_per_platform,
                snippet_max_chars=snippet_max,
                timeout_sec=min(15, timeout_sec),
            )
        except Exception as exc:
            print(f"[警告] Threads 熱門貼文擷取略過：{exc}")

    ref_ts, has_explicit_event_ts = _extract_event_ref_ts(ev)
    max_age_days = max(0, int(cfg.get("max_comment_age_days", DEFAULT_MAX_COMMENT_AGE_DAYS) or 0))
    yt_comments = _filter_comments_by_recency(yt_comments, ref_ts=ref_ts, max_age_days=max_age_days, has_explicit_event_ts=has_explicit_event_ts)
    ptt_comments = _filter_comments_by_recency(ptt_comments, ref_ts=ref_ts, max_age_days=max_age_days, has_explicit_event_ts=has_explicit_event_ts)
    plurk_comments = _filter_comments_by_recency(plurk_comments, ref_ts=ref_ts, max_age_days=max_age_days, has_explicit_event_ts=has_explicit_event_ts)
    bahamut_comments = _filter_comments_by_recency(bahamut_comments, ref_ts=ref_ts, max_age_days=max_age_days, has_explicit_event_ts=has_explicit_event_ts)
    dcard_comments = _filter_comments_by_recency(dcard_comments, ref_ts=ref_ts, max_age_days=max_age_days, has_explicit_event_ts=has_explicit_event_ts)
    threads_comments = _filter_comments_by_recency(threads_comments, ref_ts=ref_ts, max_age_days=max_age_days, has_explicit_event_ts=has_explicit_event_ts)

    if followup_mode:
        heat_thresholds = (
            min_heat_by_platform
            if isinstance(min_heat_by_platform, dict)
            else (cfg.get("followup_min_heat") if isinstance(cfg.get("followup_min_heat"), dict) else DEFAULT_FOLLOWUP_MIN_HEAT)
        )
        yt_comments = filter_followup_hot_comments(yt_comments, exclude_comments=exclude_comments, min_heat_by_platform=heat_thresholds)
        ptt_comments = filter_followup_hot_comments(ptt_comments, exclude_comments=exclude_comments, min_heat_by_platform=heat_thresholds)
        plurk_comments = filter_followup_hot_comments(plurk_comments, exclude_comments=exclude_comments, min_heat_by_platform=heat_thresholds)
        bahamut_comments = filter_followup_hot_comments(bahamut_comments, exclude_comments=exclude_comments, min_heat_by_platform=heat_thresholds)
        dcard_comments = filter_followup_hot_comments(dcard_comments, exclude_comments=exclude_comments, min_heat_by_platform=heat_thresholds)
        threads_comments = filter_followup_hot_comments(threads_comments, exclude_comments=exclude_comments, min_heat_by_platform=heat_thresholds)
    elif exclude_comments:
        yt_comments = dedupe_comments_against(yt_comments, exclude_comments)
        ptt_comments = dedupe_comments_against(ptt_comments, exclude_comments)
        plurk_comments = dedupe_comments_against(plurk_comments, exclude_comments)
        bahamut_comments = dedupe_comments_against(bahamut_comments, exclude_comments)
        dcard_comments = dedupe_comments_against(dcard_comments, exclude_comments)
        threads_comments = dedupe_comments_against(threads_comments, exclude_comments)

    # 在每平台名額截斷與跨平台平衡抽樣前，先移除同作者重複洗版留言（僅保留最高熱門度一則）
    before_author_dedup = (
        len(yt_comments)
        + len(ptt_comments)
        + len(plurk_comments)
        + len(bahamut_comments)
        + len(dcard_comments)
        + len(threads_comments)
    )
    yt_comments = dedupe_comments_by_author(yt_comments)
    ptt_comments = dedupe_comments_by_author(ptt_comments)
    plurk_comments = dedupe_comments_by_author(plurk_comments)
    bahamut_comments = dedupe_comments_by_author(bahamut_comments)
    dcard_comments = dedupe_comments_by_author(dcard_comments)
    threads_comments = dedupe_comments_by_author(threads_comments)
    author_dedup_dropped = before_author_dedup - (
        len(yt_comments)
        + len(ptt_comments)
        + len(plurk_comments)
        + len(bahamut_comments)
        + len(dcard_comments)
        + len(threads_comments)
    )
    if followup_mode:
        yt_comments = yt_comments[:per_platform]
        ptt_comments = ptt_comments[:per_platform]
        plurk_comments = plurk_comments[:per_platform]
        bahamut_comments = bahamut_comments[:per_platform]
        dcard_comments = dcard_comments[:per_platform]
        threads_comments = threads_comments[:per_platform]

    log_prefix = "[續報熱評]" if followup_mode else "[社群留言]"
    dedup_note = f"｜同人去重=-{author_dedup_dropped}" if author_dedup_dropped > 0 else ""
    selected = _select_balanced_candidates(
        [yt_comments, ptt_comments, plurk_comments, bahamut_comments, dcard_comments, threads_comments],
        max_total=max_total,
        max_total_chars=max_total_chars,
    )
    if not selected:
        print(f"{log_prefix} 彙整：YT=0｜PTT=0｜PLK=0｜BH=0｜DC=0｜TH=0{dedup_note} -> 送審=0｜保留=0")
        return [], empty_usage

    sent_chars = sum(len(normalize_comment_text(x.get("excerpt") or "")) for x in selected)
    try:
        kept, usage = filter_comments_with_ai(
            ev,
            selected,
            prompt_file=prompt_file,
            max_total_candidates=max_total,
            max_total_candidate_chars=max_total_chars,
            max_kept=max_kept,
            snippet_max_chars=snippet_max,
            max_retries=max_retries,
            client=client,
            api_key=api_key,
        )
        kept_plats = ",".join(dict.fromkeys(str(x.get("platform") or "") for x in kept)) or "無"
        print(
            f"{log_prefix} 彙整：YT={len(yt_comments)}｜PTT={len(ptt_comments)}"
            f"｜PLK={len(plurk_comments)}｜BH={len(bahamut_comments)}｜DC={len(dcard_comments)}"
            f"｜TH={len(threads_comments)}{dedup_note} -> 送審={len(selected)}則（{sent_chars}/{max_total_chars}字）"
            f"｜保留={len(kept)}則（平台={kept_plats}）"
        )
        return kept, usage
    except Exception as exc:
        print(f"[警告] {log_prefix} AI 過濾失敗（已安全剔除全部未審留言）：{exc}")
        return [], empty_usage
