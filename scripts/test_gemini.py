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
from fetch_rss import fetch_recent_rss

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


def _load_system_instruction(prompt_file: str | None) -> tuple[str, str]:
    target = (prompt_file or DEFAULT_PROMPT_FILE).strip()
    if target:
        p = Path(target)
        if not p.is_absolute():
            repo_root = Path(__file__).resolve().parent.parent
            candidate = repo_root / p
            if candidate.exists() and candidate.is_file():
                p = candidate
        if p.exists() and p.is_file():
            content = p.read_text(encoding="utf-8").strip()
            if content:
                return content, str(p)
    return FALLBACK_SYSTEM_INSTRUCTION, "built-in-fallback"


def write_preview_json(
    output_path: str,
    hours: int,
    raw_items: list[dict[str, Any]],
    candidates: list[dict[str, Any]],
    related_links: list[dict[str, str]],
) -> None:
    out_file = Path(output_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    deduped_count = sum(1 for x in related_links if x.get("status") == "deduped")
    payload = {
        "hours": hours,
        "raw_count": len(raw_items),
        "deduped_count": deduped_count,
        "candidate_count": len(candidates),
        "related_link_count": len(related_links),
        "candidates": candidates,
        "related_links": related_links,
    }
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def _build_batches(
    candidates: list[dict[str, Any]],
    batch_size: int,
    max_integrate: int,
) -> list[list[dict[str, Any]]]:
    safe_batch_size = max(1, batch_size)
    batches = [
        candidates[i : i + safe_batch_size]
        for i in range(0, len(candidates), safe_batch_size)
    ]
    if max_integrate > 0:
        return batches[:max_integrate]
    return batches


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
            return client.models.generate_content(
                model=model,
                contents=prompt,
                config=config,
            )
        except errors.APIError as exc:
            is_503 = getattr(exc, "code", None) == 503 or "503" in str(exc)
            if not is_503 or attempt >= max_retries:
                raise
            wait_sec = delays[min(attempt, len(delays) - 1)]
            print(f"[503 退避重試] 第 {attempt + 1}/{max_retries} 次重試，等待 {wait_sec} 秒...")
            time.sleep(wait_sec)


def _trim_text(text: str, max_chars: int) -> str:
    cleaned = " ".join((text or "").split())
    if max_chars > 0 and len(cleaned) > max_chars:
        return cleaned[:max_chars] + "…"
    return cleaned


def _format_compact_line(code: str, item: dict[str, Any], summary_max_chars: int) -> str:
    summary = _trim_text(str(item.get("summary", "") or ""), summary_max_chars)
    if summary:
        body = summary
    else:
        # 摘要為空時才退回用原標題，避免標題黨干擾定調
        body = _trim_text(str(item.get("title", "") or ""), summary_max_chars)
    return f"[{code}]{body}"


def _resolve_batch_mmdd(batch_items: list[dict[str, Any]]) -> str:
    for item in batch_items:
        raw_dt = str(item.get("published_at", "") or "").strip()
        if not raw_dt:
            continue
        try:
            dt = datetime.fromisoformat(raw_dt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=TAIPEI_TZ)
            else:
                dt = dt.astimezone(TAIPEI_TZ)
            return dt.strftime("%m%d")
        except Exception:
            continue
    return datetime.now(TAIPEI_TZ).strftime("%m%d")


def _sanitize_fp(raw_fp: str) -> str:
    fp = str(raw_fp or "").strip()
    fp = re.sub(r"[^\w\u4e00-\u9fff]", "", fp)
    if len(fp) > 18:
        fp = fp[:18]
    return fp


def _parse_fp_array(raw_text: str) -> list[str]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        lines = [line for line in text.splitlines() if not line.strip().startswith("```")]
        text = "\n".join(lines).strip()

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
    lines = [
        _format_compact_line(f"N{idx}", item, summary_max_chars)
        for idx, item in enumerate(batch_items, start=1)
    ]
    batch_mmdd = _resolve_batch_mmdd(batch_items)

    prompt = (
        f"日期提示: {batch_mmdd}\n"
        f"既有指紋(勿重複): {json.dumps(existing_fps, ensure_ascii=False, separators=(',', ':'))}\n"
        "候選清單:\n"
        + "\n".join(lines)
    )

    # 第一階段嚴格不聯網：不掛載任何 tools（如 google_search）
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.1,
        response_mime_type="application/json",
    )

    try:
        response = _call_with_503_retry(
            client=client,
            model=model,
            prompt=prompt,
            config=config,
            max_retries=max_retries,
        )
    except Exception as exc:
        print(f"[錯誤] 第 {batch_index} 批呼叫失敗（已保留後續批次繼續）：{exc}")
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
        status = "ok"
        error_msg = ""
    except Exception as exc:
        fps = []
        status = "json_parse_error"
        error_msg = str(exc)
        print(f"[警告] 第 {batch_index} 批 fp 陣列解析失敗：{exc}；原始輸出已保留於 raw_text")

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


