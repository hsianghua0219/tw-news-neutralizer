"""
純規則過濾、網址正規化與指紋／字串相似度演算工具模組。

職責：
- 正規化 HTTP(S) 網址並移除常見追蹤查詢參數。
- 偵測促銷、抽獎、廣告標題等無效雜訊。
- 檢驗佔位指紋、清洗指紋格式、拆解槽位並比對既有指紋清單。

邊界條件：
- 嚴禁嵌入新聞分類表、導讀／正刊分流規則或前端欄位結構。
- 所有公開函式皆為無狀態純函式。
"""
from __future__ import annotations

import re
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

_MAX_FP_LEN = 24
_TRACKING_QUERY_PREFIXES = ("utm_", "fbclid", "gclid", "mc_", "spm", "ref")

_JUNK_TITLE_PATTERNS = (
    re.compile(r"(限時特賣|免運|折扣碼|團購|抽獎|點此領取|免費領|贈品|業配|贊助廣告)", re.IGNORECASE),
    re.compile(r"^(廣告|特企|快訊直播|影音)$"),
)
_LOTTERY_DIRECT_RE = re.compile(r"(第\d+期|彩券)")
_LOTTERY_TRIGGER_RE = re.compile(r"(開獎|大獎|中獎)")
_LOTTERY_CONTEXT_RE = re.compile(
    r"(派彩|頭獎|貳獎|參獎|槓龜|獎號|開出|抽獎|刮刮樂|樂透|威力彩|今彩539|雙贏彩|賓果|登錄發票|加碼送)"
)
_LOTTERY_SAFE_RE = re.compile(
    r"(內定|黑箱|造假|弊端|爭議|疑雲|調查|檢調|起訴|修法|制度|漏洞|查獲|詐騙)"
)

_INVALID_PLACEHOLDER_FPS = {
    "exact",
    "fp",
    "none",
    "null",
    "unknown",
    "matched_fp",
    "existing_fp",
}


def normalize_url(raw_url: str) -> str:
    """
    移除追蹤查詢參數並正規化網址，防止同一來源因追蹤碼被誤判為新連結。

    輸入：
    - raw_url: 原始網址字串。

    輸出：
    - 小寫 scheme/netloc、移除尾斜線與追蹤參數的網址；空字串回傳空字串。
    """
    u = (raw_url or "").strip()
    if not u:
        return ""
    try:
        parsed = urlparse(u)
        clean_query = [
            (k, v)
            for k, v in parse_qsl(parsed.query, keep_blank_values=True)
            if not k.lower().startswith(_TRACKING_QUERY_PREFIXES)
        ]
        return urlunparse(
            (
                parsed.scheme.lower(),
                parsed.netloc.lower(),
                parsed.path.rstrip("/"),
                "",
                urlencode(clean_query, doseq=True),
                "",
            )
        )
    except Exception:
        return u


def is_lottery_or_promo_noise(title: str = "", summary: str = "", text: str = "") -> bool:
    """
    判定文字是否為純樂透開獎或促銷抽獎雜訊（排除含公共爭議或調查字眼者）。

    輸入：
    - title, summary, text: 待檢查的文字欄位。

    輸出：
    - True 表示應過濾之雜訊；False 表示保留。
    """
    blob = f"{title or ''} {summary or ''} {text or ''}".strip()
    if not blob:
        return False
    if _LOTTERY_DIRECT_RE.search(blob):
        return True
    if _LOTTERY_TRIGGER_RE.search(blob) and _LOTTERY_CONTEXT_RE.search(blob):
        return not bool(_LOTTERY_SAFE_RE.search(blob))
    return False


def is_junk_item(item: dict[str, Any]) -> bool:
    """
    依長度、廣告詞與開獎特徵檢查單筆候選資料是否為垃圾項目。

    輸入：
    - item: 候選資料字典，讀取 `title` 與 `summary` / `rss_text`。

    輸出：
    - True 表示非有效內容應丟棄；False 表示通過初篩。
    """
    if not isinstance(item, dict):
        return True
    title = " ".join(str(item.get("title") or "").split()).strip()
    summary = " ".join(str(item.get("summary") or item.get("rss_text") or "").split()).strip()
    if len(title) < 4 and len(summary) < 8:
        return True
    if is_lottery_or_promo_noise(title, summary):
        return True
    if title and any(p.search(title) for p in _JUNK_TITLE_PATTERNS):
        return True
    return False


def clamp_compact_label(raw: Any, max_chars: int = 4) -> str:
    """
    移除所有空白字元並裁切標籤字串至指定長度上限。

    輸入：
    - raw: 原始標籤値。
    - max_chars: 最大字元數（預設 4）。

    輸出：
    - 清洗後的短標籤字串。
    """
    cleaned = re.sub(r"\s+", "", str(raw or "").strip())
    return cleaned[:max_chars] if max_chars > 0 and len(cleaned) > max_chars else cleaned


