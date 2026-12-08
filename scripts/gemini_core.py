from __future__ import annotations

from datetime import datetime
import json
import os
from pathlib import Path
import re
import time
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from zoneinfo import ZoneInfo

from google import genai
from google.genai import errors, types

from dedup import deduplicate_items
from fetch_rss import fetch_recent_rss, print_run_report

TAIPEI_TZ = ZoneInfo("Asia/Taipei")
REPO_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_SCOUT_MODEL = "gemini-3.5-flash-lite"
DEFAULT_WRITER_MODEL = "gemini-3.5-flash-lite"

DEFAULT_SCOUT_PROMPT_FILE = "prompts/scout.md"
DEFAULT_ONLINE_PROMPT_FILE = "prompts/editor.md"
DEFAULT_OFFLINE_PROMPT_FILE = "prompts/editor_offline.md"


def resolve_api_key(*env_names: str) -> str:
    for name in env_names:
        if name:
            val = (os.environ.get(name) or "").strip()
            if val:
                return val
    raise RuntimeError(f"找不到可用的 Gemini API Key（已檢查：{', '.join(env_names)}）")


def resolve_path(path_str: str) -> Path:
    p = Path(path_str.strip())
    if not p.is_absolute():
        repo_candidate = REPO_ROOT / p
        if repo_candidate.is_file() or repo_candidate.parent.exists():
            return repo_candidate
    return p


def load_prompt_text(path_str: str | None) -> tuple[str, str]:
    """讀取外部提示詞檔案；檔案不存在或內容為空時直接報錯中斷。"""
    if not path_str or not path_str.strip():
        raise ValueError("未指定提示詞檔案路徑")
    p = resolve_path(path_str)
    if not p.is_file():
        raise FileNotFoundError(f"找不到提示詞檔案：{p}")
    content = p.read_text(encoding="utf-8").strip()
    if not content:
        raise ValueError(f"提示詞檔案內容為空：{p}")
    return content, str(p)


