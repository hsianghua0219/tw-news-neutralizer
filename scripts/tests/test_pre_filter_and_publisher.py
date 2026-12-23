"""
離線單元測試：前置嚴格過濾、作者與電頭／網址路徑權重、來源正規化（canonical_publisher）與健康／生活／娛樂多源門檻。
"""
from __future__ import annotations

import json
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET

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

from datetime import datetime, timezone
from pipeline.publish import _build_digest_canonical, _to_frontend_card, compute_article_importance_score
from pipeline.triage import _compute_event_weight, _sort_candidates_by_priority, apply_post_routing, collect_candidates, run_triage
from tools.tool_filter import (
    classify_junk_reason,
    compute_url_channel_bonus,
    extract_canonical_publisher,
    filter_candidates_by_strict_rules,
    get_publisher_display_name,
    get_publisher_registry,
    has_standard_dateline,
    is_filtered_desk_author,
    is_health_or_lifestyle_farm,
    is_junk_item,
    is_known_publisher_id,
    normalize_publisher_name,
    strip_media_title_suffix,
    summarize_canonical_publishers,
)
from tools.tool_rss import _extract_aggregator_meta


class TestCanonicalPublisherNormalization(unittest.TestCase):
    def test_setn_variants_converge_to_single_publisher(self):
        refs = [
            {"source": "SETN三立新聞網", "title": "某市政建設動土典禮", "url": "https://www.setn.com/News.aspx?NewsID=1"},
            {"source": "三立新聞網 on MSN", "title": "某市政建設動土典禮 on MSN", "url": "https://www.msn.com/zh-tw/news/1"},
            {"source": "Yahoo奇摩新聞", "title": "某市政建設動土典禮 - 三立新聞", "url": "https://tw.news.yahoo.com/1.html"},
            {"source": "LINE TODAY", "title": "某市政建設動土典禮／三立新聞網", "url": "https://today.line.me/tw/v2/article/1"},
        ]
        summary = summarize_canonical_publishers(refs)
        self.assertEqual(summary["unique_publishers"], ["setn"])
        self.assertEqual(summary["independent_source_count"], 1)
        self.assertEqual(summary["effective_source_count"], 1.0)

    def test_unresolved_aggregators_do_not_inflate_independent_source_count(self):
        # 抽不到母媒體的 Yahoo / MSN / LINE TODAY / Google 新聞
        agg_only = [
            {"source": "Yahoo奇摩新聞", "title": "某地區停水公告", "url": "https://tw.news.yahoo.com/a.html"},
            {"source": "MSN", "title": "某地區停水公告", "url": "https://www.msn.com/zh-tw/news/a"},
            {"source": "LINE TODAY", "title": "某地區停水公告", "url": "https://today.line.me/tw/v2/article/a"},
        ]
        summary_agg = summarize_canonical_publishers(agg_only)
        self.assertEqual(summary_agg["unique_publishers"], [])
        self.assertEqual(summary_agg["independent_source_count"], 0)
        self.assertEqual(summary_agg["effective_source_count"], 0.5)
        self.assertEqual(summary_agg["unresolved_aggregator_count"], 3)

        # 1 家真實母媒體 + 2 家抽不到母媒體的純轉載平台，仍只有 1 源，不觸發獨立多源加權
        mixed = [{"source": "中央通訊社", "title": "某地區停水公告", "url": "https://www.cna.com.tw/1"}, *agg_only]
        summary_mixed = summarize_canonical_publishers(mixed)
        self.assertEqual(summary_mixed["unique_publishers"], ["cna"])
        self.assertEqual(summary_mixed["independent_source_count"], 1)
        self.assertEqual(summary_mixed["effective_source_count"], 1.0)
        self.assertEqual(
            _compute_event_weight(True, dup_count=0, source_count=summary_mixed["effective_source_count"], to_edition=False),
            1.0,
        )

    def test_aggregator_extracts_parent_from_body_or_rss_source(self):
        from_body = {
            "source": "Yahoo奇摩新聞",
            "title": "某重要立法草案初審通過",
            "rss_text": "（中央社記者王小明台北19日電）立法院委員會今天初審通過...",
            "url": "https://tw.news.yahoo.com/xyz.html",
        }
        self.assertEqual(extract_canonical_publisher(from_body), "cna")
        self.assertEqual(normalize_publisher_name("三立新聞網 on MSN"), "setn")
        self.assertEqual(strip_media_title_suffix("重要法案三讀通過／三立新聞網 on MSN"), "重要法案三讀通過")

    def test_importance_score_deduplicates_publisher_variants(self):
        doc_same_group = {
            "sources": [
                {"source": "SETN三立新聞網", "url": "https://www.setn.com/1"},
                {"source": "三立新聞", "url": "https://www.setn.com/2"},
            ],
            "source_names": ["SETN三立新聞網", "三立新聞"],
            "background": "短內容",
            "perspectives": [],
        }
        doc_distinct = {
            "sources": [
                {"source": "中央通訊社", "url": "https://www.cna.com.tw/1"},
                {"source": "公視新聞網", "url": "https://news.pts.org.tw/1"},
            ],
            "source_names": ["中央通訊社", "公視新聞網"],
            "background": "短內容",
            "perspectives": [],
        }
        self.assertGreater(
            compute_article_importance_score(doc_distinct),
            compute_article_importance_score(doc_same_group),
        )


