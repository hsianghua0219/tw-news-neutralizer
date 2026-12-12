from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import re
from typing import Any

from google import genai
from google.genai import types

from external_search import fetch_dual_news_evidence
from gemini_core import (
    DEFAULT_PHENOMENON_MODEL,
    DEFAULT_PHENOMENON_PROMPT_FILE,
    TAIPEI_TZ,
    call_with_503_retry,
    compact_text_for_ai,
    extract_usage,
    load_prompt_text,
    now_taipei,
    resolve_api_key,
    resolve_path,
)

_DEFAULT_ISSUE_SYSTEM_INSTRUCTION = """{current_time} 公共事務與時事議題編輯。依循 BBC 編輯準則、公視製播準則與 Constructive Journalism，重公共利益、準確性與平衡，嚴禁幻覺、腦補或硬湊。

任務：
比對當批次報導、外部預查線索與既有議題，判斷是否有具長期結構、制度脈絡或實質大眾利益價值的公共議題正在形成或延續，並整合相關報導脈絡。單日最多聚焦 1 個核心議題。
- 符合既有議題：須具實質新進展、新數據或新表態方設 confirmed=true，填寫 matched_existing_id，更新 issue_title、60-120 字 summary 與精簡 perspectives，並在 related_indices 列出相關報導整數 idx；僅重複已收錄舊聞則跳過。
- 形成新公共議題：僅限涉及大眾利益、制度治理或跨群體影響之議題，設 confirmed=true，matched_existing_id 留空字串，填寫 10-22 字中性 issue_title、60-120 字客觀 summary 與精簡 perspectives（有對立寫各方立場，共識議題寫推動阻力／限制如成本預算、用地限制、境外壓力或既得利益阻礙，不硬湊反方），列出 related_indices 整數 idx。
- 缺乏公共價值、純零星雜訊或政黨派系／議會人事互動：confirmed=false，issue_title=""，summary=""，perspectives=[]，related_indices=[]。
- 禁止輸出 category 或 tag，分類與標籤由系統沿用上游或既有議題。

僅輸出 raw JSON（no markdown fence）：
{"confirmed":false,"matched_existing_id":"","issue_title":"","summary":"","perspectives":[],"related_indices":[]}"""

_CATEGORY_WEIGHT_MULTIPLIER: dict[str, float] = {
    "政治": 0.5,
}

MAX_TOPIC_SUMMARY_CHARS = 240
MAX_TOPIC_PERSPECTIVES = 8


def _sanitize_tag(raw: Any) -> str:
    tag = re.sub(r"\s+", "", str(raw or "").strip())
    return tag[:4] if len(tag) > 4 else tag


