"""
動態 RSS 時間窗（本次時間減去上次時間 + 5 分鐘，最多 60 分鐘上限）單元測試。
"""
from datetime import datetime
from pathlib import Path
import tempfile
import unittest

from pipeline.triage import find_last_pipeline_run_time, resolve_rss_window_minutes
from tools.tool_ai import TAIPEI_TZ
from tools.tool_storage import write_json_file


class TestDynamicWindow(unittest.TestCase):
    def test_explicit_minutes_precedence(self) -> None:
        # 手動指定時直接採用該數字
        eff = resolve_rss_window_minutes(explicit_minutes=45)
        self.assertEqual(eff, 45)

    def test_default_when_no_prior_history(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            empty_docs = Path(tmp) / "docs"
            empty_docs.mkdir()

            eff = resolve_rss_window_minutes(docs_dir=empty_docs)
            self.assertEqual(eff, 60)

    def test_time_diff_plus_five_minutes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            docs_dir = Path(tmp) / "docs"
            docs_dir.mkdir()

            # 模擬 30 分鐘前執行
            write_json_file(
                docs_dir / "system_status.json",
                {"updated_at": "2026-12-21T10:00:00+08:00"},
            )

            now_dt = datetime(2026, 12, 21, 10, 30, 0, tzinfo=TAIPEI_TZ)
            eff = resolve_rss_window_minutes(docs_dir=docs_dir, now_dt=now_dt)
            # 30 分鐘 + 5 分鐘 = 35 分鐘
            self.assertEqual(eff, 35)

    def test_cap_at_sixty_minutes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            docs_dir = Path(tmp) / "docs"
            docs_dir.mkdir()

            # 模擬 58 分鐘前執行 (58 + 5 = 63 -> 上限 60)
            write_json_file(
                docs_dir / "system_status.json",
                {"updated_at": "2026-12-21T10:00:00+08:00"},
            )

            now_dt = datetime(2026, 12, 21, 10, 58, 0, tzinfo=TAIPEI_TZ)
            eff = resolve_rss_window_minutes(docs_dir=docs_dir, now_dt=now_dt)
            self.assertEqual(eff, 60)

            # 模擬隔夜超長間隔（7 小時前執行） -> 上限 60
            write_json_file(
                docs_dir / "system_status.json",
                {"updated_at": "2026-12-21T23:25:00+08:00"},
            )
            now_morning = datetime(2026, 12, 22, 6, 25, 0, tzinfo=TAIPEI_TZ)
            eff_morning = resolve_rss_window_minutes(docs_dir=docs_dir, now_dt=now_morning)
            self.assertEqual(eff_morning, 60)

    def test_find_last_pipeline_run_time_from_meta(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            docs_dir = Path(tmp) / "docs"
            data_dir = docs_dir / "data"
            data_dir.mkdir(parents=True)

            write_json_file(
                data_dir / "meta.json",
                {"updated_at": "2026-12-21T09:25:00+08:00"},
            )

            last_dt = find_last_pipeline_run_time(docs_dir=docs_dir)
            self.assertIsNotNone(last_dt)
            self.assertEqual(last_dt.isoformat(), "2026-12-21T09:25:00+08:00")


if __name__ == "__main__":
    unittest.main()
