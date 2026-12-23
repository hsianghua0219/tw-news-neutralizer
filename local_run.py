#!/usr/bin/env python3
"""本地一鍵初始化、新聞收集與靜態預覽啟動器。

職責：
- 自動載入 `.env`（若尚未設定 `STORAGE_MODE`，預設為 `local_json`）。
- 支援 `--init` 一鍵初始化 `.env` 與本地站點預覽工作區（`.local_site/`，絕不污染 Git 追蹤之 `docs/`）。
- 支援透過 `--profile <name>`（如 `zh-tw`、`zh-hk`、`en-us`、`global`）或 `--config <path>` 切換地區與媒體設定檔。
- 自動整合公版前端殼（`docs/`）＋選定套件覆寫（如 `profiles/zh-tw/frontend/`）＋公開設定（`site.config.json` 與 `publishers.json`）。
- 依參數執行單次收集管線、定時迴圈收集，或啟動本地無快取靜態預覽伺服器。
"""
from __future__ import annotations

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import shutil
import sys
import threading
import time
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
for _p in (str(SCRIPTS_DIR), str(REPO_ROOT)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from tools.tool_config import (  # noqa: E402
    export_public_site_config,
    get_frontend_shell_dir,
    get_site_config,
    list_available_profiles,
    load_local_env,
    reload_site_config,
)


class _NoCacheDocsHandler(SimpleHTTPRequestHandler):
    """靜態閱讀器請求處理器：確保 JSON 資料即時更新不吃瀏覽器舊快取。"""

    def __init__(self, *args: Any, directory: str | None = None, quiet: bool = False, **kwargs: Any) -> None:
        self._quiet = quiet
        super().__init__(*args, directory=directory, **kwargs)

    def end_headers(self) -> None:
        req_path = str(getattr(self, "path", "") or "").split("?", 1)[0].lower()
        if req_path.endswith(".json"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:
        if self._quiet:
            return
        super().log_message(format, *args)


class _ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="新聞彙整閱讀器本地一鍵初始化與預覽啟動工具（支援 profiles 地區切換與隔離工作區）"
    )
    parser.add_argument("--init", action="store_true", help="一鍵初始化本地 `.env` 設定與本地預覽目錄")
    parser.add_argument(
        "--profile",
        type=str,
        default="",
        help="切換內建地區套件（如 zh-tw、zh-hk、en-us、global）",
    )
    parser.add_argument(
        "--config",
        type=str,
        default="",
        help="自訂站點設定檔 JSON 路徑（例：profiles/zh-hk/site.config.json）",
    )
    parser.add_argument(
        "--docs-dir",
        type=str,
        default=".local_site",
        help="本地靜態頁面與輸出目錄（預設：.local_site，避免修改主線 docs/）",
    )
    parser.add_argument("--log-dir", type=str, default="output", help="運行日誌與暫存目錄（預設：output）")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="第一階段暫存檔路徑")
    parser.add_argument("--port", type=int, default=8080, help="本地預覽伺服器連接埠（預設：8080）")
    parser.add_argument("--bind", type=str, default="127.0.0.1", help="本地預覽伺服器綁定位址（預設：127.0.0.1）")

    mode_group = parser.add_mutually_exclusive_group()
    mode_group.add_argument("--once", action="store_true", help="執行一輪新聞收集後即結束（不常駐伺服器）")
    mode_group.add_argument("--loop", type=float, default=0.0, metavar="MINUTES", help="每隔 N 分鐘循環執行一次管線並持續提供預覽")
    mode_group.add_argument("--serve-only", action="store_true", help="僅啟動本地靜態閱讀器預覽伺服器，不執行收集管線")

    parser.add_argument("--no-serve", action="store_true", help="不啟動本地 HTTP 預覽伺服器")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="只執行第一階段摘要與線索分流")
    parser.add_argument("--summary", action="store_true", help="執行 24 小時焦點摘要管線")
    parser.add_argument("--full", action="store_true", help="執行完整管線（摘要＋正刊＋議題追蹤，預設行為）")
    parser.add_argument("--skip-topic", action="store_true", help="略過每日議題追蹤階段")
    parser.add_argument("--force-topic", action="store_true", help="強制執行議題追蹤（忽略每日一次限制）")
    parser.add_argument("--enable-fulltext", action="store_true", help="對搜尋連結啟用正文擷取與壓縮")
    parser.add_argument("--minutes", type=int, default=0, help="RSS 時間窗（分鐘；0 為自動計算）")
    parser.add_argument("--hours", type=int, default=None, help="RSS 時間窗（小時；若指定則覆寫 --minutes）")
    parser.add_argument("--max-integrate", type=int, default=2, help="第一階段最多處理批次數（0 為全數）")
    parser.add_argument("--max-editions", type=int, default=0, help="單輪新正刊上限（0 為由統一標準控管）")
    return parser