def is_placeholder_fp(fp: str) -> bool:
    """
    檢查指紋是否為無效佔位字詞或過短字元。

    輸入：
    - fp: 候選指紋字串。

    輸出：
    - True 表示佔位字或長度小於 4 字元（無效）；False 表示格式有效。
    """
    s = re.sub(r"[^\w\u4e00-\u9fff]+", "", str(fp or "").strip()).lower()
    if not s or s in _INVALID_PLACEHOLDER_FPS:
        return True
    return len(s) < 4


def sanitize_fp(raw_fp: str, max_len: int = _MAX_FP_LEN) -> str:
    """
    清洗指紋字串為僅含中英數底線的格式並裁切上限。

    輸入：
    - raw_fp: 原始指紋字串。
    - max_len: 最大字元數（預設 24）。

    輸出：
    - 正規化後的指紋字串（移除頭尾多餘底線）。
    """
    cleaned = re.sub(r"[^\w\u4e00-\u9fff]+", "_", str(raw_fp or "").strip())
    cleaned = re.sub(r"_+", "_", cleaned).strip("_")
    return cleaned[:max_len].rstrip("_") if len(cleaned) > max_len else cleaned


def split_fp_slots(fp: str) -> tuple[str, str, str]:
    """
    將指紋拆解為 `(日期前綴 mmdd, 主體 target, 錨點 anchor)` 三個槽位。

    輸入：
    - fp: 指紋字串（如 `1213_食安議題_稽查結果`）。

    輸出：
    - 三元組 `(mmdd, target, anchor)`，缺失槽位回傳空字串。
    """
    s = (fp or "").strip()
    m = re.match(r"^(\d{4})_?(.+)$", s)
    if m:
        mmdd, rest = m.group(1), m.group(2)
    else:
        mmdd, rest = "", s

    parts = [p for p in rest.split("_") if p]
    target = parts[0] if len(parts) >= 1 else ""
    anchor = "_".join(parts[1:]) if len(parts) >= 2 else ""
    return mmdd, target, anchor


def _char_bigrams(text: str) -> set[str]:
    norm = re.sub(r"[^\w\u4e00-\u9fff]+", "", (text or "").lower())
    if not norm:
        return set()
    if len(norm) == 1:
        return {norm}
    tokens = {norm[i : i + 2] for i in range(len(norm) - 1)}
    if len(norm) >= 2:
        tokens.add(norm)
    return tokens


def slot_similarity(a: str, b: str) -> float:
    """
    計算兩段指紋槽位文字之字元雙連詞重疊相似度（0.0 ~ 1.0）。

    輸入：
    - a, b: 欲比較的兩個字串。

    輸出：
    - 介於 0.0 至 1.0 的相似度分數。
    """
    sa = re.sub(r"[^\w\u4e00-\u9fff]+", "", (a or "").lower())
    sb = re.sub(r"[^\w\u4e00-\u9fff]+", "", (b or "").lower())
    if not sa or not sb:
        return 0.0
    if sa == sb:
        return 1.0
    if sa in sb or sb in sa:
        return min(len(sa), len(sb)) / max(len(sa), len(sb))
    ta = _char_bigrams(sa)
    tb = _char_bigrams(sb)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / min(len(ta), len(tb))


def match_existing_fp(candidate_fp: str, existing_fps: list[str]) -> str | None:
    """
    在既有指紋清單中比對精確相符或高相似度的指紋。

    輸入：
    - candidate_fp: 候選或待查指紋。
    - existing_fps: 已知指紋字串清單。

    輸出：
    - 最佳匹配的既有指紋字串；未達門檻或格式無效時回傳 None。

    邊界條件：
    - 兩者皆具 4 碼日期前綴且不相等時，不允許跨日模糊配對。
    - 主體槽相似度 >= 0.65，或錨點槽 >= 0.75 且主體槽 >= 0.45 時始得命中。
    """
    if candidate_fp in existing_fps:
        return candidate_fp

    cand_mmdd, cand_target, cand_anchor = split_fp_slots(candidate_fp)
    if not cand_target and not cand_anchor:
        return None

    best_fp: str | None = None
    best_score = 0.0

    for prev_fp in existing_fps:
        prev_mmdd, prev_target, prev_anchor = split_fp_slots(prev_fp)
        if cand_mmdd and prev_mmdd and cand_mmdd != prev_mmdd:
            continue

        target_sim = slot_similarity(cand_target, prev_target)
        anchor_sim = slot_similarity(cand_anchor, prev_anchor)

        if target_sim >= 0.65:
            score = 0.75 * target_sim + 0.25 * anchor_sim
            if score > best_score:
                best_score = score
                best_fp = prev_fp
            continue

        if cand_anchor and prev_anchor and anchor_sim >= 0.75 and target_sim >= 0.45:
            score = 0.5 * target_sim + 0.5 * anchor_sim
            if score > best_score:
                best_score = score
                best_fp = prev_fp

    return best_fp


