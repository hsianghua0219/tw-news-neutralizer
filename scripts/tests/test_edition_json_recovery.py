"""
離線單元測試：驗證 JSON 安全修補解析與正刊編輯模型損毀 JSON 自動切換重試機制。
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

from pipeline.edition import _call_writer_json
from tools.tool_ai import parse_json_dict, parse_json_list


class EditionJsonRecoveryTests(unittest.TestCase):
    def test_parse_json_dict_repairs_trailing_comma_and_comments(self) -> None:
        raw = """{
  "title": "地方首長就職典禮舉行", // 註解
  "background": "詳見 https://example.com/a//b 說明",
  "perspectives": [
    {"actor": "市府", "points": ["強調施政延續",],},
  ],
}"""
        parsed = parse_json_dict(raw, extract_brace_fallback=True)
        self.assertEqual(parsed["title"], "地方首長就職典禮舉行")
        self.assertEqual(parsed["background"], "詳見 https://example.com/a//b 說明")
        self.assertEqual(parsed["perspectives"], [{"actor": "市府", "points": ["強調施政延續"]}])

    def test_parse_json_dict_repairs_unquoted_and_single_quoted_keys_and_control_chars(self) -> None:
        raw = (
            "{\n"
            '  "title": "地方首長就職",\n'
            "  background: \"第一段內容\n第二段內容\",\n"
            "  'notice': \"無\",\n"
            '  used_ref_ids: ["main", "supp_1"]\n'
            "}"
        )
        parsed = parse_json_dict(raw, extract_brace_fallback=True)
        self.assertEqual(parsed["title"], "地方首長就職")
        self.assertEqual(parsed["background"], "第一段內容\n第二段內容")
        self.assertEqual(parsed["notice"], "無")
        self.assertEqual(parsed["used_ref_ids"], ["main", "supp_1"])

    def test_parse_json_dict_extracts_embedded_fence_and_preserves_errors(self) -> None:
        wrapped = '以下為整理結果：\n```json\n{"title": "OK", "used_ref_ids": ["main"],}\n```\n完成。'
        self.assertEqual(parse_json_dict(wrapped, extract_brace_fallback=True)["title"], "OK")

        with self.assertRaises(ValueError):
            parse_json_dict("   ")
        with self.assertRaises(json.JSONDecodeError):
            parse_json_dict('{\n  "title": "broken\n', extract_brace_fallback=True)
        with self.assertRaises(ValueError):
            parse_json_dict('["not", "an", "object"]')

    def test_parse_json_list_repairs_trailing_comma(self) -> None:
        self.assertEqual(parse_json_list('[{"id": 1,}, {"id": 2},]'), [{"id": 1}, {"id": 2}])

    def test_call_writer_json_retries_next_model_and_accumulates_usage(self) -> None:
        bad_resp = types.SimpleNamespace(
            text='{\n  "title": "地方首長就職",\n  "background": "truncated',
            usage_metadata=types.SimpleNamespace(
                prompt_token_count=300, candidates_token_count=40, total_token_count=340
            ),
        )
        good_resp = types.SimpleNamespace(
            text='{"title": "地方首長宣誓就職", "background": "完整內文。", "perspectives": [], "notice": "", "used_ref_ids": ["main"]}',
            usage_metadata=types.SimpleNamespace(
                prompt_token_count=310, candidates_token_count=120, total_token_count=430
            ),
        )
        seen_chains: list[list[str]] = []

        def fake_fallback(client, model_chain, prompt, config, max_retries=1, primary_max_retries=None, include_global_fallback=True):
            seen_chains.append(list(model_chain))
            if len(seen_chains) == 1:
                return bad_resp, model_chain[0]
            return good_resp, model_chain[0]

        usage_out: dict[str, int] = {}
        with patch("pipeline.edition.call_with_fallback_chain", side_effect=fake_fallback):
            parsed, usage, used_model = _call_writer_json(
                client=object(),
                writer_chain=["model-a", "model-b"],
                user_prompt="prompt",
                config={},
                max_retries=1,
                primary_max_retries=1,
                usage_out=usage_out,
                fp="1225_地方首長_就職",
            )

        self.assertEqual(parsed["title"], "地方首長宣誓就職")
        self.assertEqual(used_model, "model-b")
        self.assertNotIn("model-a", seen_chains[1])
        self.assertEqual(usage["total_tokens"], 770)
        self.assertEqual(usage_out["prompt_tokens"], 610)
        self.assertEqual(usage_out["candidates_tokens"], 160)


if __name__ == "__main__":
    unittest.main()
