"""純 GitHub 三分支滾動歸檔、Pages 整合與 Firestore 推送失敗救援之單元測試。"""
from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import sys
import tempfile
import unittest

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from pipeline.branch_sync import (
    RECOVERY_META_DOC_ID,
    TAIPEI_TZ,
    assemble_pages_site,
    clear_recovery_bundle,
    consolidate_past_days_to_archive,
    detect_rollover,
    export_workspace_to_today_dir,
    load_and_apply_recovery_bundle,
    save_recovery_bundle,
)
from pipeline.summary_24h import persist_summary_to_local_status
from tools.tool_storage import load_json_dict, write_json_file


class _FakeFirestoreClient:
    def __init__(self) -> None:
        self.store: dict[str, dict[str, dict]] = {}
        self.get_calls = 0

    def get_document(self, collection: str, doc_id: str):
        self.get_calls += 1
        doc = (self.store.get(collection) or {}).get(doc_id)
        return dict(doc) if isinstance(doc, dict) else None

    def list_collection_docs(self, collection: str):
        col = self.store.get(collection) or {}
        return [{"_doc_id": k, **v} for k, v in col.items()]

    def upsert_documents(self, collection: str, items):
        col = self.store.setdefault(collection, {})
        for doc_id, data in items:
            col[doc_id] = dict(data)

    def delete_documents(self, collection: str, doc_ids):
        col = self.store.get(collection) or {}
        for doc_id in doc_ids:
            col.pop(doc_id, None)


