from collections import Counter, deque
import math
import re
from typing import Any

# 純結構規則：清理開頭括號標籤與「1~3字前綴 + 冒號/斜線」
_PREFIX_PATTERN = re.compile(
    r"^(?:\[[^\]]{1,12}\]|【[^】]{1,12}】|（[^）]{1,12}）|\([^)]{1,12}\)|"
    r"[\u4e00-\u9fff]{1,3}[:：／/])\s*"
)

# 純結構規則：抓取尾端分隔符號與最後一段短片段
_TAIL_SEP_PATTERN = re.compile(
    r"^(?P<head>.+?)(?:\s+[-–—|｜／/·•]\s*|\s*[-–—|｜／/]\s+)(?P<tail>[^\-–—|｜／/·•]+)$"
)

# 純結構規則：若尾端含句末標點、數字漲跌或算術符號，視為正文而非來源標籤
_NON_SUFFIX_CHARS_PATTERN = re.compile(r"[！!？?。：:；;，,、\u3000%％+＋=＝]")


def _alnum_cjk_len(text: str) -> int:
    return len(re.sub(r"[^\w\u4e00-\u9fff]+", "", text or ""))


def _looks_like_trailing_source(tail: str) -> bool:
    cleaned_tail = (tail or "").strip()
    if not cleaned_tail or len(cleaned_tail) > 16:
        return False
    if _NON_SUFFIX_CHARS_PATTERN.search(cleaned_tail):
        return False
    return _alnum_cjk_len(cleaned_tail) >= 2


def strip_media_and_noise(title: str) -> str:
    """純結構化清理標題開頭標籤與尾端來源分隔片段，不使用任何人工詞表。"""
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


def _extract_weighted_tokens(title: str) -> dict[str, float]:
    """
    抽取詞塊並依長度給予基礎權重：
      - 英數字詞（>=2字元）：權重 1.6
      - 中文 3 字詞塊：權重 1.5
      - 中文 2 字詞塊：權重 1.0
    """
    cleaned = strip_media_and_noise(title).lower()
    weights: dict[str, float] = {}
    for seg in re.findall(r"[a-z0-9]{2,}|[\u4e00-\u9fff]{2,}", cleaned):
        if re.fullmatch(r"[a-z0-9]{2,}", seg):
            weights[seg] = max(weights.get(seg, 0.0), 1.6)
            continue
        if len(seg) >= 2:
            for i in range(len(seg) - 1):
                g2 = seg[i : i + 2]
                weights[g2] = max(weights.get(g2, 0.0), 1.0)
        if len(seg) >= 3:
            for i in range(len(seg) - 2):
                g3 = seg[i : i + 3]
                weights[g3] = max(weights.get(g3, 0.0), 1.5)
    return weights


def _build_idf_weights(titles: list[str]) -> dict[str, float]:
    doc_freq: Counter[str] = Counter()
    total_docs = max(len(titles), 1)
    for title in titles:
        for tok in _extract_weighted_tokens(title):
            doc_freq[tok] += 1

    idf: dict[str, float] = {}
    for tok, df in doc_freq.items():
        ratio = df / total_docs
        if ratio >= 0.25:
            idf[tok] = 0.15
        else:
            idf[tok] = math.log((total_docs + 1) / (df + 0.5)) + 0.5
    return idf


