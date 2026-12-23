"""
新聞去情緒化管線主控入口模組。

職責：
- 解析命令列參數並驗證模式（`--reset`、`--dry-run`、`--digest`、`--neutralize`、`--full`）。
- 協調抓取收集、初篩分流（triage）、正刊編寫（edition）、發布落盤（publish）與議題追蹤（topic）之執行時序。
- 彙總並輸出整體運行摘要與診斷日誌路徑。

邊界條件：
- `--reset` 模式僅清理測試環境 `.json` 檔案（可搭配 `--dry-run` 預覽）並立即結束。
- `--neutralize` 獨立執行時須確保第一階段暫存預覽檔已存在，否則拋出 FileNotFoundError。
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import traceback
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[2]
for _p in (str(SCRIPTS_DIR), str(REPO_ROOT)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from pipeline.edition import DEFAULT_EDITION_PROMPT_FILE, DEFAULT_WRITER_MODEL, run_edition
from pipeline.publish import (
    clean_test_json,
    load_triage_preview,
    publish_outputs,
    publish_run_log,
    publish_triage_preview,
    sanitize_slot_name,
)
from pipeline.topic import DEFAULT_PHENOMENON_MODEL, DEFAULT_PHENOMENON_PROMPT_FILE, run_topic_tracker
from pipeline.triage import (
    DEFAULT_SCOUT_MODEL,
    DEFAULT_SCOUT_PROMPT_FILE,
    apply_post_routing,
    collect_candidates,
    filter_raw_candidates,
    find_last_pipeline_run_time,
    resolve_rss_window_minutes,
    run_triage,
)
from tools.tool_ai import now_taipei, parse_iso_taipei
from tools.tool_config import export_public_site_config, get_prompt_file, load_local_env, reload_site_config
from tools.tool_firestore import get_firestore_client, is_firestore_configured
import os


def parse_args() -> argparse.Namespace:
    """解析主控入口命令列旗標與預設參數。"""
    parser = argparse.ArgumentParser(description="RSS 抓取、去重與離線 Gemini 摘要／正刊／議題追蹤管線")
    parser.add_argument("--reset", action="store_true", help="僅清理指定測試目錄內的 .json 檔（可搭配 --dry-run）")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="僅執行第一階段即時摘要與正刊線索篩選")
    parser.add_argument("--neutralize", action="store_true", help="僅執行第二階段正刊長文生成")
    parser.add_argument("--full", action="store_true", help="完整執行摘要 ＋ 正刊長文 ＋ 議題追蹤")
    parser.add_argument("--summary", action="store_true", help="執行 24 小時新聞摘要懶人包管線（存入 Firestore，不寫回 GitHub）")
    parser.add_argument("--fallback-check", action="store_true", help="若一小時內已有執行紀錄則 exit 0（備援排程模式）")
    parser.add_argument("--skip-topic", action="store_true", help="略過議題追蹤")
    parser.add_argument("--force-topic", action="store_true", help="忽略每日一次限制，強制執行議題追蹤")
    parser.add_argument("--enable-fulltext", action="store_true", help="對搜尋連結啟用 trafilatura 正文擷取與壓縮")
    parser.add_argument("--slot", type=str, default="", help="執行批次標籤（留空自動以時間戳記命名）")
    parser.add_argument("--minutes", type=int, default=0, help="時間窗（分鐘；0 為自動依時間差+5分鐘，上限60分鐘）")
    parser.add_argument("--hours", type=int, default=None, help="時間窗（小時，選填；有指定時會覆寫 --minutes）")
    parser.add_argument("--threshold", type=float, default=0.42, help="關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=2, help="第一階段最多處理幾個批次（0 為全數，預設 2）")
    parser.add_argument("--batch-size", type=int, default=12, help="第一階段每批候選筆數（預設 12）")
    parser.add_argument("--summary-max-chars", type=int, default=120, help="第一階段輸入摘要最大字元數")
    parser.add_argument("--max-editions", type=int, default=0, help="單輪新正刊手動安全上限（預設 0＝不限制，由統一標準與動態單日比例控管；不影響 append_update）")
    parser.add_argument("--model", type=str, default=None, help="第一階段與議題追蹤共用覆寫模型（未指定時各自採用階段預設模型）")
    parser.add_argument("--writer-model", type=str, default=DEFAULT_WRITER_MODEL, help="第二階段正刊模型")
    parser.add_argument("--prompt-file", type=str, default=None, help="第一階段提示詞路徑（未指定時依站點設定自動選擇）")
    parser.add_argument("--edition-prompt-file", type=str, default=None, help="第二階段正刊提示詞路徑（未指定時依站點設定自動選擇）")
    parser.add_argument("--topic-prompt-file", type=str, default=None, help="議題追蹤提示詞路徑（未指定時依站點設定自動選擇）")
    parser.add_argument("--max-retries", type=int, default=3, help="503 最大退避重試次數")
    parser.add_argument("--docs-dir", type=str, default="docs", help="前端目錄")
    parser.add_argument("--profile", type=str, default="", help="站點設定套件名稱（例如 zh-tw、zh-hk、en-us、global）")
    parser.add_argument("--config", type=str, default="", help="自訂站點設定檔路徑（例：profiles/zh-hk/site.config.json）")
    parser.add_argument("--log-dir", type=str, default="output", help="運行診斷日誌目錄")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="第一階段暫存檔路徑")
    return parser.parse_args()


def main() -> None:
    """依命令列參數執行測試環境重置或新聞去情緒化管線主流程。"""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(line_buffering=True)
            except Exception:
                pass
    load_local_env()
    args = parse_args()
    if str(getattr(args, "profile", "") or "").strip():
        os.environ["SITE_PROFILE"] = str(args.profile).strip()
        os.environ.pop("SITE_CONFIG", None)
        reload_site_config()
    if str(getattr(args, "config", "") or "").strip():
        os.environ["SITE_CONFIG"] = str(args.config).strip()
        reload_site_config(args.config)

    if args.reset:
        clean_test_json(dry_run=args.dry_run)
        return

    try:
        export_public_site_config(args.docs_dir)
    except Exception as cfg_exc:
        print(f"[警告] 匯出前端 site.config.json 失敗（不中斷主流程）：{cfg_exc}")

    try:
        from tools.tool_rss import export_rss_alerts
        alerts_out = export_rss_alerts(args.docs_dir)
        if alerts_out is not None:
            print(f"[示警] 已依 site.config.json RSS 來源更新：{alerts_out}")
    except Exception as alert_exc:
        print(f"[警告] 匯出 RSS 示警 alerts.json 失敗（不中斷主流程）：{alert_exc}")

    if args.summary and not (args.digest or args.neutralize or args.full):
        from pipeline.summary_24h import run_summary_24h_pipeline
        summary_res = run_summary_24h_pipeline(
            dry_run=args.dry_run,
            target_dt=now_taipei(),
            docs_dir=args.docs_dir,
        )
        if summary_res is None:
            sys.exit(1)
        return

    run_dt = now_taipei()

    # 備援排程檢查：若開啟 --fallback-check 或 GITHUB_EVENT_NAME 為 schedule，且一小時內已有執行紀錄，直接 exit 0
    if args.fallback_check or os.environ.get("GITHUB_EVENT_NAME") == "schedule":
        last_dt = find_last_pipeline_run_time(docs_dir=args.docs_dir)
        if last_dt:
            diff_minutes = (run_dt - last_dt).total_seconds() / 60
            if 0 <= diff_minutes < 60:
                print(f"[備援排程] 過去一小時內已有執行紀錄（距今 {diff_minutes:.1f} 分鐘），外部呼叫正常，退出執行 (exit 0)。")
                return

    run_label = sanitize_slot_name(args.slot or run_dt.strftime("run_%H%M"))
    articles_dir = (Path(args.docs_dir) / "articles").as_posix()
    topics_file = (Path(args.docs_dir) / "topics.json").as_posix()
    pool_file = (Path(args.log_dir) / "topic_candidate_pool.json").as_posix()

    run_stage1 = args.digest or args.full
    run_stage2 = args.neutralize or args.full

    if args.hours is not None and args.hours > 0:
        effective_minutes = int(args.hours * 60)
    else:
        effective_minutes = resolve_rss_window_minutes(
            explicit_minutes=args.minutes,
            docs_dir=args.docs_dir,
            now_dt=run_dt,
        )
    effective_hours = max(1, (effective_minutes + 59) // 60)

    collected: dict[str, Any] | None = None
    if args.dry_run or (not run_stage1 and not run_stage2) or run_stage1:
        raw_collected = collect_candidates(
            hours=effective_hours,
            minutes=effective_minutes,
            threshold=args.threshold,
            articles_dir=articles_dir,
        )
        collected = filter_raw_candidates(raw_collected)

    if args.dry_run or (not run_stage1 and not run_stage2):
        log_file = publish_run_log(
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

    stage1_report: dict[str, Any] | None = None
    events_for_downstream: list[dict[str, Any]] = []

    if run_stage1:
        stage1_report = run_triage(
            collected=collected or {},
            hours=effective_hours,
            minutes=effective_minutes,
            threshold=args.threshold,
            batch_size=args.batch_size,
            max_integrate=args.max_integrate,
            summary_max_chars=args.summary_max_chars,
            model=args.model or DEFAULT_SCOUT_MODEL,
            prompt_file=args.prompt_file or get_prompt_file("scout"),
            max_retries=args.max_retries,
            enable_external_search=True,
            enable_fulltext=args.enable_fulltext,
            docs_dir=args.docs_dir,
            run_dt=run_dt,
        )
        stage1_report["slot"] = run_label
        stage1_report["generated_at"] = run_dt.isoformat(timespec="seconds")
        events_for_downstream = apply_post_routing(stage1_report.get("events") or [])
        stage1_report["events"] = events_for_downstream
        publish_triage_preview(stage1_report=stage1_report, digest_output=args.digest_output)
    elif run_stage2:
        digest_data = load_triage_preview(args.digest_output)
        if isinstance(digest_data, dict):
            stage1_report = digest_data
            events_for_downstream = apply_post_routing(digest_data.get("events") or [])
            stage1_report["events"] = events_for_downstream
            parsed_dt = parse_iso_taipei(digest_data.get("generated_at"))
            if parsed_dt is not None:
                run_dt = parsed_dt

    edition_events = [ev for ev in events_for_downstream if bool(ev.get("to_edition", ev.get("promote_to_edition")))]
    stage2_report: dict[str, Any] | None = None
    if run_stage2:
        stage2_report = run_edition(
            events=edition_events,
            writer_model=args.writer_model,
            edition_prompt_file=args.edition_prompt_file or get_prompt_file("editor"),
            max_retries=args.max_retries,
            max_editions_per_run=args.max_editions,
        )

    use_firestore = is_firestore_configured(require_write=True)
    if use_firestore:
        fs_client = get_firestore_client(require_write=True)
        fs_client.set_sync_meta(
            {
                "pipeline_write_state": "writing",
                "pipeline_write_started_at": now_taipei().isoformat(timespec="seconds"),
                "pipeline_write_slot": run_label,
            }
        )

    persisted: dict[str, Any] = {}
    topic_report: dict[str, Any] | None = None
    log_file = ""
    try:
        persisted = publish_outputs(
            stage1_report=stage1_report if run_stage1 else None,
            stage2_report=stage2_report,
            docs_dir=args.docs_dir,
            slot=run_label,
            run_dt=run_dt,
        )
        if stage2_report is not None:
            stage2_report.update(persisted)

        articles_for_topic = (stage2_report or {}).get("articles") or []
        topic_events = [ev for ev in events_for_downstream if bool(ev.get("is_topic_candidate", True))]
        if args.full and not args.skip_topic:
            topic_report = run_topic_tracker(
                events=topic_events,
                articles=articles_for_topic,
                topics_file=topics_file,
                pool_file=pool_file,
                model=args.model or DEFAULT_PHENOMENON_MODEL,
                prompt_file=args.topic_prompt_file or get_prompt_file("topic"),
                run_dt=run_dt,
                max_retries=args.max_retries,
                once_per_day=not args.force_topic,
                enable_fulltext=args.enable_fulltext,
            )

        summary_usage: dict[str, int] = {}
        summary_report: dict[str, Any] | None = None
        if (args.summary or args.full) and not args.dry_run:
            try:
                from pipeline.summary_24h import run_summary_24h_pipeline
                summary_res = run_summary_24h_pipeline(
                    dry_run=args.dry_run,
                    target_dt=run_dt,
                    docs_dir=args.docs_dir,
                    usage_out=summary_usage,
                )
                summary_report = {
                    "status": "ok" if summary_res is not None else "empty",
                    "usage": dict(summary_usage),
                }
                if summary_res is None:
                    print("[警告] 24 小時新聞摘要產出未完成（回傳空結果，不影響正刊發布）")
            except Exception as sum_exc:
                summary_report = {"status": "error", "error": str(sum_exc), "usage": dict(summary_usage)}
                print(f"[警告] 24 小時新聞摘要產出失敗（不影響正刊發布）：{sum_exc}")
                traceback.print_exc()

        tp_usage = (topic_report or {}).get("usage") or {}
        extra_usage = {
            "prompt_tokens": int(tp_usage.get("prompt_tokens") or 0) + int(summary_usage.get("prompt_tokens") or 0),
            "candidates_tokens": int(tp_usage.get("candidates_tokens") or 0) + int(summary_usage.get("candidates_tokens") or 0),
            "thoughts_tokens": int(tp_usage.get("thoughts_tokens") or 0) + int(summary_usage.get("thoughts_tokens") or 0),
            "total_tokens": int(tp_usage.get("total_tokens") or 0) + int(summary_usage.get("total_tokens") or 0),
        }
        if extra_usage["total_tokens"] > 0 and not args.dry_run:
            from pipeline.publish import record_supplemental_usage
            record_supplemental_usage(
                docs_dir=args.docs_dir,
                slot=run_label,
                run_dt=run_dt,
                extra_usage=extra_usage,
            )

        log_file = publish_run_log(
            run_dt=run_dt,
            slot=run_label,
            mode_label="full" if args.full else ("digest" if run_stage1 else "neutralize"),
            collected=collected,
            stage1_report=stage1_report,
            stage2_report=stage2_report,
            phenomenon_report=topic_report,
            summary_report=summary_report,
            log_dir=args.log_dir,
        )
    finally:
        if use_firestore:
            try:
                finished_iso = now_taipei().isoformat(timespec="seconds")
                fs_client = get_firestore_client(require_write=True)
                fs_client.set_sync_meta(
                    {
                        "pipeline_write_state": "idle",
                        "pipeline_write_slot": run_label,
                        "last_pipeline_run_at": finished_iso,
                    },
                    updated_at=finished_iso,
                )
            except Exception as lock_exc:
                print(f"[警告] 釋放 pipeline_write_state 寫入鎖失敗：{lock_exc}")

    s1_tokens = int((((stage1_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    s2_tokens = int((((stage2_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    tp_tokens = int((((topic_report or {}).get("usage") or {}).get("total_tokens")) or 0)
    sum_tokens = int(summary_usage.get("total_tokens") or 0)
    updated_file = persisted.get("edition_file") or persisted.get("digest_file") or ""
    print(
        f"=== 完成｜更新檔案：{updated_file}｜"
        f"摘要：{persisted.get('digest_saved_count', 0)} 篇｜正刊：{persisted.get('edition_saved_count', 0)} 篇｜"
        f"更新舊文：{persisted.get('edition_updated_count', 0)} 篇｜"
        f"議題狀態：{(topic_report or {}).get('status', 'skipped')}｜"
        f"日誌：{log_file}｜Tokens：{s1_tokens + s2_tokens + tp_tokens + sum_tokens} ==="
    )


if __name__ == "__main__":
    main()
