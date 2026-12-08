from __future__ import annotations

from datetime import datetime
import json
import re
from typing import Any

from google import genai
from google.genai import types

from gemini_core import (
    DEFAULT_SCOUT_MODEL,
    DEFAULT_SCOUT_PROMPT_FILE,
    TAIPEI_TZ,
    call_with_503_retry,
    extract_usage,
    load_prompt_text,
    now_taipei,
    resolve_api_key,
    trim_text,
)


def _build_batches(candidates: list[dict[str, Any]], batch_size: int, max_integrate: int) -> list[list[dict[str, Any]]]:
    safe_size = max(1, batch_size)
    batches = [candidates[i : i + safe_size] for i in range(0, len(candidates), safe_size)]
    return batches[:max_integrate] if max_integrate > 0 else batches


def _format_compact_line(code: str, item: dict[str, Any], summary_max_chars: int) -> str:
    raw_body = item.get("summary") or item.get("rss_text") or item.get("title") or ""
    return f"[{code}]{trim_text(str(raw_body), summary_max_chars)}"


def _resolve_batch_mmdd(batch_items: list[dict[str, Any]]) -> str:
    for item in batch_items:
        raw_dt = str(item.get("published_at") or "").strip()
        if not raw_dt:
            continue
        try:
            dt = datetime.fromisoformat(raw_dt)
            dt = dt.replace(tzinfo=TAIPEI_TZ) if dt.tzinfo is None else dt.astimezone(TAIPEI_TZ)
            return dt.strftime("%m%d")
        except Exception:
            continue
    return now_taipei().strftime("%m%d")


def _sanitize_fp(raw_fp: str) -> str:
    fp = re.sub(r"[^\w\u4e00-\u9fff]", "", str(raw_fp or "").strip())
    return fp[:30] if len(fp) > 30 else fp


def _extract_mmdd_prefix(fp: str) -> str:
    m = re.match(r"^(\d{4})_", (fp or "").strip())
    return m.group(1) if m else ""


def _fp_core_tokens(fp: str) -> set[str]:
    body = re.sub(r"^\d{4}_", "", (fp or "").strip()).lower()
    parts = [p for p in re.split(r"[_\W]+", body) if p]
    tokens: set[str] = set()
    for part in parts:
        if len(part) >= 2:
            tokens.add(part)
        for i in range(len(part) - 1):
            tokens.add(part[i : i + 2])
    return tokens


def _find_matching_existing_fp(candidate_fp: str, existing_fps: list[str]) -> str | None:
    if candidate_fp in existing_fps:
        return candidate_fp
    cand_mmdd = _extract_mmdd_prefix(candidate_fp)
    cand_tokens = _fp_core_tokens(candidate_fp)
    if not cand_tokens:
        return None
    best_fp: str | None = None
    best_score = 0.0
    for prev_fp in existing_fps:
        prev_mmdd = _extract_mmdd_prefix(prev_fp)
        if cand_mmdd and prev_mmdd and cand_mmdd != prev_mmdd:
            continue
        prev_tokens = _fp_core_tokens(prev_fp)
        if not prev_tokens:
            continue
        overlap = len(cand_tokens & prev_tokens) / min(len(cand_tokens), len(prev_tokens))
        if overlap >= 0.72 and overlap > best_score:
            best_score = overlap
            best_fp = prev_fp
    return best_fp


def _parse_bool_flag(val: Any, default: bool) -> bool:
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


