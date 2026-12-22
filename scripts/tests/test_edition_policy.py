"""
離線單元測試：統一正刊標準、四維度質化評分、單源例外、動態單日比例上限與 append_update 無限放行。
"""
from __future__ import annotations

from datetime import datetime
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
from pipeline.edition_policy import (
    apply_daily_edition_budget,
    classify_edition_tier,
    compute_edition_rubric_score,
    evaluate_edition_source_eligibility,
    load_daily_content_counts,
)
from pipeline.triage import verify_edition_eligibility
from tools.tool_ai import TAIPEI_TZ


def _make_ev(
    fp: str,
    *,
    score: int | None = None,
    tier: str = "standard",
    action: str = "new",
    category: str = "政策",
    sources: int = 2,
    hot: bool = False,
    to_edition: bool = True,
    public_value: bool = True,
    tw_relevant: bool | None = True,
) -> dict:
    pubs = [f"媒體{i}" for i in range(1, sources + 1)]
    ev = {
        "fp": fp,
        "event_action": action,
        "category": category,
        "title": f"測試新聞 {fp}",
        "digest": f"測試摘要 {fp}",
        "has_public_value": public_value,
        "taiwan_relevant": tw_relevant,
        "to_edition": to_edition,
        "promote_to_edition": to_edition,
        "to_digest": action != "append_update",
        "source_count": sources,
        "unique_publishers": pubs,
        "google_hot_matched": hot,
        "google_hot_score": 15.0 if hot else 0.0,
        "primary": {"source": pubs[0], "title": f"原標 {fp}", "url": f"https://example.com/{fp}/0"},
        "supplemental_refs": [
            {"source": pubs[i], "title": f"補源 {fp}-{i}", "url": f"https://example.com/{fp}/{i}"}
            for i in range(1, len(pubs))
        ],
    }
    if score is not None:
        ev["edition_score"] = score
    if tier:
        ev["edition_tier"] = tier
    return ev