class TestAuthorDatelineAndUrlSignals(unittest.TestCase):
    def test_desk_author_filtered_and_named_dateline_exempted(self):
        for desk in ("網搜小組", "編輯部", "生活中心", "娛樂中心", "大陸中心"):
            item = {
                "title": "陸網瘋傳這件事引發熱議",
                "summary": "近日微博流傳一段畫面引起網友討論。",
                "author": desk,
                "source": "某新聞",
                "url": "https://example.com/news/1",
            }
            self.assertTrue(is_filtered_desk_author(item), f"Expected {desk} to be filtered")
            self.assertTrue(is_junk_item(item))
            self.assertEqual(classify_junk_reason(item), "desk_author")

        # 內文含標準電頭格式時不應被誤殺，且可獲電頭加分
        cna_item = {
            "title": "立法院審查特別預算案 朝野聚焦財政紀律",
            "rss_text": "（中央社記者陳俊華台北19日電）立法院今天繼續審查相關預算...",
            "author": "編輯部",
            "source": "中央通訊社",
            "url": "https://www.cna.com.tw/news/aipl/202612190001.aspx",
        }
        self.assertTrue(has_standard_dateline(cna_item))
        self.assertFalse(is_filtered_desk_author(cna_item))
        self.assertFalse(is_junk_item(cna_item))

        reporter_item = {
            "title": "捷運延伸線環評初審通過",
            "summary": "記者陳家祥／台北報導 捷運延伸線今天通過環評審查。",
            "source": "自由時報",
            "url": "https://news.ltn.com.tw/news/politics/breakingnews/123",
        }
        self.assertTrue(has_standard_dateline(reporter_item))

    def test_url_channel_and_dateline_priority_weighting(self):
        deep_cna = {
            "title": "能源轉型深度專題調查",
            "rss_text": "（中央社記者王小明台北19日電）能源轉型進度追蹤...",
            "source": "中央通訊社",
            "feed_priority": 50,
            "url": "https://www.cna.com.tw/topic/newsworld/123",
        }
        intl_pts = {
            "title": "歐盟通過新人工智慧監管細則",
            "rss_text": "歐盟各國代表今日就規範架構達成共識。",
            "source": "公視新聞網",
            "feed_priority": 50,
            "url": "https://news.pts.org.tw/world/456",
        }
        plain_fallback = {
            "title": "地方活動周末登場",
            "summary": "市府宣布周末活動資訊。",
            "source": "Google新聞",
            "google_fallback": True,
            "google_hot_score": 10.0,
            "feed_priority": 60,
            "url": "https://news.google.com/rss/articles/xyz",
        }
        self.assertEqual(compute_url_channel_bonus(deep_cna["url"]), 4.0)
        self.assertEqual(compute_url_channel_bonus(intl_pts["url"]), 3.0)
        ordered = _sort_candidates_by_priority([plain_fallback, intl_pts, deep_cna])
        self.assertEqual(ordered[0]["title"], deep_cna["title"])
        self.assertGreater(ordered[0]["rss_priority_score"], ordered[1]["rss_priority_score"])
        self.assertGreater(ordered[1]["rss_priority_score"], ordered[2]["rss_priority_score"])


