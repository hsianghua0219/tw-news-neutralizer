from collections import Counter, deque
import html
import math
import re
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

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

# 純結構特徵：過度符號與明顯非新聞模板（不在此做業配詞彙窮舉，交由 AI 依整篇摘要語意判斷）
_EXCESS_PUNCT_PATTERN = re.compile(r"[!！?？]{2,}|[★☆♥♡◆◇►▶]{2,}")
_LOTTERY_DIRECT_RE = re.compile(r"(第\d+期|彩券)")
_LOTTERY_TRIGGER_RE = re.compile(r"(開獎|大獎|中獎)")
_LOTTERY_CONTEXT_RE = re.compile(
    r"(派彩|頭獎|貳獎|參獎|槓龜|獎號|開出|抽獎|刮刮樂|樂透|威力彩|今彩539|雙贏彩|賓果|登錄發票|加碼送)"
)
_LOTTERY_SAFE_RE = re.compile(
    r"(內定|黑箱|造假|弊端|爭議|疑雲|調查|檢調|起訴|修法|制度|漏洞|查獲|詐騙)"
)
_LOTTERY_TICKER_PATTERN = re.compile(
    r"第?\d{2,4}期.{0,12}(?:頭獎|中獎|開出|派彩)|(?:加權|台股|指數).{0,10}(?:漲|跌)\d+[\d,.]*點"
)
_HOROSCOPE_PATTERN = re.compile(
    r"(?:白羊|金牛|雙子|巨蟹|獅子|處女|天秤|天蠍|射手|摩羯|水瓶|雙魚|牡羊|魔羯)座?.{0,6}(?:運勢|貴人|財運|桃花|注意)"
)


def _clean_text(raw: str | None) -> str:
    if not raw:
        return ""
    no_tags = re.sub(r"<[^>]+>", " ", str(raw))
    return " ".join(html.unescape(no_tags).split()).strip()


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
    """純結構化清理標題開頭標籤與尾端來源分隔片段。"""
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


def is_lottery_or_promo_noise(title: str = "", summary: str = "", text: str = "") -> bool:
    blob = f"{title or ''} {summary or ''} {text or ''}".strip()
    if not blob:
        return False
    if _LOTTERY_DIRECT_RE.search(blob):
        return True
    if _LOTTERY_TRIGGER_RE.search(blob) and _LOTTERY_CONTEXT_RE.search(blob):
        if _LOTTERY_SAFE_RE.search(blob):
            return False
        return True
    return False


def _is_structural_spam(title: str, summary: str = "") -> bool:
    """純結構初篩：只過濾明顯非新聞模板，避免誤殺不重複新聞與業配語意交由 AI 判別。"""
    t = _clean_text(title)
    s = _clean_text(summary)[:120]
    combined = f"{t} {s}".strip()
    if not combined:
        return True
    if is_lottery_or_promo_noise(t, s):
        return True
    if _EXCESS_PUNCT_PATTERN.search(combined):
        return True
    if _LOTTERY_TICKER_PATTERN.search(combined) and len(t) <= 32:
        return True
    if _HOROSCOPE_PATTERN.search(combined):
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


def normalize_title(title: str) -> str:
    cleaned = strip_media_and_noise(title).lower()
    return re.sub(r"[^\w\u4e00-\u9fff]+", "", cleaned)


def _text_to_weights(text: str, scale: float = 1.0) -> dict[str, float]:
    """從單段文字抽取詞塊權重（英數 >=2、中文 2-gram / 3-gram）。"""
    cleaned = _clean_text(text).lower()
    if not cleaned or scale <= 0:
        return {}

    weights: dict[str, float] = {}
    for seg in re.findall(r"[a-z0-9]{2,}|[\u4e00-\u9fff]{2,}", cleaned):
        if re.fullmatch(r"[a-z0-9]{2,}", seg):
            weights[seg] = max(weights.get(seg, 0.0), 1.6 * scale)
            continue
        if len(seg) >= 2:
            for i in range(len(seg) - 1):
                g2 = seg[i : i + 2]
                weights[g2] = max(weights.get(g2, 0.0), 1.0 * scale)
        if len(seg) >= 3:
            for i in range(len(seg) - 2):
                g3 = seg[i : i + 3]
                weights[g3] = max(weights.get(g3, 0.0), 1.3 * scale)
    return weights


def _extract_weighted_tokens(
    title: str,
    summary: str = "",
    summary_limit: int = 120,
    summary_scale: float = 0.25,
) -> dict[str, float]:
    """以標題為主、摘要為低權重輔助抽取詞塊，避免不同事件因摘要背景詞相似而被誤併。"""
    title_weights = _text_to_weights(strip_media_and_noise(title), scale=1.0)
    if not summary:
        return title_weights

    summary_weights = _text_to_weights(_clean_text(summary)[:summary_limit], scale=summary_scale)
    merged = dict(title_weights)
    for tok, w in summary_weights.items():
        if w > merged.get(tok, 0.0):
            merged[tok] = w
    return merged


