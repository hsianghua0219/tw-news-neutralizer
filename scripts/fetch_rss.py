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


def _parse_published_at(raw_dt: str | None) -> datetime | None:
    if not raw_dt:
        return None
    raw_dt = raw_dt.strip()
    try:
        dt = parsedate_to_datetime(raw_dt)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TZ_TAIPEI)
        return dt.astimezone(TZ_TAIPEI)
    except Exception:
        pass
    try:
        dt = datetime.fromisoformat(raw_dt.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TZ_TAIPEI)
        return dt.astimezone(TZ_TAIPEI)
    except Exception:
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
    cutoff = datetime.now(TZ_TAIPEI) - timedelta(hours=hours)
    collected: list[dict[str, Any]] = []

    for feed in feeds:
        source = feed["source"]
        url = feed["url"]
        try:
            resp = requests.get(
                url,
                timeout=timeout,
                headers={"User-Agent": "Mozilla/5.0 (compatible; NewsDigestBot/1.0)"},
            )
            resp.raise_for_status()
            root = ET.fromstring(resp.content)
        except Exception as exc:
            print(f"[RSS略過] {source} 抓取或解析失敗：{exc}")
            continue

        entries = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
        parsed_times: list[datetime] = []
        kept_in_feed = 0

        for entry in entries[:max_items_per_feed]:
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
                or entry.find("updated")
                or entry.find("{http://www.w3.org/2005/Atom}updated")
            )
            pub_dt = _parse_published_at(raw_date)

            if not title or not link:
                continue

            if pub_dt is not None:
                parsed_times.append(pub_dt)
                if pub_dt < cutoff:
                    if len(parsed_times) >= 3 and all(
                        parsed_times[i] >= parsed_times[i + 1]
                        for i in range(len(parsed_times) - 1)
                    ):
                        break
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
            f"（近 {hours} 小時，掃描 {min(len(entries), max_items_per_feed)}/{len(entries)} 筆）"
        )

    return collected


if __name__ == "__main__":
    items = fetch_recent_rss(hours=12)
    print(f"總計保留：{len(items)} 筆")
    for item in items[:5]:
        print(" -", item["source"], "|", item["title"])
