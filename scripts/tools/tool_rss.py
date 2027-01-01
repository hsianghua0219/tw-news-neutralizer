"""
RSS / Atom 抓取、XML 容錯解析與外連圖片網址抽取工具模組。

職責：
- 依優先序透過瀏覽器或閱讀器雙通道抓取預設或自訂 RSS/Atom 來源。
- 清洗 HTML 標籤、解析多格式發布時間至台北時區並篩選時間窗。
- 從 Media RSS、enclosure、image 標籤或內文 `<img>` 抽取有效外連圖片網址。
- 輸出終端機抓取統計報告。

邊界條件：
- 單一來源失敗時記錄錯誤並繼續抓取其餘來源，不中斷整體作業。
- 嚴禁寫入前端角色欄位（如 `related_links`、`role`、`tag`）。
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import html
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
from typing import Any
from urllib.parse import quote, urljoin, urlparse
import xml.etree.ElementTree as ET
import requests

from zoneinfo import ZoneInfo

from tools.tool_config import (
    build_google_news_site_rss,
    get_alerts_config,
    get_region_context,
    get_rss_feeds,
    get_timezone,
)
from tools.tool_filter import (
    is_aggregator_publisher,
    is_known_publisher_id,
    normalize_publisher_name,
    strip_publisher_suffix,
)

try:
    from curl_cffi import requests as cffi_requests  # type: ignore
except Exception:
    cffi_requests = None

TZ_TAIPEI = timezone(timedelta(hours=8))

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "application/rss+xml, application/xml, text/xml, */*",
    "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
}

READER_HEADERS = {
    "User-Agent": "NetNewsWire (RSS Reader; https://netnewswire.com/; like FeedFetcher-Google)",
    "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
    "Cache-Control": "no-cache",
}


def _get_active_tz() -> ZoneInfo | timezone:
    try:
        return get_timezone()
    except Exception:
        return TZ_TAIPEI


def _google_news_site_rss(domain: str) -> str:
    return build_google_news_site_rss(domain)


DEFAULT_FEEDS = [
    {
        "source": "公視新聞網",
        "url": "https://news.pts.org.tw/xml/newsfeed.xml",
        "priority": 10,
        "max_kept": 25,
    },
    {
        "source": "環境資訊中心",
        "url": "https://e-info.org.tw/rss/eic.xml",
        "priority": 20,
        "max_kept": 15,
    },
    {
        "source": "上下游 News&Market",
        "url": "https://www.newsmarket.com.tw/feed/",
        "channel": "reader",
        "referer": "https://www.newsmarket.com.tw/",
        "priority": 25,
        "max_kept": 15,
        "fallback_urls": [
            "https://www.newsmarket.com.tw/feed/atom/",
            _google_news_site_rss("newsmarket.com.tw"),
        ],
    },
    {
        "source": "中央廣播電臺 Rti",
        "url": "https://www.rti.org.tw/rss",
        "channel": "reader",
        "referer": "https://www.rti.org.tw/",
        "priority": 30,
        "max_kept": 15,
        "fallback_urls": [
            "https://www.rti.org.tw/rss/news",
            _google_news_site_rss("rti.org.tw"),
        ],
    },
    {
        "source": "中央通訊社",
        "priority": 50,
        "max_kept": 28,
        "max_items_per_url": 8,
        "urls": [
            "https://feeds.feedburner.com/rsscna/politics",
            "https://feeds.feedburner.com/rsscna/intworld",
            "https://feeds.feedburner.com/rsscna/mainland",
            "https://feeds.feedburner.com/rsscna/lifehealth",
            "https://feeds.feedburner.com/rsscna/social",
            "https://feeds.feedburner.com/rsscna/local",
            "https://feeds.feedburner.com/rsscna/culture",
        ],
    },
    {
        "source": "Google新聞台灣焦點",
        "url": "https://news.google.com/rss?hl=zh-TW&gl=TW&ceid=TW:zh-Hant",
        "priority": 60,
        "is_aggregator": True,
        "full_feed": True,
    },
]

_DT_FORMATS = (
    "%Y-%m-%d %H:%M:%S",
    "%Y/%m/%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
    "%a, %d %b %Y %H:%M:%S %Z",
)

_BODY_TAGS = (
    "{http://purl.org/rss/1.0/modules/content/}encoded",
    "{http://www.w3.org/2005/Atom}content",
    "content",
    "description",
    "{http://www.w3.org/2005/Atom}summary",
    "summary",
)

_IMG_SRC_RE = re.compile(r'<img\b[^>]*?\bsrc\s*=\s*["\']([^"\']+)["\']', re.IGNORECASE)
_IMAGE_EXT_RE = re.compile(r"\.(?:jpe?g|png|webp|avif|gif)(?:$|\?)", re.IGNORECASE)
_IMAGE_NOISE_RE = re.compile(r"(?:1x1|pixel|spacer|beacon|favicon|doubleclick|googlesyndication)", re.IGNORECASE)
_CLUSTER_ANCHOR_RE = re.compile(
    r'<a\b[^>]*?\bhref\s*=\s*["\']([^"\']+)["\'][^>]*>(.*?)</a>\s*(?:&nbsp;|\s)*<font[^>]*>(.*?)</font>',
    re.IGNORECASE | re.DOTALL,
)


def _clean_text(raw: str | None) -> str:
    if not raw:
        return ""
    text = html.unescape(str(raw))
    text = re.sub(r"<\s*(br|p|div|li|tr|h[1-6])\b[^>]*>", "\n", text, flags=re.IGNORECASE)
    no_tags = re.sub(r"<[^>]+>", " ", text)
    lines = [" ".join(line.split()) for line in no_tags.splitlines()]
    return "\n".join(line for line in lines if line).strip()


def _parse_dt(raw_dt: str | None) -> datetime | None:
    if not raw_dt:
        return None
    text = " ".join(str(raw_dt).strip().split())
    if not text:
        return None

    tz = _get_active_tz()
    for parser in (
        lambda s: parsedate_to_datetime(s),
        lambda s: datetime.fromisoformat(s.replace("Z", "+00:00")),
        *(lambda s, f=fmt: datetime.strptime(s, f) for fmt in _DT_FORMATS),
    ):
        try:
            dt = parser(text)
            return (dt.replace(tzinfo=tz) if dt.tzinfo is None else dt).astimezone(tz)
        except Exception:
            continue
    return None


def _child_text(entry: ET.Element, *names: str) -> str:
    for name in names:
        elem = entry.find(name)
        if elem is not None:
            val = (elem.text or elem.attrib.get("href") or "").strip()
            if val:
                return val
    return ""


def _extract_aggregator_meta(entry: ET.Element, raw_title: str) -> dict[str, Any]:
    publisher = ""
    publisher_url = ""
    src_el = entry.find("source")
    if src_el is not None:
        publisher = " ".join(_clean_text(src_el.text).split()).strip()
        publisher_url = str(src_el.attrib.get("url") or "").strip()

    clean_title = strip_publisher_suffix(raw_title)

    for sep in (" - ", "／", "｜", "|"):
        if sep in clean_title:
            left, right = clean_title.rsplit(sep, 1)
            right_clean = right.strip()
            if right_clean and len(right_clean) <= 28:
                if is_aggregator_publisher(right_clean):
                    clean_title = left.strip()
                    break
                norm_right = normalize_publisher_name(right_clean)
                if (
                    (norm_right and is_known_publisher_id(norm_right))
                    or (sep == " - " and len(right_clean) <= 24)
                    or not publisher
                    or right_clean == publisher
                ):
                    clean_title = left.strip()
                    if not publisher or is_aggregator_publisher(publisher):
                        publisher = right_clean
                    break

    raw_desc = _child_text(entry, "description", "{http://www.w3.org/2005/Atom}summary")
    cluster_refs: list[dict[str, str]] = []
    seen_titles: set[str] = set()
    if raw_desc:
        for href, anchor_html, font_html in _CLUSTER_ANCHOR_RE.findall(raw_desc):
            sub_title = " ".join(_clean_text(anchor_html).split()).strip()
            sub_source = " ".join(_clean_text(font_html).split()).strip()
            sub_url = html.unescape(str(href or "")).strip()
            if not sub_title:
                continue
            key = f"{sub_source}:{sub_title}"
            if key in seen_titles:
                continue
            seen_titles.add(key)
            cluster_refs.append({
                "title": sub_title,
                "source": sub_source,
                "url": sub_url,
            })

    return {
        "clean_title": clean_title or raw_title,
        "publisher": publisher,
        "publisher_url": publisher_url,
        "cluster_refs": cluster_refs,
    }


def _extract_entry_author(entry: ET.Element) -> str:
    for tag in (
        "{http://purl.org/dc/elements/1.1/}creator",
        "author",
        "{http://www.w3.org/2005/Atom}author/{http://www.w3.org/2005/Atom}name",
        "{http://www.w3.org/2005/Atom}author",
    ):
        elem = entry.find(tag)
        if elem is not None:
            raw = " ".join(_clean_text(elem.text).split()).strip()
            if raw:
                paren = re.search(r"\(([^()]{1,30})\)\s*$", raw)
                if paren and "@" in raw:
                    return paren.group(1).strip()
                return raw
    return ""


def _extract_entry_categories(entry: ET.Element) -> list[str]:
    cats: list[str] = []
    for elem in entry:
        tag_local = elem.tag.split("}")[-1].lower()
        if tag_local != "category":
            continue
        val = " ".join(_clean_text(elem.text or elem.attrib.get("term") or elem.attrib.get("label") or "").split()).strip()
        if val and val not in cats:
            cats.append(val)
    return cats


def _extract_rss_body(entry: ET.Element, max_chars: int = 1200) -> str:
    for tag in _BODY_TAGS:
        elem = entry.find(tag)
        if elem is not None:
            cleaned = _clean_text(elem.text)
            if cleaned:
                if max_chars > 0 and len(cleaned) > max_chars:
                    return cleaned[:max_chars].rstrip() + "..."
                return cleaned
    return ""


def normalize_external_image_url(raw_url: str, base_url: str = "") -> str:
    """
    正規化外連圖片網址並過濾 `data:` URI 與追蹤像素雜訊。

    輸入：
    - raw_url: 原始圖片路徑或網址。
    - base_url: 相對路徑補全用基準網址。

    輸出：
    - 合法的 `http(s)://` 圖片網址；無效或雜訊網址回傳空字串。
    """
    u = html.unescape(str(raw_url or "")).strip()
    if not u or u.startswith("data:"):
        return ""
    if u.startswith("//"):
        u = f"https:{u}"
    elif base_url and not u.startswith(("http://", "https://")):
        u = urljoin(base_url, u)
    if not u.startswith(("http://", "https://")):
        return ""
    if _IMAGE_NOISE_RE.search(u):
        return ""
    return u


def _extract_entry_image_url(entry: ET.Element, base_url: str = "") -> str:
    for elem in entry.iter():
        tag_local = elem.tag.split("}")[-1].lower()
        tag_ns = elem.tag.lower()
        if tag_local in {"content", "thumbnail"} and ("mrss" in tag_ns or "media" in tag_ns):
            url = (elem.attrib.get("url") or elem.attrib.get("href") or "").strip()
            medium = str(elem.attrib.get("medium") or "").lower()
            mime = str(elem.attrib.get("type") or "").lower()
            if url and (
                tag_local == "thumbnail"
                or medium == "image"
                or mime.startswith("image/")
                or _IMAGE_EXT_RE.search(url)
                or (not medium and not mime)
            ):
                norm = normalize_external_image_url(url, base_url)
                if norm:
                    return norm
        elif tag_local == "enclosure":
            url = (elem.attrib.get("url") or elem.attrib.get("href") or "").strip()
            mime = str(elem.attrib.get("type") or "").lower()
            if url and (mime.startswith("image/") or _IMAGE_EXT_RE.search(url)):
                norm = normalize_external_image_url(url, base_url)
                if norm:
                    return norm
        elif tag_local == "link" and str(elem.attrib.get("rel") or "").lower() == "enclosure":
            url = (elem.attrib.get("href") or elem.attrib.get("url") or "").strip()
            mime = str(elem.attrib.get("type") or "").lower()
            if url and (mime.startswith("image/") or _IMAGE_EXT_RE.search(url)):
                norm = normalize_external_image_url(url, base_url)
                if norm:
                    return norm
        elif tag_local == "image":
            url = (elem.text or elem.attrib.get("href") or elem.attrib.get("url") or "").strip()
            if not url:
                url_child = elem.find("url")
                if url_child is not None:
                    url = (url_child.text or "").strip()
            norm = normalize_external_image_url(url, base_url)
            if norm:
                return norm

    for tag in _BODY_TAGS:
        elem = entry.find(tag)
        if elem is not None and elem.text:
            for match in _IMG_SRC_RE.finditer(elem.text):
                norm = normalize_external_image_url(match.group(1), base_url)
                if norm:
                    return norm
    return ""


def _build_headers(channel: str = "browser", referer: str = "") -> dict[str, str]:
    base = dict(READER_HEADERS if channel == "reader" else BROWSER_HEADERS)
    try:
        accept_lang = get_region_context().get("accept_language")
        if accept_lang:
            base["Accept-Language"] = accept_lang
    except Exception:
        pass
    if referer:
        base["Referer"] = referer
    return base


def _parse_xml_bytes(raw_bytes: bytes) -> ET.Element:
    cleaned = raw_bytes.lstrip(b"\xef\xbb\xbf \t\r\n")
    try:
        return ET.fromstring(cleaned)
    except ET.ParseError:
        text = cleaned.decode("utf-8", errors="replace")
        sanitized = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text).strip()
        return ET.fromstring(sanitized.encode("utf-8"))


def is_safe_public_http_url(url: str) -> bool:
    """驗證網址為 http(s) 且解析結果僅指向公網 IP（設 ALLOW_PRIVATE_FETCH=1 可供本機測試略過）。"""
    u = str(url or "").strip()
    if not u:
        return False
    try:
        parsed = urlparse(u)
    except Exception:
        return False
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host:
        return False
    if os.environ.get("ALLOW_PRIVATE_FETCH", "").strip() == "1":
        return True
    if host == "localhost" or host.endswith(".localhost") or host.endswith(".local"):
        return False
    try:
        return ipaddress.ip_address(host).is_global
    except ValueError:
        pass
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except Exception:
        return False
    if not infos:
        return False
    for info in infos:
        addr = info[4][0]
        try:
            if not ipaddress.ip_address(addr).is_global:
                return False
        except ValueError:
            return False
    return True


_MAX_RSS_REDIRECTS = 5


def _http_get_bytes(
    url: str,
    timeout: int,
    headers: dict[str, str],
    session: requests.Session | None = None,
    cffi_session: Any | None = None,
) -> bytes:
    current_url = url
    for _ in range(_MAX_RSS_REDIRECTS + 1):
        if not is_safe_public_http_url(current_url):
            raise ValueError(f"Blocked non-public URL: {current_url}")
        if cffi_requests is not None:
            client = cffi_session if cffi_session is not None else cffi_requests
            resp = client.get(
                current_url,
                timeout=timeout,
                headers=headers,
                impersonate="chrome",
                allow_redirects=False,
            )
            status = int(getattr(resp, "status_code", 0) or 0)
            if status in (301, 302, 303, 307, 308):
                loc = str((getattr(resp, "headers", None) or {}).get("location") or (getattr(resp, "headers", None) or {}).get("Location") or "").strip()
                if not loc:
                    raise requests.HTTPError(f"Redirect without Location for {current_url}")
                current_url = urljoin(current_url, loc)
                continue
            if status >= 400:
                raise requests.HTTPError(f"HTTP {status} for {current_url}")
            content = getattr(resp, "content", b"")
            return content if isinstance(content, (bytes, bytearray)) else str(content).encode("utf-8")

        client = session if session is not None else requests
        resp = client.get(
            current_url,
            timeout=timeout,
            headers=headers,
            allow_redirects=False,
        )
        status = int(getattr(resp, "status_code", 0) or 0)
        if status in (301, 302, 303, 307, 308):
            loc = str(resp.headers.get("Location") or "").strip()
            if not loc:
                raise requests.HTTPError(f"Redirect without Location for {current_url}")
            current_url = urljoin(current_url, loc)
            continue
        resp.raise_for_status()
        return resp.content
    raise requests.TooManyRedirects(f"Exceeded {_MAX_RSS_REDIRECTS} redirects for {url}")


def _fetch_reader_xml(
    session: requests.Session,
    url: str,
    timeout: int,
    referer: str = "",
    fallback_urls: list[str] | None = None,
    cffi_session: Any | None = None,
) -> ET.Element:
    candidate_urls = [url] + [u for u in (fallback_urls or []) if u and u != url]
    last_exc: Exception | None = None

    if referer:
        try:
            _http_get_bytes(
                referer,
                timeout=min(timeout, 10),
                headers={
                    "User-Agent": BROWSER_HEADERS["User-Agent"] if cffi_requests else READER_HEADERS["User-Agent"],
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Accept-Language": _build_headers(channel="reader")["Accept-Language"],
                },
                session=session,
                cffi_session=cffi_session,
            )
        except Exception:
            pass

    for target_url in candidate_urls:
        try:
            raw_bytes = _http_get_bytes(
                target_url,
                timeout=timeout,
                headers=_build_headers(channel="reader", referer=referer or urljoin(target_url, "/")),
                session=session,
                cffi_session=cffi_session,
            )
            return _parse_xml_bytes(raw_bytes)
        except Exception as exc:
            last_exc = exc
            continue

    assert last_exc is not None
    raise last_exc


def _fetch_single_xml(
    url: str,
    timeout: int,
    channel: str = "browser",
    referer: str = "",
    fallback_urls: list[str] | None = None,
    session: requests.Session | None = None,
    cffi_session: Any | None = None,
) -> ET.Element:
    if channel == "reader":
        active_session = session or requests.Session()
        return _fetch_reader_xml(
            session=active_session,
            url=url,
            timeout=timeout,
            referer=referer,
            fallback_urls=fallback_urls,
            cffi_session=cffi_session,
        )

    raw_bytes = _http_get_bytes(
        url,
        timeout=timeout,
        headers=_build_headers(channel=channel, referer=referer),
        session=session,
        cffi_session=cffi_session,
    )
    return _parse_xml_bytes(raw_bytes)


def _order_feeds_by_priority(
    feeds: list[dict[str, Any]],
    prioritize_sources: bool = True,
) -> list[dict[str, Any]]:
    indexed = list(enumerate(feeds))
    if not prioritize_sources:
        return feeds
    indexed.sort(
        key=lambda pair: (
            int(pair[1].get("priority", 50)),
            0 if "公視" in str(pair[1].get("source", "")) else 1,
            pair[0],
        )
    )
    return [feed for _, feed in indexed]


def fetch_recent_rss(
    feeds: list[dict[str, Any]] | None = None,
    hours: int = 12,
    minutes: int | None = None,
    max_items_per_feed: int = 40,
    timeout: int = 15,
    rss_text_max_chars: int = 1200,
    prioritize_sources: bool = True,
    max_total_items: int | None = None,
    split_aggregators: bool = False,
    aggregator_hours: int | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    抓取指定時間窗內的 RSS/Atom 條目與來源統計。

    輸入：
    - feeds: 來源設定清單（預設使用 `DEFAULT_FEEDS`）。
    - hours: 台北時區往前回溯小時數（未指定 `minutes` 時生效）。
    - minutes: 台北時區往前回溯分鐘數（有指定且大於 0 時優先於 `hours`）。
    - max_items_per_feed: 一般來源單一 URL 掃描上限。
    - timeout: HTTP 請求逾時秒數。
    - rss_text_max_chars: 內文擷取字元上限。
    - prioritize_sources: 是否依 priority 排序來源。
    - max_total_items: 一般來源收集總篇數上限（None 表示不限制）。
    - split_aggregators: True 時將聚合來源（`is_aggregator`）單獨收錄於 `report['aggregator_items']`，不混入回傳清單。
    - aggregator_hours: 聚合來源回溯小時數（預設為 `max(round(hours_equiv * 3), 24)`，以保留完整排名榜）。

    輸出：
    - `(正規化 RSS 條目清單, 抓取統計報告字典)`。

    邊界條件：
    - 缺標題、缺連結或早於時間窗者自動略過；單一來源錯誤不中斷其餘抓取。
    """
    raw_feeds = feeds if feeds is not None else (get_rss_feeds() or DEFAULT_FEEDS)
    ordered_feeds = _order_feeds_by_priority(raw_feeds, prioritize_sources=prioritize_sources)

    now_tw = datetime.now(_get_active_tz())
    window_minutes = int(minutes) if (minutes is not None and minutes > 0) else max(1, int(hours * 60))
    window_hours_equiv = window_minutes / 60.0
    cutoff = now_tw - timedelta(minutes=window_minutes)
    agg_window_hours = aggregator_hours if aggregator_hours is not None else max(int(round(window_hours_equiv * 3)), 24)
    agg_cutoff = now_tw - timedelta(hours=agg_window_hours)
    collected: list[dict[str, Any]] = []
    aggregator_items: list[dict[str, Any]] = []
    source_stats: list[dict[str, Any]] = []
    aggregator_stats: list[dict[str, Any]] = []
    errors: list[str] = []
    reader_session = requests.Session()
    cffi_session = cffi_requests.Session() if cffi_requests is not None else None

    try:
        for feed in ordered_feeds:
            is_aggregator = bool(feed.get("is_aggregator", False))
            if not is_aggregator and max_total_items is not None and len(collected) >= max_total_items:
                break

            source = feed["source"]
            urls = feed["urls"] if "urls" in feed else [feed["url"]]
            fallback_urls = list(feed.get("fallback_urls") or [])
            full_feed = bool(feed.get("full_feed", False))
            raw_cap = feed.get("max_items_per_url") if "max_items_per_url" in feed else feed.get("max_items")
            per_url_cap = int(raw_cap) if raw_cap is not None else (None if full_feed else max_items_per_feed)
            source_keep_cap = feed.get("max_kept")
            source_keep_limit = int(source_keep_cap) if source_keep_cap is not None else None
            channel = str(feed.get("channel") or "browser").strip().lower()
            referer = str(feed.get("referer") or "").strip()
            feed_priority = int(feed.get("priority", 50))
            feed_cutoff = agg_cutoff if is_aggregator else cutoff
            kept_count = 0
            scanned_count = 0
            feed_errors = 0

            for url in urls:
                if not is_aggregator and max_total_items is not None and len(collected) >= max_total_items:
                    break
                if source_keep_limit is not None and kept_count >= source_keep_limit:
                    break

                try:
                    root = _fetch_single_xml(
                        url=url,
                        timeout=timeout,
                        channel=channel,
                        referer=referer,
                        fallback_urls=fallback_urls,
                        session=reader_session,
                        cffi_session=cffi_session,
                    )
                except Exception as exc:
                    feed_errors += 1
                    errors.append(f"{source} ({url}): {exc}")
                    continue

                raw_entries = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
                entries = raw_entries[:per_url_cap] if per_url_cap is not None else raw_entries
                feed_total = len(entries)
                scanned_count += feed_total

                for rank_idx, entry in enumerate(entries, start=1):
                    if not is_aggregator and max_total_items is not None and len(collected) >= max_total_items:
                        break
                    if source_keep_limit is not None and kept_count >= source_keep_limit:
                        break

                    raw_title = " ".join(
                        _clean_text(_child_text(entry, "title", "{http://www.w3.org/2005/Atom}title")).split()
                    )
                    link = " ".join(
                        _clean_text(_child_text(entry, "link", "{http://www.w3.org/2005/Atom}link")).split()
                    )
                    raw_summary = _clean_text(
                        _child_text(entry, "description", "{http://www.w3.org/2005/Atom}summary")
                    )
                    rss_body = _extract_rss_body(entry, max_chars=rss_text_max_chars)
                    raw_date = _child_text(
                        entry,
                        "pubDate",
                        "{http://purl.org/dc/elements/1.1/}date",
                        "updated",
                        "{http://www.w3.org/2005/Atom}updated",
                    )
                    pub_dt = _parse_dt(raw_date)

                    if not raw_title or not link:
                        continue
                    if pub_dt is not None and pub_dt < feed_cutoff:
                        continue

                    image_url = _extract_entry_image_url(entry, base_url=link)
                    author = _extract_entry_author(entry)
                    rss_categories = _extract_entry_categories(entry)
                    item_record: dict[str, Any] = {
                        "title": raw_title,
                        "summary": " ".join(raw_summary.split())[:240],
                        "rss_text": rss_body,
                        "source": source,
                        "author": author,
                        "rss_categories": rss_categories,
                        "feed_priority": feed_priority,
                        "feed_rank": rank_idx,
                        "feed_total": feed_total,
                        "is_aggregator": is_aggregator,
                        "url": link,
                        "image": image_url,
                        "published_at": pub_dt.isoformat() if pub_dt else "",
                        "within_primary_window": pub_dt is None or pub_dt >= cutoff,
                    }

                    if is_aggregator:
                        agg_meta = _extract_aggregator_meta(entry, raw_title)
                        item_record["raw_title"] = raw_title
                        item_record["title"] = agg_meta["clean_title"]
                        item_record["feed_source"] = source
                        item_record["publisher"] = agg_meta["publisher"]
                        item_record["publisher_url"] = agg_meta["publisher_url"]
                        item_record["cluster_refs"] = agg_meta["cluster_refs"]
                    else:
                        src_el = entry.find("source")
                        if src_el is not None:
                            pub_txt = " ".join(_clean_text(src_el.text).split()).strip()
                            pub_u = str(src_el.attrib.get("url") or "").strip()
                            if pub_txt:
                                item_record["publisher"] = pub_txt
                            if pub_u:
                                item_record["publisher_url"] = pub_u

                    if is_aggregator and split_aggregators:
                        aggregator_items.append(item_record)
                    else:
                        collected.append(item_record)
                    kept_count += 1

            stat_row = {
                "source": source,
                "priority": feed_priority,
                "kept": kept_count,
                "scanned": scanned_count,
                "errors": feed_errors,
                "is_aggregator": is_aggregator,
            }
            if is_aggregator and split_aggregators:
                aggregator_stats.append(stat_row)
            else:
                source_stats.append(stat_row)
    finally:
        reader_session.close()
        if cffi_session is not None and hasattr(cffi_session, "close"):
            try:
                cffi_session.close()
            except Exception:
                pass

    report = {
        "now_tw": now_tw.strftime("%Y-%m-%d %H:%M:%S %z"),
        "cutoff_tw": cutoff.strftime("%Y-%m-%d %H:%M:%S %z"),
        "hours": round(window_hours_equiv, 2),
        "minutes": window_minutes,
        "raw_kept": len(collected),
        "source_stats": source_stats,
        "aggregator_stats": aggregator_stats,
        "aggregator_items": aggregator_items,
        "errors": errors,
    }
    return collected, report