class TestHealthFarmAndMultiSourceGate(unittest.TestCase):
    def test_health_clickbait_blacklist_discards_directly(self):
        farm_cases = [
            {
                "title": "喝這杯恐洗腎！醫曝「5大地雷習慣」不改恐傷身",
                "summary": "醫師提醒日常生活中要多喝水。",
                "category": "健康",
                "source": "三立新聞網",
                "url": "https://www.setn.com/health/1",
            },
            {
                "title": "狂吃蔬菜也難降血糖！營養師揭3大飲食禁忌",
                "summary": "均衡飲食很重要。",
                "source": "早安健康",
                "url": "https://www.edh.tw/article/2",
            },
            {
                "title": "秋天養生怎麼吃？中醫建議多吃白色食物潤肺護腎",
                "summary": "秋冬季節交替要注意保暖與飲食養生。",
                "category": "健康",
                "source": "自由健康網",
                "url": "https://health.ltn.com.tw/article/3",
            },
        ]
        for case in farm_cases:
            self.assertTrue(is_health_or_lifestyle_farm(case), f"Should intercept farm case: {case['title']}")
            self.assertTrue(is_junk_item(case))

    def test_concrete_health_news_exempted_from_blacklist_and_gated_by_multisource(self):
        # 具「食藥署公告」新聞動詞，但若只有 1 家（含 4 篇 SETN 轉發收斂為 1 源），仍被多源門檻擋下
        setn_variants = [
            {
                "title": "食藥署公告某批號降血壓藥預防性下架回收",
                "summary": "食藥署公告批號藥品啟動預防性下架。",
                "category": "健康",
                "source": "SETN三立新聞網",
                "url": "https://www.setn.com/health/101",
            },
            {
                "title": "食藥署公告某批號降血壓藥預防性下架回收 on MSN",
                "summary": "食藥署公告批號藥品啟動預防性下架。",
                "category": "健康",
                "source": "MSN",
                "url": "https://www.msn.com/zh-tw/health/101",
            },
            {
                "title": "食藥署公告某批號降血壓藥預防性下架回收 - 三立新聞",
                "summary": "食藥署公告批號藥品啟動預防性下架。",
                "category": "健康",
                "source": "Yahoo奇摩新聞",
                "url": "https://tw.news.yahoo.com/101.html",
            },
            {
                "title": "食藥署公告某批號降血壓藥預防性下架回收／三立新聞網",
                "summary": "食藥署公告批號藥品啟動預防性下架。",
                "category": "健康",
                "source": "LINE TODAY",
                "url": "https://today.line.me/tw/v2/article/101",
            },
        ]
        for v in setn_variants:
            self.assertFalse(is_health_or_lifestyle_farm(v))

        kept_1, stats_1 = filter_candidates_by_strict_rules(setn_variants)
        self.assertEqual(kept_1, [])
        self.assertEqual(stats_1["breakdown"]["restricted_category_low_source"], 4)

        # 若有 2 家以上獨立母媒體（如中央社 + 公視），則放行進入主流程
        two_sources = [
            {
                "title": "食藥署公告某批號降血壓藥預防性下架回收",
                "summary": "（中央社記者沈佩瑤台北19日電）食藥署公告啟動預防性下架。",
                "category": "健康",
                "source": "中央通訊社",
                "url": "https://www.cna.com.tw/news/ahel/202612190010.aspx",
            },
            {
                "title": "某批號降血壓藥涉雜質 食藥署公告下架回收",
                "summary": "公視新聞網報導，食藥署公告要求廠商下架回收。",
                "category": "健康",
                "source": "公視新聞網",
                "url": "https://news.pts.org.tw/article/999",
            },
        ]
        kept_2, stats_2 = filter_candidates_by_strict_rules(two_sources)
        self.assertEqual(len(kept_2), 2)
        self.assertEqual(kept_2[0]["unique_publishers"], ["cna", "pts"])
        self.assertEqual(kept_2[0]["source_count"], 2)

    def test_single_source_entertainment_and_lifestyle_blocked_before_llm(self):
        cands = [
            {
                "title": "某韓團成員來台開唱 粉絲擠爆機場接機",
                "summary": "人氣韓團成員抵台引發追星人潮。",
                "source": "ETtoday星光雲",
                "url": "https://star.ettoday.net/news/123",
            },
            {
                "title": "週末打卡新去處 北市文創市集限時登場",
                "summary": "現場集結多攤特色美食與文創品牌。",
                "source": "聯合新聞網",
                "url": "https://udn.com/news/life/456",
            },
            {
                "title": "氣象署發布豪雨特報 雙北及基隆慎防積水",
                "rss_text": "（中央社記者張雄風台北19日電）中央氣象署下午針對雙北發布豪雨特報。",
                "source": "中央通訊社",
                "url": "https://www.cna.com.tw/news/ahel/202612190088.aspx",
            },
        ]
        kept, stats = filter_candidates_by_strict_rules(cands)
        # 娛樂單源與軟性生活單源被擋下；中央社 /ahel/ 氣象災防公共新聞不受誤殺
        self.assertEqual([it["title"] for it in kept], ["氣象署發布豪雨特報 雙北及基隆慎防積水"])
        self.assertEqual(stats["breakdown"]["restricted_category_low_source"], 2)

    def test_run_triage_blocks_farm_and_single_source_before_llm_calls(self):
        # 驗證在 run_triage 階段就被前置規則攔截，完全不會送入 Gemma 預篩與 Scout LLM（省下 token）
        collected = {
            "raw_items": [],
            "published_fps": [],
            "published_fp_meta": {},
            "filtered_out": 0,
            "deduped_count": 0,
            "candidates": [
                {
                    "title": "醫曝「6大地雷食物」狂吃也難防癌",
                    "summary": "健康生活建議。",
                    "category": "健康",
                    "source": "三立新聞網",
                    "url": "https://www.setn.com/health/777",
                },
                {
                    "title": "某藝人婚變傳聞引網熱議",
                    "summary": "娛樂中心報導。",
                    "author": "娛樂中心",
                    "source": "ETtoday",
                    "url": "https://star.ettoday.net/news/888",
                },
            ],
        }
        with patch("pipeline.triage.resolve_api_key", return_value="dummy-key"), \
             patch("pipeline.triage.create_genai_client", return_value=object()), \
             patch("pipeline.triage.load_prompt_text", return_value=("SYS", "prompts/scout.md")), \
             patch("pipeline.triage.call_gemma_semantic_judge") as mock_gemma, \
             patch("pipeline.triage.call_with_fallback_chain") as mock_scout:
            report = run_triage(
                collected=collected,
                hours=1,
                threshold=0.42,
                batch_size=12,
                max_integrate=2,
                summary_max_chars=120,
                enable_external_search=False,
                enable_pre_triage=True,
            )
        mock_gemma.assert_not_called()
        mock_scout.assert_not_called()
        self.assertEqual(report["strict_kept_count"], 0)
        self.assertEqual(report["pre_triage"]["status"], "skipped")
        self.assertEqual(report["total_usage"]["total_tokens"], 0)

    def test_apply_post_routing_converges_sources_and_weights(self):
        events = [
            {
                "fp": "1219_同一事件_三立多源",
                "title": "市政工程進度說明",
                "category": "政策",
                "to_edition": False,
                "primary": {
                    "source": "SETN三立新聞網",
                    "title": "市政工程進度說明",
                    "url": "https://www.setn.com/1",
                },
                "duplicates": [
                    {"source": "三立新聞網 on MSN", "title": "市政工程進度說明 on MSN", "url": "https://www.msn.com/1"},
                    {"source": "Yahoo奇摩新聞", "title": "市政工程進度說明 - 三立新聞", "url": "https://tw.news.yahoo.com/1"},
                ],
                "related_links": [],
            }
        ]
        routed = apply_post_routing(events)
        self.assertEqual(routed[0]["unique_publishers"], ["setn"])
        self.assertEqual(routed[0]["source_count"], 1)
        self.assertEqual(routed[0]["effective_source_count"], 1.0)