def _parse_scout_entries(raw_text: str) -> list[dict[str, Any]]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = "\n".join(line for line in text.splitlines() if not line.strip().startswith("```")).strip()

    parsed = json.loads(text)
    if not isinstance(parsed, list):
        raise ValueError("模型回傳非 JSON 陣列")

    entries: list[dict[str, Any]] = []
    for elem in parsed:
        if isinstance(elem, str):
            fp = _sanitize_fp(elem)
            if fp:
                entries.append({
                    "fp": fp,
                    "primary_id": "",
                    "duplicate_ids": [],
                    "needs_online_search": False,
                    "needs_ai_balance": True,
                })
        elif isinstance(elem, dict):
            fp = _sanitize_fp(str(elem.get("fp") or ""))
            if not fp:
                continue
            primary_id = str(elem.get("primary_id") or "").strip().upper()
            raw_dups = elem.get("duplicate_ids")
            dup_list = raw_dups if isinstance(raw_dups, list) else []
            dup_ids = [
                str(d).strip().upper()
                for d in dup_list
                if str(d).strip().upper() and str(d).strip().upper() != primary_id
            ]
            # 相容舊欄位名稱（若模型寫 needs_online 或 needs_balance 也能接住）
            raw_online = elem.get("needs_online_search")
            if raw_online is None:
                raw_online = elem.get("needs_online")
            raw_balance = elem.get("needs_ai_balance")
            if raw_balance is None:
                raw_balance = elem.get("needs_balance")

            entries.append({
                "fp": fp,
                "primary_id": primary_id,
                "duplicate_ids": list(dict.fromkeys(dup_ids)),
                "needs_online_search": _parse_bool_flag(raw_online, default=False),
                "needs_ai_balance": _parse_bool_flag(raw_balance, default=True),
            })
    return entries


def _item_to_ref(code: str, item: dict[str, Any]) -> dict[str, str]:
    return {
        "batch_code": code,
        "id": str(item.get("id") or item.get("url") or ""),
        "source": str(item.get("source") or ""),
        "title": str(item.get("title") or ""),
        "url": str(item.get("url") or ""),
        "published_at": str(item.get("published_at") or ""),
        "summary": str(item.get("summary") or ""),
        "rss_text": str(item.get("rss_text") or ""),
    }


def _append_unique_ref(ref_list: list[dict[str, str]], ref: dict[str, str]) -> bool:
    target_url = ref.get("url")
    if not target_url or any(r.get("url") == target_url for r in ref_list):
        return False
    ref_list.append(ref)
    return True


def _extract_match_terms(text: str) -> set[str]:
    cleaned = re.sub(r"[^\w\u4e00-\u9fff]+", " ", (text or "").lower())
    terms: set[str] = set()
    for seg in cleaned.split():
        if len(seg) >= 2:
            terms.add(seg)
        if re.fullmatch(r"[\u4e00-\u9fff]+", seg) and len(seg) >= 2:
            for i in range(len(seg) - 1):
                terms.add(seg[i : i + 2])
    return terms


def _attach_deduped_related_coverage(
    event_records: dict[str, dict[str, Any]],
    new_fps: list[str],
    deduped_items: list[dict[str, Any]],
    max_per_event: int = 3,
) -> int:
    for fp in new_fps:
        event_records[fp].setdefault("related_coverage", [])
    if not new_fps or not deduped_items:
        return 0

    event_terms_map: dict[str, set[str]] = {}
    for fp in new_fps:
        primary = event_records[fp].get("primary") or {}
        fp_body = re.sub(r"^\d{4}_", "", fp.replace("_", " "))
        event_terms_map[fp] = (
            _extract_match_terms(fp_body)
            | _extract_match_terms(str(primary.get("title") or ""))
            | _extract_match_terms(str(primary.get("summary") or "")[:120])
        )

    attached_count = 0
    for item in deduped_items:
        url = str(item.get("url") or "").strip()
        if not url:
            continue
        item_terms = _extract_match_terms(str(item.get("title") or "")) | _extract_match_terms(
            str(item.get("summary") or "")[:120]
        )
        if not item_terms:
            continue

        best_fp: str | None = None
        best_hits = 0
        for fp in new_fps:
            hits = len(event_terms_map[fp] & item_terms)
            if hits >= 3 and hits > best_hits:
                best_hits = hits
                best_fp = fp

        if not best_fp:
            continue
        rec = event_records[best_fp]
        if len(rec["related_coverage"]) >= max_per_event:
            continue

        existing_urls = {
            str((rec.get("primary") or {}).get("url") or ""),
            *(str(r.get("url") or "") for r in (rec.get("supplemental_refs") or [])),
            *(str(r.get("url") or "") for r in rec["related_coverage"]),
        }
        if url in existing_urls:
            continue

        rec["related_coverage"].append(
            {
                "source": str(item.get("source") or ""),
                "title": str(item.get("title") or ""),
                "url": url,
                "published_at": str(item.get("published_at") or ""),
                "summary": str(item.get("summary") or ""),
            }
        )
        attached_count += 1
    return attached_count


