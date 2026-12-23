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

from functools import lru_cache
import json
from pathlib import Path
import re
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from tools.tool_config import (
    get_publisher_overrides,
    get_region_context,
    resolve_site_config_path,
)

_MAX_FP_LEN = 24
_TRACKING_QUERY_PREFIXES = ("utm_", "fbclid", "gclid", "mc_", "spm", "ref")
_REPO_ROOT = Path(__file__).resolve().parents[2]
_DEFAULT_PUBLISHERS_PATH = _REPO_ROOT / "profiles" / "zh-tw" / "publishers.json"
_PUBLISHERS_JSON_PATH: Path | None = None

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

_CJK_CHAR_RE = re.compile(r"[\u4e00-\u9fff]")
_PUB_SUFFIX_TRIM_RE = re.compile(r"(?:新聞網|新聞台|新聞|電子報|報系)$")
_TRAILING_ON_AGG_CANDIDATE_RE = re.compile(r"\s+on\s+([^|/／\-]{2,32})\s*$", re.IGNORECASE)
_DATELINE_BRACKET_RE = re.compile(r"[（(【〔\[]\s*([^）)】〕\]]{2,36})\s*[）)】〕\]]")
_DATELINE_STOP_PREFIX_RE = re.compile(r"(?:記者|特派員|綜合報導|綜合外電|即時報導|編輯|整理|編譯)")
_BODY_CREDIT_RE = re.compile(
    r"(?:^|[\s（(【〔])(?:更多|文\s*[／/]|圖\s*[／/]|記者[^\s／/]{1,10}\s*[／/])?\s*([^\s／/，,。：:（(【〔）)】〕]{2,20})(?=\s*(?:報導|[／/]))"
)

_FILTERED_DESK_AUTHORS_RE = re.compile(r"(?:網搜小組|編輯部|生活中心|娛樂中心|大陸中心)")
_LEAD_DESK_BYLINE_RE = re.compile(
    r"^(?:【[^】]{1,12}】\s*)?(?:網搜小組|編輯部|生活中心|娛樂中心|大陸中心)(?:\s*[／/:：\s]|$|報導|綜合)"
)
_STANDARD_DATELINE_RE = re.compile(
    r"(?:"
    r"[（(]\s*中央社(?:記者[^）)]{1,20}?)?[\u4e00-\u9fff]{2,8}\d{0,2}日?(?:綜合外)?電\s*[）)]"
    r"|(?:^|[\s【〔])(?:特派)?記者[\u4e00-\u9fffA-Za-z·．]{1,10}\s*[／/]\s*[\u4e00-\u9fff]{2,12}(?:即時|專)?報導"
    r"|〔(?:特派)?記者[\u4e00-\u9fffA-Za-z·．]{1,10}[／/][\u4e00-\u9fff]{2,12}報導〕"
    r")"
)

_URL_DEEP_PATH_RE = re.compile(
    r"/(?:topic|topics|feature|features|special|project|projects|indepth|in-depth|investigat\w*|deep|analysis|longread|column|columns|story)/",
    re.IGNORECASE,
)
_URL_INTL_PATH_RE = re.compile(
    r"/(?:world|global|international|intl|intworld|aopl|acn|overseas|foreign)/",
    re.IGNORECASE,
)
_URL_SUBCHANNEL_PATH_RE = re.compile(
    r"/(?:politics|policy|civic|society|tech|technology|science|finance|economy|business|environment|climate|aipl|afe|asoc|acul|acit)/",
    re.IGNORECASE,
)
_URL_ENTERTAINMENT_PATH_RE = re.compile(
    r"/(?:entertainment|star|stars|showbiz|celebrity|gossip|horoscope|zodiac|fashion|beauty|novelty|fun|amov)/",
    re.IGNORECASE,
)
_URL_HEALTH_PATH_RE = re.compile(r"/(?:health|medical|wellness|care)/", re.IGNORECASE)
_URL_LIFE_PATH_RE = re.compile(r"/(?:life|lifestyle|living|food|travel|fashion|style|horoscope|zodiac)/", re.IGNORECASE)

