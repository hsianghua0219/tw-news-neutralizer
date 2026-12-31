"""
候選新聞初篩、指紋比對、導讀／正刊分流與外部線索補全模組。

職責：
- 掃描既有文章建置已發連結與指紋索引，並清洗新進 RSS 候選清單。
- 分批呼叫初篩模型建立指紋與歸併事件。
- 執行既有指紋三路決策（命中導讀略過、命中正刊無進展略過、追加進展 `append_update` 或開新階段 `new_stage`）。
- 補全雙搜尋引擎相關連結、正刊長度提示與外連新聞圖片網址，並輸出下游路由欄位。

邊界條件：
- 模型回傳比對既有指紋但實際庫內無對應紀錄時直接丟棄，避免誤建假事件。
"""
from __future__ import annotations

from datetime import datetime, timedelta
import json
from pathlib import Path
import re
from typing import Any

from pipeline.branch_sync import unpack_edition_payload
from pipeline.edition_policy import (
    EDITION_CRITICAL_SCORE,
    EDITION_STANDARD_SCORE,
    apply_daily_edition_budget,
    classify_edition_tier,
    compute_edition_rubric_score,
    evaluate_edition_source_eligibility,
    get_event_independent_source_count,
    load_daily_content_counts,
)
from tools.tool_ai import (
    DEFAULT_MODEL,
    GEMMA_SEMANTIC_MODELS,
    TAIPEI_TZ,
    build_json_generation_config,
    call_gemma_semantic_judge,
    call_with_503_retry,
    call_with_fallback_chain,
    compact_text,
    create_genai_client,
    extract_usage,
    get_site_tz,
    load_prompt_text,
    now_taipei,
    parse_iso_taipei,
    parse_json_dict,
    parse_json_list,
    resolve_api_key,
    strip_markdown_fences,
)
from tools.tool_config import get_prompt_file, get_region_context, render_prompt_template
from tools.tool_filter import (
    _informative_ngrams,
    clamp_compact_label,
    classify_junk_reason,
    compute_title_match_score,
    compute_url_channel_bonus,
    extract_canonical_publisher,
    filter_candidates_by_strict_rules,
    has_standard_dateline,
    is_junk_item,
    is_known_publisher_id,
    is_placeholder_fp,
    match_existing_fp,
    match_title_in_pool,
    normalize_publisher_name,
    normalize_url,
    sanitize_fp,
    slot_similarity,
    split_fp_slots,
    strip_media_title_suffix,
    summarize_canonical_publishers,
)
from tools.tool_rss import fetch_recent_rss, print_run_report
from tools.tool_firestore import get_firestore_client, is_firestore_configured
from tools.tool_storage import load_json_dict, resolve_path, scan_recent_json_dicts, write_json_file
from tools.tool_web import extract_og_image_url, fetch_dual_news_evidence

DEFAULT_SCOUT_MODEL = "gemini-3.1-flash-lite"
DEFAULT_SCOUT_PROMPT_FILE = "prompts/scout.md"
DEFAULT_PRE_TRIAGE_PROMPT_FILE = "prompts/pre_triage.md"
PRE_TRIAGE_BATCH_SIZE = 15
PRE_TRIAGE_TITLE_MAX_CHARS = 48
_ALLOWED_CATEGORIES = {"政治", "政策", "民生", "社會", "國際", "科技"}
DEDUP_STATE_DOC_ID = "dedup_state"
DEDUP_STATE_LOCAL_PATH = "output/dedup_state.json"
DEDUP_STATE_TTL_HOURS = 72
DEDUP_STATE_MAX_ENTRIES = 500
DEDUP_WINDOW_HOURS = 24
DEDUP_MAX_PAIRS_PER_RUN = 8
DEDUP_BATCH_SIZE = 8
_BASE_DEDUP_EXTRA_STOP_BIGRAMS = {
    "目前", "相關", "宣布", "強調", "討論",
    "問題", "方案", "調查", "影響", "時間", "消息", "原因", "內容", "中心",
    "小時", "上午", "下午", "晚間", "清晨", "可能", "引發", "關注", "進行",
    "提出", "認為", "要求", "呼籲", "預計", "正式", "持續", "擴大",
}
_DEDUP_EXTRA_STOP_BIGRAMS = _BASE_DEDUP_EXTRA_STOP_BIGRAMS | {"台灣", "臺灣", "台北", "新北"}


def _get_dedup_stop_bigrams() -> set[str]:
    try:
        ctx = get_region_context()
        cfg_stops = set(ctx.get("dedup_stop_words") or set())
    except Exception:
        cfg_stops = set()
    return _BASE_DEDUP_EXTRA_STOP_BIGRAMS | cfg_stops


_DEDUP_JUDGE_SYSTEM_INSTRUCTION = (
    "你是新聞事件二次去重裁決器。判斷 A 與 B 是否屬「同一新聞事件」（含同日不同切角、裁決與回應、說明與質詢）；"
    "若屬不同日期新階段、不同事件或僅背景相關，判 keep_separate。"
    '僅輸出單一 JSON 物件：{"decision":"merge|keep_separate","keep_primary":"A|B|null","reason":"15字內依據"}'
)
_DEDUP_BATCH_JUDGE_SYSTEM_INSTRUCTION = (
    "你是新聞事件二次去重批次裁決器。逐組判斷 idx 配對之 A 與 B 是否屬「同一新聞事件」（含同日不同切角、裁決與回應、說明與質詢）；"
    "不同日期新階段、不同事件或僅背景相關判 keep_separate。"
    '僅輸出單一 JSON 物件（不需 reason）：{"results":[{"idx":0,"decision":"merge|keep_separate","keep_primary":"A|B|null"}]}'
)
_DEDUP_JUDGE_SYSTEM_INSTRUCTION_EN = (
    "You are a secondary event-deduplication adjudicator. Determine whether A and B belong to the SAME news event "
    "(including different angles, official responses, or rulings on the same day). Return keep_separate if they are "
    "different stages on different dates, distinct events, or only background-related. "
    'Output ONLY a single JSON object: {"decision":"merge|keep_separate","keep_primary":"A|B|null","reason":"concise reason"}'
)
_DEDUP_BATCH_JUDGE_SYSTEM_INSTRUCTION_EN = (
    "You are a batch secondary event-deduplication adjudicator. For each indexed pair A and B, determine whether they "
    "belong to the SAME news event (including different angles or official responses on the same day); return keep_separate "
    "for distinct dates/stages, different events, or mere background overlap. "
    'Output ONLY a single JSON object (no reason needed): {"results":[{"idx":0,"decision":"merge|keep_separate","keep_primary":"A|B|null"}]}'
)
_TAIWAN_GATE_BATCH_SIZE = 15


def _build_dedup_judge_instruction() -> str:
    try:
        if get_region_context().get("prompt_profile") != "taiwan":
            return _DEDUP_JUDGE_SYSTEM_INSTRUCTION_EN
    except Exception:
        pass
    return _DEDUP_JUDGE_SYSTEM_INSTRUCTION


def _build_dedup_batch_judge_instruction() -> str:
    try:
        if get_region_context().get("prompt_profile") != "taiwan":
            return _DEDUP_BATCH_JUDGE_SYSTEM_INSTRUCTION_EN
    except Exception:
        pass
    return _DEDUP_BATCH_JUDGE_SYSTEM_INSTRUCTION


def _build_region_gate_instruction() -> str:
    ctx = get_region_context()
    if ctx.get("prompt_profile") == "taiwan":
        rname = ctx["region_name"]
        ext = ctx["external_impact_examples"]
        non_rel = ctx["non_relevant_examples"]
        return (
            f"你是{rname}新聞正刊資格審查器。嚴格判斷每則編號新聞是否具「實質{rname}關聯」：\n"
            f"- true：①主體發生於{rname}，或由{rname}政府／議會／司法／國內機構主導或直接承受後果；"
            f"②雖在海外但直接具體衝擊{rname}（{ext}）。\n"
            f"- false：{non_rel}。\n"
            '僅輸出單一 JSON 物件：{"results":[{"idx":0,"taiwan_relevant":true,"reason":"12字內依據"}]}'
        )
    rname = ctx["region_name"]
    ext = ctx["external_impact_examples"]
    non_rel = ctx["non_relevant_examples"]
    if ctx.get("relevance_required", True):
        return (
            f"You are a news edition relevance gatekeeper for {rname}. Strictly determine whether each numbered news item has concrete relevance to {rname}:\n"
            f"- true: (1) occurs in {rname} or is led/borne by {rname} government, legislature, courts, or local institutions; "
            f"OR (2) an overseas event with direct concrete impact on {rname} ({ext}).\n"
            f"- false: {non_rel}.\n"
            'Output ONLY a single JSON object: {"results":[{"idx":0,"region_relevant":true,"reason":"concise reason"}]}'
        )
    return (
        "You are a cross-regional public-interest news edition gatekeeper (no single-country restriction):\n"
        "- true: substantive public impact, policy/regulation, economy/livelihood, technology/industry, science, or major international developments.\n"
        f"- false: {non_rel}.\n"
        'Output ONLY a single JSON object: {"results":[{"idx":0,"region_relevant":true,"reason":"concise reason"}]}'
    )


def _build_edition_gate_instruction() -> str:
    ctx = get_region_context()
    if ctx.get("prompt_profile") == "taiwan":
        rname = ctx["region_name"]
        ext = ctx["external_impact_examples"]
        non_rel = ctx["non_relevant_examples"]
        return (
            f"你是{rname}新聞正刊統一資格與價值審查器。嚴格審查每則編號新聞：\n"
            f"一、taiwan_relevant（先判，JSON 鍵名固定）：true 僅限①主體發生於{rname}或由{rname}機構主導／承受後果②海外但直接具體衝擊{rname}（{ext}）。"
            f"{non_rel}皆 false。\n"
            "二、rubric（僅 new/new_stage 填，每項 0-25 整數）：impact（公共影響）、controversy（爭議多元視角）、significance（轉折延續性）、evidence（佐證厚度）。\n"
            "三、標記（僅 new/new_stage 填）：official_primary（官方／司法／主管機關第一手公告裁決法案統計）、major_exclusive（單源重大公共利益獨家或突發）、critical_eligible（全境重大事件）。\n"
            "四、標記「僅審tw」之項目（append_update）只需輸出 {\"idx\":i,\"taiwan_relevant\":bool}，免填 rubric 與其他欄位。\n"
            '僅輸出單一 JSON 物件：{"results":[{"idx":0,"taiwan_relevant":true,"rubric":{"impact":20,"controversy":18,"significance":20,"evidence":18},"official_primary":false,"major_exclusive":false,"critical_eligible":false,"reason":"15字內依據"}]}'
        )
    rname = ctx["region_name"]
    ext = ctx["external_impact_examples"]
    non_rel = ctx["non_relevant_examples"]
    if ctx.get("relevance_required", True):
        rel_rule = (
            f"1. region_relevant (evaluate first): true ONLY if (a) it occurs in {rname} or is led/borne by {rname} institutions, "
            f"OR (b) an overseas event with direct concrete impact on {rname} ({ext}). False for {non_rel}.\n"
        )
        scope_title = rname
    else:
        rel_rule = (
            "1. region_relevant (evaluate first; global/topic mode with no single-country restriction): "
            f"true for events with clear public value, policy/industry impact, or major international significance; false for {non_rel}.\n"
        )
        scope_title = "public-interest"
    return (
        f"You are the unified edition qualification and quality gatekeeper for {scope_title} news. Strictly review each numbered item:\n"
        f"{rel_rule}"
        "2. rubric (for new/new_stage only; integers 0-25 each): impact (public impact), controversy (multi-party debate), significance (turning point/continuity), evidence (source depth).\n"
        "3. flags (for new/new_stage only): official_primary (first-hand government/court/regulator announcement, ruling, bill, or data), major_exclusive (high-impact single-source breaking scoop), critical_eligible (major systemic event).\n"
        "4. Items tagged region_only (append_update) ONLY need {\"idx\":i,\"region_relevant\":bool}; omit rubric and other fields.\n"
        'Output ONLY a single JSON object: {"results":[{"idx":0,"region_relevant":true,"rubric":{"impact":20,"controversy":18,"significance":20,"evidence":18},"official_primary":false,"major_exclusive":false,"critical_eligible":false,"reason":"concise reason"}]}'
    )


_TAIWAN_GATE_SYSTEM_INSTRUCTION = _build_region_gate_instruction()
_EDITION_GATE_SYSTEM_INSTRUCTION = _build_edition_gate_instruction()


def _extract_record_history(
    record: dict[str, Any],
    published_urls: set[str],
    published_fps: list[str],
    fp_meta: dict[str, dict[str, Any]],
    file_path: Any,
    articles_root: Any,
    from_firestore: bool = False,
    override: bool = False,
    store_canonical: bool = False,
) -> None:
    art = record.get("article") if isinstance(record.get("article"), dict) else {}
    fp = str(
        record.get("fp")
        or record.get("fingerprint")
        or art.get("fp")
        or art.get("fingerprint")
        or ""
    ).strip()
    if fp and not is_placeholder_fp(fp):
        if fp not in published_fps:
            published_fps.append(fp)

        ctype = (
            "edition"
            if str(record.get("content_type") or art.get("content_type") or "").strip().lower() == "edition"
            else "digest"
        )
        rel_path = str(record.get("article_file") or "").strip()
        if not rel_path and file_path is not None and articles_root is not None:
            try:
                rel_path = f"./{file_path.relative_to(articles_root.parent).as_posix()}"
            except Exception:
                rel_path = ""
        meta: dict[str, Any] = {
            "fp": fp,
            "content_type": ctype,
            "title": str(record.get("title") or art.get("title") or "").strip(),
            "category": str(record.get("category") or art.get("category") or "").strip(),
            "tag": str(record.get("tag") or art.get("tag") or "").strip(),
            "published_at": str(record.get("published_at") or art.get("published_at") or "").strip(),
            "generated_at": str(record.get("generated_at") or "").strip(),
            "updated_at": str(record.get("updated_at") or "").strip(),
            "background": compact_text(
                str(record.get("background") or art.get("background") or record.get("digest") or ""),
                max_chars=260,
            ),
            "article_file": rel_path,
            "file_path": str(file_path) if file_path is not None else "",
            "from_firestore": from_firestore,
        }
        if from_firestore or store_canonical:
            meta["canonical_doc"] = record
        prev = fp_meta.get(fp)
        if prev is None:
            fp_meta[fp] = meta
        elif override and not (prev.get("content_type") == "edition" and ctype != "edition"):
            fp_meta[fp] = meta
        elif prev.get("content_type") != "edition" and ctype == "edition":
            fp_meta[fp] = meta
        elif prev.get("content_type") == ctype and (meta["updated_at"] or meta["generated_at"] or meta["published_at"]) > (
            prev.get("updated_at") or prev.get("generated_at") or prev.get("published_at") or ""
        ):
            fp_meta[fp] = meta

    raw_sources = record.get("sources")
    source_refs: list[Any] = []
    if isinstance(raw_sources, dict):
        adopted_list = raw_sources.get("adopted") if isinstance(raw_sources.get("adopted"), list) else []
        related_list = raw_sources.get("related") if isinstance(raw_sources.get("related"), list) else []
        source_refs.extend(adopted_list)
        source_refs.extend(related_list)
        primary = record.get("primary") or record.get("primary_source") or (adopted_list[0] if adopted_list else {})
    else:
        source_refs.extend(raw_sources or [])
        primary = record.get("primary") or record.get("primary_source") or {}

    refs = [
        primary,
        *(record.get("supplemental_refs") or []),
        *(record.get("related_coverage") or []),
        *source_refs,
        *(record.get("valid_sources") or []),
    ]
    for ref in refs:
        if isinstance(ref, dict):
            raw_u = str(ref.get("url") or ref.get("link") or ref.get("href") or "").strip()
            norm = normalize_url(raw_u)
            if norm:
                published_urls.add(norm)


def load_published_history(
    articles_dir: str = "docs/articles",
    recent_files_limit: int = 400,
) -> dict[str, Any]:
    """
    載入既有文章歸檔中的已發正規化網址與指紋中繼資料。
    同時讀取本地歷史歸檔（GitHub `pages_publisher` 種子）與 Cloud Firestore 臨時資料庫（Firestore 優先覆寫）。
    """
    published_urls: set[str] = set()
    published_fps: list[str] = []
    fp_meta: dict[str, dict[str, Any]] = {}

    root = resolve_path(articles_dir)
    for jf, data in scan_recent_json_dicts(root, limit=recent_files_limit):
        _extract_record_history(
            data,
            published_urls=published_urls,
            published_fps=published_fps,
            fp_meta=fp_meta,
            file_path=jf,
            articles_root=root,
            from_firestore=False,
            override=False,
        )

    editions_root = root.parent / "editions"
    if editions_root.is_dir():
        edition_files = sorted(editions_root.rglob("latest.json"), reverse=True)[:120]
        for ef in edition_files:
            payload = load_json_dict(ef)
            articles = unpack_edition_payload(payload)
            if not articles:
                continue
            for art in articles:
                if not isinstance(art, dict):
                    continue
                _extract_record_history(
                    art,
                    published_urls=published_urls,
                    published_fps=published_fps,
                    fp_meta=fp_meta,
                    file_path=None,
                    articles_root=root,
                    from_firestore=False,
                    override=False,
                    store_canonical=True,
                )

    firestore_count = 0
    if is_firestore_configured(require_write=False):
        try:
            client = get_firestore_client(require_write=False)
            docs = client.list_collection_docs("articles")
            for raw_doc in docs:
                if not isinstance(raw_doc, dict):
                    continue
                doc = {k: v for k, v in raw_doc.items() if k != "_doc_id"}
                fp = str(doc.get("fp") or "").strip()
                if not fp:
                    continue
                firestore_count += 1
                _extract_record_history(
                    doc,
                    published_urls=published_urls,
                    published_fps=published_fps,
                    fp_meta=fp_meta,
                    file_path=None,
                    articles_root=root,
                    from_firestore=True,
                    override=True,
                )
        except Exception as exc:
            print(f"[警告] 自 Firestore 載入既有文章失敗（改用本地歸檔）：{exc}")

    return {"urls": published_urls, "fps": published_fps, "fp_meta": fp_meta, "firestore_count": firestore_count}


def _score_google_hot_rank(rank: int, total: int) -> float:
    safe_rank = max(1, int(rank or 1))
    safe_total = max(safe_rank, int(total or safe_rank))
    if safe_total <= 1:
        return 20.0
    ratio = (safe_total - safe_rank) / (safe_total - 1)
    return round(1.0 + 19.0 * (ratio ** 1.35), 2)


def _sources_share_outlet(agg_sources: list[str], direct_source: str) -> bool:
    ds_raw = str(direct_source or "").strip().lower()
    if not ds_raw:
        return False
    ds_canon = normalize_publisher_name(ds_raw)
    for raw_agg in agg_sources:
        agg_raw = str(raw_agg or "").strip().lower()
        if not agg_raw:
            continue
        agg_canon = normalize_publisher_name(agg_raw)
        if ds_canon and agg_canon and ds_canon == agg_canon:
            return True
        if agg_raw in ds_raw or ds_raw in agg_raw:
            return True
    return False


def _match_google_item_to_direct(
    g_item: dict[str, Any],
    direct_candidates: list[dict[str, Any]],
) -> list[int]:
    cluster_refs = [r for r in (g_item.get("cluster_refs") or []) if isinstance(r, dict)]
    query_titles = [str(g_item.get("title") or "").strip()] + [
        str(r.get("title") or "").strip() for r in cluster_refs if r.get("title")
    ]
    agg_sources = [str(g_item.get("publisher") or "").strip()] + [
        str(r.get("source") or "").strip() for r in cluster_refs if r.get("source")
    ]
    matched_indices: list[tuple[int, float]] = []
    for idx, cand in enumerate(direct_candidates):
        cand_title = str(cand.get("title") or "").strip()
        if not cand_title:
            continue
        best = max((compute_title_match_score(qt, cand_title) for qt in query_titles if qt), default=0.0)
        threshold = 0.26 if _sources_share_outlet(agg_sources, str(cand.get("source") or "")) else 0.30
        if best >= threshold:
            matched_indices.append((idx, best))
    matched_indices.sort(key=lambda pair: pair[1], reverse=True)
    return [idx for idx, _ in matched_indices[:3]]