def write_json(path_str: str, payload: dict[str, Any]) -> None:
    out_file = resolve_path(path_str)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def extract_usage(response: Any) -> dict[str, int]:
    usage = getattr(response, "usage_metadata", None)
    if not usage:
        return {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    return {
        "prompt_tokens": int(getattr(usage, "prompt_token_count", 0) or 0),
        "candidates_tokens": int(getattr(usage, "candidates_token_count", 0) or 0),
        "total_tokens": int(getattr(usage, "total_token_count", 0) or 0),
    }


def call_with_503_retry(
    client: genai.Client,
    model: str,
    prompt: str,
    config: types.GenerateContentConfig,
    max_retries: int,
) -> Any:
    delays = [3, 6, 12, 20]
    for attempt in range(max(0, max_retries) + 1):
        try:
            return client.models.generate_content(model=model, contents=prompt, config=config)
        except errors.APIError as exc:
            is_503 = getattr(exc, "code", None) == 503 or "503" in str(exc)
            if not is_503 or attempt >= max_retries:
                raise
            wait_sec = delays[min(attempt, len(delays) - 1)]
            print(f"[503 退避重試] 第 {attempt + 1}/{max_retries} 次，等待 {wait_sec} 秒...")
            time.sleep(wait_sec)


def trim_text(text: str, max_chars: int) -> str:
    cleaned = " ".join((text or "").split())
    if max_chars > 0 and len(cleaned) > max_chars:
        return cleaned[:max_chars] + "…"
    return cleaned


def parse_json_object(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("模型回傳非 JSON 物件")
    return parsed


def normalize_url(raw_url: str) -> str:
    """移除常見追蹤參數並正規化 URL，避免同一新聞因追蹤參數被誤判為新連結。"""
    u = (raw_url or "").strip()
    if not u:
        return ""
    parsed = urlparse(u)
    clean_query = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        if not k.lower().startswith(("utm_", "fbclid", "gclid", "mc_", "spm", "ref"))
    ]
    return urlunparse(
        (
            parsed.scheme.lower(),
            parsed.netloc.lower(),
            parsed.path.rstrip("/"),
            "",
            urlencode(clean_query, doseq=True),
            "",
        )
    )


def _collect_urls_and_fps_from_record(
    record: dict[str, Any],
    published_urls: set[str],
    published_fps: list[str],
) -> None:
    if not isinstance(record, dict):
        return

    art = record.get("article") if isinstance(record.get("article"), dict) else {}
    fp = str(
        record.get("fp")
        or record.get("fingerprint")
        or art.get("fp")
        or art.get("fingerprint")
        or ""
    ).strip()
    if fp and fp not in published_fps:
        published_fps.append(fp)

    primary = record.get("primary") or record.get("primary_source") or {}
    refs = [
        primary,
        *(record.get("supplemental_refs") or []),
        *(record.get("related_coverage") or []),
    ]
    for ref in refs:
        if isinstance(ref, dict):
            raw_u = str(ref.get("url") or ref.get("link") or "").strip()
            norm = normalize_url(raw_u)
            if norm:
                published_urls.add(norm)


def load_published_history(
    articles_dir: str = "docs/articles",
    fallback_dirs: tuple[str, ...] = ("output/articles",),
    run_snapshot_files: tuple[str, ...] = ("output/run_latest.json",),
    recent_files_limit: int = 400,
) -> dict[str, Any]:
    """掃描既已歸檔的文章 JSON 與單次運行紀錄，回傳已發正規化 URL 集合與歷史事件指紋清單。"""
    published_urls: set[str] = set()
    published_fps: list[str] = []

    candidate_dirs = [resolve_path(articles_dir), *(resolve_path(d) for d in fallback_dirs)]
    json_files: list[Path] = []
    seen_paths: set[Path] = set()

    for root in candidate_dirs:
        if not root.exists():
            continue
        for jf in sorted(root.rglob("*.json"), reverse=True):
            if jf.name == "index.json":
                continue
            resolved = jf.resolve()
            if resolved not in seen_paths:
                seen_paths.add(resolved)
                json_files.append(jf)

    for jf in json_files[:recent_files_limit]:
        try:
            data = json.loads(jf.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(data, dict):
            _collect_urls_and_fps_from_record(data, published_urls, published_fps)

    for run_file_str in run_snapshot_files:
        rf = resolve_path(run_file_str)
        if not rf.is_file():
            continue
        try:
            run_data = json.loads(rf.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(run_data, dict):
            for art_item in run_data.get("articles") or []:
                if isinstance(art_item, dict):
                    _collect_urls_and_fps_from_record(art_item, published_urls, published_fps)

    return {"urls": published_urls, "fps": published_fps}


def collect_candidates(
    hours: int,
    threshold: float,
    articles_dir: str = "docs/articles",
) -> dict[str, Any]:
    history = load_published_history(articles_dir=articles_dir)
    published_urls: set[str] = history["urls"]

    raw_items, run_report = fetch_recent_rss(hours=hours)

    # 源頭過濾：剔除歷史已發過的連結，不進後續去重與 Gemini 呼叫
    fresh_raw_items = [
        item for item in raw_items if normalize_url(str(item.get("url") or "")) not in published_urls
    ]
    already_published_count = len(raw_items) - len(fresh_raw_items)

    dedup_res = deduplicate_items(fresh_raw_items, threshold=threshold, max_candidates=None)
    candidates = dedup_res["candidates"]
    related_links = dedup_res["related_links"]
    deduped_items = [x for x in related_links if x.get("status") == "deduped"]

    print_run_report(
        run_report,
        deduped_count=len(candidates),
        dropped_count=len(deduped_items),
        sample_items=candidates,
    )
    print(
        f"[源頭歷史過濾] 已排除歷史已發連結：{already_published_count} 筆"
        f"（既有指紋：{len(history['fps'])} 組，來源目錄：{articles_dir}）"
    )

    return {
        "raw_items": raw_items,
        "already_published_count": already_published_count,
        "published_fps": history["fps"],
        "filtered_out": dedup_res.get("filtered_out", 0),
        "candidates": candidates,
        "related_links": related_links,
        "deduped_items": deduped_items,
        "deduped_count": len(deduped_items),
    }


def now_taipei() -> datetime:
    return datetime.now(TAIPEI_TZ)
