"""
長線公共議題候選權重累積、每日議題研判與議題庫維護模組。

職責：
- 累積多輪事件、正刊文章與原始條目至候選權重池，淘汰逾 7 日且權重過低條目。
- 檢查每日一次節流閘門，避免單日重複建立多個核心議題。
- 提取高權重關鍵字向雙搜尋引擎取得交叉線索，呼叫議題模型研判既有延續或新議題成形。
- 更新或建立 `docs/topics.json`（保留最多 150 筆）並回降已入選候選權重。

邊界條件：
- 今日已處理且未指定強制執行時，僅保存更新後權重池並回傳 `skipped`。
- 提示詞載入、議題模型呼叫或解析失敗時保留權重池並回傳 `error`，不覆寫既有議題庫。
"""
from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
from typing import Any

from tools.tool_ai import (
    DEFAULT_MODEL,
    TAIPEI_TZ,
    build_json_generation_config,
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
    resolve_api_key,
)
from tools.tool_config import get_prompt_file, render_prompt_template
from tools.tool_filter import clamp_compact_label
from tools.tool_firestore import get_firestore_client, is_firestore_configured
from tools.tool_storage import load_json_dict, resolve_path, write_json_file
from tools.tool_web import fetch_dual_news_evidence

TOPIC_FALLBACK_MODELS: tuple[str, ...] = (
    "gemini-3.6-flash",
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
)
DEFAULT_PHENOMENON_MODEL = TOPIC_FALLBACK_MODELS[0]
DEFAULT_PHENOMENON_PROMPT_FILE = "prompts/topic.md"

_CATEGORY_WEIGHT_MULTIPLIER: dict[str, float] = {
    "政治": 0.5,
}

MAX_TOPIC_SUMMARY_CHARS = 240
MAX_TOPIC_PERSPECTIVES = 8


def _load_topics_store(store_path: Path) -> tuple[list[dict[str, Any]], str]:
    if is_firestore_configured(require_write=False):
        try:
            client = get_firestore_client(require_write=False)
            topic_docs = client.list_collection_docs("topics")
            sync_meta = client.get_sync_meta()
            topics_updated_at = str(sync_meta.get("topics_updated_at") or "").strip()
            parsed_items: list[dict[str, Any]] = []
            for doc in topic_docs:
                if not isinstance(doc, dict):
                    continue
                clean_doc = {k: v for k, v in doc.items() if k != "_doc_id"}
                if clean_doc.get("id") or clean_doc.get("issue_title"):
                    parsed_items.append(clean_doc)
            parsed_items.sort(
                key=lambda x: str(x.get("updated_at") or x.get("created_at") or ""),
                reverse=True,
            )
            if parsed_items or topics_updated_at:
                return parsed_items, topics_updated_at
        except Exception as exc:
            print(f"[警告] 自 Firestore 載入議題庫失敗，改讀本地檔案：{exc}")

    data = load_json_dict(store_path)
    updated_at = str(data.get("updated_at") or "").strip()
    items = data.get("topics")
    if isinstance(items, list):
        return [x for x in items if isinstance(x, dict)], updated_at
    return [], updated_at


def _save_topics_store(store_path: Path, items: list[dict[str, Any]], updated_at: str) -> str:
    if is_firestore_configured(require_write=True):
        client = get_firestore_client(require_write=True)
        docs_to_save: list[tuple[str, dict[str, Any]]] = []
        for idx, it in enumerate(items):
            if not isinstance(it, dict):
                continue
            topic_id = str(it.get("id") or f"topic_{idx}").strip()
            payload = dict(it)
            payload["id"] = topic_id
            payload["category"] = str(it.get("category") or "社會").strip()
            payload["tag"] = str(it.get("tag") or "").strip()
            payload["issue_title"] = str(it.get("issue_title") or "").strip()
            payload["updated_at"] = str(it.get("updated_at") or updated_at).strip()
            payload["created_at"] = str(it.get("created_at") or updated_at).strip()
            payload["report_count"] = int(it.get("report_count") or 1)
            payload["perspectives"] = _normalize_perspectives(it.get("perspectives"))
            payload["external_links"] = list(it.get("external_links") or [])[:20]
            payload["related_links"] = list(it.get("related_links") or [])[:20]
            docs_to_save.append((topic_id, payload))
        client.replace_collection("topics", docs_to_save)
        client.set_sync_meta({"topics_updated_at": updated_at}, updated_at=updated_at)
        return "firestore://topics"

    normalized_items: list[dict[str, Any]] = []
    for it in items:
        if not isinstance(it, dict):
            continue
        entry = {k: v for k, v in it.items() if k != "related_links"}
        entry["perspectives"] = _normalize_perspectives(it.get("perspectives"))
        normalized_items.append(entry)

    return write_json_file(
        store_path,
        {
            "v": 2,
            "updated_at": updated_at,
            "topics": normalized_items,
        },
    )


