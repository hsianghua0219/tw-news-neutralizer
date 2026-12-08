from __future__ import annotations

from datetime import datetime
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
    if cleaned:
        return cleaned
    h = now_taipei().hour
    if 5 <= h < 11:
        return "morning"
    if 11 <= h < 16:
        return "noon"
    if 16 <= h < 21:
        return "evening"
    return "night"


def _write_json_file(target: Path, payload: dict[str, Any]) -> str:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return target.as_posix()


def _resolve_article_dt(item_result: dict[str, Any], article: dict[str, Any]) -> datetime:
    primary = item_result.get("primary") or item_result.get("primary_source") or {}
    for raw in (
        article.get("published_at"),
        primary.get("published_at"),
        item_result.get("published_at"),
    ):
        if isinstance(raw, str) and raw.strip():
            try:
                dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
                return dt.astimezone(TAIPEI_TZ) if dt.tzinfo else dt.replace(tzinfo=TAIPEI_TZ)
            except ValueError:
                continue
    return now_taipei()


def extract_valid_sources(item: dict[str, Any], art: dict[str, Any]) -> list[dict[str, str]]:
    """萃取具備有效網址的來源，排除 id 誤植與重複連結。"""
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
        ("同事件補充", "supplemental_refs"),
        ("相關報導", "related_coverage"),
        ("參考來源", "sources"),
        ("引用來源", "citations"),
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
        raw_url = str(
            entry.get("url") or entry.get("link") or entry.get("href") or ""
        ).strip()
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


def _build_canonical_article(
    item: dict[str, Any],
    fp: str,
    slot_name: str,
    base_dt: datetime,
    art_dt: datetime,
    article_rel_path: str,
) -> dict[str, Any]:
    """統一標準化單篇文章的所有欄位與有效來源，供單篇歸檔與時段前端共用。"""
    art = item.get("article") if isinstance(item.get("article"), dict) else {}
    persp = art.get("perspectives") if isinstance(art.get("perspectives"), dict) else {}
    primary = item.get("primary") or item.get("primary_source") or {}

    title = str(art.get("title") or item.get("title") or "未命名報導").strip() or "未命名報導"
    published_at = str(
        art.get("published_at") or primary.get("published_at") or item.get("published_at") or art_dt.isoformat()
    ).strip()
    valid_sources = extract_valid_sources(item, art)

    return {
        "fp": fp,
        "mode": str(item.get("mode") or "offline_rss").strip(),
        "slot": slot_name,
        "generated_at": base_dt.isoformat(timespec="seconds"),
        "title": title,
        "category": str(art.get("category") or "綜合").strip(),
        "published_at": published_at,
        "background": str(art.get("background") or "").strip(),
        "perspectives": {
            "side_a": _normalize_side(persp.get("side_a"), "相關方甲"),
            "side_b": _normalize_side(persp.get("side_b"), "相關方乙"),
        },
        "notice": str(art.get("notice") or "").strip(),
        "needs_followup": bool(art.get("needs_followup", False)),
        "sources": valid_sources,
        "article_file": article_rel_path,
        # 以下為單篇完整歸檔保留的原始追蹤資訊
        "primary_source": primary,
        "supplemental_refs": item.get("supplemental_refs") or [],
        "related_coverage": item.get("related_coverage") or [],
    }


def _to_frontend_card(canonical: dict[str, Any]) -> dict[str, Any]:
    """從標準化文章物件抽取前端時段 JSON 需要的精簡欄位，省略原始追蹤冗餘。"""
    return {
        "fp": canonical["fp"],
        "title": canonical["title"],
        "category": canonical["category"],
        "mode": canonical["mode"],
        "published_at": canonical["published_at"],
        "background": canonical["background"],
        "perspectives": canonical["perspectives"],
        "notice": canonical["notice"],
        "needs_followup": canonical["needs_followup"],
        "sources": canonical["sources"],
        "article_file": canonical["article_file"],
    }


