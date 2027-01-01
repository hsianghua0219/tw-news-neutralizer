"""
Cloud Firestore 臨時資料庫每日一次寫回 GitHub 歸檔同步模組（兩階段提交）。

職責：
- 檢查 `sync_meta` 中的 `last_github_sync_at` / `last_github_sync_date` 與 `pipeline_write_state` 寫入鎖，
  確保每日僅同步一次且嚴禁在寫新文／寫入進行中時觸發。
- `--prepare`: 自 Firestore 讀出資料並嚴格依每筆記錄自身日期（`published_at` / `date`）輸出至
  `docs/articles/YY/MM/DD/<fp>.json`、`docs/editions/YY/MM/DD/latest.json`（僅限 `content_type == "edition"` 長文正刊，選讀 `digest` 不歸檔）、
  `docs/topics.json`、`docs/system_status.json`、`output/topic_candidate_pool.json` 與 `output/YY/MM/DD/<slot>_log.json`。
- `--finalize`: GitHub 推送成功後更新 `last_github_sync_at` 與 `last_github_sync_date`，標記已同步長文正刊並清理逾期待留天數的舊暫存文件（含逾期選讀與已合併條目）。
- `--abort`: 同步或推送失敗時僅解除 `sync_state` 鎖定，保留原 `last_github_sync_at` 供下次重試。
"""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta
import json
from pathlib import Path
import re
import sys
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from pipeline.publish import (
    _merge_daily_feed,
    _to_frontend_card,
    sanitize_fp_filename,
    sanitize_slot_name,
)
from pipeline.triage import DEDUP_STATE_DOC_ID, load_dedup_state
from tools.tool_ai import TAIPEI_TZ, get_site_tz, now_taipei, parse_iso_taipei
from tools.tool_firestore import get_firestore_client, is_firestore_configured
from tools.tool_storage import resolve_path, write_json_file

DEFAULT_MANIFEST_PATH = "output/.sync_manifest.json"
WRITE_LOCK_STALE_MINUTES = 30
SYNC_LOCK_STALE_MINUTES = 30
_ARTICLE_INTERNAL_KEYS = {"_doc_id", "synced_to_github", "date"}


def _parse_yymmdd_date(raw: Any) -> datetime | None:
    text = str(raw or "").strip()
    m = re.fullmatch(r"(\d{2})/(\d{2})/(\d{2})", text)
    if not m:
        return None
    yy, mm, dd = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        return datetime(2000 + yy, mm, dd, tzinfo=get_site_tz())
    except ValueError:
        return None


def resolve_strict_article_yymmdd(doc: dict[str, Any], row: dict[str, Any] | None = None) -> str:
    """嚴格依文章自身 `published_at`（次之文件欄位 `date`／`generated_at`）決定歸檔日期 `YY/MM/DD`。"""
    row = row or {}
    for iso_cand in (
        doc.get("published_at"),
        row.get("published_at"),
        (doc.get("primary_source") or {}).get("published_at") if isinstance(doc.get("primary_source"), dict) else "",
    ):
        dt = parse_iso_taipei(iso_cand)
        if dt is not None:
            return dt.strftime("%y/%m/%d")

    for ymd_cand in (row.get("date"), doc.get("date")):
        dt = _parse_yymmdd_date(ymd_cand)
        if dt is not None:
            return dt.strftime("%y/%m/%d")

    for iso_cand in (doc.get("generated_at"), row.get("updated_at"), doc.get("updated_at")):
        dt = parse_iso_taipei(iso_cand)
        if dt is not None:
            return dt.strftime("%y/%m/%d")

    raise ValueError(f"無法判斷文章歸檔日期（fp={doc.get('fp') or row.get('fp') or 'unknown'}）")


