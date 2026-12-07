import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import re
import sys
import time
from typing import Any
from zoneinfo import ZoneInfo

from google import genai
from google.genai import errors, types

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from dedup import deduplicate_items
from fetch_rss import fetch_recent_rss, print_run_report

DEFAULT_MODEL = "gemini-3.5-flash-lite"
DEFAULT_PROMPT_FILE = "prompts/scout.md"
TAIPEI_TZ = ZoneInfo("Asia/Taipei")

FALLBACK_SYSTEM_INSTRUCTION = """# Strict Output Format (Traditional Chinese / zh-TW)
1. Select ONLY qualifying public-interest events; drop advertorials, gossip, lottery, horoscopes, and trivial quarrels.
2. Output keyword-based event fingerprints (`fp`), NOT headlines, formatted as `MMDD_核心主體_關鍵事件詞` (12 to 26 chars total, Taiwanese Traditional Chinese `zh-TW`, no spaces).
3. Cross-batch deduplication using `existing_fps`:
   - New event: output `{"fp": "MMDD_主體_關鍵詞", "primary_id": "N1", "duplicate_ids": ["N3"]}`.
   - Duplicate of an existing `fp`: reuse that exact `fp`, set `"primary_id": ""`, and put matching batch IDs in `"duplicate_ids"` as supplemental references.
   - No qualifying events: output `[]`.
4. Output ONLY a raw JSON array of objects (no markdown blocks, no extra text).
"""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 新聞抓取、去重與 Gemini 第一階段（Scout 關鍵字指紋與來源綁定）")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="執行 Gemini 第一階段（不聯網）分批產出關鍵字指紋與參考補充")
    parser.add_argument("--hours", type=int, default=16, help="時間窗（小時，預設 16）")
    parser.add_argument("--threshold", type=float, default=0.24, help="第一輪關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=0, help="最多處理幾個批次（0 代表全數分批）")
    parser.add_argument("--batch-size", type=int, default=6, help="每批送給 Gemini 的候選筆數")
    parser.add_argument("--summary-max-chars", type=int, default=120, help="送入 prompt 的摘要／備援標題最大字元數（0 代表不截斷）")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL, help="Gemini 模型名稱")
    parser.add_argument("--prompt-file", type=str, default=DEFAULT_PROMPT_FILE, help="系統指令 Markdown 路徑（預設 prompts/scout.md）")
    parser.add_argument("--max-retries", type=int, default=3, help="遇到 503 時單批最大退避重試次數")
    parser.add_argument("--output", type=str, default="output/dry_run_preview.json", help="乾跑預覽輸出路徑")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="整合結果輸出路徑")
    return parser.parse_args()


def _write_json(path_str: str, payload: dict[str, Any]) -> None:
    out_file = Path(path_str)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def _load_system_instruction(prompt_file: str | None) -> tuple[str, str]:
    target = (prompt_file or DEFAULT_PROMPT_FILE).strip()
    if target:
        p = Path(target)
        if not p.is_absolute():
            candidate = Path(__file__).resolve().parent.parent / p
            if candidate.is_file():
                p = candidate
        if p.is_file():
            content = p.read_text(encoding="utf-8").strip()
            if content:
                return content, str(p)
    return FALLBACK_SYSTEM_INSTRUCTION, "built-in-fallback"


def _build_batches(
    candidates: list[dict[str, Any]],
    batch_size: int,
    max_integrate: int,
) -> list[list[dict[str, Any]]]:
    safe_batch_size = max(1, batch_size)
    batches = [candidates[i : i + safe_batch_size] for i in range(0, len(candidates), safe_batch_size)]
    return batches[:max_integrate] if max_integrate > 0 else batches


