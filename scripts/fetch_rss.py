from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import xml.etree.ElementTree as ET
from typing import Any
import requests

TZ_TAIPEI = timezone(timedelta(hours=8))

DEFAULT_FEEDS = [
    {
        "source": "Google新聞台灣焦點",
        "url": "https://news.google.com/rss?hl=zh-TW&gl=TW&ceid=TW:zh-Hant",
    },
    {
        "source": "中央社政治",
        "url": "https://feeds.feedburner.com/rsscna/politics",
    },
    {
        "source": "公視新聞網",
        "url": "https://news.pts.org.tw/xml/newsfeed.xml",
    },
]

_EXTRA_DT_FORMATS = [
    "%Y-%m-%d %H:%M:%S",
    "%Y/%m/%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
    "%a, %d %b %Y %H:%M:%S %Z",
]


def _parse_published_at(raw_dt: str | None) -> datetime | None:
    if not raw_dt:
        return None
    text = " ".join(raw_dt.strip().split())
    if not text:
        return None

    # 1. 標準 RFC 2822（RSS 常見格式）
    try:
        dt = parsedate_to_datetime(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TZ_TAIPEI)
        return dt.astimezone(TZ_TAIPEI)
    except Exception:
        pass

    # 2. ISO 8601
    try:
        iso_text = text.replace("Z", "+00:00")
        dt = datetime.fromisoformat(iso_text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TZ_TAIPEI)
        return dt.astimezone(TZ_TAIPEI)
    except Exception:
        pass

    # 3. 常見備援格式（無時區者視為 +08:00）
    for fmt in _EXTRA_DT_FORMATS:
        try:
            dt = datetime.strptime(text, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=TZ_TAIPEI)
            return dt.astimezone(TZ_TAIPEI)
        except Exception:
            continue

    return None


def _text_or_empty(elem: ET.Element | None) -> str:
    return (elem.text or "").strip() if elem is not None else ""


def fetch_recent_rss(
    feeds: list[dict[str, str]] | None = None,
    hours: int = 12,
    max_items_per_feed: int = 40,
    timeout: int = 15,
) -> list[dict[str, Any]]:
    feeds = feeds or DEFAULT_FEEDS
    now_tw = datetime.now(TZ_TAIPEI)
    cutoff = now_tw - timedelta(hours=hours)
    collected: list[dict[str, Any]] = []

    print(f"[時間基準] 目前台北時間：{now_tw.isoformat()} | 保留門檻（近 {hours} 小時）：{cutoff.isoformat()}")

    for feed in feeds:
        source = feed["source"]
        url = feed["url"]
        try:
            resp = requests.get(
                url,
                timeout=timeout,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                    "Accept": "application/rss+xml, application/xml, text/xml, */*",
                },
            )
            resp.raise_for_status()
            root = ET.fromstring(resp.content)
        except Exception as exc:
            print(f"[RSS略過] {source} 抓取或解析失敗：{exc}")
            continue

        entries = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
        kept_in_feed = 0
        sample_raw_date = ""
        sample_parsed_date = ""

        for idx, entry in enumerate(entries[:max_items_per_feed]):
            title = _text_or_empty(
                entry.find("title") or entry.find("{http://www.w3.org/2005/Atom}title")
            )
            link_elem = entry.find("link") or entry.find("{http://www.w3.org/2005/Atom}link")
            link = ""
            if link_elem is not None:
                link = (link_elem.text or link_elem.attrib.get("href") or "").strip()

            summary = _text_or_empty(
                entry.find("description")
                or entry.find("{http://www.w3.org/2005/Atom}summary")
            )
            raw_date = _text_or_empty(
                entry.find("pubDate")
                or entry.find("{http://purl.org/dc/elements/1.1/}date")
                or entry.find("updated")
                or entry.find("{http://www.w3.org/2005/Atom}updated")
            )
            pub_dt = _parse_published_at(raw_date)

            if idx == 0:
                sample_raw_date = raw_date or "(無時間欄位)"
                sample_parsed_date = pub_dt.isoformat() if pub_dt else "(解析失敗/None)"

            if not title or not link:
                continue

            # 若有成功解析出時間且早於 cutoff，則過濾掉；若無法解析時間（pub_dt is None），先保留避免誤殺
            if pub_dt is not None and pub_dt < cutoff:
                continue

            collected.append(
                {
                    "title": title,
                    "summary": summary[:240],
                    "source": source,
                    "url": link,
                    "published_at": pub_dt.isoformat() if pub_dt else "",
                }
            )
            kept_in_feed += 1

        print(
            f"[RSS完成] {source}：保留 {kept_in_feed} 筆"
            f"（近 {hours} 小時，掃描 {min(len(entries), max_items_per_feed)}/{len(entries)} 筆"
            f"｜首筆時間：{sample_raw_date} -> {sample_parsed_date}）"
        )

    return collected


if __name__ == "__main__":
    items = fetch_recent_rss(hours=12)
    print(f"總計保留：{len(items)} 筆")
    for item in items[:5]:
        print(" -", item["source"], "|", item["title"])