def _build_idf_weights(docs_tokens: list[dict[str, float]]) -> dict[str, float]:
    doc_freq: Counter[str] = Counter()
    total_docs = max(len(docs_tokens), 1)
    for w_map in docs_tokens:
        for tok in w_map:
            doc_freq[tok] += 1

    idf: dict[str, float] = {}
    for tok, df in doc_freq.items():
        ratio = df / total_docs
        if ratio >= 0.25:
            idf[tok] = 0.15
        else:
            idf[tok] = math.log((total_docs + 1) / (df + 0.5)) + 0.5
    return idf


def similarity(
    a_title: str,
    b_title: str,
    a_summary: str = "",
    b_summary: str = "",
    idf: dict[str, float] | None = None,
    wa: dict[str, float] | None = None,
    wb: dict[str, float] | None = None,
) -> float:
    na, nb = normalize_title(a_title), normalize_title(b_title)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    if na in nb or nb in na:
        shorter, longer = (na, nb) if len(na) <= len(nb) else (nb, na)
        if len(shorter) >= 10:
            return max(0.80, len(shorter) / len(longer))

    wa = wa if wa is not None else _extract_weighted_tokens(a_title, a_summary)
    wb = wb if wb is not None else _extract_weighted_tokens(b_title, b_summary)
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
            if len(tok) >= 3 and idf_w >= 1.3:
                high_specificity_hits += 1

    weighted_jaccard = (inter_weight / union_weight) if union_weight > 0 else 0.0
    min_side = min(sum_wa, sum_wb)
    overlap_coeff = (inter_weight / min_side) if min_side > 0 else 0.0

    # 提高高專有名詞加成門檻，避免不同事件因 1~2 個共用詞被誤併
    boost = 0.0
    if high_specificity_hits >= 4:
        boost = 0.22
    elif high_specificity_hits == 3:
        boost = 0.14

    score = weighted_jaccard * 0.45 + overlap_coeff * 0.30 + boost
    return round(min(1.0, score), 4)


def _refine_component(
    indices: list[int],
    token_sets: list[set[str]],
    idf: dict[str, float],
) -> list[list[int]]:
    """第二輪共識詞驗證：剔除僅靠單一橋接詞誤連的離群條目。"""
    if len(indices) <= 2:
        return [indices]

    group_freq: Counter[str] = Counter()
    for idx in indices:
        for tok in token_sets[idx]:
            if len(tok) >= 3 and idf.get(tok, 1.0) >= 1.3:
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
        "summary": item.get("summary", ""),
        "status": status,
    }


def deduplicate_items(
    items: list[dict[str, Any]],
    threshold: float = 0.42,
    max_candidates: int | None = None,
) -> dict[str, Any]:
    """純結構初篩＋保守多新聞打包聚類（避免誤殺不重複新聞）。"""
    unique_items: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    filtered_out = 0

    for item in items:
        if not isinstance(item, dict):
            continue
        url = _clean_text(item.get("url"))
        if not url or url in seen_urls:
            continue

        raw_title = _clean_text(item.get("title"))
        cleaned_title = strip_media_and_noise(raw_title) or raw_title
        cleaned_summary = _clean_text(item.get("summary") or item.get("rss_text"))[:240]

        if _is_structural_spam(cleaned_title, cleaned_summary):
            filtered_out += 1
            continue

        seen_urls.add(url)
        normalized_item = dict(item)
        normalized_item["raw_title"] = raw_title
        normalized_item["title"] = cleaned_title
        normalized_item["summary"] = cleaned_summary
        normalized_item["url"] = url
        unique_items.append(normalized_item)

    n = len(unique_items)
    if n == 0:
        return {"candidates": [], "related_links": [], "filtered_out": filtered_out}

    weight_maps = [
        _extract_weighted_tokens(it["title"], it.get("summary") or it.get("rss_text") or "")
        for it in unique_items
    ]
    idf = _build_idf_weights(weight_maps)
    token_sets = [set(w_map.keys()) for w_map in weight_maps]

    adj: list[list[int]] = [[] for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            score = similarity(
                unique_items[i]["title"],
                unique_items[j]["title"],
                unique_items[i].get("summary") or unique_items[i].get("rss_text") or "",
                unique_items[j].get("summary") or unique_items[j].get("rss_text") or "",
                idf=idf,
                wa=weight_maps[i],
                wb=weight_maps[j],
            )
            if score >= threshold:
                adj[i].append(j)
                adj[j].append(i)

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

    final_groups: list[list[int]] = []
    for comp in raw_components:
        final_groups.extend(_refine_component(comp, token_sets, idf))
    final_groups.sort(key=lambda g: g[0])

    clusters: list[dict[str, Any]] = []
    for group in final_groups:
        rep_idx = group[0]
        rep_item = dict(unique_items[rep_idx])
        extras = [
            _to_link_record(unique_items[idx], status="deduped")
            for idx in group
            if idx != rep_idx
        ]
        cluster_sources: list[str] = []
        for src in [rep_item.get("source")] + [ex.get("source") for ex in extras]:
            s_clean = " ".join(str(src or "").split()).strip()
            if s_clean and s_clean not in cluster_sources:
                cluster_sources.append(s_clean)
        rep_item["local_dup_count"] = len(extras)
        rep_item["local_sources"] = cluster_sources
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
        "filtered_out": filtered_out,
    }