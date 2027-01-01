"""
外部新聞搜尋、網頁正文摘錄與 Meta 圖片擷取工具模組。

職責：
- 搜尋 Bing News RSS 與 Google News RSS 回傳原始搜尋結果。
- 使用 `trafilatura` 擷取外部網頁正文摘錄。
- 解析 HTML `og:image` 與 `twitter:image` 取得代表圖網址。

邊界條件：
- 所有網路操作皆設逾時與靜默失敗保護，失敗時回傳空串列或空字串。
- 嚴禁寫入前端版面角色標籤或業務狀態路由欄位。
"""
from __future__ import annotations

import html
import re
from typing import Any
from urllib.error import URLError
from urllib.parse import parse_qs, quote, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
import xml.etree.ElementTree as ET

from tools.tool_ai import compact_text
from tools.tool_config import get_region_context
from tools.tool_rss import is_safe_public_http_url, normalize_external_image_url

try:
    import trafilatura  # type: ignore
except Exception:
    trafilatura = None

_BASE_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)
_HEADERS = {
    "User-Agent": _BASE_USER_AGENT,
    "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8",
}


def _build_request_headers() -> dict[str, str]:
    try:
        accept_lang = get_region_context().get("accept_language") or _HEADERS["Accept-Language"]
    except Exception:
        accept_lang = _HEADERS["Accept-Language"]
    return {
        "User-Agent": _BASE_USER_AGENT,
        "Accept-Language": accept_lang,
    }

_OG_IMAGE_PATTERNS = (
    re.compile(r'<meta[^>]+(?:property|name)\s*=\s*["\']og:image(?::url)?["\'][^>]+content\s*=\s*["\']([^"\']+)["\']', re.IGNORECASE),
    re.compile(r'<meta[^>]+content\s*=\s*["\']([^"\']+)["\'][^>]+(?:property|name)\s*=\s*["\']og:image(?::url)?["\']', re.IGNORECASE),
    re.compile(r'<meta[^>]+(?:property|name)\s*=\s*["\']twitter:image(?::src)?["\'][^>]+content\s*=\s*["\']([^"\']+)["\']', re.IGNORECASE),
    re.compile(r'<meta[^>]+content\s*=\s*["\']([^"\']+)["\'][^>]+(?:property|name)\s*=\s*["\']twitter:image(?::src)?["\']', re.IGNORECASE),
)


def clean_html_text(raw: Any) -> str:
    """移除 HTML 標籤、解碼實體並將空白合併為單一空白。"""
    if not raw:
        return ""
    s = html.unescape(str(raw))
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s).strip()