def _process_google_hot_feed(
    direct_candidates: list[dict[str, Any]],
    aggregator_items: list[dict[str, Any]],
    published_urls: set[str],
    published_fp_meta: dict[str, dict[str, Any]],
    hours: int,
    minutes: int | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, int]]:
    history_titles = [
        str(meta.get("title") or "").strip()
        for meta in published_fp_meta.values()
        if isinstance(meta, dict) and str(meta.get("title") or "").strip()
    ]
    window_minutes = int(minutes) if (minutes is not None and minutes > 0) else max(1, int(hours * 60))
    fallback_cutoff = now_taipei() - timedelta(minutes=max(window_minutes * 2, 12 * 60))
    ranking_log: list[dict[str, Any]] = []
    fallback_candidates: list[dict[str, Any]] = []
    seen_fallback_titles: list[str] = []

    stats = {
        "total": len(aggregator_items),
        "matched_direct": 0,
        "already_published": 0,
        "fallback_added": 0,
        "skipped_junk": 0,
        "skipped_stale": 0,
    }

    sorted_agg = sorted(aggregator_items, key=lambda x: int(x.get("feed_rank") or 9999))
    total_count = max((int(x.get("feed_total") or 0) for x in sorted_agg), default=len(sorted_agg)) or len(sorted_agg)

    for idx, g_item in enumerate(sorted_agg, start=1):
        rank = int(g_item.get("feed_rank") or idx)
        hot_score = _score_google_hot_rank(rank, max(total_count, rank))
        publisher = str(g_item.get("publisher") or "").strip()
        clean_title = strip_media_title_suffix(str(g_item.get("title") or "")) or str(g_item.get("title") or "").strip()
        cluster_refs = [r for r in (g_item.get("cluster_refs") or []) if isinstance(r, dict)]
        g_pub_summary = summarize_canonical_publishers([g_item, *cluster_refs])
        cluster_publishers = g_pub_summary["unique_publishers"]
        cluster_count = max(1, g_pub_summary["independent_source_count"])
        query_titles = [clean_title] + [str(r.get("title") or "").strip() for r in cluster_refs if r.get("title")]

        matched_idxs = _match_google_item_to_direct(g_item, direct_candidates)
        if matched_idxs:
            stats["matched_direct"] += 1
            matched_sources: list[str] = []
            matched_titles: list[str] = []
            for m_idx in matched_idxs:
                target = direct_candidates[m_idx]
                prev_rank = int(target.get("google_hot_rank") or 0)
                if prev_rank <= 0 or rank < prev_rank:
                    target["google_hot_rank"] = rank
                target["google_hot_score"] = max(float(target.get("google_hot_score") or 0.0), hot_score)
                target["google_hot_matched"] = True
                target["google_cluster_count"] = max(int(target.get("google_cluster_count") or 1), cluster_count)
                existing_cpubs = [str(p).strip() for p in (target.get("cluster_publishers") or []) if str(p).strip()]
                for cpub in cluster_publishers:
                    if cpub not in existing_cpubs:
                        existing_cpubs.append(cpub)
                if existing_cpubs:
                    target["cluster_publishers"] = existing_cpubs
                src_name = str(target.get("source") or "").strip()
                if src_name and src_name not in matched_sources:
                    matched_sources.append(src_name)
                matched_titles.append(str(target.get("title") or "").strip())

            ranking_log.append({
                "rank": rank,
                "title": clean_title,
                "publisher": publisher,
                "published_at": str(g_item.get("published_at") or ""),
                "hot_score": hot_score,
                "cluster_count": cluster_count,
                "unique_publishers": cluster_publishers,
                "resolution": "matched_direct",
                "matched_sources": matched_sources,
                "matched_titles": matched_titles,
            })
            continue

        norm_g_url = normalize_url(str(g_item.get("url") or ""))
        if (norm_g_url and norm_g_url in published_urls) or (
            history_titles and match_title_in_pool(query_titles, history_titles, threshold=0.40) is not None
        ):
            stats["already_published"] += 1
            ranking_log.append({
                "rank": rank,
                "title": clean_title,
                "publisher": publisher,
                "published_at": str(g_item.get("published_at") or ""),
                "hot_score": hot_score,
                "cluster_count": cluster_count,
                "resolution": "already_published",
            })
            continue

        if is_junk_item({**g_item, "title": clean_title}):
            stats["skipped_junk"] += 1
            ranking_log.append({
                "rank": rank,
                "title": clean_title,
                "publisher": publisher,
                "published_at": str(g_item.get("published_at") or ""),
                "hot_score": hot_score,
                "cluster_count": cluster_count,
                "resolution": "skipped_junk",
            })
            continue

        pub_dt = parse_iso_taipei(g_item.get("published_at"))
        is_fresh = bool(g_item.get("within_primary_window")) or (pub_dt is not None and pub_dt >= fallback_cutoff) or (
            pub_dt is None and rank <= 15
        )
        if not is_fresh:
            stats["skipped_stale"] += 1
            ranking_log.append({
                "rank": rank,
                "title": clean_title,
                "publisher": publisher,
                "published_at": str(g_item.get("published_at") or ""),
                "hot_score": hot_score,
                "cluster_count": cluster_count,
                "resolution": "skipped_stale",
            })
            continue

        if seen_fallback_titles and match_title_in_pool([clean_title], seen_fallback_titles, threshold=0.45) is not None:
            continue
        seen_fallback_titles.append(clean_title)

        fallback_item = dict(g_item)
        fallback_item["title"] = clean_title
        fallback_item["source"] = publisher or str(g_item.get("source") or "Google新聞")
        fallback_item["canonical_publisher"] = extract_canonical_publisher(fallback_item)
        fallback_item["cluster_publishers"] = cluster_publishers
        fallback_item["google_fallback"] = True
        fallback_item["google_hot_matched"] = False
        fallback_item["google_hot_rank"] = rank
        fallback_item["google_hot_score"] = hot_score
        fallback_item["google_cluster_count"] = cluster_count
        fallback_item.setdefault("related_links", [])
        fallback_candidates.append(fallback_item)
        stats["fallback_added"] += 1

        ranking_log.append({
            "rank": rank,
            "title": clean_title,
            "publisher": publisher,
            "published_at": str(g_item.get("published_at") or ""),
            "hot_score": hot_score,
            "cluster_count": cluster_count,
            "unique_publishers": cluster_publishers,
            "resolution": "fallback_candidate",
        })

    return fallback_candidates, ranking_log, stats