def _load_json_dict(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _write_json(path: Path, payload: dict[str, Any]) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path.as_posix()


def _load_topics_store(store_path: Path) -> tuple[list[dict[str, Any]], str]:
    data = _load_json_dict(store_path)
    updated_at = str(data.get("updated_at") or "").strip()
    items = data.get("topics")
    if isinstance(items, list):
        return [x for x in items if isinstance(x, dict)], updated_at
    return [], updated_at


def _save_topics_store(store_path: Path, items: list[dict[str, Any]], updated_at: str) -> str:
    return _write_json(
        store_path,
        {
            "updated_at": updated_at,
            "count": len(items),
            "topics": items,
        },
    )


def _parse_iso_dt(raw_dt: Any) -> datetime | None:
    text = str(raw_dt or "").strip()
    if not text:
        return None
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        return dt.astimezone(TAIPEI_TZ) if dt.tzinfo else dt.replace(tzinfo=TAIPEI_TZ)
    except ValueError:
        return None


def _to_taipei_date_str(raw_dt: Any) -> str:
    dt = _parse_iso_dt(raw_dt)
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
    data = _load_json_dict(pool_path)
    raw_items = data.get("items")
    if not isinstance(raw_items, dict):
        return {}
    clean: dict[str, dict[str, Any]] = {}
    for k, v in raw_items.items():
        if isinstance(k, str) and isinstance(v, dict):
            clean[k] = v
    return clean


def _save_pool(pool_path: Path, pool: dict[str, dict[str, Any]], updated_at: str, base_dt: datetime) -> str:
    kept: list[tuple[str, dict[str, Any]]] = []
    for k, v in pool.items():
        weight = float(v.get("weight") or 0.0)
        last_dt = _parse_iso_dt(v.get("updated_at"))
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
    return _write_json(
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
        clean_title = compact_text_for_ai(str(title or ""), max_chars=90)
        clean_summary = compact_text_for_ai(str(summary or ""), max_chars=220)
        if not clean_title and not clean_summary:
            return ""
        key = fp or url or f"{clean_title[:30]}|{clean_summary[:30]}"
        entry = pool.get(key) or {
            "key": key,
            "fp": fp,
            "title": compact_text_for_ai(clean_title or clean_summary, max_chars=45),
            "summary": compact_text_for_ai(clean_summary or clean_title, max_chars=110),
            "category": str(category or "").strip(),
            "tag": _sanitize_tag(tag),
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

        if entry.get("used_in_issue"):
            effective_delta = 0.1
        elif not has_public_value:
            effective_delta = 0.1
        else:
            raw_delta = max(0.5, weight_delta + (new_src_added * 0.25))
            effective_delta = max(0.25, _apply_category_multiplier(raw_delta, resolved_cat))

        entry["weight"] = round(float(entry.get("weight") or 0.0) + effective_delta, 2)
        entry["hits"] = int(entry.get("hits") or 0) + 1
        if clean_title:
            entry["title"] = compact_text_for_ai(clean_title, max_chars=45)
        if clean_summary:
            entry["summary"] = compact_text_for_ai(clean_summary, max_chars=110)
        if category and not entry.get("category"):
            entry["category"] = str(category).strip()
        if tag and not entry.get("tag"):
            entry["tag"] = _sanitize_tag(tag)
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


def _fetch_external_evidence_by_keywords(
    keywords: list[str],
    per_keyword_limit: int = 3,
    timeout_sec: float = 8.0,
    enable_fulltext: bool = False,
) -> dict[str, Any]:
    return fetch_dual_news_evidence(
        keywords=keywords,
        per_keyword_limit=per_keyword_limit,
        max_links=6,
        enable_fulltext=enable_fulltext,
        max_fulltext_items=2,
        timeout_sec=timeout_sec,
    )


def _resolve_category_and_tag(
    existing_item: dict[str, Any] | None,
    candidates: list[dict[str, Any]],
    related_indices: list[int],
) -> tuple[str, str]:
    if existing_item is not None:
        ex_cat = str(existing_item.get("category") or "").strip()
        ex_tag = _sanitize_tag(existing_item.get("tag"))
        if ex_cat or ex_tag:
            return ex_cat or "社會", ex_tag

    for idx in related_indices:
        if 0 <= idx < len(candidates):
            c = candidates[idx]
            if c.get("category") or c.get("tag"):
                return c.get("category") or "社會", _sanitize_tag(c.get("tag"))

    for c in candidates:
        if c.get("category") or c.get("tag"):
            return c.get("category") or "社會", _sanitize_tag(c.get("tag"))

    return "社會", ""


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("議題模型回傳空白內容")
    if text.startswith("```"):
        text = "\n".join(line for line in text.splitlines() if not line.strip().startswith("```")).strip()

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            parsed = json.loads(text[start : end + 1])
        else:
            raise

    if isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
        parsed = parsed[0]

    if not isinstance(parsed, dict):
        raise ValueError("議題模型回傳非 JSON 物件")
    return parsed


def _normalize_perspectives(raw_persp: Any) -> list[str]:
    if isinstance(raw_persp, list):
        items = raw_persp
    elif isinstance(raw_persp, dict):
        items = []
        for v in raw_persp.values():
            if isinstance(v, list):
                items.extend(v)
            elif v:
                items.append(v)
    elif raw_persp:
        items = [raw_persp]
    else:
        items = []

    out: list[str] = []
    for p in items:
        cleaned = compact_text_for_ai(str(p or ""), max_chars=140)
        if cleaned and cleaned not in out:
            out.append(cleaned)
    return out


def _merge_topic_summary(old_summary: str, new_summary: str, fallback_summary: str) -> str:
    old_clean = compact_text_for_ai(str(old_summary or ""), max_chars=MAX_TOPIC_SUMMARY_CHARS)
    new_clean = compact_text_for_ai(str(new_summary or ""), max_chars=MAX_TOPIC_SUMMARY_CHARS)
    fb_clean = compact_text_for_ai(str(fallback_summary or ""), max_chars=MAX_TOPIC_SUMMARY_CHARS)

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
    # 超過上限時保留舊脈絡前段＋新進展重點，避免整段被洗掉
    keep_old = max(80, MAX_TOPIC_SUMMARY_CHARS - len(new_clean) - 2)
    return f"{old_clean[:keep_old].rstrip('；，。 ')}；{new_clean}"[:MAX_TOPIC_SUMMARY_CHARS]


def _merge_topic_perspectives(old_persp: Any, new_persp: Any) -> list[str]:
    old_list = _normalize_perspectives(old_persp)
    new_list = _normalize_perspectives(new_persp)
    merged: list[str] = []
    for item in old_list + new_list:
        if item not in merged:
            merged.append(item)
    return merged[:MAX_TOPIC_PERSPECTIVES]


def _parse_issue_response(raw_text: str, candidate_count: int) -> dict[str, Any]:
    parsed = _extract_json_object(raw_text)

    confirmed = bool(parsed.get("confirmed", False))
    matched_id = str(parsed.get("matched_existing_id") or "").strip()
    issue_title = compact_text_for_ai(str(parsed.get("issue_title") or parsed.get("title") or ""), max_chars=30)
    summary = compact_text_for_ai(str(parsed.get("summary") or ""), max_chars=180)
    perspectives = _normalize_perspectives(parsed.get("perspectives"))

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
    base_dt = run_dt or now_taipei()
    now_iso = base_dt.isoformat(timespec="seconds")
    today_str = base_dt.astimezone(TAIPEI_TZ).strftime("%Y-%m-%d")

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

    keywords = _collect_search_keywords_from_top(top_candidates, max_keywords=4)
    ev_bundle = _fetch_external_evidence_by_keywords(
        keywords,
        per_keyword_limit=3,
        enable_fulltext=enable_fulltext,
    )
    external_evidence = ev_bundle["legacy_items"]
    bing_notes = ev_bundle["bing_notes"]
    google_angles = ev_bundle["google_angles"]

    combined_candidates: list[dict[str, Any]] = list(top_candidates)
    for note in bing_notes[:3]:
        combined_candidates.append({
            "kind": "bing_evidence",
            "title": compact_text_for_ai(note, max_chars=70),
            "summary": compact_text_for_ai(f"Bing 對照線索：{note}", max_chars=150),
            "sources": ["Bing新聞"],
            "url": "",
            "category": "",
            "tag": "",
            "fp": "",
            "weight": 0.0,
        })
    for ext in external_evidence[:6]:
        kw = str(ext.get("keyword") or "").strip()
        ext_title = compact_text_for_ai(str(ext.get("title") or ""), max_chars=80)
        combined_candidates.append({
            "kind": "external_search",
            "title": ext_title,
            "summary": compact_text_for_ai(
                f"關鍵字「{kw}」外部預查線索：{ext_title}" if kw else ext_title,
                max_chars=140,
            ),
            "sources": [str(ext.get("source") or "").strip()] if ext.get("source") else [],
            "url": str(ext.get("url") or "").strip(),
            "category": "",
            "tag": "",
            "fp": "",
            "weight": 0.0,
        })

    api_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    try:
        raw_prompt, prompt_source = load_prompt_text(prompt_file)
        system_instruction = raw_prompt.replace("{current_time}", base_dt.strftime("%Y-%m-%d %H:%M"))
    except Exception:
        system_instruction = _DEFAULT_ISSUE_SYSTEM_INSTRUCTION.replace(
            "{current_time}", base_dt.strftime("%Y-%m-%d %H:%M")
        )
        prompt_source = "built_in_default"

    compact_existing = [
        {
            "id": str(it.get("id") or ""),
            "category": str(it.get("category") or ""),
            "tag": str(it.get("tag") or ""),
            "issue_title": compact_text_for_ai(str(it.get("issue_title") or ""), max_chars=30),
            "summary": compact_text_for_ai(str(it.get("summary") or ""), max_chars=140),
            "report_count": int(it.get("report_count") or 1),
        }
        for it in existing_items[:20]
    ]

    compact_candidates = [
        {
            "idx": i,
            "title": compact_text_for_ai(str(c.get("title") or ""), max_chars=60),
            "summary": compact_text_for_ai(str(c.get("summary") or ""), max_chars=130),
            "weight": c.get("weight", 0.0),
            "sources": c.get("sources", []),
            "url": c.get("url", ""),
            "category": c.get("category", ""),
            "tag": c.get("tag", ""),
        }
        for i, c in enumerate(combined_candidates)
    ]

    user_prompt = (
        "以下為累積權重最高的候選報導與外部預查線索（單日最多產出 1 個議題，未入選高分候選會留待隔日排隊）：\n\n"
        "高權重候選清單：\n"
        + json.dumps(compact_candidates, ensure_ascii=False, separators=(",", ":"))
        + ("\n\nGoogle 新聞交叉視角：\n" + "\n".join(f"- {a}" for a in google_angles) if google_angles else "")
        + "\n\n既有議題清單（勿重新生成 category 或 tag）：\n"
        + json.dumps(compact_existing, ensure_ascii=False, separators=(",", ":"))
    )

    client = genai.Client(api_key=api_key)
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.15,
        response_mime_type="application/json",
    )

    try:
        response = call_with_503_retry(client, model, user_prompt, config, max_retries)
        raw_text = (getattr(response, "text", "") or "").strip()
        usage = extract_usage(response)
        parsed = _parse_issue_response(raw_text, len(combined_candidates))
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