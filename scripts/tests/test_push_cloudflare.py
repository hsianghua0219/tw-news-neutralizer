"""
離線單元測試：Workflow -> Cloudflare Workers KV 增量推送腳本（push_cloudflare.py）。
"""
from __future__ import annotations

import os
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

try:
    import requests  # noqa: F401
except ModuleNotFoundError:
    _req_mod = types.ModuleType("requests")
    _req_mod.Session = object
    sys.modules.setdefault("requests", _req_mod)

from pipeline.push_cloudflare import build_push_snapshot, push_cloudflare_cache


class _FakeFirestoreForPush:
    def __init__(self):
        self.sync_meta = {
            "last_github_sync_at": "2026-12-20T11:47:00+08:00",
            "last_github_sync_slot": "2026-12-20_1145",
        }
        self.system_status = {
            "ai_summary_24h": {"headline": "24 小時焦點"},
            "_doc_id": "main",
        }
        self.articles = [
            {
                "_doc_id": "fp_unarchived_unchanged",
                "fp": "fp_unarchived_unchanged",
                "title": "未變更選讀",
                "updated_at": "2026-12-20T12:10:00+08:00",
                "synced_to_github": "0",
            },
            {
                "_doc_id": "fp_unarchived_rewritten",
                "fp": "fp_unarchived_rewritten",
                "title": "重寫後最新正刊",
                "updated_at": "2026-12-20T14:30:00+08:00",
                "synced_to_github": "0",
            },
            {
                "_doc_id": "fp_already_archived",
                "fp": "fp_already_archived",
                "title": "已歸檔舊正刊",
                "updated_at": "2026-12-20T11:30:00+08:00",
                "synced_to_github": "1",
            },
        ]
        self.topics = [
            {
                "_doc_id": "iss_demo",
                "id": "iss_demo",
                "issue_title": "測試議題",
                "updated_at": "2026-12-20T14:00:00+08:00",
            }
        ]

    def get_sync_meta(self):
        return dict(self.sync_meta)

    def get_document(self, collection, doc_id):
        if collection == "system_status" and doc_id == "main":
            return dict(self.system_status)
        return None

    def list_collection_docs(self, collection):
        if collection == "articles":
            return [dict(x) for x in self.articles]
        if collection == "topics":
            return [dict(x) for x in self.topics]
        return []


class _FakeResp:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload
        self.text = str(payload)

    def json(self):
        return self._payload


class _FakeHttpSession:
    def __init__(self, versions_payload: dict):
        self.versions_payload = versions_payload
        self.get_calls = []
        self.post_calls = []

    def get(self, url, headers=None, timeout=20):
        self.get_calls.append({"url": url, "headers": headers})
        return _FakeResp(200, self.versions_payload)

    def post(self, url, headers=None, json=None, timeout=20):
        self.post_calls.append({"url": url, "headers": headers, "json": json})
        return _FakeResp(
            200,
            {
                "ok": True,
                "wroteArticles": len((json or {}).get("articles") or []),
                "wroteTopics": len((json or {}).get("topics") or []),
            },
        )


class TestPushCloudflare(unittest.TestCase):
    def test_snapshot_diffs_versions_and_strips_internal_fields(self):
        client = _FakeFirestoreForPush()
        snap = build_push_snapshot(
            client,
            existing_versions={
                "articles": {"fp_unarchived_unchanged": "20261220121000"},
                "topics": {},
            },
        )
        # 已歸檔不進目錄，未異動選讀不重複推送
        self.assertEqual([x["id"] for x in snap["manifest"]["articlesIndex"]], ["fp_unarchived_unchanged", "fp_unarchived_rewritten"])
        self.assertEqual([x["id"] for x in snap["articles"]], ["fp_unarchived_rewritten"])
        pushed_data = snap["articles"][0]["data"]
        self.assertNotIn("synced_to_github", pushed_data)
        self.assertNotIn("_doc_id", pushed_data)
        self.assertTrue(pushed_data["_fromFirestore"])
        self.assertEqual([x["id"] for x in snap["topics"]], ["iss_demo"])
        self.assertNotIn("_doc_id", snap["manifest"]["systemStatus"])

    def test_push_cloudflare_cache_skips_gracefully_when_unconfigured(self):
        with patch.dict(os.environ, {}, clear=True):
            res = push_cloudflare_cache()
        self.assertFalse(res["pushed"])
        self.assertEqual(res["reason"], "cloudflare_push_not_configured")

    def test_push_cloudflare_cache_pushes_incremental_batch_with_bearer(self):
        client = _FakeFirestoreForPush()
        fake_http = _FakeHttpSession({"articles": {"fp_unarchived_unchanged": "20261220121000"}, "topics": {"iss_demo": "20261220140000"}})
        with patch.dict(
            os.environ,
            {
                "FIREBASE_CACHE_BASE_URL": "https://cache.example.workers.dev/",
                "CLOUDFLARE_PUSH_TOKEN": "secret-push-token",
            },
            clear=False,
        ), patch("pipeline.push_cloudflare.is_firestore_configured", return_value=True), \
             patch("pipeline.push_cloudflare.get_firestore_client", return_value=client):
            res = push_cloudflare_cache(session=fake_http)

        self.assertTrue(res["pushed"])
        self.assertEqual(res["wrote_articles"], 1)
        self.assertEqual(res["wrote_topics"], 0)
        self.assertEqual(len(fake_http.get_calls), 1)
        self.assertEqual(fake_http.get_calls[0]["headers"]["Authorization"], "Bearer secret-push-token")
        self.assertEqual(len(fake_http.post_calls), 1)
        sent = fake_http.post_calls[0]["json"]
        self.assertNotIn("pruneMissing", sent)
        self.assertEqual([a["id"] for a in sent["articles"]], ["fp_unarchived_rewritten"])
        self.assertIn("manifest", sent)


if __name__ == "__main__":
    unittest.main()