def _to_taipei_date_str(raw_dt: Any) -> str:
    dt = parse_iso_taipei(raw_dt)
    if dt is not None:
        return dt.strftime("%Y-%m-%d")
    text = str(raw_dt or "").strip()
    return text[:10] if len(text) >= 10 else ""


def _has_processed_today(existing_items: list[dict[str, Any]], store_updated_at: str, today_str: str) -> bool:
    if store_updated_at and _to_taipei_date_str(store_updated_at) == today_str:
        return True
    for it in existing_items[:10]:
        if not isinstance(it, dict):
            continue
        if _to_taipei_date_str(it.get("updated_at")) == today_str or _to_taipei_date_str(it.get("created_at")) == today_str:
            return True
    return False


def _load_pool(pool_path: Path) -> dict[str, dict[str, Any]]:
    if is_firestore_configured(require_write=False):
        try:
            client = get_firestore_client(require_write=False)
            docs = client.list_collection_docs("topic_pool")
            out: dict[str, dict[str, Any]] = {}
            for doc in docs:
                if not isinstance(doc, dict):
                    continue
                k = str(doc.get("key") or "").strip()
                item_obj = doc.get("item") if isinstance(doc.get("item"), dict) else None
                if k and item_obj is not None:
                    out[k] = item_obj
            if out:
                return out
        except Exception as exc:
            print(f"[警告] 自 Firestore 載入議題權重池失敗，改讀本地檔案：{exc}")

    data = load_json_dict(pool_path)
    raw_items = data.get("items")
    if not isinstance(raw_items, dict):
        return {}
    return {k: v for k, v in raw_items.items() if isinstance(k, str) and isinstance(v, dict)}


def _save_pool(pool_path: Path, pool: dict[str, dict[str, Any]], updated_at: str, base_dt: datetime) -> str:
    kept: list[tuple[str, dict[str, Any]]] = []
    for k, v in pool.items():
        weight = float(v.get("weight") or 0.0)
        last_dt = parse_iso_taipei(v.get("updated_at"))
        age_days = ((base_dt - last_dt).total_seconds() / 86400.0) if last_dt is not None else 0.0
        if age_days > 7.0 and weight < 3.0:
            continue
        kept.append((k, v))

    sorted_items = dict(
        sorted(
            kept,
            key=lambda kv: float((kv[1] or {}).get("weight") or 0.0),
            reverse=True,
        )[:150]
    )

    if is_firestore_configured(require_write=True):
        client = get_firestore_client(require_write=True)
        docs_to_save: list[tuple[str, dict[str, Any]]] = []
        for k, item_dict in sorted_items.items():
            docs_to_save.append((
                k,
                {
                    "key": k,
                    "weight": float(item_dict.get("weight") or 0.0),
                    "updated_at": str(item_dict.get("updated_at") or updated_at),
                    "item": item_dict,
                },
            ))
        client.replace_collection("topic_pool", docs_to_save)
        return "firestore://topic_pool"

    return write_json_file(
        pool_path,
        {
            "updated_at": updated_at,
            "count": len(sorted_items),
            "items": sorted_items,
        },
    )


def _apply_category_multiplier(weight: float, category: str) -> float:
    mult = _CATEGORY_WEIGHT_MULTIPLIER.get(str(category or "").strip(), 1.0)
    return round(float(weight or 0.0) * mult, 2)