class TestBranchSync(unittest.TestCase):
    def test_detect_rollover_same_day_and_next_day_and_legacy(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            today_dir = Path(tmp) / "today"
            write_json_file(today_dir / "data" / "meta.json", {"active_date": "2026-12-21"})

            res_same = detect_rollover(today_dir, now_dt=datetime(2026, 12, 21, 14, 0, tzinfo=TAIPEI_TZ))
            self.assertFalse(res_same["needs_rollover"])
            self.assertEqual(res_same["active_date"], "2026-12-21")

            res_next = detect_rollover(today_dir, now_dt=datetime(2026, 12, 22, 0, 10, tzinfo=TAIPEI_TZ))
            self.assertTrue(res_next["needs_rollover"])
            self.assertEqual(res_next["today_iso"], "2026-12-22")

            legacy_dir = Path(tmp) / "legacy"
            write_json_file(legacy_dir / "docs" / "editions" / "26" / "12" / "20" / "latest.json", {"articles": []})
            res_legacy = detect_rollover(legacy_dir, now_dt=datetime(2026, 12, 21, 9, 0, tzinfo=TAIPEI_TZ))
            self.assertTrue(res_legacy["needs_rollover"])

    def test_consolidate_past_days_filters_digest_and_merged_and_migrates_legacy(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            today_dir = Path(tmp) / "today"
            archive_dir = Path(tmp) / "archive"

            write_json_file(
                today_dir / "data" / "dedup_state.json",
                {"reviewed_pairs": {}, "merged_fps": {"fp_merged": "2026-12-20T10:00:00+08:00"}},
            )
            write_json_file(
                today_dir / "data" / "editions" / "26" / "12" / "20" / "latest.json",
                {
                    "date": "26/12/20",
                    "articles": [
                        {
                            "fp": "fp_ed_1",
                            "content_type": "edition",
                            "title": "正刊議題",
                            "published_at": "2026-12-20T09:00:00+08:00",
                            "background": "完整內文背景",
                            "perspectives": [{"actor": "甲", "points": ["重點"]}],
                            "_fromFirestore": True,
                            "synced_to_github": "0",
                        },
                        {
                            "fp": "fp_dg_1",
                            "content_type": "digest",
                            "title": "選讀新聞應被精簡排除",
                            "published_at": "2026-12-20T08:00:00+08:00",
                            "background": "摘要",
                        },
                        {
                            "fp": "fp_merged",
                            "content_type": "edition",
                            "title": "已被合併舊指紋應被排除",
                            "published_at": "2026-12-20T07:00:00+08:00",
                            "background": "舊文",
                        },
                    ],
                },
            )
            # 模擬舊版 docs/articles 遺留正刊
            write_json_file(
                today_dir / "docs" / "articles" / "26" / "12" / "19" / "fp_legacy.json",
                {
                    "fp": "fp_legacy",
                    "content_type": "edition",
                    "title": "舊版正刊遷移",
                    "published_at": "2026-12-19T12:00:00+08:00",
                    "background": "舊版背景",
                    "perspectives": [{"actor": "乙", "points": ["觀點"]}],
                },
            )

            res = consolidate_past_days_to_archive(
                today_dir,
                archive_dir,
                now_dt=datetime(2026, 12, 21, 0, 15, tzinfo=TAIPEI_TZ),
            )
            self.assertIn("26/12/20", res["archived_dates"])
            self.assertIn("26/12/19", res["archived_dates"])

            d20 = load_json_dict(archive_dir / "editions" / "26" / "12" / "20" / "latest.json")
            self.assertEqual([a["fp"] for a in d20["articles"]], ["fp_ed_1"])
            art = d20["articles"][0]
            self.assertTrue(art["inline_detail"])
            self.assertNotIn("_fromFirestore", art)
            self.assertNotIn("synced_to_github", art)

            d19 = load_json_dict(archive_dir / "editions" / "26" / "12" / "19" / "latest.json")
            self.assertEqual([a["fp"] for a in d19["articles"]], ["fp_legacy"])

            manifest = load_json_dict(archive_dir / "manifest.json")
            self.assertEqual(manifest["archived_dates"], ["26/12/20", "26/12/19"])
            self.assertEqual(manifest["archived_count"], 2)

    def test_export_today_rollover_reset_and_append_update_propagation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            work_docs = Path(tmp) / "work_docs"
            work_logs = Path(tmp) / "work_logs"
            today_dir = Path(tmp) / "today"
            archive_dir = Path(tmp) / "archive"

            # 預置舊前端檔案與舊日期檔案，驗證 rollover_reset 會清乾淨
            (today_dir / "docs").mkdir(parents=True, exist_ok=True)
            (today_dir / "docs" / "index.html").write_text("<html>old</html>", encoding="utf-8")
            write_json_file(
                today_dir / "data" / "editions" / "26" / "12" / "20" / "latest.json",
                {"date": "26/12/20", "articles": [{"fp": "fp_old", "content_type": "edition"}]},
            )
            # 歸檔分支有前一日正刊
            write_json_file(
                archive_dir / "editions" / "26" / "12" / "20" / "latest.json",
                {
                    "date": "26/12/20",
                    "articles": [
                        {
                            "fp": "fp_prev",
                            "content_type": "edition",
                            "title": "昨日正刊",
                            "published_at": "2026-12-20T11:00:00+08:00",
                            "updated_at": "2026-12-20T11:00:00+08:00",
                            "background": "初版內容",
                            "updates": [],
                        }
                    ],
                },
            )
            # 工作目錄同時有今日文章與對昨日正刊的 append_update
            write_json_file(
                work_docs / "editions" / "26" / "12" / "21" / "latest.json",
                {
                    "date": "26/12/21",
                    "articles": [
                        {
                            "fp": "fp_today",
                            "content_type": "digest",
                            "title": "今日選讀",
                            "published_at": "2026-12-21T08:00:00+08:00",
                            "background": "今日摘要",
                        }
                    ],
                },
            )
            write_json_file(
                work_docs / "editions" / "26" / "12" / "20" / "latest.json",
                {
                    "date": "26/12/20",
                    "articles": [
                        {
                            "fp": "fp_prev",
                            "content_type": "edition",
                            "title": "昨日正刊",
                            "published_at": "2026-12-20T11:00:00+08:00",
                            "updated_at": "2026-12-21T08:30:00+08:00",
                            "background": "初版內容",
                            "updates": [{"at": "2026-12-21T08:30:00+08:00", "note": "最新進展"}],
                        }
                    ],
                },
            )
            write_json_file(work_docs / "topics.json", {"updated_at": "2026-12-21T08:30:00+08:00", "topics": [{"id": "t1"}]})
            write_json_file(work_docs / "system_status.json", {"updated_at": "2026-12-21T08:30:00+08:00", "edition_total_count": 5})
            write_json_file(work_logs / "dedup_state.json", {"reviewed_pairs": {"a|b": "keep"}, "merged_fps": {}})

            res = export_workspace_to_today_dir(
                work_docs,
                work_logs,
                today_dir,
                archive_dir=archive_dir,
                rollover_reset=True,
                now_dt=datetime(2026, 12, 21, 9, 0, tzinfo=TAIPEI_TZ),
            )
            self.assertFalse((today_dir / "docs").exists())
            self.assertFalse((today_dir / "data" / "editions" / "26" / "12" / "20").exists())
            self.assertTrue((today_dir / "data" / "editions" / "26" / "12" / "21" / "latest.json").is_file())
            self.assertTrue((today_dir / "data" / "dedup_state.json").is_file())
            self.assertEqual(res["updated_archive_dates"], ["26/12/20"])

            archived = load_json_dict(archive_dir / "editions" / "26" / "12" / "20" / "latest.json")
            self.assertEqual(len(archived["articles"][0]["updates"]), 1)

    def test_assemble_pages_site_merges_main_archive_today_and_summary(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            main_docs = Path(tmp) / "main_docs"
            archive_dir = Path(tmp) / "archive"
            today_dir = Path(tmp) / "today"
            site_dir = Path(tmp) / "site"

            main_docs.mkdir(parents=True, exist_ok=True)
            (main_docs / "index.html").write_text("<html>ok</html>", encoding="utf-8")
            write_json_file(
                archive_dir / "editions" / "26" / "12" / "20" / "latest.json",
                {"date": "26/12/20", "articles": [{"fp": "fp_a", "content_type": "edition", "published_at": "2026-12-20T10:00:00+08:00"}]},
            )
            write_json_file(
                today_dir / "data" / "editions" / "26" / "12" / "21" / "latest.json",
                {"date": "26/12/21", "articles": [{"fp": "fp_t", "content_type": "digest", "published_at": "2026-12-21T10:00:00+08:00"}]},
            )
            persist_summary_to_local_status(
                {
                    "updated_at": "2026-12-21T10:00:00+08:00",
                    "window_label": "過去 24 小時",
                    "lead_summary": "焦點提要測試",
                    "highlights": ["要點一"],
                    "full_sections": [],
                },
                docs_dir=str(today_dir / "data"),
            )

            res = assemble_pages_site(
                main_docs,
                archive_dir,
                today_dir,
                site_dir,
                now_dt=datetime(2026, 12, 21, 10, 5, tzinfo=TAIPEI_TZ),
            )
            self.assertEqual(res["total_edition_days"], 2)
            self.assertEqual(res["latest_date"], "26/12/21")
            self.assertTrue((site_dir / ".nojekyll").is_file())
            self.assertFalse((site_dir / "firebase-config.json").exists())
            self.assertFalse((site_dir / "intro_dashboard.json").exists())
            status = load_json_dict(site_dir / "system_status.json")
            self.assertEqual(status["ai_summary_24h"]["lead_summary"], "焦點提要測試")
            self.assertEqual([e["date"] for e in status["recent_editions"]], ["26/12/21", "26/12/20"])

    def test_recovery_spool_roundtrip_and_single_read_fast_path(self) -> None:
        fake = _FakeFirestoreClient()
        with tempfile.TemporaryDirectory() as tmp:
            today_dir = Path(tmp) / "today"
            archive_dir = Path(tmp) / "archive"

            # 無暫存時僅執行 1 次輕量讀取
            idle = load_and_apply_recovery_bundle(today_dir, archive_dir, client=fake)
            self.assertFalse(idle["has_recovery"])
            self.assertEqual(fake.get_calls, 1)

            # 模擬第 1 次推送失敗暫存
            write_json_file(
                today_dir / "data" / "editions" / "26" / "12" / "21" / "latest.json",
                {"date": "26/12/21", "articles": [{"fp": "fp_fail1", "content_type": "edition", "background": "A"}]},
            )
            write_json_file(
                archive_dir / "editions" / "26" / "12" / "20" / "latest.json",
                {"date": "26/12/20", "articles": [{"fp": "fp_arch1", "content_type": "edition", "background": "B"}]},
            )
            saved = save_recovery_bundle(
                today_dir,
                archive_dir,
                needs_archive_push=True,
                needs_today_push=True,
                needs_orphan_reset=True,
                failed_targets=["archive_data", "pages_publisher"],
                error_message="network timeout",
                client=fake,
                now_dt=datetime(2026, 12, 21, 0, 20, tzinfo=TAIPEI_TZ),
            )
            self.assertTrue(saved["saved"])
            self.assertIn(RECOVERY_META_DOC_ID, fake.store["stage_cache"])

            # 模擬下一輪全新 checkout 後還原 + 累積新文章
            fresh_today = Path(tmp) / "fresh_today"
            fresh_archive = Path(tmp) / "fresh_archive"
            write_json_file(
                fresh_today / "data" / "editions" / "26" / "12" / "21" / "latest.json",
                {"date": "26/12/21", "articles": [{"fp": "fp_new2", "content_type": "digest", "background": "C"}]},
            )
            restored = load_and_apply_recovery_bundle(fresh_today, fresh_archive, client=fake)
            self.assertTrue(restored["has_recovery"])
            self.assertTrue(restored["needs_archive_push"])
            self.assertTrue(restored["needs_orphan_reset"])

            merged_today = load_json_dict(fresh_today / "data" / "editions" / "26" / "12" / "21" / "latest.json")
            self.assertEqual({a["fp"] for a in merged_today["articles"]}, {"fp_fail1", "fp_new2"})
            merged_arch = load_json_dict(fresh_archive / "editions" / "26" / "12" / "20" / "latest.json")
            self.assertEqual({a["fp"] for a in merged_arch["articles"]}, {"fp_arch1"})

            # 補推成功後清空救援暫存
            cleared = clear_recovery_bundle(client=fake)
            self.assertTrue(cleared["cleared"])
            self.assertEqual(fake.store["stage_cache"], {})


if __name__ == "__main__":
    unittest.main()
