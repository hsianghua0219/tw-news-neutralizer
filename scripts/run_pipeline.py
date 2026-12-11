from __future__ import annotations

import argparse
from datetime import datetime
import json
from pathlib import Path
import sys
from typing import Any

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from article_writer import (
    persist_pipeline_log,
    persist_pipeline_outputs,
    persist_stage1_digest,
    sanitize_slot_name,
)
from gemini_core import (
    DEFAULT_EDITION_PROMPT_FILE,
    DEFAULT_PHENOMENON_PROMPT_FILE,
    DEFAULT_SCOUT_MODEL,
    DEFAULT_SCOUT_PROMPT_FILE,
    DEFAULT_WRITER_MODEL,
    TAIPEI_TZ,
    collect_candidates,
    now_taipei,
    resolve_path,
)
from stage1_scout import run_stage1_scout
from stage2_neutralizer import run_stage2_pipeline
from topic_tracker import run_topic_tracker


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 抓取、去重與離線 Gemini 摘要／正刊／議題追蹤管線")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="僅執行第一階段即時摘要與正刊線索篩選")
    parser.add_argument("--neutralize", action="store_true", help="僅執行第二階段正刊長文生成")
    parser.add_argument("--full", action="store_true", help="完整執行摘要 ＋ 正刊長文 ＋ 議題追蹤")
    parser.add_argument("--skip-topic", action="store_true", help="略過議題追蹤")
    parser.add_argument("--slot", type=str, default="", help="執行批次標籤（留空自動以時間戳記命名）")
    parser.add_argument("--hours", type=int, default=4, help="時間窗（小時，預設 4）")
    parser.add_argument("--threshold", type=float, default=0.42, help="關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=3, help="第一階段最多處理幾個批次（0 為全數，預設 3）")
    parser.add_argument("--batch-size", type=int, default=20, help="第一階段每批候選筆數（預設 20）")
    parser.add_argument("--summary-max-chars", type=int, default=120, help="第一階段輸入摘要最大字元數")
    parser.add_argument("--max-editions", type=int, default=6, help="單輪最多生成的正刊長文篇數（分散配額，預設 6）")
    parser.add_argument("--model", type=str, default=DEFAULT_SCOUT_MODEL, help="第一階段與議題追蹤模型")
    parser.add_argument("--writer-model", type=str, default=DEFAULT_WRITER_MODEL, help="第二階段正刊模型")
    parser.add_argument("--prompt-file", type=str, default=DEFAULT_SCOUT_PROMPT_FILE, help="第一階段提示詞路徑")
    parser.add_argument("--edition-prompt-file", type=str, default=DEFAULT_EDITION_PROMPT_FILE, help="第二階段正刊提示詞路徑")
    parser.add_argument("--topic-prompt-file", type=str, default=DEFAULT_PHENOMENON_PROMPT_FILE, help="議題追蹤提示詞路徑")
    parser.add_argument("--max-retries", type=int, default=3, help="503 最大退避重試次數")
    parser.add_argument("--docs-dir", type=str, default="docs", help="前端目錄")
    parser.add_argument("--log-dir", type=str, default="output", help="運行診斷日誌目錄")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="第一階段暫存檔路徑")
    return parser.parse_args()


def _parse_iso_taipei(raw: Any) -> datetime | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return dt.astimezone(TAIPEI_TZ) if dt.tzinfo else dt.replace(tzinfo=TAIPEI_TZ)
    except ValueError:
        return None