def _save_fp_digest_json(
    output_path: str,
    model: str,
    prompt_source: str,
    hours: int,
    threshold: float,
    raw_count: int,
    deduped_count: int,
    candidate_count: int,
    total_batches: int,
    all_fps: list[str],
    batch_results: list[dict[str, Any]],
    total_usage: dict[str, int],
) -> None:
    out_file = Path(output_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
    failed_batches = sum(1 for b in batch_results if b.get("status") != "ok")

    payload = {
        "phase": "stage1_scout_fp_compact_input",
        "model": model,
        "prompt_source": prompt_source,
        "hours": hours,
        "threshold": threshold,
        "raw_count": raw_count,
        "deduped_count": deduped_count,
        "candidate_count": candidate_count,
        "processed_batch_count": len(batch_results),
        "planned_batch_count": total_batches,
        "ok_batch_count": ok_batches,
        "failed_batch_count": failed_batches,
        "fp_count": len(all_fps),
        "fps": all_fps,
        "total_usage": total_usage,
        "batches": batch_results,
    }
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> None:
    args = parse_args()
    print(f"[診斷] 目前工作目錄：{Path.cwd()} | test_gemini 路徑：{Path(__file__).resolve()}")

    raw_items = fetch_recent_rss(hours=args.hours)
    print(f"[診斷] fetch_recent_rss 回傳總筆數：{len(raw_items)}")

    dedup_res = deduplicate_items(raw_items, threshold=args.threshold, max_candidates=None)
    candidates = dedup_res["candidates"]
    related_links = dedup_res["related_links"]
    deduped_items = [x for x in related_links if x.get("status") == "deduped"]
    deduped_count = len(deduped_items)

    if args.dry_run or not args.digest:
        write_preview_json(args.output, args.hours, raw_items, candidates, related_links)
        print("=== 純本地預覽完成（未呼叫 Gemini） ===")
        print(f"輸出檔案：{args.output}")
        print(
            f"時間窗：{args.hours} 小時 | 門檻：{args.threshold} | 原始抓取：{len(raw_items)} 筆 | "
            f"合併重複：{deduped_count} 筆 | 不重複候選全出：{len(candidates)} 筆 | "
            f"參考連結：{len(related_links)} 筆"
        )
        if deduped_items:
            print("--- 已合併重複明細 ---")
            for idx, item in enumerate(deduped_items, start=1):
                print(f"  [合併 {idx}] [{item['source']}] {item['title']}")
        print("--- 不重複候選清單 ---")
        for idx, item in enumerate(candidates, start=1):
            print(f"{idx}. [{item['source']}] {item['title']} ({item['url']})")
        return

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("未設定 GEMINI_API_KEY，無法執行 --digest")

    system_instruction, prompt_source = _load_system_instruction(args.prompt_file)
    print(f"[診斷] 系統指令來源：{prompt_source}")

    batches = _build_batches(candidates, batch_size=args.batch_size, max_integrate=args.max_integrate)
    print(
        f"[Gemini 第一階段・Scout FP・不聯網] 模型：{args.model} | 候選總數：{len(candidates)} 筆 | "
        f"批次大小：{args.batch_size} | 本次執行批次：{len(batches)}"
    )

    client = genai.Client(api_key=api_key)
    batch_results: list[dict[str, Any]] = []
    all_fps: list[str] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

    for idx, batch in enumerate(batches, start=1):
        print(f"[批次 {idx}/{len(batches)}] 送出 {len(batch)} 筆候選（既有 fp：{len(all_fps)} 個）...")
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
        if res.get("status") == "ok":
            added = 0
            for fp in res.get("fps", []):
                if fp and fp not in all_fps:
                    all_fps.append(fp)
                    added += 1
            for k in total_usage:
                total_usage[k] += res["usage"].get(k, 0)
            print(
                f"[批次 {idx}/{len(batches)}] 完成：新增 {added} 個 fp（累計 {len(all_fps)}） | "
                f"Tokens(in/out/total)={res['usage']['prompt_tokens']}/{res['usage']['candidates_tokens']}/{res['usage']['total_tokens']}"
            )
        else:
            print(f"[批次 {idx}/{len(batches)}] 狀態：{res.get('status')}（已跳過累計）")

        _save_fp_digest_json(
            output_path=args.digest_output,
            model=args.model,
            prompt_source=prompt_source,
            hours=args.hours,
            threshold=args.threshold,
            raw_count=len(raw_items),
            deduped_count=deduped_count,
            candidate_count=len(candidates),
            total_batches=len(batches),
            all_fps=all_fps,
            batch_results=batch_results,
            total_usage=total_usage,
        )

    ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
    print("=== Gemini 第一階段（Scout FP・不聯網）完成 ===")
    print(f"輸出檔案：{args.digest_output}")
    print(
        f"成功批次：{ok_batches}/{len(batches)} | 事件指紋總數：{len(all_fps)} | "
        f"累計 Tokens(in/out/total)={total_usage['prompt_tokens']}/{total_usage['candidates_tokens']}/{total_usage['total_tokens']}"
    )
    for i, fp in enumerate(all_fps, start=1):
        print(f"{i}. {fp}")


if __name__ == "__main__":
    main()
