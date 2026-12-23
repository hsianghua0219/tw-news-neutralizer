"""
驗證 Token 用量統計全鏈路正確性：
- `extract_usage` 含 thinking/thoughts tokens 防漏算且不重複計算
- 同日多輪執行經 `compact_system_status` / `merge_system_status` / `assemble_pages_site` 不會被壓扁成單次執行量
- 同一 `(date, slot)` 重跑精確扣抵舊值不雙算
- `record_supplemental_usage` 補記 `topic` 與 `summary_24h` 用量
- `summary_24h` 雙輪模型呼叫累計 `usage_out` 且不污染公開 `ai_summary_24h`
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch
from zoneinfo import ZoneInfo

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from pipeline.branch_sync import (
    assemble_pages_site,
    compact_system_status,
    merge_system_status,
)
from pipeline.publish import (
    _update_system_status,
    publish_run_log,
    record_supplemental_usage,
)
from pipeline.summary_24h import run_summary_24h_pipeline
from tools.tool_ai import extract_usage
from tools.tool_storage import load_json_dict, write_json_file

TAIPEI_TZ = ZoneInfo("Asia/Taipei")


class TokenAccountingTests(unittest.TestCase):
    def test_extract_usage_handles_thoughts_without_double_counting(self) -> None:
        # total_token_count 缺失或漏算 thoughts 時自動補足
        resp_partial = types.SimpleNamespace(
            usage_metadata=types.SimpleNamespace(
                prompt_token_count=1000,
                candidates_token_count=200,
                thoughts_token_count=300,
                total_token_count=1200,
            )
        )
        u1 = extract_usage(resp_partial)
        self.assertEqual(u1["prompt_tokens"], 1000)
        self.assertEqual(u1["candidates_tokens"], 200)
        self.assertEqual(u1["thoughts_tokens"], 300)
        self.assertEqual(u1["total_tokens"], 1500)

        # total_token_count 已包含 thoughts 與 cached 時不重複加總
        resp_full = types.SimpleNamespace(
            usage_metadata=types.SimpleNamespace(
                prompt_token_count=1000,
                cached_content_token_count=400,
                candidates_token_count=200,
                thoughts_token_count=300,
                total_token_count=1550,
            )
        )
        u2 = extract_usage(resp_full)
        self.assertEqual(u2["total_tokens"], 1550)

    def test_same_day_18_runs_accumulate_across_compact_merge_and_assemble(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            docs_dir = Path(tmp) / "docs"
            main_docs = Path(tmp) / "main_docs"
            archive_dir = Path(tmp) / "archive"
            today_dir = Path(tmp) / "today"
            site_dir = Path(tmp) / "site"

            docs_dir.mkdir(parents=True, exist_ok=True)
            main_docs.mkdir(parents=True, exist_ok=True)
            (main_docs / "index.html").write_text("<html>ok</html>", encoding="utf-8")
            write_json_file(
                today_dir / "data" / "editions" / "26" / "12" / "23" / "latest.json",
                {"date": "26/12/23", "articles": [{"fp": "fp_1", "content_type": "digest"}]},
            )

            # 模擬台北時間 06:18 ~ 23:18 共 18 輪，每輪 50,000 tokens（合計 900,000）
            for idx in range(18):
                hour = 6 + idx
                run_dt = datetime(2026, 12, 23, hour, 18, tzinfo=TAIPEI_TZ)
                slot = f"run_{hour:02d}18"
                _update_system_status(
                    docs_root=docs_dir,
                    edition_rel_path="./editions/26/12/23/latest.json",
                    yymmdd="26/12/23",
                    run_label=slot,
                    writer_model="test-model",
                    digest_count=1,
                    edition_count=1,
                    total_usage={"prompt_tokens": 35000, "candidates_tokens": 15000, "total_tokens": 50000},
                    run_dt=run_dt,
                    daily_reset_hour=0,
                    use_firestore=False,
                )
                # 模擬每輪結束後經過 branch_sync compact -> 下一輪 seed 讀回
                compacted = compact_system_status(load_json_dict(docs_dir / "system_status.json"))
                write_json_file(docs_dir / "system_status.json", compacted)

            compacted_status = load_json_dict(docs_dir / "system_status.json")
            self.assertEqual(compacted_status["daily_usage"]["26/12/23"], 900000)
            self.assertEqual(compacted_status["monthly_usage"]["26/12"], 900000)
            self.assertEqual(len(compacted_status["recent_editions"]), 1)
            self.assertNotIn("slot", compacted_status["recent_editions"][0])
            self.assertEqual(compacted_status["recent_editions"][0]["total_tokens"], 900000)

            write_json_file(today_dir / "data" / "system_status.json", compacted_status)
            assemble_pages_site(
                main_docs,
                archive_dir,
                today_dir,
                site_dir,
                now_dt=datetime(2026, 12, 23, 23, 25, tzinfo=TAIPEI_TZ),
            )
            site_status = load_json_dict(site_dir / "system_status.json")
            self.assertEqual(site_status["daily_usage"]["26/12/23"], 900000)
            self.assertEqual(site_status["monthly_usage"]["26/12"], 900000)
            self.assertEqual(site_status["recent_editions"][0]["total_tokens"], 900000)

    def test_rerun_same_slot_after_compact_and_supplemental_usage_is_idempotent(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            docs_dir = Path(tmp) / "docs"
            docs_dir.mkdir(parents=True, exist_ok=True)
            dt1 = datetime(2026, 12, 23, 6, 18, tzinfo=TAIPEI_TZ)
            dt2 = datetime(2026, 12, 23, 7, 18, tzinfo=TAIPEI_TZ)

            _update_system_status(
                docs_root=docs_dir,
                edition_rel_path="./editions/26/12/23/latest.json",
                yymmdd="26/12/23",
                run_label="run_0618",
                writer_model="m",
                digest_count=2,
                edition_count=1,
                total_usage={"prompt_tokens": 30000, "candidates_tokens": 10000, "total_tokens": 40000},
                run_dt=dt1,
            )
            record_supplemental_usage(
                docs_dir=str(docs_dir),
                slot="run_0618",
                run_dt=dt1,
                extra_usage={"prompt_tokens": 8000, "candidates_tokens": 2000, "total_tokens": 10000},
            )
            write_json_file(docs_dir / "system_status.json", compact_system_status(load_json_dict(docs_dir / "system_status.json")))

            _update_system_status(
                docs_root=docs_dir,
                edition_rel_path="./editions/26/12/23/latest.json",
                yymmdd="26/12/23",
                run_label="run_0718",
                writer_model="m",
                digest_count=2,
                edition_count=1,
                total_usage={"prompt_tokens": 40000, "candidates_tokens": 20000, "total_tokens": 60000},
                run_dt=dt2,
            )
            write_json_file(docs_dir / "system_status.json", compact_system_status(load_json_dict(docs_dir / "system_status.json")))
            mid = load_json_dict(docs_dir / "system_status.json")
            self.assertEqual(mid["daily_usage"]["26/12/23"], 110000)

            # 重跑 run_0718，用量從 60,000 改為 48,000（應精確扣抵 60,000 再加 48,000 -> 98,000）
            _update_system_status(
                docs_root=docs_dir,
                edition_rel_path="./editions/26/12/23/latest.json",
                yymmdd="26/12/23",
                run_label="run_0718",
                writer_model="m",
                digest_count=2,
                edition_count=1,
                total_usage={"prompt_tokens": 32000, "candidates_tokens": 16000, "total_tokens": 48000},
                run_dt=dt2,
            )
            write_json_file(docs_dir / "system_status.json", compact_system_status(load_json_dict(docs_dir / "system_status.json")))
            final = load_json_dict(docs_dir / "system_status.json")
            self.assertEqual(final["daily_usage"]["26/12/23"], 98000)
            self.assertEqual(final["monthly_usage"]["26/12"], 98000)
            self.assertEqual(final["recent_editions"][0]["total_tokens"], 98000)

    def test_merge_system_status_preserves_higher_daily_and_monthly_totals(self) -> None:
        older = {
            "updated_at": "2026-12-23T08:00:00+08:00",
            "daily_usage": {"26/12/22": 820000, "26/12/23": 120000},
            "monthly_usage": {"26/12": 1000000},
            "recent_editions": [{"date": "26/12/22", "total_tokens": 820000}],
        }
        newer = {
            "updated_at": "2026-12-23T12:00:00+08:00",
            "daily_usage": {"26/12/23": 350000},
            "monthly_usage": {"26/12": 1230000},
            "recent_editions": [{"date": "26/12/23", "total_tokens": 350000}],
        }
        merged = merge_system_status(older, newer)
        self.assertEqual(merged["daily_usage"]["26/12/22"], 820000)
        self.assertEqual(merged["daily_usage"]["26/12/23"], 350000)
        self.assertEqual(merged["monthly_usage"]["26/12"], 1230000)
        self.assertEqual([e["date"] for e in merged["recent_editions"]], ["26/12/23", "26/12/22"])

    def test_summary_24h_reports_two_round_usage_without_polluting_summary_obj(self) -> None:
        r1_resp = types.SimpleNamespace(
            text='{"status":"need_more_info","interim_context":"暫存","new_queries":["台灣 焦點"]}',
            usage_metadata=types.SimpleNamespace(prompt_token_count=1200, candidates_token_count=150, total_token_count=1350),
        )
        r2_resp = types.SimpleNamespace(
            text='{"lead_summary":"焦點提要","highlights":[{"category":"焦點","text":"要點一"}],"full_sections":[]}',
            usage_metadata=types.SimpleNamespace(prompt_token_count=1800, candidates_token_count=300, total_token_count=2100),
        )
        usage_out: dict[str, int] = {}
        fake_items = [{"title": "今日新聞", "source": "中央社", "url": "https://example.com/1", "published_at": "2026-12-23T09:00:00+08:00"}]

        with patch("pipeline.summary_24h.fetch_bing_news_queries", return_value=fake_items), \
             patch("tools.tool_ai.build_json_generation_config", return_value={}), \
             patch("tools.tool_ai.call_with_fallback_chain", side_effect=[(r1_resp, "gemma-a"), (r2_resp, "gemma-b")]):
            res = run_summary_24h_pipeline(
                dry_run=True,
                client=object(),
                target_dt=datetime(2026, 12, 23, 10, 0, tzinfo=TAIPEI_TZ),
                usage_out=usage_out,
            )

        self.assertIsNotNone(res)
        self.assertNotIn("usage", res)
        self.assertNotIn("_usage", res)
        self.assertEqual(usage_out["prompt_tokens"], 3000)
        self.assertEqual(usage_out["candidates_tokens"], 450)
        self.assertEqual(usage_out["total_tokens"], 3450)

    def test_publish_run_log_includes_summary_24h_tokens(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            log_path = publish_run_log(
                run_dt=datetime(2026, 12, 23, 10, 0, tzinfo=TAIPEI_TZ),
                slot="run_1000",
                mode_label="full",
                collected={},
                stage1_report={"total_usage": {"total_tokens": 10000}},
                stage2_report={"total_usage": {"total_tokens": 20000}},
                phenomenon_report={"usage": {"total_tokens": 3000}},
                summary_report={"status": "ok", "usage": {"total_tokens": 3450}},
                log_dir=tmp,
            )
            payload = load_json_dict(Path(log_path))
            self.assertEqual(payload["token_summary"]["summary_24h_tokens"], 3450)
            self.assertEqual(payload["token_summary"]["total_tokens"], 36450)


if __name__ == "__main__":
    unittest.main()
