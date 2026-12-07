from datetime import datetime, timedelta, timezone
from difflib import SequenceMatcher
from email.utils import parsedate_to_datetime
import html
import re
from typing import Any
import xml.etree.ElementTree as ET
import requests

TZ_TAIPEI = timezone(timedelta(hours=8))

DEFAULT_FEEDS = [
    {
        "source": "Google新聞台灣焦點",
        "url": "https://news.google.com/rss?hl=zh-TW&gl=TW&ceid=TW:zh-Hant",
    },
    {
        "source": "中央社總覽(國際/生活/社會/政治)",
        "urls": [
            "https://feeds.feedburner.com/rsscna/intworld",
            "https://feeds.feedburner.com/rsscna/lifehealth",
            "https://feeds.feedburner.com/rsscna/social",
            "https://feeds.feedburner.com/rsscna/politics",
        ],
    },
    {
        "source": "公視新聞網",
        "url": "https://news.pts.org.tw/xml/newsfeed.xml",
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
    """擷取最完整的 RSS 內文或摘要，供離線降級模式使用。"""
    for tag in _BODY_TAGS:
        elem = entry.find(tag)
        if elem is not None:
            cleaned = _clean_text(elem.text)
            if cleaned:
                if max_chars > 0 and len(cleaned) > max_chars:
                    return cleaned[:max_chars].rstrip() + "..."
                return cleaned
    return ""


def _fetch_single_xml(url: str, timeout: int) -> ET.Element:
    resp = requests.get(
        url,
        timeout=timeout,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept": "application/rss+xml, application/xml, text/xml, */*",
        },
    )
    resp.raise_for_status()
    return ET.fromstring(resp.content)


def _match_text(item: dict[str, Any], summary_limit: int = 160) -> str:
    base = item.get("rss_text") or item.get("summary") or ""
    return f"{item.get('title', '')} {str(base)[:summary_limit]}".strip()


def dedupe_items_with_summary(
    items: list[dict[str, Any]],
    similarity_threshold: float = 0.72,
) -> tuple[list[dict[str, Any]], int]:
    """結合標題與摘要/內文去重，回傳 (保留清單, 剔除筆數)。"""
    kept: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    seen_texts: list[str] = []
    dropped = 0

    for item in items:
        url = item.get("url", "")
        text = _match_text(item)
        if not text or (url and url in seen_urls):
            dropped += 1
            continue

        if any(
            text == prev or SequenceMatcher(None, text, prev).ratio() >= similarity_threshold
            for prev in seen_texts
        ):
            dropped += 1
            continue

        if url:
            seen_urls.add(url)
        seen_texts.append(text)
        kept.append(item)

    return kept, dropped


def fetch_recent_rss(
    feeds: list[dict[str, Any]] | None = None,
    hours: int = 12,
    max_items_per_feed: int = 40,
    timeout: int = 15,
    rss_text_max_chars: int = 1200,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    feeds = feeds or DEFAULT_FEEDS
    now_tw = datetime.now(TZ_TAIPEI)
    cutoff = now_tw - timedelta(hours=hours)
    collected: list[dict[str, Any]] = []
    source_stats: list[dict[str, Any]] = []
    errors: list[str] = []

    for feed in feeds:
        source = feed["source"]
        urls = feed["urls"] if "urls" in feed else [feed["url"]]
        kept_count = 0
        scanned_count = 0
        feed_errors = 0

        for url in urls:
            try:
                root = _fetch_single_xml(url, timeout)
            except Exception as exc:
                feed_errors += 1
                errors.append(f"{source} ({url}): {exc}")
                continue

            entries = (root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry"))[
                :max_items_per_feed
            ]
            scanned_count += len(entries)

            for entry in entries:
                title = " ".join(_clean_text(_child_text(entry, "title", "{http://www.w3.org/2005/Atom}title")).split())
                link = " ".join(_clean_text(_child_text(entry, "link", "{http://www.w3.org/2005/Atom}link")).split())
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

                collected.append(
                    {
                        "title": title,
                        "summary": " ".join(raw_summary.split())[:240],
                        "rss_text": rss_body,
                        "source": source,
                        "url": link,
                        "published_at": pub_dt.isoformat() if pub_dt else "",
                    }
                )
                kept_count += 1

        source_stats.append(
            {
                "source": source,
                "kept": kept_count,
                "scanned": scanned_count,
                "errors": feed_errors,
            }
        )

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
    """輸出單一精簡且具可視化條狀的執行報告。"""
    max_kept = max((s["kept"] for s in report["source_stats"]), default=1) or 1
    lines = [
        "=== RSS 抓取與查重報告 ===",
        f"基準時間：{report['now_tw']}（近 {report['hours']} 小時，門檻：{report['cutoff_tw']}）",
        f"統計結果：時間窗內 {report['raw_kept']} 筆 -> 摘要查重後 {deduped_count} 筆（剔除 {dropped_count} 筆）",
        "來源分佈：",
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
    deduped_items, dropped = dedupe_items_with_summary(raw_items)
    print_run_report(run_report, len(deduped_items), dropped, sample_items=deduped_items)
