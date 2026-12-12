import html
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional

try:
    import trafilatura  # type: ignore
except Exception:
    trafilatura = None

try:
    from gemini_core import compact_text_for_ai  # type: ignore
except Exception:
    def compact_text_for_ai(text: str, max_chars: int = 240, min_len: int = 10) -> str:
        s = re.sub(r"\s+", " ", (text or "")).strip()
        if len(s) < min_len:
            return ""
        return s[:max_chars].rstrip() + ("…" if len(s) > max_chars else "")


DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
}


def clean_html_text(raw: Optional[str]) -> str:
    if not raw:
        return ""
    text = html.unescape(str(raw))
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def normalize_pubdate(raw: Optional[str]) -> str:
    if not raw:
        return ""
    s = str(raw).strip()
    try:
        dt = parsedate_to_datetime(s)
        return dt.isoformat()
    except Exception:
        return s


def is_valid_http_url(url: Optional[str]) -> bool:
    if not url:
        return False
    u = str(url).strip()
    return u.startswith("http://") or u.startswith("https://")


def _fetch_xml(url: str, timeout: float = 6.0) -> Optional[ET.Element]:
    req = urllib.request.Request(url, headers=DEFAULT_HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
        if not raw:
            return None
        return ET.fromstring(raw)
    except Exception:
        return None


def search_bing_news_rss(
    query: str, max_results: int = 5, timeout: float = 6.0
) -> List[Dict[str, Any]]:
    q = (query or "").strip()
    if not q:
        return []
    encoded = urllib.parse.quote(q)
    url = f"https://www.bing.com/news/search?q={encoded}&format=rss&setlang=zh-Hant&mkt=zh-TW"
    root = _fetch_xml(url, timeout=timeout)
    if root is None:
        return []

    items: List[Dict[str, Any]] = []
    for item in root.findall(".//item"):
        title = clean_html_text(item.findtext("title"))
        link = (item.findtext("link") or "").strip()
        pub_date = normalize_pubdate(item.findtext("pubDate"))
        desc_clean = clean_html_text(item.findtext("description"))

        source_name = ""
        for child in item:
            tag_local = child.tag.split("}")[-1].lower()
            if tag_local in {"source", "provider"} and (child.text or "").strip():
                source_name = clean_html_text(child.text)
                break

        if not title or not is_valid_http_url(link):
            continue

        items.append(
            {
                "role": "相關新聞",
                "tag": "相關新聞",
                "origin": "search",
                "engine": "bing",
                "source": source_name or "Bing新聞",
                "title": title,
                "url": link,
                "published_at": pub_date,
                "snippet": desc_clean,
            }
        )
        if len(items) >= max_results:
            break
    return items


def search_google_news_rss(
    query: str, max_results: int = 5, timeout: float = 6.0
) -> List[Dict[str, Any]]:
    q = (query or "").strip()
    if not q:
        return []
    encoded = urllib.parse.quote(q)
    url = (
        f"https://news.google.com/rss/search?q={encoded}"
        "&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"
    )
    root = _fetch_xml(url, timeout=timeout)
    if root is None:
        return []

    items: List[Dict[str, Any]] = []
    for item in root.findall(".//item"):
        title = clean_html_text(item.findtext("title"))
        link = (item.findtext("link") or "").strip()
        pub_date = normalize_pubdate(item.findtext("pubDate"))
        desc_clean = clean_html_text(item.findtext("description"))

        source_name = ""
        source_el = item.find("source")
        if source_el is not None and (source_el.text or "").strip():
            source_name = clean_html_text(source_el.text)
        elif " - " in title:
            parts = title.rsplit(" - ", 1)
            if len(parts[1].strip()) <= 24:
                title, source_name = parts[0].strip(), parts[1].strip()

        if not title or not is_valid_http_url(link):
            continue

        items.append(
            {
                "role": "相關新聞",
                "tag": "相關新聞",
                "origin": "search",
                "engine": "google",
                "source": source_name or "Google新聞",
                "title": title,
                "url": link,
                "published_at": pub_date,
                "snippet": desc_clean,
            }
        )
        if len(items) >= max_results:
            break
    return items


def extract_article_excerpt(url: str, max_chars: int = 280, timeout: float = 6.0) -> str:
    """
    可選的內文展開與壓縮：抓不到、逾時或無 trafilatura 時安全回傳空字串。
    """
    if not is_valid_http_url(url) or trafilatura is None:
        return ""
    try:
        downloaded = trafilatura.fetch_url(url)
        if not downloaded:
            req = urllib.request.Request(url, headers=DEFAULT_HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                downloaded = resp.read().decode("utf-8", errors="ignore")
        if not downloaded:
            return ""
        extracted = trafilatura.extract(
            downloaded,
            include_comments=False,
            include_tables=False,
            favor_recall=False,
        )
        if not extracted:
            return ""
        return compact_text_for_ai(extracted, max_chars=max_chars, min_len=30)
    except Exception:
        return ""


def build_dual_search_bundle(
    keywords: List[str],
    max_per_source: int = 4,
    max_related_links: int = 6,
    enable_fulltext: bool = False,
    max_fulltext_items: int = 2,
    timeout: float = 6.0,
) -> Dict[str, Any]:
    """
    - Bing 優先提供相關新聞連結與組文摘要線索（snippet）
    - Google News 做交叉分析（cross_angles），並在 Bing 缺漏時容錯補位
    - 可選 enable_fulltext=True 時，對前幾筆直連網址抓文並壓縮成對照素材
    """
    seen_urls = set()
    seen_titles = set()
    bing_items: List[Dict[str, Any]] = []
    google_items: List[Dict[str, Any]] = []

    cleaned_kws = [k.strip() for k in (keywords or []) if k and k.strip()]
    for kw in cleaned_kws[:3]:
        for b_row in search_bing_news_rss(kw, max_results=max_per_source, timeout=timeout):
            norm_t = re.sub(r"\W+", "", b_row["title"]).lower()
            if b_row["url"] in seen_urls or (norm_t and norm_t in seen_titles):
                continue
            seen_urls.add(b_row["url"])
            if norm_t:
                seen_titles.add(norm_t)
            bing_items.append(b_row)

        for g_row in search_google_news_rss(kw, max_results=max_per_source, timeout=timeout):
            norm_t = re.sub(r"\W+", "", g_row["title"]).lower()
            if g_row["url"] in seen_urls or (norm_t and norm_t in seen_titles):
                continue
            seen_urls.add(g_row["url"])
            if norm_t:
                seen_titles.add(norm_t)
            google_items.append(g_row)

    # 1. 相關新聞連結：優先拿 Bing，不足再以 Google News 容錯補齊
    related_links: List[Dict[str, Any]] = []
    for row in (bing_items + google_items)[:max_related_links]:
        related_links.append(
            {
                "role": "相關新聞",
                "tag": "相關新聞",
                "origin": "search",
                "engine": row["engine"],
                "source": row["source"],
                "title": row["title"],
                "url": row["url"],
                "published_at": row["published_at"],
            }
        )

    # 2. 組文對照線索：優先吃 Bing snippet，若啟用全文擷取則補壓縮正文
    comparison_notes: List[str] = []
    fulltext_count = 0
    for row in bing_items[: max(max_per_source, 4)]:
        base_text = row.get("snippet") or row.get("title") or ""
        if enable_fulltext and fulltext_count < max_fulltext_items:
            excerpt = extract_article_excerpt(row["url"], max_chars=260, timeout=timeout)
            if excerpt:
                fulltext_count += 1
                comparison_notes.append(f"[{row['source']}／內文摘錄] {excerpt}")
                continue
        comp = compact_text_for_ai(base_text, max_chars=180, min_len=8)
        if comp:
            comparison_notes.append(f"[{row['source']}／摘要線索] {comp}")

    # 3. Google News 交叉分析視角
    google_cross_angles: List[str] = []
    for g_row in google_items[:5]:
        t = compact_text_for_ai(g_row.get("title") or "", max_chars=90, min_len=4)
        if t:
            google_cross_angles.append(f"[{g_row['source']}] {t}")

    return {
        "related_links": related_links,
        "comparison_notes": comparison_notes,
        "google_cross_angles": google_cross_angles,
    }