def _update_system_status(
    docs_root: Path,
    edition_rel_path: str,
    yymmdd: str,
    slot: str,
    writer_model: str,
    online_ok: int,
    offline_ok: int,
    total_usage: dict[str, int],
    article_count: int,
    run_dt: datetime,
) -> str:
    """更新 docs/system_status.json 供前端整體系統運作板塊使用。"""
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
    history_slots = list(existing.get("recent_editions") or [])
    entry = {
        "date": yymmdd,
        "slot": slot,
        "generated_at": now_iso,
        "article_count": article_count,
        "online_ok_count": online_ok,
        "offline_ok_count": offline_ok,
        "total_tokens": int((total_usage or {}).get("total_tokens") or 0),
        "edition_file": edition_rel_path,
    }
    history_slots = [x for x in history_slots if not (x.get("date") == yymmdd and x.get("slot") == slot)]
    history_slots.insert(0, entry)
    history_slots = history_slots[:28]

    status_payload = {
        "updated_at": now_iso,
        "writer_model": writer_model,
        "latest_edition": entry,
        "latest_article_count": article_count,
        "online_ok_count": online_ok,
        "offline_ok_count": offline_ok,
        "total_usage": total_usage or {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        "recent_editions": history_slots,
    }
    _write_json_file(status_path, status_payload)
    return f"./{status_path.relative_to(docs_root.parent).as_posix()}"


def persist_stage1_digest(
    stage1_report: dict[str, Any],
    digest_output: str = "output/digest_preview.json",
) -> str:
    """將第一階段 Scout 結果統一交由 article_writer 寫入暫存檔。"""
    target = resolve_path(digest_output)
    return _write_json_file(target, stage1_report)


def persist_stage2_outputs(
    stage2_report: dict[str, Any],
    docs_dir: str = "docs",
    slot: str | None = None,
    run_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    統一寫入：
    1. 單篇完整 JSON：docs/articles/YY/MM/DD/<fp>.json
    2. 時段前端 JSON：docs/editions/YY/MM/DD/<slot>.json（僅前端所需欄位）
    3. 整體系統運作板塊：docs/system_status.json
    """
    base_dt = run_dt or now_taipei()
    yymmdd = base_dt.strftime("%y/%m/%d")
    slot_name = sanitize_slot_name(slot)

    docs_root = resolve_path(docs_dir)
    editions_day_dir = docs_root / "editions" / yymmdd

    articles = stage2_report.get("articles") or []
    saved_article_files: list[str] = []
    frontend_cards: list[dict[str, Any]] = []

    for item in articles:
        if not isinstance(item, dict) or item.get("status") != "ok" or not isinstance(item.get("article"), dict):
            continue
        art = item["article"]
        title = str(art.get("title") or item.get("title") or "未命名報導").strip() or "未命名報導"
        primary = item.get("primary") or item.get("primary_source") or {}
        fp = str(item.get("fp") or "").strip()
        if not fp:
            seed = f"{title}|{primary.get('url', '')}"
            fp = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:12]

        art_dt = _resolve_article_dt(item, art)
        art_yymmdd = art_dt.strftime("%y/%m/%d")
        fp_filename = sanitize_fp_filename(fp)
        single_file = docs_root / "articles" / art_yymmdd / fp_filename
        single_rel = f"./articles/{art_yymmdd}/{fp_filename}"

        canonical = _build_canonical_article(
            item=item,
            fp=fp,
            slot_name=slot_name,
            base_dt=base_dt,
            art_dt=art_dt,
            article_rel_path=single_rel,
        )
        _write_json_file(single_file, canonical)
        saved_article_files.append(single_rel)
        item["article_file"] = single_rel

        frontend_cards.append(_to_frontend_card(canonical))

    edition_file = editions_day_dir / f"{slot_name}.json"
    edition_rel = f"./editions/{yymmdd}/{slot_name}.json"
    edition_payload = {
        "date": yymmdd,
        "slot": slot_name,
        "generated_at": base_dt.isoformat(timespec="seconds"),
        "count": len(frontend_cards),
        "articles": frontend_cards,
    }
    _write_json_file(edition_file, edition_payload)

    writer_model = str(stage2_report.get("writer_model") or DEFAULT_WRITER_MODEL)
    online_ok = int(stage2_report.get("online_ok_count") or 0)
    offline_ok = int(stage2_report.get("offline_ok_count") or 0)
    total_usage = stage2_report.get("total_usage") or {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

    status_rel = _update_system_status(
        docs_root=docs_root,
        edition_rel_path=edition_rel,
        yymmdd=yymmdd,
        slot=slot_name,
        writer_model=writer_model,
        online_ok=online_ok,
        offline_ok=offline_ok,
        total_usage=total_usage,
        article_count=len(frontend_cards),
        run_dt=base_dt,
    )

    return {
        "slot": slot_name,
        "date": yymmdd,
        "edition_file": edition_rel,
        "saved_article_files": saved_article_files,
        "saved_article_count": len(saved_article_files),
        "system_status_file": status_rel,
    }


def persist_pipeline_log(
    run_dt: datetime,
    slot: str,
    mode_label: str,
    collected: dict[str, Any] | None,
    stage1_report: dict[str, Any] | None,
    stage2_report: dict[str, Any] | None,
    log_dir: str = "output",
) -> str:
    """按 YY/MM/DD 寫入運行診斷日誌（抓取統計/查重/省略/報錯/Token），不存完整文章複本。"""
    yymmdd = run_dt.strftime("%y/%m/%d")
    slot_name = sanitize_slot_name(slot)
    col = collected or {}
    fetch_rep = col.get("fetch_report") if isinstance(col.get("fetch_report"), dict) else {}
    s1 = stage1_report or {}
    s2 = stage2_report or {}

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
            "mode": rec.get("mode"),
            "status": status,
            "usage": rec.get("usage") or {},
            "article_file": rec.get("article_file"),
            "error": err_msg or None,
        })
        if status == "error" or err_msg:
            errors.append({"stage": "stage2", "fp": fp, "mode": rec.get("mode"), "error": err_msg})

    s1_usage = s1.get("total_usage") or s1.get("usage") or {}
    s2_usage = s2.get("total_usage") or {}
    combined_tokens = int(s1_usage.get("total_tokens") or 0) + int(s2_usage.get("total_tokens") or 0)

    log_payload = {
        "date": yymmdd,
        "slot": slot_name,
        "mode": mode_label,
        "recorded_at": run_dt.isoformat(timespec="seconds"),
        "collection_log": {
            "raw_count": len(col.get("raw_items") or []),
            "already_published_skipped": int(col.get("already_published_count") or 0),
            "deduped_skipped": int(col.get("deduped_count") or 0),
            "filtered_out_skipped": int(col.get("filtered_out") or 0),
            "candidate_count": len(col.get("candidates") or []),
            "source_stats": fetch_rep.get("source_stats") or [],
            "skipped_items": [
                {
                    "title": x.get("title"),
                    "source": x.get("source"),
                    "url": x.get("url"),
                    "status": x.get("status"),
                }
                for x in (col.get("deduped_items") or [])
                if isinstance(x, dict)
            ],
        },
        "stage1_log": {
            "event_count": len(s1.get("events") or []),
            "usage": s1_usage,
        },
        "stage2_log": {
            "total_events": int(s2.get("total_events") or 0),
            "online_ok_count": int(s2.get("online_ok_count") or 0),
            "offline_ok_count": int(s2.get("offline_ok_count") or 0),
            "failed_count": int(s2.get("failed_count") or 0),
            "edition_file": s2.get("edition_file"),
            "system_status_file": s2.get("system_status_file"),
            "usage": s2_usage,
            "articles": article_trace,
        },
        "token_summary": {
            "stage1_tokens": int(s1_usage.get("total_tokens") or 0),
            "stage2_tokens": int(s2_usage.get("total_tokens") or 0),
            "total_tokens": combined_tokens,
        },
        "errors": errors,
    }

    log_file = resolve_path(log_dir) / yymmdd / f"{slot_name}_log.json"
    return _write_json_file(log_file, log_payload)