def print_run_report(
    report: dict[str, Any],
    deduped_count: int,
    dropped_count: int,
    sample_items: list[dict[str, Any]] | None = None,
) -> None:
    """列印來源抓取統計與候選樣本摘要至標準輸出。"""
    max_kept = max((s["kept"] for s in report["source_stats"]), default=1) or 1
    report_minutes = int(report.get("minutes") or 0)
    if report_minutes > 0 and report_minutes % 60 != 0:
        window_label = f"近 {report_minutes} 分鐘"
    elif report_minutes > 0:
        window_label = f"近 {report_minutes // 60} 小時"
    else:
        window_label = f"近 {report['hours']} 小時"
    lines = [
        "=== RSS 抓取與查重報告 ===",
        f"基準時間：{report['now_tw']}（{window_label}，門檻：{report['cutoff_tw']}）",
        f"統計結果：時間窗內 {report['raw_kept']} 筆 -> 候選 {deduped_count} 筆（去重/略過 {dropped_count} 筆）",
        "來源分佈（依抓取優先序）：",
    ]

    for s in report["source_stats"]:
        bar_len = max(1, round((s["kept"] / max_kept) * 16)) if s["kept"] > 0 else 0
        bar = "█" * bar_len
        status = f"ERR:{s['errors']}" if s["errors"] else "OK"
        lines.append(f"  - {s['source']:<34} {s['kept']:>3} 筆/{s['scanned']:>3} 掃描 [{status}] {bar}")

    for s in report.get("aggregator_stats") or []:
        status = f"ERR:{s['errors']}" if s["errors"] else "OK"
        lines.append(f"  * [熱度榜單] {s['source']:<24} {s['kept']:>3} 筆/{s['scanned']:>3} 掃描 [{status}]")

    if report["errors"]:
        lines.append(f"異常摘要（共 {len(report['errors'])} 筆）：" + " | ".join(report["errors"][:3]))

    if sample_items:
        lines.append("樣本預覽（前 3 筆）：")
        for idx, it in enumerate(sample_items[:3], 1):
            rank_tag = f" [Google#{it['google_hot_rank']}]" if it.get("google_hot_rank") else ""
            lines.append(f"  {idx}. [{it['source']}]{rank_tag} {it['title']}")

    print("\n".join(lines))


