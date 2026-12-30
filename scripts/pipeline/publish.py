"""
文章規範建檔、每日匯總發布、系統狀態統計、日誌落盤與測試環境清理模組。

職責：
- 組裝並寫入單篇導讀（digest）與正刊（edition）規範 JSON。
- 執行舊文 `append_update` 追加時間軸注記、補齊新來源並同步更新原日期的 `latest.json`。
- 合併當日 `editions/YY/MM/DD/latest.json` 與更新 `system_status.json`（含月配額與最近場次）。
- 寫入第一階段暫存預覽檔與每次執行的完整診斷日誌。
- 清理指定測試目錄（`docs/`、`output/`、`phenomena.json`）內的 `.json` 檔案。

邊界條件：
- 所有外部寫檔皆透由 `tool_storage` 執行；本模組專責前端與歸檔欄位規則。
- 若舊文追加目標檔案不存在或損毀則安全略過，不中斷整體發布。
"""
from __future__ import annotations

from datetime import datetime, timedelta
import hashlib
import json
from pathlib import Path
import re
from typing import Any

from pipeline.branch_sync import merge_edition_payloads, unpack_edition_payload
from pipeline.edition import DEFAULT_WRITER_MODEL, MAX_ARTICLE_CHARS
from pipeline.topic import merge_perspectives, normalize_perspectives
from tools.tool_ai import now_taipei, parse_iso_taipei
from tools.tool_comments import dedupe_comments_against, sanitize_community_comments
from tools.tool_filter import (
    clamp_compact_label,
    extract_canonical_publisher,
    get_publisher_display_name,
    is_known_publisher_id,
    summarize_canonical_publishers,
)
from tools.tool_firestore import (
    FIRESTORE_DOC_SAFE_LIMIT,
    chunk_text_for_firestore,
    get_firestore_client,
    get_storage_mode,
    is_firestore_configured,
)
from tools.tool_storage import (
    REPO_ROOT,
    clean_json_targets,
    load_json_dict,
    resolve_path,
    write_json_file,
)

MAX_EDITION_BODY_CHARS = MAX_ARTICLE_CHARS

RESET_SCAN_TARGETS: list[Path] = [
    REPO_ROOT / "docs",
    REPO_ROOT / "output",
    REPO_ROOT / "phenomena.json",
]


def sanitize_fp_filename(fp: str) -> str:
    """將事件指紋轉為安全檔名（`<fp>.json`）。"""
    cleaned = re.sub(r'[\\/:*?"<>|]+', "＿", (fp or "").strip())
    cleaned = re.sub(r"\s+", "_", cleaned).strip(" .")
    return f"{cleaned or 'unknown_fp'}.json"


def sanitize_slot_name(slot: str | None) -> str:
    """正規化批次執行標籤，留空時自動依台北現在時間生成 `run_HHMM`。"""
    cleaned = re.sub(r'[\\/:*?"<>|]+', "_", (slot or "").strip())
    cleaned = re.sub(r"\s+", "_", cleaned).strip(" .")
    return cleaned or now_taipei().strftime("run_%H%M")


def _resolve_dt_from_candidates(*raw_values: Any) -> datetime:
    for raw in raw_values:
        parsed = parse_iso_taipei(raw)
        if parsed is not None:
            return parsed
    return now_taipei()


def _normalize_source_role(raw_tag: Any, is_primary: bool = False, is_adopted: bool = False) -> str:
    if is_primary or is_adopted:
        return "整合採納"
    s = str(raw_tag or "").strip()
    return s if s in {"整合採納", "相關新聞"} else "相關新聞"


def extract_valid_sources(
    item: dict[str, Any],
    art: dict[str, Any] | None = None,
    adopted_urls: set[str] | None = None,
) -> list[dict[str, str]]:
    """
    彙整並去重事件內所有具合法 HTTP(S) 連結的來源，並標註「整合採納」或「相關新聞」。

    輸入：
    - item: 事件或文章產物字典。
    - art: 可選內層文章字典。
    - adopted_urls: 由模型 `used_ref_ids` 對應出的已採納連結集合。

    輸出：
    - 去重後的來源物件串列（保留 `image` 外連圖欄位若存在）。
    """
    art = art or {}
    adopted_set = {u.rstrip("/").lower() for u in (adopted_urls or set()) if str(u or "").strip()}
    candidates: list[tuple[str, Any, bool]] = []
    primary = (
        item.get("primary")
        or item.get("primary_source")
        or art.get("primary")
        or art.get("primary_source")
    )
    if primary:
        candidates.append(("整合採納", primary, True))

    for default_role, key in (
        ("相關新聞", "supplemental_refs"),
        ("相關新聞", "duplicates"),
        ("相關新聞", "related_links"),
        ("相關新聞", "related_coverage"),
        ("相關新聞", "source_links"),
        ("相關新聞", "sources"),
    ):
        for owner in (item, art):
            arr = owner.get(key)
            if isinstance(arr, list):
                for entry in arr:
                    candidates.append((default_role, entry, False))
            elif key == "sources" and isinstance(arr, dict):
                adopted_grp = arr.get("adopted")
                if isinstance(adopted_grp, list):
                    for idx, entry in enumerate(adopted_grp):
                        candidates.append(("整合採納", entry, idx == 0 and not primary))
                related_grp = arr.get("related")
                if isinstance(related_grp, list):
                    for entry in related_grp:
                        candidates.append(("相關新聞", entry, False))

    seen_urls: set[str] = set()
    valid: list[dict[str, str]] = []
    for default_role, entry, is_primary in candidates:
        if not isinstance(entry, dict):
            continue
        raw_url = str(entry.get("url") or entry.get("link") or entry.get("href") or "").strip()
        if not raw_url.startswith(("http://", "https://")):
            continue
        norm_key = raw_url.rstrip("/").lower()
        if norm_key in seen_urls:
            continue
        seen_urls.add(norm_key)
        entry_role = entry.get("role") or entry.get("tag") or default_role
        role = _normalize_source_role(
            entry_role,
            is_primary=is_primary,
            is_adopted=(norm_key in adopted_set),
        )
        pub_id = str(entry.get("publisher_id") or entry.get("pid") or extract_canonical_publisher(entry) or "").strip()
        raw_src = str(entry.get("source") or entry.get("publisher") or "").strip()
        if not raw_src:
            raw_src = get_publisher_display_name(pub_id, fallback="來源") if pub_id else "來源"
        src_obj = {
            "role": role,
            "tag": role,
            "source": raw_src,
            "title": str(entry.get("title") or entry.get("headline") or raw_url).strip(),
            "url": raw_url,
            "published_at": str(entry.get("published_at") or "").strip(),
        }
        if pub_id and is_known_publisher_id(pub_id):
            src_obj["publisher_id"] = pub_id
        img_url = str(entry.get("image") or entry.get("image_url") or "").strip()
        if img_url.startswith(("http://", "https://")):
            src_obj["image"] = img_url
        valid.append(src_obj)
    return valid


def _resolve_canonical_image(
    item: dict[str, Any],
    art: dict[str, Any] | None = None,
    valid_sources: list[dict[str, str]] | None = None,
) -> str:
    art = art or {}
    for cand in (
        item.get("image"),
        item.get("image_url"),
        art.get("image"),
        art.get("image_url"),
        (item.get("primary") or {}).get("image") if isinstance(item.get("primary"), dict) else "",
        (item.get("primary_source") or {}).get("image") if isinstance(item.get("primary_source"), dict) else "",
    ):
        u = str(cand or "").strip()
        if u.startswith(("http://", "https://")):
            return u
    for src in (valid_sources or []) + list(item.get("related_links") or []) + list(item.get("supplemental_refs") or []):
        if isinstance(src, dict):
            u = str(src.get("image") or src.get("image_url") or "").strip()
            if u.startswith(("http://", "https://")):
                return u
    return ""