def run_offline_fp_batch(
    client: genai.Client,
    model: str,
    system_instruction: str,
    batch_items: list[dict[str, Any]],
    batch_index: int,
    existing_fps: list[str],
    summary_max_chars: int = 120,
    max_retries: int = 3,
) -> dict[str, Any]:
    lines = [_format_compact_line(f"N{idx}", item, summary_max_chars) for idx, item in enumerate(batch_items, start=1)]
    batch_mmdd = _resolve_batch_mmdd(batch_items)
    prompt = (
        f"日期提示: {batch_mmdd}\n"
        f"既有已發布或已收錄關鍵字指紋(勿重複開新事件，若重複請回傳該fp並將編號填入duplicate_ids): "
        f"{json.dumps(existing_fps, ensure_ascii=False, separators=(',', ':'))}\n"
        "候選清單:\n"
        + "\n".join(lines)
    )
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.1,
        response_mime_type="application/json",
    )

    try:
        response = call_with_503_retry(client, model, prompt, config, max_retries)
    except Exception as exc:
        print(f"[錯誤] 第 {batch_index} 批呼叫失敗：{exc}")
        return {
            "batch_index": batch_index,
            "status": "error",
            "error": str(exc),
            "input_count": len(lines),
            "entries": [],
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            "raw_text": "",
        }

    raw_text = (getattr(response, "text", "") or "").strip()
    usage = extract_usage(response)
    try:
        entries = _parse_scout_entries(raw_text)
        status, error_msg = "ok", ""
    except Exception as exc:
        entries, status, error_msg = [], "json_parse_error", str(exc)
        print(f"[警告] 第 {batch_index} 批解析失敗：{exc}")

    return {
        "batch_index": batch_index,
        "status": status,
        "error": error_msg,
        "input_count": len(lines),
        "entries": entries,
        "usage": usage,
        "raw_text": raw_text,
    }