def _sort_candidates_by_priority(candidates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    scored: list[tuple[int, float, int, dict[str, Any]]] = []
    for idx, item in enumerate(candidates):
        is_fallback = bool(item.get("google_fallback", False))
        hot_matched = bool(item.get("google_hot_matched", False))
        hot_score = float(item.get("google_hot_score") or 0.0)
        feed_priority = int(item.get("feed_priority") or 50)
        source_bonus = max(0.0, (70.0 - feed_priority) * 0.15)
        dateline_bonus = 8.0 if (item.get("has_standard_dateline") if "has_standard_dateline" in item else has_standard_dateline(item)) else 0.0
        url_bonus = float(
            item["url_channel_bonus"]
            if "url_channel_bonus" in item
            else compute_url_channel_bonus(str(item.get("url") or item.get("link") or ""), str(item.get("publisher_url") or ""))
        )
        unresolved_agg = bool(item.get("is_unresolved_aggregator")) if "is_unresolved_aggregator" in item else (
            is_fallback and not extract_canonical_publisher(item)
        )
        agg_penalty = -8.0 if unresolved_agg else 0.0

        if not is_fallback and hot_matched:
            tier = 3
            priority_score = 100.0 + hot_score + source_bonus + dateline_bonus + url_bonus + agg_penalty
        elif not is_fallback:
            tier = 2
            priority_score = 50.0 + source_bonus + dateline_bonus + url_bonus + agg_penalty
        else:
            tier = 1
            priority_score = 20.0 + hot_score + dateline_bonus + url_bonus + agg_penalty

        enriched = dict(item)
        enriched["rss_priority_score"] = round(priority_score, 2)
        scored.append((tier, priority_score, -idx, enriched))

    scored.sort(key=lambda row: (row[0], row[1], row[2]), reverse=True)
    return [row[3] for row in scored]


def find_last_pipeline_run_time(docs_dir: str | Path = "docs") -> datetime | None:
    """從 system_status.json 或 meta.json 取得上次執行時間戳記。"""
    p = Path(docs_dir) if not isinstance(docs_dir, Path) else docs_dir
    for path in (p / "system_status.json", p / "data" / "meta.json", Path("today-repo/data/system_status.json")):
        if path.is_file():
            data = load_json_dict(path)
            dt = parse_iso_taipei(data.get("updated_at"))
            if dt:
                return dt
    return None


def resolve_rss_window_minutes(
    explicit_minutes: int | None = None,
    docs_dir: str | Path = "docs",
    now_dt: datetime | None = None,
) -> int:
    """本次時間減去上次時間 + 5 分鐘，最多 60 分鐘上限；未指定時自動計算。"""
    if explicit_minutes and int(explicit_minutes) > 0:
        return int(explicit_minutes)

    last_dt = find_last_pipeline_run_time(docs_dir=docs_dir)
    if not last_dt:
        return 60

    current_dt = (now_dt or now_taipei()).astimezone(get_site_tz())
    diff_minutes = max(0, int((current_dt - last_dt).total_seconds() // 60))
    # 本次時間減去上次時間 + 5 分鐘，上限 1 小時 (60 分鐘)
    return min(60, diff_minutes + 5)


def collect_candidates(
    hours: int,
    threshold: float,
    articles_dir: str = "docs/articles",
    minutes: int | None = None,
) -> dict[str, Any]:
    """
    執行本地源頭抓取、Google News 熱度榜單獨排名加權、源頭對照與垃圾文過濾。

    輸入：
    - hours: RSS 時間窗（小時，未指定 `minutes` 時生效）。
    - threshold: 管線保留相容關聯門檻參數。
    - articles_dir: 既有文章目錄。
    - minutes: RSS 時間窗（分鐘，有指定且大於 0 時優先於 `hours`）。

    輸出：
    - 候選與統計包裝字典，含 `google_hot_ranking` 與 `google_hot_stats`。
    """
    del threshold
    history = load_published_history(articles_dir=articles_dir)
    published_urls: set[str] = history["urls"]

    raw_items, run_report = fetch_recent_rss(hours=hours, minutes=minutes, split_aggregators=True)
    aggregator_items: list[dict[str, Any]] = list(run_report.get("aggregator_items") or [])

    seen_urls: set[str] = set()
    filtered_out = 0
    direct_breakdown: dict[str, int] = {}
    deduped_items: list[dict[str, Any]] = []
    direct_candidates: list[dict[str, Any]] = []
    already_published_count = 0

    for item in raw_items:
        if not isinstance(item, dict):
            continue
        norm_u = normalize_url(str(item.get("url") or item.get("link") or ""))
        if norm_u and norm_u in published_urls:
            already_published_count += 1
            continue
        if norm_u:
            if norm_u in seen_urls:
                deduped_items.append(item)
                continue
            seen_urls.add(norm_u)
        junk_reason = classify_junk_reason(item)
        if junk_reason:
            filtered_out += 1
            direct_breakdown[junk_reason] = direct_breakdown.get(junk_reason, 0) + 1
            continue
        candidate_item = dict(item)
        candidate_item.setdefault("related_links", [])
        direct_candidates.append(candidate_item)

    fallback_candidates, google_hot_ranking, google_hot_stats = _process_google_hot_feed(
        direct_candidates=direct_candidates,
        aggregator_items=aggregator_items,
        published_urls=published_urls,
        published_fp_meta=history["fp_meta"],
        hours=hours,
        minutes=minutes,
    )
    strict_candidates, strict_stats = filter_candidates_by_strict_rules([*direct_candidates, *fallback_candidates])
    combined_breakdown: dict[str, int] = dict(strict_stats.get("breakdown") or {})
    for rk, rv in direct_breakdown.items():
        combined_breakdown[rk] = int(combined_breakdown.get(rk) or 0) + int(rv or 0)
    filtered_out += int(strict_stats.get("dropped_count") or 0)
    candidates = _sort_candidates_by_priority(strict_candidates)

    print_run_report(
        run_report,
        deduped_count=len(candidates),
        dropped_count=len(deduped_items),
        sample_items=candidates,
    )
    print(
        f"[Google熱度對照] 完整抓取 {google_hot_stats['total']} 筆 -> "
        f"命中既有源頭媒體加權：{google_hot_stats['matched_direct']} 筆、"
        f"歷史已報略過：{google_hot_stats['already_published']} 筆、"
        f"無源頭補入報導：{google_hot_stats['fallback_added']} 筆"
    )
    if filtered_out > 0:
        print(
            f"[前置嚴格過濾] 攔截 {filtered_out} 筆（"
            f"部門署名：{combined_breakdown.get('desk_author', 0)}、健康農場：{combined_breakdown.get('health_farm', 0)}、"
            f"健康/生活/娛樂單源：{combined_breakdown.get('restricted_category_low_source', 0)}、"
            f"其餘雜訊：{combined_breakdown.get('junk_title', 0) + combined_breakdown.get('lottery_or_promo', 0) + combined_breakdown.get('too_short', 0)}）"
        )
    fs_note = f"、Firestore 文章：{history.get('firestore_count', 0)} 筆" if is_firestore_configured(require_write=False) else ""
    print(
        f"[源頭歷史過濾] 已排除歷史已發連結：{already_published_count} 筆"
        f"（既有指紋：{len(history['fps'])} 組，來源目錄：{articles_dir}{fs_note}）"
    )

    return {
        "raw_items": raw_items,
        "fetch_report": run_report,
        "already_published_count": already_published_count,
        "published_fps": history["fps"],
        "published_fp_meta": history["fp_meta"],
        "filtered_out": filtered_out,
        "filter_breakdown": combined_breakdown,
        "candidates": candidates,
        "google_hot_ranking": google_hot_ranking,
        "google_hot_stats": google_hot_stats,
        "related_links": [],
        "deduped_items": deduped_items,
        "deduped_count": len(deduped_items),
    }


def filter_raw_candidates(collected: dict[str, Any]) -> dict[str, Any]:
    """
    對預先收集的候選字典執行二次正規化網址去重、來源正規化與前置嚴格規則過濾。

    輸入：
    - collected: 候選包裝字典。

    輸出：
    - 清洗並更新 `stats.pre_py_filtered` 計數後的新字典。
    """
    if not isinstance(collected, dict):
        return collected
    seen_urls: set[str] = set()
    filtered_count = 0
    combined_breakdown: dict[str, int] = dict(collected.get("filter_breakdown") or {})

    def _filter_list(raw_list: Any) -> list[Any]:
        nonlocal filtered_count
        if not isinstance(raw_list, list):
            return []
        url_unique: list[dict[str, Any]] = []
        non_dicts: list[Any] = []
        for entry in raw_list:
            if not isinstance(entry, dict):
                non_dicts.append(entry)
                continue
            norm_u = normalize_url(str(entry.get("url") or entry.get("link") or ""))
            if norm_u:
                if norm_u in seen_urls:
                    filtered_count += 1
                    continue
                seen_urls.add(norm_u)
            url_unique.append(entry)

        strict_kept, strict_stats = filter_candidates_by_strict_rules(url_unique)
        filtered_count += int(strict_stats.get("dropped_count") or 0)
        for rk, rv in (strict_stats.get("breakdown") or {}).items():
            combined_breakdown[rk] = int(combined_breakdown.get(rk) or 0) + int(rv or 0)
        return [*non_dicts, *strict_kept]

    updated = dict(collected)
    for key in ("candidates", "items", "articles", "news"):
        if key in updated and isinstance(updated[key], list):
            updated[key] = _filter_list(updated[key])

    stats = dict(updated.get("stats") or {}) if isinstance(updated.get("stats"), dict) else {}
    stats["pre_py_filtered"] = int(stats.get("pre_py_filtered") or 0) + filtered_count
    stats["filter_breakdown"] = combined_breakdown
    updated["filter_breakdown"] = combined_breakdown
    updated["stats"] = stats
    return updated


def _build_batches(candidates: list[dict[str, Any]], batch_size: int, max_integrate: int) -> list[list[dict[str, Any]]]:
    safe_size = max(1, batch_size)
    batches = [candidates[i : i + safe_size] for i in range(0, len(candidates), safe_size)]
    return batches[:max_integrate] if max_integrate > 0 else batches


def _format_compact_line(code: str, item: dict[str, Any], summary_max_chars: int) -> str:
    title = compact_text(str(item.get("title") or ""), max_chars=90)
    raw_body = item.get("summary") or item.get("rss_text") or ""
    snippet = compact_text(str(raw_body), max_chars=summary_max_chars)
    if snippet and snippet != title:
        return f"[{code}] {title}｜{snippet}"
    return f"[{code}] {compact_text(title, max_chars=summary_max_chars)}"


def _resolve_batch_mmdd(batch_items: list[dict[str, Any]]) -> str:
    for item in batch_items:
        raw_dt = str(item.get("published_at") or "").strip()
        if not raw_dt:
            continue
        try:
            dt = datetime.fromisoformat(raw_dt)
            tz = get_site_tz()
            dt = dt.replace(tzinfo=tz) if dt.tzinfo is None else dt.astimezone(tz)
            return dt.strftime("%m%d")
        except Exception:
            continue
    return now_taipei().strftime("%m%d")


def _parse_bool_flag(val: Any, default: bool = False) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    if isinstance(val, str):
        low = val.strip().lower()
        if low in {"true", "1", "yes", "y"}:
            return True
        if low in {"false", "0", "no", "n"}:
            return False
    return default


_ENGLISH_CATEGORY_MAP: dict[str, str] = {
    "politics": "政治",
    "political": "政治",
    "policy": "政策",
    "public policy": "政策",
    "livelihood": "民生",
    "economy": "民生",
    "business": "民生",
    "finance": "民生",
    "society": "社會",
    "social": "社會",
    "technology": "科技",
    "tech": "科技",
    "science": "科技",
    "world": "國際",
    "international": "國際",
    "global": "國際",
}


def _normalize_category(raw: Any) -> str:
    cat = str(raw or "").strip()
    if cat in _ALLOWED_CATEGORIES:
        return cat
    mapped = _ENGLISH_CATEGORY_MAP.get(cat.lower())
    return mapped if mapped in _ALLOWED_CATEGORIES else "社會"


def _normalize_keywords(raw: Any) -> list[str]:
    if not isinstance(raw, list):
        return []
    out: list[str] = []
    for k in raw:
        kw = " ".join(str(k or "").split()).strip()
        if kw and kw not in out:
            out.append(kw[:24])
        if len(out) >= 3:
            break
    return out


def _normalize_scout_action(raw_action: Any, match_existing: bool, has_matched_fp: bool, primary_id: str) -> str:
    act = str(raw_action or "").strip().lower()
    if act in {"pass", "duplicate", "skip"}:
        return "pass"
    if act in {"append_update", "append", "update", "followup"}:
        return "append_update"
    if act in {"new_stage", "new_edition", "new_article"}:
        return "new_stage"
    if act == "new":
        return "new"
    if match_existing or has_matched_fp or not primary_id:
        return "pass"
    return "new"


def _make_distinct_stage_fp(
    raw_fp: str,
    matched_fp: str,
    batch_mmdd: str,
    known_fps: list[str],
) -> str:
    known_set = set(known_fps)
    if raw_fp and not is_placeholder_fp(raw_fp) and raw_fp != matched_fp and raw_fp not in known_set:
        return raw_fp
    _, target, _ = split_fp_slots(matched_fp)
    base_target = target or "後續進展"
    for suffix in ("新階段", "進展", "續報", "後續"):
        cand = sanitize_fp(f"{batch_mmdd}_{base_target}_{suffix}")
        if cand and cand != matched_fp and cand not in known_set:
            return cand
    idx = 2
    while True:
        cand = sanitize_fp(f"{batch_mmdd}_{base_target}_續{idx}")
        if cand and cand != matched_fp and cand not in known_set:
            return cand
        idx += 1


_EXISTING_FP_ALIAS_RE = re.compile(r"^[ED]\d{1,3}$", re.IGNORECASE)


def _normalize_batch_code(raw: Any) -> str:
    s = str(raw or "").strip().upper().strip("[]()").strip()
    if not s:
        return ""
    if re.fullmatch(r"\d+", s):
        return f"N{int(s)}"
    m = re.fullmatch(r"N0*(\d+)", s)
    if m:
        return f"N{int(m.group(1))}"
    return s


def _parse_scout_entries(raw_text: str) -> tuple[list[dict[str, Any]], int]:
    parsed = parse_json_list(raw_text)
    entries: list[dict[str, Any]] = []
    advertorial_skipped = 0

    for elem in parsed:
        if isinstance(elem, str):
            fp = sanitize_fp(elem)
            is_alias = bool(_EXISTING_FP_ALIAS_RE.fullmatch(fp))
            if fp and (is_alias or not is_placeholder_fp(fp)):
                fp = fp.upper() if is_alias else fp
                entries.append({
                    "fp": fp,
                    "matched_fp": fp,
                    "match_existing": True,
                    "action": "pass",
                    "has_new_progress": False,
                    "progress_summary": "",
                    "primary_id": "",
                    "duplicate_ids": [],
                    "category": "社會",
                    "tag": "",
                    "title": "",
                    "digest": "",
                    "has_public_value": True,
                    "taiwan_relevant": None,
                    "taiwan_link": "",
                    "to_digest": True,
                    "to_edition": False,
                    "is_topic_candidate": False,
                    "promote_to_edition": False,
                    "search_keywords": [],
                })
        elif isinstance(elem, dict):
            if _parse_bool_flag(elem.get("is_advertorial"), default=False):
                advertorial_skipped += 1
                continue

            raw_fp = sanitize_fp(str(elem.get("fp") or ""))
            raw_matched_fp = sanitize_fp(str(elem.get("matched_fp") or ""))
            is_fp_alias = bool(_EXISTING_FP_ALIAS_RE.fullmatch(raw_fp))
            is_matched_alias = bool(_EXISTING_FP_ALIAS_RE.fullmatch(raw_matched_fp))
            fp = raw_fp.upper() if is_fp_alias else ("" if is_placeholder_fp(raw_fp) else raw_fp)
            matched_fp = raw_matched_fp.upper() if is_matched_alias else ("" if is_placeholder_fp(raw_matched_fp) else raw_matched_fp)
            if is_fp_alias and not matched_fp:
                matched_fp = fp
            if not fp and not matched_fp:
                continue
            if not fp and matched_fp:
                fp = matched_fp

            raw_primary = (
                elem.get("primary_id")
                or elem.get("id")
                or elem.get("item_id")
                or elem.get("news_id")
                or elem.get("candidate_id")
                or elem.get("main_id")
            )
            primary_id = _normalize_batch_code(raw_primary)
            raw_dups = elem.get("duplicate_ids")
            if raw_dups is None:
                raw_dups = elem.get("ids") or elem.get("candidate_ids")
            dup_list = raw_dups if isinstance(raw_dups, list) else []
            dup_ids = [
                norm_d
                for norm_d in (_normalize_batch_code(d) for d in dup_list)
                if norm_d and norm_d != primary_id
            ]
            if not primary_id and dup_ids:
                primary_id = dup_ids.pop(0)

            match_existing = _parse_bool_flag(elem.get("match_existing"), default=bool(matched_fp))
            action = _normalize_scout_action(
                elem.get("action"),
                match_existing=match_existing,
                has_matched_fp=bool(matched_fp),
                primary_id=primary_id,
            )
            if action in {"pass", "append_update", "new_stage"}:
                match_existing = True
                if not matched_fp:
                    matched_fp = fp

            has_new_progress = _parse_bool_flag(
                elem.get("has_new_progress"),
                default=(action in {"append_update", "new_stage"}),
            )
            progress_summary = str(
                elem.get("progress_summary")
                or elem.get("update_summary")
                or elem.get("digest")
                or elem.get("summary")
                or ""
            ).strip()

            category = _normalize_category(elem.get("category"))
            raw_tw = elem.get("taiwan_relevant")
            if raw_tw is None:
                raw_tw = elem.get("region_relevant")
            taiwan_relevant: bool | None = _parse_bool_flag(raw_tw, default=False) if raw_tw is not None else None
            raw_tw_link = str(
                elem.get("taiwan_link")
                or elem.get("region_link")
                or elem.get("taiwan_relevance_reason")
                or elem.get("region_relevance_reason")
                or ""
            ).strip()
            taiwan_link = compact_text(raw_tw_link, max_chars=24) if taiwan_relevant is not False else ""

            raw_promote = elem.get("promote_to_edition")
            if raw_promote is None:
                raw_promote = elem.get("needs_edition")

            default_promote = (
                action in {"append_update", "new_stage"}
                and taiwan_relevant is not False
                and category != "國際"
            )
            promote = _parse_bool_flag(raw_promote, default=default_promote)
            has_public_value = _parse_bool_flag(elem.get("has_public_value"), default=True)
            to_digest = _parse_bool_flag(elem.get("to_digest"), default=(action != "append_update"))
            raw_to_edition = elem.get("to_edition")
            if raw_to_edition is not None:
                to_edition = _parse_bool_flag(raw_to_edition, default=promote) or promote
            else:
                to_edition = promote

            if taiwan_relevant is False:
                to_edition = False
                taiwan_link = ""

            is_topic_candidate = _parse_bool_flag(
                elem.get("is_topic_candidate"),
                default=(has_public_value and (to_edition or len(dup_ids) >= 1)),
            )
            keywords = _normalize_keywords(elem.get("search_keywords")) if (to_edition or to_digest) else []

            entries.append({
                "fp": fp,
                "matched_fp": matched_fp,
                "match_existing": match_existing,
                "action": action,
                "has_new_progress": has_new_progress,
                "progress_summary": progress_summary,
                "primary_id": primary_id,
                "duplicate_ids": list(dict.fromkeys(dup_ids)),
                "category": category,
                "tag": clamp_compact_label(elem.get("tag"), max_chars=4),
                "title": str(elem.get("title") or "").strip(),
                "digest": str(elem.get("digest") or elem.get("summary") or progress_summary).strip(),
                "has_public_value": has_public_value,
                "taiwan_relevant": taiwan_relevant,
                "taiwan_link": taiwan_link,
                "to_digest": to_digest,
                "to_edition": to_edition,
                "is_topic_candidate": is_topic_candidate,
                "promote_to_edition": to_edition,
                "search_keywords": keywords,
            })
    return entries, advertorial_skipped


def _item_to_ref(code: str, item: dict[str, Any], role: str = "相關新聞") -> dict[str, Any]:
    canon_pub = str(item.get("canonical_publisher") or extract_canonical_publisher(item) or "").strip()
    ref: dict[str, Any] = {
        "batch_code": code,
        "id": str(item.get("id") or item.get("url") or ""),
        "source": str(item.get("source") or ""),
        "canonical_publisher": canon_pub,
        "title": str(item.get("title") or ""),
        "url": str(item.get("url") or ""),
        "published_at": str(item.get("published_at") or ""),
        "summary": str(item.get("summary") or ""),
        "role": role,
    }
    if canon_pub and is_known_publisher_id(canon_pub):
        ref["publisher_id"] = canon_pub
    if item.get("publisher"):
        ref["publisher"] = str(item["publisher"])
    if item.get("publisher_url"):
        ref["publisher_url"] = str(item["publisher_url"])
    if item.get("cluster_publishers"):
        ref["cluster_publishers"] = list(item["cluster_publishers"])
    img_url = str(item.get("image") or item.get("image_url") or "").strip()
    if img_url.startswith(("http://", "https://")):
        ref["image"] = img_url
    if item.get("google_hot_rank"):
        ref["google_hot_rank"] = int(item["google_hot_rank"])
    if item.get("google_hot_score"):
        ref["google_hot_score"] = float(item["google_hot_score"])
    if item.get("google_hot_matched"):
        ref["google_hot_matched"] = True
    if item.get("google_fallback"):
        ref["google_fallback"] = True
    return ref


def _append_unique_ref(ref_list: list[dict[str, Any]], ref: dict[str, Any]) -> bool:
    target_url = ref.get("url")
    if not target_url or any(r.get("url") == target_url for r in ref_list):
        return False
    ref_list.append(ref)
    return True


def _build_multi_source_fields(
    primary_ref: dict[str, Any],
    supp_refs: list[dict[str, Any]],
    adopted_urls: set[str] | None = None,
) -> tuple[list[str], list[dict[str, str]]]:
    sources: list[str] = []
    source_links: list[dict[str, str]] = []
    seen_links: set[str] = set()
    adopted_set = adopted_urls or set()

    all_refs = [(primary_ref, True)] + [(r, False) for r in (supp_refs or [])]
    for ref, is_primary in all_refs:
        if not isinstance(ref, dict):
            continue
        src = " ".join(str(ref.get("source") or "").split()).strip()
        title = " ".join(str(ref.get("title") or "").split()).strip()
        url = str(ref.get("url") or "").strip()
        if src and src not in sources:
            sources.append(src)
        key = url or f"{src}:{title}"
        if (url or title) and key not in seen_links:
            seen_links.add(key)
            is_adopted = is_primary or (url in adopted_set) or (ref.get("role") == "整合採納")
            link_item: dict[str, str] = {
                "source": src,
                "title": title,
                "url": url,
                "role": "整合採納" if is_adopted else "相關新聞",
            }
            canon_pub = str(ref.get("canonical_publisher") or extract_canonical_publisher(ref) or "").strip()
            if canon_pub:
                link_item["canonical_publisher"] = canon_pub
                if is_known_publisher_id(canon_pub):
                    link_item["publisher_id"] = canon_pub
            source_links.append(link_item)
    return sources, source_links


def _extract_event_hot_meta(items: list[dict[str, Any]]) -> dict[str, Any]:
    ranks = [int(x.get("google_hot_rank") or 0) for x in items if isinstance(x, dict) and int(x.get("google_hot_rank") or 0) > 0]
    scores = [float(x.get("google_hot_score") or 0.0) for x in items if isinstance(x, dict) and float(x.get("google_hot_score") or 0.0) > 0]
    hot_matched = any(bool(x.get("google_hot_matched")) for x in items if isinstance(x, dict))
    all_fallback = bool(items) and all(bool(x.get("google_fallback")) for x in items if isinstance(x, dict))
    return {
        "google_hot_rank": min(ranks) if ranks else 0,
        "google_hot_score": round(max(scores), 2) if scores else 0.0,
        "google_hot_matched": hot_matched,
        "google_fallback": all_fallback,
    }


def _compute_event_weight(
    has_public_value: bool,
    dup_count: int,
    source_count: int | float,
    to_edition: bool,
    google_hot_score: float = 0.0,
) -> float:
    if not has_public_value:
        return 0.1
    multi_source_bonus = max(0.0, float(source_count or 0.0) - 1.0) * 0.5
    hot_bonus = float(google_hot_score or 0.0) * 0.25
    return round(1.0 + dup_count * 1.0 + multi_source_bonus + (2.0 if to_edition else 0.0) + hot_bonus, 2)


def _estimate_length_hint(record: dict[str, Any]) -> str:
    supp_count = len(record.get("supplemental_refs") or [])
    notes_count = len(record.get("search_comparison_notes") or [])
    angles_count = len(record.get("google_cross_angles") or [])
    digest_len = len(str(record.get("digest") or ""))
    material_score = supp_count * 2 + notes_count * 2 + angles_count + (1 if digest_len >= 90 else 0)

    if material_score >= 7:
        return "素材較充足（多方線索齊備），可寫成較完整新聞長文約 550-750 字（上限 750 字，勿無根據擴寫）"
    if material_score >= 3:
        return "素材中等，建議寫成標準新聞報導約 400-550 字（上限 750 字，緊扣現有事實與各方觀點）"
    return "素材較精簡，建議寫成精煉新聞報導約 280-400 字（上限 750 字，不足處點出待釐清，不硬湊篇幅）"


def _resolve_event_image(record: dict[str, Any]) -> str:
    direct = str(record.get("image") or record.get("image_url") or "").strip()
    if direct.startswith(("http://", "https://")):
        if not record.get("image_source"):
            record["image_source"] = str(record.get("source") or "").strip()
        if not record.get("image_link"):
            record["image_link"] = str(record.get("url") or "").strip()
        return direct
    primary = record.get("primary")
    if isinstance(primary, dict):
        p_img = str(primary.get("image") or primary.get("image_url") or "").strip()
        if p_img.startswith(("http://", "https://")):
            record["image_source"] = str(primary.get("source") or record.get("source") or "").strip()
            record["image_link"] = str(primary.get("url") or record.get("url") or "").strip()
            return p_img
    for key in ("supplemental_refs", "related_links", "sources"):
        for ref in record.get(key) or []:
            if isinstance(ref, dict):
                r_img = str(ref.get("image") or ref.get("image_url") or "").strip()
                if r_img.startswith(("http://", "https://")):
                    record["image_source"] = str(ref.get("source") or ref.get("publisher") or "").strip()
                    record["image_link"] = str(ref.get("url") or ref.get("link") or "").strip()
                    return r_img
    return ""


def _to_related_link_record(search_row: dict[str, str]) -> dict[str, str]:
    item = {
        "role": "相關新聞",
        "tag": "相關新聞",
        "origin": "search",
        "engine": str(search_row.get("engine") or ""),
        "source": str(search_row.get("source") or ""),
        "title": str(search_row.get("title") or ""),
        "url": str(search_row.get("url") or ""),
        "published_at": str(search_row.get("published_at") or ""),
    }
    pub_id = extract_canonical_publisher(search_row)
    if pub_id and is_known_publisher_id(pub_id):
        item["publisher_id"] = pub_id
    if search_row.get("image"):
        item["image"] = search_row["image"]
    return item


def _enrich_event_search(
    record: dict[str, Any],
    is_edition: bool,
    enable_external_search: bool = True,
    enable_fulltext: bool = False,
) -> None:
    record.setdefault("related_links", [])
    record.setdefault("search_comparison_notes", [])
    record.setdefault("google_cross_angles", [])
    record["image"] = _resolve_event_image(record)

    if not enable_external_search:
        record["length_hint"] = _estimate_length_hint(record)
        return

    kws = [str(k).strip() for k in (record.get("search_keywords") or []) if str(k).strip()]
    if not kws:
        base_title = str(record.get("title") or "").strip()
        if base_title:
            kws = [compact_text(base_title, max_chars=24)]

    if kws:
        bundle = fetch_dual_news_evidence(
            keywords=kws[:3] if is_edition else kws[:1],
            per_keyword_limit=3 if is_edition else 2,
            max_links=5 if is_edition else 3,
            enable_fulltext=enable_fulltext if is_edition else False,
            max_fulltext_items=1 if is_edition else 0,
            timeout_sec=6.0,
        )
        existing_links = list(record.get("related_links") or [])
        seen_urls = {str(x.get("url") or "").strip() for x in existing_links if isinstance(x, dict) and x.get("url")}
        link_cap = 6 if is_edition else 3
        for raw_row in bundle.get("search_results") or []:
            u = str(raw_row.get("url") or "").strip()
            if u and u not in seen_urls:
                seen_urls.add(u)
                existing_links.append(_to_related_link_record(raw_row))
            if len(existing_links) >= link_cap:
                break

        record["related_links"] = existing_links[:link_cap]
        if is_edition:
            record["search_comparison_notes"] = list(bundle.get("bing_notes") or [])[:4]
            record["google_cross_angles"] = list(bundle.get("google_angles") or [])[:5]

    record["image"] = _resolve_event_image(record)
    if not record["image"]:
        probe_urls: list[str] = []
        primary = record.get("primary")
        if isinstance(primary, dict) and primary.get("url"):
            probe_urls.append(str(primary["url"]))
        for ref in (record.get("supplemental_refs") or []) + (record.get("related_links") or []):
            if isinstance(ref, dict) and ref.get("url"):
                probe_urls.append(str(ref["url"]))
        for target_u in probe_urls[:3]:
            og_img = extract_og_image_url(target_u, timeout_sec=4.0)
            if og_img:
                record["image"] = og_img
                break

    if is_edition:
        record["length_hint"] = _estimate_length_hint(record)


def _format_pre_triage_title(item: dict[str, Any]) -> str:
    raw_title = str(item.get("title") or "").strip()
    stripped = strip_media_title_suffix(raw_title) or raw_title
    cleaned = compact_text(stripped, max_chars=PRE_TRIAGE_TITLE_MAX_CHARS)
    if cleaned:
        return cleaned
    return compact_text(str(item.get("summary") or item.get("rss_text") or ""), max_chars=PRE_TRIAGE_TITLE_MAX_CHARS)


def _normalize_pre_triage_id(raw_id: Any) -> str:
    s = str(raw_id or "").strip().lstrip("0")
    return s or ("0" if str(raw_id or "").strip() else "")


def _parse_pre_triage_decisions(raw_data: Any) -> dict[str, int]:
    decisions: dict[str, int] = {}
    rows: Any = raw_data
    if isinstance(raw_data, dict):
        if isinstance(raw_data.get("drop"), list):
            for raw_id in raw_data["drop"]:
                nid = _normalize_pre_triage_id(raw_id)
                if nid:
                    decisions[nid] = 0
            return decisions
        if any(k in raw_data for k in ("items", "results", "decisions", "data")) and isinstance(
            raw_data.get("items") or raw_data.get("results") or raw_data.get("decisions") or raw_data.get("data"),
            list,
        ):
            rows = raw_data.get("items") or raw_data.get("results") or raw_data.get("decisions") or raw_data.get("data")
        elif "id" in raw_data and "scout" in raw_data:
            rows = [raw_data]
        else:
            for k, v in raw_data.items():
                nid = _normalize_pre_triage_id(k)
                if not nid:
                    continue
                if isinstance(v, bool):
                    decisions[nid] = 1 if v else 0
                elif isinstance(v, (int, float)):
                    decisions[nid] = 0 if int(v) == 0 else 1
                elif str(v).strip().lower() in {"0", "false", "drop", "no", "skip"}:
                    decisions[nid] = 0
                else:
                    decisions[nid] = 1
            return decisions

    if not isinstance(rows, list):
        return decisions

    for elem in rows:
        if not isinstance(elem, dict):
            continue
        nid = _normalize_pre_triage_id(elem.get("id"))
        if not nid:
            continue
        raw_scout = elem.get("scout")
        if raw_scout is None:
            raw_scout = elem.get("keep")
        if isinstance(raw_scout, bool):
            decisions[nid] = 1 if raw_scout else 0
        elif isinstance(raw_scout, (int, float)):
            decisions[nid] = 0 if int(raw_scout) == 0 else 1
        elif isinstance(raw_scout, str):
            low = raw_scout.strip().lower()
            decisions[nid] = 0 if low in {"0", "false", "drop", "no", "skip"} else 1
        else:
            decisions[nid] = 1
    return decisions


def run_pre_triage_filter(
    candidates: list[dict[str, Any]],
    client: Any = None,
    prompt_file: str | None = None,
    batch_size: int = PRE_TRIAGE_BATCH_SIZE,
    max_retries: int = 3,
    enabled: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    使用 Gemma 4（31B／26B 自動輪替、關閉發散思考）在 Scout 切批前執行標題級 KEEP/DROP 預篩。

    輸入：
    - candidates: 經規則過濾後的候選新聞串列。
    - client: 選填 GenAI 用戶端。
    - prompt_file: 預篩極簡提示詞路徑。
    - batch_size: 單批標題數上限（預設 15，控制單次輸入 Token 以避開 Gemma 每分鐘限額）。
    - max_retries: 總備援層 503 重試次數。
    - enabled: False 時直接跳過並原樣保留所有候選。

    輸出：
    - `(保留供 Scout 處理的候選串列, 預篩統計與 Token 用量報告)`。
    """
    empty_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    if not enabled or not candidates:
        return list(candidates), {
            "status": "skipped",
            "input_count": len(candidates),
            "kept_count": len(candidates),
            "dropped_count": 0,
            "batch_count": 0,
            "models_used": [],
            "usage": empty_usage,
        }

    try:
        resolved_pre_prompt = prompt_file or get_prompt_file("pre_triage")
        raw_instruction, prompt_source = load_prompt_text(resolved_pre_prompt)
        system_instruction = render_prompt_template(raw_instruction)
    except Exception as exc:
        print(f"[警告] 載入預篩提示詞失敗，改由 Scout 直接保底：{exc}")
        return list(candidates), {
            "status": "error_fail_open",
            "error": str(exc),
            "input_count": len(candidates),
            "kept_count": len(candidates),
            "dropped_count": 0,
            "batch_count": 0,
            "models_used": [],
            "usage": empty_usage,
        }

    safe_size = max(1, int(batch_size or PRE_TRIAGE_BATCH_SIZE))
    micro_batches = [candidates[i : i + safe_size] for i in range(0, len(candidates), safe_size)]
    kept: list[dict[str, Any]] = []
    dropped_count = 0
    total_usage = dict(empty_usage)
    models_used: list[str] = []

    for b_idx, mbatch in enumerate(micro_batches, start=1):
        numbered: list[tuple[str, dict[str, Any], str]] = []
        for pos, item in enumerate(mbatch, start=1):
            code = f"{pos:02d}"
            numbered.append((code, item, _format_pre_triage_title(item)))

        user_prompt = "\n".join(f"{code}: {title}" for code, _, title in numbered)
        try:
            result = call_gemma_semantic_judge(
                prompt=user_prompt,
                system_instruction=system_instruction,
                expect_json=True,
                temperature=0.0,
                thinking_level="MINIMAL",
                client=client,
                max_retries=max_retries,
            )
            used_m = str(result.get("model") or "").strip()
            if used_m and used_m not in models_used:
                models_used.append(used_m)
            u = result.get("usage") or {}
            for k in total_usage:
                total_usage[k] += int(u.get(k) or 0)
            decisions = _parse_pre_triage_decisions(result.get("data"))
        except Exception as exc:
            print(f"[警告] Gemma 預篩第 {b_idx}/{len(micro_batches)} 批失敗，該批全數保底送入 Scout：{exc}")
            kept.extend(mbatch)
            continue

        for code, item, _ in numbered:
            nid = _normalize_pre_triage_id(code)
            keep_flag = decisions.get(nid, 1)
            if keep_flag == 0:
                dropped_count += 1
            else:
                kept.append(item)

    print(
        f"[Gemma 預篩] 候選：{len(candidates)} -> 保留：{len(kept)}｜"
        f"過濾：{dropped_count}（{len(micro_batches)} 批，模型：{' / '.join(models_used) or 'none'}，"
        f"Tokens：{total_usage['total_tokens']}）"
    )
    return kept, {
        "status": "ok",
        "prompt_source": prompt_source,
        "input_count": len(candidates),
        "kept_count": len(kept),
        "dropped_count": dropped_count,
        "batch_count": len(micro_batches),
        "models_used": models_used,
        "usage": total_usage,
    }


def _format_existing_fps_for_prompt(
    existing_fps: list[str],
    existing_fp_meta: dict[str, dict[str, Any]] | None = None,
    limit: int = 80,
    batch_items: list[dict[str, Any]] | None = None,
    priority_fps: set[str] | None = None,
) -> tuple[list[str], dict[str, str]]:
    """
    精簡送入 Scout 的既有事件清單：
    - 正刊（edition）與優先 FP 最多保留 50 筆（供 append_update / new_stage 銜接）；
    - 與本批標題具字詞重疊（rel >= 0.15）的歷史正刊優先置頂，避免被同輪大量新事件擠出上限；
    - 導讀（digest）僅保留與本批標題具字詞重疊者（rel >= 0.15，最多 30 筆），零重疊者源頭省略；
    - 以短代號 `E1..` / `D1..` 取代長字串 fp，回傳 `(prompt_lines, alias_to_fp)` 由程式反查還原。
    """
    meta_map = existing_fp_meta or {}
    batch_titles = [
        str(it.get("title") or "").strip()
        for it in (batch_items or [])
        if isinstance(it, dict) and str(it.get("title") or "").strip()
    ]
    prio_set = priority_fps or set()

    seen: set[str] = set()
    ed_rows: list[tuple[int, float, int, str, str]] = []
    dg_rows: list[tuple[float, int, str, str]] = []
    for idx, fp in enumerate(existing_fps):
        clean_fp = str(fp or "").strip()
        if not clean_fp or is_placeholder_fp(clean_fp) or clean_fp in seen:
            continue
        seen.add(clean_fp)
        meta = meta_map.get(clean_fp) or {}
        is_edition = str(meta.get("content_type") or "").strip().lower() == "edition"
        title = compact_text(str(meta.get("title") or ""), max_chars=36 if is_edition else 30)

        if clean_fp in prio_set:
            if is_edition:
                rel = (
                    max((compute_title_match_score(title, bt) for bt in batch_titles), default=0.0)
                    if (batch_titles and title)
                    else 0.0
                )
                ed_rows.append((3, rel, -idx, clean_fp, title))
            else:
                dg_rows.append((1.0, -idx, clean_fp, title))
        elif is_edition:
            rel = (
                max((compute_title_match_score(title, bt) for bt in batch_titles), default=0.0)
                if (batch_titles and title)
                else 0.0
            )
            tier = 4 if rel >= 0.15 else 2
            ed_rows.append((tier, rel, -idx, clean_fp, title))
        else:
            if not batch_titles or not title:
                continue
            rel = max((compute_title_match_score(title, bt) for bt in batch_titles), default=0.0)
            if rel >= 0.15:
                dg_rows.append((rel, -idx, clean_fp, title))

    ed_rows.sort(key=lambda r: (r[0], r[1], r[2]), reverse=True)
    dg_rows.sort(key=lambda r: (r[0], r[1]), reverse=True)

    ed_cap = min(50, max(1, limit))
    dg_cap = max(0, min(30, limit - min(len(ed_rows), ed_cap)))

    lines: list[str] = []
    alias_to_fp: dict[str, str] = {}
    for e_i, (_, _, _, real_fp, title) in enumerate(ed_rows[:ed_cap], start=1):
        alias = f"E{e_i}"
        alias_to_fp[alias] = real_fp
        lines.append(f"{alias}|{title}")
    for d_i, (_, _, real_fp, title) in enumerate(dg_rows[:dg_cap], start=1):
        alias = f"D{d_i}"
        alias_to_fp[alias] = real_fp
        lines.append(f"{alias}|{title}")
    return lines, alias_to_fp


def _run_scout_batch(
    client: Any,
    model: str,
    system_instruction: str,
    batch_items: list[dict[str, Any]],
    batch_index: int,
    existing_fps: list[str],
    existing_fp_meta: dict[str, dict[str, Any]] | None = None,
    summary_max_chars: int = 120,
    max_retries: int = 3,
    priority_fps: set[str] | None = None,
) -> dict[str, Any]:
    lines = [_format_compact_line(f"N{idx}", item, summary_max_chars) for idx, item in enumerate(batch_items, start=1)]
    batch_mmdd = _resolve_batch_mmdd(batch_items)
    existing_prompt_lines, alias_to_fp = _format_existing_fps_for_prompt(
        existing_fps,
        existing_fp_meta,
        batch_items=batch_items,
        priority_fps=priority_fps,
    )
    existing_block = "\n".join(existing_prompt_lines) if existing_prompt_lines else "(無)"
    prompt = (
        f"日期:{batch_mmdd}\n"
        f"existing:\n{existing_block}\n"
        "candidates:\n"
        + "\n".join(lines)
    )
    config = build_json_generation_config(system_instruction=system_instruction, temperature=0.1)

    primary_scout_model = str(model or "").strip() or DEFAULT_SCOUT_MODEL
    scout_model_chain = [primary_scout_model]

    try:
        response, used_model = call_with_fallback_chain(client, scout_model_chain, prompt, config, max_retries=max_retries)
    except Exception as exc:
        print(f"[錯誤] 第 {batch_index} 批呼叫失敗：{exc}")
        return {
            "batch_index": batch_index,
            "status": "error",
            "error": str(exc),
            "input_count": len(lines),
            "entries": [],
            "advertorial_skipped": 0,
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            "raw_text": "",
            "alias_to_fp": alias_to_fp,
        }

    raw_text = (getattr(response, "text", "") or "").strip()
    usage = extract_usage(response)
    try:
        entries, ad_skipped = _parse_scout_entries(raw_text)
        status, error_msg = "ok", ""
    except Exception as exc:
        entries, ad_skipped, status, error_msg = [], 0, "json_parse_error", str(exc)
        print(f"[警告] 第 {batch_index} 批解析失敗：{exc}")

    return {
        "batch_index": batch_index,
        "status": status,
        "error": error_msg,
        "model": used_model,
        "input_count": len(lines),
        "entries": entries,
        "advertorial_skipped": ad_skipped,
        "usage": usage,
        "raw_text": raw_text,
        "alias_to_fp": alias_to_fp,
    }


def _resolve_batch_items_for_entry(
    primary_code: str,
    dup_codes: list[str],
    id_map: dict[str, dict[str, Any]],
) -> tuple[str, dict[str, Any] | None, list[str]]:
    p_code = primary_code
    p_item = id_map.get(p_code)
    remaining_dups = list(dup_codes)
    if not p_item and remaining_dups:
        for idx, code in enumerate(remaining_dups):
            if code in id_map:
                p_code = code
                p_item = id_map[code]
                remaining_dups = remaining_dups[:idx] + remaining_dups[idx + 1 :]
                break
    return p_code, p_item, remaining_dups


def _recover_batch_item_by_entry(
    entry: dict[str, Any],
    id_map: dict[str, dict[str, Any]],
    claimed_codes: set[str] | None = None,
) -> tuple[str, dict[str, Any] | None]:
    """當模型漏填 primary_id 時，依標題、指紋槽位與摘要對當批候選清單做高相似度回溯配對。"""
    title = str(entry.get("title") or "").strip()
    digest = str(entry.get("digest") or entry.get("progress_summary") or "").strip()
    _, fp_target, fp_anchor = split_fp_slots(str(entry.get("fp") or ""))
    fp_phrase = f"{fp_target} {fp_anchor}".strip()
    queries = [q for q in (title, fp_phrase, digest[:60]) if q]
    if not queries or not id_map:
        return "", None

    claimed = claimed_codes or set()
    best_code = ""
    best_item: dict[str, Any] | None = None
    best_key: tuple[float, int] = (0.0, 0)

    for code, item in id_map.items():
        item_title = str(item.get("title") or "").strip()
        if not item_title:
            continue
        score = max(compute_title_match_score(q, item_title) for q in queries)
        if fp_phrase:
            score = max(score, round(slot_similarity(fp_phrase, item_title) * 0.9, 4))
        if score < 0.25:
            continue
        rank_key = (round(score, 4), 1 if code not in claimed else 0)
        if rank_key > best_key:
            best_key = rank_key
            best_code = code
            best_item = item

    return best_code, best_item


def _dedup_pair_key(fp_a: str, fp_b: str) -> str:
    a, b = sorted((str(fp_a or "").strip(), str(fp_b or "").strip()))
    return f"{a}||{b}"


def _prune_dedup_state(state: dict[str, Any], base_dt: datetime) -> dict[str, Any]:
    cutoff = base_dt - timedelta(hours=DEDUP_STATE_TTL_HOURS)
    raw_reviewed = state.get("reviewed_pairs") if isinstance(state.get("reviewed_pairs"), dict) else {}
    raw_merged = state.get("merged_fps") if isinstance(state.get("merged_fps"), dict) else {}

    kept_reviewed: list[tuple[str, str]] = []
    for k, ts in raw_reviewed.items():
        key_s = str(k or "").strip()
        ts_s = str(ts or "").strip()
        if not key_s or "||" not in key_s:
            continue
        dt = parse_iso_taipei(ts_s)
        if dt is not None and dt < cutoff:
            continue
        kept_reviewed.append((key_s, ts_s or base_dt.isoformat(timespec="seconds")))
    kept_reviewed.sort(key=lambda pair: pair[1], reverse=True)

    kept_merged: list[tuple[str, dict[str, str]]] = []
    for fp, info in raw_merged.items():
        fp_s = str(fp or "").strip()
        if not fp_s:
            continue
        if isinstance(info, dict):
            into_s = str(info.get("into") or "").strip()
            at_s = str(info.get("at") or "").strip()
        else:
            into_s = str(info or "").strip()
            at_s = ""
        dt = parse_iso_taipei(at_s)
        if dt is not None and dt < cutoff:
            continue
        kept_merged.append((fp_s, {"into": into_s, "at": at_s or base_dt.isoformat(timespec="seconds")}))
    kept_merged.sort(key=lambda pair: pair[1].get("at") or "", reverse=True)

    return {
        "reviewed_pairs": dict(kept_reviewed[:DEDUP_STATE_MAX_ENTRIES]),
        "merged_fps": dict(kept_merged[:DEDUP_STATE_MAX_ENTRIES]),
    }


def load_dedup_state(
    state_path: str = DEDUP_STATE_LOCAL_PATH,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """讀取二次去重狀態（`reviewed_pairs` 與 `merged_fps`），優先自 Firestore `stage_cache/dedup_state` 載入。"""
    base_dt = now_dt or now_taipei()
    if is_firestore_configured(require_write=False):
        try:
            client = get_firestore_client(require_write=False)
            doc = client.get_document("stage_cache", DEDUP_STATE_DOC_ID)
            if isinstance(doc, dict) and doc.get("value"):
                parsed = json.loads(str(doc["value"]))
                if isinstance(parsed, dict):
                    return _prune_dedup_state(parsed, base_dt)
        except Exception as exc:
            print(f"[警告] 自 Firestore 讀取 dedup_state 失敗（改讀本地檔案）：{exc}")

    local_data = load_json_dict(resolve_path(state_path))
    if isinstance(local_data, dict) and local_data:
        return _prune_dedup_state(local_data, base_dt)
    return {"reviewed_pairs": {}, "merged_fps": {}}


def save_dedup_state(
    state: dict[str, Any],
    now_dt: datetime | None = None,
    state_path: str = DEDUP_STATE_LOCAL_PATH,
) -> str:
    """持久化二次去重狀態（72 小時 TTL 與容量上限裁剪）；優先寫入 server-only `stage_cache/dedup_state`。"""
    base_dt = now_dt or now_taipei()
    pruned = _prune_dedup_state(state, base_dt)
    now_iso = base_dt.isoformat(timespec="seconds")
    if is_firestore_configured(require_write=True):
        client = get_firestore_client(require_write=True)
        serialized = json.dumps(pruned, ensure_ascii=False, separators=(",", ":"))
        client.upsert_documents(
            "stage_cache",
            [(
                DEDUP_STATE_DOC_ID,
                {
                    "chunk_key": DEDUP_STATE_DOC_ID,
                    "value": serialized,
                    "updated_at": now_iso,
                },
            )],
        )
        return f"firestore://stage_cache/{DEDUP_STATE_DOC_ID}"

    return write_json_file(resolve_path(state_path), {**pruned, "updated_at": now_iso})


def _extract_record_dt(record: dict[str, Any]) -> datetime | None:
    primary = record.get("primary") if isinstance(record.get("primary"), dict) else {}
    for cand in (
        record.get("updated_at"),
        record.get("published_at"),
        primary.get("published_at"),
        record.get("generated_at"),
    ):
        dt = parse_iso_taipei(cand)
        if dt is not None:
            return dt
    return None


def _extract_core_tokens(record: dict[str, Any]) -> set[str]:
    stop_bigrams = _get_dedup_stop_bigrams()
    title = strip_media_title_suffix(str(record.get("title") or ""))
    digest = compact_text(
        str(record.get("digest") or record.get("background") or record.get("summary") or ""),
        max_chars=180,
    )
    _, fp_target, fp_anchor = split_fp_slots(str(record.get("fp") or ""))
    tokens = set(_informative_ngrams(title, 2))
    tokens |= set(_informative_ngrams(digest, 2))
    tokens -= stop_bigrams
    for part in (fp_target, fp_anchor):
        clean_part = re.sub(r"[^\w\u4e00-\u9fff]+", "", str(part or "").lower())
        if len(clean_part) >= 2 and clean_part not in stop_bigrams:
            tokens.add(clean_part)
            tokens |= (_informative_ngrams(clean_part, 2) - stop_bigrams)
    for kw in [*(record.get("search_keywords") or []), *(record.get("keywords") or [])]:
        clean_kw = re.sub(r"[^\w\u4e00-\u9fff]+", "", str(kw or "").lower())
        if len(clean_kw) >= 2 and clean_kw not in stop_bigrams:
            tokens.add(clean_kw)
    return tokens


def _extract_strong_anchor_tokens(record: dict[str, Any]) -> set[str]:
    """抽取標題 3-gram、指紋目標/錨點槽位與關鍵詞等高識別度實體特徵，避免僅憑摘要常見 2 字詞誤配。"""
    stop_bigrams = _get_dedup_stop_bigrams()
    title = strip_media_title_suffix(str(record.get("title") or ""))
    strong = set(_informative_ngrams(title, 3))
    _, fp_target, fp_anchor = split_fp_slots(str(record.get("fp") or ""))
    for part in (fp_target, fp_anchor):
        clean_part = re.sub(r"[^\w\u4e00-\u9fff]+", "", str(part or "").lower())
        if len(clean_part) >= 2 and clean_part not in stop_bigrams:
            strong.add(clean_part)
            if len(clean_part) >= 3:
                strong |= _informative_ngrams(clean_part, 3)
    for kw in [*(record.get("search_keywords") or []), *(record.get("keywords") or [])]:
        clean_kw = re.sub(r"[^\w\u4e00-\u9fff]+", "", str(kw or "").lower())
        if len(clean_kw) >= 2 and clean_kw not in stop_bigrams:
            strong.add(clean_kw)
    return strong


def find_secondary_dedup_candidates(
    new_events: list[dict[str, Any]],
    history_fp_meta: dict[str, dict[str, Any]],
    dedup_state: dict[str, Any],
    *,
    now_dt: datetime | None = None,
    window_hours: int = DEDUP_WINDOW_HOURS,
    max_pairs: int = DEDUP_MAX_PAIRS_PER_RUN,
    min_overlap: int = 3,
) -> list[dict[str, Any]]:
    """
    確定性候選配對篩選（零 LLM 成本）：
    依 category 分組、時間差 <= 24h、fp_a != fp_b、排除 reviewed_pairs 與 merged_fps，
    且須同時滿足核心特徵重疊 >= min_overlap 及（強實體/標題 3-gram/關鍵詞重疊 >= 1 或標題相似度 >= 0.22）。
    """
    base_dt = now_dt or now_taipei()
    reviewed = set((dedup_state.get("reviewed_pairs") or {}).keys())
    merged_fps = set((dedup_state.get("merged_fps") or {}).keys())
    active_new = [
        ev for ev in new_events
        if isinstance(ev, dict)
        and str(ev.get("event_action") or "new").strip().lower() == "new"
        and str(ev.get("fp") or "").strip()
        and str(ev.get("fp") or "").strip() not in merged_fps
    ]
    if not active_new:
        return []

    new_fp_set = {str(ev["fp"]).strip() for ev in active_new}
    token_cache: dict[str, set[str]] = {}
    strong_cache: dict[str, set[str]] = {}
    title_cache: dict[str, str] = {}
    dt_cache: dict[str, datetime | None] = {}

    def _get_tokens(rec: dict[str, Any], fp: str) -> set[str]:
        if fp not in token_cache:
            token_cache[fp] = _extract_core_tokens(rec)
        return token_cache[fp]

    def _get_strong(rec: dict[str, Any], fp: str) -> set[str]:
        if fp not in strong_cache:
            strong_cache[fp] = _extract_strong_anchor_tokens(rec)
        return strong_cache[fp]

    def _get_title(rec: dict[str, Any], fp: str) -> str:
        if fp not in title_cache:
            title_cache[fp] = str(rec.get("title") or "").strip()
        return title_cache[fp]

    def _get_dt(rec: dict[str, Any], fp: str) -> datetime | None:
        if fp not in dt_cache:
            dt_cache[fp] = _extract_record_dt(rec)
        return dt_cache[fp]

    def _within_window(dt_a: datetime | None, dt_b: datetime | None) -> bool:
        if dt_a is None or dt_b is None:
            return True
        return abs((dt_a - dt_b).total_seconds()) <= window_hours * 3600.0

    def _is_strong_candidate(
        rec_a: dict[str, Any], fp_a: str, tok_a: set[str], strong_a: set[str], title_a: str,
        rec_b: dict[str, Any], fp_b: str,
    ) -> int:
        tok_b = _get_tokens(rec_b, fp_b)
        overlap = len(tok_a & tok_b)
        if overlap < min_overlap:
            return 0
        strong_b = _get_strong(rec_b, fp_b)
        if strong_a & strong_b:
            return overlap
        title_b = _get_title(rec_b, fp_b)
        if compute_title_match_score(title_a, title_b) >= 0.22:
            return overlap
        return 0

    # 1. 同輪批次間候選配對
    pairs: list[dict[str, Any]] = []
    seen_keys: set[str] = set()
    by_cat_new: dict[str, list[dict[str, Any]]] = {}
    for ev in active_new:
        cat = str(ev.get("category") or "社會").strip()
        by_cat_new.setdefault(cat, []).append(ev)

    for cat, group in by_cat_new.items():
        for i in range(len(group)):
            ev_a = group[i]
            fp_a = str(ev_a["fp"]).strip()
            tok_a = _get_tokens(ev_a, fp_a)
            strong_a = _get_strong(ev_a, fp_a)
            title_a = _get_title(ev_a, fp_a)
            dt_a = _get_dt(ev_a, fp_a)
            for j in range(i + 1, len(group)):
                ev_b = group[j]
                fp_b = str(ev_b["fp"]).strip()
                if fp_a == fp_b:
                    continue
                pk = _dedup_pair_key(fp_a, fp_b)
                if pk in reviewed or pk in seen_keys:
                    continue
                if not _within_window(dt_a, _get_dt(ev_b, fp_b)):
                    continue
                overlap = _is_strong_candidate(ev_a, fp_a, tok_a, strong_a, title_a, ev_b, fp_b)
                if overlap <= 0:
                    continue
                seen_keys.add(pk)
                priority = float(ev_a.get("candidate_weight") or 0.0) + float(ev_b.get("candidate_weight") or 0.0)
                pairs.append({
                    "kind": "intra",
                    "pair_key": pk,
                    "fp_a": fp_a,
                    "fp_b": fp_b,
                    "category": cat,
                    "overlap": overlap,
                    "priority": priority,
                })

    # 2. 跨輪比對近 24h 既有文章（Firestore／本地歸檔）
    cutoff_history = base_dt - timedelta(hours=window_hours)
    history_by_cat: dict[str, list[dict[str, Any]]] = {}
    for h_fp, meta in (history_fp_meta or {}).items():
        if not isinstance(meta, dict):
            continue
        clean_hfp = str(h_fp or meta.get("fp") or "").strip()
        if not clean_hfp or clean_hfp in new_fp_set or clean_hfp in merged_fps:
            continue
        h_dt = _get_dt(meta, clean_hfp)
        if h_dt is not None and h_dt < cutoff_history:
            continue
        cat = str(meta.get("category") or "社會").strip()
        history_by_cat.setdefault(cat, []).append(meta)

    for cat, group in by_cat_new.items():
        hist_group = history_by_cat.get(cat) or []
        if not hist_group:
            continue
        for ev_a in group:
            fp_a = str(ev_a["fp"]).strip()
            tok_a = _get_tokens(ev_a, fp_a)
            strong_a = _get_strong(ev_a, fp_a)
            title_a = _get_title(ev_a, fp_a)
            dt_a = _get_dt(ev_a, fp_a)
            for meta_b in hist_group:
                fp_b = str(meta_b.get("fp") or "").strip()
                if not fp_b or fp_a == fp_b:
                    continue
                pk = _dedup_pair_key(fp_a, fp_b)
                if pk in reviewed or pk in seen_keys:
                    continue
                if not _within_window(dt_a, _get_dt(meta_b, fp_b)):
                    continue
                overlap = _is_strong_candidate(ev_a, fp_a, tok_a, strong_a, title_a, meta_b, fp_b)
                if overlap <= 0:
                    continue
                seen_keys.add(pk)
                is_ed_bonus = 2.0 if str(meta_b.get("content_type") or "").lower() == "edition" else 0.0
                pairs.append({
                    "kind": "cross",
                    "pair_key": pk,
                    "fp_a": fp_a,
                    "fp_b": fp_b,
                    "category": cat,
                    "overlap": overlap,
                    "priority": float(ev_a.get("candidate_weight") or 0.0) + is_ed_bonus,
                })

    pairs.sort(key=lambda r: (r["overlap"], 1 if r["kind"] == "cross" else 0, r["priority"]), reverse=True)
    return pairs[: max(0, int(max_pairs))]


def judge_cluster_pair(
    rec_a: dict[str, Any],
    rec_b: dict[str, Any],
    *,
    client: Any = None,
    max_retries: int = 3,
    rotation_index: int | None = None,
) -> dict[str, Any]:
    """呼叫輕量 Gemma 4 模型判定兩叢集是否屬於同一新聞事件。失敗時回傳 decision='error' 以便安全降級。"""
    empty_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    def _short_ts(raw: Any) -> str:
        txt = str(raw or "").strip()
        if len(txt) >= 16 and txt[4:5] == "-" and "T" in txt:
            return txt[5:16].replace("T", " ")
        return txt[:16]

    ts_a = _short_ts(rec_a.get("published_at") or (rec_a.get("primary") or {}).get("published_at"))
    ts_b = _short_ts(rec_b.get("published_at") or (rec_b.get("primary") or {}).get("published_at"))
    summary_a = compact_text(str(rec_a.get("digest") or rec_a.get("background") or ""), max_chars=160)
    summary_b = compact_text(str(rec_b.get("digest") or rec_b.get("background") or ""), max_chars=160)
    user_prompt = (
        f"[A]{f' {ts_a}' if ts_a else ''} {compact_text(str(rec_a.get('title') or ''), max_chars=80)}"
        + (f"\n{summary_a}" if summary_a else "")
        + f"\n[B]{f' {ts_b}' if ts_b else ''} {compact_text(str(rec_b.get('title') or ''), max_chars=80)}"
        + (f"\n{summary_b}" if summary_b else "")
    )
    try:
        res = call_gemma_semantic_judge(
            prompt=user_prompt,
            system_instruction=_build_dedup_judge_instruction(),
            expect_json=True,
            temperature=0.0,
            thinking_level="MINIMAL",
            client=client,
            max_retries=max_retries,
            rotation_index=rotation_index,
        )
        data: Any = res.get("data")
        if isinstance(data, str) and data.strip():
            try:
                data = parse_json_dict(data, extract_brace_fallback=True)
            except Exception:
                pass
        if isinstance(data, list):
            first_dict = next((x for x in data if isinstance(x, dict)), None)
            if first_dict is not None:
                data = first_dict
        if isinstance(data, dict) and "decision" not in data:
            for wrap_key in ("result", "data", "output", "item", "judgment", "verdict"):
                nested = data.get(wrap_key)
                if isinstance(nested, dict) and "decision" in nested:
                    data = nested
                    break
                if isinstance(nested, list):
                    first_nested = next((x for x in nested if isinstance(x, dict) and "decision" in x), None)
                    if first_nested is not None:
                        data = first_nested
                        break
        if not isinstance(data, dict) and res.get("text"):
            try:
                data = parse_json_dict(str(res.get("text") or ""), extract_brace_fallback=True)
            except Exception:
                pass
        if not isinstance(data, dict):
            raw_preview = compact_text(str(res.get("text") or data or ""), max_chars=120)
            raise ValueError(
                f"裁決回應非 JSON 物件（model={res.get('model') or 'unknown'}, type={type(data).__name__}, raw={raw_preview!r}）"
            )
        decision = str(data.get("decision") or "").strip().lower()
        if decision not in {"merge", "keep_separate"}:
            raise ValueError(f"無效裁決結果：{decision!r}")
        raw_keep = str(data.get("keep_primary") or "").strip().upper()
        keep_primary: str | None = raw_keep if raw_keep in {"A", "B"} else None
        reason = compact_text(str(data.get("reason") or ""), max_chars=30)
        return {
            "decision": decision,
            "keep_primary": keep_primary,
            "reason": reason,
            "model": str(res.get("model") or ""),
            "usage": res.get("usage") or empty_usage,
        }
    except Exception as exc:
        print(f"[警告] 二次去重裁決失敗（保守維持分開不寫入 reviewed_pairs）：{exc}")
        return {
            "decision": "error",
            "keep_primary": None,
            "reason": compact_text(str(exc), max_chars=60),
            "model": "",
            "usage": empty_usage,
        }


def judge_cluster_pairs_batch(
    pair_items: list[tuple[dict[str, Any], dict[str, Any]]],
    *,
    client: Any = None,
    max_retries: int = 1,
    rotation_index: int | None = None,
) -> dict[str, Any]:
    """
    將多組候選事件配對合併為單次輕量 Gemma 4 呼叫，大幅降低請求次數與 503 觸發機率。
    回傳 {"verdicts": {idx: {...}}, "model": ..., "usage": ..., "fatal_error": str}。
    """
    empty_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    if not pair_items:
        return {"verdicts": {}, "model": "", "usage": empty_usage, "fatal_error": ""}

    blocks: list[str] = []
    for idx, (rec_a, rec_b) in enumerate(pair_items):
        sum_a = compact_text(str(rec_a.get("digest") or rec_a.get("background") or rec_a.get("summary") or ""), max_chars=110)
        sum_b = compact_text(str(rec_b.get("digest") or rec_b.get("background") or rec_b.get("summary") or ""), max_chars=110)
        blocks.append(
            f"[{idx}]\n"
            f"A: {compact_text(str(rec_a.get('title') or ''), max_chars=70)}" + (f"｜{sum_a}" if sum_a else "") + "\n"
            f"B: {compact_text(str(rec_b.get('title') or ''), max_chars=70)}" + (f"｜{sum_b}" if sum_b else "")
        )
    user_prompt = "\n\n".join(blocks)

    try:
        res = call_gemma_semantic_judge(
            prompt=user_prompt,
            system_instruction=_build_dedup_batch_judge_instruction(),
            expect_json=True,
            temperature=0.0,
            thinking_level="MINIMAL",
            client=client,
            max_retries=max_retries,
            rotation_index=rotation_index,
        )
        data: Any = res.get("data")
        if isinstance(data, str) and data.strip():
            try:
                data = parse_json_dict(data, extract_brace_fallback=True)
            except Exception:
                pass

        rows: list[dict[str, Any]] = []
        if isinstance(data, dict):
            raw_list = None
            for k in ("results", "items", "verdicts", "data", "judgments"):
                if isinstance(data.get(k), list):
                    raw_list = data[k]
                    break
            if raw_list is not None:
                rows = [r for r in raw_list if isinstance(r, dict)]
        elif isinstance(data, list):
            rows = [r for r in data if isinstance(r, dict)]

        if not rows and res.get("text"):
            try:
                rows = parse_json_list(str(res.get("text") or ""), wrapper_keys=("results", "items", "verdicts", "data"))
            except Exception:
                rows = []

        verdicts: dict[int, dict[str, Any]] = {}
        for row in rows:
            try:
                r_idx = int(row.get("idx"))
            except Exception:
                continue
            if r_idx < 0 or r_idx >= len(pair_items):
                continue
            decision = str(row.get("decision") or "").strip().lower()
            if decision not in {"merge", "keep_separate"}:
                continue
            raw_keep = str(row.get("keep_primary") or "").strip().upper()
            keep_primary: str | None = raw_keep if raw_keep in {"A", "B"} else None
            verdicts[r_idx] = {
                "decision": decision,
                "keep_primary": keep_primary,
                "reason": compact_text(str(row.get("reason") or ""), max_chars=30),
                "model": str(res.get("model") or ""),
            }

        return {
            "verdicts": verdicts,
            "model": str(res.get("model") or ""),
            "usage": res.get("usage") or empty_usage,
            "fatal_error": "" if verdicts else "批次裁決回應無有效項目",
        }
    except Exception as exc:
        print(f"[警告] 二次去重批次裁決失敗（保守維持分開不寫入 reviewed_pairs）：{exc}")
        return {
            "verdicts": {},
            "model": "",
            "usage": empty_usage,
            "fatal_error": compact_text(str(exc), max_chars=60),
        }


def _merge_event_clusters(primary_ev: dict[str, Any], secondary_ev: dict[str, Any]) -> None:
    """確定性地將次要叢集的來源、關鍵字、熱度、摘要補充與 merged_from_fps 併入保留主體。"""
    sec_fp = str(secondary_ev.get("fp") or "").strip()
    sec_primary = secondary_ev.get("primary") if isinstance(secondary_ev.get("primary"), dict) else None
    if sec_primary:
        _append_unique_ref(primary_ev.setdefault("supplemental_refs", []), {**sec_primary, "role": "相關新聞"})
    for sr in secondary_ev.get("supplemental_refs") or []:
        if isinstance(sr, dict):
            _append_unique_ref(primary_ev.setdefault("supplemental_refs", []), sr)
    primary_ev["duplicates"] = list(primary_ev.get("supplemental_refs") or [])

    sources, source_links = _build_multi_source_fields(
        primary_ev.get("primary") or {},
        primary_ev.get("supplemental_refs") or [],
    )
    primary_ev["sources"] = sources
    primary_ev["source_links"] = source_links

    p_tw = primary_ev.get("taiwan_relevant")
    s_tw = secondary_ev.get("taiwan_relevant")
    if s_tw is True and p_tw is not True:
        primary_ev["taiwan_relevant"] = True
        if not primary_ev.get("taiwan_link") and secondary_ev.get("taiwan_link"):
            primary_ev["taiwan_link"] = str(secondary_ev.get("taiwan_link") or "").strip()
    elif p_tw is None and s_tw is False:
        primary_ev["taiwan_relevant"] = False
        primary_ev["taiwan_link"] = ""

    if (
        (secondary_ev.get("to_edition") or secondary_ev.get("promote_to_edition"))
        and primary_ev.get("taiwan_relevant") is not False
        and secondary_ev.get("taiwan_relevant") is not False
    ):
        primary_ev["to_edition"] = True
        primary_ev["promote_to_edition"] = True
    elif primary_ev.get("taiwan_relevant") is False:
        primary_ev["to_edition"] = False
        primary_ev["promote_to_edition"] = False
    primary_ev["is_topic_candidate"] = bool(
        primary_ev.get("is_topic_candidate") or secondary_ev.get("is_topic_candidate")
    )

    kws = list(primary_ev.get("search_keywords") or [])
    for kw in secondary_ev.get("search_keywords") or []:
        k_s = str(kw or "").strip()
        if k_s and k_s not in kws and len(kws) < 3:
            kws.append(k_s)
    primary_ev["search_keywords"] = kws

    p_digest = str(primary_ev.get("digest") or "").strip()
    s_digest = str(secondary_ev.get("digest") or "").strip()
    if s_digest and s_digest not in p_digest:
        combined = f"{p_digest}；{s_digest}".strip("； ")
        primary_ev["digest"] = combined if len(combined) <= 260 else (p_digest if len(p_digest) >= len(s_digest) else s_digest)

    hot_meta = _extract_event_hot_meta([primary_ev, secondary_ev, primary_ev.get("primary") or {}, *(primary_ev.get("supplemental_refs") or [])])
    if hot_meta["google_hot_rank"]:
        primary_ev["google_hot_rank"] = hot_meta["google_hot_rank"]
    if hot_meta["google_hot_score"]:
        primary_ev["google_hot_score"] = hot_meta["google_hot_score"]
    primary_ev["google_hot_matched"] = bool(primary_ev.get("google_hot_matched") or hot_meta["google_hot_matched"])
    primary_ev["google_fallback"] = bool(primary_ev.get("google_fallback") and hot_meta["google_fallback"])

    merged_from = [str(x).strip() for x in (primary_ev.get("merged_from_fps") or []) if str(x).strip()]
    for x in [sec_fp, *(secondary_ev.get("merged_from_fps") or [])]:
        xs = str(x or "").strip()
        if xs and xs != str(primary_ev.get("fp") or "").strip() and xs not in merged_from:
            merged_from.append(xs)
    if merged_from:
        primary_ev["merged_from_fps"] = merged_from

    pub_summary = summarize_canonical_publishers([primary_ev.get("primary") or {}, *(primary_ev.get("supplemental_refs") or [])])
    primary_ev["unique_publishers"] = pub_summary["unique_publishers"]
    primary_ev["source_count"] = pub_summary["independent_source_count"]
    primary_ev["effective_source_count"] = pub_summary["effective_source_count"]
    primary_ev["candidate_weight"] = _compute_event_weight(
        has_public_value=bool(primary_ev.get("has_public_value", True)),
        dup_count=len(primary_ev.get("supplemental_refs") or []),
        source_count=pub_summary["effective_source_count"],
        to_edition=bool(primary_ev.get("to_edition")),
        google_hot_score=float(primary_ev.get("google_hot_score") or 0.0),
    )


def resolve_secondary_dedup(
    event_records: dict[str, dict[str, Any]],
    new_fps: list[str],
    update_keys: list[str],
    history_fp_meta: dict[str, dict[str, Any]],
    *,
    dedup_state: dict[str, Any] | None = None,
    client: Any = None,
    now_dt: datetime | None = None,
    max_pairs: int = DEDUP_MAX_PAIRS_PER_RUN,
    max_retries: int = 3,
    enabled: bool = True,
    persist_state: bool = True,
    state_path: str = DEDUP_STATE_LOCAL_PATH,
) -> tuple[list[str], list[str], dict[str, Any]]:
    """
    於初篩完成後、外部搜尋與正刊撰寫前執行叢集層級二次去重（涵蓋批次內互併與近 24h 既有文章比對）。
    """
    empty_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    if not enabled or not new_fps:
        return list(new_fps), list(update_keys), {
            "status": "skipped",
            "candidate_pairs": 0,
            "merged_intra": 0,
            "converted_append_update": 0,
            "upgraded_digest": 0,
            "skipped_duplicate_digest": 0,
            "kept_separate": 0,
            "judge_errors": 0,
            "usage": empty_usage,
        }

    base_dt = now_dt or now_taipei()
    now_iso = base_dt.isoformat(timespec="seconds")
    state = _prune_dedup_state(dedup_state if isinstance(dedup_state, dict) else load_dedup_state(state_path=state_path, now_dt=base_dt), base_dt)
    reviewed_pairs: dict[str, str] = state["reviewed_pairs"]
    merged_fps: dict[str, dict[str, str]] = state["merged_fps"]

    new_events = [event_records[k] for k in new_fps if k in event_records]
    candidates = find_secondary_dedup_candidates(
        new_events=new_events,
        history_fp_meta=history_fp_meta,
        dedup_state=state,
        now_dt=base_dt,
        max_pairs=max_pairs,
    )
    if not candidates:
        return list(new_fps), list(update_keys), {
            "status": "ok",
            "candidate_pairs": 0,
            "merged_intra": 0,
            "converted_append_update": 0,
            "upgraded_digest": 0,
            "skipped_duplicate_digest": 0,
            "kept_separate": 0,
            "judge_errors": 0,
            "usage": empty_usage,
        }

    redirect: dict[str, str] = {}

    def _resolve_active_fp(fp: str) -> str:
        cur = fp
        visited: set[str] = set()
        while cur in redirect and cur not in visited:
            visited.add(cur)
            cur = redirect[cur]
        return cur

    dropped_new_fps: set[str] = set()
    updated_keys = list(update_keys)
    total_usage = dict(empty_usage)
    state_dirty = False
    stats = {
        "status": "ok",
        "candidate_pairs": len(candidates),
        "merged_intra": 0,
        "converted_append_update": 0,
        "upgraded_digest": 0,
        "skipped_duplicate_digest": 0,
        "kept_separate": 0,
        "judge_errors": 0,
    }

    intra_cnt = sum(1 for c in candidates if c.get("kind") == "intra")
    cross_cnt = len(candidates) - intra_cnt
    judge_retries = min(1, max(0, int(max_retries)))
    batched_mode = len(candidates) > 1
    num_batches = ((len(candidates) + DEDUP_BATCH_SIZE - 1) // DEDUP_BATCH_SIZE) if batched_mode else 1
    print(
        f"[二次去重] 確定性候選配對：{len(candidates)} 對（同批 {intra_cnt}、跨輪 {cross_cnt}），"
        f"合併 {num_batches} 批送審"
    )

    batch_verdict_cache: dict[int, dict[str, Any]] = {}
    if batched_mode:
        for b_start in range(0, len(candidates), DEDUP_BATCH_SIZE):
            b_slice = candidates[b_start : b_start + DEDUP_BATCH_SIZE]
            b_inputs: list[tuple[dict[str, Any], dict[str, Any]]] = []
            b_orig_indices: list[int] = []
            for offset, pair in enumerate(b_slice):
                rec_a = event_records.get(pair["fp_a"])
                rec_b = (
                    event_records.get(pair["fp_b"])
                    if pair["kind"] == "intra"
                    else history_fp_meta.get(pair["fp_b"])
                )
                if rec_a and rec_b:
                    b_inputs.append((rec_a, rec_b))
                    b_orig_indices.append(b_start + offset)
            if not b_inputs:
                continue
            b_res = judge_cluster_pairs_batch(
                b_inputs,
                client=client,
                max_retries=judge_retries,
                rotation_index=b_start // DEDUP_BATCH_SIZE,
            )
            u = b_res.get("usage") or {}
            for k in total_usage:
                total_usage[k] += int(u.get(k) or 0)
            verdicts_map = b_res.get("verdicts") or {}
            for local_i, orig_i in enumerate(b_orig_indices):
                if local_i in verdicts_map:
                    batch_verdict_cache[orig_i] = verdicts_map[local_i]
                else:
                    batch_verdict_cache[orig_i] = {
                        "decision": "error",
                        "keep_primary": None,
                        "reason": b_res.get("fatal_error") or "未回傳該組結果",
                    }
            if b_res.get("fatal_error") and not verdicts_map:
                # 若整批模型皆無法服務，停止續送剩餘批次以免反覆觸發 503
                for rem_i in range(b_start + DEDUP_BATCH_SIZE, len(candidates)):
                    batch_verdict_cache[rem_i] = {
                        "decision": "error",
                        "keep_primary": None,
                        "reason": b_res.get("fatal_error") or "模型暫時不可用略過",
                    }
                break

    for idx, pair in enumerate(candidates):
        kind = pair["kind"]
        pk = pair["pair_key"]
        fp_a = _resolve_active_fp(pair["fp_a"])
        fp_b = pair["fp_b"] if kind == "cross" else _resolve_active_fp(pair["fp_b"])
        if fp_a in dropped_new_fps or fp_a not in event_records:
            continue
        if kind == "intra" and (fp_b in dropped_new_fps or fp_b not in event_records or fp_a == fp_b):
            continue
        if kind == "cross" and (fp_b in merged_fps or fp_b not in history_fp_meta):
            continue

        rec_a = event_records[fp_a]
        rec_b = event_records[fp_b] if kind == "intra" else history_fp_meta[fp_b]
        if batched_mode:
            verdict = batch_verdict_cache.get(idx) or {"decision": "error", "keep_primary": None, "reason": "遺漏結果"}
        else:
            verdict = judge_cluster_pair(
                rec_a,
                rec_b,
                client=client,
                max_retries=judge_retries,
                rotation_index=idx,
            )
            u = verdict.get("usage") or {}
            for k in total_usage:
                total_usage[k] += int(u.get(k) or 0)

        decision = verdict["decision"]
        if decision == "error":
            stats["judge_errors"] += 1
            continue

        if decision == "keep_separate":
            reviewed_pairs[pk] = now_iso
            state_dirty = True
            stats["kept_separate"] += 1
            continue

        # decision == "merge"
        if kind == "intra":
            keep_choice = verdict.get("keep_primary")
            if keep_choice == "B":
                primary_fp, secondary_fp = fp_b, fp_a
            elif keep_choice == "A":
                primary_fp, secondary_fp = fp_a, fp_b
            else:
                score_a = (1 if rec_a.get("to_edition") else 0, float(rec_a.get("candidate_weight") or 0.0), len(str(rec_a.get("digest") or "")))
                score_b = (1 if rec_b.get("to_edition") else 0, float(rec_b.get("candidate_weight") or 0.0), len(str(rec_b.get("digest") or "")))
                primary_fp, secondary_fp = (fp_a, fp_b) if score_a >= score_b else (fp_b, fp_a)

            _merge_event_clusters(event_records[primary_fp], event_records[secondary_fp])
            redirect[secondary_fp] = primary_fp
            dropped_new_fps.add(secondary_fp)
            merged_fps[secondary_fp] = {"into": primary_fp, "at": now_iso}
            state_dirty = True
            stats["merged_intra"] += 1
            print(f"[二次去重｜同批合併] {secondary_fp} -> {primary_fp}（{verdict.get('reason') or '同事件'}）")
            continue

        # kind == "cross"
        prev_type = str(rec_b.get("content_type") or "digest").strip().lower()
        if prev_type == "edition":
            rel_required = bool(get_region_context().get("relevance_required", True))
            allow_append_edition = (
                rec_a.get("taiwan_relevant") is not False
                and not (rel_required and rec_b.get("category") == "國際" and rec_a.get("taiwan_relevant") is not True)
            )
            if not allow_append_edition:
                dropped_new_fps.add(fp_a)
                merged_fps[fp_a] = {"into": fp_b, "at": now_iso}
                state_dirty = True
                stats["skipped_duplicate_digest"] += 1
                print(f"[二次去重｜非台關聯略過 append_update] {fp_a} -> {fp_b}（既有國際舊刊無實質台灣關聯）")
                continue
            update_key = f"{fp_b}__update"
            if update_key in event_records:
                _merge_event_clusters(event_records[update_key], rec_a)
            else:
                converted = dict(rec_a)
                converted["fp"] = fp_b
                converted["event_action"] = "append_update"
                converted["target_fp"] = fp_b
                converted["existing_article_meta"] = rec_b
                converted["content_type"] = "edition"
                converted["category"] = rec_b.get("category") or rec_a.get("category") or "社會"
                converted["tag"] = rec_b.get("tag") or rec_a.get("tag") or ""
                converted["title"] = rec_b.get("title") or rec_a.get("title") or ""
                converted["progress_summary"] = str(rec_a.get("digest") or "").strip()
                converted["taiwan_relevant"] = rec_a.get("taiwan_relevant")
                converted["taiwan_link"] = str(rec_a.get("taiwan_link") or "").strip()
                converted["to_digest"] = False
                converted["to_edition"] = True
                converted["promote_to_edition"] = True
                converted["is_topic_candidate"] = True
                merged_from = [str(x).strip() for x in (rec_a.get("merged_from_fps") or []) if str(x).strip()]
                if fp_a not in merged_from:
                    merged_from.append(fp_a)
                converted["merged_from_fps"] = merged_from
                event_records[update_key] = converted
                updated_keys.append(update_key)
            dropped_new_fps.add(fp_a)
            merged_fps[fp_a] = {"into": fp_b, "at": now_iso}
            state_dirty = True
            stats["converted_append_update"] += 1
            print(f"[二次去重｜轉 append_update] {fp_a} -> {fp_b}（{verdict.get('reason') or '既有正刊後續'}）")
        else:
            if rec_a.get("to_edition") or rec_a.get("promote_to_edition"):
                canon_b = rec_b.get("canonical_doc") if isinstance(rec_b.get("canonical_doc"), dict) else {}
                b_primary = canon_b.get("primary_source") if isinstance(canon_b.get("primary_source"), dict) else None
                if b_primary:
                    _append_unique_ref(rec_a.setdefault("supplemental_refs", []), {**b_primary, "role": "相關新聞"})
                for sr in canon_b.get("supplemental_refs") or []:
                    if isinstance(sr, dict):
                        _append_unique_ref(rec_a.setdefault("supplemental_refs", []), sr)
                rec_a["duplicates"] = list(rec_a.get("supplemental_refs") or [])
                sources, source_links = _build_multi_source_fields(
                    rec_a.get("primary") or {},
                    rec_a.get("supplemental_refs") or [],
                )
                rec_a["sources"] = sources
                rec_a["source_links"] = source_links
                merged_from = [str(x).strip() for x in (rec_a.get("merged_from_fps") or []) if str(x).strip()]
                if fp_b not in merged_from:
                    merged_from.append(fp_b)
                rec_a["merged_from_fps"] = merged_from
                merged_fps[fp_b] = {"into": fp_a, "at": now_iso}
                state_dirty = True
                stats["upgraded_digest"] += 1
                print(f"[二次去重｜導讀升級併入] {fp_b} -> {fp_a}（{verdict.get('reason') or '升級正刊'}）")
            else:
                dropped_new_fps.add(fp_a)
                merged_fps[fp_a] = {"into": fp_b, "at": now_iso}
                state_dirty = True
                stats["skipped_duplicate_digest"] += 1
                print(f"[二次去重｜重複導讀略過] {fp_a} -> {fp_b}（{verdict.get('reason') or '同事件'}）")

    if isinstance(dedup_state, dict):
        dedup_state["reviewed_pairs"] = state["reviewed_pairs"]
        dedup_state["merged_fps"] = state["merged_fps"]

    if state_dirty and persist_state:
        try:
            save_dedup_state(state, now_dt=base_dt, state_path=state_path)
        except Exception as exc:
            print(f"[警告] 保存 dedup_state 失敗（不影響主流程）：{exc}")

    remaining_new_fps = [fp for fp in new_fps if fp not in dropped_new_fps]
    stats["usage"] = total_usage
    return remaining_new_fps, updated_keys, stats


def _parse_edition_gate_verdicts(raw_data: Any, raw_text: str = "") -> dict[int, dict[str, Any]]:
    obj: Any = raw_data
    for _ in range(2):
        if isinstance(obj, str):
            try:
                obj = json.loads(strip_markdown_fences(obj))
            except Exception:
                break
    if obj is None and raw_text:
        try:
            obj = parse_json_dict(raw_text, extract_brace_fallback=True)
        except Exception:
            try:
                obj = parse_json_list(raw_text)
            except Exception:
                obj = None

    rows: list[Any] = []
    if isinstance(obj, dict):
        for key in ("results", "items", "verdicts", "data"):
            val = obj.get(key)
            if isinstance(val, list):
                rows = val
                break
    elif isinstance(obj, list):
        rows = obj

    verdicts: dict[int, dict[str, Any]] = {}
    for pos, row in enumerate(rows):
        if not isinstance(row, dict):
            continue
        raw_idx = row.get("idx", row.get("id", pos))
        try:
            idx = int(str(raw_idx).strip())
        except (TypeError, ValueError):
            continue
        if "taiwan_relevant" not in row and "region_relevant" not in row:
            continue
        parsed_rubric = compute_edition_rubric_score(row.get("rubric") or row.get("scores"))
        rubric_dict = parsed_rubric[0] if parsed_rubric is not None else None
        total_score = parsed_rubric[1] if parsed_rubric is not None else None
        if total_score is None and row.get("edition_score") is not None:
            try:
                total_score = max(0, min(100, int(round(float(row.get("edition_score"))))))
            except (TypeError, ValueError):
                total_score = None
        rel_val = row.get("taiwan_relevant") if "taiwan_relevant" in row else row.get("region_relevant")
        verdicts[idx] = {
            "taiwan_relevant": _parse_bool_flag(rel_val, default=False),
            "rubric": rubric_dict,
            "total_score": total_score,
            "official_primary": _parse_bool_flag(row.get("official_primary"), default=False),
            "major_exclusive": _parse_bool_flag(row.get("major_exclusive"), default=False),
            "critical_eligible": _parse_bool_flag(row.get("critical_eligible"), default=True),
            "reason": compact_text(str(row.get("reason") or "").strip(), max_chars=28),
        }
    return verdicts


def verify_edition_eligibility(
    events: list[dict[str, Any]],
    client: Any = None,
    max_retries: int = 3,
    enabled: bool = True,
    *,
    taiwan_only: bool = False,
) -> dict[str, Any]:
    """
    統一正刊資格與價值驗證閘門（單次批次 Gemma 4 呼叫）：
    - `append_update`：僅嚴格驗證 `taiwan_relevant`（不評分攔截、不限次、不佔新正刊配額）。
    - `new` / `new_stage`：依序執行台灣實質關聯硬閘門、公共價值、四維度質化評分（0–100）、
      多源佐證或單源例外（官方第一手公告／重大獨家）與三級分級（`critical` / `standard` / `digest_only`）。
    - 若模型異常或遺漏：國際分類採 fail-closed 降級；國內候選採保守 fallback（不誤授 `critical`）。
    """
    empty_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    candidates = [
        ev for ev in (events or [])
        if isinstance(ev, dict) and bool(ev.get("to_edition", ev.get("promote_to_edition")))
    ]
    if not enabled or not candidates:
        return {
            "status": "skipped",
            "mode": "taiwan_only" if taiwan_only else "unified",
            "checked_count": 0,
            "passed_count": 0,
            "passed_standard_count": 0,
            "passed_critical_count": 0,
            "passed_append_count": 0,
            "single_source_exception_count": 0,
            "blocked_count": 0,
            "blocked_taiwan_count": 0,
            "blocked_score_count": 0,
            "blocked_single_source_count": 0,
            "blocked_public_value_count": 0,
            "error_count": 0,
            "blocked_fps": [],
            "taiwan_blocked_fps": [],
            "models_used": [],
            "usage": empty_usage,
        }

    total_usage = dict(empty_usage)
    models_used: list[str] = []
    passed_count = 0
    passed_standard = 0
    passed_critical = 0
    passed_append = 0
    single_source_exceptions = 0
    blocked_fps: list[str] = []
    taiwan_blocked_fps: list[str] = []
    blocked_score_count = 0
    blocked_single_source_count = 0
    blocked_public_value_count = 0
    error_count = 0

    def _downgrade(ev: dict[str, Any], reason_code: str, reason_text: str = "", *, taiwan_block: bool = False) -> None:
        nonlocal blocked_score_count, blocked_single_source_count, blocked_public_value_count
        if taiwan_block:
            ev["taiwan_relevant"] = False
            ev["taiwan_link"] = ""
        ev["to_edition"] = False
        ev["promote_to_edition"] = False
        ev["edition_tier"] = "digest_only"
        ev["edition_breakthrough"] = False
        ev["edition_blocked_reason"] = reason_code
        if reason_text:
            ev["edition_reason"] = reason_text
        if str(ev.get("event_action") or "new").strip().lower() != "append_update":
            ev["content_type"] = "digest"
            ev["to_digest"] = True
        supps = ev.get("supplemental_refs") or ev.get("duplicates") or []
        eff_src = float(ev.get("effective_source_count") or ev.get("source_count") or 1.0)
        ev["candidate_weight"] = _compute_event_weight(
            has_public_value=bool(ev.get("has_public_value", True)),
            dup_count=len(supps) if isinstance(supps, list) else 0,
            source_count=eff_src,
            to_edition=False,
            google_hot_score=float(ev.get("google_hot_score") or 0.0),
        )
        fp = str(ev.get("fp") or "").strip()
        if fp:
            blocked_fps.append(fp)
            if taiwan_block:
                taiwan_blocked_fps.append(fp)
        if reason_code.startswith("below_standard_score"):
            blocked_score_count += 1
        elif "single_source" in reason_code:
            blocked_single_source_count += 1
        elif "no_public_value" in reason_code:
            blocked_public_value_count += 1

    try:
        region_ctx = get_region_context()
    except Exception:
        region_ctx = {"region_name": "台灣", "prompt_profile": "taiwan", "relevance_required": True}
    rel_required = bool(region_ctx.get("relevance_required", True))
    is_taiwan_profile = str(region_ctx.get("prompt_profile") or "taiwan") == "taiwan"
    append_tag = "僅審tw" if is_taiwan_profile else "region_only"
    rname = str(region_ctx.get("region_name") or "target region")

    for start in range(0, len(candidates), _TAIWAN_GATE_BATCH_SIZE):
        chunk = candidates[start : start + _TAIWAN_GATE_BATCH_SIZE]
        all_append = all(str(ev.get("event_action") or "new").strip().lower() == "append_update" for ev in chunk)
        sys_inst = _build_region_gate_instruction() if (taiwan_only or all_append) else _build_edition_gate_instruction()
        prompt_lines: list[str] = []
        for idx, ev in enumerate(chunk):
            primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
            cat = str(ev.get("category") or "社會").strip()
            action = str(ev.get("event_action") or "new").strip().lower()
            title = compact_text(str(ev.get("title") or primary.get("title") or ""), max_chars=70)
            digest = compact_text(str(ev.get("digest") or ev.get("progress_summary") or primary.get("summary") or ""), max_chars=130)
            src_title = compact_text(str(primary.get("title") or ""), max_chars=60)
            parts = [f"idx={idx}"]
            if not taiwan_only and not all_append:
                parts.append(append_tag if action == "append_update" else action)
            parts.append(cat)
            parts.append(f"標題:{title}")
            if digest and digest != title:
                parts.append(f"摘要:{digest}")
            # 僅當原標與初擬標題差異大時才附帶，避免同義重複
            if src_title and src_title != title and compute_title_match_score(title, src_title) < 0.65:
                parts.append(f"原標:{src_title}")
            prompt_lines.append("|".join(parts))

        user_prompt = "\n".join(prompt_lines)
        try:
            res = call_gemma_semantic_judge(
                prompt=user_prompt,
                system_instruction=sys_inst,
                expect_json=True,
                temperature=0.0,
                thinking_level="MINIMAL",
                client=client,
                max_retries=max_retries,
            )
            used_m = str(res.get("model") or "").strip()
            if used_m and used_m not in models_used:
                models_used.append(used_m)
            u = res.get("usage") or {}
            for k in total_usage:
                total_usage[k] += int(u.get(k) or 0)
            verdicts = _parse_edition_gate_verdicts(res.get("data"), str(res.get("text") or ""))
            if not verdicts:
                raise ValueError(f"正刊統一閘門回應無有效結果（model={used_m or 'unknown'}）")
        except Exception as exc:
            error_count += 1
            print(f"[警告] 正刊統一閘門失敗（國際分類採 fail-closed 攔截）：{exc}")
            for ev in chunk:
                cat = str(ev.get("category") or "").strip()
                action = str(ev.get("event_action") or "new").strip().lower()
                if rel_required and cat == "國際":
                    _downgrade(ev, "taiwan_gate:judge_error_intl_fail_closed", "閘門異常國際保守攔截", taiwan_block=True)
                    print(f"[正刊統一閘門｜失敗保守攔截] {ev.get('fp')} | {ev.get('title')}")
                elif action == "append_update":
                    ev["edition_tier"] = "append_update"
                    passed_append += 1
                    passed_count += 1
                else:
                    # 國內保守放行（絕不誤授 critical 突破資格）
                    src_cnt = get_event_independent_source_count(ev)
                    if taiwan_only or (bool(ev.get("has_public_value", True)) and (src_cnt >= 2 or bool(ev.get("google_hot_matched")))):
                        ev["edition_tier"] = "standard"
                        if "edition_score" not in ev and not taiwan_only:
                            ev["edition_score"] = EDITION_STANDARD_SCORE
                        ev["edition_reason"] = "閘門異常保守常規放行"
                        passed_standard += 1
                        passed_count += 1
                    else:
                        _downgrade(ev, "edition_gate:judge_error_single_source_blocked", "閘門異常單源保守降級")
            continue

        for idx, ev in enumerate(chunk):
            cat = str(ev.get("category") or "").strip()
            action = str(ev.get("event_action") or "new").strip().lower()
            v = verdicts.get(idx)
            if v is None:
                if rel_required and cat == "國際":
                    _downgrade(ev, "taiwan_gate:missing_verdict_intl_fail_closed", "閘門缺漏國際保守攔截", taiwan_block=True)
                    print(f"[正刊統一閘門｜缺漏保守攔截] {ev.get('fp')} | {ev.get('title')}")
                elif action == "append_update":
                    ev["edition_tier"] = "append_update"
                    passed_append += 1
                    passed_count += 1
                else:
                    ev["edition_tier"] = "standard"
                    if "edition_score" not in ev and not taiwan_only:
                        ev["edition_score"] = EDITION_STANDARD_SCORE
                    ev["edition_reason"] = "閘門缺漏保守常規放行"
                    passed_standard += 1
                    passed_count += 1
                continue

            if not v["taiwan_relevant"]:
                default_reason = f"無實質{rname}關聯" if rel_required else "不符公共報導基準"
                reason = v.get("reason") or default_reason
                _downgrade(ev, f"taiwan_gate:{reason}", reason, taiwan_block=True)
                print(f"[正刊統一閘門｜地區關聯攔截] {ev.get('fp')}（{cat}）| {ev.get('title')}｜依據：{reason}")
                continue

            ev["taiwan_relevant"] = True
            if v.get("reason") and not ev.get("taiwan_link"):
                ev["taiwan_link"] = v["reason"]

            if action == "append_update":
                ev["edition_tier"] = "append_update"
                ev["edition_reason"] = v.get("reason") or "既有正刊後續實質進展"
                ev["edition_blocked_reason"] = ""
                passed_append += 1
                passed_count += 1
                continue

            if taiwan_only:
                ev["edition_tier"] = str(ev.get("edition_tier") or "standard")
                passed_standard += 1
                passed_count += 1
                continue

            rubric = v.get("rubric")
            total_score = v.get("total_score")
            if total_score is None:
                # 若回應缺少四維分數：保守視為標準分數門檻且不授予 critical 突破
                total_score = EDITION_STANDARD_SCORE if bool(ev.get("has_public_value", True)) else 0
                impact_score = 16
                critical_eligible = False
            else:
                impact_score = int((rubric or {}).get("impact") or (total_score // 4))
                critical_eligible = bool(v.get("critical_eligible", total_score >= EDITION_CRITICAL_SCORE))

            if rubric is not None:
                ev["edition_rubric"] = rubric
            ev["edition_score"] = int(total_score)
            ev["edition_reason"] = v.get("reason") or ""

            src_eligible, is_single_exc, src_reason = evaluate_edition_source_eligibility(
                ev,
                total_score=int(total_score),
                impact_score=impact_score,
                official_primary=bool(v.get("official_primary")),
                major_exclusive=bool(v.get("major_exclusive")),
            )
            ev["single_source_exception"] = is_single_exc
            ev["edition_source_reason"] = src_reason

            tier, block_code = classify_edition_tier(
                taiwan_relevant=True,
                has_public_value=bool(ev.get("has_public_value", True)),
                total_score=int(total_score),
                source_eligible=src_eligible,
                source_reason=src_reason,
                critical_eligible=critical_eligible,
            )
            if tier == "digest_only":
                _downgrade(ev, block_code, v.get("reason") or block_code, taiwan_block=False)
                print(
                    f"[正刊統一閘門｜未達標降級] {ev.get('fp')} | 分數:{total_score} | 原因:{block_code} | {ev.get('title')}"
                )
                continue

            ev["edition_tier"] = tier
            ev["edition_blocked_reason"] = ""
            if is_single_exc:
                single_source_exceptions += 1
            if tier == "critical":
                passed_critical += 1
            else:
                passed_standard += 1
            passed_count += 1

    print(
        f"[正刊統一閘門] 送審：{len(candidates)} -> 通過：{passed_count}"
        f"（特重大：{passed_critical}、常規：{passed_standard}、後續追加：{passed_append}、單源例外：{single_source_exceptions}）｜"
        f"攔截：{len(blocked_fps)}（台灣關聯：{len(taiwan_blocked_fps)}、分數不足：{blocked_score_count}、單源：{blocked_single_source_count}）｜"
        f"模型：{' / '.join(models_used) or 'none'}，Tokens：{total_usage['total_tokens']}"
    )
    return {
        "status": "ok" if error_count == 0 else "partial_error",
        "mode": "taiwan_only" if taiwan_only else "unified",
        "checked_count": len(candidates),
        "passed_count": passed_count,
        "passed_standard_count": passed_standard,
        "passed_critical_count": passed_critical,
        "passed_append_count": passed_append,
        "single_source_exception_count": single_source_exceptions,
        "blocked_count": len(blocked_fps),
        "blocked_taiwan_count": len(taiwan_blocked_fps),
        "blocked_score_count": blocked_score_count,
        "blocked_single_source_count": blocked_single_source_count,
        "blocked_public_value_count": blocked_public_value_count,
        "error_count": error_count,
        "blocked_fps": blocked_fps,
        "taiwan_blocked_fps": taiwan_blocked_fps,
        "models_used": models_used,
        "usage": total_usage,
    }


def _parse_taiwan_gate_verdicts(raw_data: Any, raw_text: str = "") -> dict[int, dict[str, Any]]:
    return _parse_edition_gate_verdicts(raw_data, raw_text)


def verify_edition_taiwan_relevance(
    events: list[dict[str, Any]],
    client: Any = None,
    max_retries: int = 3,
    enabled: bool = True,
) -> dict[str, Any]:
    """向下相容包裝：僅執行台灣實質關聯硬閘門（完整統一正刊審查請改用 `verify_edition_eligibility`）。"""
    return verify_edition_eligibility(
        events,
        client=client,
        max_retries=max_retries,
        enabled=enabled,
        taiwan_only=True,
    )


def run_triage(
    collected: dict[str, Any],
    hours: int,
    threshold: float,
    batch_size: int,
    max_integrate: int,
    summary_max_chars: int,
    model: str = DEFAULT_SCOUT_MODEL,
    prompt_file: str | None = None,
    max_retries: int = 3,
    enable_external_search: bool = True,
    enable_fulltext: bool = False,
    enable_pre_triage: bool = True,
    pre_triage_prompt_file: str | None = None,
    minutes: int | None = None,
    docs_dir: str = "docs",
    run_dt: datetime | None = None,
    apply_daily_budget: bool = True,
) -> dict[str, Any]:
    """
    執行第一階段 Gemma 標題預篩、初篩分流、既有指紋比對、三路決策與外部線索擴充。

    輸入：
    - collected: `collect_candidates` 輸出之候選與歷史指紋包裝字典。
    - hours, threshold, batch_size, max_integrate, summary_max_chars: 批次與摘要長度參數。
    - model, prompt_file, max_retries: Gemini 模型設定與 503 重試上限。
    - enable_external_search, enable_fulltext: 是否啟用雙引擎檢索與正文摘錄。
    - enable_pre_triage, pre_triage_prompt_file: 是否啟用切批前 Gemma 4 標題級預篩與其提示詞路徑。

    輸出：
    - 第一階段完整報告字典（含預篩統計、分流統計、Token 用量、批次細節與供下游使用的 `events`）。
    """
    scout_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    raw_candidates = collected.get("candidates") or []
    strict_candidates, strict_filter_stats = filter_candidates_by_strict_rules(raw_candidates)
    resolved_prompt_file = prompt_file or get_prompt_file("scout")
    resolved_pre_prompt_file = pre_triage_prompt_file or get_prompt_file("pre_triage")
    raw_system_instruction, prompt_source = load_prompt_text(resolved_prompt_file)
    system_instruction = render_prompt_template(raw_system_instruction)
    client = create_genai_client(scout_key)

    filtered_candidates, pre_triage_report = run_pre_triage_filter(
        candidates=strict_candidates,
        client=client,
        prompt_file=resolved_pre_prompt_file,
        max_retries=max_retries,
        enabled=enable_pre_triage,
    )
    batches = _build_batches(filtered_candidates, batch_size=batch_size, max_integrate=max_integrate)
    scout_label = str(model or "").strip() or DEFAULT_SCOUT_MODEL
    print(
        f"[Scout 摘要] 模型：{scout_label} | 提示詞：{prompt_source} | "
        f"預篩後候選：{len(filtered_candidates)}/{len(raw_candidates)} | 批次：{len(batches)}"
    )

    batch_results: list[dict[str, Any]] = []
    event_records: dict[str, dict[str, Any]] = {}

    inherited_fp_meta: dict[str, dict[str, Any]] = dict(collected.get("published_fp_meta") or {})
    inherited_fps: set[str] = {
        str(fp).strip()
        for fp in (collected.get("published_fps") or [])
        if str(fp).strip() and not is_placeholder_fp(fp)
    } | set(inherited_fp_meta.keys())

    known_fps: list[str] = list(dict.fromkeys(list(inherited_fp_meta.keys()) + list(inherited_fps)))
    known_fp_meta: dict[str, dict[str, Any]] = dict(inherited_fp_meta)
    new_fps: list[str] = []
    update_keys: list[str] = []
    pre_usage = pre_triage_report.get("usage") or {}
    total_usage = {
        "prompt_tokens": int(pre_usage.get("prompt_tokens") or 0),
        "candidates_tokens": int(pre_usage.get("candidates_tokens") or 0),
        "total_tokens": int(pre_usage.get("total_tokens") or 0),
    }
    total_ad_skipped = 0

    skipped_digest_hits = 0
    skipped_edition_no_progress = 0
    invalid_match_dropped = 0

    for idx, batch in enumerate(batches, start=1):
        id_map = {f"N{i}": item for i, item in enumerate(batch, start=1)}
        batch_mmdd = _resolve_batch_mmdd(batch)
        prompt_fps = list(dict.fromkeys(new_fps + known_fps))
        res = _run_scout_batch(
            client=client,
            model=model,
            system_instruction=system_instruction,
            batch_items=batch,
            batch_index=idx,
            existing_fps=prompt_fps,
            existing_fp_meta=known_fp_meta,
            summary_max_chars=summary_max_chars,
            max_retries=max_retries,
            priority_fps=set(new_fps),
        )
        batch_results.append(res)
        total_ad_skipped += int(res.get("advertorial_skipped") or 0)

        added_events = 0
        matched_history_or_existing = 0
        appended_updates = 0
        new_stage_events = 0

        batch_usage = res.get("usage") or {}
        for k in total_usage:
            total_usage[k] += int(batch_usage.get(k) or 0)

        batch_claimed_codes: set[str] = set()
        if res.get("status") == "ok":

            for entry in res.get("entries", []):
                raw_fp = entry["fp"]
                matched_fp_raw = entry.get("matched_fp", "")
                match_existing = bool(entry.get("match_existing"))
                action = str(entry.get("action") or "new").strip().lower()
                has_new_progress = bool(entry.get("has_new_progress", False))
                progress_summary = str(entry.get("progress_summary") or "").strip()

                primary_code = entry.get("primary_id", "")
                dup_codes = entry.get("duplicate_ids", [])
                taiwan_relevant = entry.get("taiwan_relevant")
                taiwan_link = str(entry.get("taiwan_link") or "").strip()
                to_edition = bool(entry.get("to_edition", entry.get("promote_to_edition", False))) and (taiwan_relevant is not False)
                has_public_value = bool(entry.get("has_public_value", True))
                to_digest = bool(entry.get("to_digest", True))
                is_topic_candidate = bool(entry.get("is_topic_candidate", has_public_value and (to_edition or bool(dup_codes))))
                keywords = list(entry.get("search_keywords") or [])

                batch_alias_map = res.get("alias_to_fp") if isinstance(res.get("alias_to_fp"), dict) else {}
                alias_resolved = batch_alias_map.get(matched_fp_raw) or batch_alias_map.get(matched_fp_raw.upper())
                if _EXISTING_FP_ALIAS_RE.fullmatch(matched_fp_raw) and not alias_resolved:
                    matched_fp = None
                else:
                    lookup_fp = alias_resolved or matched_fp_raw or raw_fp
                    matched_fp = match_existing_fp(lookup_fp, known_fps)

                if match_existing or action in {"pass", "append_update", "new_stage"}:
                    if not matched_fp:
                        invalid_match_dropped += 1
                        print(
                            f"[警告] 第 {idx} 批比對既有指紋失敗（matched_fp={matched_fp_raw!r}, fp={raw_fp!r}, action={action!r}），已略過避免誤建假事件"
                        )
                        continue

                if matched_fp and matched_fp in event_records:
                    matched_history_or_existing += 1
                    record = event_records[matched_fp]
                    if not record.get("tag") and entry.get("tag"):
                        record["tag"] = entry["tag"]
                    if len(entry.get("digest") or "") > len(record.get("digest") or ""):
                        record["digest"] = entry["digest"]
                    if taiwan_relevant is True and record.get("taiwan_relevant") is not True:
                        record["taiwan_relevant"] = True
                        if taiwan_link and not record.get("taiwan_link"):
                            record["taiwan_link"] = taiwan_link
                    elif record.get("taiwan_relevant") is None and taiwan_relevant is False:
                        record["taiwan_relevant"] = False
                        record["taiwan_link"] = ""
                    if to_edition and record.get("taiwan_relevant") is not False and taiwan_relevant is not False:
                        record["promote_to_edition"] = True
                        record["to_edition"] = True
                        for kw in keywords:
                            if kw not in record["search_keywords"] and len(record["search_keywords"]) < 3:
                                record["search_keywords"].append(kw)
                    for code in ([primary_code] if primary_code else []) + dup_codes:
                        if code in id_map:
                            _append_unique_ref(record["supplemental_refs"], _item_to_ref(code, id_map[code], role="相關新聞"))
                    record["duplicates"] = list(record["supplemental_refs"])
                    sources, source_links = _build_multi_source_fields(record["primary"], record["supplemental_refs"])
                    record["sources"] = sources
                    record["source_links"] = source_links
                    record["has_public_value"] = bool(record.get("has_public_value", True) and has_public_value)
                    record["is_topic_candidate"] = bool(record.get("is_topic_candidate") or is_topic_candidate)
                    hot_meta = _extract_event_hot_meta([record["primary"], *record["supplemental_refs"]])
                    if hot_meta["google_hot_rank"]:
                        record["google_hot_rank"] = hot_meta["google_hot_rank"]
                    if hot_meta["google_hot_score"]:
                        record["google_hot_score"] = hot_meta["google_hot_score"]
                    record["google_hot_matched"] = hot_meta["google_hot_matched"]
                    record["google_fallback"] = hot_meta["google_fallback"]
                    pub_summary = summarize_canonical_publishers([record["primary"], *record["supplemental_refs"]])
                    record["unique_publishers"] = pub_summary["unique_publishers"]
                    record["source_count"] = pub_summary["independent_source_count"]
                    record["effective_source_count"] = pub_summary["effective_source_count"]
                    record["candidate_weight"] = _compute_event_weight(
                        has_public_value=record["has_public_value"],
                        dup_count=len(record["supplemental_refs"]),
                        source_count=pub_summary["effective_source_count"],
                        to_edition=bool(record.get("to_edition")),
                        google_hot_score=hot_meta["google_hot_score"],
                    )
                    known_fp_meta[matched_fp] = {
                        "fp": matched_fp,
                        "content_type": "edition" if record.get("to_edition") else "digest",
                        "title": record.get("title") or "",
                    }
                    continue

                if matched_fp and matched_fp in inherited_fps:
                    matched_history_or_existing += 1
                    prev_meta = inherited_fp_meta.get(matched_fp) or {
                        "fp": matched_fp,
                        "content_type": "digest",
                        "title": "",
                        "background": "",
                        "article_file": "",
                        "file_path": "",
                    }
                    prev_type = str(prev_meta.get("content_type") or "digest").strip().lower()

                    if prev_type != "edition":
                        skipped_digest_hits += 1
                        continue

                    if action == "pass" or not has_new_progress:
                        skipped_edition_no_progress += 1
                        continue

                    p_code, p_item, rem_dups = _resolve_batch_items_for_entry(primary_code, dup_codes, id_map)
                    if not p_item:
                        p_code, p_item = _recover_batch_item_by_entry(entry, id_map, claimed_codes=batch_claimed_codes)
                    if not p_item:
                        continue
                    batch_claimed_codes.add(p_code)

                    if action == "append_update" and (
                        prev_meta.get("file_path") or prev_meta.get("canonical_doc") or prev_meta.get("from_firestore")
                    ):
                        rel_required = bool(get_region_context().get("relevance_required", True))
                        if taiwan_relevant is False or (rel_required and prev_meta.get("category") == "國際" and not to_edition and taiwan_relevant is not True):
                            skipped_edition_no_progress += 1
                            print(f"[正刊地區關聯攔截｜略過 append_update] {matched_fp}（舊刊屬國際或無實質地區關聯）")
                            continue
                        update_key = f"{matched_fp}__update"
                        supp_refs: list[dict[str, Any]] = []
                        for code in rem_dups:
                            if code in id_map:
                                _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code], role="相關新聞"))
                        primary_ref = _item_to_ref(p_code, p_item, role="整合採納")

                        if update_key in event_records:
                            rec = event_records[update_key]
                            _append_unique_ref(rec["supplemental_refs"], primary_ref)
                            for sr in supp_refs:
                                _append_unique_ref(rec["supplemental_refs"], sr)
                            rec["duplicates"] = list(rec["supplemental_refs"])
                            sources, source_links = _build_multi_source_fields(rec["primary"], rec["supplemental_refs"])
                            rec["sources"] = sources
                            rec["source_links"] = source_links
                            hot_meta = _extract_event_hot_meta([rec["primary"], *rec["supplemental_refs"]])
                            if hot_meta["google_hot_rank"]:
                                rec["google_hot_rank"] = hot_meta["google_hot_rank"]
                            if hot_meta["google_hot_score"]:
                                rec["google_hot_score"] = hot_meta["google_hot_score"]
                            if len(progress_summary) > len(rec.get("progress_summary") or ""):
                                rec["progress_summary"] = progress_summary
                                rec["digest"] = progress_summary
                        else:
                            sources, source_links = _build_multi_source_fields(primary_ref, supp_refs)
                            pub_summary = summarize_canonical_publishers([primary_ref, *supp_refs])
                            hot_meta = _extract_event_hot_meta([primary_ref, *supp_refs])
                            if not keywords:
                                keywords = [re.sub(r"^\d{4}_?", "", matched_fp).replace("_", " ").strip()]
                            event_records[update_key] = {
                                "fp": matched_fp,
                                "event_action": "append_update",
                                "target_fp": matched_fp,
                                "existing_article_meta": prev_meta,
                                "content_type": "edition",
                                "category": prev_meta.get("category") or entry.get("category") or "社會",
                                "tag": prev_meta.get("tag") or entry.get("tag") or "",
                                "title": prev_meta.get("title") or entry.get("title") or primary_ref["title"],
                                "digest": progress_summary or entry.get("digest") or primary_ref["summary"] or primary_ref["title"],
                                "progress_summary": progress_summary or entry.get("digest") or primary_ref["summary"],
                                "has_public_value": True,
                                "taiwan_relevant": taiwan_relevant,
                                "taiwan_link": taiwan_link,
                                "to_digest": False,
                                "to_edition": True,
                                "is_topic_candidate": True,
                                "promote_to_edition": True,
                                "google_hot_rank": hot_meta["google_hot_rank"],
                                "google_hot_score": hot_meta["google_hot_score"],
                                "google_hot_matched": hot_meta["google_hot_matched"],
                                "google_fallback": hot_meta["google_fallback"],
                                "unique_publishers": pub_summary["unique_publishers"],
                                "source_count": pub_summary["independent_source_count"],
                                "effective_source_count": pub_summary["effective_source_count"],
                                "candidate_weight": _compute_event_weight(
                                    has_public_value=True,
                                    dup_count=len(supp_refs),
                                    source_count=pub_summary["effective_source_count"],
                                    to_edition=True,
                                    google_hot_score=hot_meta["google_hot_score"],
                                ),
                                "search_keywords": keywords,
                                "primary": primary_ref,
                                "supplemental_refs": supp_refs,
                                "duplicates": list(supp_refs),
                                "sources": sources,
                                "source_links": source_links,
                                "related_links": [],
                                "search_comparison_notes": [],
                                "google_cross_angles": [],
                                "length_hint": "",
                            }
                            update_keys.append(update_key)
                            appended_updates += 1
                        continue

                    new_stage_fp = _make_distinct_stage_fp(raw_fp, matched_fp, batch_mmdd, known_fps)
                    known_fps.append(new_stage_fp)
                    new_fps.append(new_stage_fp)
                    new_stage_events += 1
                    added_events += 1

                    supp_refs = []
                    for code in rem_dups:
                        if code in id_map:
                            _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code], role="相關新聞"))
                    primary_ref = _item_to_ref(p_code, p_item, role="整合採納")
                    sources, source_links = _build_multi_source_fields(primary_ref, supp_refs)
                    pub_summary = summarize_canonical_publishers([primary_ref, *supp_refs])
                    hot_meta = _extract_event_hot_meta([primary_ref, *supp_refs])
                    title = entry.get("title") or primary_ref["title"]
                    digest_text = entry.get("digest") or progress_summary or primary_ref["summary"] or title
                    if not keywords:
                        keywords = [re.sub(r"^\d{4}_?", "", new_stage_fp).replace("_", " ").strip()]

                    stage_to_edition = bool(to_edition and taiwan_relevant is not False)
                    event_records[new_stage_fp] = {
                        "fp": new_stage_fp,
                        "event_action": "new_stage",
                        "previous_fp": matched_fp,
                        "previous_edition_meta": prev_meta,
                        "content_type": "edition" if stage_to_edition else "digest",
                        "category": entry.get("category") or prev_meta.get("category") or "社會",
                        "tag": entry.get("tag") or prev_meta.get("tag") or "",
                        "title": title,
                        "digest": digest_text,
                        "has_public_value": has_public_value,
                        "taiwan_relevant": taiwan_relevant,
                        "taiwan_link": taiwan_link,
                        "to_digest": True,
                        "to_edition": stage_to_edition,
                        "is_topic_candidate": is_topic_candidate if not stage_to_edition else True,
                        "promote_to_edition": stage_to_edition,
                        "google_hot_rank": hot_meta["google_hot_rank"],
                        "google_hot_score": hot_meta["google_hot_score"],
                        "google_hot_matched": hot_meta["google_hot_matched"],
                        "google_fallback": hot_meta["google_fallback"],
                        "unique_publishers": pub_summary["unique_publishers"],
                        "source_count": pub_summary["independent_source_count"],
                        "effective_source_count": pub_summary["effective_source_count"],
                        "candidate_weight": _compute_event_weight(
                            has_public_value=has_public_value,
                            dup_count=len(supp_refs),
                            source_count=pub_summary["effective_source_count"],
                            to_edition=stage_to_edition,
                            google_hot_score=hot_meta["google_hot_score"],
                        ),
                        "search_keywords": keywords,
                        "primary": primary_ref,
                        "supplemental_refs": supp_refs,
                        "duplicates": list(supp_refs),
                        "sources": sources,
                        "source_links": source_links,
                        "related_links": [],
                        "search_comparison_notes": [],
                        "google_cross_angles": [],
                        "length_hint": "",
                    }
                    known_fp_meta[new_stage_fp] = {
                        "fp": new_stage_fp,
                        "content_type": "edition" if stage_to_edition else "digest",
                        "title": title,
                    }
                    continue

                if not raw_fp or is_placeholder_fp(raw_fp):
                    continue
                p_code, primary_item, rem_dups = _resolve_batch_items_for_entry(primary_code, dup_codes, id_map)
                if not primary_item:
                    p_code, primary_item = _recover_batch_item_by_entry(entry, id_map, claimed_codes=batch_claimed_codes)
                if not primary_item:
                    invalid_match_dropped += 1
                    print(
                        f"[警告] 第 {idx} 批新事件缺少有效 primary_id 且無法對應候選（fp={raw_fp!r}, action={action!r}），已略過"
                    )
                    continue
                batch_claimed_codes.add(p_code)
                for code in rem_dups:
                    if code in id_map:
                        batch_claimed_codes.add(code)

                known_fps.append(raw_fp)
                new_fps.append(raw_fp)
                added_events += 1
                supp_refs = []
                for code in rem_dups:
                    if code in id_map:
                        _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code], role="相關新聞"))

                primary_ref = _item_to_ref(p_code, primary_item, role="整合採納")
                sources, source_links = _build_multi_source_fields(primary_ref, supp_refs)
                pub_summary = summarize_canonical_publishers([primary_ref, *supp_refs])
                hot_meta = _extract_event_hot_meta([primary_ref, *supp_refs])
                title = entry.get("title") or primary_ref["title"]
                digest_text = entry.get("digest") or primary_ref["summary"] or title
                if (to_edition or to_digest) and not keywords:
                    keywords = [re.sub(r"^\d{4}_?", "", raw_fp).replace("_", " ").strip()]

                event_records[raw_fp] = {
                    "fp": raw_fp,
                    "event_action": "new",
                    "content_type": "digest",
                    "category": entry.get("category") or "社會",
                    "tag": entry.get("tag") or "",
                    "title": title,
                    "digest": digest_text,
                    "has_public_value": has_public_value,
                    "taiwan_relevant": taiwan_relevant,
                    "taiwan_link": taiwan_link,
                    "to_digest": to_digest,
                    "to_edition": to_edition,
                    "is_topic_candidate": is_topic_candidate,
                    "promote_to_edition": to_edition,
                    "google_hot_rank": hot_meta["google_hot_rank"],
                    "google_hot_score": hot_meta["google_hot_score"],
                    "google_hot_matched": hot_meta["google_hot_matched"],
                    "google_fallback": hot_meta["google_fallback"],
                    "unique_publishers": pub_summary["unique_publishers"],
                    "source_count": pub_summary["independent_source_count"],
                    "effective_source_count": pub_summary["effective_source_count"],
                    "candidate_weight": _compute_event_weight(
                        has_public_value=has_public_value,
                        dup_count=len(supp_refs),
                        source_count=pub_summary["effective_source_count"],
                        to_edition=to_edition,
                        google_hot_score=hot_meta["google_hot_score"],
                    ),
                    "search_keywords": keywords,
                    "primary": primary_ref,
                    "supplemental_refs": supp_refs,
                    "duplicates": list(supp_refs),
                    "sources": sources,
                    "source_links": source_links,
                    "related_links": [],
                    "search_comparison_notes": [],
                    "google_cross_angles": [],
                    "length_hint": "",
                }
                known_fp_meta[raw_fp] = {
                    "fp": raw_fp,
                    "content_type": "edition" if to_edition else "digest",
                    "title": title,
                }

        print(
            f"[批次 {idx}/{len(batches)}] 狀態：{res.get('status')} | "
            f"新增事件：{added_events}（新階段：{new_stage_events}，累計 {len(new_fps)}）| "
            f"舊正刊補源追加：{appended_updates} | 命中既有指紋：{matched_history_or_existing}"
        )

    dedup_state = load_dedup_state(now_dt=now_taipei())
    new_fps, update_keys, secondary_dedup_report = resolve_secondary_dedup(
        event_records=event_records,
        new_fps=new_fps,
        update_keys=update_keys,
        history_fp_meta=inherited_fp_meta,
        dedup_state=dedup_state,
        client=client,
        now_dt=now_taipei(),
        max_retries=max_retries,
        enabled=True,
        persist_state=True,
    )
    sd_usage = secondary_dedup_report.get("usage") or {}
    for k in total_usage:
        total_usage[k] += int(sd_usage.get(k) or 0)
    skipped_digest_hits += int(secondary_dedup_report.get("skipped_duplicate_digest") or 0)

    events_before_gate = [event_records[k] for k in new_fps + update_keys]
    edition_gate_report = verify_edition_eligibility(
        events_before_gate,
        client=client,
        max_retries=max_retries,
        enabled=True,
        taiwan_only=False,
    )
    tg_usage = edition_gate_report.get("usage") or {}
    for k in total_usage:
        total_usage[k] += int(tg_usage.get(k) or 0)

    # 向下相容 taiwan_gate 統計視圖
    taiwan_gate_report = {
        "status": edition_gate_report.get("status", "ok"),
        "checked_count": edition_gate_report.get("checked_count", 0),
        "passed_count": edition_gate_report.get("passed_count", 0),
        "blocked_count": edition_gate_report.get("blocked_taiwan_count", edition_gate_report.get("blocked_count", 0)),
        "error_count": edition_gate_report.get("error_count", 0),
        "blocked_fps": list(edition_gate_report.get("taiwan_blocked_fps") or []),
        "models_used": list(edition_gate_report.get("models_used") or []),
        "usage": dict(tg_usage),
    }

    if apply_daily_budget:
        daily_counts = load_daily_content_counts(docs_dir=docs_dir, target_dt=run_dt or now_taipei())
        _, daily_budget_report = apply_daily_edition_budget(
            events_before_gate,
            existing_digest_count=int(daily_counts.get("digest_count") or 0),
            existing_edition_count=int(daily_counts.get("edition_count") or 0),
            target_date=str(daily_counts.get("date") or ""),
            count_source=str(daily_counts.get("source") or "local_json"),
        )
        print(
            f"[動態單日上限] 日期：{daily_budget_report['date']}｜"
            f"導讀 D：{daily_budget_report['existing_digest_count']}→{daily_budget_report['final_digest_count']}｜"
            f"正刊 E：{daily_budget_report['existing_edition_count']}→{daily_budget_report['final_edition_count']}"
            f"（1/3 參考：{daily_budget_report['soft_target']}、1/2 上限：{daily_budget_report['hard_cap']}、"
            f"區間：{daily_budget_report['current_zone']}）｜"
            f"錄取：特重大 {daily_budget_report['selected_critical_count']}（突破 {daily_budget_report['critical_breakthrough_count']}）、"
            f"常規 {daily_budget_report['selected_standard_count']}、後續追加不限次 {daily_budget_report['append_update_unlimited_count']}｜"
            f"配額降級：{daily_budget_report['selective_downgraded_count'] + daily_budget_report['cap_downgraded_count']}"
        )
    else:
        daily_budget_report = {"status": "skipped"}

    events_for_downstream = [
        event_records[k]
        for k in new_fps + update_keys
        if k in new_fps or bool(event_records[k].get("to_edition", event_records[k].get("promote_to_edition")))
    ]
    for ev in events_for_downstream:
        is_ed = bool(ev.get("to_edition", ev.get("promote_to_edition")))
        is_dg = bool(ev.get("to_digest", True))
        if is_ed or is_dg:
            _enrich_event_search(
                ev,
                is_edition=is_ed,
                enable_external_search=enable_external_search,
                enable_fulltext=enable_fulltext,
            )

    ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
    active_update_count = sum(
        1 for k in update_keys if bool(event_records[k].get("to_edition", event_records[k].get("promote_to_edition")))
    )
    edition_candidates_count = sum(
        1 for ev in events_for_downstream if ev.get("to_edition", ev.get("promote_to_edition"))
    )
    digest_new_count = sum(
        1 for k in new_fps if not event_records[k].get("to_edition", event_records[k].get("promote_to_edition"))
    )

    print(
        f"=== Scout 摘要完成｜成功批次：{ok_batches}/{len(batches)}｜"
        f"本輪新事件：{len(new_fps)}（正刊候選：{edition_candidates_count - active_update_count}、僅摘要：{digest_new_count}）｜"
        f"舊正刊追加：{active_update_count}｜統一閘門攔截：{edition_gate_report.get('blocked_count', 0)}"
        f"（台灣關聯：{edition_gate_report.get('blocked_taiwan_count', 0)}）｜"
        f"導讀略過：{skipped_digest_hits}｜無進展正刊略過：{skipped_edition_no_progress}｜"
        f"二次去重：同批合併 {secondary_dedup_report.get('merged_intra', 0)}、轉追加 {secondary_dedup_report.get('converted_append_update', 0)}、"
        f"導讀升級 {secondary_dedup_report.get('upgraded_digest', 0)}｜"
        f"無效比對剔除：{invalid_match_dropped}｜業配剔除：{total_ad_skipped}｜Tokens：{total_usage['total_tokens']} ==="
    )

    return {
        "phase": "stage1_scout_digest",
        "model": scout_label,
        "prompt_source": prompt_source,
        "hours": hours,
        "minutes": int(minutes) if (minutes is not None and minutes > 0) else max(1, int(hours * 60)),
        "threshold": threshold,
        "raw_count": len(collected.get("raw_items") or []),
        "already_published_count": collected.get("already_published_count", 0),
        "inherited_fp_count": len(inherited_fps),
        "filtered_out": int(collected.get("filtered_out") or 0) + int(strict_filter_stats.get("dropped_count") or 0),
        "strict_filter": strict_filter_stats,
        "deduped_count": collected.get("deduped_count", 0),
        "advertorial_skipped": total_ad_skipped,
        "skipped_digest_hits": skipped_digest_hits,
        "skipped_edition_no_progress": skipped_edition_no_progress,
        "invalid_match_dropped": invalid_match_dropped,
        "append_update_count": active_update_count,
        "secondary_dedup": secondary_dedup_report,
        "taiwan_gate": taiwan_gate_report,
        "edition_gate": edition_gate_report,
        "daily_budget": daily_budget_report,
        "candidate_count": len(raw_candidates),
        "strict_kept_count": len(strict_candidates),
        "pre_triage_kept_count": len(filtered_candidates),
        "pre_triage": pre_triage_report,
        "processed_batch_count": len(batch_results),
        "planned_batch_count": len(batches),
        "ok_batch_count": ok_batches,
        "failed_batch_count": len(batch_results) - ok_batches,
        "fp_count": len(new_fps),
        "fps": new_fps,
        "known_fps": known_fps,
        "edition_candidate_count": edition_candidates_count,
        "events": events_for_downstream,
        "total_usage": total_usage,
        "batches": batch_results,
    }


def apply_post_routing(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    正規化下游事件串列的來源清單、代表圖片與 `to_digest`/`to_edition`/議題候選權重旗標。

    輸入：
    - events: 第一階段輸出（或暫存檔載入）的事件字典串列。

    輸出：
    - 補齊 `sources`、`source_links`、`image` 與路由旗標後的事件串列。
    """
    routed: list[dict[str, Any]] = []
    for ev in events:
        if not isinstance(ev, dict):
            continue
        item = dict(ev)
        primary = item.get("primary") if isinstance(item.get("primary"), dict) else {}
        dups = item.get("duplicates") if isinstance(item.get("duplicates"), list) else []
        related_links = item.get("related_links") if isinstance(item.get("related_links"), list) else []

        sources: list[str] = []
        source_links: list[dict[str, str]] = []
        seen_links: set[str] = set()

        def _add_ref(ref: dict[str, Any], is_primary: bool = False) -> None:
            src = " ".join(str(ref.get("source") or "").split()).strip()
            title = compact_text(str(ref.get("title") or item.get("title") or ""), max_chars=90)
            url = str(ref.get("url") or ref.get("link") or "").strip()
            img = str(ref.get("image") or ref.get("image_url") or "").strip()
            if src and src not in sources:
                sources.append(src)
            dedup_key = url or f"{src}:{title}"
            if (url or title) and dedup_key not in seen_links:
                seen_links.add(dedup_key)
                role = "整合採納" if (is_primary or ref.get("role") == "整合採納") else "相關新聞"
                link_obj = {
                    "source": src,
                    "title": title,
                    "url": url,
                    "role": role,
                    "tag": role,
                }
                pub_id = str(ref.get("publisher_id") or extract_canonical_publisher(ref) or "").strip()
                if pub_id and is_known_publisher_id(pub_id):
                    link_obj["publisher_id"] = pub_id
                if img.startswith(("http://", "https://")):
                    link_obj["image"] = img
                source_links.append(link_obj)

        if primary:
            _add_ref(primary, is_primary=True)
        for d in dups:
            if isinstance(d, dict):
                _add_ref(d, is_primary=False)
        for rl in related_links:
            if isinstance(rl, dict):
                _add_ref(rl, is_primary=False)

        ev_url = str(item.get("url") or "").strip()
        if ev_url:
            _add_ref(
                {"source": item.get("source") or "", "title": item.get("title") or "", "url": ev_url, "image": item.get("image") or ""},
                is_primary=not bool(primary),
            )

        if not str(item.get("image") or "").strip():
            for sl in source_links:
                sl_img = str(sl.get("image") or "").strip()
                if sl_img.startswith(("http://", "https://")):
                    item["image"] = sl_img
                    item["image_source"] = str(sl.get("source") or "").strip()
                    item["image_link"] = str(sl.get("url") or "").strip()
                    break

        item["sources"] = sources
        item["source_links"] = source_links

        pub_refs: list[dict[str, Any] | str] = []
        if primary:
            pub_refs.append(primary)
        pub_refs.extend(d for d in dups if isinstance(d, dict))
        pub_refs.extend(rl for rl in related_links if isinstance(rl, dict))
        if not pub_refs and (item.get("source") or item.get("sources")):
            pub_refs.append(item)
            for s_name in sources:
                pub_refs.append(s_name)
        pub_summary = summarize_canonical_publishers(pub_refs)
        item["unique_publishers"] = pub_summary["unique_publishers"]
        item["source_count"] = pub_summary["independent_source_count"]
        item["effective_source_count"] = pub_summary["effective_source_count"]

        dup_count = len([d for d in dups if isinstance(d, dict)])
        event_action = str(item.get("event_action") or "new").strip().lower()
        tw_rel = item.get("taiwan_relevant")
        promoted = bool(item.get("to_edition", item.get("promote_to_edition")))
        has_public_value = bool(item.get("has_public_value", True))

        if tw_rel is False:
            promoted = False
            item["to_edition"] = False
            item["promote_to_edition"] = False
            if "to_digest" not in item:
                item["to_digest"] = event_action != "append_update"
        elif event_action == "append_update":
            item["to_digest"] = False
            item["to_edition"] = True
            item["promote_to_edition"] = True
            promoted = True
        else:
            if "to_digest" not in item:
                item["to_digest"] = True
            if "to_edition" not in item:
                item["to_edition"] = promoted
        if "is_topic_candidate" not in item:
            item["is_topic_candidate"] = has_public_value and (
                promoted or dup_count >= 1 or pub_summary["independent_source_count"] >= 2
            )

        hot_meta = _extract_event_hot_meta([item, primary, *dups])
        if hot_meta["google_hot_rank"] and not item.get("google_hot_rank"):
            item["google_hot_rank"] = hot_meta["google_hot_rank"]
        if hot_meta["google_hot_score"] and not item.get("google_hot_score"):
            item["google_hot_score"] = hot_meta["google_hot_score"]
        hot_score = float(item.get("google_hot_score") or 0.0)
        weight = _compute_event_weight(
            has_public_value=has_public_value,
            dup_count=dup_count,
            source_count=pub_summary["effective_source_count"],
            to_edition=promoted,
            google_hot_score=hot_score,
        )
        item["candidate_weight"] = weight
        routed.append(item)

    routed.sort(key=lambda ev: float(ev.get("candidate_weight") or 0.0), reverse=True)
    return routed
