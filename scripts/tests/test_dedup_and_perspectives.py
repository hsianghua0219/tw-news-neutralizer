"""
離線單元測試：二次去重合併管線、統一 perspectives 結構、append_update 修復與歸檔同步保護。
全程使用 mock / tempfile，不呼叫任何外部 API 或真實 Cloud Firestore。
"""
from __future__ import annotations

from datetime import datetime, timedelta
import json
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

try:
    import google.genai  # noqa: F401
except ModuleNotFoundError:
    _google_pkg = types.ModuleType("google")
    _genai_mod = types.ModuleType("google.genai")
    _errors_mod = types.ModuleType("google.genai.errors")
    _types_mod = types.ModuleType("google.genai.types")
    _errors_mod.APIError = type("APIError", (Exception,), {})
    _genai_mod.errors = _errors_mod
    _genai_mod.types = _types_mod
    _google_pkg.genai = _genai_mod
    sys.modules.setdefault("google", _google_pkg)
    sys.modules.setdefault("google.genai", _genai_mod)
    sys.modules.setdefault("google.genai.errors", _errors_mod)
    sys.modules.setdefault("google.genai.types", _types_mod)

try:
    import requests  # noqa: F401
except ModuleNotFoundError:
    _req_mod = types.ModuleType("requests")
    _req_mod.Session = object
    sys.modules.setdefault("requests", _req_mod)

from pipeline.publish import (
    _apply_edition_append_update,
    _to_frontend_card,
    compute_article_importance_score,
    publish_triage_preview,
)
from pipeline.sync_github import check_should_sync, finalize_github_archive, prepare_github_archive
from pipeline.topic import merge_perspectives, normalize_perspectives
from pipeline.triage import (
    DEDUP_STATE_DOC_ID,
    _dedup_pair_key,
    find_secondary_dedup_candidates,
    resolve_secondary_dedup,
)
from tools.tool_ai import TAIPEI_TZ


class _FakeFirestoreClient:
    def __init__(self, collections: dict[str, dict[str, dict]] | None = None, sync_meta: dict[str, str] | None = None):
        self.collections: dict[str, dict[str, dict]] = {
            k: {doc_id: dict(doc) for doc_id, doc in docs.items()}
            for k, docs in (collections or {}).items()
        }
        self.sync_meta: dict[str, str] = dict(sync_meta or {})
        self.deleted: list[tuple[str, list[str]]] = []
        self.upserted: list[tuple[str, list[str]]] = []

    def get_sync_meta(self) -> dict[str, str]:
        return dict(self.sync_meta)

    def set_sync_meta(self, updates: dict[str, str], updated_at: str = "") -> None:
        self.sync_meta.update({k: str(v) for k, v in updates.items()})

    def get_document(self, collection: str, doc_id: str):
        doc = self.collections.get(collection, {}).get(doc_id)
        if doc is None:
            return None
        out = dict(doc)
        out["_doc_id"] = doc_id
        return out

    def list_collection_docs(self, collection: str) -> list[dict]:
        rows = []
        for doc_id, doc in self.collections.get(collection, {}).items():
            out = dict(doc)
            out["_doc_id"] = doc_id
            rows.append(out)
        return rows

    def upsert_documents(self, collection: str, items: list[tuple[str, dict]]) -> None:
        col = self.collections.setdefault(collection, {})
        ids = []
        for doc_id, payload in items:
            col[doc_id] = dict(payload)
            ids.append(doc_id)
        self.upserted.append((collection, ids))

    def delete_documents(self, collection: str, doc_ids: list[str]) -> None:
        col = self.collections.setdefault(collection, {})
        removed = []
        for doc_id in doc_ids:
            if doc_id in col:
                del col[doc_id]
                removed.append(doc_id)
        self.deleted.append((collection, removed))


def _make_event(
    fp: str,
    title: str,
    digest: str,
    *,
    category: str = "政策",
    published_at: str,
    keywords: list[str] | None = None,
    to_edition: bool = True,
    source_name: str = "中央社",
    url: str | None = None,
) -> dict:
    primary_url = url or f"https://example.com/{fp}"
    primary = {
        "source": source_name,
        "title": title,
        "url": primary_url,
        "published_at": published_at,
    }
    return {
        "fp": fp,
        "title": title,
        "digest": digest,
        "category": category,
        "tag": "能源政策",
        "keywords": list(keywords or []),
        "published_at": published_at,
        "to_edition": to_edition,
        "to_digest": True,
        "promote_to_edition": to_edition,
        "primary": primary,
        "supplemental_refs": [],
        "duplicates": [],
        "sources": [source_name],
        "source_links": [primary],
        "candidate_weight": 5.0,
    }


