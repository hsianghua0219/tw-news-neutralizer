"""
離線單元測試：promote_to_edition 台灣實質關聯閘門、防覆寫漏洞與降級導讀保護。
"""
from __future__ import annotations

import json
from pathlib import Path
import sys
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
    _types_mod.GenerateContentConfig = lambda **kw: types.SimpleNamespace(**kw)
    _types_mod.ThinkingConfig = lambda **kw: types.SimpleNamespace(**kw)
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

from pipeline.edition import _select_edition_candidates
from pipeline.triage import (
    _merge_event_clusters,
    _parse_scout_entries,
    apply_post_routing,
    resolve_secondary_dedup,
    run_triage,
    verify_edition_taiwan_relevance,
)
from tools.tool_ai import TAIPEI_TZ
from datetime import datetime, timedelta


class TestPromoteToEditionTaiwanGate(unittest.TestCase):
    def test_parse_blocks_when_taiwan_relevant_false_even_on_new_stage(self):
        raw = json.dumps([
            {
                "match_existing": True,
                "matched_fp": "1219_德國_列車相撞",
                "action": "new_stage",
                "has_new_progress": True,
                "fp": "1220_德國_列車報告",
                "primary_id": "N1",
                "duplicate_ids": [],
                "category": "國際",
                "tag": "鐵道事故",
                "title": "德國高速列車相撞初判出爐",
                "digest": "德國當局公布調查初判，我代表處表示持續關注。",
                "taiwan_relevant": False,
                "taiwan_link": "代表處關注",
                "promote_to_edition": True,
                "to_edition": True,
                "search_keywords": ["德國列車"],
            },
            {
                "match_existing": False,
                "action": "new",
                "fp": "1220_美商_財報",
                "primary_id": "N2",
                "duplicate_ids": [],
                "category": "科技",
                "tag": "美股財報",
                "title": "美商公布季報營收優於預期",
                "digest": "美商公布第四季營收。",
                "needs_online_search": True,
            },
        ], ensure_ascii=False)
        entries, _ = _parse_scout_entries(raw)
        self.assertEqual(len(entries), 2)
        self.assertFalse(entries[0]["taiwan_relevant"])
        self.assertEqual(entries[0]["taiwan_link"], "")
        self.assertFalse(entries[0]["to_edition"])
        self.assertFalse(entries[0]["promote_to_edition"])
        # needs_online_search 不得再誤升格為正刊
        self.assertFalse(entries[1]["to_edition"])
        self.assertFalse(entries[1]["promote_to_edition"])

    def test_parse_respects_explicit_false_on_append_update(self):
        raw = json.dumps([
            {
                "match_existing": True,
                "matched_fp": "1219_歐盟_碳關稅",
                "action": "append_update",
                "has_new_progress": True,
                "fp": "1219_歐盟_碳關稅",
                "primary_id": "N1",
                "duplicate_ids": [],
                "category": "國際",
                "promote_to_edition": False,
            }
        ], ensure_ascii=False)
        entries, _ = _parse_scout_entries(raw)
        self.assertFalse(entries[0]["to_edition"])
        self.assertFalse(entries[0]["promote_to_edition"])

    def test_merge_event_clusters_does_not_infect_with_non_taiwan_promotion(self):
        primary = {
            "fp": "fp_a",
            "title": "德國列車相撞",
            "digest": "德國發生列車事故，代表處關注。",
            "taiwan_relevant": False,
            "to_edition": False,
            "promote_to_edition": False,
            "primary": {"source": "中央社", "title": "德國列車相撞", "url": "https://a/1"},
            "supplemental_refs": [],
        }
        secondary = {
            "fp": "fp_b",
            "title": "德國列車後續",
            "digest": "德鐵說明修復時程。",
            "taiwan_relevant": None,
            "to_edition": True,
            "promote_to_edition": True,
            "primary": {"source": "聯合報", "title": "德國列車後續", "url": "https://b/2"},
            "supplemental_refs": [],
        }
        _merge_event_clusters(primary, secondary)
        self.assertFalse(primary["to_edition"])
        self.assertFalse(primary["promote_to_edition"])

    def test_secondary_dedup_skips_append_update_for_foreign_edition(self):
        now = datetime(2026, 12, 22, 10, 0, tzinfo=TAIPEI_TZ)
        t_hist = (now - timedelta(hours=3)).isoformat(timespec="seconds")
        t_new = (now - timedelta(hours=1)).isoformat(timespec="seconds")
        ev_new = {
            "fp": "1222_德國列車_調查",
            "title": "德國列車事故檢方啟動調查",
            "digest": "德國檢方針對列車平交道相撞事故啟動調查。",
            "category": "國際",
            "published_at": t_new,
            "keywords": ["德國列車", "平交道"],
            "taiwan_relevant": False,
            "to_edition": False,
            "promote_to_edition": False,
            "primary": {"source": "中央社", "title": "德國列車事故檢方啟動調查", "url": "https://example.com/de-2"},
            "supplemental_refs": [],
            "duplicates": [],
            "sources": ["中央社"],
            "source_links": [],
        }
        hist_meta = {
            "1222_德國列車_相撞": {
                "fp": "1222_德國列車_相撞",
                "title": "德國高速列車平交道相撞",
                "summary": "德國高速列車事故造成死傷。",
                "category": "國際",
                "content_type": "edition",
                "published_at": t_hist,
                "keywords": ["德國列車", "平交道"],
                "from_firestore": True,
                "canonical_doc": {"fp": "1222_德國列車_相撞"},
            }
        }
        state = {"reviewed_pairs": {}, "merged_fps": {}}
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = {
                "data": {"decision": "merge", "keep_primary": "B", "reason": "同一起德國列車事故"},
                "usage": {"prompt_tokens": 10, "candidates_tokens": 5, "total_tokens": 15},
                "model": "gemma-4-26b-a4b-it",
            }
            new_fps, update_keys, stats = resolve_secondary_dedup(
                {"1222_德國列車_調查": ev_new},
                ["1222_德國列車_調查"],
                [],
                hist_meta,
                dedup_state=state,
                now_dt=now,
                persist_state=False,
            )
        self.assertEqual(new_fps, [])
        self.assertEqual(update_keys, [])
        self.assertEqual(stats["converted_append_update"], 0)
        self.assertEqual(stats["skipped_duplicate_digest"], 1)

    def test_verify_edition_taiwan_relevance_blocks_misclassified_foreign_and_passes_taiwan(self):
        events = [
            {
                "fp": "1222_德國列車_關注",
                "event_action": "new",
                "category": "政治",  # 故意誤歸為非「國際」
                "title": "德國高速列車平交道相撞 我代表處持續關注",
                "digest": "德國列車相撞，台灣代表處表示已聯繫相關人員，目前無台人傷亡。",
                "taiwan_relevant": True,
                "taiwan_link": "代表處關注",
                "to_edition": True,
                "promote_to_edition": True,
                "to_digest": True,
                "content_type": "digest",
                "primary": {"title": "德國高速列車平交道相撞 我代表處持續關注"},
            },
            {
                "fp": "1222_美國關稅_台灣晶片",
                "event_action": "new",
                "category": "國際",
                "title": "美方宣布對台灣半導體製品加徵關稅 經濟部評估衝擊",
                "digest": "美方公布新關稅清單點名台灣半導體，經濟部與台廠評估供應鏈影響。",
                "taiwan_relevant": True,
                "taiwan_link": "點名台灣半導體關稅",
                "to_edition": True,
                "promote_to_edition": True,
                "to_digest": True,
                "content_type": "digest",
                "primary": {"title": "美方宣布對台灣半導體製品加徵關稅"},
            },
        ]
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = {
                "data": {
                    "results": [
                        {"idx": 0, "taiwan_relevant": False, "reason": "純德國事故僅例行關注"},
                        {"idx": 1, "taiwan_relevant": True, "reason": "明確點名台灣半導體關稅"},
                    ]
                },
                "text": "",
                "model": "gemma-4-26b-a4b-it",
                "usage": {"prompt_tokens": 50, "candidates_tokens": 20, "total_tokens": 70},
            }
            rep = verify_edition_taiwan_relevance(events, client=object())

        self.assertEqual(rep["checked_count"], 2)
        self.assertEqual(rep["passed_count"], 1)
        self.assertEqual(rep["blocked_count"], 1)
        self.assertEqual(rep["blocked_fps"], ["1222_德國列車_關注"])
        # 純外國事件降級為 digest，不進 edition
        self.assertFalse(events[0]["to_edition"])
        self.assertFalse(events[0]["promote_to_edition"])
        self.assertFalse(events[0]["taiwan_relevant"])
        self.assertTrue(events[0]["to_digest"])
        # 直接衝擊台灣之國際新聞正常保留
        self.assertTrue(events[1]["to_edition"])
        self.assertTrue(events[1]["promote_to_edition"])
        self.assertTrue(events[1]["taiwan_relevant"])

    def test_verify_edition_taiwan_relevance_fails_closed_for_intl_on_judge_error(self):
        intl_ev = {
            "fp": "1222_某國_選舉",
            "event_action": "new",
            "category": "國際",
            "title": "某國國會大選投票登場",
            "digest": "當地選民投票改選國會議員。",
            "to_edition": True,
            "promote_to_edition": True,
            "to_digest": True,
            "primary": {"title": "某國國會大選投票登場"},
        }
        tw_ev = {
            "fp": "1222_立院_總預算",
            "event_action": "new",
            "category": "政策",
            "title": "立法院三讀中央政府總預算案",
            "digest": "立法院今天完成總預算案三讀。",
            "to_edition": True,
            "promote_to_edition": True,
            "to_digest": True,
            "primary": {"title": "立法院三讀中央政府總預算案"},
        }
        with patch("pipeline.triage.call_gemma_semantic_judge", side_effect=RuntimeError("503")):
            rep = verify_edition_taiwan_relevance([intl_ev, tw_ev], client=object())

        self.assertEqual(rep["blocked_fps"], ["1222_某國_選舉"])
        self.assertFalse(intl_ev["to_edition"])
        self.assertFalse(intl_ev["promote_to_edition"])
        self.assertTrue(tw_ev["to_edition"])
        self.assertTrue(tw_ev["promote_to_edition"])

    def test_apply_post_routing_and_edition_selector_enforce_taiwan_relevant_false(self):
        blocked_append = {
            "fp": "1222_純外國_後續",
            "event_action": "append_update",
            "category": "國際",
            "title": "純他國爭議後續",
            "taiwan_relevant": False,
            "to_edition": True,
            "promote_to_edition": True,
            "primary": {"source": "中央社", "title": "純他國爭議後續", "url": "https://a/1"},
        }
        routed = apply_post_routing([blocked_append])
        self.assertFalse(routed[0]["to_edition"])
        self.assertFalse(routed[0]["promote_to_edition"])
        self.assertEqual(_select_edition_candidates([blocked_append], max_editions=5), [])

    def test_run_triage_blocks_foreign_append_update_and_runs_gate(self):
        mock_scout_json = json.dumps([
            {
                "match_existing": False,
                "action": "new",
                "fp": "1222_歐盟_新法",
                "primary_id": "N1",
                "duplicate_ids": [],
                "category": "國際",
                "tag": "歐盟法案",
                "title": "歐盟議會表決通過新隱私法案",
                "digest": "歐盟議員投票通過境內資料保護修正案，無涉台灣。",
                "taiwan_relevant": True,
                "taiwan_link": "歐盟",
                "promote_to_edition": True,
                "search_keywords": ["歐盟隱私法"],
            },
            {
                "match_existing": True,
                "matched_fp": "1221_舊國際正刊_罷工",
                "action": "append_update",
                "has_new_progress": True,
                "fp": "1221_舊國際正刊_罷工",
                "primary_id": "N2",
                "duplicate_ids": [],
                "category": "國際",
                "title": "他國鐵路工會宣布延長罷工",
                "digest": "工會宣布罷工延長三天。",
                "taiwan_relevant": False,
                "promote_to_edition": False,
            },
        ], ensure_ascii=False)
        collected = {
            "raw_items": [],
            "published_fps": ["1221_舊國際正刊_罷工"],
            "published_fp_meta": {
                "1221_舊國際正刊_罷工": {
                    "fp": "1221_舊國際正刊_罷工",
                    "content_type": "edition",
                    "category": "國際",
                    "title": "他國鐵路罷工",
                    "from_firestore": True,
                }
            },
            "filtered_out": 0,
            "deduped_count": 0,
            "candidates": [
                {
                    "title": "歐盟議會表決通過新隱私法案",
                    "summary": "（中央社倫敦22日電）歐盟議會今天通過新法。",
                    "source": "中央通訊社",
                    "url": "https://www.cna.com.tw/news/aopl/202612220001.aspx",
                },
                {
                    "title": "他國鐵路工會宣布延長罷工",
                    "summary": "（中央社巴黎22日電）當地工會宣布延長罷工。",
                    "source": "中央通訊社",
                    "url": "https://www.cna.com.tw/news/aopl/202612220002.aspx",
                },
            ],
        }

        scout_resp = types.SimpleNamespace(
            text=mock_scout_json,
            usage_metadata=types.SimpleNamespace(prompt_token_count=100, candidates_token_count=50, total_token_count=150),
        )
        with patch("pipeline.triage.resolve_api_key", return_value="dummy"), \
             patch("pipeline.triage.create_genai_client", return_value=object()), \
             patch("pipeline.triage.load_prompt_text", return_value=("SYS", "prompts/scout.md")), \
             patch("pipeline.triage.build_json_generation_config", return_value=object()), \
             patch("pipeline.triage.call_with_fallback_chain", return_value=(scout_resp, "gemini-3.1-flash-lite")), \
             patch("pipeline.triage.call_gemma_semantic_judge") as mock_gemma:
            mock_gemma.return_value = {
                "data": {"results": [{"idx": 0, "taiwan_relevant": False, "reason": "純歐盟內政無涉台灣"}]},
                "text": "",
                "model": "gemma-4-26b-a4b-it",
                "usage": {"prompt_tokens": 30, "candidates_tokens": 10, "total_tokens": 40},
            }
            report = run_triage(
                collected=collected,
                hours=1,
                threshold=0.42,
                batch_size=12,
                max_integrate=2,
                summary_max_chars=120,
                enable_external_search=False,
                enable_pre_triage=False,
            )

        self.assertEqual(report["append_update_count"], 0)
        self.assertEqual(report["edition_candidate_count"], 0)
        self.assertEqual(report["taiwan_gate"]["blocked_count"], 1)
        self.assertEqual(len(report["events"]), 1)
        self.assertEqual(report["events"][0]["fp"], "1222_歐盟_新法")
        self.assertFalse(report["events"][0]["to_edition"])
        self.assertFalse(report["events"][0]["promote_to_edition"])
        self.assertTrue(report["events"][0]["to_digest"])


if __name__ == "__main__":
    unittest.main()