def _collect_source_names(valid_sources: list[dict[str, str]], item: dict[str, Any]) -> list[str]:
    names: list[str] = []
    for src_obj in valid_sources:
        s = " ".join(str(src_obj.get("source") or "").split()).strip()
        if s and s not in names:
            names.append(s)
    raw_sources = item.get("sources")
    if isinstance(raw_sources, list):
        for raw_s in raw_sources:
            if isinstance(raw_s, str):
                s = " ".join(raw_s.split()).strip()
                if s and s not in names:
                    names.append(s)
    return names


def _collect_publisher_ids(valid_sources: list[dict[str, str]], item: dict[str, Any]) -> list[str]:
    ids: list[str] = []
    for src_obj in valid_sources:
        pid = str(src_obj.get("publisher_id") or extract_canonical_publisher(src_obj) or "").strip()
        if pid and is_known_publisher_id(pid) and pid not in ids:
            ids.append(pid)
    for key in ("publisher_ids", "unique_publishers"):
        for raw_pid in item.get(key) or []:
            pid = str(raw_pid or "").strip().lower()
            if pid and is_known_publisher_id(pid) and pid not in ids:
                ids.append(pid)
    return ids


def _enrich_primary_source(primary: Any) -> Any:
    if not isinstance(primary, dict) or not primary:
        return primary
    out = dict(primary)
    pid = str(out.get("publisher_id") or extract_canonical_publisher(out) or "").strip()
    if pid and is_known_publisher_id(pid):
        out["publisher_id"] = pid
    return out


def _normalize_side(side_obj: Any, fallback_label: str) -> dict[str, Any]:
    d = side_obj if isinstance(side_obj, dict) else {}
    raw_points = d.get("points") if isinstance(d.get("points"), list) else []
    points = [str(p).strip() for p in raw_points if str(p).strip()]
    label = str(d.get("label") or "").strip()
    if not points and not label:
        return {"label": "", "points": []}
    return {"label": label or fallback_label, "points": points}


def compute_article_importance_score(doc: dict[str, Any]) -> float:
    """
    計算文章的後端基礎重要性權重（0–80 分，不含前端即時議題加權）。

    輸入：
    - doc: 規範文章或前端卡片字典。

    輸出：
    - 綜合媒體來源廣度、聚類報導熱度、跨輪追蹤延續性與多方視角深度的分數。
    """
    raw_sources = doc.get("sources")
    grouped_related_count = 0
    if isinstance(raw_sources, dict):
        valid_sources = [
            s
            for grp in (raw_sources.get("adopted") or [], raw_sources.get("related") or [])
            for s in grp
            if isinstance(s, dict)
        ]
        grouped_related_count = len([s for s in (raw_sources.get("related") or []) if isinstance(s, dict)])
    else:
        valid_sources = [s for s in (raw_sources or []) if isinstance(s, dict)]
    source_names = [str(x).strip() for x in (doc.get("source_names") or []) if str(x).strip()]
    pub_inputs: list[dict[str, Any] | str] = list(valid_sources)
    if not pub_inputs:
        pub_inputs.extend(source_names)
    pub_summary = summarize_canonical_publishers(pub_inputs)
    outlet_count = int(pub_summary["independent_source_count"])
    if outlet_count == 0 and (valid_sources or source_names):
        outlet_count = 1
    outlet_score = min(28, max(0, outlet_count - 1) * 6 + (4 if outlet_count >= 1 else 0))

    raw_supps = [s for s in (doc.get("supplemental_refs") or []) if isinstance(s, dict)]
    supp_count = len(raw_supps) if raw_supps else grouped_related_count
    link_count = len(valid_sources)
    corroboration_score = min(20, supp_count * 4 + max(0, link_count - 1) * 2)

    updates_count = len([u for u in (doc.get("updates") or []) if isinstance(u, dict)])
    has_prev_stage = isinstance(doc.get("previous_edition"), dict) and bool(doc["previous_edition"].get("fp"))
    needs_followup = bool(doc.get("needs_followup", False))
    continuity_score = min(20, updates_count * 6 + (8 if has_prev_stage else 0) + (2 if needs_followup else 0))

    persp_list = normalize_perspectives(doc.get("perspectives"), max_items=0, max_point_chars=240)
    actor_count = sum(1 for item in persp_list if str(item.get("actor") or "").strip() and item.get("points"))
    total_points = sum(len(item.get("points") or []) for item in persp_list)
    dual_perspectives = actor_count >= 2 or len([item for item in persp_list if item.get("points")]) >= 2
    body_chars = len(str(doc.get("background") or "").strip())
    depth_score = (6 if dual_perspectives else 0) + (3 if total_points >= 4 else 0) + (3 if body_chars >= 420 else 0)

    hot_score = float(doc.get("google_hot_score") or 0.0)
    google_hot_bonus = min(14.0, round(hot_score * 0.7, 1)) if hot_score > 0 else 0.0

    return round(float(outlet_score + corroboration_score + continuity_score + depth_score + google_hot_bonus), 1)


def _build_digest_canonical(
    ev: dict[str, Any],
    fp: str,
    run_label: str,
    base_dt: datetime,
    art_dt: datetime,
    article_rel_path: str,
) -> dict[str, Any]:
    primary = _enrich_primary_source(ev.get("primary") or {})
    title = str(ev.get("title") or primary.get("title") or "未命名摘要").strip()
    digest_text = str(ev.get("digest") or primary.get("summary") or title).strip()
    published_at = str(primary.get("published_at") or art_dt.isoformat()).strip()
    valid_sources = extract_valid_sources(ev)
    source_names = _collect_source_names(valid_sources, ev)
    publisher_ids = _collect_publisher_ids(valid_sources, ev)
    related_links = [x for x in valid_sources if x.get("role") == "相關新聞"][:4]
    image_url = _resolve_canonical_image(ev, valid_sources=valid_sources)

    canonical = {
        "fp": fp,
        "content_type": "digest",
        "slot": run_label,
        "generated_at": base_dt.isoformat(timespec="seconds"),
        "title": title,
        "category": str(ev.get("category") or "社會").strip(),
        "tag": clamp_compact_label(ev.get("tag"), max_chars=4),
        "published_at": published_at,
        "background": digest_text,
        "perspectives": [],
        "notice": "",
        "needs_followup": bool(ev.get("to_edition", ev.get("promote_to_edition", False))),
        "sources": valid_sources,
        "source_names": source_names,
        "publisher_ids": publisher_ids,
        "related_links": related_links,
        "article_file": article_rel_path,
        "primary_source": primary,
        "supplemental_refs": ev.get("supplemental_refs") or [],
    }
    if ev.get("merged_from_fps"):
        canonical["merged_from_fps"] = list(dict.fromkeys(str(x).strip() for x in ev["merged_from_fps"] if str(x).strip()))
    if image_url:
        canonical["image"] = image_url
    if int(ev.get("google_hot_rank") or 0) > 0:
        canonical["google_hot_rank"] = int(ev["google_hot_rank"])
    if float(ev.get("google_hot_score") or 0.0) > 0:
        canonical["google_hot_score"] = round(float(ev["google_hot_score"]), 2)
    if ev.get("google_hot_matched"):
        canonical["google_hot_matched"] = True
    if ev.get("google_fallback"):
        canonical["google_fallback"] = True
    for _mk in ("edition_tier", "edition_score", "single_source_exception", "edition_blocked_reason", "edition_budget_zone"):
        if _mk in ev and ev[_mk] not in (None, ""):
            canonical[_mk] = ev[_mk]
    canonical["importance_score"] = compute_article_importance_score(canonical)
    return canonical