class TestUnifiedEditionPolicy(unittest.TestCase):
    def test_rubric_clamping_and_total(self):
        res = compute_edition_rubric_score(
            {"impact": 30, "controversy": -5, "significance": 18.4, "evidence": 20}
        )
        self.assertIsNotNone(res)
        rubric, total = res
        self.assertEqual(rubric, {"impact": 25, "controversy": 0, "significance": 18, "evidence": 20})
        self.assertEqual(total, 63)
        self.assertIsNone(compute_edition_rubric_score({}))

    def test_source_eligibility_and_single_source_exceptions(self):
        single_ev = _make_ev("s1", sources=1)
        # 一般單源無例外 -> 攔截
        self.assertEqual(
            evaluate_edition_source_eligibility(single_ev, total_score=76, impact_score=18),
            (False, False, "single_source_not_exceptional"),
        )
        # 官方第一手公告單源例外 -> 放行
        self.assertEqual(
            evaluate_edition_source_eligibility(single_ev, total_score=70, impact_score=16, official_primary=True),
            (True, True, "official_primary"),
        )
        # 重大獨家單源例外（impact >= 20 且 total >= 72）-> 放行
        self.assertEqual(
            evaluate_edition_source_eligibility(single_ev, total_score=78, impact_score=22, major_exclusive=True),
            (True, True, "major_exclusive"),
        )
        # 聲稱獨家但公共影響不足 -> 攔截
        self.assertEqual(
            evaluate_edition_source_eligibility(single_ev, total_score=74, impact_score=15, major_exclusive=True),
            (False, False, "single_source_not_exceptional"),
        )
        # 雙源或熱度榜 -> 常規放行
        dual_ev = _make_ev("d1", sources=2)
        self.assertEqual(
            evaluate_edition_source_eligibility(dual_ev, total_score=66, impact_score=14),
            (True, False, "corroborated"),
        )
        hot_single_ev = _make_ev("h1", sources=1, hot=True)
        self.assertEqual(
            evaluate_edition_source_eligibility(hot_single_ev, total_score=66, impact_score=14),
            (True, False, "corroborated"),
        )

    def test_classify_tier_hard_gates_and_thresholds(self):
        self.assertEqual(
            classify_edition_tier(taiwan_relevant=False, has_public_value=True, total_score=95, source_eligible=True, source_reason="corroborated"),
            ("digest_only", "taiwan_not_relevant"),
        )
        self.assertEqual(
            classify_edition_tier(taiwan_relevant=True, has_public_value=False, total_score=90, source_eligible=True, source_reason="corroborated"),
            ("digest_only", "no_public_value"),
        )
        self.assertEqual(
            classify_edition_tier(taiwan_relevant=True, has_public_value=True, total_score=64, source_eligible=True, source_reason="corroborated"),
            ("digest_only", "below_standard_score"),
        )
        self.assertEqual(
            classify_edition_tier(taiwan_relevant=True, has_public_value=True, total_score=72, source_eligible=True, source_reason="corroborated"),
            ("standard", ""),
        )
        self.assertEqual(
            classify_edition_tier(taiwan_relevant=True, has_public_value=True, total_score=88, source_eligible=True, source_reason="corroborated", critical_eligible=True),
            ("critical", ""),
        )
        # 高分但非全國特重大 -> 僅列 standard，不得突破上限
        self.assertEqual(
            classify_edition_tier(taiwan_relevant=True, has_public_value=True, total_score=88, source_eligible=True, source_reason="corroborated", critical_eligible=False),
            ("standard", ""),
        )

    def test_unified_gate_enforces_rubric_single_source_and_unlimited_append(self):
        events = [
            _make_ev("ev_critical", sources=2),
            _make_ev("ev_official_single", sources=1),
            _make_ev("ev_blocked_single", sources=1),
            _make_ev("ev_low_score", sources=3),
            _make_ev("ev_append", action="append_update", sources=1),
            _make_ev("ev_foreign", category="國際", sources=3),
        ]
        mock_payload = {
            "results": [
                {
                    "idx": 0,
                    "taiwan_relevant": True,
                    "rubric": {"impact": 24, "controversy": 21, "significance": 24, "evidence": 21},
                    "official_primary": False,
                    "major_exclusive": False,
                    "critical_eligible": True,
                    "reason": "全國重大法案三讀",
                },
                {
                    "idx": 1,
                    "taiwan_relevant": True,
                    "rubric": {"impact": 20, "controversy": 15, "significance": 20, "evidence": 17},
                    "official_primary": True,
                    "major_exclusive": False,
                    "critical_eligible": False,
                    "reason": "政院第一手新制公告",
                },
                {
                    "idx": 2,
                    "taiwan_relevant": True,
                    "rubric": {"impact": 16, "controversy": 17, "significance": 17, "evidence": 18},
                    "official_primary": False,
                    "major_exclusive": False,
                    "critical_eligible": False,
                    "reason": "一般單源報導",
                },
                {
                    "idx": 3,
                    "taiwan_relevant": True,
                    "rubric": {"impact": 12, "controversy": 12, "significance": 15, "evidence": 15},
                    "official_primary": False,
                    "major_exclusive": False,
                    "critical_eligible": False,
                    "reason": "資訊單薄未達門檻",
                },
                {
                    "idx": 4,
                    "taiwan_relevant": True,
                    "rubric": {"impact": 10, "controversy": 10, "significance": 10, "evidence": 10},
                    "official_primary": False,
                    "major_exclusive": False,
                    "critical_eligible": False,
                    "reason": "既有正刊官方新回應",
                },
                {
                    "idx": 5,
                    "taiwan_relevant": False,
                    "rubric": {"impact": 25, "controversy": 25, "significance": 25, "evidence": 25},
                    "official_primary": False,
                    "major_exclusive": False,
                    "critical_eligible": True,
                    "reason": "純他國內政無涉台灣",
                },
            ]
        }
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = {
                "data": mock_payload,
                "text": "",
                "model": "gemma-4-26b-a4b-it",
                "usage": {"prompt_tokens": 100, "candidates_tokens": 60, "total_tokens": 160},
            }
            rep = verify_edition_eligibility(events, client=object())

        self.assertEqual(rep["passed_critical_count"], 1)
        self.assertEqual(rep["passed_standard_count"], 1)
        self.assertEqual(rep["passed_append_count"], 1)
        self.assertEqual(rep["single_source_exception_count"], 1)
        self.assertEqual(rep["blocked_taiwan_count"], 1)
        self.assertEqual(rep["blocked_single_source_count"], 1)
        self.assertEqual(rep["blocked_score_count"], 1)

        self.assertTrue(events[0]["to_edition"])
        self.assertEqual(events[0]["edition_tier"], "critical")
        self.assertTrue(events[1]["to_edition"])
        self.assertTrue(events[1]["single_source_exception"])
        self.assertFalse(events[2]["to_edition"])
        self.assertEqual(events[2]["edition_blocked_reason"], "single_source_not_exceptional")
        self.assertFalse(events[3]["to_edition"])
        self.assertEqual(events[3]["edition_blocked_reason"], "below_standard_score")
        # append_update 不受分數限制
        self.assertTrue(events[4]["to_edition"])
        self.assertEqual(events[4]["edition_tier"], "append_update")
        # 純國際高分依然被攔截
        self.assertFalse(events[5]["to_edition"])
        self.assertFalse(events[5]["taiwan_relevant"])

    def test_dynamic_daily_budget_selective_zone_and_critical_breakthrough(self):
        # 既有 D=10, E=0，加上本輪 6 篇正刊候選（D_rem 起算 = 16）
        # 依序試算：
        # 1. 90(critical): e=1, d=15 -> normal (soft=5, hard=7) -> 錄取
        # 2. 80(std):      e=2, d=14 -> normal -> 錄取
        # 3. 78(std):      e=3, d=13 -> normal -> 錄取
        # 4. 76(std):      e=4, d=12 -> normal -> 錄取
        # 5. 70(std):      e=5, d=11 -> selective (soft=3, hard=5) -> 70 < 75 -> 降級導讀
        # 6. 68(std):      e=5, d=11 -> selective -> 68 < 75 -> 降級導讀
        events = [
            _make_ev("e_90", score=90, tier="critical"),
            _make_ev("e_80", score=80, tier="standard"),
            _make_ev("e_78", score=78, tier="standard"),
            _make_ev("e_76", score=76, tier="standard"),
            _make_ev("e_70", score=70, tier="standard"),
            _make_ev("e_68", score=68, tier="standard"),
            _make_ev("upd_1", action="append_update", score=40, tier="append_update"),
            _make_ev("upd_2", action="append_update", score=40, tier="append_update"),
        ]
        _, rep = apply_daily_edition_budget(
            events,
            existing_digest_count=10,
            existing_edition_count=0,
            target_date="26/12/22",
        )
        self.assertEqual(rep["final_edition_count"], 4)
        self.assertEqual(rep["final_digest_count"], 12)
        self.assertEqual(rep["selective_downgraded_count"], 2)
        self.assertEqual(rep["append_update_unlimited_count"], 2)
        # 兩筆 append_update 全部放行且不計入 E/D
        self.assertTrue(events[6]["to_edition"])
        self.assertTrue(events[7]["to_edition"])

    def test_capped_zone_allows_only_critical_breakthrough_and_burst_not_truncated(self):
        # 情境 A：已有 D=10, E=5，本輪 1 篇特重大 + 2 篇常規（D_rem=13）
        # 第 1 篇特重大試算 e_next=6, d_after=12 -> 剛好達 1/2 上限（selective 區間），其餘兩篇常規被擋在 capped 區間
        events_exact = [
            _make_ev("crit_edge", score=92, tier="critical"),
            _make_ev("std_edge_1", score=82, tier="standard"),
            _make_ev("std_edge_2", score=79, tier="standard"),
        ]
        _, rep_exact = apply_daily_edition_budget(events_exact, existing_digest_count=10, existing_edition_count=5)
        self.assertTrue(events_exact[0]["to_edition"])
        self.assertFalse(events_exact[1]["to_edition"])
        self.assertFalse(events_exact[2]["to_edition"])
        self.assertEqual(rep_exact["final_edition_count"], 6)
        self.assertEqual(rep_exact["final_digest_count"], 12)
        self.assertEqual(rep_exact["cap_downgraded_count"], 2)

        # 情境 B：已達 1/2 上限以上（D=10, E=6），本輪 1 篇特重大仍可超額突破（e_next=7 > d_after//2=6）
        events = [
            _make_ev("crit_break", score=92, tier="critical"),
            _make_ev("std_82", score=82, tier="standard"),
            _make_ev("std_79", score=79, tier="standard"),
            _make_ev("upd_3", action="append_update", score=50, tier="append_update"),
        ]
        _, rep = apply_daily_edition_budget(events, existing_digest_count=10, existing_edition_count=6)
        self.assertTrue(events[0]["to_edition"])
        self.assertTrue(events[0]["edition_breakthrough"])
        self.assertFalse(events[1]["to_edition"])
        self.assertFalse(events[2]["to_edition"])
        self.assertTrue(events[3]["to_edition"])
        self.assertEqual(rep["critical_breakthrough_count"], 1)
        self.assertEqual(rep["cap_downgraded_count"], 2)

        # 爆發日單輪 4 篇皆在正常配額內 -> max_editions=0 不截斷
        burst = [_make_ev(f"b{i}", score=80 - i, tier="standard") for i in range(4)]
        _, burst_rep = apply_daily_edition_budget(burst, existing_digest_count=24, existing_edition_count=0)
        selected = _select_edition_candidates(burst, max_editions=0)
        self.assertEqual(len(selected), 4)
        self.assertEqual(burst_rep["final_edition_count"], 4)

    def test_quiet_day_zero_floor_and_manual_override_keeps_append_updates(self):
        quiet_digests = [_make_ev(f"q{i}", to_edition=False, tier="digest_only") for i in range(8)]
        _, rep = apply_daily_edition_budget(quiet_digests, existing_digest_count=10, existing_edition_count=0)
        self.assertEqual(rep["final_edition_count"], 0)
        self.assertEqual(rep["selected_standard_count"], 0)
        self.assertEqual(rep["selected_critical_count"], 0)

        # 手動指定 max_editions=1 時，仍不得攔截 append_update
        mixed = [
            _make_ev("f1", score=72, tier="standard"),
            _make_ev("f2", score=88, tier="critical"),
            _make_ev("u1", action="append_update", tier="append_update"),
            _make_ev("u2", action="append_update", tier="append_update"),
        ]
        chosen = _select_edition_candidates(mixed, max_editions=1)
        chosen_fps = [c["fp"] for c in chosen]
        self.assertEqual(chosen_fps, ["f2", "u1", "u2"])

    def test_load_daily_content_counts_from_local_latest_json(self):
        target_dt = datetime(2026, 12, 22, 14, 0, tzinfo=TAIPEI_TZ)
        with tempfile.TemporaryDirectory() as tmp:
            feed_dir = Path(tmp) / "editions" / "26" / "12" / "22"
            feed_dir.mkdir(parents=True)
            (feed_dir / "latest.json").write_text(
                json.dumps(
                    {
                        "date": "26/12/22",
                        "editions": [{"fp": "e1"}, {"fp": "e2"}],
                        "digests": [{"fp": "d1"}, {"fp": "d2"}, {"fp": "d3"}, {"fp": "d4"}],
                    }
                ),
                encoding="utf-8",
            )
            with patch("pipeline.edition_policy.is_firestore_configured", return_value=False):
                counts = load_daily_content_counts(docs_dir=tmp, target_dt=target_dt)
        self.assertEqual(counts["edition_count"], 2)
        self.assertEqual(counts["digest_count"], 4)
        self.assertEqual(counts["source"], "local_json")

    def test_unified_gate_error_fails_closed_intl_and_never_grants_critical(self):
        intl_ev = _make_ev("intl_err", category="國際", sources=3)
        tw_dual = _make_ev("tw_dual", category="政策", sources=2)
        tw_single = _make_ev("tw_single", category="社會", sources=1)
        with patch("pipeline.triage.call_gemma_semantic_judge", side_effect=RuntimeError("503")):
            rep = verify_edition_eligibility([intl_ev, tw_dual, tw_single], client=object())

        self.assertFalse(intl_ev["to_edition"])
        self.assertTrue(tw_dual["to_edition"])
        self.assertEqual(tw_dual["edition_tier"], "standard")
        self.assertNotEqual(tw_dual["edition_tier"], "critical")
        self.assertFalse(tw_single["to_edition"])
        self.assertEqual(rep["error_count"], 1)


if __name__ == "__main__":
    unittest.main()
