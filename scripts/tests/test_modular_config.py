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
                "STORAGE_MODE",
                "GEMINI_API_KEY",
                "GEMINI_KEY_SCOUT",
                "GEMINI_KEY_WRITER",
                "TEST_DOTENV_KEY",
                "TEST_DOTENV_KEEP",
            )
        }
        os.environ.pop("SITE_CONFIG", None)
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
        hk_path = REPO_ROOT / "examples" / "site.config.hk.json"
        os.environ["SITE_CONFIG"] = str(hk_path)
        cfg = tool_config.reload_site_config(hk_path)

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
        mingpao_feed = next(f for f in feeds if f["source"] == "明報即時新聞")
        self.assertTrue(
            any("hl=zh-HK" in u and "gl=HK" in u for u in mingpao_feed.get("fallback_urls", []))
        )

        # HK publisher registry overlay dynamically resolves RTHK & Ming Pao
        pub_id = tool_filter.extract_canonical_publisher(
            {"source": "RTHK", "url": "https://news.rthk.hk/rthk/ch/component/k2/123.htm"}
        )
        self.assertEqual(pub_id, "rthk")
        self.assertEqual(tool_filter.get_publisher_display_name(pub_id), "香港電台")

        # Hard-news civic trigger adapts to HK keywords
        self.assertTrue(tool_filter._matches_civic_hard_news("立法會三讀通過新交通條例"))

        # Prompt templating substitutes region without breaking legacy JSON field keys
        pre_triage_tpl = (REPO_ROOT / "prompts" / "pre_triage.md").read_text(encoding="utf-8")
        rendered_pre = tool_config.render_prompt_template(pre_triage_tpl, cfg=cfg)
        self.assertIn("香港", rendered_pre)
        self.assertNotIn("{{REGION_NAME}}", rendered_pre)

        scout_tpl = (REPO_ROOT / "prompts" / "scout.md").read_text(encoding="utf-8")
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

        hk_path = REPO_ROOT / "examples" / "site.config.hk.json"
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

    def test_local_run_cli_validation_and_static_preview_server(self) -> None:
        parser = local_run.build_arg_parser()
        args = parser.parse_args(["--config", "examples/site.config.hk.json", "--once", "--dry-run", "--port", "9090"])
        self.assertEqual(args.config, "examples/site.config.hk.json")
        self.assertTrue(args.once)
        self.assertTrue(args.dry_run)
        self.assertEqual(args.port, 9090)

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
        # 1. 預設台灣設定維持使用 prompts/* 與原台灣提示詞設計
        cfg_tw = tool_config.get_site_config()
        self.assertEqual(tool_config.get_prompt_profile(cfg_tw), "taiwan")
        for role, fname in (
            ("pre_triage", "prompts/pre_triage.md"),
            ("scout", "prompts/scout.md"),
            ("editor", "prompts/editor.md"),
            ("topic", "prompts/topic.md"),
            ("summary_round1", "prompts/summary_round1.md"),
            ("summary_round2", "prompts/summary_round2.md"),
            ("summary_incremental", "prompts/summary_incremental.md"),
        ):
            self.assertEqual(tool_config.get_prompt_file(role, cfg_tw), fname)

        tw_editor = (REPO_ROOT / "prompts" / "editor.md").read_text(encoding="utf-8")
        tw_scout = (REPO_ROOT / "prompts" / "scout.md").read_text(encoding="utf-8")
        self.assertIn("公視", tw_editor)
        self.assertIn("軍購特別預算", tw_scout)
        self.assertIn('"taiwan_relevant"', tw_scout)
        self.assertIn('"taiwan_relevant"', triage._build_edition_gate_instruction())

        # 2. 公版全球範本（examples/site.config.template.json）切換至 prompts/generic/* 且全英文、零中文／零台灣字眼
        tpl_path = REPO_ROOT / "examples" / "site.config.template.json"
        os.environ["SITE_CONFIG"] = str(tpl_path)
        cfg_tpl = tool_config.reload_site_config(tpl_path)
        self.assertEqual(tool_config.get_prompt_profile(cfg_tpl), "generic")
        self.assertFalse(tool_config.get_region_context(cfg_tpl)["relevance_required"])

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
            self.assertTrue(rel.startswith("prompts/generic/"), f"role={role} got {rel}")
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

        # 3. 僅覆寫極簡地區欄位（未指定 prompts）也應自動切至全英文公版提示詞，並帶入地區與輸出語言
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
            self.assertEqual(tool_config.get_prompt_file("scout", cfg_sg), "prompts/generic/scout.md")
            rendered_sg = tool_config.render_prompt_template(
                (REPO_ROOT / "prompts" / "generic" / "scout.md").read_text(encoding="utf-8"),
                cfg=cfg_sg,
            )
            self.assertIn("Singapore", rendered_sg)
            self.assertIn("English", rendered_sg)
            self.assertIsNone(cjk_re.search(rendered_sg))
            for tok in taiwan_bias_tokens:
                self.assertNotIn(tok, rendered_sg)

        # 4. 香港範本可透過英文公版提示詞指定輸出語言為繁體中文並帶入香港語境
        hk_path = REPO_ROOT / "examples" / "site.config.hk.json"
        os.environ["SITE_CONFIG"] = str(hk_path)
        cfg_hk = tool_config.reload_site_config(hk_path)
        self.assertEqual(tool_config.get_prompt_profile(cfg_hk), "generic")
        rendered_hk = tool_config.render_prompt_template(
            (REPO_ROOT / "prompts" / "generic" / "scout.md").read_text(encoding="utf-8"),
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


if __name__ == "__main__":
    unittest.main()