def _build_edition_canonical(
    item: dict[str, Any],
    fp: str,
    run_label: str,
    base_dt: datetime,
    art_dt: datetime,
    article_rel_path: str,
) -> dict[str, Any]:
    art = item.get("article") if isinstance(item.get("article"), dict) else {}
    primary = _enrich_primary_source(item.get("primary") or item.get("primary_source") or {})

    title = str(art.get("title") or item.get("title") or "未命名正刊報導").strip() or "未命名正刊報導"
    published_at = str(
        art.get("published_at") or primary.get("published_at") or item.get("published_at") or art_dt.isoformat()
    ).strip()
    adopted_urls: set[str] = set()
    for src_link in item.get("source_links") or []:
        if isinstance(src_link, dict) and src_link.get("role") == "整合採納" and src_link.get("url"):
            adopted_urls.add(str(src_link["url"]).strip())

    valid_sources = extract_valid_sources(item, art, adopted_urls=adopted_urls)
    source_names = _collect_source_names(valid_sources, item)
    publisher_ids = _collect_publisher_ids(valid_sources, item)
    related_links = [x for x in valid_sources if x.get("role") == "相關新聞"]

    resolved_category = str(item.get("category") or art.get("category") or "社會").strip()
    resolved_tag = clamp_compact_label(item.get("tag") or art.get("tag"), max_chars=4)
    bg_text = str(art.get("background") or "").strip()[:MAX_EDITION_BODY_CHARS]
    image_url = _resolve_canonical_image(item, art=art, valid_sources=valid_sources)

    canonical: dict[str, Any] = {
        "fp": fp,
        "content_type": "edition",
        "slot": run_label,
        "generated_at": base_dt.isoformat(timespec="seconds"),
        "title": title,
        "category": resolved_category,
        "tag": resolved_tag,
        "published_at": published_at,
        "background": bg_text,
        "perspectives": normalize_perspectives(art.get("perspectives"), max_items=8, max_point_chars=240),
        "notice": str(art.get("notice") or "").strip(),
        "needs_followup": bool(art.get("needs_followup", False)),
        "sources": valid_sources,
        "source_names": source_names,
        "publisher_ids": publisher_ids,
        "related_links": related_links,
        "article_file": article_rel_path,
        "primary_source": primary,
        "supplemental_refs": item.get("supplemental_refs") or [],
        "related_coverage": item.get("related_coverage") or related_links,
    }
    merged_from = list(dict.fromkeys(str(x).strip() for x in (item.get("merged_from_fps") or art.get("merged_from_fps") or []) if str(x).strip()))
    if merged_from:
        canonical["merged_from_fps"] = merged_from
    if image_url:
        canonical["image"] = image_url
    if isinstance(item.get("previous_edition"), dict) and item["previous_edition"].get("fp"):
        canonical["previous_edition"] = item["previous_edition"]
    if int(item.get("google_hot_rank") or 0) > 0:
        canonical["google_hot_rank"] = int(item["google_hot_rank"])
    if float(item.get("google_hot_score") or 0.0) > 0:
        canonical["google_hot_score"] = round(float(item["google_hot_score"]), 2)
    if item.get("google_hot_matched"):
        canonical["google_hot_matched"] = True
    if item.get("google_fallback"):
        canonical["google_fallback"] = True
    for _mk in ("edition_tier", "edition_score", "edition_rubric", "edition_reason", "single_source_exception", "edition_breakthrough", "edition_budget_zone"):
        if _mk in item and item[_mk] not in (None, ""):
            canonical[_mk] = item[_mk]
    community_comments = sanitize_community_comments(item.get("community_comments"))
    if community_comments:
        canonical["community_comments"] = community_comments
    followup_comments = sanitize_community_comments(
        dedupe_comments_against(item.get("followup_comments"), community_comments)
    )
    if followup_comments:
        canonical["followup_comments"] = followup_comments
    canonical["importance_score"] = compute_article_importance_score(canonical)
    return canonical


def _to_frontend_card(canonical: dict[str, Any]) -> dict[str, Any]:
    card: dict[str, Any] = {
        "fp": str(canonical.get("fp") or ""),
        "content_type": str(canonical.get("content_type") or "digest"),
        "title": str(canonical.get("title") or ""),
        "category": str(canonical.get("category") or "社會"),
        "tag": canonical.get("tag", ""),
        "published_at": str(canonical.get("published_at") or ""),
        "background": str(canonical.get("background") or ""),
        "perspectives": normalize_perspectives(canonical.get("perspectives"), max_items=8, max_point_chars=240),
        "notice": canonical.get("notice", ""),
        "needs_followup": bool(canonical.get("needs_followup", False)),
        "sources": canonical.get("sources") or [],
        "source_names": canonical.get("source_names", []),
        "publisher_ids": canonical.get("publisher_ids") or _collect_publisher_ids(
            [s for s in (canonical.get("sources") or []) if isinstance(s, dict)],
            canonical,
        ),
        "related_links": canonical.get("related_links", []),
        "article_file": str(canonical.get("article_file") or ""),
        "importance_score": canonical.get("importance_score", compute_article_importance_score(canonical)),
        "inline_detail": bool(
            str(canonical.get("background") or "").strip()
            or (isinstance(canonical.get("perspectives"), list) and len(canonical["perspectives"]) > 0)
        ),
    }
    if canonical.get("image"):
        card["image"] = canonical["image"]
    if isinstance(canonical.get("merged_from_fps"), list) and canonical["merged_from_fps"]:
        card["merged_from_fps"] = list(canonical["merged_from_fps"])
    if int(canonical.get("google_hot_rank") or 0) > 0:
        card["google_hot_rank"] = int(canonical["google_hot_rank"])
    if float(canonical.get("google_hot_score") or 0.0) > 0:
        card["google_hot_score"] = float(canonical["google_hot_score"])
    if isinstance(canonical.get("previous_edition"), dict):
        card["previous_edition"] = canonical["previous_edition"]
    if isinstance(canonical.get("updates"), list) and canonical["updates"]:
        card["updates"] = canonical["updates"]
    community_comments = sanitize_community_comments(canonical.get("community_comments"))
    if community_comments:
        card["community_comments"] = community_comments
    followup_comments = sanitize_community_comments(
        dedupe_comments_against(canonical.get("followup_comments"), community_comments)
    )
    if followup_comments:
        card["followup_comments"] = followup_comments
    if canonical.get("updated_at"):
        card["updated_at"] = canonical["updated_at"]
    return card


def _merge_daily_feed(
    feed_path: Path,
    yymmdd: str,
    run_label: str,
    base_dt: datetime,
    new_cards: list[dict[str, Any]],
) -> int:
    loaded = load_json_dict(feed_path)
    merged = merge_edition_payloads(
        loaded,
        {
            "date": yymmdd,
            "updated_at": base_dt.isoformat(timespec="seconds"),
            "articles": new_cards,
        },
        yymmdd=yymmdd,
        keep_digest=True,
    )
    write_json_file(feed_path, merged)
    return len(merged.get("editions") or []) + len(merged.get("digests") or [])