def main() -> None:
    args = parse_args()
    run_dt = now_taipei()
    run_label = sanitize_slot_name(args.slot or run_dt.strftime("run_%H%M"))
    articles_dir = (Path(args.docs_dir) / "articles").as_posix()
    topics_file = (Path(args.docs_dir) / "topics.json").as_posix()

    run_stage1 = args.digest or args.full
    run_stage2 = args.neutralize or args.full

    if args.dry_run or (not run_stage1 and not run_stage2):
        collected = collect_candidates(
            hours=args.hours,
            threshold=args.threshold,
            articles_dir=articles_dir,
        )
        log_file = persist_pipeline_log(
            run_dt=run_dt,
            slot=run_label,
            mode_label="dry-run",
            collected=collected,
            stage1_report=None,
            stage2_report=None,
            phenomenon_report=None,
            log_dir=args.log_dir,
        )
        print(f"=== 本地預覽完成（未呼叫 Gemini）｜日誌：{log_file} ===")
        return

    collected: dict[str, Any] | None = None
    stage1_report: dict[str, Any] | None = None
    events_for_downstream: list[dict[str, Any]] = []

    if run_stage1:
        collected = collect_candidates(
            hours=args.hours,
            threshold=args.threshold,
            articles_dir=articles_dir,
        )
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
        )
        stage1_report["slot"] = run_label
        stage1_report["generated_at"] = run_dt.isoformat(timespec="seconds")
        persist_stage1_digest(stage1_report=stage1_report, digest_output=args.digest_output)
        events_for_downstream = stage1_report.get("events") or []
    elif run_stage2:
        digest_path = resolve_path(args.digest_output)
        if not digest_path.is_file():
            raise FileNotFoundError(f"找不到第一階段輸出檔：{digest_path}，請先執行 --digest 或改用 --full")
        digest_data = json.loads(digest_path.read_text(encoding="utf-8"))
        if isinstance(digest_data, dict):
            stage1_report = digest_data
            events_for_downstream = digest_data.get("events") or []
            parsed_dt = _parse_iso_taipei(digest_data.get("generated_at"))
            if parsed_dt is not None:
                run_dt = parsed_dt

    stage2_report: dict[str, Any] | None = None
    if run_stage2:
        stage2_report = run_stage2_pipeline(
            events=events_for_downstream,
            writer_model=args.writer_model,
            edition_prompt_file=args.edition_prompt_file,
            max_retries=args.max_retries,
            max_editions_per_run=args.max_editions,
        )

    persisted = persist_pipeline_outputs(
        stage1_report=stage1_report if run_stage1 else None,
        stage2_report=stage2_report,
        docs_dir=args.docs_dir,
        slot=run_label,
        run_dt=run_dt,
    )
    if stage2_report is not None:
        stage2_report.update(persisted)

    articles_for_topic = (stage2_report or {}).get("articles") or []
    topic_report: dict[str, Any] | None = None
    if args.full and not args.skip_topic:
        topic_report = run_topic_tracker(
            events=events_for_downstream,
            articles=articles_for_topic,
            topics_file=topics_file,
            model=args.model,
            prompt_file=args.topic_prompt_file,
            run_dt=run_dt,
            max_retries=args.max_retries,
        )

    log_file = persist_pipeline_log(
        run_dt=run_dt,
        slot=run_label,
        mode_label="full" if args.full else ("digest" if run_stage1 else "neutralize"),
        collected=collected,
        stage1_report=stage1_report,
        stage2_report=stage2_report,
        phenomenon_report=topic_report,
        log_dir=args.log_dir,
    )

    s1_tokens = int((((stage1_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    s2_tokens = int((((stage2_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    tp_tokens = int((((topic_report or {}).get("usage") or {}).get("total_tokens")) or 0)
    updated_file = persisted.get("edition_file") or persisted.get("digest_file") or ""
    print(
        f"=== 完成｜更新檔案：{updated_file}｜"
        f"摘要：{persisted.get('digest_saved_count', 0)} 篇｜正刊：{persisted.get('edition_saved_count', 0)} 篇｜"
        f"議題狀態：{(topic_report or {}).get('status', 'skipped')}｜"
        f"日誌：{log_file}｜Tokens：{s1_tokens + s2_tokens + tp_tokens} ==="
    )


if __name__ == "__main__":
    main()