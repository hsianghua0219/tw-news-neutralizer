from __future__ import annotations

from datetime import datetime, timedelta
import hashlib
import json
from pathlib import Path
import re
from typing import Any

from gemini_core import (
    DEFAULT_WRITER_MODEL,
    TAIPEI_TZ,
    now_taipei,
    resolve_path,
)


def sanitize_fp_filename(fp: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', "＿", (fp or "").strip())
    cleaned = re.sub(r"\s+", "_", cleaned).strip(" .")
    return f"{cleaned or 'unknown_fp'}.json"


def sanitize_slot_name(slot: str | None) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', "_", (slot or "").strip())
    cleaned = re.sub(r"\s+", "_", cleaned).strip(" .")
    return cleaned or now_taipei().strftime("run_%H%M")


def _write_json_file(target: Path, payload: dict[str, Any]) -> str:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return target.as_posix()


def _resolve_dt_from_candidates(*raw_values: Any) -> datetime:
    for raw in raw_values:
        if isinstance(raw, str) and raw.strip():
            try:
                dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
                return dt.astimezone(TAIPEI_TZ) if dt.tzinfo else dt.replace(tzinfo=TAIPEI_TZ)
            except ValueError:
                continue
    return now_taipei()


def extract_valid_sources(item: dict[str, Any], art: dict[str, Any] | None = None) -> list[dict[str, str]]:
    """萃取具備有效網址的來源，排除重複連結。"""
    art = art or {}
    candidates: list[tuple[str, Any]] = []
    primary = (
        item.get("primary")
        or item.get("primary_source")
        or art.get("primary")
        or art.get("primary_source")
    )
    if primary:
        candidates.append(("主來源", primary))

    for tag, key in (
        ("多源補充", "supplemental_refs"),
        ("相關報導", "related_coverage"),
        ("參考來源", "sources"),
    ):
        for owner in (item, art):
            arr = owner.get(key)
            if isinstance(arr, list):
                for entry in arr:
                    candidates.append((tag, entry))

    seen_urls: set[str] = set()
    valid: list[dict[str, str]] = []
    for tag, entry in candidates:
        if not isinstance(entry, dict):
            continue
        raw_url = str(entry.get("url") or entry.get("link") or entry.get("href") or "").strip()
        if not raw_url.startswith(("http://", "https://")):
            continue
        norm_key = raw_url.rstrip("/").lower()
        if norm_key in seen_urls:
            continue
        seen_urls.add(norm_key)
        valid.append({
            "tag": tag,
            "source": str(entry.get("source") or entry.get("publisher") or "來源").strip(),
            "title": str(entry.get("title") or entry.get("headline") or raw_url).strip(),
            "url": raw_url,
            "published_at": str(entry.get("published_at") or "").strip(),
        })
    return valid


def _normalize_side(side_obj: Any, fallback_label: str) -> dict[str, Any]:
    d = side_obj if isinstance(side_obj, dict) else {}
    raw_points = d.get("points") if isinstance(d.get("points"), list) else []
    points = [str(p).strip() for p in raw_points if str(p).strip()]
    return {
        "label": str(d.get("label") or fallback_label).strip() or fallback_label,
        "points": points,
    }


def _has_expandable_edition_body(background: str, side_a: dict[str, Any], side_b: dict[str, Any]) -> bool:
    """檢查正刊是否具備可展開的完整脈絡或正反論點，避免議題式短摘要誤成殘缺正刊。"""
    a_pts = side_a.get("points") or []
    b_pts = side_b.get("points") or []
    has_perspectives = bool(a_pts) or bool(b_pts)
    return len(background.strip()) >= 80 or (len(background.strip()) >= 35 and has_perspectives)


def _build_digest_canonical(
    ev: dict[str, Any],
    fp: str,
    run_label: str,
    base_dt: datetime,
    art_dt: datetime,
    article_rel_path: str,
) -> dict[str, Any]:
    primary = ev.get("primary") or {}
    title = str(ev.get("title") or primary.get("title") or "未命名摘要").strip()
    digest_text = str(ev.get("digest") or primary.get("summary") or title).strip()
    published_at = str(primary.get("published_at") or art_dt.isoformat()).strip()
    valid_sources = extract_valid_sources(ev)

    return {
        "fp": fp,
        "content_type": "digest",
        "slot": run_label,
        "generated_at": base_dt.isoformat(timespec="seconds"),
        "title": title,
        "category": str(ev.get("category") or "社會").strip(),
        "published_at": published_at,
        "background": digest_text,
        "perspectives": {
            "side_a": {"label": "重點摘要", "points": []},
            "side_b": {"label": "", "points": []},
        },
        "notice": "",
        "needs_followup": bool(ev.get("promote_to_edition", False)),
        "sources": valid_sources,
        "article_file": article_rel_path,
        "primary_source": primary,
        "supplemental_refs": ev.get("supplemental_refs") or [],
    }


def _build_edition_canonical(
    item: dict[str, Any],
    fp: str,
    run_label: str,
    base_dt: datetime,
    art_dt: datetime,
    article_rel_path: str,
) -> dict[str, Any]:
    art = item.get("article") if isinstance(item.get("article"), dict) else {}
    persp = art.get("perspectives") if isinstance(art.get("perspectives"), dict) else {}
    primary = item.get("primary") or item.get("primary_source") or {}

    title = str(art.get("title") or item.get("title") or "未命名正刊報導").strip() or "未命名正刊報導"
    published_at = str(
        art.get("published_at") or primary.get("published_at") or item.get("published_at") or art_dt.isoformat()
    ).strip()
    valid_sources = extract_valid_sources(item, art)

    background = str(art.get("background") or art.get("summary") or art.get("digest") or "").strip()
    side_a = _normalize_side(persp.get("side_a"), "相關方甲")
    side_b = _normalize_side(persp.get("side_b"), "相關方乙")

    # 議題式或結構不完整的正刊若缺少可展開內文，補齊背景或降級為完整 digest，避免前端出現無法展開的正刊卡片
    if not _has_expandable_edition_body(background, side_a, side_b):
        fallback_bg = background or str(primary.get("summary") or title).strip()
        return {
            "fp": fp,
            "content_type": "digest",
            "slot": run_label,
            "generated_at": base_dt.isoformat(timespec="seconds"),
            "title": title,
            "category": str(art.get("category") or item.get("category") or "社會").strip(),
            "published_at": published_at,
            "background": fallback_bg,
            "perspectives": {
                "side_a": {"label": "重點摘要", "points": []},
                "side_b": {"label": "", "points": []},
            },
            "notice": str(art.get("notice") or "").strip(),
            "needs_followup": False,
            "sources": valid_sources,
            "article_file": article_rel_path,
            "primary_source": primary,
            "supplemental_refs": item.get("supplemental_refs") or [],
            "related_coverage": item.get("related_coverage") or [],
        }

    return {
        "fp": fp,
        "content_type": "edition",
        "slot": run_label,
        "generated_at": base_dt.isoformat(timespec="seconds"),
        "title": title,
        "category": str(art.get("category") or "社會").strip(),
        "published_at": published_at,
        "background": background,
        "perspectives": {
            "side_a": side_a,
            "side_b": side_b,
        },
        "notice": str(art.get("notice") or "").strip(),
        "needs_followup": bool(art.get("needs_followup", False)),
        "sources": valid_sources,
        "article_file": article_rel_path,
        "primary_source": primary,
        "supplemental_refs": item.get("supplemental_refs") or [],
        "related_coverage": item.get("related_coverage") or [],
    }


def _to_frontend_card(canonical: dict[str, Any]) -> dict[str, Any]:
    return {
        "fp": canonical["fp"],
        "content_type": canonical["content_type"],
        "title": canonical["title"],
        "category": canonical["category"],
        "published_at": canonical["published_at"],
        "background": canonical["background"],
        "perspectives": canonical["perspectives"],
        "notice": canonical["notice"],
        "needs_followup": canonical["needs_followup"],
        "sources": canonical["sources"],
        "article_file": canonical["article_file"],
    }


def _merge_daily_feed(feed_path: Path, yymmdd: str, run_label: str, base_dt: datetime, new_cards: list[dict[str, Any]]) -> int:
    """合併更新當日整合流 JSON，同一 fp 升級為正刊時平滑覆蓋舊摘要，其餘保留不遺失。"""
    existing_articles: list[dict[str, Any]] = []
    if feed_path.is_file():
        try:
            loaded = json.loads(feed_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and isinstance(loaded.get("articles"), list):
                existing_articles = loaded["articles"]
        except Exception:
            existing_articles = []

    by_fp: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    for old in existing_articles:
        if isinstance(old, dict) and old.get("fp"):
            fp = str(old["fp"])
            by_fp[fp] = old
            order.append(fp)

    for card in new_cards:
        fp = str(card["fp"])
        if fp in by_fp:
            by_fp[fp] = card
        else:
            by_fp[fp] = card
            order.insert(0, fp)

    merged_list = [by_fp[fp] for fp in order if fp in by_fp]
    payload = {
        "date": yymmdd,
        "slot": run_label,
        "generated_at": base_dt.isoformat(timespec="seconds"),
        "count": len(merged_list),
        "digest_count": sum(1 for x in merged_list if x.get("content_type") == "digest"),
        "edition_count": sum(1 for x in merged_list if x.get("content_type") == "edition"),
        "articles": merged_list,
    }
    _write_json_file(feed_path, payload)
    return len(merged_list)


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
) -> str:
    status_path = docs_root / "system_status.json"
    existing: dict[str, Any] = {}
    if status_path.is_file():
        try:
            loaded = json.loads(status_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                existing = loaded
        except Exception:
            existing = {}

    now_iso = run_dt.isoformat(timespec="seconds")
    run_tokens = int((total_usage or {}).get("total_tokens") or 0)

    reset_hour = min(23, max(0, int(daily_reset_hour or 0)))
    shifted_dt = run_dt.astimezone(TAIPEI_TZ)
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

    cleaned_runs: list[dict[str, Any]] = []
    for raw_item in existing.get("recent_editions") or []:
        if not isinstance(raw_item, dict):
            continue
        item_date = str(raw_item.get("date") or "").strip()
        item_slot = str(raw_item.get("slot") or "").strip()
        if item_date == yymmdd and item_slot == run_label:
            continue
        cleaned_item = {
            "date": item_date,
            "cycle_date": str(raw_item.get("cycle_date") or item_date).strip(),
            "slot": item_slot,
            "generated_at": str(raw_item.get("generated_at") or "").strip(),
            "article_count": int(raw_item.get("article_count") or 0),
            "digest_count": int(raw_item.get("digest_count") or 0),
            "edition_count": int(raw_item.get("edition_count") or 0),
            "total_tokens": int(raw_item.get("total_tokens") or 0),
            "edition_file": str(raw_item.get("edition_file") or "").strip(),
        }
        cleaned_runs.append(cleaned_item)

    history_runs = [entry, *cleaned_runs][:36]

    prev_total = int(existing.get("edition_total_count") or 0)
    if prev_total <= 0 and cleaned_runs:
        prev_total = sum(int(x.get("edition_count") or 0) for x in cleaned_runs)
    edition_total_count = prev_total + int(edition_count)

    monthly_usage: dict[str, int] = {
        str(k): int(v or 0)
        for k, v in (existing.get("monthly_usage") or {}).items()
        if str(k).strip()
    }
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
    prev_run_tokens = int((prev_same_run or {}).get("total_tokens") or 0)
    prev_run_ym = str((prev_same_run or {}).get("cycle_date") or (prev_same_run or {}).get("date") or "")[:5]

    if prev_run_ym and prev_run_ym in monthly_usage:
        monthly_usage[prev_run_ym] = max(0, monthly_usage[prev_run_ym] - prev_run_tokens)

    monthly_usage[cycle_ym] = int(monthly_usage.get(cycle_ym) or 0) + run_tokens

    status_payload = {
        "updated_at": now_iso,
        "daily_reset_hour": reset_hour,
        "writer_model": writer_model,
        "latest_edition": entry,
        "latest_article_count": digest_count + edition_count,
        "edition_total_count": edition_total_count,
        "digest_count": digest_count,
        "edition_count": edition_count,
        "total_usage": total_usage or {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        "monthly_usage": monthly_usage,
        "recent_editions": history_runs,
    }
    _write_json_file(status_path, status_payload)
    return f"./{status_path.relative_to(docs_root.parent).as_posix()}"


def persist_stage1_digest(
    stage1_report: dict[str, Any],
    digest_output: str = "output/digest_preview.json",
) -> str:
    target = resolve_path(digest_output)
    return _write_json_file(target, stage1_report)


def persist_pipeline_outputs(
    stage1_report: dict[str, Any] | None,
    stage2_report: dict[str, Any] | None,
    docs_dir: str = "docs",
    slot: str | None = None,
    run_dt: datetime | None = None,
    daily_reset_hour: int = 0,
) -> dict[str, Any]:
    """
    統一寫入摘要（digest）與正刊長文（edition）：
    1. 單篇完整 JSON：docs/articles/YY/MM/DD/<fp>.json
    2. 當日合併前端 JSON：docs/editions/YY/MM/DD/latest.json
    3. 整體系統運作板塊：docs/system_status.json
    """
    base_dt = run_dt or now_taipei()
    yymmdd = base_dt.strftime("%y/%m/%d")
    run_label = sanitize_slot_name(slot)
    docs_root = resolve_path(docs_dir)

    edition_by_fp: dict[str, dict[str, Any]] = {}
    for item in (stage2_report or {}).get("articles") or []:
        if isinstance(item, dict) and item.get("status") == "ok" and isinstance(item.get("article"), dict):
            fp = str(item.get("fp") or "").strip()
            if fp:
                edition_by_fp[fp] = item

    saved_article_files: list[str] = []
    new_cards: list[dict[str, Any]] = []
    digest_saved = 0
    edition_saved = 0

    for ev in (stage1_report or {}).get("events") or []:
        if not isinstance(ev, dict):
            continue
        fp = str(ev.get("fp") or "").strip()
        if not fp or fp in edition_by_fp:
            continue
        primary = ev.get("primary") or {}
        art_dt = _resolve_dt_from_candidates(primary.get("published_at"))
        art_yymmdd = art_dt.strftime("%y/%m/%d")
        fp_filename = sanitize_fp_filename(fp)
        single_file = docs_root / "articles" / art_yymmdd / fp_filename
        single_rel = f"./articles/{art_yymmdd}/{fp_filename}"

        canonical = _build_digest_canonical(ev, fp, run_label, base_dt, art_dt, single_rel)
        _write_json_file(single_file, canonical)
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
        _write_json_file(single_file, canonical)
        saved_article_files.append(single_rel)
        item["article_file"] = single_rel
        new_cards.append(_to_frontend_card(canonical))
        if canonical["content_type"] == "edition":
            edition_saved += 1
        else:
            digest_saved += 1

    daily_feed_file = docs_root / "editions" / yymmdd / "latest.json"
    daily_feed_rel = f"./editions/{yymmdd}/latest.json"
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
    )

    return {
        "slot": run_label,
        "date": yymmdd,
        "edition_file": daily_feed_rel,
        "saved_article_files": saved_article_files,
        "saved_article_count": len(saved_article_files),
        "digest_saved_count": digest_saved,
        "edition_saved_count": edition_saved,
        "system_status_file": status_rel,
    }


def persist_pipeline_log(
    run_dt: datetime,
    slot: str,
    mode_label: str,
    collected: dict[str, Any] | None,
    stage1_report: dict[str, Any] | None,
    stage2_report: dict[str, Any] | None,
    phenomenon_report: dict[str, Any] | None = None,
    log_dir: str = "output",
) -> str:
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
    combined_tokens = (
        int(s1_usage.get("total_tokens") or 0)
        + int(s2_usage.get("total_tokens") or 0)
        + int(ph_usage.get("total_tokens") or 0)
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
            "candidate_count": len(col.get("candidates") or []),
            "source_stats": fetch_rep.get("source_stats") or [],
        },
        "stage1_log": {
            "event_count": len(s1.get("events") or []),
            "edition_candidate_count": int(s1.get("edition_candidate_count") or 0),
            "advertorial_skipped": int(s1.get("advertorial_skipped") or 0),
            "usage": s1_usage,
        },
        "stage2_log": {
            "total_events": int(s2.get("total_events") or 0),
            "edition_ok_count": int(s2.get("edition_ok_count") or 0),
            "failed_count": int(s2.get("failed_count") or 0),
            "skipped_advertorial_count": int(s2.get("skipped_advertorial_count") or 0),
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
            "total_tokens": combined_tokens,
        },
        "errors": errors,
    }

    log_file = resolve_path(log_dir) / yymmdd / f"{run_label}_log.json"
    return _write_json_file(log_file, log_payload)