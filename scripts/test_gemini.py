import argparse
import json
import os
from pathlib import Path
import sys
from typing import Any

from google import genai
from google.genai import types

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from dedup import deduplicate_items
from fetch_rss import fetch_recent_rss

DEFAULT_MODEL = "gemini-3.8-flash"

SYSTEM_INSTRUCTION = """你是一位客觀、冷靜的新聞整理編輯。
任務：將輸入的單批新聞候選清單，在不聯網、不自行補充外部推測或未提供事實的前提下，整理為去情緒化、語氣中立的條目。

規則：
1. 只依據輸入提供的 title、summary、source、url、published_at 整理，不得捏造或聯網查證。
2. 去除聳動誇張、情緒煽動、立場偏頗的字眼，改以平實陳述「主體＋事件＋關鍵事實」。
3. 若同一批內有明顯談同一件事的條目，可合併為一則條目並保留所有相關來源連結；若彼此獨立，則逐一整理。
4. 輸出必須是合法的 JSON 物件，格式如下：
{
  "items": [
    {
      "headline": "中立精簡標題",
      "neutral_summary": "平實摘要（1~2句，不誇大、不帶情緒）",
      "sources": ["來源名稱"],
      "urls": ["對應網址"]
    }
  ]
}
"""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 新聞抓取、去重與 Gemini 第一階段（不聯網）整合測試")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="執行 Gemini 第一階段（不聯網）分批整合")
    parser.add_argument("--hours", type=int, default=6, help="時間窗（小時）")
    parser.add_argument("--threshold", type=float, default=0.24, help="第一輪關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=3, help="最多處理幾個批次（0 代表全數分批）")
    parser.add_argument("--batch-size", type=int, default=6, help="每批送給 Gemini 的候選筆數")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL, help="Gemini 模型名稱")
    parser.add_argument("--output", type=str, default="output/dry_run_preview.json", help="乾跑預覽輸出路徑")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="整合結果輸出路徑")
    return parser.parse_args()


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


def run_offline_batch_digest(
    client: genai.Client,
    model: str,
    batch_items: list[dict[str, Any]],
    batch_index: int,
) -> dict[str, Any]:
    compact_input = [
        {
            "title": item.get("title", ""),
            "summary": item.get("summary", ""),
            "source": item.get("source", ""),
            "url": item.get("url", ""),
            "published_at": item.get("published_at", ""),
        }
        for item in batch_items
    ]

    prompt = (
        f"這是第 {batch_index} 批新聞候選（共 {len(compact_input)} 筆），請僅依下列資料整理輸出 JSON：\n"
        + json.dumps(compact_input, ensure_ascii=False, indent=2)
    )

    # 第一階段嚴格不聯網：不掛載任何 tools（如 google_search）
    config = types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        temperature=0.2,
        response_mime_type="application/json",
    )

    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=config,
    )

    raw_text = (getattr(response, "text", "") or "").strip()
    usage = _extract_usage(response)

    try:
        parsed = json.loads(raw_text)
        parsed_items = parsed.get("items", []) if isinstance(parsed, dict) else []
    except Exception as exc:
        parsed_items = []
        print(f"[警告] 第 {batch_index} 批 JSON 解析失敗：{exc}；原始輸出已保留於 raw_text")

    return {
        "batch_index": batch_index,
        "input_count": len(compact_input),
        "items": parsed_items,
        "usage": usage,
        "raw_text": raw_text,
    }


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

    batches = _build_batches(candidates, batch_size=args.batch_size, max_integrate=args.max_integrate)
    print(
        f"[Gemini 第一階段・不聯網] 模型：{args.model} | 候選總數：{len(candidates)} 筆 | "
        f"批次大小：{args.batch_size} | 本次執行批次：{len(batches)}"
    )

    client = genai.Client(api_key=api_key)
    batch_results: list[dict[str, Any]] = []
    merged_digests: list[dict[str, Any]] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

    for idx, batch in enumerate(batches, start=1):
        print(f"[批次 {idx}/{len(batches)}] 送出 {len(batch)} 筆候選...")
        res = run_offline_batch_digest(client, model=args.model, batch_items=batch, batch_index=idx)
        batch_results.append(res)
        merged_digests.extend(res["items"])

        for k in total_usage:
            total_usage[k] += res["usage"].get(k, 0)

        print(
            f"[批次 {idx}/{len(batches)}] 完成：產出 {len(res['items'])} 則 | "
            f"Tokens(in/out/total)={res['usage']['prompt_tokens']}/{res['usage']['candidates_tokens']}/{res['usage']['total_tokens']}"
        )

    out_file = Path(args.digest_output)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    digest_payload = {
        "phase": "stage1_offline_no_search",
        "model": args.model,
        "hours": args.hours,
        "threshold": args.threshold,
        "raw_count": len(raw_items),
        "deduped_count": deduped_count,
        "candidate_count": len(candidates),
        "processed_batch_count": len(batches),
        "digested_item_count": len(merged_digests),
        "total_usage": total_usage,
        "digests": merged_digests,
        "batches": batch_results,
    }
    out_file.write_text(json.dumps(digest_payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print("=== Gemini 第一階段（不聯網）完成 ===")
    print(f"輸出檔案：{args.digest_output}")
    print(
        f"共整理 {len(merged_digests)} 則條目 | 累計 Tokens(in/out/total)="
        f"{total_usage['prompt_tokens']}/{total_usage['candidates_tokens']}/{total_usage['total_tokens']}"
    )
    for i, entry in enumerate(merged_digests, start=1):
        print(f"{i}. {entry.get('headline', '')} — {entry.get('neutral_summary', '')}")


if __name__ == "__main__":
    main()