_HEALTH_FARM_TITLE_PATTERNS = (
    re.compile(r"揭\s*[0-9一二三四五六七八九十]+[大個種項](?:地雷|徵兆|習慣|食物|禁忌)"),
    re.compile(r"狂吃.*也難"),
    re.compile(r"醫曝"),
    re.compile(r"營養師揭"),
)
_HEALTH_ADVISORY_HINT_RE = re.compile(
    r"(?:地雷|徵兆|禁忌|養生|保健|抗老|排毒|降血糖|降血脂|護肝|護腎|瘦身|減肥|怎麼吃|這樣吃|別再吃|少吃|多吃|補鈣|飲食|食物|中醫|醫師|營養師|洗腎|脂肪肝|膽固醇|失眠|護眼)"
)
_CONCRETE_HEALTH_NEWS_VERBS_RE = re.compile(
    r"(?:(?:研究|期刊).{0,4}發表|發表.{0,4}研究|臨床試驗|新藥.{0,4}核准|核准(?:新藥|上市)|"
    r"(?:衛福部|食藥署|疾管署|健保署|國健署|[\u4e00-\u9fff]{1,4}(?:公會|協會))|"
    r"健保(?:給付|政策|制度|總額)|納健保|公費疫苗|預防性下架|下架回收|召回|裁罰|頒布|修法)"
)
_CIVIC_HARD_NEWS_RE = re.compile(
    r"(?:[\u4e00-\u9fff]{1,4}(?:部|署|局|院|會|府|公會)|颱風|豪雨|地震|停班停課|"
    r"台鐵|高鐵|捷運|桃機|航班|停[電水]|斷水|裁罰|下架|回收|公告|修法|法案|預算|公費疫苗|新藥核准|研究發表)"
)
_ENTERTAINMENT_HINT_RE = re.compile(
    r"(?:女星|男星|藝人|歌手|演員|偶像|韓團|女團|男團|偶像劇|綜藝|金曲|金馬|金鐘|紅毯|婚變|離婚|緋聞|戀情|放閃|曬照|比基尼|寫真|網紅|YouTuber|啦啦隊|票房|演唱會|首映)"
)
_HEALTH_HINT_RE = re.compile(
    r"(?:養生|保健|減肥|瘦身|營養師|醫曝|醫揭|衛教|抗老|排毒|脂肪肝|血糖|血壓|膽固醇|洗腎|地雷食物|食物禁忌|益生菌|維生素|中醫|癌[症風險]?|食療|食補|護眼|骨質疏鬆)"
)
_LIFE_HINT_RE = re.compile(
    r"(?:星座|運勢|生肖|風水|開運|美食|小吃|餐廳|優惠|買一送一|打卡|景點|旅遊|飯店|民宿|穿搭|美妝|開箱|網搜|Dcard|PTT|Threads|爆紅|網友笑翻)"
)
_RESTRICTED_PREFILTER_CATEGORIES = {"健康", "生活", "娛樂"}
_HEALTH_SPECIALTY_IDS = {"edh", "heho", "top1health", "careonline", "uho", "commonhealth"}


def _compact_pub_key(raw: str) -> str:
    text = str(raw or "").strip().replace("臺", "台").lower()
    return re.sub(r"[\s\-_·・|｜/／!！&＆.。]+", "", text)


