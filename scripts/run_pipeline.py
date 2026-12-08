from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Any

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from gemini_core import (
    DEFAULT_OFFLINE_PROMPT_FILE,
    DEFAULT_ONLINE_PROMPT_FILE,
    DEFAULT_SCOUT_MODEL,
    DEFAULT_SCOUT_PROMPT_FILE,
    DEFAULT_WRITER_MODEL,
    collect_candidates,
    resolve_path,
    write_json,
)
from stage1_scout import run_stage1_scout
from stage2_neutralizer import run_stage2_pipeline


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 抓取、去重與兩階段 Gemini 處理")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="執行第一階段 Scout 產出事件指紋")
    parser.add_argument("--neutralize", action="store_true", help="執行第二階段 Neutralizer 產出報導")
    parser.add_argument("--full", action="store_true", help="完整執行第一階段 + 第二階段")
    parser.add_argument("--force-offline", action="store_true", help="第二階段強制走離線 RSS 模式")
    parser.add_argument("--hours", type=int, default=16, help="時間窗（小時）")
    parser.add_argument("--threshold", type=float, default=0.24, help="關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=0, help="第一階段最多處理幾個批次（0 為全數）")
    parser.add_argument("--batch-size", type=int, default=6, help="第一階段每批候選筆數")
    parser.add_argument("--summary-max-chars", type=int, default=120, help="第一階段摘要最大字元數（0 不截斷）")
    parser.add_argument("--model", type=str, default=DEFAULT_SCOUT_MODEL, help="第一階段模型")
    parser.add_argument("--writer-model", type=str, default=DEFAULT_WRITER_MODEL, help="第二階段模型")
    parser.add_argument("--prompt-file", type=str, default=DEFAULT_SCOUT_PROMPT_FILE, help="第一階段提示詞路徑")
    parser.add_argument("--online-prompt-file", type=str, default=DEFAULT_ONLINE_PROMPT_FILE, help="第二階段聯網提示詞路徑")
    parser.add_argument("--offline-prompt-file", type=str, default=DEFAULT_OFFLINE_PROMPT_FILE, help="第二階段離線提示詞路徑")
    parser.add_argument("--max-retries", type=int, default=3, help="503 最大退避重試次數")
    parser.add_argument("--output", type=str, default="output/dry_run_preview.json", help="乾跑預覽輸出路徑")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="第一階段輸出路徑")
    parser.add_argument("--neutralize-output", type=str, default="output/neutralized_articles.json", help="第二階段輸出路徑")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    run_stage1 = args.digest or args.full
    run_stage2 = args.neutralize or args.full

    if args.dry_run or (not run_stage1 and not run_stage2):
        collected = collect_candidates(hours=args.hours, threshold=args.threshold)
        write_json(
            args.output,
            {
                "hours": args.hours,
                "raw_count": len(collected["raw_items"]),
                "filtered_out": collected["filtered_out"],
                "deduped_count": collected["deduped_count"],
                "candidate_count": len(collected["candidates"]),
                "candidates": collected["candidates"],
                "related_links": collected["related_links"],
            },
        )
        print(f"=== 本地預覽完成（未呼叫 Gemini）｜輸出：{args.output} ===")
        for idx, item in enumerate(collected["candidates"], start=1):
            print(f"{idx}. [{item['source']}] {item['title']} ({item['url']})")
        return

    events_for_stage2: list[dict[str, Any]] = []

    if run_stage1:
        collected = collect_candidates(hours=args.hours, threshold=args.threshold)
        stage1_report = run_stage1_scout(
            collected=collected,
            hours=args.hours,
            threshold=args.threshold,
            batch_size=args.batch_size,
            max_integrate=args.max_integrate,
            summary_max_chars=args.summary_max_chars,
            model=args.model,
            prompt_file=args.prompt_file,
            max_retries=args.max_retries,
            digest_output=args.digest_output,
        )
        events_for_stage2 = stage1_report.get("events") or []
    elif run_stage2:
        digest_path = resolve_path(args.digest_output)
        if not digest_path.is_file():
            raise FileNotFoundError(f"找不到第一階段輸出檔：{digest_path}，請先執行 --digest 或改用 --full")
        digest_data = json.loads(digest_path.read_text(encoding="utf-8"))
        events_for_stage2 = digest_data.get("events") or []

    if run_stage2:
        print(f"[Neutralizer] 事件數：{len(events_for_stage2)} | 強制離線：{args.force_offline}")
        stage2_report = run_stage2_pipeline(
            events=events_for_stage2,
            writer_model=args.writer_model,
            online_prompt_file=args.online_prompt_file,
            offline_prompt_file=args.offline_prompt_file,
            force_offline=args.force_offline,
            max_retries=args.max_retries,
        )
        write_json(args.neutralize_output, stage2_report)
        print(
            f"=== 第二階段完成｜輸出：{args.neutralize_output}｜"
            f"單篇歸檔：{stage2_report['saved_article_count']} 篇｜"
            f"聯網成功：{stage2_report['online_ok_count']}｜離線降級成功：{stage2_report['offline_ok_count']}｜"
            f"Tokens：{stage2_report['total_usage']['total_tokens']} ==="
        )


if __name__ == "__main__":
    main()