class _SafeRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not is_safe_public_http_url(newurl):
            raise URLError(f"Blocked redirect to non-public URL: {newurl}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_SAFE_OPENER = build_opener(_SafeRedirectHandler())


def _safe_urlopen(req: Request, timeout: float):
    if not is_safe_public_http_url(req.full_url):
        raise URLError(f"Blocked non-public URL: {req.full_url}")
    return _SAFE_OPENER.open(req, timeout=timeout)


def _is_valid_http_url(url: str) -> bool:
    u = (url or "").strip()
    return u.startswith(("http://", "https://"))


def _unwrap_news_redirect_url(raw_url: str) -> str:
    u = str(raw_url or "").strip()
    if not _is_valid_http_url(u):
        return ""
    try:
        parsed = urlparse(u)
        if "bing.com" in parsed.netloc.lower():
            inner = (parse_qs(parsed.query).get("url") or [""])[0]
            if _is_valid_http_url(inner):
                return inner
    except Exception:
        pass
    return u


def extract_og_image_url(url: str, timeout_sec: float = 4.0) -> str:
    """
    擷取外部網頁前 64KB HTML 中的 `og:image` 或 `twitter:image` 網址。

    輸入：
    - url: 目標網頁連結（自動解包 Bing 跳轉連結）。
    - timeout_sec: HTTP 逾時秒數。

    輸出：
    - 合法的 `http(s)://` 圖片網址；Google News 轉址頁、非 HTML 回應或失敗時回傳空字串。
    """
    target = _unwrap_news_redirect_url(url)
    if not _is_valid_http_url(target) or "news.google.com" in target.lower():
        return ""
    req = Request(target, headers=_build_request_headers())
    try:
        with _safe_urlopen(req, timeout=timeout_sec) as resp:
            ctype = str(resp.headers.get("Content-Type") or "").lower()
            if "html" not in ctype and "xml" not in ctype:
                return ""
            chunk = resp.read(65536).decode("utf-8", errors="ignore")
        for pat in _OG_IMAGE_PATTERNS:
            m = pat.search(chunk)
            if m and m.group(1):
                norm = normalize_external_image_url(m.group(1), base_url=target)
                if norm:
                    return norm
    except Exception:
        return ""
    return ""


def _fetch_xml_root(url: str, timeout_sec: float = 6.0) -> ET.Element | None:
    req = Request(url, headers=_build_request_headers())
    try:
        with _safe_urlopen(req, timeout=timeout_sec) as resp:
            raw = resp.read(1_048_576)
        return ET.fromstring(raw) if raw else None
    except Exception:
        return None


def search_bing_news_rss(
    keyword: str,
    per_keyword_limit: int = 4,
    timeout_sec: float = 6.0,
) -> list[dict[str, str]]:
    """
    查詢 Bing News RSS 並回傳純搜尋條目串列。

    輸入：
    - keyword: 搜尋關鍵字。
    - per_keyword_limit: 單次最多回傳筆數。
    - timeout_sec: HTTP 逾時秒數。

    輸出：
    - 含 `keyword`, `engine`, `title`, `source`, `url`, `image`, `published_at`, `snippet` 的字典串列。
    """
    kw = " ".join(str(keyword or "").split()).strip()
    if not kw:
        return []
    ctx = get_region_context()
    url = (
        f"https://www.bing.com/news/search?q={quote(kw)}&format=rss"
        f"&setlang={quote(ctx['bing_setlang'])}&mkt={quote(ctx['bing_mkt'])}"
    )
    root = _fetch_xml_root(url, timeout_sec=timeout_sec)
    if root is None:
        return []

    out: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    for item in root.findall(".//item"):
        title = compact_text(clean_html_text(item.findtext("title")), max_chars=90)
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        snippet = compact_text(clean_html_text(item.findtext("description")), max_chars=200)

        source = ""
        image_url = ""
        for child in item:
            tag_local = child.tag.split("}")[-1].lower()
            if tag_local in {"source", "provider"} and (child.text or "").strip():
                source = " ".join(clean_html_text(child.text).split()).strip()
            elif tag_local in {"image", "thumbnail", "content"} and not image_url:
                cand = (child.attrib.get("url") or child.attrib.get("href") or child.text or "").strip()
                norm_img = normalize_external_image_url(cand, base_url=link)
                if norm_img:
                    image_url = norm_img

        if not title or not _is_valid_http_url(link) or link in seen_urls:
            continue
        seen_urls.add(link)
        out.append({
            "keyword": kw,
            "engine": "bing",
            "title": title,
            "source": source or ctx["fallback_bing_source"],
            "url": link,
            "image": image_url,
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
    """
    查詢 Google News RSS 並回傳純搜尋條目串列（自動拆離標題尾端媒體名稱）。

    輸入：
    - keyword: 搜尋關鍵字。
    - per_keyword_limit: 單次最多回傳筆數。
    - timeout_sec: HTTP 逾時秒數。

    輸出：
    - 含 `keyword`, `engine`, `title`, `source`, `url`, `published_at`, `snippet` 的字典串列。
    """
    kw = " ".join(str(keyword or "").split()).strip()
    if not kw:
        return []
    ctx = get_region_context()
    url = (
        f"https://news.google.com/rss/search?q={quote(kw)}"
        f"&hl={quote(ctx['google_hl'])}&gl={quote(ctx['google_gl'])}&ceid={ctx['google_ceid']}"
    )
    root = _fetch_xml_root(url, timeout_sec=timeout_sec)
    if root is None:
        return []

    out: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    for item in root.findall(".//item"):
        title = compact_text(clean_html_text(item.findtext("title")), max_chars=90)
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        snippet = compact_text(clean_html_text(item.findtext("description")), max_chars=160)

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
            "title": title,
            "source": source or ctx["fallback_google_source"],
            "url": link,
            "published_at": pub_date,
            "snippet": snippet,
        })
        if len(out) >= per_keyword_limit:
            break
    return out


def extract_fulltext_excerpt(url: str, max_chars: int = 240, timeout_sec: float = 6.0) -> str:
    """
    透過 `trafilatura` 擷取並壓縮網頁正文摘錄。

    輸入：
    - url: 目標網頁連結。
    - max_chars: 摘錄最大字元數。
    - timeout_sec: 下載逾時秒數。

    輸出：
    - 字數 >= 30 的壓縮正文；未安裝套件或擷取不足時回傳空字串。
    """
    if not _is_valid_http_url(url) or trafilatura is None or not is_safe_public_http_url(url):
        return ""
    try:
        req = Request(url, headers=_build_request_headers())
        with _safe_urlopen(req, timeout=timeout_sec) as resp:
            html_doc = resp.read(1_048_576).decode("utf-8", errors="ignore")
        if not html_doc:
            return ""
        text = trafilatura.extract(
            html_doc,
            include_comments=False,
            include_tables=False,
            favor_recall=False,
        )
        excerpt = compact_text(str(text or ""), max_chars=max_chars)
        return excerpt if len(excerpt) >= 30 else ""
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
    """
    整合 Bing 與 Google 雙引擎新聞搜尋結果與摘要線索。

    輸入：
    - keywords: 搜尋關鍵字清單（最多取前 4 組）。
    - per_keyword_limit: 每組關鍵字單一引擎筆數上限。
    - max_links: `search_results` 回傳筆數上限。
    - enable_fulltext: 是否啟用正文摘錄。
    - max_fulltext_items: 最多進行正文摘錄的連結數。
    - timeout_sec: 網路逾時秒數。

    輸出：
    - 字典含 `search_results`（去重後原始搜尋條目）、`bing_notes`、`google_angles`、`items`（最多 12 筆原始紀錄）。
    """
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

    search_results: list[dict[str, str]] = []
    for row in (bing_items + google_items)[:max_links]:
        entry: dict[str, str] = {
            "engine": row["engine"],
            "source": row["source"],
            "title": row["title"],
            "url": row["url"],
            "published_at": row["published_at"],
        }
        if row.get("image"):
            entry["image"] = row["image"]
        search_results.append(entry)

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
        comp = compact_text(raw_note, max_chars=180)
        if len(comp) >= 8:
            bing_notes.append(f"[{row['source']}] {comp}")

    google_angles: list[str] = []
    for g_row in google_items[:5]:
        t = compact_text(g_row.get("title") or "", max_chars=90)
        if len(t) >= 4:
            google_angles.append(f"[{g_row['source']}] {t}")

    items: list[dict[str, str]] = [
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
        "search_results": search_results,
        "bing_notes": bing_notes,
        "google_angles": google_angles,
        "items": items,
    }