def _mock_judge_result(data: dict) -> dict:
    return {
        "data": data,
        "usage": {"prompt_tokens": 10, "candidates_tokens": 5, "total_tokens": 15},
        "model": "gemma-4-31b-it",
    }


class TestPerspectivesNormalization(unittest.TestCase):
    def test_normalize_unified_and_merge_actors_without_loss(self):
        raw = [
            {"actor": "經濟部", "points": ["維持產業供電穩定", "分階段調整費率"]},
            {"actor": "工商團體", "points": ["擔憂製造業成本上升"]},
            {"actor": "經濟部", "points": ["分階段調整費率", "提供節電補助方案"]},
            {"actor": "環團", "points": ["應加速再生能源併網"]},
        ]
        norm = normalize_perspectives(raw)
        actors = [x["actor"] for x in norm]
        self.assertEqual(actors, ["經濟部", "工商團體", "環團"])
        self.assertEqual(
            norm[0]["points"],
            ["維持產業供電穩定", "分階段調整費率", "提供節電補助方案"],
        )

    def test_normalize_legacy_side_a_side_b_dict(self):
        legacy = {
            "side_a": {"label": "衛福部", "points": ["三班護病比將分階段入法"]},
            "side_b": {"label": "護理團體", "points": ["要求明定罰則與補助預算"]},
        }
        norm = normalize_perspectives(legacy)
        self.assertEqual(
            norm,
            [
                {"actor": "衛福部", "points": ["三班護病比將分階段入法"]},
                {"actor": "護理團體", "points": ["要求明定罰則與補助預算"]},
            ],
        )

    def test_merge_perspectives_preserves_all_distinct_actors(self):
        old_p = [
            {"actor": "甲單位", "points": ["論點一"]},
            {"actor": "乙單位", "points": ["論點二"]},
        ]
        new_p = [
            {"actor": "乙單位", "points": ["論點二", "論點三"]},
            {"actor": "丙單位", "points": ["論點四"]},
        ]
        merged = merge_perspectives(old_p, new_p, prefer_new_first=False)
        self.assertEqual([x["actor"] for x in merged], ["甲單位", "乙單位", "丙單位"])
        self.assertEqual(merged[1]["points"], ["論點二", "論點三"])

    def test_importance_score_supports_array_perspectives(self):
        doc = {
            "sources": [{"source": "A", "url": "https://a"}, {"source": "B", "url": "https://b"}],
            "source_names": ["A", "B"],
            "background": "內容" * 250,
            "perspectives": [
                {"actor": "甲", "points": ["p1", "p2"]},
                {"actor": "乙", "points": ["p3", "p4"]},
            ],
        }
        score = compute_article_importance_score(doc)
        # 雙立場(+6) + 總論點>=4(+3) + 長內文(+3) = 12 深度分
        self.assertGreaterEqual(score, 24)


