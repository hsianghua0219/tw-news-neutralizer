from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import html
import re
from typing import Any
from urllib.parse import quote, urljoin
import xml.etree.ElementTree as ET
import requests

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


def _google_news_site_rss(domain: str) -> str:
    query = quote(f"site:{domain}")
    return f"https://news.google.com/rss/search?q={query}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"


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
        "max_items": 15,
        "max_kept": 10,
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

    for parser in (
        lambda s: parsedate_to_datetime(s),
        lambda s: datetime.fromisoformat(s.replace("Z", "+00:00")),
        *(lambda s, f=fmt: datetime.strptime(s, f) for fmt in _DT_FORMATS),
    ):
        try:
            dt = parser(text)
            return (dt.replace(tzinfo=TZ_TAIPEI) if dt.tzinfo is None else dt).astimezone(TZ_TAIPEI)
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


_IMG_SRC_RE = re.compile(r'<img\b[^>]*?\bsrc\s*=\s*["\']([^"\']+)["\']', re.IGNORECASE)
_IMAGE_EXT_RE = re.compile(r"\.(?:jpe?g|png|webp|avif|gif)(?:$|\?)", re.IGNORECASE)
_IMAGE_NOISE_RE = re.compile(r"(?:1x1|pixel|spacer|beacon|favicon|doubleclick|googlesyndication)", re.IGNORECASE)


def _normalize_external_image_url(raw_url: str, base_url: str = "") -> str:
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
    # 1. media:content / media:thumbnail / enclosure / atom link[rel=enclosure]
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
                norm = _normalize_external_image_url(url, base_url)
                if norm:
                    return norm
        elif tag_local == "enclosure":
            url = (elem.attrib.get("url") or elem.attrib.get("href") or "").strip()
            mime = str(elem.attrib.get("type") or "").lower()
            if url and (mime.startswith("image/") or _IMAGE_EXT_RE.search(url)):
                norm = _normalize_external_image_url(url, base_url)
                if norm:
                    return norm
        elif tag_local == "link" and str(elem.attrib.get("rel") or "").lower() == "enclosure":
            url = (elem.attrib.get("href") or elem.attrib.get("url") or "").strip()
            mime = str(elem.attrib.get("type") or "").lower()
            if url and (mime.startswith("image/") or _IMAGE_EXT_RE.search(url)):
                norm = _normalize_external_image_url(url, base_url)
                if norm:
                    return norm
        elif tag_local == "image":
            url = (elem.text or elem.attrib.get("href") or elem.attrib.get("url") or "").strip()
            if not url:
                url_child = elem.find("url")
                if url_child is not None:
                    url = (url_child.text or "").strip()
            norm = _normalize_external_image_url(url, base_url)
            if norm:
                return norm

    # 2. 內文 HTML 的 <img> 標籤（如上下游、公視等全文 RSS）
    for tag in _BODY_TAGS:
        elem = entry.find(tag)
        if elem is not None and elem.text:
            for match in _IMG_SRC_RE.finditer(elem.text):
                norm = _normalize_external_image_url(match.group(1), base_url)
                if norm:
                    return norm
    return ""


def _build_headers(channel: str = "browser", referer: str = "") -> dict[str, str]:
    base = dict(READER_HEADERS if channel == "reader" else BROWSER_HEADERS)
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


