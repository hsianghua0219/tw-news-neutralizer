import re
from typing import Any

# 開頭常見重複雜訊前綴（括號標記或快訊/獨家/即時/直擊等前綴）
_PREFIX_PATTERN = re.compile(
    r"^(?:\[[^\]]+\]|【[^】]+】|（[^）]+）|\([^)]+\)|"
    r"快訊[:：／/]?|獨家[:：／/]?|即時[:：／/]?|直擊[:：／/]?|影[:：／/]?)\s*"
)

# 尾端分隔符號模式：抓出最後一個分隔符與其後的尾端片段
_TAIL_SEP_PATTERN = re.compile(r"^(?P<head>.+?)(?:\s+[-–—|｜／/·•]\s*|\s*[-–—|｜／/]\s+)(?P<tail>[^\-–—|｜／/·•]+)$")

# 尾端若出現這些字元，通常代表是新聞內容或數據/標點，不當作單純媒體/頻道尾綴砍除
_NON_SUFFIX_CHARS_PATTERN = re.compile(r"[！!？?。：:；;，,、\u3000%％+＋=＝]")


def _alnum_cjk_len(text: str) -> int:
    return len(re.sub(r"[^\w\u4e00-\u9fff]+", "", text or ""))


def _looks_like_trailing_source(tail: str) -> bool:
    cleaned_tail = (tail or "").strip()
    if not cleaned_tail:
        return False
    # 過長通常不是單純的媒體名或版位名
    if len(cleaned_tail) > 12:
        return False
    # 含有標點/算術或漲跌符號時，保留不砍
    if _NON_SUFFIX_CHARS_PATTERN.search(cleaned_tail):
        return False
    # 至少要有 2 個中英數字元
    if _alnum_cjk_len(cleaned_tail) < 2:
        return False
    return True


def strip_media_and_noise(title: str) -> str:
    """
    不依賴窮舉媒體清單，透過開頭雜訊前綴與尾端分隔片段結構特徵，
    清理新聞標題中重複的平台／媒體／版位尾綴。
    """
    text = (title or "").replace("\u3000", " ").strip()
    if not text:
        return ""

    # 1. 清理開頭重複前綴
    while True:
        cleaned = _PREFIX_PATTERN.sub("", text).strip()
        if cleaned == text:
            break
        text = cleaned

    # 2. 結構化清理尾端分隔片段（最多連續剝除 2 層，例如 " - 政治 - 中央社"）
    for _ in range(2):
        match = _TAIL_SEP_PATTERN.match(text)
        if not match:
            break
        head = match.group("head").strip()
        tail = match.group("tail").strip()
        if _alnum_cjk_len(head) >= 8 and _looks_like_trailing_source(tail):
            text = head
        else:
            break

    # 3. 壓縮多餘空白
    text = re.sub(r"\s+", " ", text).strip()
    return text


def normalize_title(title: str) -> str:
    cleaned = strip_media_and_noise(title).lower()
    return re.sub(r"[^\w\u4e00-\u9fff]+", "", cleaned)


def _char_ngrams(text: str, ns: tuple[int, ...] = (2, 3)) -> set[str]:
    grams: set[str] = set()
    for n in ns:
        if len(text) >= n:
            grams.update(text[i : i + n] for i in range(len(text) - n + 1))
    if not grams and text:
        grams.add(text)
    return grams


def _cjk_tokens(text: str) -> set[str]:
    tokens: set[str] = set()
    for chunk in re.findall(r"[a-z0-9]{2,}|[\u4e00-\u9fff]{2,}", text):
        tokens.add(chunk)
        if re.fullmatch(r"[\u4e00-\u9fff]+", chunk) and len(chunk) >= 3:
            for i in range(len(chunk) - 1):
                tokens.add(chunk[i : i + 2])
    return tokens


def similarity(a: str, b: str) -> float:
    na, nb = normalize_title(a), normalize_title(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    if na in nb or nb in na:
        shorter, longer = (na, nb) if len(na) <= len(nb) else (nb, na)
        if len(shorter) >= 6:
            return max(0.75, len(shorter) / len(longer))

    ga, gb = _char_ngrams(na), _char_ngrams(nb)
    ngram_score = (len(ga & gb) / len(ga | gb)) if (ga | gb) else 0.0

    ta, tb = _cjk_tokens(na), _cjk_tokens(nb)
    token_score = (len(ta & tb) / len(ta | tb)) if (ta | tb) else 0.0

    return round(ngram_score * 0.65 + token_score * 0.35, 4)


def _to_link_record(item: dict[str, Any], status: str) -> dict[str, str]:
    return {
        "title": item["title"],
        "raw_title": item.get("raw_title", item["title"]),
        "source": item["source"],
        "url": item["url"],
        "published_at": item.get("published_at", ""),
        "status": status,
    }


def deduplicate_items(
    items: list[dict[str, Any]],
    threshold: float = 0.38,
    max_candidates: int | None = None,
) -> dict[str, Any]:
    """
    先以結構化規則清理標題重複前綴與尾端分隔片段，再依相似度合併重複／同題報導。
    回傳：
      - candidates: 去重後保留的不重複群組代表
      - related_links: 包含合併重複（deduped）與主候選（candidate）的完整連結池
    """
    clusters: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    all_links: list[dict[str, str]] = []

    for item in items:
        url = (item.get("url") or "").strip()
        if not url or url in seen_urls:
            continue
        seen_urls.add(url)

        raw_title = (item.get("title") or "").strip()
        cleaned_title = strip_media_and_noise(raw_title) or raw_title

        normalized_item = dict(item)
        normalized_item["raw_title"] = raw_title
        normalized_item["title"] = cleaned_title

        matched_cluster = None
        for cluster in clusters:
            rep = cluster["representative"]
            if similarity(cleaned_title, rep.get("title", "")) >= threshold:
                matched_cluster = cluster
                break

        if matched_cluster is None:
            clusters.append(
                {
                    "representative": normalized_item,
                    "extras": [],
                }
            )
        else:
            matched_cluster["extras"].append(_to_link_record(normalized_item, status="deduped"))

    candidates: list[dict[str, Any]] = []
    for idx, cluster in enumerate(clusters):
        rep = cluster["representative"]
        within_limit = max_candidates is None or idx < max_candidates
        if within_limit:
            candidates.append(rep)
            all_links.append(_to_link_record(rep, status="candidate"))
        else:
            all_links.append(_to_link_record(rep, status="unreferenced"))
        all_links.extend(cluster["extras"])

    deduped_links: list[dict[str, str]] = []
    seen_link_urls: set[str] = set()
    for link_item in all_links:
        if link_item["url"] not in seen_link_urls:
            seen_link_urls.add(link_item["url"])
            deduped_links.append(link_item)

    return {
        "candidates": candidates,
        "related_links": deduped_links,
    }