class TestSecondaryDedup(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 18, 12, 0, tzinfo=TAIPEI_TZ)

    def test_intra_batch_positive_merge(self):
        t1 = (self.now - timedelta(hours=2)).isoformat(timespec="seconds")
        t2 = (self.now - timedelta(hours=1)).isoformat(timespec="seconds")
        ev_a = _make_event(
            "fp_a",
            "電價審議會拍板民生用電凍漲",
            "經濟部電價審議會決議民生用電暫緩調漲，工業高壓用戶調升。",
            published_at=t1,
            keywords=["電價審議會", "經濟部", "民生用電"],
            source_name="中央社",
        )
        ev_b = _make_event(
            "fp_b",
            "工商團體回應電價審議會調整方案",
            "經濟部電價審議會公布費率方案後，工商團體憂心製造成本上升。",
            published_at=t2,
            keywords=["電價審議會", "經濟部", "工商團體"],
            source_name="聯合報",
        )
        event_records = {"fp_a": ev_a, "fp_b": ev_b}
        state = {"reviewed_pairs": {}, "merged_fps": {}}

        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = _mock_judge_result(
                {"decision": "merge", "keep_primary": "A", "reason": "同場電價審議會不同切角"}
            )
            new_fps, update_keys, report = resolve_secondary_dedup(
                event_records,
                ["fp_a", "fp_b"],
                [],
                {},
                dedup_state=state,
                now_dt=self.now,
                persist_state=False,
            )

        self.assertEqual(new_fps, ["fp_a"])
        self.assertEqual(update_keys, [])
        self.assertEqual(report["merged_intra"], 1)
        self.assertIn("fp_b", event_records["fp_a"]["merged_from_fps"])
        self.assertIn("聯合報", event_records["fp_a"]["sources"])
        self.assertIn("fp_b", state["merged_fps"])
        self.assertEqual(state["merged_fps"]["fp_b"]["into"], "fp_a")

    def test_negative_time_window_and_reviewed_pairs_skip(self):
        t_now = self.now.isoformat(timespec="seconds")
        t_old = (self.now - timedelta(hours=30)).isoformat(timespec="seconds")
        ev_a = _make_event("fp_a", "捷運延伸線環評通過", "捷運延伸線通過環評初審。", published_at=t_now, keywords=["捷運延伸線", "環評"])
        ev_old = _make_event("fp_old", "捷運延伸線環評說明", "捷運延伸線先前環評說明會。", published_at=t_old, keywords=["捷運延伸線", "環評"])

        cands_old = find_secondary_dedup_candidates(
            [ev_a],
            {"fp_old": {**ev_old, "category": "政策"}},
            {"reviewed_pairs": {}, "merged_fps": {}},
            now_dt=self.now,
        )
        self.assertEqual(cands_old, [])

        # 同窗但判 keep_separate 後，下一輪必須略過不再送審
        ev_b = _make_event("fp_b", "捷運延伸線預算審查爭議", "市議會就捷運延伸線環評與預算展開攻防。", published_at=t_now, keywords=["捷運延伸線", "環評"])
        event_records = {"fp_a": ev_a, "fp_b": ev_b}
        state = {"reviewed_pairs": {}, "merged_fps": {}}
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = _mock_judge_result(
                {"decision": "keep_separate", "keep_primary": None, "reason": "環評與預算屬不同議程"}
            )
            new_fps_1, _, rep1 = resolve_secondary_dedup(
                event_records, ["fp_a", "fp_b"], [], {}, dedup_state=state, now_dt=self.now, persist_state=False
            )
            self.assertEqual(new_fps_1, ["fp_a", "fp_b"])
            self.assertEqual(rep1["kept_separate"], 1)
            self.assertIn(_dedup_pair_key("fp_a", "fp_b"), state["reviewed_pairs"])

            # 第二輪不再呼叫 judge
            mock_judge.reset_mock()
            new_fps_2, _, rep2 = resolve_secondary_dedup(
                event_records, ["fp_a", "fp_b"], [], {}, dedup_state=state, now_dt=self.now, persist_state=False
            )
            self.assertEqual(new_fps_2, ["fp_a", "fp_b"])
            self.assertEqual(rep2["candidate_pairs"], 0)
            mock_judge.assert_not_called()

    def test_cross_run_edition_converts_to_append_update(self):
        t_hist = (self.now - timedelta(hours=6)).isoformat(timespec="seconds")
        t_new = (self.now - timedelta(hours=1)).isoformat(timespec="seconds")
        ev_new = _make_event(
            "fp_new",
            "家屬針對台鐵事故裁決提出異議",
            "台鐵事故裁決公布後，罹難者家屬表達不滿並要求重啟調查。",
            category="社會",
            published_at=t_new,
            keywords=["台鐵事故", "裁決"],
            to_edition=True,
        )
        hist_meta = {
            "fp_hist_ed": {
                "fp": "fp_hist_ed",
                "title": "運安會公布台鐵事故最終裁決",
                "summary": "運安會就台鐵事故發布裁決理由與改善建議。",
                "category": "社會",
                "content_type": "edition",
                "published_at": t_hist,
                "keywords": ["台鐵事故", "裁決"],
                "file_path": "",
                "from_firestore": True,
                "canonical_doc": {"fp": "fp_hist_ed", "perspectives": [{"actor": "運安會", "points": ["列出三項改善建議"]}]},
            }
        }
        event_records = {"fp_new": ev_new}
        state = {"reviewed_pairs": {}, "merged_fps": {}}
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = _mock_judge_result(
                {"decision": "merge", "keep_primary": "B", "reason": "同一台鐵事故裁決後續回應"}
            )
            new_fps, update_keys, report = resolve_secondary_dedup(
                event_records, ["fp_new"], [], hist_meta, dedup_state=state, now_dt=self.now, persist_state=False
            )

        self.assertEqual(new_fps, [])
        self.assertEqual(update_keys, ["fp_hist_ed__update"])
        self.assertEqual(report["converted_append_update"], 1)
        upd = event_records["fp_hist_ed__update"]
        self.assertEqual(upd["event_action"], "append_update")
        self.assertEqual(upd["target_fp"], "fp_hist_ed")
        self.assertIn("fp_new", upd["merged_from_fps"])
        self.assertTrue(upd["existing_article_meta"]["from_firestore"])
        self.assertEqual(state["merged_fps"]["fp_new"]["into"], "fp_hist_ed")

    def test_cross_run_digest_upgrade_and_skip(self):
        t_hist = (self.now - timedelta(hours=5)).isoformat(timespec="seconds")
        t_new = (self.now - timedelta(hours=1)).isoformat(timespec="seconds")
        hist_digest = {
            "fp_d_old": {
                "fp": "fp_d_old",
                "title": "健保署說明門診部分負擔調整",
                "summary": "健保署初步說明門診部分負擔規劃。",
                "category": "民生",
                "content_type": "digest",
                "published_at": t_hist,
                "keywords": ["健保署", "門診部分負擔"],
                "canonical_doc": {
                    "fp": "fp_d_old",
                    "primary_source": {"source": "自由時報", "title": "健保署說明", "url": "https://old.example/1", "published_at": t_hist},
                    "supplemental_refs": [],
                },
            }
        }
        # 1) 新文章為 edition -> 升級併入並把舊 digest 標記 merged_fps
        ev_ed = _make_event(
            "fp_ed_new",
            "健保署拍板門診部分負擔新制",
            "健保署與醫界團體就門診部分負擔新制提出不同意見。",
            category="民生",
            published_at=t_new,
            keywords=["健保署", "門診部分負擔"],
            to_edition=True,
        )
        state1 = {"reviewed_pairs": {}, "merged_fps": {}}
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = _mock_judge_result(
                {"decision": "merge", "keep_primary": "A", "reason": "同項健保政策升級"}
            )
            new_fps, _, rep1 = resolve_secondary_dedup(
                {"fp_ed_new": ev_ed}, ["fp_ed_new"], [], hist_digest, dedup_state=state1, now_dt=self.now, persist_state=False
            )
        self.assertEqual(new_fps, ["fp_ed_new"])
        self.assertEqual(rep1["upgraded_digest"], 1)
        self.assertIn("fp_d_old", ev_ed["merged_from_fps"])
        self.assertIn("fp_d_old", state1["merged_fps"])

        # 2) 新文章也是 digest -> 略過新篇避免雙胞胎
        ev_d = _make_event(
            "fp_d_new",
            "門診部分負擔方案再引討論",
            "健保署對門診部分負擔細節補充說明。",
            category="民生",
            published_at=t_new,
            keywords=["健保署", "門診部分負擔"],
            to_edition=False,
        )
        state2 = {"reviewed_pairs": {}, "merged_fps": {}}
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = _mock_judge_result(
                {"decision": "merge", "keep_primary": "B", "reason": "同事件導讀"}
            )
            new_fps2, _, rep2 = resolve_secondary_dedup(
                {"fp_d_new": ev_d}, ["fp_d_new"], [], hist_digest, dedup_state=state2, now_dt=self.now, persist_state=False
            )
        self.assertEqual(new_fps2, [])
        self.assertEqual(rep2["skipped_duplicate_digest"], 1)
        self.assertIn("fp_d_new", state2["merged_fps"])

    def test_judge_error_degrades_safely_without_poisoning_reviewed_pairs(self):
        t_now = self.now.isoformat(timespec="seconds")
        ev_a = _make_event("fp_a", "高鐵南延方案地方說明會", "高鐵南延方案舉行說明會。", published_at=t_now, keywords=["高鐵南延", "說明會"])
        ev_b = _make_event("fp_b", "高鐵南延方案路線爭議", "地方對高鐵南延方案說明會路線表達不同意見。", published_at=t_now, keywords=["高鐵南延", "說明會"])
        state = {"reviewed_pairs": {}, "merged_fps": {}}
        with patch("pipeline.triage.call_gemma_semantic_judge", side_effect=RuntimeError("503 Service Unavailable")):
            new_fps, _, rep = resolve_secondary_dedup(
                {"fp_a": ev_a, "fp_b": ev_b}, ["fp_a", "fp_b"], [], {}, dedup_state=state, now_dt=self.now, persist_state=False
            )
        self.assertEqual(new_fps, ["fp_a", "fp_b"])
        self.assertEqual(rep["judge_errors"], 1)
        self.assertEqual(state["reviewed_pairs"], {})
        self.assertEqual(state["merged_fps"], {})

    def test_judge_unwraps_list_string_and_nested_json_responses(self):
        from pipeline.triage import judge_cluster_pair

        t_now = self.now.isoformat(timespec="seconds")
        ev_a = _make_event("fp_a", "標題A", "摘要A", published_at=t_now)
        ev_b = _make_event("fp_b", "標題B", "摘要B", published_at=t_now)

        # 1) 單元素陣列包裹 [{"decision": ...}]
        with patch("pipeline.triage.call_gemma_semantic_judge", return_value={
            "data": [{"decision": "merge", "keep_primary": "A", "reason": "同事件"}],
            "text": '[{"decision":"merge","keep_primary":"A","reason":"同事件"}]',
            "model": "gemma-4-31b-it",
            "usage": {"prompt_tokens": 5, "candidates_tokens": 5, "total_tokens": 10},
        }):
            out1 = judge_cluster_pair(ev_a, ev_b)
        self.assertEqual(out1["decision"], "merge")
        self.assertEqual(out1["keep_primary"], "A")

        # 2) 雙重編碼 JSON 字串
        with patch("pipeline.triage.call_gemma_semantic_judge", return_value={
            "data": '{"decision":"keep_separate","keep_primary":null,"reason":"不同事件"}',
            "text": '"{\\"decision\\":\\"keep_separate\\"}"',
            "model": "gemma-4-26b-a4b-it",
            "usage": {"prompt_tokens": 5, "candidates_tokens": 5, "total_tokens": 10},
        }):
            out2 = judge_cluster_pair(ev_a, ev_b)
        self.assertEqual(out2["decision"], "keep_separate")
        self.assertIsNone(out2["keep_primary"])

        # 3) 外層物件包裹 {"result": {"decision": ...}}
        with patch("pipeline.triage.call_gemma_semantic_judge", return_value={
            "data": {"result": {"decision": "merge", "keep_primary": "B", "reason": "同事件不同切角"}},
            "text": "",
            "model": "gemma-4-31b-it",
            "usage": {"prompt_tokens": 5, "candidates_tokens": 5, "total_tokens": 10},
        }):
            out3 = judge_cluster_pair(ev_a, ev_b)
        self.assertEqual(out3["decision"], "merge")
        self.assertEqual(out3["keep_primary"], "B")

        # 4) 無法解析時降級 error 且 reason 帶入 model/type 資訊供排查
        with patch("pipeline.triage.call_gemma_semantic_judge", return_value={
            "data": [],
            "text": "[]",
            "model": "gemma-4-31b-it",
            "usage": {"prompt_tokens": 5, "candidates_tokens": 1, "total_tokens": 6},
        }):
            out4 = judge_cluster_pair(ev_a, ev_b)
        self.assertEqual(out4["decision"], "error")
        self.assertIn("type=list", out4["reason"])

    def test_boilerplate_summary_overlap_does_not_trigger_gemma(self):
        t_now = self.now.isoformat(timespec="seconds")
        ev_a = _make_event(
            "1219_立院_預算案",
            "黃國昌連任民眾黨主席",
            "台灣台北最新消息，相關單位今日下午宣布進行內部會議討論並強調後續影響。",
            category="政治",
            published_at=t_now,
            keywords=["黃國昌", "民眾黨"],
        )
        ev_b = _make_event(
            "1219_德國_列車相撞",
            "德國高速列車平交道相撞",
            "台灣代表處今天上午表示已聯繫相關人員，目前持續關注調查原因與後續問題。",
            category="政治",
            published_at=t_now,
            keywords=["德國列車", "平交道"],
        )
        cands = find_secondary_dedup_candidates(
            [ev_a, ev_b],
            {},
            {"reviewed_pairs": {}, "merged_fps": {}},
            now_dt=self.now,
        )
        self.assertEqual(cands, [])

    def test_multiple_candidate_pairs_are_batched_into_single_gemma_call(self):
        t_now = self.now.isoformat(timespec="seconds")
        ev_1 = _make_event(
            "fp_1",
            "電價審議會拍板民生用電凍漲",
            "經濟部電價審議會決議民生用電暫緩調漲。",
            category="政策",
            published_at=t_now,
            keywords=["電價審議會", "經濟部"],
        )
        ev_2 = _make_event(
            "fp_2",
            "工商團體回應電價審議會方案",
            "經濟部電價審議會公布方案後工商團體提出看法。",
            category="政策",
            published_at=t_now,
            keywords=["電價審議會", "經濟部"],
        )
        ev_3 = _make_event(
            "fp_3",
            "捷運延伸線環評初審通過",
            "捷運延伸線案今日通過環評審查。",
            category="政策",
            published_at=t_now,
            keywords=["捷運延伸線", "環評"],
        )
        ev_4 = _make_event(
            "fp_4",
            "捷運延伸線預算引發議會討論",
            "市議會就捷運延伸線環評與預算進行討論。",
            category="政策",
            published_at=t_now,
            keywords=["捷運延伸線", "環評"],
        )
        records = {"fp_1": ev_1, "fp_2": ev_2, "fp_3": ev_3, "fp_4": ev_4}
        state = {"reviewed_pairs": {}, "merged_fps": {}}
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = _mock_judge_result(
                {
                    "results": [
                        {"idx": 0, "decision": "merge", "keep_primary": "A", "reason": "同場電價審議"},
                        {"idx": 1, "decision": "keep_separate", "keep_primary": None, "reason": "環評與預算不同"},
                    ]
                }
            )
            new_fps, _, rep = resolve_secondary_dedup(
                records,
                ["fp_1", "fp_2", "fp_3", "fp_4"],
                [],
                {},
                dedup_state=state,
                now_dt=self.now,
                persist_state=False,
            )
        self.assertEqual(mock_judge.call_count, 1)
        self.assertEqual(rep["candidate_pairs"], 2)
        self.assertEqual(rep["merged_intra"], 1)
        self.assertEqual(rep["kept_separate"], 1)
        self.assertEqual(new_fps, ["fp_1", "fp_3", "fp_4"])


