import argparse
import json
import os
from pathlib import Path
import sys
from typing import Any

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from dedup import deduplicate_items
from fetch_rss import fetch_recent_rss


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 新聞抓取、去重與 Gemini 整合測試")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="執行 Gemini 分批整合")
    parser.add_argument("--hours", type=int, default=12, help="時間窗（小時）")
    parser.add_argument("--threshold", type=float, default=0.24, help="第一輪關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=3, help="整合批次上限")
    parser.add_argument("--batch-size", type=int, default=6, help="每批送給 Gemini 的候選筆數")
    parser.add_argument("--output", type=str, default="output/dry_run_preview.json", help="預覽輸出路徑")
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

    print(
        f"[待接 Gemini] 準備分批整合：候選 {len(candidates)} 筆，"
        f"batch_size={args.batch_size}，max_integrate={args.max_integrate}"
    )


if __name__ == "__main__":
    main()
