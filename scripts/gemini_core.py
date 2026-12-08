from __future__ import annotations

from datetime import datetime
import json
import os
from pathlib import Path
import re
import time
from typing import Any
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


def collect_candidates(hours: int, threshold: float) -> dict[str, Any]:
    raw_items, run_report = fetch_recent_rss(hours=hours)
    dedup_res = deduplicate_items(raw_items, threshold=threshold, max_candidates=None)
    candidates = dedup_res["candidates"]
    related_links = dedup_res["related_links"]
    deduped_items = [x for x in related_links if x.get("status") == "deduped"]
    print_run_report(
        run_report,
        deduped_count=len(candidates),
        dropped_count=len(deduped_items),
        sample_items=candidates,
    )
    return {
        "raw_items": raw_items,
        "filtered_out": dedup_res.get("filtered_out", 0),
        "candidates": candidates,
        "related_links": related_links,
        "deduped_items": deduped_items,
        "deduped_count": len(deduped_items),
    }


def now_taipei() -> datetime:
    return datetime.now(TAIPEI_TZ)