@lru_cache(maxsize=4)
def _load_publisher_index_for(config_key: str, pub_path_str: str, pub_mtime_ns: int) -> dict[str, Any]:
    raw_data: dict[str, Any] = {"version": 1, "aggregators": [], "publishers": []}
    pub_path = Path(pub_path_str)
    if pub_path.is_file():
        try:
            loaded = json.loads(pub_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                raw_data = {
                    "version": loaded.get("version", 1),
                    "aggregators": list(loaded.get("aggregators") or []),
                    "publishers": list(loaded.get("publishers") or []),
                }
        except Exception:
            pass

    try:
        overrides = get_publisher_overrides()
    except Exception:
        overrides = {"publishers": [], "aggregators": []}

    if overrides.get("aggregators"):
        agg_map = {
            str(e.get("id") or "").strip(): dict(e)
            for e in raw_data["aggregators"]
            if isinstance(e, dict) and e.get("id")
        }
        for e in overrides["aggregators"]:
            eid = str(e.get("id") or "").strip()
            if eid:
                agg_map[eid] = dict(e)
        raw_data["aggregators"] = list(agg_map.values())

    if overrides.get("publishers"):
        pub_map = {
            str(e.get("id") or "").strip().lower(): dict(e)
            for e in raw_data["publishers"]
            if isinstance(e, dict) and e.get("id")
        }
        for e in overrides["publishers"]:
            pid = str(e.get("id") or "").strip().lower()
            if pid:
                pub_map[pid] = dict(e)
        raw_data["publishers"] = list(pub_map.values())

    agg_keys: set[str] = set()
    agg_prefixes: list[str] = []
    agg_domains: set[str] = set()
    aggregators_by_id: dict[str, dict[str, Any]] = {}

    for entry in raw_data.get("aggregators") or []:
        if not isinstance(entry, dict):
            continue
        eid = str(entry.get("id") or "").strip()
        if eid:
            aggregators_by_id[eid] = entry
        for name in (
            eid,
            entry.get("display_name"),
            entry.get("short_name"),
            *(entry.get("aliases") or []),
            *(entry.get("typos") or []),
        ):
            k = _compact_pub_key(str(name or ""))
            if k:
                agg_keys.add(k)
        for pref in entry.get("prefixes") or []:
            pk = _compact_pub_key(str(pref or ""))
            if pk and pk not in agg_prefixes:
                agg_prefixes.append(pk)
        for dom in entry.get("domains") or []:
            d = str(dom or "").strip().lower().lstrip(".")
            if d:
                agg_domains.add(d)

    publishers_by_id: dict[str, dict[str, Any]] = {}
    alias_to_id: dict[str, str] = {}
    domain_to_id: dict[str, str] = {}
    cjk_aliases: dict[str, str] = {}

    for entry in raw_data.get("publishers") or []:
        if not isinstance(entry, dict):
            continue
        pub_id = str(entry.get("id") or "").strip().lower()
        if not pub_id:
            continue
        publishers_by_id[pub_id] = entry

        names = [
            pub_id,
            entry.get("display_name"),
            entry.get("short_name"),
            *(entry.get("aliases") or []),
            *(entry.get("typos") or []),
        ]
        for raw_name in names:
            k = _compact_pub_key(str(raw_name or ""))
            if not k or k in agg_keys:
                continue
            alias_to_id.setdefault(k, pub_id)
            if len(k) >= 3 and _CJK_CHAR_RE.search(k):
                cjk_aliases.setdefault(k, pub_id)

        for dom in entry.get("domains") or []:
            d = str(dom or "").strip().lower().lstrip(".")
            if d:
                domain_to_id.setdefault(d, pub_id)

    sorted_domains = tuple(sorted(domain_to_id.items(), key=lambda kv: len(kv[0]), reverse=True))
    sorted_agg_domains = tuple(sorted(agg_domains, key=len, reverse=True))
    sorted_cjk_aliases = tuple(sorted(cjk_aliases.items(), key=lambda kv: len(kv[0]), reverse=True))

    return {
        "raw": raw_data,
        "aggregators_by_id": aggregators_by_id,
        "agg_keys": frozenset(agg_keys),
        "agg_prefixes": tuple(sorted(agg_prefixes, key=len, reverse=True)),
        "agg_domains": sorted_agg_domains,
        "publishers_by_id": publishers_by_id,
        "alias_to_id": alias_to_id,
        "cjk_aliases": sorted_cjk_aliases,
        "domain_pairs": sorted_domains,
    }


def _load_publisher_index() -> dict[str, Any]:
    try:
        cfg_path = resolve_site_config_path()
        cfg_mtime = cfg_path.stat().st_mtime_ns if cfg_path.is_file() else -1
        config_key = f"{cfg_path}:{cfg_mtime}"
    except Exception:
        config_key = "default"

    pub_path_str = ""
    if _PUBLISHERS_JSON_PATH is not None:
        pub_path = Path(_PUBLISHERS_JSON_PATH)
        pub_path_str = str(pub_path)
        pub_mtime = pub_path.stat().st_mtime_ns if pub_path.is_file() else -1
    else:
        try:
            rel_pub = str(get_publisher_overrides().get("publishers_file") or "").strip()
        except Exception:
            rel_pub = ""
        if rel_pub:
            cand = Path(rel_pub)
            pub_path = cand if cand.is_absolute() else (_REPO_ROOT / cand).resolve()
            pub_path_str = str(pub_path)
            pub_mtime = pub_path.stat().st_mtime_ns if pub_path.is_file() else -1
        else:
            pub_mtime = -1

    return _load_publisher_index_for(config_key, pub_path_str, pub_mtime)


def reload_publisher_registry() -> dict[str, Any]:
    """清除快取並重新載入公開媒體註冊表與設定覆寫。"""
    _load_publisher_index_for.cache_clear()
    return _load_publisher_index()["raw"]


def get_publisher_registry() -> dict[str, Any]:
    """取得已載入的媒體公開註冊表內容（`aggregators` 與 `publishers`）。"""
    return _load_publisher_index()["raw"]


def is_known_publisher_id(pub_id: str) -> bool:
    """判定代碼是否屬於公開註冊表內已固定登錄的正規媒體 ID。"""
    return str(pub_id or "").strip().lower() in _load_publisher_index()["publishers_by_id"]


def get_publisher_display_name(pub_id: str, use_short: bool = False, fallback: str = "") -> str:
    """依短變數 `pub_id` 自公開註冊表查得顯示名稱（`display_name` 或 `short_name`）。"""
    key = str(pub_id or "").strip().lower()
    entry = _load_publisher_index()["publishers_by_id"].get(key)
    if entry:
        if use_short:
            return str(entry.get("short_name") or entry.get("display_name") or fallback or key).strip()
        return str(entry.get("display_name") or entry.get("short_name") or fallback or key).strip()
    return str(fallback or pub_id or "").strip()


def _domain_from_url(raw_url: str) -> str:
    u = str(raw_url or "").strip()
    if not u:
        return ""
    try:
        host = (urlparse(u).netloc or "").lower()
        if host.startswith("www."):
            host = host[4:]
        return host
    except Exception:
        return ""


def _canonical_from_domain(raw_url: str) -> str:
    host = _domain_from_url(raw_url)
    if not host:
        return ""
    idx = _load_publisher_index()
    for agg_dom in idx["agg_domains"]:
        if host == agg_dom or host.endswith(f".{agg_dom}"):
            return ""
    for dom, slug in idx["domain_pairs"]:
        if host == dom or host.endswith(f".{dom}"):
            return slug
    return ""


def is_aggregator_url(raw_url: str) -> bool:
    """判定網址是否屬於純轉載聚合平台網域。"""
    host = _domain_from_url(raw_url)
    if not host:
        return False
    agg_doms = _load_publisher_index()["agg_domains"]
    return any(host == d or host.endswith(f".{d}") for d in agg_doms)


def is_aggregator_publisher(raw_name: str) -> bool:
    """判定來源字串是否為 Yahoo奇摩新聞 / MSN / LINE TODAY / Google 新聞等純轉載聚合平台。"""
    key = _compact_pub_key(raw_name)
    if not key:
        return False
    idx = _load_publisher_index()
    if key in idx["agg_keys"]:
        return True
    return any(key.startswith(prefix) for prefix in idx["agg_prefixes"])


def strip_publisher_suffix(raw_name: str) -> str:
    """剝離來源字串中常見之轉載平台尾綴（如 `on MSN`、`／Yahoo奇摩新聞`、`- LINE TODAY`）。"""
    text = " ".join(str(raw_name or "").split()).strip()
    if not text:
        return ""
    while True:
        prev = text
        m_on = _TRAILING_ON_AGG_CANDIDATE_RE.search(text)
        if m_on and is_aggregator_publisher(m_on.group(1)):
            text = text[: m_on.start()].strip()
        for sep in (" - ", "／", "｜", "|"):
            if sep in text:
                left, right = text.rsplit(sep, 1)
                left_s, right_s = left.strip(), right.strip()
                if left_s and right_s and is_aggregator_publisher(right_s):
                    text = left_s
                elif left_s and right_s and is_aggregator_publisher(left_s) and not is_aggregator_publisher(right_s):
                    text = right_s
        if text == prev:
            break
    return text


def normalize_publisher_name(raw_name: str) -> str:
    """
    將媒體名稱、別名或誤植名正規化為單一 canonical publisher 簡寫變數 ID；若為無法還原母媒體的純轉載平台則回傳空字串。
    """
    cleaned = strip_publisher_suffix(raw_name)
    if not cleaned or is_aggregator_publisher(cleaned):
        return ""
    key = _compact_pub_key(cleaned)
    if not key:
        return ""
    idx = _load_publisher_index()
    alias_to_id = idx["alias_to_id"]
    if key in alias_to_id:
        return alias_to_id[key]

    trimmed = _PUB_SUFFIX_TRIM_RE.sub("", key)
    if trimmed and trimmed in alias_to_id:
        return alias_to_id[trimmed]

    for alias, slug in idx["cjk_aliases"]:
        if alias in key:
            return slug
    return key


def _extract_publisher_from_title_tail(raw_title: str) -> str:
    text = " ".join(str(raw_title or "").split()).strip()
    if not text:
        return ""
    m_on = _TRAILING_ON_AGG_CANDIDATE_RE.search(text)
    if m_on and is_aggregator_publisher(m_on.group(1)):
        text = text[: m_on.start()].strip()
    for sep in (" - ", "／", "｜", "|"):
        if sep in text:
            _, right = text.rsplit(sep, 1)
            right_clean = right.strip()
            if right_clean and len(right_clean) <= 28:
                norm = normalize_publisher_name(right_clean)
                if norm and (is_known_publisher_id(norm) or sep == " - "):
                    return norm
    return ""


def _extract_publisher_from_body(body_text: str) -> str:
    text = " ".join(str(body_text or "").split()).strip()
    if not text:
        return ""
    head = text[:400]

    for bracket_inner in _DATELINE_BRACKET_RE.findall(head):
        cleaned = " ".join(bracket_inner.split()).strip()
        if not cleaned:
            continue
        candidate = _DATELINE_STOP_PREFIX_RE.split(cleaned, maxsplit=1)[0].strip()
        if 2 <= len(candidate) <= 20:
            norm = normalize_publisher_name(candidate)
            if norm and is_known_publisher_id(norm):
                return norm

    for m in _BODY_CREDIT_RE.finditer(head):
        cand = m.group(1).strip()
        if not cand or _DATELINE_STOP_PREFIX_RE.match(cand):
            continue
        norm = normalize_publisher_name(cand)
        if norm and is_known_publisher_id(norm):
            return norm

    return ""


def extract_canonical_publisher(item_or_ref: dict[str, Any] | str) -> str:
    """
    從文章或來源引用物件還原原始發稿媒體（canonical_publisher 簡寫變數 ID）。
    若來源為純轉載聚合平台，依序嘗試從 RSS source/publisher、publisher_url、標題尾端、內文電頭與非聚合網域抽取母媒體；
    皆無法還原時回傳空字串。
    """
    if isinstance(item_or_ref, str):
        return normalize_publisher_name(item_or_ref)
    if not isinstance(item_or_ref, dict):
        return ""

    for key in ("publisher_id", "canonical_publisher", "publisher", "source"):
        val = str(item_or_ref.get(key) or "").strip()
        if not val:
            continue
        norm = normalize_publisher_name(val)
        if norm:
            return norm

    pub_url = str(item_or_ref.get("publisher_url") or "").strip()
    if pub_url:
        from_pub_dom = _canonical_from_domain(pub_url)
        if from_pub_dom:
            return from_pub_dom

    for t_key in ("raw_title", "title"):
        t_val = str(item_or_ref.get(t_key) or "").strip()
        if t_val:
            from_title = _extract_publisher_from_title_tail(t_val)
            if from_title:
                return from_title

    body_blob = " ".join(
        str(item_or_ref.get(k) or "").strip()
        for k in ("rss_text", "summary")
        if str(item_or_ref.get(k) or "").strip()
    )
    if body_blob:
        from_body = _extract_publisher_from_body(body_blob)
        if from_body:
            return from_body

    url = str(item_or_ref.get("url") or item_or_ref.get("link") or item_or_ref.get("href") or "").strip()
    if url:
        from_url_dom = _canonical_from_domain(url)
        if from_url_dom:
            return from_url_dom

    return ""


def summarize_canonical_publishers(items_or_refs: list[dict[str, Any] | str]) -> dict[str, Any]:
    """
    彙整一組文章或引用來源之正規化獨立母媒體集合與有效來源數。
    - `unique_publishers`: 去重後之獨立母媒體簡寫 ID 清單（不含未還原之純轉載平台）。
    - `independent_source_count`: `len(unique_publishers)`。
    - `effective_source_count`: 若有獨立母媒體則等於其數量；若僅有未還原純轉載平台則計為 `0.5`（不計入獨立多源加權）。
    """
    unique_pubs: list[str] = []
    seen_pubs: set[str] = set()
    unresolved_agg = 0

    def _add_pub(slug: str) -> None:
        s = str(slug or "").strip()
        if s and s not in seen_pubs:
            seen_pubs.add(s)
            unique_pubs.append(s)

    for entry in items_or_refs or []:
        if isinstance(entry, str):
            pub = normalize_publisher_name(entry)
            if pub:
                _add_pub(pub)
            elif is_aggregator_publisher(entry):
                unresolved_agg += 1
            continue
        if not isinstance(entry, dict):
            continue

        pub = extract_canonical_publisher(entry)
        if pub:
            _add_pub(pub)
        else:
            raw_src = str(entry.get("publisher") or entry.get("source") or "").strip()
            raw_url = str(entry.get("url") or entry.get("link") or "").strip()
            if is_aggregator_publisher(raw_src) or is_aggregator_url(raw_url):
                unresolved_agg += 1

        for extra_pub in entry.get("cluster_publishers") or entry.get("unique_publishers") or []:
            norm_extra = normalize_publisher_name(str(extra_pub))
            if norm_extra:
                _add_pub(norm_extra)
        for cref in entry.get("cluster_refs") or []:
            if isinstance(cref, dict):
                cpub = extract_canonical_publisher(cref)
                if cpub:
                    _add_pub(cpub)

    indep_count = len(unique_pubs)
    eff_count = float(indep_count) if indep_count > 0 else (0.5 if unresolved_agg > 0 else 0.0)
    return {
        "unique_publishers": sorted(unique_pubs),
        "independent_source_count": indep_count,
        "effective_source_count": eff_count,
        "unresolved_aggregator_count": unresolved_agg,
    }


def has_standard_dateline(item: dict[str, Any]) -> bool:
    """判定內文開頭是否具備標準電頭格式，如 `（中央社記者○○○台北○日電）` 或 `記者○○○／台北報導`。"""
    if not isinstance(item, dict):
        return False
    body = " ".join(str(item.get("rss_text") or item.get("summary") or "").split()).strip()
    if not body:
        return False
    return bool(_STANDARD_DATELINE_RE.search(body[:160]))


def is_filtered_desk_author(item: dict[str, Any]) -> bool:
    """
    判定是否為改寫微博／小紅書或社群熱議常見之部門代稱署名：
    `網搜小組`、`編輯部`、`生活中心`、`娛樂中心`、`大陸中心`。
    若內文開頭具備具名記者標準電頭，則不誤殺。
    """
    if not isinstance(item, dict):
        return False
    if has_standard_dateline(item):
        return False
    author = " ".join(str(item.get("author") or "").split()).strip()
    if author and _FILTERED_DESK_AUTHORS_RE.search(author):
        return True
    lead = " ".join(str(item.get("rss_text") or item.get("summary") or "").split()).strip()[:100]
    if lead and _LEAD_DESK_BYLINE_RE.search(lead):
        return True
    return False


def compute_url_channel_bonus(url: str, publisher_url: str = "") -> float:
    """
    依網址路徑給予頻道加權：
    - 深度專題／調查／評論：+4.0
    - 國際／兩岸頻道：+3.0
    - 政策／政治／科技／財經／環境子頻道：+2.0
    - 娛樂／星聞／星座路徑：-2.0
    """
    candidates = [str(url or "").strip(), str(publisher_url or "").strip()]
    best_bonus = 0.0
    saw_ent = False
    for raw_u in candidates:
        if not raw_u:
            continue
        try:
            parsed = urlparse(raw_u)
            host = (parsed.netloc or "").lower()
            path = (parsed.path or "").lower()
        except Exception:
            continue
        if is_aggregator_url(raw_u) and path in ("", "/", "/rss", "/search"):
            continue
        if _URL_DEEP_PATH_RE.search(path):
            best_bonus = max(best_bonus, 4.0)
        if _URL_INTL_PATH_RE.search(path):
            best_bonus = max(best_bonus, 3.0)
        if _URL_SUBCHANNEL_PATH_RE.search(path):
            best_bonus = max(best_bonus, 2.0)
        if _URL_ENTERTAINMENT_PATH_RE.search(path) or host.startswith("star."):
            saw_ent = True
    if best_bonus > 0.0:
        return best_bonus
    return -2.0 if saw_ent else 0.0


def _matches_civic_hard_news(text: str) -> bool:
    if not text:
        return False
    if _CIVIC_HARD_NEWS_RE.search(text):
        return True
    try:
        extra_kws = get_region_context().get("hard_news_keywords") or []
    except Exception:
        extra_kws = []
    return any(kw in text for kw in extra_kws if kw)


def _get_health_specialty_ids() -> set[str]:
    try:
        custom = get_publisher_overrides().get("health_specialty_ids") or set()
    except Exception:
        custom = set()
    return set(_HEALTH_SPECIALTY_IDS) | set(custom)


def detect_prefilter_category(item: dict[str, Any]) -> str:
    """
    前置分類嚴格化偵測：識別是否屬於 `健康`、`生活`、`娛樂` 類別，否則回傳空字串。
    針對綜合性 `lifehealth`／`/ahel/` 路徑，若標題明確屬氣象災防、交通或部會公告，不誤歸為軟性生活文。
    """
    if not isinstance(item, dict):
        return ""
    explicit = str(item.get("category") or item.get("prefilter_category") or "").strip()
    if explicit in _RESTRICTED_PREFILTER_CATEGORIES:
        return explicit

    title = " ".join(str(item.get("title") or "").split()).strip()
    summary = " ".join(str(item.get("summary") or item.get("rss_text") or "").split()).strip()
    blob = f"{title} {summary}".strip()

    rss_cats_raw = item.get("rss_categories") or []
    rss_cat_blob = " ".join(str(c or "").strip() for c in rss_cats_raw)
    if re.search(r"(?:娛樂|影劇|星聞|綜藝)", rss_cat_blob):
        return "娛樂"
    if re.search(r"(?:健康|醫療|養生|保健)", rss_cat_blob):
        return "健康"
    if re.search(r"(?:生活|美食|旅遊|星座|時尚)", rss_cat_blob) and not _matches_civic_hard_news(title):
        return "生活"

    raw_url = str(item.get("url") or item.get("link") or "").strip()
    pub_url = str(item.get("publisher_url") or "").strip()
    health_ids = _get_health_specialty_ids()
    for u in (raw_url, pub_url):
        if not u:
            continue
        try:
            parsed = urlparse(u)
            host = (parsed.netloc or "").lower()
            path = (parsed.path or "").lower()
        except Exception:
            continue
        if host.startswith("star.") or _URL_ENTERTAINMENT_PATH_RE.search(path):
            return "娛樂"
        if host.startswith("health.") or _URL_HEALTH_PATH_RE.search(path) or _canonical_from_domain(u) in health_ids:
            return "健康"
        if _URL_LIFE_PATH_RE.search(path) and not _matches_civic_hard_news(title):
            return "生活"

    if _ENTERTAINMENT_HINT_RE.search(title):
        return "娛樂"
    if _HEALTH_HINT_RE.search(title):
        return "健康"
    if _LIFE_HINT_RE.search(title) and not _matches_civic_hard_news(title):
        return "生活"
    if "/ahel/" in raw_url.lower() and not _matches_civic_hard_news(blob):
        if _HEALTH_ADVISORY_HINT_RE.search(blob):
            return "健康"
        return "生活"
    return ""


def is_health_or_lifestyle_farm(item: dict[str, Any]) -> bool:
    """
    健康衛教／農場文攔截：
    - 標題同時符合「健康/生活類別」＋農場誘導詞（`揭N大地雷/徵兆/習慣/食物/禁忌`、`狂吃...也難`、`醫曝`、`營養師揭`）。
    - 或屬個人養生／衛教勸導內容卻無具體「研究發表／食藥署公告／健保政策／新藥核准／公會呼籲」等公共新聞動詞。
    """
    if not isinstance(item, dict):
        return False
    title = " ".join(str(item.get("title") or "").split()).strip()
    summary = " ".join(str(item.get("summary") or item.get("rss_text") or "").split()).strip()
    if not title:
        return False

    cat = detect_prefilter_category(item)
    has_farm_trigger = any(p.search(title) for p in _HEALTH_FARM_TITLE_PATTERNS)
    if cat in {"健康", "生活"} and has_farm_trigger:
        return True

    blob = f"{title} {summary}"
    if cat == "健康" or (cat == "生活" and _HEALTH_ADVISORY_HINT_RE.search(title)):
        if not _CONCRETE_HEALTH_NEWS_VERBS_RE.search(blob) and not _matches_civic_hard_news(title):
            if _HEALTH_ADVISORY_HINT_RE.search(blob) or has_farm_trigger:
                return True
    return False


def classify_junk_reason(item: dict[str, Any]) -> str:
    """
    檢查單筆候選資料是否應於前置規則階段丟棄，回傳丟棄原因代碼；保留則回傳空字串。
    """
    if not isinstance(item, dict):
        return "invalid_item"
    title = " ".join(str(item.get("title") or "").split()).strip()
    summary = " ".join(str(item.get("summary") or item.get("rss_text") or "").split()).strip()
    if len(title) < 4 and len(summary) < 8:
        return "too_short"
    if is_lottery_or_promo_noise(title, summary):
        return "lottery_or_promo"
    if title and any(p.search(title) for p in _JUNK_TITLE_PATTERNS):
        return "junk_title"
    if is_filtered_desk_author(item):
        return "desk_author"
    if is_health_or_lifestyle_farm(item):
        return "health_farm"
    return ""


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
    依長度、廣告詞、開獎特徵、社群改寫署名與健康農場句型檢查單筆候選資料是否為垃圾項目。

    輸入：
    - item: 候選資料字典，讀取 `title`、`summary` / `rss_text`、`author`、`url` 與類別欄位。

    輸出：
    - True 表示非有效內容應丟棄；False 表示通過初篩。
    """
    return bool(classify_junk_reason(item))


def filter_candidates_by_strict_rules(
    candidates: list[dict[str, Any]],
    title_match_threshold: float = 0.30,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    對候選新聞串列執行前置規則過濾、來源正規化還原、電頭／網址加權標註與健康／生活／娛樂多源門檻檢查。
    凡不符門檻者直接攔截，不進入後續 LLM 預篩與摘要流程。

    輸入：
    - candidates: 候選新聞字典串列。
    - title_match_threshold: 跨候選同事件標題比對門檻（預設 0.30）。

    輸出：
    - `(通過過濾並補齊中繼訊號的候選串列, 過濾統計與原因明細字典)`。
    """
    breakdown: dict[str, int] = {
        "invalid_item": 0,
        "too_short": 0,
        "lottery_or_promo": 0,
        "junk_title": 0,
        "desk_author": 0,
        "health_farm": 0,
        "restricted_category_low_source": 0,
    }
    stage_one_kept: list[dict[str, Any]] = []

    for raw_item in candidates or []:
        if not isinstance(raw_item, dict):
            breakdown["invalid_item"] += 1
            continue
        reason = classify_junk_reason(raw_item)
        if reason:
            breakdown[reason] = breakdown.get(reason, 0) + 1
            continue
        enriched = dict(raw_item)
        canon_pub = extract_canonical_publisher(enriched)
        enriched["canonical_publisher"] = canon_pub
        enriched["is_unresolved_aggregator"] = not bool(canon_pub)
        enriched["has_standard_dateline"] = has_standard_dateline(enriched)
        enriched["url_channel_bonus"] = compute_url_channel_bonus(
            str(enriched.get("url") or enriched.get("link") or ""),
            str(enriched.get("publisher_url") or ""),
        )
        enriched["prefilter_category"] = detect_prefilter_category(enriched)
        stage_one_kept.append(enriched)

    # 先建立每筆候選的標題與其內建 cluster_publishers，並比對池中其他候選，計算收斂後 unique_publishers
    kept: list[dict[str, Any]] = []
    titles = [str(it.get("title") or "").strip() for it in stage_one_kept]

    for idx, item in enumerate(stage_one_kept):
        matched_items: list[dict[str, Any]] = [item]
        t_i = titles[idx]
        if t_i:
            for jdx, other in enumerate(stage_one_kept):
                if idx == jdx:
                    continue
                t_j = titles[jdx]
                if t_j and compute_title_match_score(t_i, t_j) >= title_match_threshold:
                    matched_items.append(other)

        pub_summary = summarize_canonical_publishers(matched_items)
        item["unique_publishers"] = pub_summary["unique_publishers"]
        item["source_count"] = pub_summary["independent_source_count"]
        item["effective_source_count"] = pub_summary["effective_source_count"]

        pref_cat = str(item.get("prefilter_category") or "").strip()
        if pref_cat in _RESTRICTED_PREFILTER_CATEGORIES and pub_summary["independent_source_count"] < 2:
            breakdown["restricted_category_low_source"] += 1
            continue

        kept.append(item)

    dropped_total = sum(breakdown.values())
    stats = {
        "input_count": len(candidates or []),
        "kept_count": len(kept),
        "dropped_count": dropped_total,
        "breakdown": breakdown,
    }
    return kept, stats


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
_BOILERPLATE_BIGRAMS = {
    "表示", "指出", "回應", "最新", "曝光", "新聞", "今日", "今天", "昨日", "今年",
    "報導", "網友", "民眾", "政府", "記者", "中央", "公視", "自由", "聯合",
}


def strip_media_title_suffix(title: str) -> str:
    """
    移除新聞標題常見之報導前綴標籤與尾端媒體／版塊後綴（依公開媒體註冊表識別已知媒體與聚合平台）。

    輸入：
    - title: 原始新聞標題字串。

    輸出：
    - 清洗後的核心標題文字。
    """
    cleaned = " ".join(str(title or "").split()).strip()
    if not cleaned:
        return ""
    for _ in range(4):
        prev = cleaned
        m_on = _TRAILING_ON_AGG_CANDIDATE_RE.search(cleaned)
        if m_on and is_aggregator_publisher(m_on.group(1)):
            cleaned = cleaned[: m_on.start()].strip()

        for sep in (" - ", "／", "｜", "|"):
            if sep not in cleaned:
                continue
            left, right = cleaned.rsplit(sep, 1)
            left_s, right_s = left.strip(), right.strip()
            if not left_s or not right_s or len(right_s) > 28:
                continue
            if is_aggregator_publisher(right_s) or is_known_publisher_id(normalize_publisher_name(right_s)):
                cleaned = left_s
                break
            if sep == " - " and len(right_s) <= 24:
                cleaned = left_s
                break

        cleaned = _TITLE_TRAILING_CAT_RE.sub("", cleaned).strip()
        if cleaned == prev:
            break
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