def resolve_strict_log_yymmdd(log_payload: dict[str, Any], row: dict[str, Any] | None = None) -> str:
    """嚴格依日誌自身 `date` / `recorded_at` 決定歸檔日期 `YY/MM/DD`。"""
    row = row or {}
    for ymd_cand in (log_payload.get("date"), row.get("date")):
        dt = _parse_yymmdd_date(ymd_cand)
        if dt is not None:
            return dt.strftime("%y/%m/%d")
    for iso_cand in (log_payload.get("recorded_at"), row.get("recorded_at")):
        dt = parse_iso_taipei(iso_cand)
        if dt is not None:
            return dt.strftime("%y/%m/%d")
    raise ValueError(f"無法判斷日誌歸檔日期（log_id={row.get('log_id') or 'unknown'}）")


def _is_lock_active(state_val: str, started_at_raw: str, stale_minutes: int, now_dt: datetime) -> bool:
    if not state_val:
        return False
    started_dt = parse_iso_taipei(started_at_raw)
    if started_dt is None:
        return True
    elapsed = (now_dt - started_dt).total_seconds() / 60.0
    return elapsed < stale_minutes


DEFAULT_SYNC_SLOTS: tuple[str, ...] = ("11:45", "19:15")


def _parse_sync_slots(raw_slots: str | tuple[str, ...] | list[str] | None) -> list[tuple[int, int, str]]:
    if raw_slots is None:
        items = list(DEFAULT_SYNC_SLOTS)
    elif isinstance(raw_slots, str):
        items = [s.strip() for s in raw_slots.split(",") if s.strip()]
    else:
        items = [str(s).strip() for s in raw_slots if str(s).strip()]

    parsed: list[tuple[int, int, str]] = []
    for item in items:
        m = re.fullmatch(r"(\d{1,2}):(\d{2})", item)
        if not m:
            continue
        hh, mm = int(m.group(1)), int(m.group(2))
        if 0 <= hh <= 23 and 0 <= mm <= 59:
            parsed.append((hh, mm, f"{hh:02d}{mm:02d}"))
    parsed.sort(key=lambda x: (x[0], x[1]))
    return parsed or [(11, 45, "1145"), (19, 15, "1915")]


def resolve_due_sync_checkpoint(
    base_dt: datetime,
    sync_slots: str | tuple[str, ...] | list[str] | None = None,
) -> tuple[datetime, str]:
    """
    依 `base_dt`（台北時間）回傳「最近一個已到達之歸檔時間點 `(checkpoint_dt, slot_code)`」，
    會同時檢查前一日與當日所有時段（例如 11:45、19:15），確保漏掉的時段也能在下一次工作流自動補歸檔。
    """
    local_dt = base_dt.astimezone(get_site_tz())
    slots = _parse_sync_slots(sync_slots)
    candidates: list[tuple[datetime, str]] = []
    for day_offset in (-1, 0):
        d = local_dt.date() + timedelta(days=day_offset)
        for hh, mm, code in slots:
            cp_dt = datetime(d.year, d.month, d.day, hh, mm, 0, tzinfo=get_site_tz())
            if cp_dt <= local_dt:
                candidates.append((cp_dt, f"{d.strftime('%Y-%m-%d')}_{code}"))
    candidates.sort(key=lambda x: x[0])
    return candidates[-1]


def resolve_due_sync_slot(
    base_dt: datetime,
    sync_slots: str | tuple[str, ...] | list[str] | None = None,
) -> str:
    """回傳截至 `base_dt`（台北時間）最近一個已到達的歸檔槽位代碼（例如 `2026-12-20_1145`）。"""
    _, slot_code = resolve_due_sync_checkpoint(base_dt, sync_slots=sync_slots)
    return slot_code


def _resolve_last_sync_datetime(meta: dict[str, str], sync_slots: str | tuple[str, ...] | list[str] | None = None) -> tuple[datetime | None, str]:
    last_at_dt = parse_iso_taipei(meta.get("last_github_sync_at"))
    explicit_slot = str(meta.get("last_github_sync_slot") or "").strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}_\d{4}", explicit_slot):
        explicit_slot = resolve_due_sync_slot(last_at_dt, sync_slots=sync_slots) if last_at_dt is not None else ""

    if last_at_dt is None:
        last_date = str(meta.get("last_github_sync_date") or "").strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", last_date):
            slots = _parse_sync_slots(sync_slots)
            hh, mm, code = slots[0]
            y, m, d = (int(x) for x in last_date.split("-"))
            last_at_dt = datetime(y, m, d, hh, mm, 0, tzinfo=get_site_tz())
            if not explicit_slot:
                explicit_slot = f"{last_date}_{code}"

    return last_at_dt, explicit_slot