def _accumulate_candidate_pool(
    pool: dict[str, dict[str, Any]],
    events: list[dict[str, Any]] | None = None,
    articles: list[dict[str, Any]] | None = None,
    rss_items: list[dict[str, Any]] | None = None,
    now_iso: str = "",
) -> None:
    promoted_fps: set[str] = set()
    article_by_fp: dict[str, dict[str, Any]] = {}

    for art in articles or []:
        if not isinstance(art, dict):
            continue
        a = art.get("article") if isinstance(art.get("article"), dict) else {}
        fp = str(art.get("fp") or a.get("fp") or "").strip()
        if fp:
            article_by_fp[fp] = art

    def _upsert_entry(
        *,
        fp: str,
        title: str,
        summary: str,
        source: str,
        extra_sources: list[str] | None,
        category: str,
        tag: str,
        url: str,
        published_at: str,
        keywords: list[str],
        weight_delta: float,
        has_public_value: bool = True,
    ) -> str:
        clean_title = compact_text(str(title or ""), max_chars=90)
        clean_summary = compact_text(str(summary or ""), max_chars=220)
        if not clean_title and not clean_summary:
            return ""
        key = fp or url or f"{clean_title[:30]}|{clean_summary[:30]}"
        entry = pool.get(key) or {
            "key": key,
            "fp": fp,
            "title": compact_text(clean_title or clean_summary, max_chars=45),
            "summary": compact_text(clean_summary or clean_title, max_chars=110),
            "category": str(category or "").strip(),
            "tag": clamp_compact_label(tag, max_chars=4),
            "url": str(url or "").strip(),
            "published_at": str(published_at or "").strip(),
            "weight": 0.0,
            "hits": 0,
            "used_in_issue": False,
            "sources": [],
            "keywords": [],
            "updated_at": now_iso,
        }

        srcs = list(entry.get("sources") or [])
        new_src_added = 0
        for s in ([source] if source else []) + list(extra_sources or []):
            s_clean = " ".join(str(s or "").split()).strip()
            if s_clean and s_clean not in srcs:
                srcs.append(s_clean)
                new_src_added += 1
        entry["sources"] = srcs[-15:]

        resolved_cat = str(category or entry.get("category") or "").strip()

        if entry.get("used_in_issue") or not has_public_value:
            effective_delta = 0.1
        else:
            raw_delta = max(0.5, weight_delta + (new_src_added * 0.25))
            effective_delta = max(0.25, _apply_category_multiplier(raw_delta, resolved_cat))

        entry["weight"] = round(float(entry.get("weight") or 0.0) + effective_delta, 2)
        entry["hits"] = int(entry.get("hits") or 0) + 1
        if clean_title:
            entry["title"] = compact_text(clean_title, max_chars=45)
        if clean_summary:
            entry["summary"] = compact_text(clean_summary, max_chars=110)
        if category and not entry.get("category"):
            entry["category"] = str(category).strip()
        if tag and not entry.get("tag"):
            entry["tag"] = clamp_compact_label(tag, max_chars=4)
        if url and not entry.get("url"):
            entry["url"] = str(url).strip()

        kws = list(entry.get("keywords") or [])
        for kw in keywords:
            k_clean = " ".join(str(kw or "").split()).strip()
            if len(k_clean) >= 2 and k_clean not in kws:
                kws.append(k_clean)
        entry["keywords"] = kws[:6]
        entry["updated_at"] = now_iso
        pool[key] = entry
        return key

    for ev in events or []:
        if not isinstance(ev, dict):
            continue
        p = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
        dups = ev.get("duplicates") if isinstance(ev.get("duplicates"), list) else []
        supp = ev.get("supplemental_refs") if isinstance(ev.get("supplemental_refs"), list) else []
        fp = str(ev.get("fp") or "").strip()
        promoted = bool(ev.get("to_edition", ev.get("promote_to_edition")))
        has_public_value = bool(ev.get("has_public_value", True))
        if promoted and fp:
            promoted_fps.add(fp)

        dup_items = dups if dups else [d for d in supp if isinstance(d, dict)]
        dup_count = len([d for d in dup_items if isinstance(d, dict)])
        ev_sources = [str(s) for s in (ev.get("sources") or []) if str(s).strip()]
        for d in dup_items:
            if isinstance(d, dict) and str(d.get("source") or "").strip():
                ev_sources.append(str(d.get("source") or "").strip())

        if "candidate_weight" in ev and ev.get("candidate_weight") is not None:
            try:
                base_weight = float(ev.get("candidate_weight") or 0.0)
            except (ValueError, TypeError):
                base_weight = 1.0 + (dup_count * 1.0) + (2.0 if promoted else 0.0)
        else:
            base_weight = 1.0 + (dup_count * 1.0) + (2.0 if promoted else 0.0)

        ev_kws = ev.get("search_keywords") if isinstance(ev.get("search_keywords"), list) else []

        _upsert_entry(
            fp=fp,
            title=str(ev.get("title") or p.get("title") or ""),
            summary=str(ev.get("digest") or ev.get("summary") or p.get("summary") or p.get("rss_text") or ""),
            source=str(p.get("source") or ev.get("source") or ""),
            extra_sources=ev_sources,
            category=str(ev.get("category") or ""),
            tag=str(ev.get("tag") or ""),
            url=str(p.get("url") or p.get("link") or ev.get("url") or ""),
            published_at=str(p.get("published_at") or ""),
            keywords=[str(k) for k in ev_kws],
            weight_delta=base_weight,
            has_public_value=has_public_value,
        )

    for art in articles or []:
        if not isinstance(art, dict):
            continue
        a = art.get("article") if isinstance(art.get("article"), dict) else {}
        p = art.get("primary") if isinstance(art.get("primary"), dict) else {}
        fp = str(art.get("fp") or a.get("fp") or "").strip()
        art_kws = art.get("search_keywords") or a.get("search_keywords") or []
        _upsert_entry(
            fp=fp,
            title=str(a.get("title") or art.get("title") or p.get("title") or ""),
            summary=str(a.get("background") or a.get("summary") or art.get("summary") or p.get("summary") or ""),
            source=str(p.get("source") or a.get("source") or ""),
            extra_sources=[str(s) for s in (art.get("sources") or []) if str(s).strip()],
            category=str(art.get("category") or a.get("category") or ""),
            tag=str(art.get("tag") or a.get("tag") or ""),
            url=str(a.get("url") or p.get("url") or art.get("url") or ""),
            published_at=str(a.get("published_at") or art.get("published_at") or ""),
            keywords=[str(k) for k in art_kws] if isinstance(art_kws, list) else [],
            weight_delta=2.0 if fp not in promoted_fps else 1.0,
            has_public_value=True,
        )

    for it in rss_items or []:
        if not isinstance(it, dict):
            continue
        fp = str(it.get("fp") or "").strip()
        if fp and fp in article_by_fp:
            continue
        _upsert_entry(
            fp=fp,
            title=str(it.get("title") or ""),
            summary=str(it.get("summary") or it.get("rss_text") or ""),
            source=str(it.get("source") or ""),
            extra_sources=[],
            category=str(it.get("category") or ""),
            tag=str(it.get("tag") or ""),
            url=str(it.get("url") or it.get("link") or ""),
            published_at=str(it.get("published_at") or ""),
            keywords=[],
            weight_delta=0.6,
            has_public_value=True,
        )


