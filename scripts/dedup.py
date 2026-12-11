import re
from urllib.parse import urlparse, urlunparse, parse_qsl, urlencode

_DRAW_OR_LOTTERY_DIRECT_RE = re.compile(r"(第\d+期|彩券)")
_DRAW_PROMO_TRIGGER_RE = re.compile(r"(開獎|大獎|中獎)")
_DRAW_PROMO_CONTEXT_RE = re.compile(
    r"(派彩|頭獎|貳獎|參獎|槓龜|獎號|開出|抽獎|刮刮樂|樂透|威力彩|今彩539|雙贏彩|賓果|登錄發票|加碼送)"
)
_PUBLIC_SCRUTINY_SAFE_RE = re.compile(
    r"(內定|黑箱|造假|弊端|爭議|疑雲|調查|檢調|起訴|修法|制度|漏洞|查獲|詐騙)"
)


def is_lottery_or_promo_noise(title: str = "", summary: str = "", text: str = "") -> bool:
    blob = f"{title or ''} {summary or ''} {text or ''}".strip()
    if not blob:
        return False
    if _DRAW_OR_LOTTERY_DIRECT_RE.search(blob):
        return True
    if _DRAW_PROMO_TRIGGER_RE.search(blob) and _DRAW_PROMO_CONTEXT_RE.search(blob):
        if _PUBLIC_SCRUTINY_SAFE_RE.search(blob):
            return False
        return True
    return False


def normalize_url(url: str) -> str:
    raw = (url or "").strip()
    if not raw:
        return ""
    try:
        parsed = urlparse(raw)
        scheme = (parsed.scheme or "https").lower()
        netloc = parsed.netloc.lower()
        if netloc.startswith("www."):
            netloc = netloc[4:]
        path = re.sub(r"/+$", "", parsed.path or "")
        filtered_q = [
            (k, v)
            for k, v in parse_qsl(parsed.query, keep_blank_values=False)
            if not k.lower().startswith(("utm_", "fbclid", "gclid", "spm", "ref", "source"))
        ]
        query = urlencode(filtered_q)
        return urlunparse((scheme, netloc, path, "", query, ""))
    except Exception:
        return raw


def dedup_items_by_url(items: list[dict]) -> list[dict]:
    seen_urls: set[str] = set()
    result: list[dict] = []
    for item in items or []:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "")
        summary = str(item.get("summary") or item.get("description") or "")
        body = str(item.get("content") or item.get("text") or "")
        if is_lottery_or_promo_noise(title, summary, body):
            continue
        norm_url = normalize_url(str(item.get("url") or item.get("link") or ""))
        if norm_url:
            if norm_url in seen_urls:
                continue
            seen_urls.add(norm_url)
            item = {**item, "normalized_url": norm_url}
        result.append(item)
    return result