def _xml_local_name(tag: str) -> str:
    clean = str(tag or "")
    if "}" in clean:
        clean = clean.rsplit("}", 1)[1]
    if ":" in clean:
        clean = clean.rsplit(":", 1)[1]
    return clean.strip().lower()


def _find_alert_text(entry: ET.Element, *local_names: str) -> str:
    wanted = {name.lower() for name in local_names}
    for child in entry.iter():
        if child is entry:
            continue
        lname = _xml_local_name(child.tag)
        if lname not in wanted:
            continue
        val = (child.text or "").strip()
        if not val and lname == "link":
            val = str(child.attrib.get("href") or "").strip()
        if val:
            return val
    return ""


def _find_alert_link(entry: ET.Element) -> str:
    preferred = ""
    fallback = ""
    for child in entry:
        if _xml_local_name(child.tag) != "link":
            continue
        href = str(child.attrib.get("href") or child.text or "").strip()
        if not href.startswith(("http://", "https://")):
            continue
        rel = str(child.attrib.get("rel") or "").strip().lower()
        if rel in {"", "alternate", "related"} and not preferred:
            preferred = href
        elif not fallback:
            fallback = href
    return preferred or fallback


def parse_alerts_xml(
    xml_data: bytes | str,
    *,
    source_name: str = "",
    max_items: int = 20,
    now_dt: datetime | None = None,
) -> list[dict[str, Any]]:
    """
    解析 RSS 2.0 或 Atom/CAP 示警 XML 為前端通用示警結構。
    """
    raw_bytes = xml_data.encode("utf-8") if isinstance(xml_data, str) else bytes(xml_data)
    root = _parse_xml_bytes(raw_bytes)
    entries = [el for el in root.iter() if _xml_local_name(el.tag) in {"item", "entry"}]

    fallback_source = str(source_name or "").strip() or "Alert Feed"
    ref_dt = now_dt if now_dt is not None else datetime.now(_get_active_tz())
    now_ts = ref_dt.timestamp()

    alerts: list[dict[str, Any]] = []
    for entry in entries:
        entry_id = " ".join(_clean_text(_find_alert_text(entry, "id", "guid", "identifier")).split())
        title = " ".join(_clean_text(_find_alert_text(entry, "title", "headline")).split())
        category = " ".join(_clean_text(_find_alert_text(entry, "category", "event")).split())
        author = " ".join(_clean_text(_find_alert_text(entry, "author", "name", "creator", "sendername", "sender")).split())
        updated_raw = _find_alert_text(entry, "updated", "pubdate", "date", "sent")
        effective_raw = _find_alert_text(entry, "effective", "onset") or updated_raw
        expires_raw = _find_alert_text(entry, "expires")
        summary = " ".join(_clean_text(_find_alert_text(entry, "summary", "description", "content", "instruction")).split())
        link = _find_alert_link(entry)

        if not entry_id and not title and not summary:
            continue

        updated_dt = _parse_dt(updated_raw)
        effective_dt = _parse_dt(effective_raw)
        expires_dt = _parse_dt(expires_raw)
        updated_iso = updated_dt.isoformat() if updated_dt else updated_raw
        effective_iso = effective_dt.isoformat() if effective_dt else effective_raw
        expires_iso = expires_dt.isoformat() if expires_dt else expires_raw

        is_expired = bool(expires_dt and expires_dt.timestamp() <= now_ts)
        is_not_yet_effective = bool(effective_dt and effective_dt.timestamp() > now_ts)

        src = author or fallback_source
        alerts.append(
            {
                "id": entry_id,
                "title": title or category or fallback_source,
                "category": category or "Alert",
                "author": src,
                "source": src,
                "updated": updated_iso,
                "effective": effective_iso,
                "expires": expires_iso,
                "summary": summary,
                "cap_url": link,
                "url": link,
                "isExpired": is_expired,
                "isNotYetEffective": is_not_yet_effective,
                "isActive": (not is_expired) and (not is_not_yet_effective),
            }
        )

    def _sort_key(item: dict[str, Any]) -> float:
        dt = _parse_dt(item.get("updated") or item.get("effective") or "")
        return dt.timestamp() if dt else 0.0

    alerts.sort(key=_sort_key, reverse=True)
    return alerts[: max(1, int(max_items or 20))]