def _trim_dict_for_firestore(payload: dict[str, Any], max_bytes: int = FIRESTORE_DOC_SAFE_LIMIT) -> dict[str, Any]:
    raw_bytes = len(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    if raw_bytes <= max_bytes:
        return payload
    trimmed = dict(payload)
    if isinstance(trimmed.get("supplemental_refs"), list):
        trimmed["supplemental_refs"] = [
            {k: v for k, v in ref.items() if k != "summary"} if isinstance(ref, dict) else ref
            for ref in trimmed["supplemental_refs"][:5]
        ]
    if isinstance(trimmed.get("collection_log"), dict):
        col = dict(trimmed["collection_log"])
        if isinstance(col.get("google_hot_ranking"), list) and len(col["google_hot_ranking"]) > 20:
            col["google_hot_ranking"] = col["google_hot_ranking"][:20]
        trimmed["collection_log"] = col
    raw_bytes = len(json.dumps(trimmed, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    if raw_bytes <= max_bytes:
        return trimmed
    if isinstance(trimmed.get("collection_log"), dict):
        col = dict(trimmed["collection_log"])
        col["google_hot_ranking"] = []
        trimmed["collection_log"] = col
    return trimmed


def article_to_firestore_doc(canonical: dict[str, Any], synced_to_github: str = "0") -> dict[str, Any]:
    """將文章規範字典轉為 Firestore `articles` 文件，嚴格依 `published_at` 計算 `YY/MM/DD` 日期。"""
    art_dt = _resolve_dt_from_candidates(canonical.get("published_at"), canonical.get("generated_at"))
    art_yymmdd = art_dt.strftime("%y/%m/%d")
    fp = str(canonical.get("fp") or "").strip()
    doc = dict(canonical)
    doc["fp"] = fp
    doc["date"] = art_yymmdd
    doc["content_type"] = str(canonical.get("content_type") or "digest").strip()
    doc["published_at"] = str(canonical.get("published_at") or "").strip()
    doc["updated_at"] = str(canonical.get("updated_at") or canonical.get("generated_at") or "").strip()
    doc["title"] = str(canonical.get("title") or "").strip()
    doc["category"] = str(canonical.get("category") or "社會").strip()
    doc["tag"] = str(canonical.get("tag") or "").strip()
    doc["synced_to_github"] = str(synced_to_github)
    return _trim_dict_for_firestore(doc)


def load_articles_map_from_firestore() -> dict[str, dict[str, Any]]:
    """從 Firestore `articles` 集合讀取全部文章並回傳 `{fp: canonical_doc}` 字典。"""
    if not is_firestore_configured(require_write=False):
        return {}
    client = get_firestore_client(require_write=False)
    docs = client.list_collection_docs("articles")
    out: dict[str, dict[str, Any]] = {}
    for raw_doc in docs:
        if not isinstance(raw_doc, dict):
            continue
        doc = {k: v for k, v in raw_doc.items() if k != "_doc_id"}
        fp = str(doc.get("fp") or "").strip()
        if not fp:
            continue
        doc.setdefault("fp", fp)
        out[fp] = doc
    return out


def _load_existing_system_status(docs_root: Path) -> dict[str, Any]:
    status_path = docs_root / "system_status.json"
    if is_firestore_configured(require_write=False):
        try:
            client = get_firestore_client(require_write=False)
            doc = client.get_document("system_status", "main")
            if isinstance(doc, dict) and doc:
                return {k: v for k, v in doc.items() if k != "_doc_id"}
        except Exception as exc:
            print(f"[警告] 自 Firestore 讀取 system_status 失敗，改讀本地種子：{exc}")
    return load_json_dict(status_path)


def _update_system_status(
    docs_root: Path,
    edition_rel_path: str,
    yymmdd: str,
    run_label: str,
    writer_model: str,
    digest_count: int,
    edition_count: int,
    total_usage: dict[str, int],
    run_dt: datetime,
    daily_reset_hour: int = 0,
    use_firestore: bool = False,
) -> str:
    status_path = docs_root / "system_status.json"
    existing = _load_existing_system_status(docs_root)

    now_iso = run_dt.isoformat(timespec="seconds")
    run_tokens = int((total_usage or {}).get("total_tokens") or 0)

    reset_hour = min(23, max(0, int(daily_reset_hour or 0)))
    shifted_dt = run_dt
    if shifted_dt.hour < reset_hour:
        shifted_dt = shifted_dt - timedelta(days=1)
    cycle_yymmdd = shifted_dt.strftime("%y/%m/%d")
    cycle_ym = shifted_dt.strftime("%y/%m")

    entry = {
        "date": yymmdd,
        "cycle_date": cycle_yymmdd,
        "slot": run_label,
        "generated_at": now_iso,
        "article_count": digest_count + edition_count,
        "digest_count": digest_count,
        "edition_count": edition_count,
        "total_tokens": run_tokens,
        "edition_file": edition_rel_path,
    }

    raw_slot_usage = existing.get("slot_usage") if isinstance(existing.get("slot_usage"), dict) else {}
    slot_usage: dict[str, dict[str, int]] = {}
    for d_k, s_map in raw_slot_usage.items():
        dk = str(d_k or "").strip()
        if dk and isinstance(s_map, dict):
            cleaned_slots = {str(sk): int(sv or 0) for sk, sv in s_map.items() if str(sk).strip() and int(sv or 0) > 0}
            if cleaned_slots:
                slot_usage[dk] = cleaned_slots

    prev_same_run = next(
        (
            x
            for x in (existing.get("recent_editions") or [])
            if isinstance(x, dict)
            and str(x.get("date") or "").strip() == yymmdd
            and str(x.get("slot") or "").strip() == run_label
        ),
        None,
    )
    prev_run_edition_count = int((prev_same_run or {}).get("edition_count") or 0)
    prev_slot_tokens = int((slot_usage.get(cycle_yymmdd) or {}).get(run_label) or 0)
    prev_run_tokens = prev_slot_tokens if prev_slot_tokens > 0 else int((prev_same_run or {}).get("total_tokens") or 0)
    prev_run_cycle_date = (
        cycle_yymmdd
        if prev_slot_tokens > 0
        else str((prev_same_run or {}).get("cycle_date") or (prev_same_run or {}).get("date") or "").strip()
    )
    prev_run_ym = prev_run_cycle_date[:5]

    cleaned_runs: list[dict[str, Any]] = []
    for raw_item in existing.get("recent_editions") or []:
        if not isinstance(raw_item, dict):
            continue
        item_date = str(raw_item.get("date") or "").strip()
        item_slot = str(raw_item.get("slot") or "").strip()
        if item_date == yymmdd and item_slot == run_label:
            continue
        cleaned_runs.append({
            "date": item_date,
            "cycle_date": str(raw_item.get("cycle_date") or item_date).strip(),
            "slot": item_slot,
            "generated_at": str(raw_item.get("generated_at") or "").strip(),
            "article_count": int(raw_item.get("article_count") or 0),
            "digest_count": int(raw_item.get("digest_count") or 0),
            "edition_count": int(raw_item.get("edition_count") or 0),
            "total_tokens": int(raw_item.get("total_tokens") or 0),
            "edition_file": str(raw_item.get("edition_file") or "").strip(),
        })

    history_runs = [entry, *cleaned_runs][:36]

    rebuilt_prev_total = sum(int(x.get("edition_count") or 0) for x in cleaned_runs)
    base_prev_total = max(
        rebuilt_prev_total,
        int(existing.get("edition_total_count") or 0) - prev_run_edition_count,
    )
    edition_total_count = max(0, base_prev_total) + int(edition_count)

    monthly_usage: dict[str, int] = {
        str(k): int(v or 0)
        for k, v in (existing.get("monthly_usage") or {}).items()
        if str(k).strip()
    }
    if prev_run_ym and prev_run_ym in monthly_usage:
        monthly_usage[prev_run_ym] = max(0, monthly_usage[prev_run_ym] - prev_run_tokens)
    monthly_usage[cycle_ym] = int(monthly_usage.get(cycle_ym) or 0) + run_tokens

    daily_usage: dict[str, int] = {
        str(k): int(v or 0)
        for k, v in (existing.get("daily_usage") or {}).items()
        if str(k).strip() and int(v or 0) > 0
    }
    if not daily_usage:
        for raw_item in existing.get("recent_editions") or []:
            if not isinstance(raw_item, dict):
                continue
            item_cd = str(raw_item.get("cycle_date") or raw_item.get("date") or "").strip()
            item_tok = int(raw_item.get("total_tokens") or 0)
            if item_cd and item_tok > 0:
                daily_usage[item_cd] = int(daily_usage.get(item_cd) or 0) + item_tok
    if prev_run_cycle_date and prev_run_cycle_date in daily_usage:
        daily_usage[prev_run_cycle_date] = max(0, daily_usage[prev_run_cycle_date] - prev_run_tokens)
    daily_usage[cycle_yymmdd] = int(daily_usage.get(cycle_yymmdd) or 0) + run_tokens
    daily_usage = {
        k: daily_usage[k]
        for k in sorted(daily_usage.keys(), reverse=True)[:45]
        if int(daily_usage[k] or 0) > 0
    }

    if run_tokens > 0:
        slot_usage.setdefault(cycle_yymmdd, {})[run_label] = run_tokens
    elif cycle_yymmdd in slot_usage and run_label in slot_usage[cycle_yymmdd]:
        slot_usage[cycle_yymmdd].pop(run_label, None)
    slot_usage = {
        k: slot_usage[k]
        for k in sorted(slot_usage.keys(), reverse=True)[:2]
        if slot_usage[k]
    }

    status_payload: dict[str, Any] = {
        "updated_at": now_iso,
        "daily_reset_hour": reset_hour,
        "writer_model": writer_model,
        "latest_edition": entry,
        "latest_article_count": digest_count + edition_count,
        "edition_total_count": edition_total_count,
        "digest_count": digest_count,
        "edition_count": edition_count,
        "total_usage": total_usage or {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        "daily_usage": daily_usage,
        "monthly_usage": monthly_usage,
        "slot_usage": slot_usage,
        "recent_editions": history_runs,
    }
    if isinstance(existing.get("storage"), dict) and existing["storage"]:
        status_payload["storage"] = dict(existing["storage"])
    else:
        status_payload["storage"] = {
            "mode": "firestore" if use_firestore else get_storage_mode(),
        }
    if existing.get("last_github_sync_at"):
        status_payload["last_github_sync_at"] = existing["last_github_sync_at"]
    if existing.get("ai_summary_24h"):
        status_payload["ai_summary_24h"] = existing["ai_summary_24h"]

    if use_firestore:
        client = get_firestore_client(require_write=True)
        client.upsert_documents("system_status", [("main", status_payload)])
        return "firestore://system_status/main"

    write_json_file(status_path, status_payload)
    return f"./{status_path.relative_to(docs_root.parent).as_posix()}"


def record_supplemental_usage(
    docs_dir: str,
    slot: str,
    run_dt: datetime,
    extra_usage: dict[str, int] | None,
    daily_reset_hour: int = 0,
) -> dict[str, int]:
    """
    在 `publish_outputs()` 完成之後補記議題追蹤（topic）與 24 小時摘要（summary_24h）之 Token 用量，
    確保 `total_usage`、`daily_usage`、`monthly_usage`、`slot_usage` 與對應批次紀錄皆涵蓋完整消耗。
    """
    u = extra_usage if isinstance(extra_usage, dict) else {}
    add_prompt = max(0, int(u.get("prompt_tokens") or 0))
    add_cand = max(0, int(u.get("candidates_tokens") or 0))
    add_thoughts = max(0, int(u.get("thoughts_tokens") or 0))
    add_total = max(int(u.get("total_tokens") or 0), add_prompt + add_cand + add_thoughts)
    if add_total <= 0:
        return {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

    use_firestore = get_storage_mode() == "firestore" or is_firestore_configured(require_write=True)
    docs_root = resolve_path(docs_dir)
    status_path = docs_root / "system_status.json"
    existing = _load_existing_system_status(docs_root)
    if not isinstance(existing, dict):
        existing = {}

    yymmdd = run_dt.strftime("%y/%m/%d")
    run_label = sanitize_slot_name(slot)
    reset_hour = min(23, max(0, int(daily_reset_hour or existing.get("daily_reset_hour") or 0)))
    shifted_dt = run_dt
    if shifted_dt.hour < reset_hour:
        shifted_dt = shifted_dt - timedelta(days=1)
    cycle_yymmdd = shifted_dt.strftime("%y/%m/%d")
    cycle_ym = shifted_dt.strftime("%y/%m")

    tu = dict(existing.get("total_usage") or {}) if isinstance(existing.get("total_usage"), dict) else {}
    tu["prompt_tokens"] = int(tu.get("prompt_tokens") or 0) + add_prompt
    tu["candidates_tokens"] = int(tu.get("candidates_tokens") or 0) + add_cand
    if add_thoughts > 0 or int(tu.get("thoughts_tokens") or 0) > 0:
        tu["thoughts_tokens"] = int(tu.get("thoughts_tokens") or 0) + add_thoughts
    tu["total_tokens"] = int(tu.get("total_tokens") or 0) + add_total
    existing["total_usage"] = tu

    daily_usage = {
        str(k): int(v or 0)
        for k, v in (existing.get("daily_usage") or {}).items()
        if str(k).strip() and int(v or 0) > 0
    }
    daily_usage[cycle_yymmdd] = int(daily_usage.get(cycle_yymmdd) or 0) + add_total
    existing["daily_usage"] = {
        k: daily_usage[k]
        for k in sorted(daily_usage.keys(), reverse=True)[:45]
        if int(daily_usage[k] or 0) > 0
    }

    monthly_usage = {
        str(k): int(v or 0)
        for k, v in (existing.get("monthly_usage") or {}).items()
        if str(k).strip() and int(v or 0) > 0
    }
    monthly_usage[cycle_ym] = int(monthly_usage.get(cycle_ym) or 0) + add_total
    existing["monthly_usage"] = monthly_usage

    slot_usage: dict[str, dict[str, int]] = {}
    raw_su = existing.get("slot_usage") if isinstance(existing.get("slot_usage"), dict) else {}
    for dk, smap in raw_su.items():
        d_key = str(dk or "").strip()
        if d_key and isinstance(smap, dict):
            cs = {str(sk): int(sv or 0) for sk, sv in smap.items() if str(sk).strip() and int(sv or 0) > 0}
            if cs:
                slot_usage[d_key] = cs
    slot_usage.setdefault(cycle_yymmdd, {})[run_label] = int(slot_usage.get(cycle_yymmdd, {}).get(run_label) or 0) + add_total
    existing["slot_usage"] = {
        k: slot_usage[k]
        for k in sorted(slot_usage.keys(), reverse=True)[:2]
        if slot_usage[k]
    }

    le = existing.get("latest_edition")
    if (
        isinstance(le, dict)
        and str(le.get("date") or "").strip() == yymmdd
        and str(le.get("slot") or "").strip() == run_label
    ):
        le["total_tokens"] = int(le.get("total_tokens") or 0) + add_total

    recent = existing.get("recent_editions")
    if isinstance(recent, list):
        for item in recent:
            if (
                isinstance(item, dict)
                and str(item.get("date") or "").strip() == yymmdd
                and str(item.get("slot") or "").strip() == run_label
            ):
                item["total_tokens"] = int(item.get("total_tokens") or 0) + add_total
                break

    if not isinstance(existing.get("storage"), dict) or not existing.get("storage"):
        existing["storage"] = {"mode": "firestore" if use_firestore else get_storage_mode()}

    if use_firestore:
        client = get_firestore_client(require_write=True)
        client.upsert_documents("system_status", [("main", existing)])
    else:
        write_json_file(status_path, existing)

    return {
        "prompt_tokens": add_prompt,
        "candidates_tokens": add_cand,
        "total_tokens": add_total,
    }


def _apply_edition_append_update(
    existing_doc: dict[str, Any],
    item: dict[str, Any],
    run_label: str,
    base_dt: datetime,
) -> dict[str, Any]:
    updated = dict(existing_doc)
    payload = item.get("update_payload") if isinstance(item.get("update_payload"), dict) else {}
    update_note = str(payload.get("update_note") or "").strip()
    time_label = base_dt.strftime("%m/%d %H:%M")

    old_bg = str(updated.get("background") or "").strip()
    if update_note and update_note not in old_bg:
        stamped_note = f"【後續進展｜{time_label}】{update_note}"
        merged_bg = f"{old_bg}\n\n{stamped_note}" if old_bg else stamped_note
        updated["background"] = merged_bg[:4000]

        updates_log = list(updated.get("updates") or []) if isinstance(updated.get("updates"), list) else []
        updates_log.append({
            "slot": run_label,
            "updated_at": base_dt.isoformat(timespec="seconds"),
            "note": update_note,
        })
        updated["updates"] = updates_log[-10:]

    incoming_persp = payload.get("new_perspectives")
    if incoming_persp is None:
        legacy_items: list[dict[str, Any]] = []
        sa_pts = [str(pt or "").strip() for pt in (payload.get("side_a_new_points") or []) if str(pt or "").strip()]
        sb_pts = [str(pt or "").strip() for pt in (payload.get("side_b_new_points") or []) if str(pt or "").strip()]
        if sa_pts:
            legacy_items.append({"actor": "重點整理", "points": sa_pts})
        if sb_pts:
            legacy_items.append({"actor": "最新回應", "points": sb_pts})
        incoming_persp = legacy_items
    updated["perspectives"] = merge_perspectives(
        updated.get("perspectives"),
        incoming_persp,
        max_items=8,
        max_point_chars=240,
        prefer_new_first=False,
    )
    existing_merged = [str(x).strip() for x in (updated.get("merged_from_fps") or []) if str(x).strip()]
    incoming_merged = [str(x).strip() for x in (item.get("merged_from_fps") or []) if str(x).strip()]
    combined_merged = list(dict.fromkeys(existing_merged + incoming_merged))
    if combined_merged:
        updated["merged_from_fps"] = combined_merged

    new_notice = str(payload.get("notice") or "").strip()
    old_notice = str(updated.get("notice") or "").strip()
    if new_notice and new_notice not in old_notice:
        updated["notice"] = f"{old_notice}\n\n{new_notice}".strip() if old_notice else new_notice

    adopted_urls: set[str] = set()
    for src_link in item.get("source_links") or []:
        if isinstance(src_link, dict) and src_link.get("role") == "整合採納" and src_link.get("url"):
            adopted_urls.add(str(src_link["url"]).strip())

    if isinstance(updated.get("sources"), dict):
        old_sources = extract_valid_sources(updated)
    else:
        old_sources = [s for s in (updated.get("sources") or []) if isinstance(s, dict)]
    new_sources = extract_valid_sources(item, adopted_urls=adopted_urls)
    seen_urls = {str(s.get("url") or "").strip().rstrip("/").lower() for s in old_sources if s.get("url")}
    merged_sources = list(old_sources)
    for ns in new_sources:
        nk = str(ns.get("url") or "").strip().rstrip("/").lower()
        if nk and nk not in seen_urls:
            seen_urls.add(nk)
            merged_sources.append(ns)
    updated["sources"] = merged_sources

    updated["source_names"] = _collect_source_names(merged_sources, updated)
    updated["publisher_ids"] = _collect_publisher_ids(merged_sources, {**updated, **item})
    updated["related_links"] = [x for x in merged_sources if x.get("role") == "相關新聞"]

    old_supps = [s for s in (updated.get("supplemental_refs") or []) if isinstance(s, dict)]
    supp_seen = {str(s.get("url") or "").strip().rstrip("/").lower() for s in old_supps if s.get("url")}
    for sr in [item.get("primary"), *(item.get("supplemental_refs") or [])]:
        if not isinstance(sr, dict):
            continue
        sk = str(sr.get("url") or "").strip().rstrip("/").lower()
        if sk and sk not in supp_seen:
            supp_seen.add(sk)
            old_supps.append(sr)
    updated["supplemental_refs"] = old_supps
    if not str(updated.get("image") or "").strip():
        resolved_img = _resolve_canonical_image(item, valid_sources=merged_sources)
        if resolved_img:
            updated["image"] = resolved_img
    new_rank = int(item.get("google_hot_rank") or 0)
    old_rank = int(updated.get("google_hot_rank") or 0)
    if new_rank > 0 and (old_rank <= 0 or new_rank < old_rank):
        updated["google_hot_rank"] = new_rank
    new_hot = float(item.get("google_hot_score") or 0.0)
    if new_hot > float(updated.get("google_hot_score") or 0.0):
        updated["google_hot_score"] = round(new_hot, 2)
    existing_comments = updated.get("community_comments") if isinstance(updated.get("community_comments"), list) else []
    incoming_comments = item.get("community_comments") if isinstance(item.get("community_comments"), list) else []
    merged_community: list[dict[str, Any]] = []
    if existing_comments or incoming_comments:
        merged_community = sanitize_community_comments([*existing_comments, *incoming_comments])
        if merged_community:
            updated["community_comments"] = merged_community
    existing_followup = updated.get("followup_comments") if isinstance(updated.get("followup_comments"), list) else []
    incoming_followup = item.get("followup_comments") if isinstance(item.get("followup_comments"), list) else []
    if existing_followup or incoming_followup:
        deduped_followup = dedupe_comments_against(
            [*existing_followup, *incoming_followup],
            merged_community,
        )
        merged_followup = sanitize_community_comments(deduped_followup)
        if merged_followup:
            updated["followup_comments"] = merged_followup
    updated["updated_at"] = base_dt.isoformat(timespec="seconds")
    updated["slot"] = run_label
    updated["importance_score"] = compute_article_importance_score(updated)
    return updated


def publish_triage_preview(
    stage1_report: dict[str, Any],
    digest_output: str = "output/digest_preview.json",
) -> str:
    """
    寫入第一階段摘要與路由結果暫存（優先寫入 Firestore `stage_cache`，未設定時寫本地暫存檔）。
    """
    if is_firestore_configured(require_write=True):
        client = get_firestore_client(require_write=True)
        now_iso = str(stage1_report.get("generated_at") or now_taipei().isoformat(timespec="seconds"))
        serialized = json.dumps(stage1_report, ensure_ascii=False, separators=(",", ":"))
        chunks = chunk_text_for_firestore(serialized, chunk_size=450000)
        docs_to_save: list[tuple[str, dict[str, Any]]] = [
            (
                f"digest_preview_{idx:03d}",
                {
                    "chunk_key": f"digest_preview_{idx:03d}",
                    "value": chunk,
                    "updated_at": now_iso,
                },
            )
            for idx, chunk in enumerate(chunks)
        ]
        # 僅替換 digest_preview_* 分塊，避免誤刪 stage_cache 內的 dedup_state
        new_keys = {k for k, _ in docs_to_save}
        existing_docs = client.list_collection_docs("stage_cache")
        stale_preview_ids = [
            str(d.get("_doc_id") or d.get("chunk_key") or "").strip()
            for d in existing_docs
            if str(d.get("chunk_key") or d.get("_doc_id") or "").startswith("digest_preview_")
            and str(d.get("_doc_id") or d.get("chunk_key") or "").strip() not in new_keys
        ]
        client.upsert_documents("stage_cache", docs_to_save)
        if stale_preview_ids:
            client.delete_documents("stage_cache", stale_preview_ids)
        return "firestore://stage_cache/digest_preview"
    return write_json_file(resolve_path(digest_output), stage1_report)


def load_triage_preview(digest_output: str = "output/digest_preview.json") -> dict[str, Any]:
    """
    讀取第一階段摘要與路由暫存（優先讀取 Firestore `stage_cache`，若無則回退本地檔案）。
    """
    if is_firestore_configured(require_write=False):
        try:
            client = get_firestore_client(require_write=False)
            docs = client.list_collection_docs("stage_cache")
            preview_docs = sorted(
                (d for d in docs if str(d.get("chunk_key") or d.get("_doc_id") or "").startswith("digest_preview_")),
                key=lambda d: str(d.get("chunk_key") or d.get("_doc_id") or ""),
            )
            if preview_docs:
                joined = "".join(str(d.get("value") or "") for d in preview_docs)
                parsed = json.loads(joined)
                if isinstance(parsed, dict):
                    return parsed
        except Exception as exc:
            print(f"[警告] 自 Firestore 讀取第一階段暫存失敗，嘗試本地檔案：{exc}")

    digest_path = resolve_path(digest_output)
    if not digest_path.is_file():
        raise FileNotFoundError(f"找不到第一階段輸出暫存（Firestore stage_cache 與本地 {digest_path} 皆無資料），請先執行 --digest 或改用 --full")
    data = json.loads(digest_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"第一階段暫存格式無效：{digest_path}")
    return data


def publish_outputs(
    stage1_report: dict[str, Any] | None,
    stage2_report: dict[str, Any] | None,
    docs_dir: str = "docs",
    slot: str | None = None,
    run_dt: datetime | None = None,
    daily_reset_hour: int = 0,
) -> dict[str, Any]:
    """
    發布導讀與正刊文章、執行舊文進展追加並更新系統狀態。
    若已設定 Cloud Firestore 臨時資料庫，全程僅寫入 Firestore（不寫入 GitHub 資料檔）。
    """
    base_dt = run_dt or now_taipei()
    yymmdd = base_dt.strftime("%y/%m/%d")
    run_label = sanitize_slot_name(slot)
    docs_root = resolve_path(docs_dir)
    use_firestore = is_firestore_configured(require_write=True)
    use_git_branches = (not use_firestore) and (get_storage_mode() == "git_branches")

    edition_by_fp: dict[str, dict[str, Any]] = {}
    append_updates_by_fp: dict[str, dict[str, Any]] = {}
    for item in (stage2_report or {}).get("articles") or []:
        if not isinstance(item, dict) or item.get("status") != "ok":
            continue
        fp = str(item.get("fp") or "").strip()
        if not fp:
            continue
        if item.get("mode") == "append_update":
            append_updates_by_fp[fp] = item
        elif isinstance(item.get("article"), dict):
            edition_by_fp[fp] = item

    firestore_articles_cache: dict[str, dict[str, Any]] | None = None
    if use_firestore and append_updates_by_fp:
        firestore_articles_cache = load_articles_map_from_firestore()

    saved_article_files: list[str] = []
    new_cards: list[dict[str, Any]] = []
    firestore_docs_to_upsert: list[tuple[str, dict[str, Any]]] = []
    digest_saved = 0
    edition_saved = 0
    edition_updated = 0

    for ev in (stage1_report or {}).get("events") or []:
        if not isinstance(ev, dict):
            continue
        if ev.get("event_action") == "append_update" or ev.get("to_digest") is False:
            continue
        fp = str(ev.get("fp") or "").strip()
        if not fp or fp in edition_by_fp or fp in append_updates_by_fp:
            continue
        primary = ev.get("primary") or {}
        art_dt = _resolve_dt_from_candidates(primary.get("published_at"))
        art_yymmdd = art_dt.strftime("%y/%m/%d")
        fp_filename = sanitize_fp_filename(fp)
        single_file = docs_root / "articles" / art_yymmdd / fp_filename
        single_rel = f"./articles/{art_yymmdd}/{fp_filename}"

        canonical = _build_digest_canonical(ev, fp, run_label, base_dt, art_dt, single_rel)
        if use_firestore:
            firestore_docs_to_upsert.append((fp, article_to_firestore_doc(canonical, synced_to_github="0")))
        elif not use_git_branches:
            write_json_file(single_file, canonical)
        saved_article_files.append(single_rel)
        new_cards.append(_to_frontend_card(canonical))
        digest_saved += 1

    for fp, item in edition_by_fp.items():
        art = item["article"]
        primary = item.get("primary") or {}
        if not fp:
            seed = f"{art.get('title', '')}|{primary.get('url', '')}"
            fp = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:12]

        art_dt = _resolve_dt_from_candidates(art.get("published_at"), primary.get("published_at"))
        art_yymmdd = art_dt.strftime("%y/%m/%d")
        fp_filename = sanitize_fp_filename(fp)
        single_file = docs_root / "articles" / art_yymmdd / fp_filename
        single_rel = f"./articles/{art_yymmdd}/{fp_filename}"

        canonical = _build_edition_canonical(item, fp, run_label, base_dt, art_dt, single_rel)
        if use_firestore:
            firestore_docs_to_upsert.append((fp, article_to_firestore_doc(canonical, synced_to_github="0")))
        elif not use_git_branches:
            write_json_file(single_file, canonical)
        saved_article_files.append(single_rel)
        item["article_file"] = single_rel
        new_cards.append(_to_frontend_card(canonical))
        edition_saved += 1

    for fp, item in append_updates_by_fp.items():
        existing_doc = item.get("existing_canonical_doc") if isinstance(item.get("existing_canonical_doc"), dict) else {}
        existing_path_str = str(item.get("existing_file_path") or "").strip()
        target_file = (
            resolve_path(existing_path_str)
            if existing_path_str and not existing_path_str.startswith(("firestore://", "sheets://"))
            else Path()
        )
        if not existing_doc and use_firestore and firestore_articles_cache is not None:
            existing_doc = firestore_articles_cache.get(fp) or {}
        if not existing_doc and target_file != Path():
            existing_doc = load_json_dict(target_file)
        if not existing_doc and (docs_root / "editions").is_dir():
            for ef in sorted((docs_root / "editions").rglob("latest.json"), reverse=True):
                payload = load_json_dict(ef)
                for art_entry in unpack_edition_payload(payload):
                    if str(art_entry.get("fp") or "").strip() == fp:
                        existing_doc = art_entry
                        break
                if existing_doc:
                    break
        if not existing_doc:
            continue

        updated_doc = _apply_edition_append_update(existing_doc, item, run_label, base_dt)
        rel_path = str(updated_doc.get("article_file") or "").strip()
        if not rel_path:
            orig_dt = _resolve_dt_from_candidates(updated_doc.get("published_at"))
            orig_yymmdd = orig_dt.strftime("%y/%m/%d")
            rel_path = f"./articles/{orig_yymmdd}/{sanitize_fp_filename(fp)}"
            updated_doc["article_file"] = rel_path

        if use_firestore:
            firestore_docs_to_upsert.append((fp, article_to_firestore_doc(updated_doc, synced_to_github="0")))
        elif not use_git_branches:
            if target_file == Path():
                target_file = docs_root / rel_path.lstrip("./")
            write_json_file(target_file, updated_doc)

        saved_article_files.append(rel_path)
        item["article_file"] = rel_path

        updated_card = _to_frontend_card(updated_doc)
        new_cards.append(updated_card)

        if not use_firestore:
            orig_dt = _resolve_dt_from_candidates(updated_doc.get("published_at"))
            orig_yymmdd = orig_dt.strftime("%y/%m/%d")
            if orig_yymmdd != yymmdd:
                orig_feed_file = docs_root / "editions" / orig_yymmdd / "latest.json"
                if orig_feed_file.is_file() or use_git_branches:
                    _merge_daily_feed(orig_feed_file, orig_yymmdd, run_label, base_dt, [updated_card])

        edition_updated += 1

    daily_feed_rel = f"./editions/{yymmdd}/latest.json"
    if use_firestore:
        client = get_firestore_client(require_write=True)
        if firestore_docs_to_upsert:
            client.upsert_documents("articles", firestore_docs_to_upsert)
    else:
        daily_feed_file = docs_root / "editions" / yymmdd / "latest.json"
        _merge_daily_feed(daily_feed_file, yymmdd, run_label, base_dt, new_cards)

    s1_usage = (stage1_report or {}).get("total_usage") or {}
    s2_usage = (stage2_report or {}).get("total_usage") or {}
    combined_usage = {
        "prompt_tokens": int(s1_usage.get("prompt_tokens") or 0) + int(s2_usage.get("prompt_tokens") or 0),
        "candidates_tokens": int(s1_usage.get("candidates_tokens") or 0) + int(s2_usage.get("candidates_tokens") or 0),
        "total_tokens": int(s1_usage.get("total_tokens") or 0) + int(s2_usage.get("total_tokens") or 0),
    }
    writer_model = str(
        (stage2_report or {}).get("writer_model")
        or (stage1_report or {}).get("model")
        or DEFAULT_WRITER_MODEL
    )

    status_rel = _update_system_status(
        docs_root=docs_root,
        edition_rel_path=daily_feed_rel,
        yymmdd=yymmdd,
        run_label=run_label,
        writer_model=writer_model,
        digest_count=digest_saved,
        edition_count=edition_saved,
        total_usage=combined_usage,
        run_dt=base_dt,
        daily_reset_hour=daily_reset_hour,
        use_firestore=use_firestore,
    )

    return {
        "slot": run_label,
        "date": yymmdd,
        "storage_backend": "firestore" if use_firestore else "local_json",
        "edition_file": "firestore://articles" if use_firestore else f"./{docs_root.name}/editions/{yymmdd}/latest.json",
        "site_edition_file": daily_feed_rel,
        "saved_article_files": saved_article_files,
        "saved_article_count": len(saved_article_files),
        "digest_saved_count": digest_saved,
        "edition_saved_count": edition_saved,
        "edition_updated_count": edition_updated,
        "system_status_file": status_rel,
    }


def publish_run_log(
    run_dt: datetime,
    slot: str,
    mode_label: str,
    collected: dict[str, Any] | None,
    stage1_report: dict[str, Any] | None,
    stage2_report: dict[str, Any] | None,
    phenomenon_report: dict[str, Any] | None = None,
    summary_report: dict[str, Any] | None = None,
    log_dir: str = "output",
) -> str:
    """
    組裝當輪各階段執行指標、Token 總計與錯誤清單並寫入診斷日誌檔。

    輸入：
    - run_dt, slot, mode_label: 執行時間、批次標籤與模式名稱。
    - collected, stage1_report, stage2_report, phenomenon_report: 各階段執行報告。
    - log_dir: 日誌根目錄。

    輸出：
    - 實際寫入的日誌檔 POSIX 路徑。
    """
    yymmdd = run_dt.strftime("%y/%m/%d")
    run_label = sanitize_slot_name(slot)
    col = collected or {}
    fetch_rep = col.get("fetch_report") if isinstance(col.get("fetch_report"), dict) else {}
    s1 = stage1_report or {}
    s2 = stage2_report or {}
    ph = phenomenon_report or {}

    errors: list[dict[str, Any]] = []
    for err_str in fetch_rep.get("errors") or []:
        errors.append({"stage": "fetch_rss", "error": str(err_str)})

    article_trace: list[dict[str, Any]] = []
    for rec in s2.get("articles") or []:
        if not isinstance(rec, dict):
            continue
        fp = str(rec.get("fp") or "")
        status = str(rec.get("status") or "")
        err_msg = str(rec.get("error") or "")
        article_trace.append({
            "fp": fp,
            "content_type": "edition",
            "mode": str(rec.get("mode") or "new"),
            "status": status,
            "usage": rec.get("usage") or {},
            "article_file": rec.get("article_file"),
            "error": err_msg or None,
        })
        if status == "error" or err_msg:
            errors.append({"stage": "stage2_edition", "fp": fp, "error": err_msg})

    s1_usage = s1.get("total_usage") or {}
    s2_usage = s2.get("total_usage") or {}
    ph_usage = ph.get("usage") or {}
    sum_usage = (summary_report or {}).get("usage") or {}
    combined_tokens = (
        int(s1_usage.get("total_tokens") or 0)
        + int(s2_usage.get("total_tokens") or 0)
        + int(ph_usage.get("total_tokens") or 0)
        + int(sum_usage.get("total_tokens") or 0)
    )

    log_payload = {
        "date": yymmdd,
        "slot": run_label,
        "mode": mode_label,
        "recorded_at": run_dt.isoformat(timespec="seconds"),
        "collection_log": {
            "raw_count": len(col.get("raw_items") or []),
            "already_published_skipped": int(col.get("already_published_count") or 0),
            "deduped_skipped": int(col.get("deduped_count") or 0),
            "filtered_out_skipped": int(col.get("filtered_out") or 0),
            "filter_breakdown": col.get("filter_breakdown") or {},
            "candidate_count": len(col.get("candidates") or []),
            "source_stats": fetch_rep.get("source_stats") or [],
            "aggregator_stats": fetch_rep.get("aggregator_stats") or [],
            "google_hot_stats": col.get("google_hot_stats") or {},
            "google_hot_ranking": col.get("google_hot_ranking") or [],
        },
        "stage1_log": {
            "strict_filter": s1.get("strict_filter") or {},
            "pre_triage": s1.get("pre_triage") or {},
            "event_count": len(s1.get("events") or []),
            "edition_candidate_count": int(s1.get("edition_candidate_count") or 0),
            "skipped_digest_hits": int(s1.get("skipped_digest_hits") or 0),
            "skipped_edition_no_progress": int(s1.get("skipped_edition_no_progress") or 0),
            "invalid_match_dropped": int(s1.get("invalid_match_dropped") or 0),
            "append_update_count": int(s1.get("append_update_count") or 0),
            "secondary_dedup": s1.get("secondary_dedup") or {},
            "taiwan_gate": s1.get("taiwan_gate") or {},
            "edition_gate": s1.get("edition_gate") or {},
            "daily_budget": s1.get("daily_budget") or {},
            "usage": s1_usage,
        },
        "stage2_log": {
            "total_events": int(s2.get("total_events") or 0),
            "edition_ok_count": int(s2.get("edition_ok_count") or 0),
            "append_ok_count": int(s2.get("append_ok_count") or 0),
            "skipped_no_progress_count": int(s2.get("skipped_no_progress_count") or 0),
            "failed_count": int(s2.get("failed_count") or 0),
            "edition_file": s2.get("edition_file"),
            "system_status_file": s2.get("system_status_file"),
            "usage": s2_usage,
            "articles": article_trace,
        },
        "phenomenon_log": {
            "status": ph.get("status", "skipped"),
            "keyword_used": ph.get("keyword_used", ""),
            "recorded": bool(ph.get("recorded", False)),
            "phenomenon_id": ph.get("phenomenon_id", ""),
            "usage": ph_usage,
        },
        "token_summary": {
            "stage1_tokens": int(s1_usage.get("total_tokens") or 0),
            "stage2_tokens": int(s2_usage.get("total_tokens") or 0),
            "phenomenon_tokens": int(ph_usage.get("total_tokens") or 0),
            "summary_24h_tokens": int(sum_usage.get("total_tokens") or 0),
            "total_tokens": combined_tokens,
        },
        "errors": errors,
    }

    if is_firestore_configured(require_write=True):
        log_id = f"{yymmdd.replace('/', '')}_{run_label}"
        client = get_firestore_client(require_write=True)
        trimmed_log = _trim_dict_for_firestore(log_payload)
        client.upsert_documents(
            "run_logs",
            [(
                log_id,
                {
                    "log_id": log_id,
                    "date": yymmdd,
                    "slot": run_label,
                    "mode": mode_label,
                    "recorded_at": log_payload["recorded_at"],
                    "synced_to_github": "0",
                    "log_data": trimmed_log,
                },
            )],
        )
        return f"firestore://run_logs/{log_id}"

    log_file = resolve_path(log_dir) / yymmdd / f"{run_label}_log.json"
    return write_json_file(log_file, log_payload)


def clean_test_json(dry_run: bool = False) -> int:
    """
    清理測試環境範圍（`docs/`、`output/`、`phenomena.json`）內的 `.json` 檔案，保留其他檔案。

    輸入：
    - dry_run: True 時僅預覽待刪除清單而不實際刪除。

    輸出：
    - 刪除（或預計刪除）的 `.json` 檔案數量。
    """
    matched = clean_json_targets(RESET_SCAN_TARGETS, dry_run=dry_run, base_root=REPO_ROOT)
    action = "預計刪除" if dry_run else "已刪除"
    print(f"{action} {len(matched)} 個 .json 檔案（其餘檔案與目錄皆未更動）。")
    return len(matched)