def _collect_search_keywords_from_top(top_candidates: list[dict[str, Any]], max_keywords: int = 4) -> list[str]:
    keywords: list[str] = []
    seen: set[str] = set()
    for c in top_candidates:
        raw_kws = c.get("keywords")
        if not isinstance(raw_kws, list):
            continue
        for kw in raw_kws:
            cleaned = " ".join(str(kw or "").split()).strip()
            if len(cleaned) >= 2 and cleaned not in seen:
                seen.add(cleaned)
                keywords.append(cleaned)
                if len(keywords) >= max_keywords:
                    return keywords
    return keywords


def _resolve_category_and_tag(
    existing_item: dict[str, Any] | None,
    candidates: list[dict[str, Any]],
    related_indices: list[int],
) -> tuple[str, str]:
    if existing_item is not None:
        ex_cat = str(existing_item.get("category") or "").strip()
        ex_tag = clamp_compact_label(existing_item.get("tag"), max_chars=4)
        if ex_cat or ex_tag:
            return ex_cat or "社會", ex_tag

    for idx in related_indices:
        if 0 <= idx < len(candidates):
            c = candidates[idx]
            if c.get("category") or c.get("tag"):
                return c.get("category") or "社會", clamp_compact_label(c.get("tag"), max_chars=4)

    for c in candidates:
        if c.get("category") or c.get("tag"):
            return c.get("category") or "社會", clamp_compact_label(c.get("tag"), max_chars=4)

    return "社會", ""


def normalize_perspectives(
    raw_persp: Any,
    *,
    max_items: int = MAX_TOPIC_PERSPECTIVES,
    max_actor_chars: int = 40,
    max_point_chars: int = 240,
) -> list[dict[str, Any]]:
    """
    將觀點資料統一正規化為 `[{"actor": str, "points": [str, ...]}]` 陣列。
    相容舊版 `{"side_a": {"label": ..., "points": ...}, "side_b": {...}}` 雙欄物件，
    並自動合併重複的非空 actor、去除重複論點。
    """
    if isinstance(raw_persp, list):
        items = raw_persp
    elif isinstance(raw_persp, dict):
        if "side_a" in raw_persp or "side_b" in raw_persp:
            items = [raw_persp.get("side_a"), raw_persp.get("side_b")]
        else:
            items = list(raw_persp.values())
    elif raw_persp:
        items = [raw_persp]
    else:
        items = []

    merged: list[dict[str, Any]] = []
    by_actor: dict[str, dict[str, Any]] = {}
    for item in items:
        actor = ""
        clean_points: list[str] = []
        if isinstance(item, dict):
            actor = compact_text(
                str(item.get("actor") or item.get("label") or item.get("side") or "").strip(),
                max_chars=max_actor_chars,
            )
            raw_points = item.get("points")
            if isinstance(raw_points, list):
                point_list = [compact_text(str(pt or "").strip(), max_chars=max_point_chars) for pt in raw_points]
            elif raw_points:
                point_list = [compact_text(str(raw_points).strip(), max_chars=max_point_chars)]
            else:
                alt_text = (
                    item.get("content")
                    or item.get("stance")
                    or item.get("standpoint")
                    or item.get("text")
                    or item.get("summary")
                )
                point_list = [compact_text(str(alt_text or "").strip(), max_chars=max_point_chars)] if alt_text else []
            clean_points = list(dict.fromkeys(p for p in point_list if p))
        elif isinstance(item, str):
            s = compact_text(str(item or "").strip(), max_chars=max_point_chars)
            if s:
                clean_points = [s]
        else:
            continue

        if not actor and not clean_points:
            continue

        if actor and actor in by_actor:
            existing_pts = by_actor[actor]["points"]
            for pt in clean_points:
                if pt not in existing_pts:
                    existing_pts.append(pt)
        else:
            entry = {"actor": actor, "points": clean_points}
            merged.append(entry)
            if actor:
                by_actor[actor] = entry

    return merged[:max_items] if max_items > 0 else merged


def _normalize_perspectives(raw_persp: Any) -> list[dict[str, Any]]:
    return normalize_perspectives(raw_persp, max_items=MAX_TOPIC_PERSPECTIVES, max_point_chars=140)