def export_rss_alerts(
    docs_dir: str | Path = "docs",
    *,
    cfg: dict[str, Any] | None = None,
    timeout: int = 12,
    now_dt: datetime | None = None,
) -> Path | None:
    """
    依 `site.config.json` 的 `frontend.alerts` 設定抓取示警 RSS 並輸出 `<docs_dir>/alerts.json`。
    - 若為 `mode: "csv"`（例如臺灣線上版 Google 試算表 CSV）或未啟用／未填 `rss_url`，則略過並回傳 None。
    """
    alerts_cfg = get_alerts_config(cfg)
    if not alerts_cfg["enabled"] or alerts_cfg["mode"] != "rss" or not alerts_cfg["rss_url"]:
        return None

    rss_url = alerts_cfg["rss_url"]
    if not rss_url.startswith(("http://", "https://")):
        return None

    raw_bytes = _http_get_bytes(
        rss_url,
        timeout=timeout,
        headers=_build_headers(channel="reader", referer=urljoin(rss_url, "/")),
    )
    ref_dt = now_dt if now_dt is not None else datetime.now(_get_active_tz())
    alerts = parse_alerts_xml(
        raw_bytes,
        source_name=alerts_cfg["source_name"] or alerts_cfg["title"],
        max_items=alerts_cfg["max_items"],
        now_dt=ref_dt,
    )
    payload = {
        "v": 1,
        "mode": "rss",
        "source_name": alerts_cfg["source_name"] or alerts_cfg["title"],
        "source_url": rss_url,
        "updated_at": ref_dt.isoformat(timespec="seconds"),
        "alerts": alerts,
    }
    raw_dir = Path(docs_dir)
    docs_root = raw_dir if raw_dir.is_absolute() else (Path(__file__).resolve().parents[2] / raw_dir)
    docs_root.mkdir(parents=True, exist_ok=True)
    out_path = docs_root / "alerts.json"
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return out_path
