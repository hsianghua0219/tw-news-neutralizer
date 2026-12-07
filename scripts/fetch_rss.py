from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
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
    text = " ".join(str(raw_dt).strip().split())
    if not text:
        return None

    try:
        dt = parsedate_to_datetime(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TZ_TAIPEI)
        return dt.astimezone(TZ_TAIPEI)
    except Exception:
        pass

    try:
        iso_text = text.replace("Z", "+00:00")
        dt = datetime.fromisoformat(iso_text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TZ_TAIPEI)
        return dt.astimezone(TZ_TAIPEI)
    except Exception:
        pass

    for fmt in _EXTRA_DT_FORMATS:
        try:
            dt = datetime.strptime(text, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=TZ_TAIPEI)
            return dt.astimezone(TZ_TAIPEI)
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

    print("[fetch_rss v6] 目前台北時間：" + now_tw.isoformat() + " | 保留門檻：" + cutoff.isoformat())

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
            print("[RSS略過] " + source + " 抓取或解析失敗：" + str(exc))
            continue

        entries = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
        kept_in_feed = 0
        sample_raw_date = "(無時間欄位)"
        sample_parsed_date = "(解析失敗/None)"

        for idx, entry in enumerate(entries[:max_items_per_feed]):
            title = _child_text(entry, "title", "{http://www.w3.org/2005/Atom}title")
            link = _child_text(entry, "link", "{http://www.w3.org/2005/Atom}link")
            summary = _child_text(entry, "description", "{http://www.w3.org/2005/Atom}summary")
            raw_date = _child_text(
                entry,
                "pubDate",
                "{http://purl.org/dc/elements/1.1/}date",
                "updated",
                "{http://www.w3.org/2005/Atom}updated",
            )
            pub_dt = _parse_published_at(raw_date)

            if idx == 0:
                sample_raw_date = raw_date if raw_date else "(無時間欄位)"
                sample_parsed_date = pub_dt.isoformat() if pub_dt else "(解析失敗/None)"

            if not title or not link:
                continue

            if pub_dt is not None and pub_dt < cutoff:
                continue

            record: dict[str, Any] = {
                "title": title,
                "summary": summary[:240],
                "source": source,
                "url": link,
                "published_at": pub_dt.isoformat() if pub_dt else "",
            }
            collected.append(record)
            kept_in_feed += 1

        print(
            "[RSS完成] "
            + source
            + "：保留 "
            + str(kept_in_feed)
            + " 筆（近 "
            + str(hours)
            + " 小時，掃描 "
            + str(min(len(entries), max_items_per_feed))
            + "/"
            + str(len(entries))
            + " 筆｜首筆時間："
            + sample_raw_date
            + " -> "
            + sample_parsed_date
            + "）"
        )

    return collected


if __name__ == "__main__":
    items = fetch_recent_rss(hours=12)
    print("總計保留：" + str(len(items)) + " 筆")
    for item in items[:5]:
        print(" -", item["source"], "|", item["title"])
