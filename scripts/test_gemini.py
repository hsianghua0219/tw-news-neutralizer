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
1. **No Full Headlines or Summaries**: Do NOT generate full news headlines or article bodies (handled in Stage 2).
2. **Event Fingerprint (`fp`) Specification**: Generate an ultra-concise identifier strictly in **Taiwanese Traditional Chinese (`zh-TW`)**, formatted as: `MMDD_核心主體與地點_關鍵事件標的` (10 to 18 Chinese characters max, no spaces, no special punctuation, zero Simplified Chinese characters).
   - Example 1: `1207_立院財劃法初審衝突`
   - Example 2: `1207_台中大里工廠火警`
   - Example 3: `1207_聯準會12月利率決議`
   - Example 4: `1207_輝達B200散熱傳聞`
3. **Deduplication Against Existing Fingerprints**: You will receive `existing_fps` from earlier batches. If a candidate news item refers to the same event already represented in `existing_fps`, do NOT output a duplicate `fp` for it. Only output `fp` strings for qualifying new events not yet covered by `existing_fps`.
4. **Raw JSON Array Only**: Output ONLY a valid JSON array of strings (e.g., `["1207_立院財劃法初審衝突", "1207_台中大里工廠火警"]`). Do NOT wrap in markdown code blocks (no ```json), and do NOT include any conversational filler. If no qualifying new events exist, output `[]`.
"""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 新聞抓取、去重與 Gemini 第一階段（Scout FP 指紋陣列）測試")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="執行 Gemini 第一階段（不聯網）分批產出 fp 指紋")
    parser.add_argument("--hours", type=int, default=6, help="時間窗（小時）")
    parser.add_argument("--threshold", type=float, default=0.24, help="第一輪關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=3, help="最多處理幾個批次（0 代表全數分批）")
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
    fp = re.sub(r"[^\w\u4e00-\u9fff]", "", str(raw_fp or "").strip())
    return fp[:18] if len(fp) > 18 else fp


def _parse_fp_array(raw_text: str) -> list[str]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = "\n".join(line for line in text.splitlines() if not line.strip().startswith("```")).strip()

    parsed = json.loads(text)
    if not isinstance(parsed, list):
        raise ValueError("模型回傳非 JSON 陣列")

    cleaned_fps: list[str] = []
    for elem in parsed:
        if isinstance(elem, str):
            fp = _sanitize_fp(elem)
            if fp and fp not in cleaned_fps:
                cleaned_fps.append(fp)
    return cleaned_fps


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
        f"既有指紋(勿重複): {json.dumps(existing_fps, ensure_ascii=False, separators=(',', ':'))}\n"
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
            "prompt_preview": prompt,
            "fps": [],
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            "raw_text": "",
        }

    raw_text = (getattr(response, "text", "") or "").strip()
    usage = _extract_usage(response)

    try:
        fps = _parse_fp_array(raw_text)
        status, error_msg = "ok", ""
    except Exception as exc:
        fps, status, error_msg = [], "json_parse_error", str(exc)
        print(f"[警告] 第 {batch_index} 批解析失敗：{exc}")

    return {
        "batch_index": batch_index,
        "status": status,
        "error": error_msg,
        "input_count": len(lines),
        "prompt_preview": prompt,
        "fps": fps,
        "usage": usage,
        "raw_text": raw_text,
    }


def main() -> None:
    args = parse_args()

    raw_items, run_report = fetch_recent_rss(hours=args.hours)
    dedup_res = deduplicate_items(raw_items, threshold=args.threshold, max_candidates=None)
    candidates = dedup_res["candidates"]
    related_links = dedup_res["related_links"]
    deduped_items = [x for x in related_links if x.get("status") == "deduped"]
    deduped_count = len(deduped_items)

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
                "deduped_count": deduped_count,
                "candidate_count": len(candidates),
                "related_link_count": len(related_links),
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
    all_fps: list[str] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

    for idx, batch in enumerate(batches, start=1):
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

        added = 0
        if res.get("status") == "ok":
            for fp in res.get("fps", []):
                if fp and fp not in all_fps:
                    all_fps.append(fp)
                    added += 1
            for k in total_usage:
                total_usage[k] += res["usage"].get(k, 0)

        print(f"[批次 {idx}/{len(batches)}] 狀態：{res.get('status')} | 新增 fp：{added}（累計 {len(all_fps)}）")

        ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
        _write_json(
            args.digest_output,
            {
                "phase": "stage1_scout_fp_compact_input",
                "model": args.model,
                "prompt_source": prompt_source,
                "hours": args.hours,
                "threshold": args.threshold,
                "raw_count": len(raw_items),
                "deduped_count": deduped_count,
                "candidate_count": len(candidates),
                "processed_batch_count": len(batch_results),
                "planned_batch_count": len(batches),
                "ok_batch_count": ok_batches,
                "failed_batch_count": len(batch_results) - ok_batches,
                "fp_count": len(all_fps),
                "fps": all_fps,
                "total_usage": total_usage,
                "batches": batch_results,
            },
        )

    ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
    print(
        f"=== Scout FP 完成｜輸出：{args.digest_output}｜成功批次：{ok_batches}/{len(batches)}｜"
        f"指紋數：{len(all_fps)}｜Tokens：{total_usage['total_tokens']} ==="
    )
    for i, fp in enumerate(all_fps, start=1):
        print(f"{i}. {fp}")


if __name__ == "__main__":
    main()
