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
    ARCHIVE_SCHEMA_VERSION,
    RECOVERY_META_DOC_ID,
    TAIPEI_TZ,
    assemble_pages_site,
    clear_recovery_bundle,
    consolidate_past_days_to_archive,
    detect_rollover,
    export_workspace_to_today_dir,
    load_and_apply_recovery_bundle,
    merge_edition_payloads,
    save_recovery_bundle,
    unpack_edition_payload,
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
                    "slot": "run_0900",
                    "generated_at": "2026-12-20T09:05:00+08:00",
                    "count": 3,
                    "digest_count": 1,
                    "edition_count": 2,
                    "articles": [
                        {
                            "fp": "fp_ed_1",
                            "content_type": "edition",
                            "slot": "run_0900",
                            "generated_at": "2026-12-20T09:05:00+08:00",
                            "inline_detail": True,
                            "article_file": "./articles/26/12/20/fp_ed_1.json",
                            "title": "正刊議題",
                            "category": "政策",
                            "tag": "",
                            "published_at": "2026-12-20T09:00:00+08:00",
                            "background": "完整內文背景",
                            "notice": "",
                            "needs_followup": False,
                            "perspectives": [{"actor": "甲", "points": ["重點"]}],
                            "sources": [
                                {
                                    "role": "整合採納",
                                    "tag": "整合採納",
                                    "publisher_id": "cna",
                                    "source": "中央社",
                                    "title": "主來源報導",
                                    "url": "https://www.cna.com.tw/news/a1",
                                    "published_at": "2026-12-20T08:50:00+08:00",
                                },
                                {
                                    "role": "相關新聞",
                                    "tag": "相關新聞",
                                    "source": "地方獨立報",
                                    "title": "延伸報導",
                                    "url": "https://example.org/local-1",
                                    "published_at": "2026-12-20T08:55:00+08:00",
                                },
                            ],
                            "source_names": ["中央社", "地方獨立報"],
                            "publisher_ids": ["cna"],
                            "related_links": [
                                {
                                    "role": "相關新聞",
                                    "tag": "相關新聞",
                                    "source": "地方獨立報",
                                    "title": "延伸報導",
                                    "url": "https://example.org/local-1",
                                    "published_at": "2026-12-20T08:55:00+08:00",
                                }
                            ],
                            "primary_source": {"url": "https://www.cna.com.tw/news/a1", "source": "中央社"},
                            "supplemental_refs": [{"url": "https://example.org/local-1"}],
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
            self.assertEqual(d20["v"], ARCHIVE_SCHEMA_VERSION)
            self.assertNotIn("articles", d20)
            self.assertNotIn("digests", d20)
            self.assertNotIn("slot", d20)
            self.assertNotIn("count", d20)
            self.assertNotIn("digest_count", d20)
            self.assertNotIn("edition_count", d20)
            self.assertEqual([a["fp"] for a in d20["editions"]], ["fp_ed_1"])
            art = d20["editions"][0]
            for removed_key in (
                "_fromFirestore",
                "synced_to_github",
                "content_type",
                "inline_detail",
                "article_file",
                "slot",
                "generated_at",
                "source_names",
                "publisher_ids",
                "related_links",
                "related_coverage",
                "supplemental_refs",
                "primary_source",
                "tag",
                "notice",
                "needs_followup",
            ):
                self.assertNotIn(removed_key, art)
            # 結構分區 sources：已知媒體只留 pid，未知媒體保留 source，且無 role/tag 重複
            adopted = art["sources"]["adopted"]
            related = art["sources"]["related"]
            self.assertEqual(len(adopted), 1)
            self.assertEqual(adopted[0]["pid"], "cna")
            self.assertNotIn("source", adopted[0])
            self.assertNotIn("role", adopted[0])
            self.assertNotIn("tag", adopted[0])
            self.assertEqual(len(related), 1)
            self.assertEqual(related[0]["source"], "地方獨立報")
            self.assertNotIn("role", related[0])
            self.assertNotIn("tag", related[0])

            d19 = load_json_dict(archive_dir / "editions" / "26" / "12" / "19" / "latest.json")
            self.assertEqual([a["fp"] for a in d19["editions"]], ["fp_legacy"])

            manifest = load_json_dict(archive_dir / "manifest.json")
            self.assertEqual(manifest["v"], ARCHIVE_SCHEMA_VERSION)
            self.assertEqual(manifest["archived_dates"], ["26/12/20", "26/12/19"])
            self.assertNotIn("last_archived_date", manifest)
            self.assertNotIn("archived_count", manifest)

    def test_v2_schema_topics_status_and_v1_backward_compat(self) -> None:
        raw_v1 = {
            "date": "26/12/20",
            "slot": "run_1000",
            "generated_at": "2026-12-20T10:00:00+08:00",
            "count": 2,
            "edition_count": 1,
            "digest_count": 1,
            "articles": [
                {
                    "fp": "fp_ed",
                    "content_type": "edition",
                    "title": "正刊",
                    "category": "科技",
                    "published_at": "2026-12-20T09:50:00+08:00",
                    "background": "背景",
                    "sources": [
                        {
                            "role": "整合採納",
                            "tag": "整合採納",
                            "publisher_id": "cna",
                            "source": "中央社",
                            "title": "標題",
                            "url": "https://www.cna.com.tw/news/1",
                        }
                    ],
                    "related_links": [],
                    "source_names": ["中央社"],
                    "publisher_ids": ["cna"],
                    "inline_detail": True,
                    "article_file": "./articles/26/12/20/fp_ed.json",
                },
                {
                    "fp": "fp_dg",
                    "content_type": "digest",
                    "title": "選讀",
                    "category": "社會",
                    "published_at": "2026-12-20T09:40:00+08:00",
                    "background": "摘要",
                    "sources": [
                        {
                            "role": "整合採納",
                            "tag": "整合採納",
                            "publisher_id": "cna",
                            "source": "中央社",
                            "title": "選讀標題",
                            "url": "https://www.cna.com.tw/news/2",
                        }
                    ],
                    "source_names": ["中央社"],
                    "publisher_ids": ["cna"],
                    "inline_detail": True,
                    "article_file": "./articles/26/12/20/fp_dg.json",
                },
            ],
        }
        v2_today = merge_edition_payloads(None, raw_v1, yymmdd="26/12/20", keep_digest=True)
        self.assertEqual(v2_today["v"], ARCHIVE_SCHEMA_VERSION)
        self.assertEqual([x["fp"] for x in v2_today["editions"]], ["fp_ed"])
        self.assertEqual([x["fp"] for x in v2_today["digests"]], ["fp_dg"])
        # 相容回讀 v1 與 v2
        unpacked_v1 = unpack_edition_payload(raw_v1)
        unpacked_v2 = unpack_edition_payload(v2_today)
        self.assertEqual([x["fp"] for x in unpacked_v1], ["fp_ed", "fp_dg"])
        self.assertEqual([x["fp"] for x in unpacked_v2], ["fp_ed", "fp_dg"])
        self.assertEqual(unpacked_v2[1]["content_type"], "digest")
        # 體積必須明顯小於 v1
        v1_size = len(json.dumps(raw_v1, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        v2_size = len(json.dumps(v2_today, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        self.assertLess(v2_size, v1_size)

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
                            "updates": [{"at": "2026-12-21T08:30:00+08:00", "slot": "run_0830", "note": "最新進展"}],
                        }
                    ],
                },
            )
            write_json_file(
                work_docs / "topics.json",
                {
                    "updated_at": "2026-12-21T08:30:00+08:00",
                    "count": 1,
                    "topics": [
                        {
                            "id": "t1",
                            "issue_title": "追蹤議題",
                            "tag": "",
                            "external_links": [
                                {"publisher_id": "cna", "source": "中央社", "title": "報導", "url": "https://www.cna.com.tw/t1"}
                            ],
                            "related_links": [
                                {"publisher_id": "cna", "source": "中央社", "title": "報導", "url": "https://www.cna.com.tw/t1"}
                            ],
                            "sources": ["中央社"],
                            "recent_titles": ["報導"],
                        }
                    ],
                },
            )
            write_json_file(
                work_docs / "system_status.json",
                {
                    "updated_at": "2026-12-21T08:30:00+08:00",
                    "edition_total_count": 5,
                    "daily_reset_hour": 0,
                    "latest_edition": {
                        "date": "26/12/21",
                        "cycle_date": "26/12/21",
                        "slot": "run_0830",
                        "edition_file": "./editions/26/12/21/latest.json",
                        "article_count": 1,
                        "digest_count": 1,
                        "edition_count": 0,
                    },
                    "recent_editions": [
                        {
                            "date": "26/12/21",
                            "cycle_date": "26/12/21",
                            "slot": "run_0830",
                            "edition_file": "./editions/26/12/21/latest.json",
                            "article_count": 1,
                            "digest_count": 1,
                            "edition_count": 0,
                        }
                    ],
                },
            )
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
            self.assertEqual(archived["v"], ARCHIVE_SCHEMA_VERSION)
            self.assertEqual(len(archived["editions"][0]["updates"]), 1)
            self.assertNotIn("slot", archived["editions"][0]["updates"][0])

            topics_out = load_json_dict(today_dir / "data" / "topics.json")
            self.assertEqual(topics_out["v"], ARCHIVE_SCHEMA_VERSION)
            self.assertNotIn("count", topics_out)
            t0 = topics_out["topics"][0]
            self.assertNotIn("related_links", t0)
            self.assertNotIn("sources", t0)
            self.assertNotIn("recent_titles", t0)
            self.assertNotIn("tag", t0)
            self.assertEqual(t0["external_links"][0]["pid"], "cna")
            self.assertNotIn("source", t0["external_links"][0])

            status_out = load_json_dict(today_dir / "data" / "system_status.json")
            self.assertEqual(status_out["v"], ARCHIVE_SCHEMA_VERSION)
            self.assertNotIn("daily_reset_hour", status_out)
            re0 = status_out["recent_editions"][0]
            self.assertNotIn("edition_file", re0)
            self.assertNotIn("article_count", re0)
            self.assertNotIn("slot", re0)
            self.assertNotIn("cycle_date", re0)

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
            site_d20 = load_json_dict(site_dir / "editions" / "26" / "12" / "20" / "latest.json")
            self.assertEqual(site_d20["v"], ARCHIVE_SCHEMA_VERSION)
            self.assertEqual([x["fp"] for x in site_d20["editions"]], ["fp_a"])
            site_d21 = load_json_dict(site_dir / "editions" / "26" / "12" / "21" / "latest.json")
            self.assertEqual(site_d21["v"], ARCHIVE_SCHEMA_VERSION)
            self.assertEqual([x["fp"] for x in site_d21["digests"]], ["fp_t"])
            status = load_json_dict(site_dir / "system_status.json")
            self.assertEqual(status["v"], ARCHIVE_SCHEMA_VERSION)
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
            self.assertEqual(merged_today["v"], ARCHIVE_SCHEMA_VERSION)
            self.assertEqual({a["fp"] for a in merged_today["editions"]}, {"fp_fail1"})
            self.assertEqual({a["fp"] for a in merged_today["digests"]}, {"fp_new2"})
            merged_arch = load_json_dict(fresh_archive / "editions" / "26" / "12" / "20" / "latest.json")
            self.assertEqual({a["fp"] for a in merged_arch["editions"]}, {"fp_arch1"})

            # 補推成功後清空救援暫存
            cleared = clear_recovery_bundle(client=fake)
            self.assertTrue(cleared["cleared"])
            self.assertEqual(fake.store["stage_cache"], {})

    def test_rollover_reset_preserves_existing_same_day_articles(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            work_docs = Path(tmp) / "work_docs"
            work_logs = Path(tmp) / "work_logs"
            today_dir = Path(tmp) / "today"
            archive_dir = Path(tmp) / "archive"

            # 模擬 today-repo 已有當日稍早的 2 篇文章與昨日的舊檔
            write_json_file(
                today_dir / "data" / "editions" / "26" / "12" / "22" / "latest.json",
                {
                    "v": ARCHIVE_SCHEMA_VERSION,
                    "date": "26/12/22",
                    "digests": [
                        {"fp": "fp_am_1", "title": "早報一", "published_at": "2026-12-22T08:00:00+08:00", "background": "早一"},
                        {"fp": "fp_am_2", "title": "早報二", "published_at": "2026-12-22T09:00:00+08:00", "background": "早二"},
                    ],
                },
            )
            write_json_file(
                today_dir / "data" / "editions" / "26" / "12" / "21" / "latest.json",
                {
                    "v": ARCHIVE_SCHEMA_VERSION,
                    "date": "26/12/21",
                    "editions": [{"fp": "fp_yday", "title": "昨日正刊", "published_at": "2026-12-21T18:00:00+08:00"}],
                },
            )
            # 模擬 work_docs 只剩下本輪新產出的 2 篇（例如 clean_test_env=true）
            write_json_file(
                work_docs / "editions" / "26" / "12" / "22" / "latest.json",
                {
                    "v": ARCHIVE_SCHEMA_VERSION,
                    "date": "26/12/22",
                    "digests": [
                        {"fp": "fp_pm_1", "title": "午報一", "published_at": "2026-12-22T14:00:00+08:00", "background": "午一"},
                        {"fp": "fp_pm_2", "title": "午報二", "published_at": "2026-12-22T14:02:00+08:00", "background": "午二"},
                    ],
                },
            )

            res = export_workspace_to_today_dir(
                work_docs,
                work_logs,
                today_dir,
                archive_dir=archive_dir,
                rollover_reset=True,
                now_dt=datetime(2026, 12, 22, 14, 5, tzinfo=TAIPEI_TZ),
            )
            self.assertEqual(res["today_article_count"], 4)
            self.assertFalse((today_dir / "data" / "editions" / "26" / "12" / "21").exists())
            merged_today = load_json_dict(today_dir / "data" / "editions" / "26" / "12" / "22" / "latest.json")
            self.assertEqual(
                {x["fp"] for x in merged_today["digests"]},
                {"fp_am_1", "fp_am_2", "fp_pm_1", "fp_pm_2"},
            )

    def test_assemble_pages_site_updates_stale_latest_edition_and_reports_summary(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            main_docs = Path(tmp) / "main_docs"
            archive_dir = Path(tmp) / "archive"
            today_dir = Path(tmp) / "today"
            site_dir = Path(tmp) / "site"
            main_docs.mkdir(parents=True, exist_ok=True)
            (main_docs / "index.html").write_text("<html>ok</html>", encoding="utf-8")
            write_json_file(
                archive_dir / "editions" / "26" / "12" / "21" / "latest.json",
                {"v": ARCHIVE_SCHEMA_VERSION, "date": "26/12/21", "editions": [{"fp": "fp_old", "published_at": "2026-12-21T10:00:00+08:00"}]},
            )
            write_json_file(
                today_dir / "data" / "editions" / "26" / "12" / "22" / "latest.json",
                {"v": ARCHIVE_SCHEMA_VERSION, "date": "26/12/22", "digests": [{"fp": "fp_new", "published_at": "2026-12-22T10:00:00+08:00"}]},
            )
            write_json_file(
                today_dir / "data" / "system_status.json",
                {"updated_at": "2026-12-22T10:00:00+08:00", "latest_edition": {"date": "26/12/21"}},
            )
            res = assemble_pages_site(
                main_docs,
                archive_dir,
                today_dir,
                site_dir,
                now_dt=datetime(2026, 12, 22, 10, 5, tzinfo=TAIPEI_TZ),
            )
            self.assertEqual(res["latest_date"], "26/12/22")
            self.assertEqual(res["days_summary"]["26/12/21"], {"editions": 1, "digests": 0})
            self.assertEqual(res["days_summary"]["26/12/22"], {"editions": 0, "digests": 1})
            status = load_json_dict(site_dir / "system_status.json")
            self.assertEqual(status["latest_edition"]["date"], "26/12/22")

    def test_detect_rollover_false_on_same_day_even_with_legacy_dir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            today_dir = Path(tmp) / "today"
            write_json_file(today_dir / "data" / "meta.json", {"active_date": "2026-12-22"})
            write_json_file(
                today_dir / "docs" / "editions" / "26" / "12" / "22" / "latest.json",
                {"v": ARCHIVE_SCHEMA_VERSION, "date": "26/12/22", "digests": [{"fp": "fp_s1"}]},
            )
            res = detect_rollover(today_dir, now_dt=datetime(2026, 12, 22, 14, 0, tzinfo=TAIPEI_TZ))
            self.assertFalse(res["needs_rollover"])
            self.assertEqual(res["rollover_reason"], "same_day")
            self.assertTrue(res["has_legacy_layout"])

    def test_export_today_normal_preserves_legacy_same_day_articles_before_cleanup(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            work_docs = Path(tmp) / "work_docs"
            work_logs = Path(tmp) / "work_logs"
            today_dir = Path(tmp) / "today"

            write_json_file(
                today_dir / "docs" / "editions" / "26" / "12" / "22" / "latest.json",
                {
                    "v": ARCHIVE_SCHEMA_VERSION,
                    "date": "26/12/22",
                    "digests": [{"fp": "fp_legacy_today", "title": "同日舊版目錄文章", "published_at": "2026-12-22T08:00:00+08:00"}],
                },
            )
            write_json_file(
                work_docs / "editions" / "26" / "12" / "22" / "latest.json",
                {
                    "v": ARCHIVE_SCHEMA_VERSION,
                    "date": "26/12/22",
                    "digests": [{"fp": "fp_new_today", "title": "本輪新文章", "published_at": "2026-12-22T14:00:00+08:00"}],
                },
            )

            res = export_workspace_to_today_dir(
                work_docs,
                work_logs,
                today_dir,
                rollover_reset=False,
                now_dt=datetime(2026, 12, 22, 14, 5, tzinfo=TAIPEI_TZ),
            )
            self.assertFalse((today_dir / "docs").exists())
            self.assertEqual(res["before_today_count"], 1)
            self.assertEqual(res["src_today_count"], 1)
            self.assertEqual(res["today_article_count"], 2)
            merged = load_json_dict(today_dir / "data" / "editions" / "26" / "12" / "22" / "latest.json")
            self.assertEqual({x["fp"] for x in merged["digests"]}, {"fp_legacy_today", "fp_new_today"})

    def test_recovery_downgrades_stale_orphan_and_preserves_newer_active_date(self) -> None:
        fake = _FakeFirestoreClient()
        with tempfile.TemporaryDirectory() as tmp:
            old_today = Path(tmp) / "old_today"
            old_archive = Path(tmp) / "old_archive"
            write_json_file(
                old_today / "data" / "meta.json",
                {"active_date": "2026-12-21", "updated_at": "2026-12-21T23:55:00+08:00"},
            )
            write_json_file(
                old_today / "data" / "editions" / "26" / "12" / "22" / "latest.json",
                {"v": ARCHIVE_SCHEMA_VERSION, "date": "26/12/22", "digests": [{"fp": "fp_rec", "published_at": "2026-12-22T01:00:00+08:00"}]},
            )
            save_recovery_bundle(
                old_today,
                old_archive,
                needs_archive_push=False,
                needs_today_push=False,
                needs_orphan_reset=True,
                failed_targets=["pages_publisher"],
                error_message="stale orphan flag",
                client=fake,
                now_dt=datetime(2026, 12, 22, 0, 20, tzinfo=TAIPEI_TZ),
            )

            cur_today = Path(tmp) / "cur_today"
            cur_archive = Path(tmp) / "cur_archive"
            write_json_file(
                cur_today / "data" / "meta.json",
                {"active_date": "2026-12-22", "updated_at": "2026-12-22T12:00:00+08:00"},
            )
            write_json_file(
                cur_today / "data" / "editions" / "26" / "12" / "22" / "latest.json",
                {"v": ARCHIVE_SCHEMA_VERSION, "date": "26/12/22", "digests": [{"fp": "fp_cur", "published_at": "2026-12-22T12:00:00+08:00"}]},
            )

            restored = load_and_apply_recovery_bundle(
                cur_today,
                cur_archive,
                client=fake,
                now_dt=datetime(2026, 12, 22, 14, 0, tzinfo=TAIPEI_TZ),
            )
            self.assertTrue(restored["has_recovery"])
            self.assertFalse(restored["needs_orphan_reset"])
            self.assertTrue(restored["orphan_downgraded"])
            self.assertTrue(restored["needs_today_push"])
            meta_after = load_json_dict(cur_today / "data" / "meta.json")
            self.assertEqual(meta_after["active_date"], "2026-12-22")
            merged = load_json_dict(cur_today / "data" / "editions" / "26" / "12" / "22" / "latest.json")
            self.assertEqual({x["fp"] for x in merged["digests"]}, {"fp_rec", "fp_cur"})

    def test_prepare_rollover_force_on_same_day_never_requests_orphan_reset(self) -> None:
        import os
        import subprocess
        from pipeline.branch_sync import now_taipei

        today_iso = now_taipei().astimezone(TAIPEI_TZ).strftime("%Y-%m-%d")
        today_yymmdd = now_taipei().astimezone(TAIPEI_TZ).strftime("%y/%m/%d")
        with tempfile.TemporaryDirectory() as tmp:
            today_dir = Path(tmp) / "today"
            archive_dir = Path(tmp) / "archive"
            gh_out = Path(tmp) / "gh_output.txt"
            write_json_file(today_dir / "data" / "meta.json", {"active_date": today_iso})
            write_json_file(
                today_dir / "data" / "editions" / today_yymmdd / "latest.json",
                {"v": ARCHIVE_SCHEMA_VERSION, "date": today_yymmdd, "digests": [{"fp": "fp_today"}]},
            )
            env = {**os.environ, "TZ": "Asia/Taipei"}
            proc = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPTS_DIR / "pipeline" / "branch_sync.py"),
                    "prepare-rollover",
                    "--today-dir",
                    str(today_dir),
                    "--archive-dir",
                    str(archive_dir),
                    "--force",
                    "--github-output",
                    str(gh_out),
                ],
                env=env,
                capture_output=True,
                text=True,
                check=True,
            )
            payload = json.loads(proc.stdout.strip())
            self.assertTrue(payload["did_consolidate"])
            self.assertFalse(payload["orphan_reset_allowed"])
            outputs = dict(
                line.split("=", 1) for line in gh_out.read_text(encoding="utf-8").splitlines() if "=" in line
            )
            self.assertEqual(outputs["needs_archive_push"], "true")
            self.assertEqual(outputs["needs_orphan_reset"], "false")


if __name__ == "__main__":
    unittest.main()