def _extract_usage(response: Any) -> dict[str, int]:
    usage = getattr(response, "usage_metadata", None)
    if not usage:
        return {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    return {
        "prompt_tokens": int(getattr(usage, "prompt_token_count", 0) or 0),
        "candidates_tokens": int(getattr(usage, "candidates_token_count", 0) or 0),
        "total_tokens": int(getattr(usage, "total_token_count", 0) or 0),
    }


def _call_with_503_retry(
    client: genai.Client,
    model: str,
    prompt: str,
    config: types.GenerateContentConfig,
    max_retries: int,
) -> Any:
    delays = [3, 6, 12, 20]
    for attempt in range(max(0, max_retries) + 1):
        try:
            return client.models.generate_content(model=model, contents=prompt, config=config)
        except errors.APIError as exc:
            is_503 = getattr(exc, "code", None) == 503 or "503" in str(exc)
            if not is_503 or attempt >= max_retries:
                raise
            wait_sec = delays[min(attempt, len(delays) - 1)]
            print(f"[503 退避重試] 第 {attempt + 1}/{max_retries} 次，等待 {wait_sec} 秒...")
            time.sleep(wait_sec)


def _trim_text(text: str, max_chars: int) -> str:
    cleaned = " ".join((text or "").split())
    if max_chars > 0 and len(cleaned) > max_chars:
        return cleaned[:max_chars] + "…"
    return cleaned


def _format_compact_line(code: str, item: dict[str, Any], summary_max_chars: int) -> str:
    body = _trim_text(str(item.get("summary") or item.get("title") or ""), summary_max_chars)
    return f"[{code}]{body}"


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
    return datetime.now(TAIPEI_TZ).strftime("%m%d")


def _sanitize_fp(raw_fp: str) -> str:
    """保留 MMDD 與底線，上限放寬至 30 字元避免事件名稱被硬切斷詞。"""
    fp = re.sub(r"[^\w\u4e00-\u9fff]", "", str(raw_fp or "").strip())
    return fp[:30] if len(fp) > 30 else fp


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
    """回傳既有的完全相同或高度重疊關鍵字指紋，供跨批合併與掛載參考補充。"""
    if candidate_fp in existing_fps:
        return candidate_fp
    cand_tokens = _fp_core_tokens(candidate_fp)
    if not cand_tokens:
        return None
    best_fp: str | None = None
    best_score = 0.0
    for prev_fp in existing_fps:
        prev_tokens = _fp_core_tokens(prev_fp)
        if not prev_tokens:
            continue
        overlap = len(cand_tokens & prev_tokens) / min(len(cand_tokens), len(prev_tokens))
        if overlap >= 0.72 and overlap > best_score:
            best_score = overlap
            best_fp = prev_fp
    return best_fp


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
                entries.append({"fp": fp, "primary_id": "", "duplicate_ids": []})
        elif isinstance(elem, dict):
            fp = _sanitize_fp(str(elem.get("fp") or ""))
            if not fp:
                continue
            primary_id = str(elem.get("primary_id") or "").strip().upper()
            raw_dups = elem.get("duplicate_ids") or []
            dup_ids: list[str] = []
            if isinstance(raw_dups, list):
                for d in raw_dups:
                    code = str(d or "").strip().upper()
                    if code and code != primary_id and code not in dup_ids:
                        dup_ids.append(code)
            entries.append({"fp": fp, "primary_id": primary_id, "duplicate_ids": dup_ids})
    return entries


def _item_to_ref(code: str, item: dict[str, Any]) -> dict[str, str]:
    return {
        "batch_code": code,
        "id": str(item.get("id") or item.get("url") or ""),
        "source": str(item.get("source") or ""),
        "title": str(item.get("title") or ""),
        "url": str(item.get("url") or ""),
        "published_at": str(item.get("published_at") or ""),
    }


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
        f"既有已發布關鍵字指紋(勿重複開新事件，若重複請回傳該fp並將編號填入duplicate_ids): "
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
        response = _call_with_503_retry(client, model, prompt, config, max_retries)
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
    usage = _extract_usage(response)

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


def _append_unique_ref(ref_list: list[dict[str, str]], ref: dict[str, str]) -> bool:
    target_url = ref.get("url")
    if not target_url or any(r.get("url") == target_url for r in ref_list):
        return False
    ref_list.append(ref)
    return True


def main() -> None:
    args = parse_args()

    raw_items, run_report = fetch_recent_rss(hours=args.hours)
    dedup_res = deduplicate_items(raw_items, threshold=args.threshold, max_candidates=None)
    candidates = dedup_res["candidates"]
    related_links = dedup_res["related_links"]
    deduped_count = sum(1 for x in related_links if x.get("status") == "deduped")

    print_run_report(
        run_report,
        deduped_count=len(candidates),
        dropped_count=deduped_count,
        sample_items=candidates,
    )

    if args.dry_run or not args.digest:
        _write_json(
            args.output,
            {
                "hours": args.hours,
                "raw_count": len(raw_items),
                "filtered_out": dedup_res.get("filtered_out", 0),
                "deduped_count": deduped_count,
                "candidate_count": len(candidates),
                "candidates": candidates,
                "related_links": related_links,
            },
        )
        print(f"=== 本地預覽完成（未呼叫 Gemini）｜輸出：{args.output} ===")
        for idx, item in enumerate(candidates, start=1):
            print(f"{idx}. [{item['source']}] {item['title']} ({item['url']})")
        return

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("未設定 GEMINI_API_KEY，無法執行 --digest")

    system_instruction, prompt_source = _load_system_instruction(args.prompt_file)
    batches = _build_batches(candidates, batch_size=args.batch_size, max_integrate=args.max_integrate)
    print(f"[Scout FP] 模型：{args.model} | 提示詞：{prompt_source} | 候選：{len(candidates)} | 批次：{len(batches)}")

    client = genai.Client(api_key=api_key)
    batch_results: list[dict[str, Any]] = []
    event_records: dict[str, dict[str, Any]] = {}
    all_fps: list[str] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

    for idx, batch in enumerate(batches, start=1):
        id_map = {f"N{i}": item for i, item in enumerate(batch, start=1)}
        res = run_offline_fp_batch(
            client=client,
            model=args.model,
            system_instruction=system_instruction,
            batch_items=batch,
            batch_index=idx,
            existing_fps=all_fps,
            summary_max_chars=args.summary_max_chars,
            max_retries=args.max_retries,
        )
        batch_results.append(res)

        added_events = 0
        added_refs = 0
        if res.get("status") == "ok":
            for k in total_usage:
                total_usage[k] += res["usage"].get(k, 0)

            for entry in res.get("entries", []):
                raw_fp = entry["fp"]
                matched_fp = _find_matching_existing_fp(raw_fp, all_fps)
                primary_code = entry.get("primary_id", "")
                dup_codes = entry.get("duplicate_ids", [])

                if matched_fp:
                    # 命中既有事件：不開新 fp，將命中的 primary_id 與 duplicate_ids 併入參考補充
                    record = event_records[matched_fp]
                    for code in ([primary_code] if primary_code else []) + dup_codes:
                        if code in id_map:
                            if _append_unique_ref(record["supplemental_refs"], _item_to_ref(code, id_map[code])):
                                added_refs += 1
                else:
                    # 新事件：建立指紋紀錄並綁定主來源與同批參考補充
                    primary_item = id_map.get(primary_code)
                    if not primary_item and dup_codes:
                        primary_code = dup_codes[0]
                        primary_item = id_map.get(primary_code)
                        dup_codes = dup_codes[1:]
                    if not primary_item:
                        continue

                    all_fps.append(raw_fp)
                    added_events += 1
                    supp_refs: list[dict[str, str]] = []
                    for code in dup_codes:
                        if code in id_map:
                            if _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code])):
                                added_refs += 1

                    event_records[raw_fp] = {
                        "fp": raw_fp,
                        "primary": _item_to_ref(primary_code, primary_item),
                        "supplemental_refs": supp_refs,
                    }

        print(
            f"[批次 {idx}/{len(batches)}] 狀態：{res.get('status')} | "
            f"新增事件：{added_events}（累計 {len(all_fps)}）| 掛載參考補充：{added_refs}"
        )

        ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
        _write_json(
            args.digest_output,
            {
                "phase": "stage1_scout_keyword_fp_bound",
                "model": args.model,
                "prompt_source": prompt_source,
                "hours": args.hours,
                "threshold": args.threshold,
                "raw_count": len(raw_items),
                "filtered_out": dedup_res.get("filtered_out", 0),
                "deduped_count": deduped_count,
                "candidate_count": len(candidates),
                "processed_batch_count": len(batch_results),
                "planned_batch_count": len(batches),
                "ok_batch_count": ok_batches,
                "failed_batch_count": len(batch_results) - ok_batches,
                "fp_count": len(all_fps),
                "fps": all_fps,
                "events": [event_records[fp] for fp in all_fps],
                "total_usage": total_usage,
                "batches": batch_results,
            },
        )

    ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
    print(
        f"=== Scout 關鍵字指紋完成｜輸出：{args.digest_output}｜成功批次：{ok_batches}/{len(batches)}｜"
        f"事件數：{len(all_fps)}｜Tokens：{total_usage['total_tokens']} ==="
    )
    for i, fp in enumerate(all_fps, start=1):
        ev = event_records[fp]
        ref_cnt = len(ev["supplemental_refs"])
        print(f"{i}. {fp} | 主來源：[{ev['primary']['source']}] {ev['primary']['title']}（參考補充：{ref_cnt} 筆）")


if __name__ == "__main__":
    main()
