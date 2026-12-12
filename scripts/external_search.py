from __future__ import annotations

import html
import re
from typing import Any
from urllib.parse import quote
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

from gemini_core import compact_text_for_ai

try:
    import trafilatura  # type: ignore
except Exception:
    trafilatura = None

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
}


def clean_html_text(raw: Any) -> str:
    if not raw:
        return ""
    s = html.unescape(str(raw))
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _is_valid_http_url(url: str) -> bool:
    u = (url or "").strip()
    return u.startswith(("http://", "https://"))


def _fetch_xml_root(url: str, timeout_sec: float = 6.0) -> ET.Element | None:
    req = Request(url, headers=_HEADERS)
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            raw = resp.read()
        if not raw:
            return None
        return ET.fromstring(raw)
    except Exception:
        return None


def search_bing_news_rss(
    keyword: str,
    per_keyword_limit: int = 4,
    timeout_sec: float = 6.0,
) -> list[dict[str, str]]:
    kw = " ".join(str(keyword or "").split()).strip()
    if not kw:
        return []
    url = f"https://www.bing.com/news/search?q={quote(kw)}&format=rss&setlang=zh-Hant&mkt=zh-TW"
    root = _fetch_xml_root(url, timeout_sec=timeout_sec)
    if root is None:
        return []

    out: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    for item in root.findall(".//item"):
        title = compact_text_for_ai(clean_html_text(item.findtext("title")), max_chars=90)
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        snippet = compact_text_for_ai(clean_html_text(item.findtext("description")), max_chars=200)

        source = ""
        for child in item:
            tag_local = child.tag.split("}")[-1].lower()
            if tag_local in {"source", "provider"} and (child.text or "").strip():
                source = " ".join(clean_html_text(child.text).split()).strip()
                break

        if not title or not _is_valid_http_url(link) or link in seen_urls:
            continue
        seen_urls.add(link)
        out.append({
            "keyword": kw,
            "engine": "bing",
            "role": "相關新聞",
            "tag": "相關新聞",
            "origin": "search",
            "title": title,
            "source": source or "Bing新聞",
            "url": link,
            "published_at": pub_date,
            "snippet": snippet,
        })
        if len(out) >= per_keyword_limit:
            break
    return out


def search_google_news_rss(
    keyword: str,
    per_keyword_limit: int = 4,
    timeout_sec: float = 6.0,
) -> list[dict[str, str]]:
    kw = " ".join(str(keyword or "").split()).strip()
    if not kw:
        return []
    url = (
        f"https://news.google.com/rss/search?q={quote(kw)}"
        "&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"
    )
    root = _fetch_xml_root(url, timeout_sec=timeout_sec)
    if root is None:
        return []

    out: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    for item in root.findall(".//item"):
        title = compact_text_for_ai(clean_html_text(item.findtext("title")), max_chars=90)
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        snippet = compact_text_for_ai(clean_html_text(item.findtext("description")), max_chars=160)

        source = ""
        source_el = item.find("source")
        if source_el is not None and (source_el.text or "").strip():
            source = " ".join(clean_html_text(source_el.text).split()).strip()
        elif " - " in title:
            left, right = title.rsplit(" - ", 1)
            if len(right.strip()) <= 24:
                title, source = left.strip(), right.strip()

        if not title or not _is_valid_http_url(link) or link in seen_urls:
            continue
        seen_urls.add(link)
        out.append({
            "keyword": kw,
            "engine": "google",
            "role": "相關新聞",
            "tag": "相關新聞",
            "origin": "search",
            "title": title,
            "source": source or "Google新聞",
            "url": link,
            "published_at": pub_date,
            "snippet": snippet,
        })
        if len(out) >= per_keyword_limit:
            break
    return out


def extract_fulltext_excerpt(url: str, max_chars: int = 240, timeout_sec: float = 6.0) -> str:
    if not _is_valid_http_url(url) or trafilatura is None:
        return ""
    try:
        html_doc = trafilatura.fetch_url(url)
        if not html_doc:
            req = Request(url, headers=_HEADERS)
            with urlopen(req, timeout=timeout_sec) as resp:
                html_doc = resp.read().decode("utf-8", errors="ignore")
        if not html_doc:
            return ""
        text = trafilatura.extract(
            html_doc,
            include_comments=False,
            include_tables=False,
            favor_recall=False,
        )
        return compact_text_for_ai(str(text or ""), max_chars=max_chars, min_len=30)
    except Exception:
        return ""


def fetch_dual_news_evidence(
    keywords: list[str],
    per_keyword_limit: int = 4,
    max_links: int = 6,
    enable_fulltext: bool = False,
    max_fulltext_items: int = 2,
    timeout_sec: float = 6.0,
) -> dict[str, Any]:
    bing_items: list[dict[str, str]] = []
    google_items: list[dict[str, str]] = []
    seen_urls: set[str] = set()

    for kw in (keywords or [])[:4]:
        for b_row in search_bing_news_rss(kw, per_keyword_limit=per_keyword_limit, timeout_sec=timeout_sec):
            if b_row["url"] not in seen_urls:
                seen_urls.add(b_row["url"])
                bing_items.append(b_row)

        for g_row in search_google_news_rss(kw, per_keyword_limit=per_keyword_limit, timeout_sec=timeout_sec):
            if g_row["url"] not in seen_urls:
                seen_urls.add(g_row["url"])
                google_items.append(g_row)

    # 相關新聞連結：優先拿 Bing，不足時以 Google News 容錯補齊
    related_links: list[dict[str, str]] = []
    for row in (bing_items + google_items)[:max_links]:
        related_links.append({
            "role": "相關新聞",
            "tag": "相關新聞",
            "origin": "search",
            "engine": row["engine"],
            "source": row["source"],
            "title": row["title"],
            "url": row["url"],
            "published_at": row["published_at"],
        })

    # Bing 組文對照線索（有啟用全文擷取時對前幾筆直連網址補壓縮正文）
    bing_notes: list[str] = []
    fulltext_used = 0
    for row in bing_items[:4]:
        if enable_fulltext and fulltext_used < max_fulltext_items:
            excerpt = extract_fulltext_excerpt(row["url"], max_chars=240, timeout_sec=timeout_sec)
            if excerpt:
                fulltext_used += 1
                bing_notes.append(f"[{row['source']}／摘錄] {excerpt}")
                continue
        raw_note = row.get("snippet") or row.get("title") or ""
        comp = compact_text_for_ai(raw_note, max_chars=180, min_len=8)
        if comp:
            bing_notes.append(f"[{row['source']}] {comp}")

    # Google News 交叉視角
    google_angles: list[str] = []
    for g_row in google_items[:5]:
        t = compact_text_for_ai(g_row.get("title") or "", max_chars=90, min_len=4)
        if t:
            google_angles.append(f"[{g_row['source']}] {t}")

    legacy_items: list[dict[str, str]] = [
        {
            "keyword": r["keyword"],
            "title": r["title"],
            "source": r["source"],
            "url": r["url"],
            "published_at": r["published_at"],
            "engine": r["engine"],
            "snippet": r.get("snippet", ""),
        }
        for r in (bing_items + google_items)[:12]
    ]

    return {
        "related_links": related_links,
        "bing_notes": bing_notes,
        "google_angles": google_angles,
        "legacy_items": legacy_items,
    }