def check_should_sync(
    meta: dict[str, str],
    now_dt: datetime | None = None,
    *,
    force: bool = False,
    sync_hour: int = 0,
    sync_slots: str | tuple[str, ...] | list[str] | None = None,
) -> tuple[bool, str]:
    """
    依 `sync_meta` 的上次歸檔時間 (`last_github_sync_at`) 比對最近已到的歸檔時段（預設 11:45 / 19:15）：
    - 已到達時段且上次歸檔時間早於該時段（尚未歸過）-> 觸發歸檔
    - 上次歸檔時間已大於等於該時段（已歸過）-> 略過
    """
    base_dt = (now_dt or now_taipei()).astimezone(get_site_tz())

    write_state = str(meta.get("pipeline_write_state") or "").strip().lower()
    if write_state == "writing" and _is_lock_active(
        write_state,
        str(meta.get("pipeline_write_started_at") or ""),
        WRITE_LOCK_STALE_MINUTES,
        base_dt,
    ):
        return False, "pipeline_writing_in_progress"

    sync_state = str(meta.get("sync_state") or "").strip().lower()
    if sync_state == "syncing" and _is_lock_active(
        sync_state,
        str(meta.get("sync_started_at") or ""),
        SYNC_LOCK_STALE_MINUTES,
        base_dt,
    ):
        return False, "sync_already_in_progress"

    if force:
        return True, "forced"

    safe_hour = min(23, max(0, int(sync_hour or 0)))
    if base_dt.hour < safe_hour:
        return False, f"before_sync_hour_{safe_hour:02d}"

    checkpoint_dt, target_slot = resolve_due_sync_checkpoint(base_dt, sync_slots=sync_slots)
    last_sync_dt, last_slot = _resolve_last_sync_datetime(meta, sync_slots=sync_slots)

    if last_sync_dt is not None and last_sync_dt >= checkpoint_dt:
        return False, f"already_synced_slot_{target_slot}"
    if last_sync_dt is None and last_slot and last_slot >= target_slot:
        return False, f"already_synced_slot_{target_slot}"

    return True, f"due_slot_{target_slot}"


def prepare_github_archive(
    *,
    docs_dir: str = "docs",
    log_dir: str = "output",
    pool_file: str = "output/topic_candidate_pool.json",
    manifest_file: str = DEFAULT_MANIFEST_PATH,
    now_dt: datetime | None = None,
    force: bool = False,
    sync_hour: int = 0,
    sync_slots: str | tuple[str, ...] | list[str] | None = None,
) -> dict[str, Any]:
    """
    第一階段：檢查鎖與尖峰歸檔時段（11:45 / 19:15），若符合條件則將 Firestore 資料依嚴格日期輸出至本地歸檔目錄。
    """
    if not is_firestore_configured(require_write=True):
        return {"should_sync": False, "reason": "firestore_not_configured"}

    base_dt = (now_dt or now_taipei()).astimezone(get_site_tz())
    now_iso = base_dt.isoformat(timespec="seconds")
    today_str = base_dt.strftime("%Y-%m-%d")

    client = get_firestore_client(require_write=True)
    meta = client.get_sync_meta()
    should_sync, reason = check_should_sync(
        meta,
        now_dt=base_dt,
        force=force,
        sync_hour=sync_hour,
        sync_slots=sync_slots,
    )
    if not should_sync:
        print(f"[歸檔同步略過] 原因：{reason}（最後同步：{meta.get('last_github_sync_at') or '尚未'}）")
        return {
            "should_sync": False,
            "reason": reason,
            "last_github_sync_at": meta.get("last_github_sync_at") or "",
        }
    target_slot = resolve_due_sync_slot(base_dt, sync_slots=sync_slots)

    client.set_sync_meta({"sync_state": "syncing", "sync_started_at": now_iso}, updated_at=now_iso)
    try:
        return _prepare_github_archive_locked(
            client=client,
            meta=meta,
            reason=reason,
            target_slot=target_slot,
            base_dt=base_dt,
            now_iso=now_iso,
            today_str=today_str,
            docs_dir=docs_dir,
            log_dir=log_dir,
            pool_file=pool_file,
            manifest_file=manifest_file,
        )
    except Exception:
        try:
            client.set_sync_meta({"sync_state": "idle"}, updated_at=now_iso)
        except Exception:
            pass
        raise