def _merge_topic_summary(old_summary: str, new_summary: str, fallback_summary: str) -> str:
    old_clean = compact_text(str(old_summary or ""), max_chars=MAX_TOPIC_SUMMARY_CHARS)
    new_clean = compact_text(str(new_summary or ""), max_chars=MAX_TOPIC_SUMMARY_CHARS)
    fb_clean = compact_text(str(fallback_summary or ""), max_chars=MAX_TOPIC_SUMMARY_CHARS)

    if not old_clean:
        return new_clean or fb_clean
    if not new_clean:
        return old_clean
    if new_clean in old_clean:
        return old_clean
    if old_clean in new_clean:
        return new_clean[:MAX_TOPIC_SUMMARY_CHARS]

    merged = f"{old_clean}；{new_clean}"
    if len(merged) <= MAX_TOPIC_SUMMARY_CHARS:
        return merged
    keep_old = max(80, MAX_TOPIC_SUMMARY_CHARS - len(new_clean) - 2)
    return f"{old_clean[:keep_old].rstrip('；，。 ')}；{new_clean}"[:MAX_TOPIC_SUMMARY_CHARS]


def merge_perspectives(
    old_persp: Any,
    new_persp: Any,
    *,
    max_items: int = MAX_TOPIC_PERSPECTIVES,
    max_point_chars: int = 240,
    prefer_new_first: bool = True,
) -> list[dict[str, Any]]:
    """
    合併兩組觀點（相容舊版雙欄與新版陣列）：相同非空 actor 合併 points 並去重，不同 actor 完整保留。
    """
    old_list = normalize_perspectives(old_persp, max_items=0, max_point_chars=max_point_chars)
    new_list = normalize_perspectives(new_persp, max_items=0, max_point_chars=max_point_chars)
    ordered = (new_list + old_list) if prefer_new_first else (old_list + new_list)
    merged: list[dict[str, Any]] = []
    by_actor: dict[str, dict[str, Any]] = {}

    for item in ordered:
        actor = str(item.get("actor") or "").strip()
        points = [str(pt).strip() for pt in (item.get("points") or []) if str(pt).strip()]
        if not actor and not points:
            continue

        if actor and actor in by_actor:
            existing_pts = by_actor[actor]["points"]
            for pt in points:
                if pt not in existing_pts:
                    existing_pts.append(pt)
        else:
            entry = {"actor": actor, "points": list(dict.fromkeys(points))}
            merged.append(entry)
            if actor:
                by_actor[actor] = entry

    return merged[:max_items] if max_items > 0 else merged


def _merge_topic_perspectives(old_persp: Any, new_persp: Any) -> list[dict[str, Any]]:
    return merge_perspectives(
        old_persp,
        new_persp,
        max_items=MAX_TOPIC_PERSPECTIVES,
        max_point_chars=140,
        prefer_new_first=True,
    )


def _normalize_reflections(raw_refl: Any) -> list[str]:
    if not isinstance(raw_refl, list):
        return []
    out: list[str] = []
    for r in raw_refl:
        cleaned = compact_text(str(r or ""), max_chars=90)
        if cleaned and cleaned not in out:
            out.append(cleaned)
    return out[:3]


def _merge_topic_reflections(old_refl: Any, new_refl: Any) -> list[str]:
    old_list = _normalize_reflections(old_refl)
    new_list = _normalize_reflections(new_refl)
    merged: list[str] = []
    for item in new_list + old_list:
        if item not in merged:
            merged.append(item)
    return merged[:3]


def _parse_issue_response(raw_text: str, candidate_count: int) -> dict[str, Any]:
    parsed = parse_json_dict(raw_text, extract_brace_fallback=True)

    confirmed = bool(parsed.get("confirmed", False))
    matched_id = str(parsed.get("matched_existing_id") or "").strip()
    issue_title = compact_text(str(parsed.get("issue_title") or parsed.get("title") or ""), max_chars=30)
    summary = compact_text(str(parsed.get("summary") or ""), max_chars=180)
    perspectives = _normalize_perspectives(parsed.get("perspectives"))
    reflection = _normalize_reflections(parsed.get("reflection"))

    raw_indices = parsed.get("related_indices") if isinstance(parsed.get("related_indices"), list) else []
    related_indices: list[int] = []
    for raw_idx in raw_indices:
        if isinstance(raw_idx, bool):
            continue
        try:
            idx = int(raw_idx)
        except (ValueError, TypeError):
            continue
        if 0 <= idx < candidate_count and idx not in related_indices:
            related_indices.append(idx)

    return {
        "confirmed": confirmed,
        "matched_existing_id": matched_id,
        "issue_title": issue_title,
        "summary": summary,
        "perspectives": perspectives,
        "reflection": reflection,
        "related_indices": related_indices,
    }