def _http_get_bytes(
    url: str,
    timeout: int,
    headers: dict[str, str],
    session: requests.Session | None = None,
    cffi_session: Any | None = None,
) -> bytes:
    if cffi_requests is not None:
        client = cffi_session if cffi_session is not None else cffi_requests
        resp = client.get(
            url,
            timeout=timeout,
            headers=headers,
            impersonate="chrome",
            allow_redirects=True,
        )
        status = int(getattr(resp, "status_code", 0) or 0)
        if status >= 400:
            raise requests.HTTPError(f"HTTP {status} for {url}")
        content = getattr(resp, "content", b"")
        return content if isinstance(content, (bytes, bytearray)) else str(content).encode("utf-8")

    client = session if session is not None else requests
    resp = client.get(
        url,
        timeout=timeout,
        headers=headers,
        allow_redirects=True,
    )
    resp.raise_for_status()
    return resp.content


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
                    "Accept-Language": READER_HEADERS["Accept-Language"],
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
    max_items_per_feed: int = 40,
    timeout: int = 15,
    rss_text_max_chars: int = 1200,
    prioritize_sources: bool = True,
    max_total_items: int | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    raw_feeds = feeds or DEFAULT_FEEDS
    ordered_feeds = _order_feeds_by_priority(raw_feeds, prioritize_sources=prioritize_sources)

    now_tw = datetime.now(TZ_TAIPEI)
    cutoff = now_tw - timedelta(hours=hours)
    collected: list[dict[str, Any]] = []
    source_stats: list[dict[str, Any]] = []
    errors: list[str] = []
    reader_session = requests.Session()
    cffi_session = cffi_requests.Session() if cffi_requests is not None else None

    try:
        for feed in ordered_feeds:
            if max_total_items is not None and len(collected) >= max_total_items:
                break

            source = feed["source"]
            urls = feed["urls"] if "urls" in feed else [feed["url"]]
            fallback_urls = list(feed.get("fallback_urls") or [])
            per_url_cap = int(feed.get("max_items_per_url") or feed.get("max_items") or max_items_per_feed)
            source_keep_cap = feed.get("max_kept")
            source_keep_limit = int(source_keep_cap) if source_keep_cap is not None else None
            channel = str(feed.get("channel") or "browser").strip().lower()
            referer = str(feed.get("referer") or "").strip()
            kept_count = 0
            scanned_count = 0
            feed_errors = 0

            for url in urls:
                if max_total_items is not None and len(collected) >= max_total_items:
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

                entries = (
                    root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
                )[:per_url_cap]
                scanned_count += len(entries)

                for entry in entries:
                    if max_total_items is not None and len(collected) >= max_total_items:
                        break
                    if source_keep_limit is not None and kept_count >= source_keep_limit:
                        break

                    title = " ".join(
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

                    if not title or not link:
                        continue
                    if pub_dt is not None and pub_dt < cutoff:
                        continue

                    image_url = _extract_entry_image_url(entry, base_url=link)

                    collected.append(
                        {
                            "title": title,
                            "summary": " ".join(raw_summary.split())[:240],
                            "rss_text": rss_body,
                            "source": source,
                            "url": link,
                            "image": image_url,
                            "published_at": pub_dt.isoformat() if pub_dt else "",
                            "related_links": [],
                        }
                    )
                    kept_count += 1

            source_stats.append(
                {
                    "source": source,
                    "priority": int(feed.get("priority", 50)),
                    "kept": kept_count,
                    "scanned": scanned_count,
                    "errors": feed_errors,
                }
            )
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
        "hours": hours,
        "raw_kept": len(collected),
        "source_stats": source_stats,
        "errors": errors,
    }
    return collected, report


def print_run_report(
    report: dict[str, Any],
    deduped_count: int,
    dropped_count: int,
    sample_items: list[dict[str, Any]] | None = None,
) -> None:
    max_kept = max((s["kept"] for s in report["source_stats"]), default=1) or 1
    lines = [
        "=== RSS 抓取與查重報告 ===",
        f"基準時間：{report['now_tw']}（近 {report['hours']} 小時，門檻：{report['cutoff_tw']}）",
        f"統計結果：時間窗內 {report['raw_kept']} 筆 -> 候選 {deduped_count} 筆（去重/略過 {dropped_count} 筆）",
        "來源分佈（依抓取優先序）：",
    ]

    for s in report["source_stats"]:
        bar_len = max(1, round((s["kept"] / max_kept) * 16)) if s["kept"] > 0 else 0
        bar = "█" * bar_len
        status = f"ERR:{s['errors']}" if s["errors"] else "OK"
        lines.append(f"  - {s['source']:<34} {s['kept']:>3} 筆/{s['scanned']:>3} 掃描 [{status}] {bar}")

    if report["errors"]:
        lines.append(f"異常摘要（共 {len(report['errors'])} 筆）：" + " | ".join(report["errors"][:3]))

    if sample_items:
        lines.append("樣本預覽（前 3 筆）：")
        for idx, it in enumerate(sample_items[:3], 1):
            lines.append(f"  {idx}. [{it['source']}] {it['title']}")

    print("\n".join(lines))


if __name__ == "__main__":
    raw_items, run_report = fetch_recent_rss(hours=12)
    print_run_report(run_report, deduped_count=len(raw_items), dropped_count=0, sample_items=raw_items)