def _prepare_github_archive_locked(
    *,
    client: Any,
    meta: dict[str, Any],
    reason: str,
    target_slot: str,
    base_dt: datetime,
    now_iso: str,
    today_str: str,
    docs_dir: str,
    log_dir: str,
    pool_file: str,
    manifest_file: str,
) -> dict[str, Any]:
    recheck_meta = client.get_sync_meta()
    if str(recheck_meta.get("pipeline_write_state") or "").strip().lower() == "writing" and _is_lock_active(
        "writing",
        str(recheck_meta.get("pipeline_write_started_at") or ""),
        WRITE_LOCK_STALE_MINUTES,
        base_dt,
    ):
        client.set_sync_meta({"sync_state": "idle"}, updated_at=now_iso)
        return {"should_sync": False, "reason": "pipeline_writing_race_detected"}

    article_docs = client.list_collection_docs("articles")
    topic_docs = client.list_collection_docs("topics")
    status_doc = client.get_document("system_status", "main") or {}
    pool_docs = client.list_collection_docs("topic_pool")
    log_docs = client.list_collection_docs("run_logs")
    dedup_state = load_dedup_state(now_dt=base_dt)
    merged_fps = {
        str(k).strip()
        for k in (dedup_state.get("merged_fps") or {}).keys()
        if str(k).strip()
    }

    docs_root = resolve_path(docs_dir)
    log_root = resolve_path(log_dir)

    # 1. 嚴格依文章自身 published_at / date 寫回長文正刊（content_type == "edition"）；選讀（digest）不推進 GitHub 歸檔
    cards_by_date: dict[str, list[dict[str, Any]]] = {}
    exported_fps: list[str] = []
    articles_exported = 0
    skipped_merged_articles = 0
    skipped_digest_articles = 0
    for raw_doc in article_docs:
        if not isinstance(raw_doc, dict):
            continue
        fp = str(raw_doc.get("fp") or "").strip()
        if not fp:
            continue
        if fp in merged_fps:
            skipped_merged_articles += 1
            continue
        content_type = str(raw_doc.get("content_type") or "digest").strip().lower()
        if content_type != "edition":
            skipped_digest_articles += 1
            continue
        doc = {k: v for k, v in raw_doc.items() if k not in _ARTICLE_INTERNAL_KEYS}
        doc["fp"] = fp
        doc["content_type"] = "edition"
        if not doc.get("category"):
            doc["category"] = "社會"

        art_yymmdd = resolve_strict_article_yymmdd(doc, raw_doc)
        fp_filename = sanitize_fp_filename(fp)
        single_rel = f"./articles/{art_yymmdd}/{fp_filename}"
        doc["article_file"] = single_rel
        single_path = docs_root / "articles" / art_yymmdd / fp_filename
        write_json_file(single_path, doc)

        cards_by_date.setdefault(art_yymmdd, []).append(_to_frontend_card(doc))
        exported_fps.append(fp)
        articles_exported += 1

    editions_rebuilt = 0
    for art_yymmdd, cards in sorted(cards_by_date.items()):
        feed_file = docs_root / "editions" / art_yymmdd / "latest.json"
        _merge_daily_feed(feed_file, art_yymmdd, "daily_sync", base_dt, cards)
        editions_rebuilt += 1

    # 2. 寫回 docs/topics.json
    topics_list: list[dict[str, Any]] = []
    for raw_topic in topic_docs:
        if not isinstance(raw_topic, dict):
            continue
        clean_topic = {k: v for k, v in raw_topic.items() if k != "_doc_id"}
        if clean_topic.get("id") or clean_topic.get("issue_title"):
            topics_list.append(clean_topic)
    topics_list.sort(key=lambda x: str(x.get("updated_at") or x.get("created_at") or ""), reverse=True)
    topics_updated_at = str(meta.get("topics_updated_at") or now_iso).strip()
    if topics_list or (docs_root / "topics.json").exists():
        write_json_file(
            docs_root / "topics.json",
            {"updated_at": topics_updated_at, "count": len(topics_list), "topics": topics_list},
        )

    # 3. 寫回 docs/system_status.json（含本次同步時間；排除不寫回 GitHub 的 ai_summary_24h）
    status_payload = {
        k: v for k, v in status_doc.items()
        if k not in ("_doc_id", "ai_summary_24h")
    }
    if status_payload:
        status_payload["last_github_sync_at"] = now_iso
        write_json_file(docs_root / "system_status.json", status_payload)

    # 4. 寫回 output/topic_candidate_pool.json
    pool_items: dict[str, dict[str, Any]] = {}
    for raw_pool in pool_docs:
        if not isinstance(raw_pool, dict):
            continue
        k = str(raw_pool.get("key") or "").strip()
        item_obj = raw_pool.get("item") if isinstance(raw_pool.get("item"), dict) else None
        if k and item_obj is not None:
            pool_items[k] = item_obj
    if pool_items:
        write_json_file(
            resolve_path(pool_file),
            {"updated_at": now_iso, "count": len(pool_items), "items": pool_items},
        )

    # 5. 嚴格依每筆 log 自身日期寫回 output/YY/MM/DD/<slot>_log.json
    exported_log_ids: list[str] = []
    logs_exported = 0
    for raw_log in log_docs:
        if not isinstance(raw_log, dict):
            continue
        log_payload = raw_log.get("log_data") if isinstance(raw_log.get("log_data"), dict) else {}
        if not log_payload:
            log_payload = {
                "date": str(raw_log.get("date") or "").strip(),
                "slot": str(raw_log.get("slot") or "").strip(),
                "mode": str(raw_log.get("mode") or "").strip(),
                "recorded_at": str(raw_log.get("recorded_at") or "").strip(),
            }
        log_yymmdd = resolve_strict_log_yymmdd(log_payload, raw_log)
        slot_name = sanitize_slot_name(str(log_payload.get("slot") or raw_log.get("slot") or raw_log.get("log_id") or ""))
        log_path = log_root / log_yymmdd / f"{slot_name}_log.json"
        write_json_file(log_path, log_payload)
        log_id = str(raw_log.get("log_id") or raw_log.get("_doc_id") or "").strip()
        if log_id:
            exported_log_ids.append(log_id)
        logs_exported += 1

    manifest = {
        "sync_at": now_iso,
        "sync_date": today_str,
        "sync_slot": target_slot,
        "reason": reason,
        "articles_exported": articles_exported,
        "skipped_digest_articles": skipped_digest_articles,
        "skipped_merged_articles": skipped_merged_articles,
        "editions_rebuilt": editions_rebuilt,
        "topics_exported": len(topics_list),
        "logs_exported": logs_exported,
        "exported_fps": exported_fps,
        "exported_log_ids": exported_log_ids,
    }
    write_json_file(resolve_path(manifest_file), manifest)
    notes: list[str] = []
    if skipped_digest_articles:
        notes.append(f"略過選讀不歸檔 {skipped_digest_articles} 篇")
    if skipped_merged_articles:
        notes.append(f"略過已合併 {skipped_merged_articles} 篇")
    note_str = f"（{'、'.join(notes)}）" if notes else ""
    print(
        f"[每日同步準備完成] 長文正刊 {articles_exported} 篇{note_str}（依日期重建 {editions_rebuilt} 份 daily feed）、"
        f"議題 {len(topics_list)} 筆、日誌 {logs_exported} 筆"
    )
    return {"should_sync": True, **manifest}