_TITLE_PREFIX_RE = re.compile(
    r"^(?:【[^】]{1,10}】|［[^］]{1,10}］|\[[^\]]{1,10}\]|(?:獨|獨家|快訊|影|直播|專訪|即時)[／/》:：\s]+)\s*"
)
_TITLE_TRAILING_CAT_RE = re.compile(r"\s*[|｜]\s*(?:政治|社會|生活|國際|兩岸|產經|財經|地方|文化|運動|娛樂|科技|即時|新聞|焦點)\s*$")
_TITLE_TRAILING_PUB_RE = re.compile(r"\s+-\s+[^-]{1,24}$")
_BOILERPLATE_BIGRAMS = {
    "表示", "指出", "回應", "最新", "曝光", "新聞", "今日", "今天", "昨日", "今年",
    "報導", "網友", "民眾", "政府", "記者", "中央", "公視", "自由", "聯合",
}


def strip_media_title_suffix(title: str) -> str:
    """
    移除新聞標題常見之報導前綴標籤與尾端媒體／版塊後綴。

    輸入：
    - title: 原始新聞標題字串。

    輸出：
    - 清洗後的核心標題文字。
    """
    cleaned = " ".join(str(title or "").split()).strip()
    if not cleaned:
        return ""
    cleaned = _TITLE_TRAILING_PUB_RE.sub("", cleaned).strip()
    cleaned = _TITLE_TRAILING_CAT_RE.sub("", cleaned).strip()
    cleaned = _TITLE_PREFIX_RE.sub("", cleaned).strip()
    cleaned = _TITLE_TRAILING_CAT_RE.sub("", cleaned).strip()
    return cleaned


def _informative_ngrams(text: str, n: int) -> set[str]:
    norm = re.sub(r"[^\w\u4e00-\u9fff]+", "", strip_media_title_suffix(text).lower())
    if not norm:
        return set()
    if len(norm) < n:
        return {norm}
    grams = {norm[i : i + n] for i in range(len(norm) - n + 1)}
    if n == 2:
        grams = {g for g in grams if g not in _BOILERPLATE_BIGRAMS}
    return grams


def compute_title_match_score(title_a: str, title_b: str) -> float:
    """
    計算兩則新聞標題之跨媒體事件相似度（0.0 ~ 1.0）。

    輸入：
    - title_a, title_b: 兩則待比對的新聞標題。

    輸出：
    - 綜合雙連詞重疊率與三連詞實體重疊率的分數（0.0 ~ 1.0）。

    邊界條件：
    - 過濾常見新聞套語後若無足夠有效重疊（雙連詞 < 2 且無共同 3-gram），回傳 0.0。
    """
    ca = strip_media_title_suffix(title_a)
    cb = strip_media_title_suffix(title_b)
    if not ca or not cb:
        return 0.0
    if ca == cb:
        return 1.0

    b2_a = _informative_ngrams(ca, 2)
    b2_b = _informative_ngrams(cb, 2)
    b3_a = _informative_ngrams(ca, 3)
    b3_b = _informative_ngrams(cb, 3)

    shared_2 = len(b2_a & b2_b)
    shared_3 = len(b3_a & b3_b)
    if shared_2 < 2 and shared_3 < 1:
        return 0.0

    bg_score = (shared_2 / min(len(b2_a), len(b2_b))) if (b2_a and b2_b) else 0.0
    tg_score = (shared_3 / min(len(b3_a), len(b3_b))) if (b3_a and b3_b) else 0.0
    return min(1.0, round(max(bg_score, tg_score * 1.15), 4))


def match_title_in_pool(
    query_titles: list[str],
    target_titles: list[str],
    threshold: float = 0.30,
) -> tuple[int, float] | None:
    """
    以一組相關標題（如聚類主標題與子新聞標題）比對候選標題池，回傳最高分命中索引。

    輸入：
    - query_titles: 查詢事件的一或多個標題字串。
    - target_titles: 目標候選池標題串列。
    - threshold: 最低命中分數門檻（預設 0.30）。

    輸出：
    - `(命中索引, 最高分數)`；無任一目標達標時回傳 None。
    """
    best_idx = -1
    best_score = 0.0
    clean_queries = [q for q in query_titles if str(q or "").strip()]
    if not clean_queries or not target_titles:
        return None

    for idx, tgt in enumerate(target_titles):
        if not str(tgt or "").strip():
            continue
        for q in clean_queries:
            score = compute_title_match_score(q, tgt)
            if score >= threshold and score > best_score:
                best_score = score
                best_idx = idx

    return (best_idx, best_score) if best_idx >= 0 else None