def has_configured_api_key() -> bool:
    for name in ("GEMINI_KEY_SCOUT", "GEMINI_API_KEY", "GEMINI_KEY_WRITER"):
        val = str(os.environ.get(name) or "").strip()
        if val:
            return True
    return False


def _upsert_env_lines(env_text: str, updates: dict[str, str]) -> str:
    lines = env_text.splitlines()
    handled: set[str] = set()
    new_lines: list[str] = []
    for raw in lines:
        stripped = raw.strip()
        matched_key = None
        for k in updates:
            if stripped.startswith(f"{k}=") or stripped.startswith(f"# {k}=") or stripped.startswith(f"#{k}="):
                matched_key = k
                break
        if matched_key and matched_key not in handled:
            new_lines.append(f"{matched_key}={updates[matched_key]}")
            handled.add(matched_key)
        else:
            new_lines.append(raw)
    for k, v in updates.items():
        if k not in handled:
            new_lines.append(f"{k}={v}")
    return "\n".join(new_lines).rstrip() + "\n"


def run_local_init(args: argparse.Namespace) -> Path:
    """建立或更新 `.env` 並設定選定 Profile / 金鑰，便於零門檻一鍵啟動。"""
    env_path = REPO_ROOT / ".env"
    example_path = REPO_ROOT / ".env.example"
    profiles = list_available_profiles()

    chosen_profile = str(getattr(args, "profile", "") or "").strip()
    chosen_config = str(getattr(args, "config", "") or "").strip()

    if not chosen_profile and not chosen_config and sys.stdin.isatty():
        print(f"可用的站點套件：{', '.join(profiles) or 'zh-tw'}")
        entered = input("請選擇要初始化的套件名稱 [預設 zh-tw]: ").strip()
        chosen_profile = entered or "zh-tw"
    elif not chosen_profile and not chosen_config:
        chosen_profile = str(os.environ.get("SITE_PROFILE") or "zh-tw").strip() or "zh-tw"

    base_text = (
        env_path.read_text(encoding="utf-8")
        if env_path.is_file()
        else (example_path.read_text(encoding="utf-8") if example_path.is_file() else "")
    )
    updates: dict[str, str] = {"STORAGE_MODE": "local_json"}
    if chosen_profile:
        updates["SITE_PROFILE"] = chosen_profile
    if chosen_config:
        updates["SITE_CONFIG"] = chosen_config

    if not has_configured_api_key() and sys.stdin.isatty():
        entered_key = input("請輸入 GEMINI_API_KEY（可直接按 Enter 留空稍後再填）: ").strip()
        if entered_key:
            updates["GEMINI_API_KEY"] = entered_key

    env_path.write_text(_upsert_env_lines(base_text, updates), encoding="utf-8")
    load_local_env(env_path, override=True)
    if chosen_profile:
        os.environ["SITE_PROFILE"] = chosen_profile
        os.environ.pop("SITE_CONFIG", None)
    if chosen_config:
        os.environ["SITE_CONFIG"] = chosen_config
    reload_site_config(chosen_config or None)

    print(f"[初始化] 已寫入本地環境設定：{env_path}")
    if not has_configured_api_key():
        print("[提醒] 尚未填入 GEMINI_API_KEY，後續正式收集前請編輯 .env 填入金鑰（測試抓取可加 --dry-run）。")
    return env_path