def _merge_external_links(
    existing_links: Any,
    matched_candidates: list[dict[str, Any]],
    external_evidence: list[dict[str, str]],
) -> list[dict[str, str]]:
    links: list[dict[str, str]] = []
    seen_urls: set[str] = set()

    if isinstance(existing_links, list):
        for item in existing_links:
            if not isinstance(item, dict):
                continue
            u = str(item.get("url") or "").strip()
            if u and u not in seen_urls:
                seen_urls.add(u)
                links.append({
                    "role": str(item.get("role") or "相關新聞").strip(),
                    "tag": str(item.get("tag") or "相關新聞").strip(),
                    "origin": str(item.get("origin") or "search").strip(),
                    "title": str(item.get("title") or "").strip(),
                    "source": str(item.get("source") or "").strip(),
                    "url": u,
                })

    for c in matched_candidates:
        u = str(c.get("url") or "").strip()
        if u and u not in seen_urls:
            seen_urls.add(u)
            links.append({
                "role": "相關新聞",
                "tag": "相關新聞",
                "origin": "search",
                "title": str(c.get("title") or "").strip(),
                "source": str(c.get("source") or "").strip(),
                "url": u,
            })

    for ext in external_evidence[:6]:
        u = str(ext.get("url") or "").strip()
        if u and u not in seen_urls:
            seen_urls.add(u)
            links.append({
                "role": "相關新聞",
                "tag": "相關新聞",
                "origin": "search",
                "title": str(ext.get("title") or "").strip(),
                "source": str(ext.get("source") or "").strip(),
                "url": u,
            })

    return links[-20:]