def run_stage1_scout(
    collected: dict[str, Any],
    hours: int,
    threshold: float,
    batch_size: int,
    max_integrate: int,
    summary_max_chars: int,
    model: str = DEFAULT_SCOUT_MODEL,
    prompt_file: str = DEFAULT_SCOUT_PROMPT_FILE,
    max_retries: int = 3,
) -> dict[str, Any]:
    scout_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    candidates = collected["candidates"]
    system_instruction, prompt_source = load_prompt_text(prompt_file)
    batches = _build_batches(candidates, batch_size=batch_size, max_integrate=max_integrate)
    print(f"[Scout FP] 模型：{model} | 提示詞：{prompt_source} | 候選：{len(candidates)} | 批次：{len(batches)}")

    client = genai.Client(api_key=scout_key)
    batch_results: list[dict[str, Any]] = []
    event_records: dict[str, dict[str, Any]] = {}

    inherited_fps: set[str] = {str(fp).strip() for fp in (collected.get("published_fps") or []) if str(fp).strip()}
    known_fps: list[str] = list(inherited_fps)
    new_fps: list[str] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

    for idx, batch in enumerate(batches, start=1):
        id_map = {f"N{i}": item for i, item in enumerate(batch, start=1)}
        res = run_offline_fp_batch(
            client=client,
            model=model,
            system_instruction=system_instruction,
            batch_items=batch,
            batch_index=idx,
            existing_fps=known_fps,
            summary_max_chars=summary_max_chars,
            max_retries=max_retries,
        )
        batch_results.append(res)

        added_events = 0
        matched_history_or_existing = 0
        if res.get("status") == "ok":
            for k in total_usage:
                total_usage[k] += res["usage"].get(k, 0)

            for entry in res.get("entries", []):
                raw_fp = entry["fp"]
                matched_fp = _find_matching_existing_fp(raw_fp, known_fps)
                primary_code = entry.get("primary_id", "")
                dup_codes = entry.get("duplicate_ids", [])
                needs_online = bool(entry.get("needs_online_search", False))
                needs_balance = bool(entry.get("needs_ai_balance", True))

                if matched_fp:
                    matched_history_or_existing += 1
                    if matched_fp in event_records:
                        record = event_records[matched_fp]
                        # 若同批次重複指紋任一方要求聯網查核或 AI 平衡，升級為 true
                        if needs_online:
                            record["needs_online_search"] = True
                        if needs_balance:
                            record["needs_ai_balance"] = True
                        for code in ([primary_code] if primary_code else []) + dup_codes:
                            if code in id_map:
                                _append_unique_ref(record["supplemental_refs"], _item_to_ref(code, id_map[code]))
                else:
                    primary_item = id_map.get(primary_code)
                    if not primary_item and dup_codes:
                        primary_code = dup_codes[0]
                        primary_item = id_map.get(primary_code)
                        dup_codes = dup_codes[1:]
                    if not primary_item:
                        continue

                    known_fps.append(raw_fp)
                    new_fps.append(raw_fp)
                    added_events += 1
                    supp_refs: list[dict[str, str]] = []
                    for code in dup_codes:
                        if code in id_map:
                            _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code]))

                    event_records[raw_fp] = {
                        "fp": raw_fp,
                        "needs_online_search": needs_online,
                        "needs_ai_balance": needs_balance,
                        "primary": _item_to_ref(primary_code, primary_item),
                        "supplemental_refs": supp_refs,
                        "related_coverage": [],
                    }

        print(
            f"[批次 {idx}/{len(batches)}] 狀態：{res.get('status')} | "
            f"新增事件：{added_events}（本輪累計 {len(new_fps)}）| 命中既有/歷史指紋略過：{matched_history_or_existing}"
        )

    attached_related = _attach_deduped_related_coverage(event_records, new_fps, collected["deduped_items"])
    ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
    events_for_stage2 = [event_records[fp] for fp in new_fps]

    online_needed_count = sum(1 for ev in events_for_stage2 if ev.get("needs_online_search"))
    balance_needed_count = sum(1 for ev in events_for_stage2 if ev.get("needs_ai_balance", True))

    print(
        f"=== Scout 關鍵字指紋完成｜成功批次：{ok_batches}/{len(batches)}｜"
        f"本輪新事件：{len(new_fps)}（需AI平衡：{balance_needed_count}、需聯網：{online_needed_count}）｜"
        f"掛載查重相關報導：{attached_related}｜Tokens：{total_usage['total_tokens']} ==="
    )

    return {
        "phase": "stage1_scout_keyword_fp_bound",
        "model": model,
        "prompt_source": prompt_source,
        "hours": hours,
        "threshold": threshold,
        "raw_count": len(collected["raw_items"]),
        "already_published_count": collected.get("already_published_count", 0),
        "inherited_fp_count": len(inherited_fps),
        "filtered_out": collected["filtered_out"],
        "deduped_count": collected["deduped_count"],
        "attached_related_coverage_count": attached_related,
        "candidate_count": len(candidates),
        "processed_batch_count": len(batch_results),
        "planned_batch_count": len(batches),
        "ok_batch_count": ok_batches,
        "failed_batch_count": len(batch_results) - ok_batches,
        "fp_count": len(new_fps),
        "fps": new_fps,
        "known_fps": known_fps,
        "needs_ai_balance_count": balance_needed_count,
        "needs_online_search_count": online_needed_count,
        "events": events_for_stage2,
        "total_usage": total_usage,
        "batches": batch_results,
    }
