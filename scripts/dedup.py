import re
from typing import Any

_PREFIX_PATTERN = re.compile(
    r"^(?:\[[^\]]+\]|【[^】]+】|（[^）]+）|\([^)]+\)|"
    r"快訊[:：／/]?|獨家[:：／/]?|即時[:：／/]?|直擊[:：／/]?|影[:：／/]?)\s*"
)

_TAIL_SEP_PATTERN = re.compile(
    r"^(?P<head>.+?)(?:\s+[-–—|｜／/·•]\s*|\s*[-–—|｜／/]\s+)(?P<tail>[^\-–—|｜／/·•]+)$"
)

_NON_SUFFIX_CHARS_PATTERN = re.compile(r"[！!？?。：:；;，,、\u3000%％+＋=＝]")


def _alnum_cjk_len(text: str) -> int:
    return len(re.sub(r"[^\w\u4e00-\u9fff]+", "", text or ""))


def _looks_like_trailing_source(tail: str) -> bool:
    cleaned_tail = (tail or "").strip()
    if not cleaned_tail:
        return False
    if len(cleaned_tail) > 12:
        return False
    if _NON_SUFFIX_CHARS_PATTERN.search(cleaned_tail):
        return False
    if _alnum_cjk_len(cleaned_tail) < 2:
        return False
    return True


def strip_media_and_noise(title: str) -> str:
    text = (title or "").replace("\u3000", " ").strip()
    if not text:
        return ""

    while True:
        cleaned = _PREFIX_PATTERN.sub("", text).strip()
        if cleaned == text:
            break
        text = cleaned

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

    return re.sub(r"\s+", " ", text).strip()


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
