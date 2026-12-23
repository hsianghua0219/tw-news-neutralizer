"""
驗證提示詞與請求負載精簡最佳化及 24 小時焦點增量繼承機制：
- `pre_triage` drop-only JSON 解析與向下相容
- `Scout` existing_fps 濾除零重疊導讀並改用短代號 `E*`/`D*` 反查
- `Editor` 依模式拆分 system prompt 並省略 URL / fp / category / tag / prev_fp
- `verify_edition_eligibility` 純 append_update 走輕量台灣關聯閘門、省略冗餘數值欄位
- `judge_cluster_pairs_batch` 省略 fp 且不強制要求 reason
- `summary_24h` 同日增量繼承（無新條目 0 次呼叫、unchanged=true 保留原稿、有進展單次微調）
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch
from zoneinfo import ZoneInfo

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from pipeline.edition import (
    _format_append_update_prompt,
    _format_event_for_writer,
    _select_editor_system_prompt,
)
from pipeline.summary_24h import format_news_items_for_prompt, run_summary_24h_pipeline
from pipeline.triage import (
    _TAIWAN_GATE_SYSTEM_INSTRUCTION,
    _format_existing_fps_for_prompt,
    _parse_pre_triage_decisions,
    judge_cluster_pairs_batch,
    verify_edition_eligibility,
)

TAIPEI_TZ = ZoneInfo("Asia/Taipei")


class PromptOptimizationsTests(unittest.TestCase):
    def test_pre_triage_drop_only_and_legacy_formats(self) -> None:
        self.assertEqual(_parse_pre_triage_decisions({"drop": ["02", "7"]}), {"2": 0, "7": 0})
        self.assertEqual(_parse_pre_triage_decisions({"drop": []}), {})
        self.assertEqual(_parse_pre_triage_decisions([{"id": "01", "scout": 1}, {"id": "02", "scout": 0}]), {"1": 1, "2": 0})

    def test_scout_existing_fps_prunes_unrelated_digests_and_uses_short_aliases(self) -> None:
        existing = [
            "1223_軍購預算_1500億",
            "1223_電價審議_調漲",
            "1223_無關貓咪_走失",
        ]
        meta = {
            "1223_軍購預算_1500億": {"content_type": "edition", "title": "政院提軍購特別預算1500億元"},
            "1223_電價審議_調漲": {"content_type": "digest", "title": "電價審議會討論明年電價調漲方案"},
            "1223_無關貓咪_走失": {"content_type": "digest", "title": "某地社區貓咪走失引發關注"},
        }
        batch = [{"title": "電價審議會明日開會 關注明年電價調漲"}]
        lines, alias_map = _format_existing_fps_for_prompt(existing, meta, batch_items=batch)

        self.assertIn("E1", alias_map)
        self.assertEqual(alias_map["E1"], "1223_軍購預算_1500億")
        self.assertIn("D1", alias_map)
        self.assertEqual(alias_map["D1"], "1223_電價審議_調漲")
        # 零重疊的舊導讀不送入 Scout
        self.assertNotIn("1223_無關貓咪_走失", alias_map.values())
        self.assertTrue(all(not line.startswith("1223_") for line in lines))

    def test_editor_prompt_split_and_payload_strips_unused_fields(self) -> None:
        editor_md = (Path(SCRIPTS_DIR).parent / "prompts" / "editor.md").read_text(encoding="utf-8")
        std_sys = _select_editor_system_prompt(editor_md, "standard")
        app_sys = _select_editor_system_prompt(editor_md, "append_update")
        self.assertIn("TASK (STANDARD", std_sys)
        self.assertNotIn("APPEND_UPDATE", std_sys)
        self.assertIn("TASK (APPEND_UPDATE", app_sys)
        self.assertNotIn("TASK (STANDARD", app_sys)

        ev = {
            "fp": "1223_秘密指紋_999",
            "category": "政策",
            "tag": "預算",
            "title": "軍購預算送審",
            "digest": "重複的摘要文字",
            "primary": {
                "source": "中央社",
                "title": "政院送出軍購預算",
                "summary": "主來源已經有完整摘要",
                "url": "https://example.com/secret-long-url",
            },
            "supplemental_refs": [],
        }
        prompt = _format_event_for_writer(ev, [("supp_1", {"source": "公視", "title": "朝野回應", "summary": "各方意見", "url": "https://example.com/supp-url"})])
        self.assertNotIn("https://example.com", prompt)
        self.assertNotIn("1223_秘密指紋_999", prompt)
        self.assertNotIn("上游分類", prompt)
        self.assertNotIn("上游標籤", prompt)
        self.assertNotIn("重複的摘要文字", prompt)

        app_prompt = _format_append_update_prompt(
            {"fp": "1223_秘密指紋_999", "progress_summary": "最新進展"},
            {"title": "既有正刊", "background": "舊背景"},
            [("supp_1", {"source": "公視", "title": "最新回應", "summary": "內文", "url": "https://example.com/new"})],
        )
        self.assertNotIn("https://example.com", app_prompt)
        self.assertNotIn("1223_秘密指紋_999", app_prompt)

    def test_edition_gate_append_only_uses_light_prompt_and_strips_deterministic_fields(self) -> None:
        ev = {
            "fp": "1223_舊刊_後續",
            "event_action": "append_update",
            "to_edition": True,
            "category": "政策",
            "title": "政院說明電價補貼方案",
            "digest": "行政院補充說明補貼細節",
            "primary": {"title": "政院說明電價補貼方案", "summary": "行政院補充說明補貼細節"},
            "taiwan_link": "政院補貼",
            "google_hot_rank": 3,
        }
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = {
                "data": {"results": [{"idx": 0, "taiwan_relevant": True}]},
                "text": "",
                "model": "gemma-4-26b-a4b-it",
                "usage": {"prompt_tokens": 50, "candidates_tokens": 10, "total_tokens": 60},
            }
            rep = verify_edition_eligibility([ev], client=object())

        self.assertEqual(rep["passed_append_count"], 1)
        call_kwargs = mock_judge.call_args.kwargs
        self.assertEqual(call_kwargs["system_instruction"], _TAIWAN_GATE_SYSTEM_INSTRUCTION)
        self.assertNotIn("獨立來源:", call_kwargs["prompt"])
        self.assertNotIn("熱榜:", call_kwargs["prompt"])
        self.assertNotIn("上游關聯:", call_kwargs["prompt"])

    def test_dedup_batch_prompt_omits_fp_and_accepts_no_reason(self) -> None:
        rec_a = {"fp": "1223_事件甲_111", "category": "社會", "title": "甲標題", "digest": "甲摘要"}
        rec_b = {"fp": "1223_事件乙_222", "category": "社會", "title": "乙標題", "digest": "乙摘要"}
        with patch("pipeline.triage.call_gemma_semantic_judge") as mock_judge:
            mock_judge.return_value = {
                "data": {"results": [{"idx": 0, "decision": "merge", "keep_primary": "A"}]},
                "text": "",
                "model": "gemma-4-26b-a4b-it",
                "usage": {"prompt_tokens": 40, "candidates_tokens": 10, "total_tokens": 50},
            }
            out = judge_cluster_pairs_batch([(rec_a, rec_b)], client=object())

        sent_prompt = mock_judge.call_args.kwargs["prompt"]
        self.assertNotIn("1223_事件甲_111", sent_prompt)
        self.assertNotIn("1223_事件乙_222", sent_prompt)
        self.assertEqual(out["verdicts"][0]["decision"], "merge")
        self.assertEqual(out["verdicts"][0]["keep_primary"], "A")

    def test_summary_24h_format_and_incremental_modes(self) -> None:
        formatted = format_news_items_for_prompt([
            {"title": "今日焦點", "source": "中央社", "pub_date_taipei": "2026-12-23 09:30", "description": "內文說明"}
        ])
        self.assertNotIn("2026-12-23", formatted)
        self.assertNotIn("中央社", formatted)
        self.assertIn("(09:30)", formatted)

        prev = {
            "updated_at": "2026-12-23T08:00:00+08:00",
            "window_label": "2026年12月23日 重點摘要",
            "lead_summary": "早上既有導讀",
            "highlights": [{"category": "政策", "text": "既有要點"}],
            "full_sections": [],
        }
        target_dt = datetime(2026, 12, 23, 10, 0, tzinfo=TAIPEI_TZ)

        # 1. 無任何新增條目 -> 0 次模型呼叫直接沿用
        with patch("pipeline.summary_24h.fetch_bing_news_queries", return_value=[]), \
             patch("tools.tool_ai.call_with_fallback_chain") as mock_call:
            res_idle = run_summary_24h_pipeline(
                dry_run=True,
                client=object(),
                target_dt=target_dt,
                prev_summary=prev,
            )
        self.assertEqual(res_idle["lead_summary"], "早上既有導讀")
        mock_call.assert_not_called()

        # 2. 有新報導但模型回 unchanged=true -> 僅 1 次輕量呼叫且保留前稿
        delta_items = [{"title": "舊事重複", "source": "公視", "url": "https://example.com/a", "pub_date_taipei": "2026-12-23 09:15", "description": "無實質改變"}]
        usage_unch: dict[str, int] = {}
        resp_unch = types.SimpleNamespace(
            text='{"unchanged":true}',
            usage_metadata=types.SimpleNamespace(prompt_token_count=200, candidates_token_count=5, total_token_count=205),
        )
        with patch("pipeline.summary_24h.fetch_bing_news_queries", return_value=delta_items), \
             patch("tools.tool_ai.build_json_generation_config", return_value={}), \
             patch("tools.tool_ai.call_with_fallback_chain", return_value=(resp_unch, "gemma-a")) as mock_call:
            res_unch = run_summary_24h_pipeline(
                dry_run=True,
                client=object(),
                target_dt=target_dt,
                prev_summary=prev,
                usage_out=usage_unch,
            )
        self.assertEqual(mock_call.call_count, 1)
        self.assertEqual(res_unch["lead_summary"], "早上既有導讀")
        self.assertEqual(usage_unch["total_tokens"], 205)

        # 3. 有實質新進展 -> 單次增量微調更新
        usage_upd: dict[str, int] = {}
        resp_upd = types.SimpleNamespace(
            text='{"unchanged":false,"lead_summary":"更新後導讀","highlights":[{"category":"民生","text":"新要點"}],"full_sections":[]}',
            usage_metadata=types.SimpleNamespace(prompt_token_count=260, candidates_token_count=60, total_token_count=320),
        )
        with patch("pipeline.summary_24h.fetch_bing_news_queries", return_value=delta_items), \
             patch("tools.tool_ai.build_json_generation_config", return_value={}), \
             patch("tools.tool_ai.call_with_fallback_chain", return_value=(resp_upd, "gemma-a")):
            res_upd = run_summary_24h_pipeline(
                dry_run=True,
                client=object(),
                target_dt=target_dt,
                prev_summary=prev,
                usage_out=usage_upd,
            )
        self.assertEqual(res_upd["lead_summary"], "更新後導讀")
        self.assertEqual(res_upd["window_label"], "2026年12月23日 重點摘要")
        self.assertEqual(usage_upd["total_tokens"], 320)


if __name__ == "__main__":
    unittest.main()
