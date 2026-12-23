import json
import os
from pathlib import Path
import re
import sys
import tempfile
import unittest
from urllib.request import urlopen

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[2]
for _p in (str(SCRIPTS_DIR), str(REPO_ROOT)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import local_run  # noqa: E402
from pipeline import summary_24h, triage  # noqa: E402
from tools import tool_config, tool_filter, tool_firestore  # noqa: E402


class TestModularConfig(unittest.TestCase):
    def setUp(self) -> None:
        self._orig_env = {
            k: os.environ.get(k)
            for k in (
                "SITE_CONFIG",
                "SITE_PROFILE",
                "STORAGE_MODE",
                "GEMINI_API_KEY",
                "GEMINI_KEY_SCOUT",
                "GEMINI_KEY_WRITER",
                "TEST_DOTENV_KEY",
                "TEST_DOTENV_KEEP",
            )
        }
        os.environ.pop("SITE_CONFIG", None)
        os.environ.pop("SITE_PROFILE", None)
        tool_config.reload_site_config()

    def tearDown(self) -> None:
        for k, v in self._orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        tool_config.reload_site_config()

    def test_load_local_env_parses_quotes_and_preserves_existing(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            env_path = Path(tmpdir) / ".env"
            env_path.write_text(
                '\n'.join(
                    [
                        "# comment line",
                        'TEST_DOTENV_KEY="hello-world"',
                        "export TEST_DOTENV_KEEP='from-file'",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            os.environ["TEST_DOTENV_KEEP"] = "already-set"
            os.environ.pop("TEST_DOTENV_KEY", None)

            parsed = tool_config.load_local_env(env_path)
            self.assertEqual(parsed["TEST_DOTENV_KEY"], "hello-world")
            self.assertEqual(os.environ.get("TEST_DOTENV_KEY"), "hello-world")
            self.assertEqual(os.environ.get("TEST_DOTENV_KEEP"), "already-set")

            missing = tool_config.load_local_env(Path(tmpdir) / ".env.missing")
            self.assertEqual(missing, {})

    def test_default_site_config_preserves_taiwan_defaults(self) -> None:
        cfg = tool_config.get_site_config()
        self.assertEqual(cfg["brand"]["name"], "臺灣觀聞摘錄")
        self.assertEqual(cfg["brand"]["english_name"], "T.O.N.E.R.")
        self.assertEqual(tool_config.get_timezone_name(cfg), "Asia/Taipei")

        feeds = tool_config.get_rss_feeds(cfg)
        feed_names = [f["source"] for f in feeds]
        self.assertIn("公視新聞網", feed_names)
        self.assertIn("中央通訊社", feed_names)

        ctx = tool_config.get_region_context(cfg)
        self.assertEqual(ctx["region_name"], "台灣")
        self.assertEqual(ctx["bing_mkt"], "zh-TW")
        self.assertEqual(ctx["google_gl"], "TW")

    def test_hk_example_config_switches_region_feeds_publishers_and_prompts(self) -> None:
        hk_path = REPO_ROOT / "profiles" / "zh-hk" / "site.config.json"
        os.environ["SITE_PROFILE"] = "zh-hk"
        cfg = tool_config.reload_site_config()
        self.assertEqual(tool_config.resolve_site_config_path(), hk_path.resolve())

        self.assertEqual(cfg["brand"]["name"], "香江觀聞摘錄")
        self.assertEqual(tool_config.get_timezone_name(cfg), "Asia/Hong_Kong")

        ctx = tool_config.get_region_context(cfg)
        self.assertEqual(ctx["region_name"], "香港")
        self.assertEqual(ctx["bing_mkt"], "zh-HK")
        self.assertEqual(ctx["google_gl"], "HK")
        self.assertIn("立法會", ctx["hard_news_keywords"])
        self.assertIn("港府", ctx["dedup_stop_words"])

        feeds = tool_config.get_rss_feeds(cfg)
        feed_names = [f["source"] for f in feeds]
        self.assertIn("香港電台 RTHK 本地新聞", feed_names)
        self.assertIn("明報即時新聞", feed_names)
        self.assertNotIn("公視新聞網", feed_names)
        self.assertNotIn("中央通訊社", feed_names)
        mingpao_feed = next(f for f in feeds if f["source"] == "明報即時新聞")
        self.assertTrue(
            any("hl=zh-HK" in u and "gl=HK" in u for u in mingpao_feed.get("fallback_urls", []))
        )

        # HK publisher registry overlay dynamically resolves RTHK & does not leak Taiwan publishers
        pub_id = tool_filter.extract_canonical_publisher(
            {"source": "RTHK", "url": "https://news.rthk.hk/rthk/ch/component/k2/123.htm"}
        )
        self.assertEqual(pub_id, "rthk")
        self.assertEqual(tool_filter.get_publisher_display_name(pub_id), "香港電台")
        self.assertFalse(tool_filter.is_known_publisher_id("cna"))
        self.assertFalse(tool_filter.is_known_publisher_id("setn"))

        # Hard-news civic trigger adapts to HK keywords
        self.assertTrue(tool_filter._matches_civic_hard_news("立法會三讀通過新交通條例"))

        # Prompt templating substitutes region without breaking legacy JSON field keys
        pre_triage_tpl = (REPO_ROOT / "profiles" / "zh-tw" / "prompts" / "pre_triage.md").read_text(encoding="utf-8")
        rendered_pre = tool_config.render_prompt_template(pre_triage_tpl, cfg=cfg)
        self.assertIn("香港", rendered_pre)
        self.assertNotIn("{{REGION_NAME}}", rendered_pre)

        scout_tpl = (REPO_ROOT / "profiles" / "zh-tw" / "prompts" / "scout.md").read_text(encoding="utf-8")
        rendered_scout = tool_config.render_prompt_template(scout_tpl, cfg=cfg)
        self.assertIn("香港", rendered_scout)
        self.assertIn('"taiwan_relevant"', rendered_scout)
        self.assertNotIn("{{REGION_NAME}}", rendered_scout)

        # Triage stop bigrams & gate prompt adapt dynamically
        self.assertIn("港府", triage._get_dedup_stop_bigrams())
        self.assertIn("香港", triage._build_region_gate_instruction())

        # Summary 24h queries adapt dynamically
        qmap = tool_config.get_summary_24h_queries("2026-12-23")
        self.assertTrue(any("香港" in q for q in qmap["round1"]))

    def test_export_public_site_config_strips_secrets_and_supports_local_json_mode(self) -> None:
        os.environ["GEMINI_API_KEY"] = "secret-test-key-should-never-export"
        os.environ["STORAGE_MODE"] = "local_json"
        self.assertEqual(tool_firestore.get_storage_mode(), "local_json")
        self.assertFalse(tool_firestore.is_firestore_configured())

        hk_path = REPO_ROOT / "profiles" / "zh-hk" / "site.config.json"
        with tempfile.TemporaryDirectory() as tmpdir:
            out_path = tool_config.export_public_site_config(tmpdir, config_path=hk_path)
            raw_text = out_path.read_text(encoding="utf-8")
            self.assertNotIn("secret-test-key-should-never-export", raw_text)
            self.assertNotIn("GEMINI_API_KEY", raw_text)
            exported = json.loads(raw_text)
            self.assertEqual(exported["brand"]["name"], "香江觀聞摘錄")
            self.assertEqual(exported["region"]["timezone"], "Asia/Hong_Kong")
            self.assertEqual(exported["frontend"]["alerts"]["enabled"], False)
            self.assertTrue(exported["sources"]["publishers"])
            self.assertTrue(exported["sources"]["feeds"])

            pub_out = Path(tmpdir) / "publishers.json"
            self.assertTrue(pub_out.is_file())
            pub_ids = {p["id"] for p in json.loads(pub_out.read_text(encoding="utf-8")).get("publishers") or []}
            self.assertIn("rthk", pub_ids)
            self.assertNotIn("cna", pub_ids)

    def test_local_run_cli_validation_and_static_preview_server(self) -> None:
        parser = local_run.build_arg_parser()
        args = parser.parse_args(["--profile", "en-us", "--once", "--dry-run", "--port", "9090"])
        self.assertEqual(args.profile, "en-us")
        self.assertEqual(args.docs_dir, ".local_site")
        self.assertTrue(args.once)
        self.assertTrue(args.dry_run)
        self.assertEqual(args.port, 9090)

        args_cfg = parser.parse_args(["--config", "profiles/zh-hk/site.config.json", "--init"])
        self.assertEqual(args_cfg.config, "profiles/zh-hk/site.config.json")
        self.assertTrue(args_cfg.init)

        # Missing keys must fail when running live pipeline, pass in dry-run / serve-only
        os.environ.pop("GEMINI_API_KEY", None)
        os.environ.pop("GEMINI_KEY_SCOUT", None)
        os.environ.pop("GEMINI_KEY_WRITER", None)

        live_args = parser.parse_args(["--once"])
        with self.assertRaises(SystemExit) as ctx:
            local_run.ensure_api_key_ready(live_args)
        self.assertEqual(ctx.exception.code, 1)

        local_run.ensure_api_key_ready(parser.parse_args(["--dry-run", "--once"]))
        local_run.ensure_api_key_ready(parser.parse_args(["--serve-only"]))

        # Ephemeral static preview server serves index.html & site.config.json with no-store on JSON
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_docs = Path(tmpdir)
            (tmp_docs / "index.html").write_text("<html><body>OK</body></html>", encoding="utf-8")
            tool_config.export_public_site_config(tmp_docs)

            server, _thread, bound_port = local_run.start_preview_server(
                tmp_docs, bind="127.0.0.1", port=0, quiet=True
            )
            try:
                with urlopen(f"http://127.0.0.1:{bound_port}/index.html", timeout=3) as resp_html:
                    self.assertEqual(resp_html.status, 200)
                    self.assertIn("OK", resp_html.read().decode("utf-8"))

                with urlopen(f"http://127.0.0.1:{bound_port}/site.config.json", timeout=3) as resp_json:
                    self.assertEqual(resp_json.status, 200)
                    cache_ctrl = resp_json.headers.get("Cache-Control", "")
                    self.assertIn("no-store", cache_ctrl)
                    data = json.loads(resp_json.read().decode("utf-8"))
                    self.assertEqual(data["brand"]["name"], "臺灣觀聞摘錄")
            finally:
                server.shutdown()
                server.server_close()

    def test_taiwan_prompts_preserved_and_generic_prompts_eliminate_taiwan_bias(self) -> None:
        # 1. 預設台灣設定（profiles/zh-tw）維持使用 profiles/zh-tw/prompts/* 與原台灣提示詞設計
        cfg_tw = tool_config.get_site_config()
        self.assertEqual(tool_config.get_prompt_profile(cfg_tw), "taiwan")
        for role, fname in (
            ("pre_triage", "profiles/zh-tw/prompts/pre_triage.md"),
            ("scout", "profiles/zh-tw/prompts/scout.md"),
            ("editor", "profiles/zh-tw/prompts/editor.md"),
            ("topic", "profiles/zh-tw/prompts/topic.md"),
            ("summary_round1", "profiles/zh-tw/prompts/summary_round1.md"),
            ("summary_round2", "profiles/zh-tw/prompts/summary_round2.md"),
            ("summary_incremental", "profiles/zh-tw/prompts/summary_incremental.md"),
        ):
            self.assertEqual(tool_config.get_prompt_file(role, cfg_tw), fname)

        tw_editor = (REPO_ROOT / "profiles" / "zh-tw" / "prompts" / "editor.md").read_text(encoding="utf-8")
        tw_scout = (REPO_ROOT / "profiles" / "zh-tw" / "prompts" / "scout.md").read_text(encoding="utf-8")
        self.assertIn("公視", tw_editor)
        self.assertIn("軍購特別預算", tw_scout)
        self.assertIn('"taiwan_relevant"', tw_scout)
        self.assertIn('"taiwan_relevant"', triage._build_edition_gate_instruction())

        # 2. 公版全球範本（profiles/global/site.config.json）切換至根目錄 prompts/* 且全英文、零中文／零台灣字眼
        tpl_path = REPO_ROOT / "profiles" / "global" / "site.config.json"
        os.environ["SITE_CONFIG"] = str(tpl_path)
        cfg_tpl = tool_config.reload_site_config(tpl_path)
        self.assertEqual(tool_config.get_prompt_profile(cfg_tpl), "generic")
        self.assertFalse(tool_config.get_region_context(cfg_tpl)["relevance_required"])
        tpl_pub_ids = {p["id"] for p in tool_filter.get_publisher_registry()["publishers"]}
        self.assertIn("bbc", tpl_pub_ids)
        self.assertNotIn("cna", tpl_pub_ids)
        self.assertNotIn("setn", tpl_pub_ids)

        taiwan_bias_tokens = (
            "台灣", "臺灣", "公視", "立法院", "行政院", "食藥署", "健保",
            "軍購", "Dcard", "PTT", "taiwan_relevant", "taiwan_link", "繁中", "僅審tw",
        )
        cjk_re = re.compile(r"[\u4e00-\u9fff]")
        for role in (
            "pre_triage", "scout", "editor", "topic",
            "summary_round1", "summary_round2", "summary_incremental",
        ):
            rel = tool_config.get_prompt_file(role, cfg_tpl)
            self.assertTrue(rel.startswith("prompts/") and not rel.startswith("prompts/generic/"), f"role={role} got {rel}")
            raw_tpl = (REPO_ROOT / rel).read_text(encoding="utf-8")
            self.assertIsNone(cjk_re.search(raw_tpl), f"unexpected CJK character in raw generic template {rel}")
            rendered = tool_config.render_prompt_template(
                raw_tpl,
                extra_vars={
                    "current_time": "2026-12-23 12:00",
                    "CURRENT_DATE_LOCAL": "2026-12-23",
                },
                cfg=cfg_tpl,
            )
            self.assertNotIn("{{REGION_", rendered, f"unresolved REGION placeholder in {rel}")
            self.assertIsNone(cjk_re.search(rendered), f"unexpected CJK character in rendered template {rel}")
            for tok in taiwan_bias_tokens:
                self.assertNotIn(tok, rendered, f"unexpected Taiwan-specific token {tok!r} in {rel}")

        global_gate = triage._build_edition_gate_instruction()
        self.assertIn("region_relevant", global_gate)
        self.assertIn("no single-country restriction", global_gate)
        for instr_name, instr_text in (
            ("edition_gate", global_gate),
            ("region_gate", triage._build_region_gate_instruction()),
            ("dedup_judge", triage._build_dedup_judge_instruction()),
            ("dedup_batch_judge", triage._build_dedup_batch_judge_instruction()),
        ):
            self.assertIsNone(cjk_re.search(instr_text), f"unexpected CJK in generic {instr_name}")
            for tok in taiwan_bias_tokens:
                self.assertNotIn(tok, instr_text, f"unexpected Taiwan token {tok!r} in {instr_name}")

        # 3. 僅覆寫極簡地區欄位（未指定 prompts / sources / weather）也應自動切至全英文公版提示詞且不混入台灣設定
        with tempfile.TemporaryDirectory() as tmpdir:
            min_cfg_path = Path(tmpdir) / "site.config.sg.json"
            min_cfg_path.write_text(
                json.dumps(
                    {"region": {"id": "sg", "name": "Singapore", "language": "English"}},
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            os.environ["SITE_CONFIG"] = str(min_cfg_path)
            cfg_sg = tool_config.reload_site_config(min_cfg_path)
            self.assertEqual(tool_config.get_prompt_profile(cfg_sg), "generic")
            self.assertEqual(tool_config.get_prompt_file("scout", cfg_sg), "prompts/scout.md")
            self.assertEqual(tool_config.get_rss_feeds(cfg_sg), [])
            self.assertFalse(cfg_sg["frontend"]["weather"]["enabled"])
            self.assertFalse(cfg_sg["frontend"]["alerts"]["enabled"])
            self.assertEqual(tool_filter.get_publisher_registry()["publishers"], [])
            rendered_sg = tool_config.render_prompt_template(
                (REPO_ROOT / "prompts" / "scout.md").read_text(encoding="utf-8"),
                cfg=cfg_sg,
            )
            self.assertIn("Singapore", rendered_sg)
            self.assertIn("English", rendered_sg)
            self.assertIsNone(cjk_re.search(rendered_sg))
            for tok in taiwan_bias_tokens:
                self.assertNotIn(tok, rendered_sg)

        # 4. 香港範本可透過英文公版提示詞指定輸出語言為繁體中文並帶入香港語境
        hk_path = REPO_ROOT / "profiles" / "zh-hk" / "site.config.json"
        os.environ["SITE_CONFIG"] = str(hk_path)
        cfg_hk = tool_config.reload_site_config(hk_path)
        self.assertEqual(tool_config.get_prompt_profile(cfg_hk), "generic")
        rendered_hk = tool_config.render_prompt_template(
            (REPO_ROOT / "prompts" / "scout.md").read_text(encoding="utf-8"),
            cfg=cfg_hk,
        )
        self.assertIn("OUTPUT LANGUAGE", rendered_hk)
        self.assertIn("繁體中文", rendered_hk)
        self.assertIn("香港", rendered_hk)

        # 5. _normalize_category 支援英文公版分類正規化回標準六大分類
        self.assertEqual(triage._normalize_category("Politics"), "政治")
        self.assertEqual(triage._normalize_category("Policy"), "政策")
        self.assertEqual(triage._normalize_category("Livelihood"), "民生")
        self.assertEqual(triage._normalize_category("Economy"), "民生")
        self.assertEqual(triage._normalize_category("Society"), "社會")
        self.assertEqual(triage._normalize_category("Technology"), "科技")
        self.assertEqual(triage._normalize_category("World"), "國際")

        # 6. _parse_scout_entries 能相容讀取英文公版輸出的 region_relevant / region_link 與英文分類
        normalized, adv_skipped = triage._parse_scout_entries(json.dumps([
            {
                "match_existing": False,
                "action": "new",
                "fp": "1223_MRT_Budget",
                "primary_id": "N1",
                "duplicate_ids": [],
                "category": "Policy",
                "tag": "Transit",
                "title": "Singapore reviews rail extension budget and fare structure",
                "digest": "Transport Ministry submits new rail budget report to parliament.",
                "region_relevant": True,
                "region_link": "SG transit policy",
                "promote_to_edition": True,
                "search_keywords": ["Singapore MRT budget"],
            }
        ], ensure_ascii=False))
        self.assertEqual(adv_skipped, 0)
        self.assertEqual(len(normalized), 1)
        self.assertEqual(normalized[0]["category"], "政策")
        self.assertTrue(normalized[0]["taiwan_relevant"])
        self.assertEqual(normalized[0]["taiwan_link"], "SG transit policy")

    def test_branch_sync_assemble_site_default_online_mode_without_site_config(self) -> None:
        from pipeline import branch_sync

        os.environ.pop("SITE_CONFIG", None)
        tool_config.reload_site_config()

        with tempfile.TemporaryDirectory() as tmpdir:
            ws = Path(tmpdir)
            main_docs = ws / "main_docs"
            archive_dir = ws / "archive_repo"
            today_dir = ws / "today_repo"
            main_docs.mkdir()
            archive_dir.mkdir()
            today_dir.mkdir()
            (main_docs / "index.html").write_text("<html><body>OK</body></html>", encoding="utf-8")

            # Case 1: main_docs already has site.config.json and SITE_CONFIG is unset
            tool_config.export_public_site_config(main_docs)
            out_site1 = ws / "site_with_existing_cfg"
            summary1 = branch_sync.assemble_pages_site(main_docs, archive_dir, today_dir, out_site1)
            self.assertEqual(summary1["site_dir"], out_site1.as_posix())
            self.assertTrue((out_site1 / "index.html").is_file())
            self.assertTrue((out_site1 / "site.config.json").is_file())

            # Case 2: main_docs lacks site.config.json and --site-dir is relative from a parent CWD (CI layout)
            (main_docs / "site.config.json").unlink()
            orig_cwd = Path.cwd()
            try:
                os.chdir(ws)
                rel_site = Path("_site_rel")
                branch_sync.assemble_pages_site(Path("main_docs"), Path("archive_repo"), Path("today_repo"), rel_site)
                self.assertTrue((ws / "_site_rel" / "site.config.json").is_file())
                exported = json.loads((ws / "_site_rel" / "site.config.json").read_text(encoding="utf-8"))
                self.assertEqual(exported["brand"]["name"], "臺灣觀聞摘錄")
            finally:
                os.chdir(orig_cwd)

    def test_profiles_en_us_isolation_frontend_overlay_and_branch_init(self) -> None:
        from pipeline import branch_sync

        self.assertEqual(tool_config.list_available_profiles(), ["en-us", "global", "zh-hk", "zh-tw"])

        # en-us profile must stay pure English with zero Taiwan leakage
        os.environ["SITE_PROFILE"] = "en-us"
        cfg_us = tool_config.reload_site_config()
        self.assertEqual(cfg_us["brand"]["name"], "U.S. News Excerpt Observer")
        self.assertEqual(tool_config.get_timezone_name(cfg_us), "America/New_York")
        self.assertIsNone(tool_config.get_frontend_shell_dir(cfg_us))
        self.assertEqual(tool_filter.get_publisher_registry()["publishers"][0]["id"], "npr")
        self.assertFalse(tool_filter.is_known_publisher_id("cna"))
        self.assertNotIn("公視新聞網", [f["source"] for f in tool_config.get_rss_feeds(cfg_us)])

        # Frontend overlay & branch initialization
        with tempfile.TemporaryDirectory() as tmpdir:
            ws = Path(tmpdir)
            today_dir = ws / "today_repo"
            archive_dir = ws / "archive_repo"
            init_res = branch_sync.init_data_branches(today_dir, archive_dir)
            self.assertIn("manifest.json", init_res["archive_created"])
            self.assertIn("data/meta.json", init_res["today_created"])

            # Idempotent: existing archive/today files must not be overwritten
            sentinel = {"v": 2, "days": {"2026-12-22": {"count": 7}}}
            (archive_dir / "manifest.json").write_text(json.dumps(sentinel), encoding="utf-8")
            init_res2 = branch_sync.init_data_branches(today_dir, archive_dir)
            self.assertEqual(init_res2["archive_created"], [])
            self.assertEqual(init_res2["today_created"], [])
            self.assertEqual(json.loads((archive_dir / "manifest.json").read_text(encoding="utf-8")), sentinel)

            # assemble-site for en-us keeps generic docs/index.html (no cat mascot SVG)
            us_site = ws / "site_us"
            branch_sync.assemble_pages_site(REPO_ROOT / "docs", archive_dir, today_dir, us_site)
            us_html = (us_site / "index.html").read_text(encoding="utf-8")
            self.assertNotIn("brand-cat-logo", us_html)
            us_cfg = json.loads((us_site / "site.config.json").read_text(encoding="utf-8"))
            self.assertEqual(us_cfg["brand"]["name"], "U.S. News Excerpt Observer")
            us_pubs = {p["id"] for p in json.loads((us_site / "publishers.json").read_text(encoding="utf-8")).get("publishers") or []}
            self.assertIn("npr", us_pubs)
            self.assertNotIn("cna", us_pubs)

            # assemble-site for default zh-tw overlays profiles/zh-tw/frontend (mascot + PWA icons)
            os.environ.pop("SITE_PROFILE", None)
            tool_config.reload_site_config()
            tw_site = ws / "site_tw"
            branch_sync.assemble_pages_site(REPO_ROOT / "docs", archive_dir, today_dir, tw_site)
            tw_html = (tw_site / "index.html").read_text(encoding="utf-8")
            self.assertIn("brand-cat-logo", tw_html)
            self.assertTrue((tw_site / "pwa-192x192.png").is_file())
            tw_cfg = json.loads((tw_site / "site.config.json").read_text(encoding="utf-8"))
            self.assertEqual(tw_cfg["brand"]["name"], "臺灣觀聞摘錄")
            tw_pubs = {p["id"] for p in json.loads((tw_site / "publishers.json").read_text(encoding="utf-8")).get("publishers") or []}
            self.assertIn("cna", tw_pubs)

            # prepare_local_site_dir syncs isolated preview dir without touching repo docs/
            os.environ["SITE_PROFILE"] = "en-us"
            tool_config.reload_site_config()
            local_ws = ws / "local_preview"
            out_dir = local_run.prepare_local_site_dir(local_ws)
            self.assertEqual(out_dir, local_ws.resolve())
            self.assertTrue((local_ws / "index.html").is_file())
            self.assertNotIn("brand-cat-logo", (local_ws / "index.html").read_text(encoding="utf-8"))
            self.assertEqual(
                json.loads((local_ws / "site.config.json").read_text(encoding="utf-8"))["brand"]["name"],
                "U.S. News Excerpt Observer",
            )
            self.assertFalse((REPO_ROOT / "docs" / "site.config.json").exists())
            self.assertFalse((REPO_ROOT / "docs" / "publishers.json").exists())

    def test_local_run_upsert_env_lines(self) -> None:
        raw = "# GEMINI_API_KEY=\nSITE_PROFILE=zh-tw\nSTORAGE_MODE=local_json\n"
        updated = local_run._upsert_env_lines(raw, {"SITE_PROFILE": "en-us", "GEMINI_API_KEY": "abc"})
        self.assertIn("SITE_PROFILE=en-us", updated)
        self.assertIn("GEMINI_API_KEY=abc", updated)
        self.assertIn("STORAGE_MODE=local_json", updated)

    def test_alerts_csv_for_taiwan_and_rss_for_generic_profiles(self) -> None:
        from datetime import datetime, timezone
        from unittest.mock import patch
        from pipeline import branch_sync
        from tools import tool_rss

        # 1. zh-tw must keep Google Sheets published CSV (not direct CORS-blocked NCDR endpoint)
        os.environ.pop("SITE_PROFILE", None)
        os.environ.pop("SITE_CONFIG", None)
        tw_cfg = tool_config.reload_site_config()
        tw_alerts = tool_config.get_alerts_config(tw_cfg)
        self.assertTrue(tw_alerts["enabled"])
        self.assertEqual(tw_alerts["mode"], "csv")
        self.assertTrue(tw_alerts["csv_url"].startswith("https://docs.google.com/spreadsheets/"))
        self.assertIn("output=csv", tw_alerts["csv_url"])
        self.assertNotIn("alerts.ncdr.nat.gov.tw", tw_alerts["csv_url"])
        self.assertEqual(tw_alerts["rss_url"], "")

        # CSV mode must not emit alerts.json
        with tempfile.TemporaryDirectory() as tmpdir:
            self.assertIsNone(tool_rss.export_rss_alerts(tmpdir, cfg=tw_cfg))
            self.assertFalse((Path(tmpdir) / "alerts.json").exists())

        # 2. zh-hk / en-us / global must default to RSS mode
        for profile in ("zh-hk", "en-us", "global"):
            os.environ["SITE_PROFILE"] = profile
            cfg_p = tool_config.reload_site_config()
            acfg = tool_config.get_alerts_config(cfg_p)
            self.assertEqual(acfg["mode"], "rss", f"expected rss mode for {profile}")
            self.assertEqual(acfg["csv_url"], "", f"expected empty csv_url for {profile}")
            self.assertEqual(acfg["rss_url"], "", f"expected empty rss_url for {profile}")

        # 3. parse_alerts_xml supports RSS 2.0 and Atom/CAP entries with namespace-agnostic tags
        ref_dt = datetime(2026, 12, 23, 12, 0, 0, tzinfo=timezone.utc)
        sample_rss = """<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0"><channel><title>Alerts</title>
          <item>
            <guid>rss-1</guid>
            <title>Storm Watch</title>
            <category>Weather</category>
            <pubDate>Wed, 23 Dec 2026 11:00:00 GMT</pubDate>
            <description><![CDATA[<p>Heavy rain expected.</p>]]></description>
            <link>https://example.org/alerts/1</link>
          </item>
        </channel></rss>"""
        parsed_rss = tool_rss.parse_alerts_xml(sample_rss, source_name="City Alerts", now_dt=ref_dt)
        self.assertEqual(len(parsed_rss), 1)
        self.assertEqual(parsed_rss[0]["id"], "rss-1")
        self.assertEqual(parsed_rss[0]["category"], "Weather")
        self.assertEqual(parsed_rss[0]["summary"], "Heavy rain expected.")
        self.assertEqual(parsed_rss[0]["url"], "https://example.org/alerts/1")
        self.assertTrue(parsed_rss[0]["isActive"])

        sample_atom = """<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom" xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
          <entry>
            <id>cap-active</id>
            <title>Heat Advisory</title>
            <updated>2026-12-23T11:30:00Z</updated>
            <category term="Health">Health</category>
            <author><name>Health Dept</name></author>
            <summary>Stay hydrated.</summary>
            <link rel="alternate" href="https://example.org/cap/active.xml" />
            <cap:effective>2026-12-23T10:00:00Z</cap:effective>
            <cap:expires>2026-12-23T18:00:00Z</cap:expires>
          </entry>
          <entry>
            <id>cap-expired</id>
            <title>Old Flood Notice</title>
            <updated>2026-12-23T06:00:00Z</updated>
            <cap:expires>2026-12-23T08:00:00Z</cap:expires>
            <summary>Cleared.</summary>
          </entry>
        </feed>"""
        parsed_atom = tool_rss.parse_alerts_xml(sample_atom, source_name="Public Alerts", now_dt=ref_dt)
        self.assertEqual([x["id"] for x in parsed_atom], ["cap-active", "cap-expired"])
        self.assertTrue(parsed_atom[0]["isActive"])
        self.assertFalse(parsed_atom[0]["isExpired"])
        self.assertTrue(parsed_atom[1]["isExpired"])
        self.assertFalse(parsed_atom[1]["isActive"])

        # 4. export_rss_alerts writes alerts.json and assemble_pages_site propagates it
        custom_rss_cfg = {
            "brand": {"name": "Test Alerts"},
            "region": {"id": "custom", "name": "Test", "timezone": "UTC", "locale": "en"},
            "frontend": {
                "alerts": {
                    "enabled": True,
                    "mode": "rss",
                    "title": "City Alerts",
                    "source_name": "City Met",
                    "rss_url": "https://example.org/alerts.xml",
                    "max_items": 10,
                }
            },
        }
        with tempfile.TemporaryDirectory() as tmpdir:
            ws = Path(tmpdir)
            out_dir = ws / "local_docs"
            with patch.object(tool_rss, "_http_get_bytes", return_value=sample_atom.encode("utf-8")):
                alerts_path = tool_rss.export_rss_alerts(out_dir, cfg=custom_rss_cfg, now_dt=ref_dt)
            self.assertIsNotNone(alerts_path)
            payload = json.loads(alerts_path.read_text(encoding="utf-8"))
            self.assertEqual(payload["mode"], "rss")
            self.assertEqual(payload["source_name"], "City Met")
            self.assertEqual(len(payload["alerts"]), 2)

            archive_dir = ws / "archive_repo"
            today_dir = ws / "today_repo"
            site_dir = ws / "site"
            (today_dir / "data").mkdir(parents=True)
            archive_dir.mkdir(parents=True)
            (today_dir / "data" / "alerts.json").write_text(alerts_path.read_text(encoding="utf-8"), encoding="utf-8")
            branch_sync.assemble_pages_site(REPO_ROOT / "docs", archive_dir, today_dir, site_dir)
            self.assertTrue((site_dir / "alerts.json").is_file())
            self.assertEqual(json.loads((site_dir / "alerts.json").read_text(encoding="utf-8"))["source_name"], "City Met")


if __name__ == "__main__":
    unittest.main()