class TestPublisherRegistryAndRationalityFixes(unittest.TestCase):
    def test_publishers_json_integrity_and_aliases(self):
        repo_root = Path(__file__).resolve().parents[2]
        reg_path = repo_root / "profiles" / "zh-tw" / "publishers.json"
        raw = json.loads(reg_path.read_text(encoding="utf-8"))
        self.assertIn("aggregators", raw)
        self.assertIn("publishers", raw)

        agg_ids = [item["id"] for item in raw["aggregators"]]
        pub_ids = [item["id"] for item in raw["publishers"]]
        self.assertEqual(len(agg_ids), len(set(agg_ids)))
        self.assertEqual(len(pub_ids), len(set(pub_ids)))
        self.assertEqual(set(agg_ids) & set(pub_ids), set())

        loaded = get_publisher_registry()
        self.assertEqual(len(loaded["publishers"]), len(pub_ids))
        self.assertEqual(get_publisher_display_name("setn"), "三立新聞網")
        self.assertTrue(is_known_publisher_id("cna"))
        self.assertFalse(is_known_publisher_id("yahoo_news"))

    def test_common_typos_and_traditional_variant_folding(self):
        cases = {
            "壹頻新聞網": "nextapple",
            "EToday": "ettoday",
            "中時新問網": "chinatimes",
            "巨亨網": "cnyes",
            "今週刊": "businesstoday",
            "商業週刊": "businessweekly",
            "報道者": "twreporter",
            "滙流新聞網": "cnews",
            "臺灣電視台": "ttv",
            "臺視新聞": "ttv",
        }
        for variant, expected_id in cases.items():
            self.assertEqual(
                normalize_publisher_name(variant),
                expected_id,
                f"Expected variant {variant!r} -> {expected_id!r}",
            )

    def test_ascii_substring_anti_false_positive(self):
        # Short ASCII IDs/aliases like 'udn', 'rti', 'pts' must not match inside unrelated English words
        self.assertNotEqual(normalize_publisher_name("cloudnews"), "udn")
        self.assertNotEqual(normalize_publisher_name("article"), "rti")
        self.assertNotEqual(normalize_publisher_name("scripts"), "pts")
        self.assertNotEqual(normalize_publisher_name("etoday_random_tag"), "ettoday")

    def test_institutional_health_policy_news_not_marked_as_farm(self):
        policy_item = {
            "title": "急診壅塞 醫師公會籲檢討健保給付與急診制度",
            "summary": "醫師公會與衛福部討論急診壅塞現況與健保制度檢討。",
            "category": "健康",
            "source": "中央通訊社",
            "url": "https://www.cna.com.tw/news/ahel/202612190099.aspx",
        }
        self.assertFalse(is_health_or_lifestyle_farm(policy_item))
        # Single-source health item is still blocked by the multi-source >= 2 gate (unless corroborated)
        kept_1, stats_1 = filter_candidates_by_strict_rules([policy_item])
        self.assertEqual(kept_1, [])
        self.assertEqual(stats_1["breakdown"]["restricted_category_low_source"], 1)

    def test_collect_candidates_reports_direct_junk_breakdown(self):
        mock_raw = [
            {
                "title": "陸網瘋傳一段驚人影片",
                "summary": "微博網友熱議。",
                "author": "網搜小組",
                "source": "ETtoday",
                "url": "https://www.ettoday.net/news/1",
            },
            {
                "title": "醫曝「5大地雷習慣」狂吃也難防癌",
                "summary": "健康建議。",
                "category": "健康",
                "source": "早安健康",
                "url": "https://www.edh.tw/article/9",
            },
        ]
        with patch("pipeline.triage.load_published_history", return_value={"urls": set(), "fps": [], "fp_meta": {}}), \
             patch("pipeline.triage.fetch_recent_rss", return_value=(mock_raw, {"aggregator_items": [], "feeds": []})), \
             patch("pipeline.triage._process_google_hot_feed", return_value=([], [], {"total": 0, "matched_direct": 0, "already_published": 0, "fallback_added": 0})), \
             patch("pipeline.triage.print_run_report"):
            res = collect_candidates(hours=1, threshold=0.42)
        self.assertEqual(res["filtered_out"], 2)
        self.assertEqual(res["filter_breakdown"]["desk_author"], 1)
        self.assertEqual(res["filter_breakdown"]["health_farm"], 1)

    def test_publish_canonical_and_card_emit_publisher_ids(self):
        now = datetime(2026, 12, 19, 8, 0, tzinfo=timezone(timedelta_8 := __import__("datetime").timedelta(hours=8)))
        ev = {
            "title": "立法院三讀通過預算修正案",
            "category": "政治",
            "tag": "預算",
            "digest": "（中央社記者王小明台北19日電）立法院今日三讀通過相關修正案。",
            "primary": {
                "source": "中央通訊社",
                "title": "立法院三讀通過預算修正案",
                "url": "https://www.cna.com.tw/news/aipl/202612190001.aspx",
                "published_at": now.isoformat(),
            },
            "duplicates": [
                {"source": "公視新聞網", "title": "立法院預算修正案三讀", "url": "https://news.pts.org.tw/article/100"},
            ],
            "related_links": [],
        }
        canonical = _build_digest_canonical(ev, "1219_立院_預算", "morning", now, now, "articles/1219/test.json")
        self.assertEqual(canonical["primary_source"]["publisher_id"], "cna")
        self.assertEqual(canonical["publisher_ids"], ["cna", "pts"])
        self.assertEqual([s.get("publisher_id") for s in canonical["sources"]], ["cna", "pts"])
        card = _to_frontend_card(canonical)
        self.assertEqual(card["publisher_ids"], ["cna", "pts"])

    def test_tool_rss_extract_aggregator_meta_uses_registry(self):
        xml = """<item><title>重大政策定案／三立新聞網 on MSN</title><source url="https://www.msn.com">MSN</source><description></description></item>"""
        entry = ET.fromstring(xml)
        meta = _extract_aggregator_meta(entry, "重大政策定案／三立新聞網 on MSN")
        self.assertEqual(meta["clean_title"], "重大政策定案")
        self.assertEqual(meta["publisher"], "三立新聞網")


if __name__ == "__main__":
    unittest.main()