def prepare_local_site_dir(docs_dir: str | Path) -> Path:
    """
    將公版前端（`docs/`）＋選定套件覆寫（`frontend.shell_dir`）同步至本地預覽工作區（預設 `.local_site/`），
    同時匯出乾淨的 `site.config.json` 與 `publishers.json`，並保留既有的本地新聞資料（`articles/`、`editions/`）。
    """
    raw = Path(docs_dir)
    target_dir = raw.resolve() if raw.is_absolute() else (REPO_ROOT / raw).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)

    base_docs = (REPO_ROOT / "docs").resolve()
    skip_names = {
        "articles",
        "editions",
        "topics.json",
        "system_status.json",
        "intro_dashboard.json",
        "site.config.json",
        "publishers.json",
        "alerts.json",
    }

    if target_dir != base_docs and base_docs.is_dir():
        for entry in base_docs.iterdir():
            if entry.name in skip_names:
                continue
            dst = target_dir / entry.name
            if entry.is_dir():
                shutil.copytree(entry, dst, dirs_exist_ok=True)
            else:
                shutil.copy2(entry, dst)

    shell_dir = get_frontend_shell_dir()
    if shell_dir is not None and shell_dir.is_dir() and shell_dir.resolve() != target_dir:
        for entry in shell_dir.iterdir():
            if entry.name in skip_names:
                continue
            dst = target_dir / entry.name
            if entry.is_dir():
                shutil.copytree(entry, dst, dirs_exist_ok=True)
            else:
                shutil.copy2(entry, dst)

    export_public_site_config(target_dir)
    return target_dir


def ensure_api_key_ready(args: argparse.Namespace) -> None:
    if args.serve_only or args.dry_run:
        return
    if has_configured_api_key():
        return
    msg = (
        "[錯誤] 找不到可用的 Gemini API 金鑰（GEMINI_API_KEY / GEMINI_KEY_SCOUT / GEMINI_KEY_WRITER）。\n"
        "請依下列步驟設定後再重新執行：\n"
        "  1. python3 local_run.py --init（或 cp .env.example .env）\n"
        "  2. 在 .env 填入 GEMINI_API_KEY=<你的 Gemini API Key>\n"
        "  3. 若僅想先測試抓取流程不呼叫 AI，可加上 --dry-run；若只想預覽網頁，請使用 --serve-only。"
    )
    print(msg, file=sys.stderr)
    raise SystemExit(1)


def start_preview_server(
    docs_dir: str | Path,
    bind: str = "127.0.0.1",
    port: int = 8080,
    quiet: bool = False,
) -> tuple[_ReusableThreadingHTTPServer, threading.Thread, int]:
    target_dir = Path(docs_dir).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    handler = partial(_NoCacheDocsHandler, directory=str(target_dir), quiet=quiet)
    server = _ReusableThreadingHTTPServer((bind, int(port)), handler)
    bound_port = int(server.server_address[1])
    thread = threading.Thread(target=server.serve_forever, name="local-preview-http", daemon=True)
    thread.start()
    return server, thread, bound_port


