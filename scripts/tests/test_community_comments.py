"""社群熱門留言（YouTube yt-dlp / PTT 推文）前百字切片、AI 純 ID 篩選與歸檔保留單元測試。"""
from __future__ import annotations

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
    _errors_mod.APIError = type("APIError", (Exception,), {})
    _genai_mod.errors = _errors_mod
    _genai_mod.types = _types_mod
    _google_pkg.genai = _genai_mod
    sys.modules.setdefault("google", _google_pkg)
    sys.modules.setdefault("google.genai", _genai_mod)
    sys.modules.setdefault("google.genai.errors", _errors_mod)
    sys.modules.setdefault("google.genai.types", _types_mod)

from pipeline.branch_sync import merge_edition_payloads
from tools.tool_comments import (
    MAX_COMMENT_SNIPPET_CHARS,
    build_comment_registry,
    filter_comments_with_ai,
    is_safe_ptt_url,
    is_safe_youtube_url,
    parse_ptt_push_comments,
    parse_ptt_search_results,
    sanitize_community_comments,
    slice_comment_excerpt,
)
from tools.tool_config import get_prompt_file


class CommunityCommentsTest(unittest.TestCase):
    def test_slice_comment_excerpt_exact_100_chars(self) -> None:
        short_text = "這項政策確實有助於改善通勤族的轉乘便利性。"
        excerpt, trunc = slice_comment_excerpt(short_text)
        self.assertEqual(excerpt, short_text)
        self.assertFalse(trunc)

        long_text = "甲" * 100 + "乙" * 35
        excerpt2, trunc2 = slice_comment_excerpt(long_text)
        self.assertEqual(len(excerpt2), MAX_COMMENT_SNIPPET_CHARS)
        self.assertEqual(excerpt2, "甲" * 100)
        self.assertTrue(trunc2)
        self.assertNotIn("乙", excerpt2)

    def test_url_allowlist_validation(self) -> None:
        self.assertTrue(is_safe_youtube_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ&lc=Ugx123"))
        self.assertTrue(is_safe_youtube_url("https://youtu.be/dQw4w9WgXcQ"))
        self.assertFalse(is_safe_youtube_url("http://www.youtube.com/watch?v=dQw4w9WgXcQ"))
        self.assertFalse(is_safe_youtube_url("https://youtube.com.evil.example/watch?v=abc"))
        self.assertFalse(is_safe_youtube_url("javascript:alert(1)"))

        self.assertTrue(is_safe_ptt_url("https://www.ptt.cc/bbs/Gossiping/M.1700000001.A.123.html"))
        self.assertFalse(is_safe_ptt_url("http://www.ptt.cc/bbs/Gossiping/M.1700000001.A.123.html"))
        self.assertFalse(is_safe_ptt_url("https://www.ptt.cc/about.html"))
        self.assertFalse(is_safe_ptt_url("https://evil-ptt.cc/bbs/Gossiping/M.1700000001.A.123.html"))

    def test_ptt_search_and_push_parsing(self) -> None:
        search_html = """
        <div class="r-ent">
          <div class="nrec"><span class="hl f1">爆</span></div>
          <div class="title"><a href="/bbs/Gossiping/M.1735000001.A.ABC.html">[新聞] 高鐵新線環評初審通過</a></div>
        </div>
        <div class="r-ent">
          <div class="nrec"><span class="hl f0">XX</span></div>
          <div class="title"><a href="/bbs/Gossiping/M.1735000002.A.DEF.html">[新聞] 爭議爆噓測試文</a></div>
        </div>
        <div class="r-ent">
          <div class="nrec"><span class="hl f3">25</span></div>
          <div class="title"><a href="/bbs/Gossiping/M.1735000003.A.GHI.html">Re: [新聞] 高鐵新線環評初審通過</a></div>
        </div>
        """
        posts = parse_ptt_search_results(search_html, board="Gossiping")
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["nrec"], 100)

        long_tail = "後續未經AI審查的敏感段落內容" * 4
        post_html = f"""
        <div class="push"><span class="push-tag">推 </span><span class="push-userid">alice</span><span class="push-content">: 推</span></div>
        <div class="push"><span class="push-tag">噓 </span><span class="push-userid">troll</span><span class="push-content">: 無意義謾罵內容測試長一點</span></div>
        <div class="push"><span class="push-tag">推 </span><span class="push-userid">bob</span><span class="push-content">: 希望施工期間也能同步強化轉乘接駁巴士的班距與標示資訊，</span></div>
        <div class="push"><span class="push-tag">→ </span><span class="push-userid">bob</span><span class="push-content">: 這樣通勤族在過渡期才不會受到過大影響。{long_tail}</span></div>
        """
        pushes = parse_ptt_push_comments(
            post_html,
            post_url=posts[0]["url"],
            post_title=posts[0]["title"],
            board="Gossiping",
        )
        self.assertEqual(len(pushes), 1)
        self.assertEqual(pushes[0]["author"], "bob")
        self.assertTrue(pushes[0]["truncated"])
        self.assertEqual(len(pushes[0]["excerpt"]), MAX_COMMENT_SNIPPET_CHARS)
        self.assertIn("希望施工期間", pushes[0]["excerpt"])
        self.assertNotIn("後續未經AI審查", pushes[0]["excerpt"][-6:])

    def test_filter_comments_id_only_ignores_ai_rewrite_and_invalid_ids(self) -> None:
        raw_candidates = [
            {
                "platform": "youtube",
                "source_label": "YouTube · 公視",
                "author": "@citizen_tw",
                "excerpt": "新制度上路後建議公布配套時程表，讓地方政府與民眾都能提早因應。",
                "truncated": False,
                "url": "https://www.youtube.com/watch?v=abc123456&lc=c1",
                "title": "新聞報導",
                "likes": 42,
            },
            {
                "platform": "ptt",
                "source_label": "PTT Gossiping",
                "excerpt": "想賺大錢快點我主頁加群組領飆股名單！",
                "truncated": False,
                "url": "https://www.ptt.cc/bbs/Gossiping/M.1735000001.A.ABC.html",
                "title": "新聞討論",
                "likes": 12,
            },
            {
                "platform": "ptt",
                "source_label": "PTT Stock",
                "excerpt": "其實財報與預算明細都有公開在網站上，可以先核對資本支出變化再來討論實際影響。",
                "truncated": True,
                "url": "https://www.ptt.cc/bbs/Stock/M.1735000009.A.XYZ.html",
                "title": "政策影響",
                "likes": 30,
            },
        ]

        captured_prompt: dict[str, str] = {}

        def fake_judge(**kwargs):
            captured_prompt["prompt"] = kwargs["prompt"]
            # 模擬 AI 夾帶改寫文字與無效 ID；後端必須完全忽略改寫文字與未知 ID
            return {
                "text": "{}",
                "data": {
                    "kept_ids": ["YT1", "PTT999", "INVALID", "PTT2", "YT1"],
                    "rewritten": "不應被採用的改寫內容",
                },
                "model": "gemma-4-26b-a4b-it",
                "usage": {"prompt_tokens": 120, "candidates_tokens": 12, "total_tokens": 132},
            }

        with patch("tools.tool_comments.call_gemma_semantic_judge", side_effect=fake_judge):
            kept, usage = filter_comments_with_ai(
                {"title": "新政策預算案審議", "digest": "立法院審議交通預算案。"},
                raw_candidates,
                prompt_file=get_prompt_file("comment_filter"),
            )

        self.assertEqual([c["id"] for c in kept], ["YT1", "PTT2"])
        self.assertEqual(kept[0]["author"], "@citizen_tw")
        self.assertEqual(kept[0]["excerpt"], raw_candidates[0]["excerpt"])
        self.assertEqual(kept[1]["excerpt"], raw_candidates[2]["excerpt"])
        self.assertTrue(kept[1]["truncated"])
        self.assertEqual(usage["total_tokens"], 132)
        self.assertIn("[YT1]", captured_prompt["prompt"])
        self.assertIn("[PTT2]", captured_prompt["prompt"])
        self.assertNotIn("@citizen_tw", captured_prompt["prompt"])

    def test_sanitize_and_archive_merge_preserve_comments_without_full_text(self) -> None:
        raw = [
            {
                "id": "YT1",
                "platform": "youtube",
                "source_label": "YouTube",
                "author": "@news_reader：",
                "excerpt": "A" * 130,
                "full_text": "SECRET_UNFILTERED_TAIL",
                "truncated": False,
                "url": "https://www.youtube.com/watch?v=validId123&lc=c9",
                "title": "新聞影片",
                "likes": 15,
            },
            {
                "id": "BAD1",
                "platform": "ptt",
                "source_label": "PTT",
                "excerpt": "壞連結",
                "url": "https://evil.example/bbs/Gossiping/M.1.A.1.html",
            },
        ]
        cleaned = sanitize_community_comments(raw)
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(cleaned[0]["author"], "@news_reader")
        self.assertEqual(len(cleaned[0]["excerpt"]), MAX_COMMENT_SNIPPET_CHARS)
        self.assertTrue(cleaned[0]["truncated"])
        self.assertNotIn("full_text", cleaned[0])

        merged = merge_edition_payloads(
            {},
            {
                "date": "26/12/24",
                "updated_at": "2026-12-24T19:00:00+08:00",
                "editions": [
                    {
                        "fp": "test_fp_comments",
                        "content_type": "edition",
                        "title": "測試正刊標題",
                        "category": "政策",
                        "published_at": "2026-12-24T18:00:00+08:00",
                        "background": "測試內文。",
                        "community_comments": raw,
                    }
                ],
            },
            yymmdd="26/12/24",
        )
        archived_comments = merged["editions"][0]["community_comments"]
        self.assertEqual(len(archived_comments), 1)
        self.assertEqual(archived_comments[0]["author"], "@news_reader")
        self.assertEqual(len(archived_comments[0]["excerpt"]), MAX_COMMENT_SNIPPET_CHARS)
        self.assertTrue(archived_comments[0]["truncated"])
        self.assertNotIn("full_text", archived_comments[0])

    def test_build_comment_registry_rejects_unsafe_sources(self) -> None:
        reg, ids = build_comment_registry([
            {
                "platform": "twitter",
                "excerpt": "不支援的平台",
                "url": "https://x.com/test/status/1",
            },
            {
                "platform": "youtube",
                "excerpt": "安全連結範例留言內容",
                "url": "https://www.youtube.com/watch?v=safeVid1234",
            },
        ])
        self.assertEqual(ids, ["YT1"])
        self.assertIn("YT1", reg)


if __name__ == "__main__":
    unittest.main()