def _upsert_issue(
    existing_items: list[dict[str, Any]],
    parsed: dict[str, Any],
    candidates: list[dict[str, Any]],
    external_evidence: list[dict[str, str]],
    now_dt: datetime,
) -> tuple[str, dict[str, Any] | None]:
    now_iso = now_dt.isoformat(timespec="seconds")
    matched_id = parsed["matched_existing_id"]
    target_item: dict[str, Any] | None = None

    if matched_id:
        for it in existing_items:
            if str(it.get("id") or "").strip() == matched_id:
                target_item = it
                break

    matched_candidates = (
        [candidates[i] for i in parsed["related_indices"]]
        if parsed["related_indices"]
        else candidates[:3]
    )
    new_fps = [str(c.get("fp") or "").strip() for c in matched_candidates if str(c.get("fp") or "").strip()]
    new_sources: list[str] = []
    for c in matched_candidates:
        for s in (c.get("sources") or []):
            s_clean = str(s or "").strip()
            if s_clean and s_clean not in new_sources:
                new_sources.append(s_clean)
    new_headlines = [str(c.get("title") or "").strip() for c in matched_candidates if str(c.get("title") or "").strip()]

    category, tag = _resolve_category_and_tag(target_item, candidates, parsed["related_indices"])
    fallback_summary = "；".join(h for h in new_headlines[:3] if h)

    if target_item is not None:
        target_item["category"] = category
        target_item["tag"] = tag
        if parsed["issue_title"] and len(parsed["issue_title"]) >= len(str(target_item.get("issue_title") or "")):
            target_item["issue_title"] = parsed["issue_title"]
        target_item["summary"] = _merge_topic_summary(
            str(target_item.get("summary") or ""),
            parsed["summary"],
            fallback_summary,
        )
        target_item["perspectives"] = _merge_topic_perspectives(
            target_item.get("perspectives"),
            parsed.get("perspectives"),
        )
        target_item["reflection"] = _merge_topic_reflections(
            target_item.get("reflection"),
            parsed.get("reflection"),
        )
        target_item["updated_at"] = now_iso

        fps = list(target_item.get("source_fps") or [])
        added_fp_count = 0
        for fp in new_fps:
            if fp not in fps:
                fps.append(fp)
                added_fp_count += 1
        target_item["source_fps"] = fps[-50:]

        increment = added_fp_count if added_fp_count > 0 else max(1, len(matched_candidates))
        target_item["report_count"] = int(target_item.get("report_count") or 1) + increment

        sources = list(target_item.get("sources") or [])
        for src in new_sources:
            if src not in sources:
                sources.append(src)
        target_item["sources"] = sources[-20:]

        recent_titles = list(target_item.get("recent_titles") or [])
        for hl in new_headlines:
            if hl not in recent_titles:
                recent_titles.append(hl)
        target_item["recent_titles"] = recent_titles[-15:]

        target_item["external_links"] = _merge_external_links(
            target_item.get("external_links"),
            matched_candidates,
            external_evidence,
        )
        target_item["related_links"] = list(target_item["external_links"])

        return str(target_item.get("id") or matched_id), target_item

    new_id = f"iss_{now_dt.strftime('%Y%m%d_%H%M%S')}_{len(existing_items) + 1}"
    merged_links = _merge_external_links([], matched_candidates, external_evidence)
    created_item: dict[str, Any] = {
        "id": new_id,
        "category": category,
        "tag": tag,
        "issue_title": parsed["issue_title"],
        "summary": _merge_topic_summary("", parsed["summary"], fallback_summary),
        "perspectives": _merge_topic_perspectives([], parsed.get("perspectives")),
        "reflection": _normalize_reflections(parsed.get("reflection")),
        "report_count": max(1, len(matched_candidates)),
        "source_fps": new_fps[:50],
        "sources": new_sources[:20],
        "recent_titles": new_headlines[:15],
        "external_links": merged_links,
        "related_links": list(merged_links),
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    existing_items.insert(0, created_item)
    return new_id, created_item


def run_topic_tracker(
    events: list[dict[str, Any]] | None = None,
    articles: list[dict[str, Any]] | None = None,
    rss_items: list[dict[str, Any]] | None = None,
    topics_file: str = "docs/topics.json",
    pool_file: str = "output/topic_candidate_pool.json",
    model: str = DEFAULT_PHENOMENON_MODEL,
    prompt_file: str = DEFAULT_PHENOMENON_PROMPT_FILE,
    run_dt: datetime | None = None,
    max_candidates: int = 10,
    max_retries: int = 3,
    once_per_day: bool = True,
    enable_fulltext: bool = False,
) -> dict[str, Any]:
    """
    累積公共議題候選權重並於符合條件時研判新增或更新長期議題庫。

    輸入：
    - events, articles, rss_items: 本輪候選與產出文章。
    - topics_file, pool_file: 議題庫與候選權重池檔案路徑。
    - model, prompt_file, max_retries: 議題模型設定與重試次數。
    - run_dt, max_candidates, once_per_day, enable_fulltext: 執行時間基準、候選上限與每日節流開關。

    輸出：
    - 執行結果字典（`status` 為 `ok`、`skipped`、`not_confirmed` 或 `error`，含 Token 用量）。
    """
    base_dt = run_dt or now_taipei()
    now_iso = base_dt.isoformat(timespec="seconds")
    today_str = base_dt.astimezone(get_site_tz()).strftime("%Y-%m-%d")

    store_path = resolve_path(topics_file)
    pool_path = resolve_path(pool_file)
    existing_items, store_updated_at = _load_topics_store(store_path)
    pool = _load_pool(pool_path)

    _accumulate_candidate_pool(
        pool=pool,
        events=events,
        articles=articles,
        rss_items=rss_items,
        now_iso=now_iso,
    )

    if once_per_day and _has_processed_today(existing_items, store_updated_at, today_str):
        _save_pool(pool_path, pool, now_iso, base_dt)
        return {
            "status": "skipped",
            "reason": "already_processed_today",
            "recorded": False,
            "issue_id": "",
            "pool_size": len(pool),
            "topics_file": store_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    ranked_pool = sorted(
        pool.values(),
        key=lambda item: float(item.get("weight") or 0.0),
        reverse=True,
    )
    top_candidates = ranked_pool[:max(1, max_candidates)]
    if not top_candidates:
        _save_pool(pool_path, pool, now_iso, base_dt)
        return {
            "status": "skipped",
            "reason": "no_candidate_reports",
            "recorded": False,
            "issue_id": "",
            "topics_file": store_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    try:
        resolved_prompt_file = (
            get_prompt_file("topic")
            if (not prompt_file or prompt_file == DEFAULT_PHENOMENON_PROMPT_FILE)
            else prompt_file
        )
        raw_prompt, prompt_source = load_prompt_text(resolved_prompt_file)
    except Exception as exc:
        _save_pool(pool_path, pool, now_iso, base_dt)
        print(f"[錯誤] 載入議題提示詞失敗，停止本輪議題追蹤：{exc}")
        return {
            "status": "error",
            "error": str(exc),
            "recorded": False,
            "issue_id": "",
            "topics_file": store_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }
    system_instruction = render_prompt_template(
        raw_prompt,
        extra_vars={"current_time": base_dt.strftime("%Y-%m-%d %H:%M")},
    )

    keywords = _collect_search_keywords_from_top(top_candidates, max_keywords=4)
    ev_bundle = fetch_dual_news_evidence(
        keywords=keywords,
        per_keyword_limit=3,
        max_links=6,
        enable_fulltext=enable_fulltext,
        max_fulltext_items=2,
        timeout_sec=8.0,
    )
    external_evidence = list(ev_bundle.get("items") or [])
    bing_notes = list(ev_bundle.get("bing_notes") or [])
    google_angles = list(ev_bundle.get("google_angles") or [])

    combined_candidates: list[dict[str, Any]] = list(top_candidates)
    for note in bing_notes[:2]:
        combined_candidates.append({
            "kind": "bing_evidence",
            "title": compact_text(note, max_chars=50),
            "summary": compact_text(note, max_chars=90),
            "sources": ["Bing新聞"],
            "url": "",
            "category": "",
            "tag": "",
            "fp": "",
            "weight": 0.0,
        })
    for ext in external_evidence[:4]:
        ext_title = compact_text(str(ext.get("title") or ""), max_chars=60)
        combined_candidates.append({
            "kind": "external_search",
            "title": ext_title,
            "summary": ext_title,
            "sources": [str(ext.get("source") or "").strip()] if ext.get("source") else [],
            "url": str(ext.get("url") or "").strip(),
            "category": "",
            "tag": "",
            "fp": "",
            "weight": 0.0,
        })

    api_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")

    # 僅保留研判與各方議論所需之精簡欄位：移除未使用的媒體名、重複標題/摘要，既有議題改用短代號反查
    existing_alias_map: dict[str, str] = {}
    compact_existing: list[dict[str, str]] = []
    for e_idx, it in enumerate(existing_items[:12]):
        real_id = str(it.get("id") or "").strip()
        if not real_id:
            continue
        alias = f"e{e_idx}"
        existing_alias_map[alias] = real_id
        entry: dict[str, str] = {
            "id": alias,
            "t": compact_text(str(it.get("issue_title") or ""), max_chars=26),
        }
        s_txt = compact_text(str(it.get("summary") or ""), max_chars=50)
        if s_txt and s_txt != entry["t"]:
            entry["s"] = s_txt
        compact_existing.append(entry)

    compact_candidates: list[dict[str, Any]] = []
    for i, c in enumerate(combined_candidates):
        kind = str(c.get("kind") or "").strip()
        t_txt = compact_text(str(c.get("title") or ""), max_chars=50)
        s_txt = compact_text(str(c.get("summary") or ""), max_chars=80)
        row: dict[str, Any] = {"idx": i}
        if kind == "bing_evidence" and s_txt:
            row["s"] = s_txt
        elif kind == "external_search":
            row["t"] = t_txt
            if s_txt and s_txt != t_txt:
                row["s"] = s_txt
        else:
            row["t"] = t_txt
            if s_txt and s_txt != t_txt:
                row["s"] = s_txt
        compact_candidates.append(row)

    compact_angles = [compact_text(str(a), max_chars=60) for a in google_angles[:4] if str(a).strip()]
    user_prompt = (
        "候選線索（t=標題,s=摘要）：\n"
        + json.dumps(compact_candidates, ensure_ascii=False, separators=(",", ":"))
        + ("\n交叉視角：\n" + "\n".join(f"- {a}" for a in compact_angles) if compact_angles else "")
        + "\n既有議題（id/t/s）：\n"
        + json.dumps(compact_existing, ensure_ascii=False, separators=(",", ":"))
    )

    client = create_genai_client(api_key)
    config = build_json_generation_config(
        system_instruction=system_instruction,
        temperature=0.15,
        thinking_level="LOW",
    )

    primary_topic_model = str(model or "").strip() or DEFAULT_PHENOMENON_MODEL
    if primary_topic_model in TOPIC_FALLBACK_MODELS:
        start_idx = TOPIC_FALLBACK_MODELS.index(primary_topic_model)
        topic_model_chain = list(TOPIC_FALLBACK_MODELS[start_idx:])
    else:
        topic_model_chain = [primary_topic_model, *TOPIC_FALLBACK_MODELS]

    try:
        response, used_model = call_with_fallback_chain(
            client,
            topic_model_chain,
            user_prompt,
            config,
            max_retries=max_retries,
            primary_max_retries=0,
        )
        raw_text = (getattr(response, "text", "") or "").strip()
        usage = extract_usage(response)
        parsed = _parse_issue_response(raw_text, len(combined_candidates))
        raw_matched_id = str(parsed.get("matched_existing_id") or "").strip()
        if raw_matched_id in existing_alias_map:
            parsed["matched_existing_id"] = existing_alias_map[raw_matched_id]
        print(f"[議題追蹤] 採用模型：{used_model}")
    except Exception as exc:
        _save_pool(pool_path, pool, now_iso, base_dt)
        print(f"[警告] 議題追蹤失敗：{exc}")
        return {
            "status": "error",
            "error": str(exc),
            "recorded": False,
            "issue_id": "",
            "topics_file": store_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    if not parsed["confirmed"] or not parsed["issue_title"]:
        _save_pool(pool_path, pool, now_iso, base_dt)
        return {
            "status": "not_confirmed",
            "prompt_source": prompt_source,
            "candidate_count": len(top_candidates),
            "external_count": len(external_evidence),
            "recorded": False,
            "issue_id": "",
            "topics_file": store_path.as_posix(),
            "usage": usage,
        }

    used_indices = parsed["related_indices"] or list(range(min(3, len(top_candidates))))
    for idx in used_indices:
        if 0 <= idx < len(top_candidates):
            k = str(top_candidates[idx].get("key") or "")
            if k in pool:
                pool[k]["weight"] = 0.2
                pool[k]["used_in_issue"] = True
    _save_pool(pool_path, pool, now_iso, base_dt)

    issue_id, saved_item = _upsert_issue(
        existing_items=existing_items,
        parsed=parsed,
        candidates=combined_candidates,
        external_evidence=external_evidence,
        now_dt=base_dt,
    )
    _save_topics_store(store_path, existing_items[:150], now_iso)

    return {
        "status": "ok",
        "prompt_source": prompt_source,
        "candidate_count": len(top_candidates),
        "external_count": len(external_evidence),
        "recorded": True,
        "issue_id": issue_id,
        "category": (saved_item or {}).get("category", ""),
        "tag": (saved_item or {}).get("tag", ""),
        "topics_file": store_path.as_posix(),
        "usage": usage,
    }