def similarity(a: str, b: str, idf: dict[str, float] | None = None) -> float:
    na, nb = normalize_title(a), normalize_title(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    if na in nb or nb in na:
        shorter, longer = (na, nb) if len(na) <= len(nb) else (nb, na)
        if len(shorter) >= 6:
            return max(0.75, len(shorter) / len(longer))

    wa = _extract_weighted_tokens(a)
    wb = _extract_weighted_tokens(b)
    if not wa or not wb:
        return 0.0

    all_tokens = set(wa) | set(wb)
    shared_tokens = set(wa) & set(wb)
    if not shared_tokens:
        return 0.0

    inter_weight = 0.0
    union_weight = 0.0
    sum_wa = 0.0
    sum_wb = 0.0
    high_specificity_hits = 0

    for tok in all_tokens:
        base_w = max(wa.get(tok, 0.0), wb.get(tok, 0.0))
        idf_w = idf.get(tok, 1.0) if idf else 1.0
        w = base_w * idf_w
        union_weight += w
        if tok in wa:
            sum_wa += wa[tok] * idf_w
        if tok in wb:
            sum_wb += wb[tok] * idf_w
        if tok in shared_tokens:
            inter_weight += w
            if len(tok) >= 3 and idf_w >= 1.2:
                high_specificity_hits += 1

    weighted_jaccard = (inter_weight / union_weight) if union_weight > 0 else 0.0
    min_side = min(sum_wa, sum_wb)
    overlap_coeff = (inter_weight / min_side) if min_side > 0 else 0.0

    boost = 0.0
    if high_specificity_hits >= 3:
        boost = 0.25
    elif high_specificity_hits == 2:
        boost = 0.17
    elif high_specificity_hits == 1 and overlap_coeff >= 0.30:
        boost = 0.10

    score = weighted_jaccard * 0.45 + overlap_coeff * 0.30 + boost
    return round(min(1.0, score), 4)


def _refine_component(
    indices: list[int],
    token_sets: list[set[str]],
    idf: dict[str, float],
) -> list[list[int]]:
    """
    第二輪打包驗證（防鏈式漂移）：
    找出該連通打包群組內出現 >= 2 次的高辨識度共識詞塊；
    若某篇成員完全沒命中任何群組共識詞（僅靠單一橋接詞誤連），則拆為獨立群組。
    """
    if len(indices) <= 2:
        return [indices]

    group_freq: Counter[str] = Counter()
    for idx in indices:
        for tok in token_sets[idx]:
            if len(tok) >= 3 and idf.get(tok, 1.0) >= 1.2:
                group_freq[tok] += 1

    consensus_tokens = {tok for tok, cnt in group_freq.items() if cnt >= 2}
    if not consensus_tokens:
        return [indices]

    core_group: list[int] = []
    outliers: list[list[int]] = []
    for idx in indices:
        if token_sets[idx] & consensus_tokens:
            core_group.append(idx)
        else:
            outliers.append([idx])

    if not core_group:
        return [[idx] for idx in indices]

    return [core_group] + outliers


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
    threshold: float = 0.24,
    max_candidates: int | None = None,
) -> dict[str, Any]:
    """
    兩輪多新聞打包聚類（零窮舉詞表）：
      - 第一輪：以較寬鬆的關聯門檻（預設 threshold=0.24）建立所有新聞兩兩關聯圖，
                捕捉 A-B 重合、B-C 重合但 A-C 直接不重合的間接關聯。
      - 第二輪：對連通打包群組執行群內共識詞驗證（防鏈式漂移），再選出代表篇並合併其餘為 deduped。
    """
    unique_items: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    cleaned_titles: list[str] = []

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
        unique_items.append(normalized_item)
        cleaned_titles.append(cleaned_title)

    n = len(unique_items)
    if n == 0:
        return {"candidates": [], "related_links": []}

    idf = _build_idf_weights(cleaned_titles)
    token_sets = [set(_extract_weighted_tokens(t).keys()) for t in cleaned_titles]

    # 第一輪：建立兩兩關聯鄰接表（多新聞圖結構）
    adj: list[list[int]] = [[] for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            if similarity(cleaned_titles[i], cleaned_titles[j], idf=idf) >= threshold:
                adj[i].append(j)
                adj[j].append(i)

    # 找出所有連通分量（打包互相關聯的多篇新聞）
    visited = [False] * n
    raw_components: list[list[int]] = []
    for i in range(n):
        if visited[i]:
            continue
        comp: list[int] = []
        queue: deque[int] = deque([i])
        visited[i] = True
        while queue:
            curr = queue.popleft()
            comp.append(curr)
            for nxt in adj[curr]:
                if not visited[nxt]:
                    visited[nxt] = True
                    queue.append(nxt)
        comp.sort()
        raw_components.append(comp)

    # 第二輪：打包群組共識詞驗證，防止無關新聞鏈式漂移
    final_groups: list[list[int]] = []
    for comp in raw_components:
        final_groups.extend(_refine_component(comp, token_sets, idf))

    # 依原始出現順序排列各群組
    final_groups.sort(key=lambda g: g[0])

    clusters: list[dict[str, Any]] = []
    for group in final_groups:
        # 挑選群組內與其他成員平均連結度最高、或最先出現者作為代表
        rep_idx = group[0]
        rep_item = unique_items[rep_idx]
        extras = [
            _to_link_record(unique_items[idx], status="deduped")
            for idx in group
            if idx != rep_idx
        ]
        clusters.append({"representative": rep_item, "extras": extras})

    candidates: list[dict[str, Any]] = []
    all_links: list[dict[str, str]] = []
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
