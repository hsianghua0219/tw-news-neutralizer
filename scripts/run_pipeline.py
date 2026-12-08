from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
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
    now_taipei,
    resolve_path,
    write_json,
)
from stage1_scout import run_stage1_scout
from stage2_neutralizer import run_stage2_pipeline


def _sanitize_title_filename(title: str, max_len: int = 180) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', "＿", (title or "").strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if not cleaned:
        cleaned = "untitled"
    if len(cleaned) > max_len:
        short_hash = hashlib.md5(title.encode("utf-8")).hexdigest()[:6]
        cleaned = f"{cleaned[: max_len - 7]}_{short_hash}"
    return f"{cleaned}.json"


def build_articles_index(
    stage2_report: dict[str, Any],
    articles_dir: str = "docs/articles",
) -> dict[str, Any]:
    """依第二階段產出結果建立 docs/articles/index.json，供前端列表與按標題抓檔使用。"""
    out_dir = resolve_path(articles_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    items: list[dict[str, Any]] = []
    seen_files: set[str] = set()

    for rec in stage2_report.get("articles") or []:
        if not isinstance(rec, dict) or rec.get("status") != "ok":
            continue
        art = rec.get("article") if isinstance(rec.get("article"), dict) else {}
        title = str(art.get("title") or rec.get("title") or "未命名報導").strip() or "未命名報導"

        rel_file = str(rec.get("json_file") or "").strip()
        if not rel_file:
            base_name = _sanitize_title_filename(title)
            fp_short = str(rec.get("fp") or "")[:6]
            cand_name = base_name
            if cand_name in seen_files and fp_short:
                cand_name = f"{Path(base_name).stem}_{fp_short}.json"
            rel_file = f"./articles/{cand_name}"
        seen_files.add(rel_file)

        primary = rec.get("primary") or rec.get("primary_source") or {}
        perspectives = art.get("perspectives") if isinstance(art.get("perspectives"), dict) else {}
        side_a = perspectives.get("side_a") if isinstance(perspectives.get("side_a"), dict) else {}
        side_b = perspectives.get("side_b") if isinstance(perspectives.get("side_b"), dict) else {}

        items.append({
            "fp": str(rec.get("fp") or art.get("fp") or ""),
            "title": title,
            "category": str(art.get("category") or "綜合"),
            "mode": str(rec.get("mode") or "offline_text"),
            "published_at": str(primary.get("published_at") or rec.get("published_at") or ""),
            "source_name": str(primary.get("source") or ""),
            "background_preview": str(art.get("background") or "")[:140],
            "side_a_label": str(side_a.get("label") or "相關方甲"),
            "side_b_label": str(side_b.get("label") or "相關方乙"),
            "notice": str(art.get("notice") or ""),
            "needs_followup": bool(art.get("needs_followup", False)),
            "file": rel_file,
        })

    usage = stage2_report.get("total_usage") or {}
    online_ok = int(stage2_report.get("online_ok_count") or 0)
    offline_ok = int(stage2_report.get("offline_ok_count") or 0)

    index_payload = {
        "generated_at": str(stage2_report.get("generated_at") or now_taipei().isoformat(timespec="seconds")),
        "writer_model": str(stage2_report.get("writer_model") or DEFAULT_WRITER_MODEL),
        "online_ok_count": online_ok,
        "offline_ok_count": offline_ok,
        "total_usage": usage,
        "count": len(items),
        "items": items,
    }

    index_path = out_dir / "index.json"
    index_path.write_text(json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return index_payload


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
    parser.add_argument("--articles-dir", type=str, default="docs/articles", help="單篇標題 JSON 與 index.json 輸出目錄")
    parser.add_argument("--output", type=str, default="output/dry_run_preview.json", help="乾跑預覽輸出路徑")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="第一階段輸出路徑")
    parser.add_argument("--neutralize-output", type=str, default="output/run_latest.json", help="單次運行完整 JSON 輸出路徑")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    run_stage1 = args.digest or args.full
    run_stage2 = args.neutralize or args.full

    if args.dry_run or (not run_stage1 and not run_stage2):
        collected = collect_candidates(hours=args.hours, threshold=args.threshold, articles_dir=args.articles_dir)
        write_json(
            args.output,
            {
                "hours": args.hours,
                "raw_count": len(collected["raw_items"]),
                "already_published_count": collected.get("already_published_count", 0),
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
    stage1_report: dict[str, Any] | None = None
    collected_summary: dict[str, Any] = {}

    if run_stage1:
        collected = collect_candidates(hours=args.hours, threshold=args.threshold, articles_dir=args.articles_dir)
        collected_summary = {
            "raw_count": len(collected["raw_items"]),
            "already_published_count": collected.get("already_published_count", 0),
            "filtered_out": collected.get("filtered_out", 0),
            "deduped_count": collected.get("deduped_count", 0),
            "candidate_count": len(collected["candidates"]),
        }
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

        run_payload = {
            **stage2_report,
            "generated_at": str(stage2_report.get("generated_at") or now_taipei().isoformat(timespec="seconds")),
            "writer_model": str(stage2_report.get("writer_model") or args.writer_model),
            "collection_summary": collected_summary,
            "stage1_event_count": len(events_for_stage2),
        }

        # 1. 單次運行完整 JSON 存至 output/run_latest.json
        write_json(args.neutralize_output, run_payload)

        # 2. 產出 docs/articles/index.json 對應各篇標題 JSON
        index_payload = build_articles_index(run_payload, articles_dir=args.articles_dir)

        usage_total = (run_payload.get("total_usage") or {}).get("total_tokens", 0)
        print(
            f"=== 第二階段完成｜完整紀錄：{args.neutralize_output}｜"
            f"索引：{args.articles_dir}/index.json（{index_payload['count']} 篇）｜"
            f"單篇歸檔：{run_payload.get('saved_article_count', index_payload['count'])} 篇｜"
            f"聯網成功：{run_payload.get('online_ok_count', 0)}｜離線降級成功：{run_payload.get('offline_ok_count', 0)}｜"
            f"Tokens：{usage_total} ==="
        )


if __name__ == "__main__":
    main()