def finalize_github_archive(
    *,
    manifest_file: str = DEFAULT_MANIFEST_PATH,
    retain_article_days: int = 1,
    retain_log_days: int = 1,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    第二階段：GitHub 推送完成後，標記已同步、依留存天數清理已歸檔舊暫存文件並寫入 `last_github_sync_at`。
    """
    if not is_firestore_configured(require_write=True):
        return {"finalized": False, "reason": "firestore_not_configured"}

    manifest_path = resolve_path(manifest_file)
    if not manifest_path.is_file():
        return {"finalized": False, "reason": "manifest_not_found"}

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    base_dt = (now_dt or now_taipei()).astimezone(get_site_tz())
    sync_at = str(manifest.get("sync_at") or base_dt.isoformat(timespec="seconds"))
    sync_date = str(manifest.get("sync_date") or base_dt.strftime("%Y-%m-%d"))
    exported_fps = {str(x).strip() for x in (manifest.get("exported_fps") or []) if str(x).strip()}
    exported_log_ids = {str(x).strip() for x in (manifest.get("exported_log_ids") or []) if str(x).strip()}

    client = get_firestore_client(require_write=True)
    meta_now = client.get_sync_meta()
    article_docs = client.list_collection_docs("articles")
    log_docs = client.list_collection_docs("run_logs")
    stage_docs = client.list_collection_docs("stage_cache")
    status_doc = client.get_document("system_status", "main") or {}
    dedup_state = load_dedup_state(now_dt=base_dt)
    merged_fps = {
        str(k).strip()
        for k in (dedup_state.get("merged_fps") or {}).keys()
        if str(k).strip()
    }

    article_cutoff = base_dt - timedelta(days=max(0, int(retain_article_days)))
    articles_to_update: list[tuple[str, dict[str, Any]]] = []
    articles_to_delete: list[str] = []
    pruned_articles = 0
    pruned_digests = 0
    for raw_doc in article_docs:
        if not isinstance(raw_doc, dict):
            continue
        fp = str(raw_doc.get("fp") or "").strip()
        if not fp:
            continue
        content_type = str(raw_doc.get("content_type") or "digest").strip().lower()
        doc_dt = (
            _parse_yymmdd_date(raw_doc.get("date"))
            or parse_iso_taipei(raw_doc.get("published_at"))
            or parse_iso_taipei(raw_doc.get("updated_at"))
            or parse_iso_taipei(raw_doc.get("generated_at"))
        )
        # 選讀不歸檔 GitHub：未逾期維持 synced_to_github="0" 供即時閱讀，逾期直接清理避免暫存庫膨脹
        if content_type != "edition":
            if doc_dt is not None and doc_dt.date() < article_cutoff.date():
                articles_to_delete.append(fp)
                pruned_digests += 1
            elif str(raw_doc.get("synced_to_github") or "") == "1":
                updated = {k: v for k, v in raw_doc.items() if k != "_doc_id"}
                updated["synced_to_github"] = "0"
                articles_to_update.append((fp, updated))
            continue

        # 已被合併的舊指紋正刊不歸檔 GitHub，逾期直接清理
        if fp in merged_fps:
            if doc_dt is not None and doc_dt.date() < article_cutoff.date():
                articles_to_delete.append(fp)
                pruned_articles += 1
            continue

        is_synced = "1" if (fp in exported_fps or str(raw_doc.get("synced_to_github") or "").strip() == "1") else "0"
        if is_synced == "1" and doc_dt is not None and doc_dt.date() < article_cutoff.date():
            articles_to_delete.append(fp)
            pruned_articles += 1
            continue
        if str(raw_doc.get("synced_to_github") or "") != is_synced:
            updated = {k: v for k, v in raw_doc.items() if k != "_doc_id"}
            updated["synced_to_github"] = is_synced
            articles_to_update.append((fp, updated))

    if articles_to_update:
        client.upsert_documents("articles", articles_to_update)
    if articles_to_delete:
        client.delete_documents("articles", articles_to_delete)

    log_cutoff = base_dt - timedelta(days=max(0, int(retain_log_days)))
    logs_to_update: list[tuple[str, dict[str, Any]]] = []
    logs_to_delete: list[str] = []
    pruned_logs = 0
    for raw_log in log_docs:
        if not isinstance(raw_log, dict):
            continue
        log_id = str(raw_log.get("log_id") or raw_log.get("_doc_id") or "").strip()
        if not log_id:
            continue
        is_synced = "1" if (log_id in exported_log_ids or str(raw_log.get("synced_to_github") or "").strip() == "1") else "0"
        log_dt = _parse_yymmdd_date(raw_log.get("date")) or parse_iso_taipei(raw_log.get("recorded_at"))
        if is_synced == "1" and log_dt is not None and log_dt.date() < log_cutoff.date():
            logs_to_delete.append(log_id)
            pruned_logs += 1
            continue
        if str(raw_log.get("synced_to_github") or "") != is_synced:
            updated = {k: v for k, v in raw_log.items() if k != "_doc_id"}
            updated["synced_to_github"] = is_synced
            logs_to_update.append((log_id, updated))

    if logs_to_update:
        client.upsert_documents("run_logs", logs_to_update)
    if logs_to_delete:
        client.delete_documents("run_logs", logs_to_delete)

    # 清理逾期待留的 stage_cache（寫入閒置時清理超過 1 天之暫存分塊，但永久保留 dedup_state 與推送救援暫存）
    pruned_stage_cache = 0
    if str(meta_now.get("pipeline_write_state") or "").strip().lower() != "writing" and stage_docs:
        stage_cutoff = base_dt - timedelta(days=1)
        stale_stage_ids: list[str] = []
        for raw_stage in stage_docs:
            if not isinstance(raw_stage, dict):
                continue
            sid = str(raw_stage.get("_doc_id") or raw_stage.get("chunk_key") or "").strip()
            if not sid or sid in {DEDUP_STATE_DOC_ID, "git_push_recovery_meta"} or sid.startswith("git_push_recovery_"):
                continue
            st_dt = parse_iso_taipei(raw_stage.get("updated_at"))
            if st_dt is None or st_dt.date() < stage_cutoff.date():
                stale_stage_ids.append(sid)
        if stale_stage_ids:
            client.delete_documents("stage_cache", stale_stage_ids)
            pruned_stage_cache = len(stale_stage_ids)

    clean_status = {k: v for k, v in status_doc.items() if k != "_doc_id"}
    if clean_status:
        clean_status["last_github_sync_at"] = sync_at
        client.upsert_documents("system_status", [("main", clean_status)])

    sync_slot = str(manifest.get("sync_slot") or resolve_due_sync_slot(base_dt) or "").strip()

    sync_meta_updates = {
        "last_github_sync_at": sync_at,
        "last_github_sync_date": sync_date,
        "sync_state": "idle",
        "last_github_sync_summary": json.dumps(
            {
                "articles_exported": manifest.get("articles_exported", 0),
                "skipped_digest_articles": manifest.get("skipped_digest_articles", 0),
                "logs_exported": manifest.get("logs_exported", 0),
                "pruned_articles": pruned_articles,
                "pruned_digests": pruned_digests,
                "pruned_logs": pruned_logs,
                "pruned_stage_cache": pruned_stage_cache,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
    }
    if sync_slot:
        sync_meta_updates["last_github_sync_slot"] = sync_slot

    client.set_sync_meta(
        sync_meta_updates,
        updated_at=base_dt.isoformat(timespec="seconds"),
    )
    print(
        f"[歸檔同步完成] last_github_sync_at={sync_at}（slot={sync_slot or 'manual'}）｜"
        f"清理逾期待留長文正刊 {pruned_articles} 筆、選讀 {pruned_digests} 筆、日誌 {pruned_logs} 筆、階段暫存 {pruned_stage_cache} 筆"
    )
    return {
        "finalized": True,
        "last_github_sync_at": sync_at,
        "last_github_sync_date": sync_date,
        "last_github_sync_slot": sync_slot,
        "pruned_articles": pruned_articles,
        "pruned_digests": pruned_digests,
        "pruned_logs": pruned_logs,
        "pruned_stage_cache": pruned_stage_cache,
    }


def abort_github_sync(now_dt: datetime | None = None) -> dict[str, Any]:
    """GitHub 推送失敗時釋放 `sync_state` 鎖定，保留原同步時間讓下次排程重試。"""
    if not is_firestore_configured(require_write=True):
        return {"aborted": False}
    now_iso = (now_dt or now_taipei()).astimezone(get_site_tz()).isoformat(timespec="seconds")
    client = get_firestore_client(require_write=True)
    client.set_sync_meta({"sync_state": "idle"}, updated_at=now_iso)
    print(f"[每日同步中止] 已重設 sync_state=idle（{now_iso}），下次排程可重試。")
    return {"aborted": True, "reset_at": now_iso}


def main() -> None:
    parser = argparse.ArgumentParser(description="Cloud Firestore -> GitHub 每日兩次尖峰歸檔同步工具（預設 11:45 / 19:15）")
    parser.add_argument("--check", action="store_true", help="僅檢查目前是否應觸發同步")
    parser.add_argument("--prepare", action="store_true", help="執行同步第一階段：輸出 Firestore 資料至本地歸檔")
    parser.add_argument("--finalize", action="store_true", help="執行同步第二階段：標記已同步與寫入最後同步時間")
    parser.add_argument("--abort", action="store_true", help="釋放 sync_state 鎖定（不更新同步時間）")
    parser.add_argument("--force", action="store_true", help="忽略每日兩次時段限制強制同步（仍受寫入鎖保護）")
    parser.add_argument("--sync-hour", type=int, default=0, help="每日允許同步之最小台北小時（0-23，預設 0）")
    parser.add_argument(
        "--sync-slots",
        type=str,
        default=",".join(DEFAULT_SYNC_SLOTS),
        help="每日允許歸檔的台北時間槽位（逗號分隔 HH:MM，預設 11:45,19:15）",
    )
    parser.add_argument("--docs-dir", type=str, default="docs", help="前端根目錄")
    parser.add_argument("--log-dir", type=str, default="output", help="日誌輸出根目錄")
    parser.add_argument("--pool-file", type=str, default="output/topic_candidate_pool.json", help="候選權重池檔案路徑")
    parser.add_argument("--manifest", type=str, default=DEFAULT_MANIFEST_PATH, help="兩階段同步 manifest 暫存檔")
    parser.add_argument("--retain-article-days", type=int, default=1, help="已同步文章於 Firestore 保留天數")
    parser.add_argument("--retain-log-days", type=int, default=1, help="已同步日誌於 Firestore 保留天數")
    parser.add_argument("--github-output", type=str, default="", help="寫入 should_sync=true/false 的 GITHUB_OUTPUT 路徑")
    args = parser.parse_args()

    result: dict[str, Any] = {}
    if args.check:
        if is_firestore_configured(require_write=False):
            meta = get_firestore_client(require_write=False).get_sync_meta()
            ok, reason = check_should_sync(
                meta,
                force=args.force,
                sync_hour=args.sync_hour,
                sync_slots=args.sync_slots,
            )
            result = {"should_sync": ok, "reason": reason, "last_github_sync_at": meta.get("last_github_sync_at", "")}
        else:
            result = {"should_sync": False, "reason": "firestore_not_configured"}
    elif args.prepare:
        result = prepare_github_archive(
            docs_dir=args.docs_dir,
            log_dir=args.log_dir,
            pool_file=args.pool_file,
            manifest_file=args.manifest,
            force=args.force,
            sync_hour=args.sync_hour,
            sync_slots=args.sync_slots,
        )
    elif args.finalize:
        result = finalize_github_archive(
            manifest_file=args.manifest,
            retain_article_days=args.retain_article_days,
            retain_log_days=args.retain_log_days,
        )
    elif args.abort:
        result = abort_github_sync()
    else:
        parser.print_help()
        return

    if args.github_output and "should_sync" in result:
        val = "true" if result.get("should_sync") else "false"
        with open(args.github_output, "a", encoding="utf-8") as fh:
            fh.write(f"should_sync={val}\n")
            fh.write(f"sync_reason={result.get('reason', '')}\n")

    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
