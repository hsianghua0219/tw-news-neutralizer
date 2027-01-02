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
    DEFAULT_DCARD_BOARDS,
    DEFAULT_FOLLOWUP_MIN_HEAT,
    DEFAULT_MAX_KEPT_COMMENTS,
    DEFAULT_MAX_TOTAL_CANDIDATES,
    DEFAULT_MAX_TOTAL_CANDIDATE_CHARS,
    DEFAULT_PTT_BOARDS,
    MAX_COMMENT_SNIPPET_CHARS,
    _DCARD_CATEGORY_BOARDS,
    _PTT_CATEGORY_BOARDS,
    _build_dcard_search_queries,
    _build_forum_search_queries,
    _build_match_terms,
    _build_youtube_search_queries,
    _comment_dedup_key,
    _compute_comment_recency_bonus,
    _extract_event_keywords,
    _filter_comments_by_recency,
    _format_comment_filter_prompt,
    _parse_comment_timestamp,
    _parse_youtube_like_count,
    _prioritize_boards_by_category,
    _run_yt_dlp_json,
    _select_balanced_candidates,
    build_comment_registry,
    collect_and_filter_community_comments,
    dedupe_comments_against,
    dedupe_comments_by_author,
    extract_dcard_post_refs_from_text,
    fetch_dcard_hot_comments,
    fetch_plurk_hot_comments,
    fetch_ptt_hot_comments,
    fetch_threads_hot_comments,
    fetch_youtube_hot_comments,
    filter_comments_with_ai,
    filter_followup_hot_comments,
    get_community_comments_config,
    is_safe_bahamut_url,
    is_safe_dcard_cited_news_url,
    is_safe_dcard_url,
    is_safe_plurk_url,
    is_safe_ptt_url,
    is_safe_threads_url,
    is_safe_youtube_url,
    parse_bahamut_comments,
    parse_bahamut_search_results,
    parse_dcard_bing_news_rss,
    parse_dcard_comments_json,
    parse_plurk_search_results,
    parse_ptt_push_comments,
    parse_ptt_search_results,
    parse_threads_official_results,
    parse_threads_third_party_results,
    parse_youtube_innertube_comments,
    parse_youtube_search_html,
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

    def test_plurk_and_bahamut_url_validation_and_parsing(self) -> None:
        self.assertTrue(is_safe_plurk_url("https://www.plurk.com/p/3jjsv7t105"))
        self.assertFalse(is_safe_plurk_url("http://www.plurk.com/p/3jjsv7t105"))
        self.assertFalse(is_safe_plurk_url("https://www.plurk.com/user123"))
        self.assertFalse(is_safe_plurk_url("https://evil.example/p/3jjsv7t105"))

        self.assertTrue(is_safe_bahamut_url("https://forum.gamer.com.tw/C.php?bsn=60561&snA=24000"))
        self.assertFalse(is_safe_bahamut_url("http://forum.gamer.com.tw/C.php?bsn=60561&snA=24000"))
        self.assertFalse(is_safe_bahamut_url("https://forum.gamer.com.tw/B.php?bsn=60561"))
        self.assertFalse(is_safe_bahamut_url("https://evil.example/C.php?bsn=60561&snA=24000"))

        plurk_payload = {
            "users": {
                "1": {"nick_name": "civic_tw", "display_name": "關心公共事務"},
                "2": {"nick_name": "anonymous", "display_name": "ಠ_ಠ"},
            },
            "plurks": [
                {
                    "plurk_id": 359832714833237,
                    "owner_id": 1,
                    "porn": False,
                    "content_raw": "高鐵增班時段對通勤族很有幫助，希望後續能配合接駁車時刻表。[emo16] https://example.com/news",
                    "favorite_count": 8,
                    "replurkers_count": 5,
                    "response_count": 6,
                },
                {
                    "plurk_id": 359832714833238,
                    "owner_id": 1,
                    "porn": False,
                    "content_raw": "https://example.com/only-link",
                    "favorite_count": 100,
                },
                {
                    "plurk_id": 359832714833239,
                    "owner_id": 2,
                    "porn": True,
                    "content_raw": "高鐵相關但不應收錄的成人標記內容",
                    "favorite_count": 50,
                },
            ],
        }
        plurk_items = parse_plurk_search_results(plurk_payload, keywords=["高鐵"], max_items=5)
        self.assertEqual(len(plurk_items), 1)
        self.assertEqual(plurk_items[0]["platform"], "plurk")
        self.assertEqual(plurk_items[0]["author"], "關心公共事務")
        self.assertTrue(plurk_items[0]["url"].startswith("https://www.plurk.com/p/"))
        self.assertNotIn("https://example.com", plurk_items[0]["excerpt"])
        self.assertNotIn("[emo16]", plurk_items[0]["excerpt"])

        baha_search = """
        <h2 class="search-result_title">
          <a target="_blank" href="https://forum.gamer.com.tw/C.php?bsn=60561&amp;snA=27056">【閒聊】高鐵通勤成本與薪資考量討論</a>
        </h2>
        """
        baha_posts = parse_bahamut_search_results(baha_search, bsn=60561)
        self.assertEqual(len(baha_posts), 1)
        self.assertEqual(baha_posts[0]["board_label"], "職場")

        baha_thread = """
        <a class="reply-content__user" href="//home.gamer.com.tw/u1">普通網友</a>
        <article class="reply-content__article c-article"><span class="comment_content">一般回覆但長度足夠討論薪資與通勤成本問題。</span></article>
        <a class="reply-content__user" href="//home.gamer.com.tw/u2">熱門留言者</a>
        <article class="reply-content__article c-article"><span class="comment_hot-tag">HOT</span><span class="comment_content">若定期票補助能涵蓋跨區接駁轉乘，對上班族實質減壓很有感。</span></article>
        """
        baha_comments = parse_bahamut_comments(
            baha_thread,
            post_url=baha_posts[0]["url"],
            post_title=baha_posts[0]["title"],
            board_label="職場",
            max_per_post=5,
        )
        self.assertEqual(len(baha_comments), 2)
        self.assertEqual(baha_comments[0]["platform"], "bahamut")
        self.assertEqual(baha_comments[0]["author"], "熱門留言者")
        self.assertFalse(baha_comments[0]["excerpt"].startswith("HOT"))

        # 兒少保護警示頁一律略過
        self.assertEqual(parse_bahamut_search_results("<title>兒少保護警示 - 巴哈姆特</title>", bsn=60076), [])

    def test_single_source_backfill_and_five_total_cap(self) -> None:
        self.assertEqual(DEFAULT_MAX_TOTAL_CANDIDATES, 0)
        self.assertEqual(DEFAULT_MAX_KEPT_COMMENTS, 0)
        self.assertEqual(DEFAULT_MAX_TOTAL_CANDIDATE_CHARS, 900)
        only_plurk = [
            {
                "platform": "plurk",
                "source_label": "Plurk 噗浪",
                "excerpt": f"第 {i} 則與政策相關的實質社群討論內容。",
                "url": f"https://www.plurk.com/p/abc{i}",
                "likes": 10 - i,
            }
            for i in range(1, 8)
        ]
        single_selected = _select_balanced_candidates([[], [], only_plurk, []], max_total=5)
        self.assertEqual(len(single_selected), 5)
        self.assertTrue(all(x["platform"] == "plurk" for x in single_selected))

        yt_items = [{"platform": "youtube", "excerpt": f"YT {i}", "url": f"https://www.youtube.com/watch?v=vid{i}0000"} for i in range(4)]
        ptt_items = [{"platform": "ptt", "excerpt": f"PTT {i}", "url": f"https://www.ptt.cc/bbs/Gossiping/M.1.{i}.A.html"} for i in range(4)]
        bh_items = [{"platform": "bahamut", "excerpt": f"BH {i}", "url": f"https://forum.gamer.com.tw/C.php?bsn=60561&snA={i}"} for i in range(4)]
        multi_selected = _select_balanced_candidates([yt_items, ptt_items, [], bh_items], max_total=5)
        self.assertEqual(len(multi_selected), 5)
        self.assertEqual([x["platform"] for x in multi_selected], ["youtube", "ptt", "bahamut", "youtube", "ptt"])

        captured: dict[str, str] = {}

        def fake_judge(**kwargs):
            captured["prompt"] = kwargs["prompt"]
            return {
                "text": "{}",
                "data": {"kept_ids": ["PLK1", "PLK2", "PLK3", "PLK4", "PLK5"]},
                "model": "gemma-4-26b-a4b-it",
                "usage": {"prompt_tokens": 100, "candidates_tokens": 10, "total_tokens": 110},
            }

        with patch("tools.tool_comments.fetch_youtube_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_ptt_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_plurk_hot_comments", return_value=only_plurk), \
             patch("tools.tool_comments.fetch_bahamut_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_dcard_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_threads_hot_comments", return_value=[]), \
             patch("tools.tool_comments.call_gemma_semantic_judge", side_effect=fake_judge):
            kept, _ = collect_and_filter_community_comments(
                {"title": "通勤補助方案討論", "digest": "政府評估擴大通勤補助。"},
                config_override={
                    "enabled": True,
                    "youtube_enabled": True,
                    "ptt_enabled": True,
                    "plurk_enabled": True,
                    "bahamut_enabled": True,
                    "max_candidates_per_platform": 5,
                    "max_total_candidates": 5,
                    "max_kept_comments": 5,
                },
            )
        self.assertEqual([c["id"] for c in kept], ["PLK1", "PLK2", "PLK3", "PLK4", "PLK5"])
        self.assertIn("[PLK5]", captured["prompt"])
        self.assertNotIn("[PLK6]", captured["prompt"])

    def test_youtube_queries_live_skip_innertube_and_fallback(self) -> None:
        queries = _build_youtube_search_queries({
            "tag": "電價審議",
            "title": "立法院三讀通過電價審議條例修正草案",
            "search_keywords": ["電價審議條例", "立法院"],
        })
        self.assertTrue(queries)
        self.assertEqual(queries[0], "電價審議條例 立法院")

        self.assertEqual(_parse_youtube_like_count("1.2萬"), 12000)
        self.assertEqual(_parse_youtube_like_count("3.5K"), 3500)
        self.assertEqual(_parse_youtube_like_count("42"), 42)

        sample_search_html = """
        <script>var ytInitialData = {"contents":{"a":[{"videoRenderer":{"videoId":"liveVid1234","title":{"runs":[{"text":"🔴12/28【LIVE】24小時新聞直播"}]},"ownerText":{"runs":[{"text":"TVBS"}]},"badges":[{"metadataBadgeRenderer":{"label":"LIVE"}}]}},{"videoRenderer":{"videoId":"realVid5678","title":{"runs":[{"text":"電價審議條例三讀通過 朝野回應"}]},"ownerText":{"runs":[{"text":"公視新聞網"}]},"badges":[]}}]}};</script>
        """
        vids = parse_youtube_search_html(sample_search_html)
        self.assertEqual(len(vids), 1)
        self.assertEqual(vids[0]["id"], "realVid5678")
        self.assertEqual(vids[0]["channel"], "公視新聞網")

        innertube_payload = {
            "frameworkUpdates": {
                "entityBatchUpdate": {
                    "mutations": [
                        {
                            "payload": {
                                "commentEntityPayload": {
                                    "properties": {
                                        "commentId": "UgxTop01",
                                        "content": {"content": "希望能公開審議會議紀錄與成本試算公式，讓大眾更清楚調整依據。" + "延" * 80},
                                    },
                                    "author": {"displayName": "@taiwan_viewer"},
                                    "toolbar": {"likeCountNotliked": "1.2萬"},
                                }
                            }
                        },
                        {
                            "payload": {
                                "commentEntityPayload": {
                                    "properties": {
                                        "commentId": "UgxTop01.Reply01",
                                        "content": {"content": "這是一則回覆留言不應該被抓成頂層留言"},
                                    },
                                    "author": {"displayName": "@reply_user"},
                                    "toolbar": {"likeCountNotliked": "999"},
                                }
                            }
                        },
                    ]
                }
            }
        }
        parsed = parse_youtube_innertube_comments(
            innertube_payload,
            video_id="realVid5678",
            video_url="https://www.youtube.com/watch?v=realVid5678",
            video_title="電價審議條例三讀通過",
            channel="公視新聞網",
        )
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0]["author"], "@taiwan_viewer")
        self.assertEqual(parsed[0]["likes"], 12000)
        self.assertTrue(parsed[0]["truncated"])
        self.assertEqual(len(parsed[0]["excerpt"]), MAX_COMMENT_SNIPPET_CHARS)
        self.assertIn("lc=UgxTop01", parsed[0]["url"])

        # 驗證 yt-dlp CLI 參數（含 --ignore-no-formats-error，且 ytsearch 不加 --no-playlist）
        captured_cmds: list[list[str]] = []

        def fake_run(cmd, **kwargs):
            captured_cmds.append(list(cmd))
            return types.SimpleNamespace(returncode=0, stdout='{"entries": []}', stderr="")

        with patch("tools.tool_comments.shutil.which", side_effect=lambda name: "/usr/bin/yt-dlp" if name == "yt-dlp" else None), \
             patch("tools.tool_comments.subprocess.run", side_effect=fake_run):
            _run_yt_dlp_json(["--flat-playlist", "ytsearch4:電價審議"])
        self.assertTrue(captured_cmds)
        self.assertIn("--ignore-no-formats-error", captured_cmds[0])
        self.assertNotIn("--no-playlist", captured_cmds[0])

        # 驗證 yt-dlp 失敗時自動降級走 InnerTube 備援
        with patch("tools.tool_comments._run_yt_dlp_json", return_value=None), \
             patch("tools.tool_comments._fetch_youtube_html", return_value=sample_search_html), \
             patch("tools.tool_comments._fetch_youtube_comments_via_innertube", return_value=parsed):
            fallback_items = fetch_youtube_hot_comments(
                {"tag": "電價審議", "title": "電價審議條例三讀通過", "search_keywords": ["電價審議"]},
                max_videos=1,
                max_comments=3,
            )
        self.assertEqual(len(fallback_items), 1)
        self.assertEqual(fallback_items[0]["author"], "@taiwan_viewer")

    def test_dcard_url_parsing_likecount_sort_and_news_fallback(self) -> None:
        import base64

        self.assertTrue(is_safe_dcard_url("https://www.dcard.tw/f/tech_job/p/256123456"))
        self.assertTrue(is_safe_dcard_url("https://dcard.tw/f/stock/p/256123456#b3"))
        self.assertFalse(is_safe_dcard_url("http://www.dcard.tw/f/stock/p/256123456"))
        self.assertFalse(is_safe_dcard_url("https://dcard.docomo.ne.jp/f/stock/p/256123456"))
        self.assertFalse(is_safe_dcard_url("https://www.dcard.tw/about"))

        self.assertTrue(is_safe_dcard_cited_news_url("https://udn.com/news/story/12345/99999"))
        self.assertFalse(is_safe_dcard_cited_news_url("https://127.0.0.1/news"))
        self.assertFalse(is_safe_dcard_cited_news_url("https://www.bing.com/news/apiclick.aspx?url=foo"))
        self.assertFalse(is_safe_dcard_cited_news_url("https://dcard.docomo.ne.jp/st/member"))

        # 驗證 Bing redirect base64 u=a1... 解碼並擷取 Dcard 文章 ID
        encoded_dcard = base64.urlsafe_b64encode(b"https://www.dcard.tw/f/stock/p/258999111").decode().rstrip("=")
        refs = extract_dcard_post_refs_from_text(f'<a href="https://www.bing.com/ck/a?u=a1{encoded_dcard}&ntb=1">link</a>')
        self.assertEqual(len(refs), 1)
        self.assertEqual(refs[0]["id"], "258999111")
        self.assertEqual(refs[0]["forum"], "stock")

        # 驗證 Dcard 留言依 likeCount 降冪排序、略過隱藏留言與截斷百字
        raw_comments = [
            {"content": "低讚但長度足夠的普通留言內容測試。", "likeCount": 5, "floor": 1, "school": "輔大"},
            {"content": "被隱藏的留言不應該出現。", "likeCount": 999, "floor": 2, "hidden": True},
            {"content": "高讚熱門觀點：長期投資還是建議分散配置並留意資金控管。" + "補" * 90, "likeCount": 128, "floor": 7, "personaUid": "tw_investor"},
            {"content": "中讚觀點：期待公司進一步說明資本支出與海外廠進度。", "likeCount": 42, "floor": 3, "school": "臺大"},
        ]
        parsed = parse_dcard_comments_json(
            raw_comments,
            post_id="258999111",
            forum="stock",
            post_title="台積電投資討論",
            max_per_post=5,
        )
        self.assertEqual(len(parsed), 3)
        self.assertEqual([c["likes"] for c in parsed], [128, 42, 5])
        self.assertEqual(parsed[0]["author"], "@tw_investor")
        self.assertTrue(parsed[0]["truncated"])
        self.assertEqual(len(parsed[0]["excerpt"]), MAX_COMMENT_SNIPPET_CHARS)
        self.assertTrue(parsed[0]["url"].endswith("#b7"))

        # 驗證 Bing News RSS 轉引 Dcard 片段解析與安全歸檔
        rss_xml = """
        <rss><channel>
          <item>
            <title>台積電分紅開獎！Dcard 網友分享經驗</title>
            <link>https://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3A%2F%2Fudn.com%2Fnews%2Fstory%2F1%2F2</link>
            <description>多名卡友在Dcard討論表示，實際領取金額仍視考績與年資而定，整體制度透明度受到肯定。</description>
          </item>
          <item>
            <title>完全無關的氣象報導</title>
            <link>https://udn.com/news/story/3/4</link>
            <description>週末東北季風增強北部轉涼。</description>
          </item>
        </channel></rss>
        """
        news_rows = parse_dcard_bing_news_rss(rss_xml, keywords=["台積電"], tag="台積電")
        self.assertEqual(len(news_rows), 1)
        self.assertEqual(news_rows[0]["source_label"], "Dcard 轉引")
        self.assertEqual(news_rows[0]["url"], "https://udn.com/news/story/1/2")

        merged_raw = parsed[:1] + news_rows + [
            {"platform": "dcard", "source_label": "Dcard 股票", "excerpt": "偽造外連應剔除", "url": "https://evil.example/f/stock/p/1"},
        ]
        sanitized = sanitize_community_comments(merged_raw)
        self.assertEqual(len(sanitized), 2)
        reg, ids = build_comment_registry(sanitized)
        self.assertEqual(ids, ["DC1", "DC2"])
        self.assertEqual(reg["DC1"]["platform"], "dcard")

        archived = merge_edition_payloads(
            {},
            {
                "date": "26/12/29",
                "updated_at": "2026-12-29T10:00:00+08:00",
                "editions": [{
                    "fp": "fp_dcard_test",
                    "content_type": "edition",
                    "title": "台積電分紅",
                    "category": "科技",
                    "published_at": "2026-12-29T09:00:00+08:00",
                    "background": "測試。",
                    "community_comments": merged_raw,
                }],
            },
            yymmdd="26/12/29",
        )
        self.assertEqual(len(archived["editions"][0]["community_comments"]), 2)

    def test_category_board_routing_ptt_multiboard_diversity_and_dcard_keywords(self) -> None:
        # 共用關鍵詞與去重鍵一致性
        terms, tag = _build_match_terms({
            "tag": "電價審議",
            "title": "立法院三讀通過電價審議條例修正草案",
            "search_keywords": ["電價審議條例", "立法院"],
        })
        self.assertEqual(tag, "電價審議")
        self.assertIn("電價審議條例", terms)
        self.assertEqual(_comment_dedup_key("哈囉，世界！Test"), _comment_dedup_key("哈囉 世界 test"))

        # 站點設定上限確認可容納擴充後的 PTT / Dcard 看板
        cfg = get_community_comments_config()
        self.assertGreaterEqual(len(cfg["ptt_boards"]), 10)
        self.assertGreaterEqual(cfg["max_ptt_boards"], 6)
        self.assertGreaterEqual(len(cfg["dcard_boards"]), 8)
        self.assertGreaterEqual(cfg["max_dcard_boards"], 5)

        # 分類導向看板優先排序
        ptt_tech = _prioritize_boards_by_category(DEFAULT_PTT_BOARDS, "科技", _PTT_CATEGORY_BOARDS)
        self.assertEqual(ptt_tech[:3], ["Tech_Job", "Stock", "MobileComm"])
        ptt_pol = _prioritize_boards_by_category(DEFAULT_PTT_BOARDS, "政治", _PTT_CATEGORY_BOARDS)
        self.assertEqual(ptt_pol[:2], ["HatePolitics", "Gossiping"])
        dc_tech = _prioritize_boards_by_category(DEFAULT_DCARD_BOARDS, "科技", _DCARD_CATEGORY_BOARDS)
        self.assertEqual(dc_tech[:3], ["tech_job", "3c", "stock"])
        dc_life = _prioritize_boards_by_category(DEFAULT_DCARD_BOARDS, "民生", _DCARD_CATEGORY_BOARDS)
        self.assertEqual(dc_life[:3], ["money", "house", "creditcard"])

        # PTT 多板交錯取樣：即使 Gossiping 單篇推文爆滿 5 則，也不得獨佔全部名額
        search_map = {
            "Gossiping": """
              <div class="r-ent"><div class="nrec"><span class="hl f1">爆</span></div>
              <div class="title"><a href="/bbs/Gossiping/M.1735001001.A.111.html">[新聞] 台積電擴廠計畫公布</a></div></div>
            """,
            "Tech_Job": """
              <div class="r-ent"><div class="nrec"><span class="hl f3">45</span></div>
              <div class="title"><a href="/bbs/Tech_Job/M.1735001002.A.222.html">[討論] 台積電擴廠對輪班人力的影響</a></div></div>
            """,
            "Stock": """
              <div class="r-ent"><div class="nrec"><span class="hl f3">80</span></div>
              <div class="title"><a href="/bbs/Stock/M.1735001003.A.333.html">[新聞] 台積電擴廠資本支出與股價看法</a></div></div>
            """,
        }
        post_map = {
            "M.1735001001.A.111.html": "".join(
                f'<div class="push"><span class="push-tag">推 </span><span class="push-userid">g{i}</span>'
                f'<span class="push-content">: 八卦板第{i}則台積電擴廠實質討論內容測試。</span></div>'
                for i in range(1, 6)
            ),
            "M.1735001002.A.222.html": (
                '<div class="push"><span class="push-tag">推 </span><span class="push-userid">t1</span>'
                '<span class="push-content">: 科技業板認為設備與輪班人力配套需要同步規劃。</span></div>'
                '<div class="push"><span class="push-tag">推 </span><span class="push-userid">t2</span>'
                '<span class="push-content">: 南部園區周邊房租跟交通流量也要提早因應。</span></div>'
            ),
            "M.1735001003.A.333.html": (
                '<div class="push"><span class="push-tag">推 </span><span class="push-userid">s1</span>'
                '<span class="push-content">: 股板提醒資本支出拉高短期折舊但長期看先進製程市占。</span></div>'
                '<div class="push"><span class="push-tag">推 </span><span class="push-userid">s2</span>'
                '<span class="push-content">: 供應鏈廠商受惠程度仍要看後續訂單認列節奏。</span></div>'
            ),
        }

        def fake_ptt_html(url: str, timeout_sec: int = 10) -> str:
            if "/search?" in url:
                for b, html_body in search_map.items():
                    if f"/bbs/{b}/search?" in url:
                        return html_body
                return ""
            for key, html_body in post_map.items():
                if key in url:
                    return html_body
            return ""

        with patch("tools.tool_comments._fetch_ptt_html", side_effect=fake_ptt_html):
            ptt_items = fetch_ptt_hot_comments(
                {
                    "category": "科技",
                    "tag": "台積電",
                    "title": "台積電擴廠計畫公布",
                    "search_keywords": ["台積電"],
                },
                boards=("Gossiping", "Tech_Job", "Stock"),
                max_boards=3,
                max_comments=5,
            )
        self.assertEqual(len(ptt_items), 5)
        hit_sources = {item["source_label"] for item in ptt_items}
        self.assertEqual(hit_sources, {"PTT Tech_Job", "PTT Stock", "PTT Gossiping"})

        # Dcard 口語關鍵字剝離公文／新聞尾綴
        dc_queries = _build_dcard_search_queries(
            {
                "title": "立法院三讀通過電價審議條例修正草案",
                "search_keywords": ["電價審議條例修正草案", "電價調漲爭議"],
            },
            ["電價審議條例修正草案", "電價調漲爭議"],
            "電價審議",
        )
        self.assertTrue(dc_queries)
        self.assertTrue(all("修正草案" not in q and "爭議" not in q for q in dc_queries[:2]))
        self.assertTrue(any("電價" in q for q in dc_queries))

        # 驗證 Dcard RSS 保底會輪替嘗試多種口語查詢字樣
        requested_urls: list[str] = []

        def fake_dcard_get(url: str, *, timeout_sec: int = 10, expect_json: bool = True):
            requested_urls.append(url)
            if "news/search?" in url and "Dcard%20%E7%B6%B2%E5%8F%8B" in url:
                return """
                <rss><channel><item>
                  <title>電價調漲！Dcard 網友熱議省電方法</title>
                  <link>https://udn.com/news/story/9/8</link>
                  <description>多名卡友分享夏季電費帳單與冷氣省電技巧，認為尖離峰計費很有感。</description>
                </item></channel></rss>
                """
            return None

        with patch("tools.tool_comments._dcard_http_get", side_effect=fake_dcard_get):
            dc_items = fetch_dcard_hot_comments(
                {
                    "category": "民生",
                    "tag": "電價審議",
                    "title": "電價審議條例修正草案三讀",
                    "search_keywords": ["電價審議條例修正草案"],
                },
                use_playwright=False,
            )
        self.assertEqual(len(dc_items), 1)
        self.assertEqual(dc_items[0]["source_label"], "Dcard 轉引")
        self.assertTrue(any("Dcard%20%E7%B6%B2%E5%8F%8B" in u for u in requested_urls))

    def test_char_budget_unlimited_display_plurk_cooldown_and_dcard_clean_queries(self) -> None:
        import io
        from urllib.error import HTTPError
        import tools.tool_comments as tc

        # 1. 短留言在字數預算內可納入超過 5 則，超長留言不擠爆預算且會跳過讓短留言補位
        yt_short = [{"platform": "youtube", "excerpt": f"Y{i}" + "甲" * 18, "url": f"https://www.youtube.com/watch?v=vid{i}0000"} for i in range(4)]
        ptt_mix = [
            {"platform": "ptt", "excerpt": "P1" + "乙" * 18, "url": "https://www.ptt.cc/bbs/Gossiping/M.1.1.A.html"},
            {"platform": "ptt", "excerpt": "長" * 95, "url": "https://www.ptt.cc/bbs/Gossiping/M.1.2.A.html"},
            {"platform": "ptt", "excerpt": "P2" + "丙" * 18, "url": "https://www.ptt.cc/bbs/Gossiping/M.1.3.A.html"},
        ]
        plk_short = [{"platform": "plurk", "excerpt": f"L{i}" + "丁" * 18, "url": f"https://www.plurk.com/p/plk{i}"} for i in range(4)]
        picked = _select_balanced_candidates([yt_short, ptt_mix, plk_short], max_total=0, max_total_chars=165)
        self.assertEqual(len(picked), 8)
        self.assertLessEqual(sum(len(x["excerpt"]) for x in picked), 165)
        self.assertTrue(all(len(x["excerpt"]) == 20 for x in picked))

        # 2. 不限保留則數時 AI 通過 7 則會全部保留，且依平台交錯排列，歸檔也不會被砍成 5 則
        def fake_judge(**kwargs):
            return {
                "text": "{}",
                "data": {"kept_ids": ["YT1", "YT2", "YT3", "PTT1", "PTT2", "PLK1", "PLK2"]},
                "model": "gemma-4-26b-a4b-it",
                "usage": {"prompt_tokens": 120, "candidates_tokens": 20, "total_tokens": 140},
            }

        with patch("tools.tool_comments.call_gemma_semantic_judge", side_effect=fake_judge):
            kept, _ = filter_comments_with_ai(
                {"title": "測試議題"},
                picked,
                max_total_candidates=0,
                max_total_candidate_chars=900,
                max_kept=0,
            )
        self.assertEqual(len(kept), 7)
        self.assertEqual([c["platform"] for c in kept[:3]], ["youtube", "ptt", "plurk"])

        archived = merge_edition_payloads(
            {},
            {
                "date": "26/12/29",
                "updated_at": "2026-12-29T12:00:00+08:00",
                "editions": [{
                    "fp": "fp_char_budget",
                    "content_type": "edition",
                    "title": "字數預算測試",
                    "category": "政策",
                    "published_at": "2026-12-29T11:00:00+08:00",
                    "background": "測試。",
                    "community_comments": kept,
                }],
            },
            yymmdd="26/12/29",
        )
        self.assertEqual(len(archived["editions"][0]["community_comments"]), 7)

        # 3. Plurk 遇 HTTP 400 rate-limit-exceeded 進入冷卻，下次呼叫不重複撞牆
        tc._PLURK_LAST_REQ_TS = 0.0
        tc._PLURK_COOLDOWN_UNTIL = 0.0
        err = HTTPError(
            url="https://www.plurk.com/Search/search2",
            code=400,
            msg="Bad Request",
            hdrs=None,  # type: ignore[arg-type]
            fp=io.BytesIO(b'{"code":"rate-limit-exceeded"}'),
        )
        with patch("tools.tool_comments.urlopen", side_effect=err) as mock_open:
            r1 = fetch_plurk_hot_comments({"tag": "代孕", "title": "代孕議題", "search_keywords": ["代孕"]})
            r2 = fetch_plurk_hot_comments({"tag": "軍力", "title": "軍力報告", "search_keywords": ["軍力"]})
        self.assertEqual(r1, [])
        self.assertEqual(r2, [])
        self.assertEqual(mock_open.call_count, 1)
        tc._PLURK_LAST_REQ_TS = 0.0
        tc._PLURK_COOLDOWN_UNTIL = 0.0

        # 4. Dcard 候選詞不得混入標題硬切殘片（如「美國國防部發」「布最新中國軍」）
        dc_q = _build_dcard_search_queries(
            {"title": "美國國防部發布最新中國軍力報告", "search_keywords": ["中國軍力報告", "美國國防部"], "tag": "中國軍力報告"},
            ["中國軍力報告", "美國國防部", "美國國防部發", "布最新中國軍"],
            "中國軍力報告",
        )
        self.assertEqual(dc_q, ["中國軍力報告", "美國國防部"])

    def test_threads_url_official_third_party_and_priority(self) -> None:
        import os

        # 1. URL 白名單驗證（threads.net / threads.com、貼文路徑、排除 http / 個人頁 / 假網域）
        self.assertTrue(is_safe_threads_url("https://www.threads.net/@taiwan_user/post/C9abcDEF123"))
        self.assertTrue(is_safe_threads_url("https://threads.com/@news.tw/post/DGxyz789_01"))
        self.assertTrue(is_safe_threads_url("https://www.threads.net/t/C9abcDEF123/"))
        self.assertFalse(is_safe_threads_url("http://www.threads.net/@taiwan_user/post/C9abcDEF123"))
        self.assertFalse(is_safe_threads_url("https://www.threads.net/@taiwan_user"))
        self.assertFalse(is_safe_threads_url("https://threads.net.evil.example/@u/post/C9abcDEF123"))
        self.assertFalse(is_safe_threads_url("javascript:alert(1)"))

        # 2. 官方 API 解析：略過 is_reply、截斷百字、保留 @username 與互動分數
        long_tail = "延" * 90
        official_payload = {
            "data": [
                {
                    "id": "1",
                    "text": f"台積電擴廠帶來就業機會，但也要同步留意水電與交通負荷。{long_tail}",
                    "permalink": "https://www.threads.net/@civic_obs/post/C9topPOST01",
                    "username": "civic_obs",
                    "has_replies": True,
                    "is_reply": False,
                },
                {
                    "id": "2",
                    "text": "這是回覆留言不應被當成頂層熱門貼文。",
                    "permalink": "https://www.threads.net/@reply_u/post/C9repPOST02",
                    "username": "reply_u",
                    "is_reply": True,
                },
            ]
        }
        official_items = parse_threads_official_results(
            official_payload,
            keywords=["台積電", "擴廠"],
            tag="台積電",
        )
        self.assertEqual(len(official_items), 1)
        self.assertEqual(official_items[0]["platform"], "threads")
        self.assertEqual(official_items[0]["author"], "@civic_obs")
        self.assertTrue(official_items[0]["truncated"])
        self.assertEqual(len(official_items[0]["excerpt"]), MAX_COMMENT_SNIPPET_CHARS)

        # 3. 第三方 ScrapeCreators（{"posts": [...]}）與 Apify（list + thread_items[0].post）解析
        sc_payload = {
            "posts": [
                {
                    "text": "台積電資本支出持續提高，供應鏈訂單與人才配置值得追蹤。",
                    "user": {"username": "tech_tw"},
                    "code": "DGscPost01",
                    "like_count": 88,
                    "reply_count": 12,
                }
            ]
        }
        sc_items = parse_threads_third_party_results(sc_payload, keywords=["台積電"], tag="台積電")
        self.assertEqual(len(sc_items), 1)
        self.assertEqual(sc_items[0]["author"], "@tech_tw")
        self.assertEqual(sc_items[0]["likes"], 100)
        self.assertEqual(sc_items[0]["url"], "https://www.threads.net/@tech_tw/post/DGscPost01")

        apify_payload = [
            {
                "thread_items": [
                    {
                        "post": {
                            "caption": {"text": "台積電在海外設廠的良率與成本控制仍是關鍵觀察指標。"},
                            "user": {"username": "fab_watch"},
                            "permalink": "https://www.threads.com/@fab_watch/post/DGapify01",
                            "like_count": 120,
                            "text_post_app_info": {"direct_reply_count": 9, "repost_count": 4},
                        }
                    }
                ]
            }
        ]
        apify_items = parse_threads_third_party_results(apify_payload, keywords=["台積電"], tag="台積電")
        self.assertEqual(len(apify_items), 1)
        self.assertEqual(apify_items[0]["author"], "@fab_watch")
        self.assertEqual(apify_items[0]["likes"], 133)

        # 4. 未設定任何金鑰時靜默略過；有金鑰時依 官方 → ScrapeCreators → Apify 順序降級且不將金鑰放在 URL
        ev = {"tag": "台積電", "title": "台積電擴廠計畫公布", "search_keywords": ["台積電"]}
        clean_env = {
            "THREADS_ACCESS_TOKEN": "",
            "SCRAPECREATORS_API_KEY": "",
            "APIFY_API_TOKEN": "",
            "APIFY_THREADS_ACTOR": "",
        }
        with patch.dict(os.environ, clean_env, clear=False), \
             patch("tools.tool_comments._threads_json_request") as mock_req:
            self.assertEqual(fetch_threads_hot_comments(ev), [])
            mock_req.assert_not_called()

        calls: list[tuple[str, str, dict[str, str]]] = []

        def fake_req(url: str, *, headers=None, method="GET", body=None, timeout_sec=12, provider_label=""):
            hdrs = dict(headers or {})
            calls.append((provider_label, url, hdrs))
            if provider_label == "official":
                return None  # 模擬官方失敗降級
            if provider_label == "scrapecreators":
                return sc_payload
            return apify_payload

        all_env = {
            "THREADS_ACCESS_TOKEN": "SECRET_OFF",
            "SCRAPECREATORS_API_KEY": "SECRET_SC",
            "APIFY_API_TOKEN": "SECRET_APIFY",
        }
        with patch.dict(os.environ, all_env, clear=False), \
             patch("tools.tool_comments._threads_json_request", side_effect=fake_req):
            picked = fetch_threads_hot_comments(ev, max_comments=3)
        self.assertEqual(len(picked), 1)
        self.assertEqual([c[0] for c in calls], ["official", "scrapecreators"])
        self.assertEqual(calls[0][2].get("Authorization"), "Bearer SECRET_OFF")
        self.assertEqual(calls[1][2].get("x-api-key"), "SECRET_SC")
        self.assertTrue(all("SECRET_" not in c[1] for c in calls))

        # 官方與 ScrapeCreators 均無結果時降級到 Apify，且拒絕非法 actor 名稱
        calls.clear()

        def fake_req_apify_only(url: str, *, headers=None, method="GET", body=None, timeout_sec=12, provider_label=""):
            calls.append((provider_label, url, dict(headers or {})))
            if provider_label == "apify":
                return apify_payload
            return {"data": []}

        bad_actor_env = {**all_env, "APIFY_THREADS_ACTOR": "../../evil"}
        with patch.dict(os.environ, bad_actor_env, clear=False), \
             patch("tools.tool_comments._threads_json_request", side_effect=fake_req_apify_only):
            picked_apify = fetch_threads_hot_comments(ev, max_comments=3)
        self.assertEqual(len(picked_apify), 1)
        self.assertEqual([c[0] for c in calls], ["official", "scrapecreators", "apify"])
        self.assertIn("socialscrape~threads-search-scraper", calls[2][1])
        self.assertEqual(calls[2][2].get("Authorization"), "Bearer SECRET_APIFY")

        # 5. Registry 分配 TH1 / TH2，sanitize 與歸檔保留合法項目並剔除非法網址
        combined = sc_items + apify_items + [
            {"platform": "threads", "source_label": "Threads", "excerpt": "惡意連結", "url": "https://evil.example/@x/post/123456"}
        ]
        sanitized = sanitize_community_comments(combined)
        self.assertEqual(len(sanitized), 2)
        reg, ids = build_comment_registry(sanitized)
        self.assertEqual(ids, ["TH1", "TH2"])
        self.assertEqual(reg["TH1"]["platform"], "threads")

        archived = merge_edition_payloads(
            {},
            {
                "date": "26/12/29",
                "updated_at": "2026-12-29T13:00:00+08:00",
                "editions": [{
                    "fp": "fp_threads_test",
                    "content_type": "edition",
                    "title": "Threads 測試",
                    "category": "科技",
                    "published_at": "2026-12-29T12:00:00+08:00",
                    "background": "測試。",
                    "community_comments": combined,
                }],
            },
            yymmdd="26/12/29",
        )
        self.assertEqual(len(archived["editions"][0]["community_comments"]), 2)
        self.assertEqual(archived["editions"][0]["community_comments"][0]["id"], "TH1")

    def test_followup_hot_comments_strict_gate_dedup_and_archive(self) -> None:
        from datetime import datetime
        from pipeline.publish import _apply_edition_append_update, _to_frontend_card
        from tools.tool_ai import TAIPEI_TZ

        cfg = get_community_comments_config()
        self.assertTrue(cfg["followup_enabled"])
        self.assertEqual(cfg["followup_min_heat"], DEFAULT_FOLLOWUP_MIN_HEAT)

        initial = [
            {
                "id": "YT1",
                "platform": "youtube",
                "source_label": "YouTube",
                "author": "@first",
                "excerpt": "初次抓取的既有熱門留言，續報時不得重複出現。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxOld1",
                "likes": 50,
            },
            {
                "id": "PTT1",
                "platform": "ptt",
                "source_label": "PTT Gossiping",
                "author": "old_user",
                "excerpt": "同串PTT文章內的第一則推文已經在社群風向顯示。",
                "url": "https://www.ptt.cc/bbs/Gossiping/M.1735002001.A.111.html",
                "likes": 80,
            },
        ]

        candidates = [
            # 與初次 YouTube 同 lc= URL -> 排除
            {
                "platform": "youtube",
                "source_label": "YouTube",
                "excerpt": "就算內文略有不同，但同一個 lc 留言網址仍應排除。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxOld1",
                "likes": 90,
            },
            # 熱度不足的 YouTube（<10）-> 排除
            {
                "platform": "youtube",
                "source_label": "YouTube",
                "excerpt": "熱度太低的普通留言不應該出現在網友熱評。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxLow",
                "likes": 4,
            },
            # 合格新 YouTube（>=10 且不同 lc= 與文字）-> 保留
            {
                "platform": "youtube",
                "source_label": "YouTube",
                "author": "@second",
                "excerpt": "續報公布細節後，配套預算與驗收時程才是關鍵重點。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxNew99",
                "likes": 42,
            },
            # 同串 PTT 文章但「不同留言內容」且高熱度（>=20）-> 允許保留
            {
                "platform": "ptt",
                "source_label": "PTT Gossiping",
                "author": "new_user",
                "excerpt": "第二階段調整後確實改善了先前轉乘標示不清的爭議。",
                "url": "https://www.ptt.cc/bbs/Gossiping/M.1735002001.A.111.html",
                "likes": 80,
            },
            # Dcard 轉引無驗證熱度 -> 嚴格模式一律排除
            {
                "platform": "dcard",
                "source_label": "Dcard 轉引",
                "excerpt": "轉引新聞片段沒有愛心數不能當成高熱度網友熱評。",
                "url": "https://udn.com/news/story/1/2",
                "likes": 99,
            },
            # 巴哈一般回覆（likes=1, 非 HOT）-> 排除
            {
                "platform": "bahamut",
                "source_label": "巴哈姆特 · 職場",
                "excerpt": "一般巴哈回覆沒有 HOT 標記不應混入續報熱評。",
                "url": "https://forum.gamer.com.tw/C.php?bsn=60561&snA=12345",
                "likes": 1,
            },
        ]

        filtered = filter_followup_hot_comments(candidates, exclude_comments=initial)
        self.assertEqual(len(filtered), 2)
        self.assertEqual({x["platform"] for x in filtered}, {"youtube", "ptt"})

        # 續報模式下若沒有任何候選通過門檻，不得呼叫 AI（0 tokens）
        low_heat_only = [candidates[1], candidates[4], candidates[5]]
        with patch("tools.tool_comments.fetch_youtube_hot_comments", return_value=low_heat_only[:1]), \
             patch("tools.tool_comments.fetch_ptt_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_plurk_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_bahamut_hot_comments", return_value=low_heat_only[2:]), \
             patch("tools.tool_comments.fetch_dcard_hot_comments", return_value=low_heat_only[1:2]), \
             patch("tools.tool_comments.fetch_threads_hot_comments", return_value=[]), \
             patch("tools.tool_comments.call_gemma_semantic_judge") as mock_ai:
            empty_res, empty_usage = collect_and_filter_community_comments(
                {"title": "續報測試議題"},
                exclude_comments=initial,
                followup_mode=True,
                config_override={
                    "enabled": True,
                    "followup_enabled": True,
                    "youtube_enabled": True,
                    "ptt_enabled": True,
                    "plurk_enabled": True,
                    "bahamut_enabled": True,
                    "dcard_enabled": True,
                    "threads_enabled": True,
                },
            )
        self.assertEqual(empty_res, [])
        self.assertEqual(empty_usage["total_tokens"], 0)
        mock_ai.assert_not_called()

        # publish._apply_edition_append_update：保留初次 community_comments，獨立保存去重後的 followup_comments
        existing_doc = {
            "fp": "fp_followup_test",
            "content_type": "edition",
            "title": "交通新制續報測試",
            "category": "政策",
            "published_at": "2026-12-30T08:00:00+08:00",
            "background": "初版報導。",
            "community_comments": initial,
            "sources": [],
        }
        item = {
            "fp": "fp_followup_test",
            "mode": "append_update",
            "update_payload": {"update_note": "主管機關補充配套時程。", "new_perspectives": []},
            "followup_comments": [initial[0], *filtered],
            "sources": [],
            "source_links": [],
        }
        updated_doc = _apply_edition_append_update(
            existing_doc,
            item,
            "1200",
            datetime(2026, 12, 30, 12, 0, tzinfo=TAIPEI_TZ),
        )
        self.assertEqual(len(updated_doc["community_comments"]), 2)
        self.assertEqual(len(updated_doc["followup_comments"]), 2)
        self.assertEqual(
            dedupe_comments_against(updated_doc["followup_comments"], updated_doc["community_comments"]),
            updated_doc["followup_comments"],
        )

        card = _to_frontend_card(updated_doc)
        self.assertEqual(len(card["community_comments"]), 2)
        self.assertEqual(len(card["followup_comments"]), 2)

        archived = merge_edition_payloads(
            {},
            {
                "date": "26/12/30",
                "updated_at": "2026-12-30T12:00:00+08:00",
                "editions": [card],
            },
            yymmdd="26/12/30",
        )
        arch_ed = archived["editions"][0]
        self.assertEqual(len(arch_ed["community_comments"]), 2)
        self.assertEqual(len(arch_ed["followup_comments"]), 2)

    def test_longer_queries_strict_prompt_and_recency_weighting(self) -> None:
        from datetime import datetime, timedelta, timezone

        # 1. 查詢關鍵字加長：事件抽詞、YouTube 多詞長查詢、Dcard 長複合詞、論壇組合查詢、Threads 組合查詢
        ev_long = {
            "category": "政策",
            "tag": "健保補充保費",
            "title": "衛福部研議調升健保補充保費門檻與股利課徵標準",
            "search_keywords": ["健保補充保費門檻", "股利課徵標準", "衛福部"],
            "digest": "衛福部公布補充保費改革初步方向，涉及股利與獎金扣費門檻調整。",
            "published_at": "2026-12-30T10:00:00+08:00",
        }
        kws = _extract_event_keywords(ev_long)
        self.assertGreaterEqual(len(kws), 3)
        self.assertIn("健保補充保費門檻", kws)

        yt_queries = _build_youtube_search_queries(ev_long)
        self.assertIn("健保補充保費門檻 股利課徵標準 衛福部", yt_queries[0])
        self.assertGreater(len(yt_queries[0]), 12)

        dc_queries = _build_dcard_search_queries(ev_long, kws, ev_long["tag"])
        self.assertIn("健保補充保費門檻", dc_queries)

        forum_queries = _build_forum_search_queries(ev_long, kws, ev_long["tag"])
        self.assertEqual(forum_queries[0], "健保補充保費門檻 股利課徵標準")

        # Threads 查詢會組合前兩個關鍵詞
        captured_threads_urls: list[str] = []

        def fake_threads_req(url: str, **kwargs):
            captured_threads_urls.append(url)
            return {"data": []}

        with patch.dict("os.environ", {"THREADS_ACCESS_TOKEN": "tok_test"}, clear=False), \
             patch("tools.tool_comments._threads_json_request", side_effect=fake_threads_req):
            fetch_threads_hot_comments(ev_long)
        self.assertTrue(captured_threads_urls)
        self.assertIn("%20", captured_threads_urls[0])

        # 2. 提示詞強化「高度相關性」最高權重 + user prompt 帶事件脈絡與留言時間
        repo_root = Path(__file__).resolve().parents[2]
        zh_prompt = (repo_root / "profiles" / "zh-tw" / "prompts" / "comment_filter.md").read_text(encoding="utf-8")
        en_prompt = (repo_root / "prompts" / "comment_filter.md").read_text(encoding="utf-8")
        self.assertIn("最高權重", zh_prompt)
        self.assertIn("事件精準對應", zh_prompt)
        self.assertIn("時間與脈絡一致", zh_prompt)
        self.assertIn("STRICT EVENT-SPECIFIC RELEVANCE", en_prompt)
        self.assertIn("Exact event match", en_prompt)

        now_dt = datetime(2026, 12, 30, 12, 0, tzinfo=timezone(timedelta(hours=8)))
        recent_ts = (now_dt - timedelta(hours=3)).timestamp()
        old_ts = (now_dt - timedelta(days=180)).timestamp()

        candidates = [
            {
                "platform": "youtube",
                "source_label": "YouTube · 公視",
                "excerpt": "衛福部這次調整健保補充保費股利門檻，小資族每年配息影響應該很有感。",
                "url": "https://www.youtube.com/watch?v=vidRecent01",
                "likes": 5,
                "posted_ts": recent_ts,
            },
            {
                "platform": "ptt",
                "source_label": "PTT Gossiping",
                "excerpt": "半年前的健保補充保費舊聞討論，當時大家就覺得稅制應該要通盤檢討。",
                "url": "https://www.ptt.cc/bbs/Gossiping/M.1750000000.A.111.html",
                "likes": 50,
                "posted_ts": old_ts,
            },
        ]
        reg, ordered_ids = build_comment_registry(candidates)
        user_prompt = _format_comment_filter_prompt(ev_long, reg, ordered_ids)
        self.assertIn("新聞分類：政策", user_prompt)
        self.assertIn("比對關鍵詞：", user_prompt)
        self.assertIn("新聞時間：2026-12-30 10:00", user_prompt)
        self.assertIn("高度相關性", user_prompt)
        self.assertIn("小時前", user_prompt)

        # 3. 留言日期解析與權重計算
        self.assertIsNotNone(_parse_comment_timestamp("3 小時前", now_ts=now_dt.timestamp()))
        self.assertIsNotNone(_parse_comment_timestamp("2 days ago", now_ts=now_dt.timestamp()))
        self.assertIsNotNone(_parse_comment_timestamp("Mon, 28 Dec 2026 08:00:00 GMT", now_ts=now_dt.timestamp()))
        self.assertIsNotNone(_parse_comment_timestamp("/bbs/Gossiping/M.1767000000.A.ABC.html", now_ts=now_dt.timestamp()))
        self.assertIsNotNone(_parse_comment_timestamp("2026-12-29T10:00:00Z", now_ts=now_dt.timestamp()))
        self.assertGreater(
            _compute_comment_recency_bonus(recent_ts, ref_ts=now_dt.timestamp()),
            _compute_comment_recency_bonus(old_ts, ref_ts=now_dt.timestamp()),
        )

        # 4. 近期優先排序 + max_age_days 硬性淘汰過舊留言
        reordered = _filter_comments_by_recency(
            [candidates[1], candidates[0]],
            ref_ts=now_dt.timestamp(),
            max_age_days=90,
            has_explicit_event_ts=True,
        )
        self.assertEqual(len(reordered), 1)
        self.assertEqual(reordered[0]["platform"], "youtube")

        no_cutoff = _filter_comments_by_recency(
            [candidates[1], candidates[0]],
            ref_ts=now_dt.timestamp(),
            max_age_days=90,
            has_explicit_event_ts=False,
        )
        self.assertEqual(len(no_cutoff), 2)
        self.assertEqual(no_cutoff[0]["platform"], "youtube")

        # 5. AI 過濾回傳結果不外洩內部 posted_ts 欄位
        with patch(
            "tools.tool_comments.call_gemma_semantic_judge",
            return_value={"text": "{}", "data": {"kept_ids": ["YT1"]}, "usage": {"prompt_tokens": 10, "candidates_tokens": 5, "total_tokens": 15}},
        ):
            kept, _ = filter_comments_with_ai(ev_long, candidates[:1])
        self.assertEqual(len(kept), 1)
        self.assertNotIn("posted_ts", kept[0])
        self.assertNotIn("posted_at", kept[0])

        # 6. PTT 推文解析擷取 push-ipdatetime 並優先近期推文
        ptt_recent_url = f"https://www.ptt.cc/bbs/Gossiping/M.{int(now_dt.timestamp())}.A.999.html"
        ptt_html = f"""
        <div class="push"><span class="hl push-tag">推</span><span class="f3 hl push-userid">old_user</span><span class="f3 push-content">: 這是很久以前留下的補充保費長篇意見討論內容</span><span class="push-ipdatetime"> 01/05 10:00</span></div>
        <div class="push"><span class="hl push-tag">推</span><span class="f3 hl push-userid">new_user</span><span class="f3 push-content">: 這是今天剛發布的補充保費門檻最新意見內容</span><span class="push-ipdatetime"> 12/30 11:30</span></div>
        """
        ptt_parsed = parse_ptt_push_comments(
            ptt_html,
            post_url=ptt_recent_url,
            post_title="健保補充保費門檻調整",
            board="Gossiping",
            max_per_post=2,
        )
        self.assertEqual(len(ptt_parsed), 2)
        self.assertEqual(ptt_parsed[0]["author"], "new_user")
        self.assertIn("posted_ts", ptt_parsed[0])

        # 7. Dcard 留言解析納入 createdAt 近期權重
        dcard_parsed = parse_dcard_comments_json(
            [
                {
                    "content": "一年前討論的補充保費舊留言但按讚很多仍然不該壓過最新討論。",
                    "likeCount": 40,
                    "floor": 1,
                    "createdAt": (now_dt - timedelta(days=400)).isoformat(),
                },
                {
                    "content": "今天剛宣布的補充保費股利門檻調整對配息族影響真的很大。",
                    "likeCount": 12,
                    "floor": 2,
                    "createdAt": (now_dt - timedelta(hours=2)).isoformat(),
                },
            ],
            post_id="259999999",
            forum="money",
            post_title="健保補充保費門檻",
            max_per_post=2,
        )
        self.assertEqual(len(dcard_parsed), 2)
        self.assertTrue(dcard_parsed[0]["url"].endswith("#b2"))

        # 8. config 預設含 max_comment_age_days=90
        cfg = get_community_comments_config({"region": {"community_comments": {"enabled": True}}})
        self.assertEqual(cfg["max_comment_age_days"], 90)

    def test_dedupe_comments_by_author_before_ai(self) -> None:
        from datetime import datetime, timezone

        now_ts = datetime.now(timezone.utc).timestamp()

        candidates = [
            # 同平台同作者（大小寫與 @ 差異）：較早出現但 likes 較低 -> 應被取代
            {
                "platform": "threads",
                "source_label": "Threads",
                "author": "@Alice",
                "excerpt": "重複洗版留言第一則低熱度版本，不應該送進 AI。",
                "url": "https://www.threads.net/@Alice/post/C100001",
                "likes": 12,
                "posted_ts": now_ts - 600,
            },
            # 另一位真實作者
            {
                "platform": "threads",
                "source_label": "Threads",
                "author": "@bob",
                "excerpt": "其他網友提出的不同觀點，應該正常保留送審。",
                "url": "https://www.threads.net/@bob/post/C100002",
                "likes": 25,
                "posted_ts": now_ts - 500,
            },
            # 同平台同作者（alice）較高 likes -> 應保留此則
            {
                "platform": "threads",
                "source_label": "Threads",
                "author": "alice",
                "excerpt": "同一作者最高熱門度的代表性留言，應該保留這一則。",
                "url": "https://www.threads.net/@alice/post/C100003",
                "likes": 88,
                "posted_ts": now_ts - 700,
            },
            # 跨平台同名帳號（youtube vs threads）-> 視為不同對象，各自保留
            {
                "platform": "youtube",
                "source_label": "YouTube",
                "author": "@alice",
                "excerpt": "YouTube 上同名用戶的留言應獨立保留不被 Threads 吃掉。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxYT1",
                "likes": 30,
                "posted_ts": now_ts - 400,
            },
            # 同平台同作者且 likes 同分 -> 保留較新的 posted_ts
            {
                "platform": "ptt",
                "source_label": "PTT Gossiping",
                "author": "spam_ptt",
                "excerpt": "較舊但同推文數的重複推文，應讓位給較新的同分推文。",
                "url": "https://www.ptt.cc/bbs/Gossiping/M.1735002001.A.111.html",
                "likes": 20,
                "posted_ts": now_ts - 3600,
            },
            {
                "platform": "ptt",
                "source_label": "PTT Gossiping",
                "author": "spam_ptt",
                "excerpt": "較新且同推文數的推文，同分比較時應該勝出保留。",
                "url": "https://www.ptt.cc/bbs/Gossiping/M.1735002001.A.112.html",
                "likes": 20,
                "posted_ts": now_ts - 120,
            },
            # 匿名與空白作者 -> 不得合併
            {
                "platform": "dcard",
                "source_label": "Dcard",
                "author": "",
                "excerpt": "沒有作者名稱的第一則留言不應被誤合併掉。",
                "url": "https://www.dcard.tw/f/talk/p/259999111#b1",
                "likes": 15,
            },
            {
                "platform": "dcard",
                "source_label": "Dcard",
                "author": "匿名",
                "excerpt": "標示匿名的第一則留言不應與其他匿名留言合併。",
                "url": "https://www.dcard.tw/f/talk/p/259999111#b2",
                "likes": 10,
            },
            {
                "platform": "dcard",
                "source_label": "Dcard",
                "author": "anonymous",
                "excerpt": "英文匿名標籤的留言也不應與其他匿名留言合併。",
                "url": "https://www.dcard.tw/f/talk/p/259999111#b3",
                "likes": 5,
            },
            # Dcard 純校系標籤（無 @）可能多人共用 -> 不合併
            {
                "platform": "dcard",
                "source_label": "Dcard",
                "author": "國立臺灣大學",
                "excerpt": "台大同學的第一則匿名校系留言，應各自保留。",
                "url": "https://www.dcard.tw/f/talk/p/259999111#b4",
                "likes": 40,
            },
            {
                "platform": "dcard",
                "source_label": "Dcard",
                "author": "國立臺灣大學",
                "excerpt": "台大另一位同學的留言，不應被誤判為同一人洗版。",
                "url": "https://www.dcard.tw/f/talk/p/259999111#b5",
                "likes": 18,
            },
            # Dcard 具名卡稱（@ 開頭）-> 應去重只留高熱度一則
            {
                "platform": "dcard",
                "source_label": "Dcard",
                "author": "@card_spam",
                "excerpt": "Dcard 具名卡稱低愛心數的重複洗版留言應剔除。",
                "url": "https://www.dcard.tw/f/talk/p/259999111#b6",
                "likes": 11,
            },
            {
                "platform": "dcard",
                "source_label": "Dcard",
                "author": "@card_spam",
                "excerpt": "Dcard 具名卡稱高愛心數的代表性留言應保留。",
                "url": "https://www.dcard.tw/f/talk/p/259999111#b7",
                "likes": 55,
            },
        ]

        deduped = dedupe_comments_by_author(candidates)
        excerpts = [x["excerpt"] for x in deduped]

        self.assertEqual(len(deduped), 10)
        self.assertIn("同一作者最高熱門度的代表性留言，應該保留這一則。", excerpts)
        self.assertNotIn("重複洗版留言第一則低熱度版本，不應該送進 AI。", excerpts)
        self.assertIn("YouTube 上同名用戶的留言應獨立保留不被 Threads 吃掉。", excerpts)
        self.assertIn("較新且同推文數的推文，同分比較時應該勝出保留。", excerpts)
        self.assertNotIn("較舊但同推文數的重複推文，應讓位給較新的同分推文。", excerpts)
        self.assertIn("沒有作者名稱的第一則留言不應被誤合併掉。", excerpts)
        self.assertIn("標示匿名的第一則留言不應與其他匿名留言合併。", excerpts)
        self.assertIn("英文匿名標籤的留言也不應與其他匿名留言合併。", excerpts)
        self.assertIn("台大同學的第一則匿名校系留言，應各自保留。", excerpts)
        self.assertIn("台大另一位同學的留言，不應被誤判為同一人洗版。", excerpts)
        self.assertIn("Dcard 具名卡稱高愛心數的代表性留言應保留。", excerpts)
        self.assertNotIn("Dcard 具名卡稱低愛心數的重複洗版留言應剔除。", excerpts)
        # 最高熱度的 @Alice 置換原 slot，維持在 @bob 前方
        self.assertEqual(excerpts[0], "同一作者最高熱門度的代表性留言，應該保留這一則。")

        # 直接呼叫 filter_comments_with_ai：送給 AI 的 prompt 不得含低熱度重複留言
        captured_prompts: list[str] = []

        def fake_judge(**kwargs):
            captured_prompts.append(kwargs["prompt"])
            return {"data": {"kept_ids": ["TH1", "TH2", "YT1"]}, "usage": {"prompt_tokens": 10, "candidates_tokens": 5, "total_tokens": 15}}

        with patch("tools.tool_comments.call_gemma_semantic_judge", side_effect=fake_judge):
            kept, _ = filter_comments_with_ai(
                {"title": "洗版去重測試議題"},
                candidates[:4],
            )
        self.assertEqual(len(captured_prompts), 1)
        self.assertIn("同一作者最高熱門度的代表性留言，應該保留這一則。", captured_prompts[0])
        self.assertNotIn("重複洗版留言第一則低熱度版本，不應該送進 AI。", captured_prompts[0])
        self.assertIn("YouTube 上同名用戶的留言應獨立保留不被 Threads 吃掉。", captured_prompts[0])
        self.assertEqual(len(kept), 3)

        # 端對端 collect_and_filter_community_comments（含 followup_mode）：
        # 同一人洗版 3 則不應擠掉其他真實作者的 per_platform / 送審名額
        yt_spam = [
            {
                "platform": "youtube",
                "source_label": "YouTube",
                "author": "@flooder",
                "excerpt": "洗版者貼出的第一則重複觀點，熱度中等。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxF1",
                "likes": 20,
                "posted_ts": now_ts - 100,
            },
            {
                "platform": "youtube",
                "source_label": "YouTube",
                "author": "@flooder",
                "excerpt": "洗版者貼出的第二則重複觀點，熱度較低。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxF2",
                "likes": 15,
                "posted_ts": now_ts - 90,
            },
            {
                "platform": "youtube",
                "source_label": "YouTube",
                "author": "@flooder",
                "excerpt": "洗版者貼出的第三則最高熱度留言，應只留這則。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxF3",
                "likes": 60,
                "posted_ts": now_ts - 80,
            },
            {
                "platform": "youtube",
                "source_label": "YouTube",
                "author": "@normal_viewer",
                "excerpt": "另一位正常觀眾的意見，不應被洗版者擠出名額。",
                "url": "https://www.youtube.com/watch?v=vid00001&lc=UgxN1",
                "likes": 12,
                "posted_ts": now_ts - 70,
            },
        ]
        def fake_yt_judge(**kwargs):
            captured_prompts.append(kwargs["prompt"])
            return {"data": {"kept_ids": ["YT1", "YT2"]}, "usage": {"prompt_tokens": 10, "candidates_tokens": 5, "total_tokens": 15}}

        captured_prompts.clear()
        with patch("tools.tool_comments.fetch_youtube_hot_comments", return_value=yt_spam), \
             patch("tools.tool_comments.fetch_ptt_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_plurk_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_bahamut_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_dcard_hot_comments", return_value=[]), \
             patch("tools.tool_comments.fetch_threads_hot_comments", return_value=[]), \
             patch("tools.tool_comments.call_gemma_semantic_judge", side_effect=fake_yt_judge):
            kept_e2e, _ = collect_and_filter_community_comments(
                {"title": "續報洗版防護測試"},
                followup_mode=True,
                config_override={
                    "enabled": True,
                    "followup_enabled": True,
                    "max_candidates_per_platform": 2,
                    "max_total_candidates": 2,
                    "youtube_enabled": True,
                    "ptt_enabled": False,
                    "plurk_enabled": False,
                    "bahamut_enabled": False,
                    "dcard_enabled": False,
                    "threads_enabled": False,
                },
            )
        self.assertEqual(len(captured_prompts), 1)
        self.assertIn("洗版者貼出的第三則最高熱度留言，應只留這則。", captured_prompts[0])
        self.assertIn("另一位正常觀眾的意見，不應被洗版者擠出名額。", captured_prompts[0])
        self.assertNotIn("洗版者貼出的第一則重複觀點，熱度中等。", captured_prompts[0])
        self.assertNotIn("洗版者貼出的第二則重複觀點，熱度較低。", captured_prompts[0])
        self.assertEqual(len(kept_e2e), 2)


if __name__ == "__main__":
    unittest.main()