def build_pipeline_argv(args: argparse.Namespace) -> list[str]:
    argv = [
        str(SCRIPTS_DIR / "pipeline" / "main.py"),
        "--docs-dir",
        str(args.docs_dir),
        "--log-dir",
        str(args.log_dir),
        "--digest-output",
        str(args.digest_output),
    ]
    if getattr(args, "profile", ""):
        argv.extend(["--profile", str(args.profile)])
    if args.config:
        argv.extend(["--config", str(args.config)])
    if args.dry_run:
        argv.append("--dry-run")
    elif args.digest:
        argv.append("--digest")
    elif args.summary:
        argv.append("--summary")
    else:
        argv.append("--full")

    if args.skip_topic:
        argv.append("--skip-topic")
    if args.force_topic:
        argv.append("--force-topic")
    if args.enable_fulltext:
        argv.append("--enable-fulltext")
    if args.minutes:
        argv.extend(["--minutes", str(args.minutes)])
    if args.hours is not None:
        argv.extend(["--hours", str(args.hours)])
    if args.max_integrate is not None:
        argv.extend(["--max-integrate", str(args.max_integrate)])
    if args.max_editions:
        argv.extend(["--max-editions", str(args.max_editions)])
    return argv


def run_pipeline_once(args: argparse.Namespace) -> int:
    from pipeline import main as pipeline_main_mod

    prev_argv = list(sys.argv)
    sys.argv = build_pipeline_argv(args)
    try:
        pipeline_main_mod.main()
        return 0
    except SystemExit as exc:
        code = exc.code
        return int(code) if isinstance(code, int) else (0 if code is None else 1)
    finally:
        sys.argv = prev_argv


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(line_buffering=True)
            except Exception:
                pass

    load_local_env()
    os.environ.setdefault("STORAGE_MODE", "local_json")

    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if args.init:
        run_local_init(args)

    if str(getattr(args, "profile", "") or "").strip():
        os.environ["SITE_PROFILE"] = str(args.profile).strip()
        os.environ.pop("SITE_CONFIG", None)
        reload_site_config()
    if str(args.config or "").strip():
        os.environ["SITE_CONFIG"] = str(args.config).strip()
        reload_site_config(args.config)
    elif not args.init:
        reload_site_config()

    site_dir = prepare_local_site_dir(args.docs_dir)
    cfg = get_site_config()
    brand_name = str((cfg.get("brand") or {}).get("name") or "News Reader")
    region_name = str((cfg.get("region") or {}).get("name") or "Global")
    tz_name = str((cfg.get("region") or {}).get("timezone") or "UTC")

    print(f"[設定] 站點：{brand_name}（地區：{region_name}｜時區：{tz_name}）")
    print(f"[設定] 本地預覽目錄已備妥：{site_dir}")

    if args.init and not (args.once or args.loop or args.serve_only or args.dry_run or args.digest or args.summary or args.full):
        return 0

    ensure_api_key_ready(args)

    server: _ReusableThreadingHTTPServer | None = None
    if not args.no_serve or args.serve_only:
        server, _thread, bound_port = start_preview_server(
            docs_dir=site_dir,
            bind=args.bind,
            port=args.port,
        )
        print(f"[預覽] 本地閱讀器已啟動：http://{args.bind}:{bound_port}/")

    exit_code = 0
    try:
        if args.serve_only:
            print("[預覽] 僅預覽模式執行中，按 Ctrl+C 結束。")
            while True:
                time.sleep(1.0)
        elif args.loop and args.loop > 0:
            interval_sec = max(60.0, float(args.loop) * 60.0)
            cycle = 0
            while True:
                cycle += 1
                print(f"\n[排程] 開始第 {cycle} 輪收集（間隔 {args.loop:g} 分鐘）...")
                code = run_pipeline_once(args)
                if code != 0:
                    print(f"[警告] 第 {cycle} 輪執行結束碼為 {code}，將於下個週期重試。")
                print(f"[排程] 等待 {args.loop:g} 分鐘後執行下一輪（按 Ctrl+C 結束）...")
                time.sleep(interval_sec)
        else:
            exit_code = run_pipeline_once(args)
            if server is not None and not args.once:
                print(f"[預覽] 收集完成，持續提供靜態預覽：http://{args.bind}:{server.server_address[1]}/（按 Ctrl+C 結束）")
                while True:
                    time.sleep(1.0)
    except KeyboardInterrupt:
        print("\n[結束] 收到中斷訊號，正在關閉本地服務...")
    finally:
        if server is not None:
            server.shutdown()
            server.server_close()

    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
