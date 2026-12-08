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
    persist_stage1_digest,
    persist_stage2_outputs,
    sanitize_slot_name,
)
from gemini_core import (
    DEFAULT_OFFLINE_PROMPT_FILE,
    DEFAULT_ONLINE_PROMPT_FILE,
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


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 抓取、去重與兩階段 Gemini 處理")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="執行第一階段 Scout 產出事件指紋")
    parser.add_argument("--neutralize", action="store_true", help="執行第二階段 Neutralizer 產出報導")
    parser.add_argument("--full", action="store_true", help="完整執行第一階段 + 第二階段")
    parser.add_argument("--force-offline", action="store_true", help="第二階段強制走離線 RSS 模式")
    parser.add_argument("--slot", type=str, default="", help="時段名稱（由工作流定時命名）")
    parser.add_argument("--hours", type=int, default=6, help="時間窗（小時，預設 6）")
    parser.add_argument("--threshold", type=float, default=0.24, help="關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=3, help="第一階段最多處理幾個批次（0 為全數，預設 3）")
    parser.add_argument("--batch-size", type=int, default=20, help="第一階段每批候選筆數（預設 20）")
    parser.add_argument("--summary-max-chars", type=int, default=120, help="第一階段摘要最大字元數（0 不截斷）")
    parser.add_argument("--model", type=str, default=DEFAULT_SCOUT_MODEL, help="第一階段模型")
    parser.add_argument("--writer-model", type=str, default=DEFAULT_WRITER_MODEL, help="第二階段模型")
    parser.add_argument("--prompt-file", type=str, default=DEFAULT_SCOUT_PROMPT_FILE, help="第一階段提示詞路徑")
    parser.add_argument("--online-prompt-file", type=str, default=DEFAULT_ONLINE_PROMPT_FILE, help="第二階段聯網提示詞路徑")
    parser.add_argument("--offline-prompt-file", type=str, default=DEFAULT_OFFLINE_PROMPT_FILE, help="第二階段離線提示詞路徑")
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
    slot = sanitize_slot_name(args.slot)
    articles_dir = (Path(args.docs_dir) / "articles").as_posix()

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
            slot=slot,
            mode_label="dry-run",
            collected=collected,
            stage1_report=None,
            stage2_report=None,
            log_dir=args.log_dir,
        )
        print(f"=== 本地預覽完成（未呼叫 Gemini）｜日誌：{log_file} ===")
        return

    collected: dict[str, Any] | None = None
    stage1_report: dict[str, Any] | None = None
    events_for_stage2: list[dict[str, Any]] = []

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
        stage1_report["slot"] = slot
        stage1_report["generated_at"] = run_dt.isoformat(timespec="seconds")
        persist_stage1_digest(stage1_report=stage1_report, digest_output=args.digest_output)
        events_for_stage2 = stage1_report.get("events") or []
    elif run_stage2:
        digest_path = resolve_path(args.digest_output)
        if not digest_path.is_file():
            raise FileNotFoundError(f"找不到第一階段輸出檔：{digest_path}，請先執行 --digest 或改用 --full")
        digest_data = json.loads(digest_path.read_text(encoding="utf-8"))
        if isinstance(digest_data, dict):
            stage1_report = digest_data
            events_for_stage2 = digest_data.get("events") or []
            if not (args.slot or "").strip() and isinstance(digest_data.get("slot"), str) and digest_data["slot"].strip():
                slot = sanitize_slot_name(digest_data["slot"])
            parsed_dt = _parse_iso_taipei(digest_data.get("generated_at"))
            if parsed_dt is not None:
                run_dt = parsed_dt

    if not run_stage2:
        log_file = persist_pipeline_log(
            run_dt=run_dt,
            slot=slot,
            mode_label="digest",
            collected=collected,
            stage1_report=stage1_report,
            stage2_report=None,
            log_dir=args.log_dir,
        )
        print(f"=== 第一階段完成｜事件數：{len(events_for_stage2)}｜日誌：{log_file} ===")
        return

    print(f"[Neutralizer] 事件數：{len(events_for_stage2)} | 強制離線：{args.force_offline}")
    stage2_report = run_stage2_pipeline(
        events=events_for_stage2,
        writer_model=args.writer_model,
        online_prompt_file=args.online_prompt_file,
        offline_prompt_file=args.offline_prompt_file,
        force_offline=args.force_offline,
        max_retries=args.max_retries,
    )
    persisted = persist_stage2_outputs(
        stage2_report=stage2_report,
        docs_dir=args.docs_dir,
        slot=slot,
        run_dt=run_dt,
    )
    stage2_report.update(persisted)

    log_file = persist_pipeline_log(
        run_dt=run_dt,
        slot=slot,
        mode_label="full" if args.full else "neutralize",
        collected=collected,
        stage1_report=stage1_report,
        stage2_report=stage2_report,
        log_dir=args.log_dir,
    )
    s1_tokens = int((((stage1_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    s2_tokens = int(((stage2_report.get("total_usage") or {}).get("total_tokens")) or 0)
    print(
        f"=== 完成｜時段版面：{persisted['edition_file']}｜"
        f"單篇歸檔：{persisted['saved_article_count']} 篇｜"
        f"系統板塊：{persisted['system_status_file']}｜"
        f"運行日誌：{log_file}｜Tokens：{s1_tokens + s2_tokens}（S1:{s1_tokens} / S2:{s2_tokens}）==="
    )


if __name__ == "__main__":
    main()