class TestPublishAndArchiveProtection(unittest.TestCase):
    def test_append_update_merges_unified_perspectives_and_merged_from_fps(self):
        base_doc = {
            "fp": "fp_main",
            "title": "主標題",
            "category": "政策",
            "content_type": "edition",
            "background": "背景內容",
            "perspectives": [{"actor": "行政院", "points": ["維持既有補助"]}],
            "sources": [{"source": "中央社", "url": "https://a.example/1", "title": "原報導"}],
            "source_names": ["中央社"],
            "updates": [],
            "merged_from_fps": ["fp_prev"],
        }
        rec = {
            "update_payload": {
                "update_note": "在野黨提出修正案回應。",
                "new_perspectives": [
                    {"actor": "行政院", "points": ["維持既有補助", "下週送立院審議"]},
                    {"actor": "在野黨", "points": ["主張擴大補助對象"]},
                ],
            },
            "sources": ["聯合報"],
            "source_links": [{"source": "聯合報", "url": "https://b.example/2", "title": "後續報導"}],
            "merged_from_fps": ["fp_twin"],
            "published_at": "2026-12-18T11:00:00+08:00",
        }
        updated = _apply_edition_append_update(base_doc, rec, "1200", datetime(2026, 12, 18, 12, 0, tzinfo=TAIPEI_TZ))
        self.assertEqual(
            updated["perspectives"],
            [
                {"actor": "行政院", "points": ["維持既有補助", "下週送立院審議"]},
                {"actor": "在野黨", "points": ["主張擴大補助對象"]},
            ],
        )
        self.assertEqual(updated["merged_from_fps"], ["fp_prev", "fp_twin"])
        card = _to_frontend_card(updated)
        self.assertEqual(card["merged_from_fps"], ["fp_prev", "fp_twin"])

    def test_preview_and_sync_protect_dedup_state_and_exclude_merged_fps(self):
        now_dt = datetime(2026, 12, 18, 12, 0, tzinfo=TAIPEI_TZ)
        old_ts = (now_dt - timedelta(days=3)).isoformat(timespec="seconds")
        recent_ts = (now_dt - timedelta(hours=2)).isoformat(timespec="seconds")

        fake_client = _FakeFirestoreClient(
            collections={
                "stage_cache": {
                    DEDUP_STATE_DOC_ID: {
                        "chunk_key": DEDUP_STATE_DOC_ID,
                        "value": json.dumps(
                            {
                                "reviewed_pairs": {},
                                "merged_fps": {"fp_merged": {"into": "fp_keep", "at": recent_ts}},
                            }
                        ),
                        "updated_at": old_ts,
                    },
                    "digest_preview_old": {
                        "chunk_key": "digest_preview_old",
                        "value": "[]",
                        "updated_at": old_ts,
                    },
                },
                "articles": {
                    "fp_keep": {
                        "fp": "fp_keep",
                        "title": "保留長文正刊",
                        "category": "政策",
                        "content_type": "edition",
                        "published_at": recent_ts,
                        "updated_at": recent_ts,
                        "date": "26/12/18",
                        "perspectives": [{"actor": "部會", "points": ["說明政策"]}],
                        "sources": [{"source": "中央社", "url": "https://a.example/keep", "title": "保留"}],
                        "synced_to_github": "0",
                    },
                    "fp_digest_recent": {
                        "fp": "fp_digest_recent",
                        "title": "近期選讀不歸檔",
                        "category": "民生",
                        "content_type": "digest",
                        "published_at": recent_ts,
                        "updated_at": recent_ts,
                        "date": "26/12/18",
                        "sources": [{"source": "自由時報", "url": "https://c.example/digest", "title": "選讀"}],
                        "synced_to_github": "0",
                    },
                    "fp_digest_old": {
                        "fp": "fp_digest_old",
                        "title": "逾期選讀待清理",
                        "category": "民生",
                        "content_type": "digest",
                        "published_at": old_ts,
                        "updated_at": old_ts,
                        "date": "26/12/15",
                        "sources": [{"source": "自由時報", "url": "https://c.example/old-digest", "title": "舊選讀"}],
                        "synced_to_github": "0",
                    },
                    "fp_merged": {
                        "fp": "fp_merged",
                        "title": "已被合併正刊條目",
                        "category": "政策",
                        "content_type": "edition",
                        "published_at": old_ts,
                        "updated_at": old_ts,
                        "date": "26/12/15",
                        "sources": [{"source": "聯合報", "url": "https://b.example/merged", "title": "重複"}],
                        "synced_to_github": "0",
                    },
                },
            }
        )

        with patch("pipeline.publish.is_firestore_configured", return_value=True), \
             patch("pipeline.publish.get_firestore_client", return_value=fake_client):
            publish_triage_preview(
                {"events": [], "date": "26/12/18"},
            )
        # dedup_state 不可被 publish_triage_preview 刪除，舊 digest_preview 應被清除
        self.assertIn(DEDUP_STATE_DOC_ID, fake_client.collections["stage_cache"])
        self.assertNotIn("digest_preview_old", fake_client.collections["stage_cache"])

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            manifest_path = tmp_path / "manifest.json"
            with patch("pipeline.sync_github.is_firestore_configured", return_value=True), \
                 patch("pipeline.sync_github.get_firestore_client", return_value=fake_client), \
                 patch("pipeline.triage.is_firestore_configured", return_value=True), \
                 patch("pipeline.triage.get_firestore_client", return_value=fake_client):
                prep = prepare_github_archive(
                    docs_dir=str(tmp_path / "docs"),
                    log_dir=str(tmp_path / "output"),
                    pool_file=str(tmp_path / "pool.json"),
                    manifest_file=str(manifest_path),
                    now_dt=now_dt,
                    force=True,
                )
                self.assertTrue(prep["should_sync"])
                self.assertEqual(prep["exported_fps"], ["fp_keep"])
                self.assertEqual(prep["skipped_digest_articles"], 2)
                self.assertEqual(prep["skipped_merged_articles"], 1)
                self.assertTrue((tmp_path / "docs/articles/26/12/18/fp_keep.json").is_file())
                self.assertFalse((tmp_path / "docs/articles/26/12/18/fp_digest_recent.json").exists())
                self.assertFalse((tmp_path / "docs/articles/26/12/15/fp_digest_old.json").exists())
                self.assertFalse((tmp_path / "docs/articles/26/12/15/fp_merged.json").exists())

                feed = json.loads((tmp_path / "docs/editions/26/12/18/latest.json").read_text(encoding="utf-8"))
                feed_items = feed.get("editions") or feed.get("articles") or []
                feed_fps = [it["fp"] for it in feed_items]
                self.assertEqual(feed_fps, ["fp_keep"])

                # finalize 清理逾期 stage_cache 時，dedup_state 與 git_push_recovery_* 仍須保留；
                # 近期選讀保留且維持 synced_to_github="0"，逾期選讀與逾期已合併正刊應直接刪除
                fake_client.collections["stage_cache"]["stale_chunk"] = {
                    "chunk_key": "stale_chunk",
                    "value": "{}",
                    "updated_at": old_ts,
                }
                fake_client.collections["stage_cache"]["git_push_recovery_meta"] = {
                    "chunk_key": "git_push_recovery_meta",
                    "value": "{}",
                    "updated_at": old_ts,
                }
                fake_client.collections["stage_cache"]["git_push_recovery_000"] = {
                    "chunk_key": "git_push_recovery_000",
                    "value": "abc",
                    "updated_at": old_ts,
                }
                fin = finalize_github_archive(manifest_file=str(manifest_path), now_dt=now_dt)
                self.assertTrue(fin["finalized"])
                self.assertEqual(fin["pruned_digests"], 1)
                self.assertEqual(fin["pruned_articles"], 1)
                self.assertEqual(fake_client.collections["articles"]["fp_keep"]["synced_to_github"], "1")
                self.assertIn("fp_digest_recent", fake_client.collections["articles"])
                self.assertEqual(fake_client.collections["articles"]["fp_digest_recent"]["synced_to_github"], "0")
                self.assertNotIn("fp_digest_old", fake_client.collections["articles"])
                self.assertNotIn("fp_merged", fake_client.collections["articles"])
                self.assertIn(DEDUP_STATE_DOC_ID, fake_client.collections["stage_cache"])
                self.assertIn("git_push_recovery_meta", fake_client.collections["stage_cache"])
                self.assertIn("git_push_recovery_000", fake_client.collections["stage_cache"])
                self.assertNotIn("stale_chunk", fake_client.collections["stage_cache"])

    def test_twice_daily_sync_slots_1145_and_1915(self):
        # 1) 11:27 時最近已到時段為前一日 19:15：若前一日 19:15 已歸過則略過
        meta_after_prev_evening = {
            "last_github_sync_at": "2026-12-19T19:27:00+08:00",
        }
        ok, reason = check_should_sync(meta_after_prev_evening, datetime(2026, 12, 20, 11, 27, tzinfo=TAIPEI_TZ))
        self.assertFalse(ok)
        self.assertEqual(reason, "already_synced_slot_2026-12-19_1915")

        # 2) 若前一日 19:15 漏掉未歸（上次僅停在 12-19 11:48），隔日 00:07 的 RSS 排程會自動補歸
        meta_missed_evening = {
            "last_github_sync_at": "2026-12-19T11:48:00+08:00",
        }
        ok, reason = check_should_sync(meta_missed_evening, datetime(2026, 12, 20, 0, 7, tzinfo=TAIPEI_TZ))
        self.assertTrue(ok)
        self.assertEqual(reason, "due_slot_2026-12-19_1915")

        # 3) 11:47 到達 11:45 歸檔時段且尚未歸過 -> 觸發歸檔
        ok, reason = check_should_sync(meta_after_prev_evening, datetime(2026, 12, 20, 11, 47, tzinfo=TAIPEI_TZ))
        self.assertTrue(ok)
        self.assertEqual(reason, "due_slot_2026-12-20_1145")

        # 4) 11:48 已歸過後，15:07 略過
        meta_after_morning = {
            "last_github_sync_at": "2026-12-20T11:48:00+08:00",
        }
        ok, reason = check_should_sync(meta_after_morning, datetime(2026, 12, 20, 15, 7, tzinfo=TAIPEI_TZ))
        self.assertFalse(ok)
        self.assertEqual(reason, "already_synced_slot_2026-12-20_1145")

        # 5) 19:27（無須卡死 19:15 準點）到達 19:15 時段且尚未歸過 -> 觸發歸檔
        ok, reason = check_should_sync(meta_after_morning, datetime(2026, 12, 20, 19, 27, tzinfo=TAIPEI_TZ))
        self.assertTrue(ok)
        self.assertEqual(reason, "due_slot_2026-12-20_1915")

        # 6) 19:28 已歸過後，21:07 略過
        meta_after_evening = {
            "last_github_sync_at": "2026-12-20T19:28:00+08:00",
        }
        ok, reason = check_should_sync(meta_after_evening, datetime(2026, 12, 20, 21, 7, tzinfo=TAIPEI_TZ))
        self.assertFalse(ok)
        self.assertEqual(reason, "already_synced_slot_2026-12-20_1915")

    def test_firestore_requires_service_account_and_ignores_web_api_key(self):
        import os
        from tools import tool_firestore

        fake_env_web_only = {
            "FIREBASE_PROJECT_ID": "proj-1",
            "FIREBASE_DATABASE_ID": "db-1",
            "FIREBASE_WEB_API_KEY": "AIzaSyFakeWebKey",
            "FIREBASE_API_KEY": "AIzaSyFakeKey",
        }
        with patch.dict(os.environ, fake_env_web_only, clear=True):
            proj, db_id, sa_info = tool_firestore.resolve_firestore_credentials()
            self.assertEqual(proj, "proj-1")
            self.assertEqual(db_id, "db-1")
            self.assertIsNone(sa_info)
            self.assertFalse(tool_firestore.is_firestore_credentials_present(require_write=False))
            self.assertFalse(tool_firestore.is_firestore_credentials_present(require_write=True))
            with self.assertRaises(RuntimeError):
                tool_firestore.get_firestore_client(require_write=False)

        fake_sa = {
            "client_email": "wf@proj-1.iam.gserviceaccount.com",
            "private_key": "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
            "project_id": "proj-1",
        }
        with patch.dict(
            os.environ,
            {
                "FIREBASE_PROJECT_ID": "proj-1",
                "FIREBASE_DATABASE_ID": "db-1",
                "FIREBASE_SERVICE_ACCOUNT_JSON": json.dumps(fake_sa),
            },
            clear=True,
        ):
            proj, db_id, sa_info = tool_firestore.resolve_firestore_credentials()
            self.assertEqual(proj, "proj-1")
            self.assertEqual(db_id, "db-1")
            self.assertIsInstance(sa_info, dict)
            self.assertEqual(sa_info["client_email"], "wf@proj-1.iam.gserviceaccount.com")
            self.assertTrue(tool_firestore.is_firestore_credentials_present(require_write=False))
            self.assertTrue(tool_firestore.is_firestore_credentials_present(require_write=True))


if __name__ == "__main__":
    unittest.main()
