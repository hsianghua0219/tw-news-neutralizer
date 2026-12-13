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

try:
    from dedup import is_lottery_or_promo_noise
except ImportError:
    def is_lottery_or_promo_noise(title: str = "", summary: str = "", text: str = "") -> bool:
        return False

from fetch_rss import fetch_recent_rss, print_run_report

TAIPEI_TZ = ZoneInfo("Asia/Taipei")
REPO_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_SCOUT_MODEL = "gemini-3.5-flash-lite"
DEFAULT_WRITER_MODEL = "gemini-3.5-flash-lite"
DEFAULT_PHENOMENON_MODEL = DEFAULT_SCOUT_MODEL

DEFAULT_SCOUT_PROMPT_FILE = "prompts/scout.md"
DEFAULT_EDITION_PROMPT_FILE = "prompts/editor.md"
DEFAULT_PHENOMENON_PROMPT_FILE = "prompts/topic.md"

_JUNK_TITLE_PATTERNS = (
    re.compile(r"(限時特賣|免運|折扣碼|團購|抽獎|點此領取|免費領|贈品|業配|贊助廣告)", re.IGNORECASE),
    re.compile(r"^(廣告|特企|快訊直播|影音)$"),
)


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


def extract_usage(response: Any) -> dict[str, int]:
    usage = getattr(response, "usage_metadata", None)
    if not usage:
        return {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    return {
        "prompt_tokens": int(getattr(usage, "prompt_token_count", 0) or 0),
        "candidates_tokens": int(getattr(usage, "candidates_token_count", 0) or 0),
        "total_tokens": int(getattr(usage, "total_tokens", getattr(usage, "total_token_count", 0)) or 0),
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


def compact_text_for_ai(text: str, max_chars: int = 600) -> str:
    """所有送進 AI 的文字共用精簡壓縮：清空白/連續換行、去重覆句段並控字數上限。"""
    if not text:
        return ""
    cleaned = re.sub(r"\r\n?", "\n", str(text))
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()

    parts = [p.strip() for p in re.split(r"(?<=[。！？；\n])", cleaned) if p.strip()]
    seen_parts: set[str] = set()
    deduped_parts: list[str] = []
    for part in parts:
        key = re.sub(r"[\s\W_]+", "", part)
        if not key or key in seen_parts:
            continue
        seen_parts.add(key)
        deduped_parts.append(part)

    merged = "".join(deduped_parts) if deduped_parts else cleaned
    merged = re.sub(r"\n{3,}", "\n\n", merged).strip()
    if max_chars > 0 and len(merged) > max_chars:
        return merged[: max_chars - 1].rstrip() + "…"
    return merged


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


def _is_junk_item(item: dict[str, Any]) -> bool:
    if not isinstance(item, dict):
        return True
    title = " ".join(str(item.get("title") or "").split()).strip()
    summary = " ".join(str(item.get("summary") or item.get("rss_text") or "").split()).strip()
    if len(title) < 4 and len(summary) < 8:
        return True
    if is_lottery_or_promo_noise(title, summary):
        return True
    if title and any(p.search(title) for p in _JUNK_TITLE_PATTERNS):
        return True
    return False


_INVALID_PLACEHOLDER_FPS = {
    "exact",
    "fp",
    "none",
    "null",
    "unknown",
    "matched_fp",
    "existing_fp",
}


def is_placeholder_fp(fp: str) -> bool:
    s = re.sub(r"[^\w\u4e00-\u9fff]+", "", str(fp or "").strip()).lower()
    if not s or s in _INVALID_PLACEHOLDER_FPS:
        return True
    return len(s) < 4


def _collect_urls_and_fps_from_record(
    record: dict[str, Any],
    published_urls: set[str],
    published_fps: list[str],
    fp_meta: dict[str, dict[str, Any]] | None = None,
    file_path: Path | None = None,
    articles_root: Path | None = None,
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
    if fp and not is_placeholder_fp(fp):
        if fp not in published_fps:
            published_fps.append(fp)

        if fp_meta is not None:
            ctype = (
                "edition"
                if str(record.get("content_type") or art.get("content_type") or "").strip().lower() == "edition"
                else "digest"
            )
            rel_path = str(record.get("article_file") or "").strip()
            if not rel_path and file_path is not None and articles_root is not None:
                try:
                    rel_path = f"./{file_path.relative_to(articles_root.parent).as_posix()}"
                except Exception:
                    rel_path = ""
            meta = {
                "fp": fp,
                "content_type": ctype,
                "title": str(record.get("title") or art.get("title") or "").strip(),
                "category": str(record.get("category") or art.get("category") or "").strip(),
                "tag": str(record.get("tag") or art.get("tag") or "").strip(),
                "published_at": str(record.get("published_at") or art.get("published_at") or "").strip(),
                "generated_at": str(record.get("generated_at") or "").strip(),
                "background": compact_text_for_ai(
                    str(record.get("background") or art.get("background") or record.get("digest") or ""),
                    max_chars=260,
                ),
                "article_file": rel_path,
                "file_path": str(file_path) if file_path is not None else "",
            }
            prev = fp_meta.get(fp)
            if prev is None:
                fp_meta[fp] = meta
            elif prev.get("content_type") != "edition" and ctype == "edition":
                fp_meta[fp] = meta
            elif prev.get("content_type") == ctype and (meta["generated_at"] or meta["published_at"]) > (
                prev.get("generated_at") or prev.get("published_at") or ""
            ):
                fp_meta[fp] = meta

    primary = record.get("primary") or record.get("primary_source") or {}
    refs = [
        primary,
        *(record.get("supplemental_refs") or []),
        *(record.get("related_coverage") or []),
        *(record.get("sources") or []),
        *(record.get("valid_sources") or []),
    ]
    for ref in refs:
        if isinstance(ref, dict):
            raw_u = str(ref.get("url") or ref.get("link") or ref.get("href") or "").strip()
            norm = normalize_url(raw_u)
            if norm:
                published_urls.add(norm)


def _safe_mtime(path: Path) -> float:
    try:
        return path.stat().st_mtime
    except Exception:
        return 0.0


def load_published_history(
    articles_dir: str = "docs/articles",
    recent_files_limit: int = 400,
) -> dict[str, Any]:
    """掃描 docs/articles/YY/MM/DD/ 底下既已歸檔的文章 JSON，回傳已發正規化 URL 集合與歷史事件指紋清單及中繼資料。"""
    published_urls: set[str] = set()
    published_fps: list[str] = []
    fp_meta: dict[str, dict[str, Any]] = {}

    root = resolve_path(articles_dir)
    if root.exists():
        json_files = sorted(
            root.rglob("*.json"),
            key=lambda p: (_safe_mtime(p), p.as_posix()),
            reverse=True,
        )[:recent_files_limit]
        for jf in json_files:
            try:
                data = json.loads(jf.read_text(encoding="utf-8"))
            except Exception:
                continue
            if isinstance(data, dict):
                _collect_urls_and_fps_from_record(
                    data,
                    published_urls,
                    published_fps,
                    fp_meta=fp_meta,
                    file_path=jf,
                    articles_root=root,
                )

    return {"urls": published_urls, "fps": published_fps, "fp_meta": fp_meta}


def collect_candidates(
    hours: int,
    threshold: float,
    articles_dir: str = "docs/articles",
) -> dict[str, Any]:
    """
    本地源頭整理：
    1. 排除歷史已發連結
    2. 僅做正規化 URL 去重與明顯垃圾文過濾，其餘交由預處理 AI 建指紋、查重歸併與價值判斷
    """
    history = load_published_history(articles_dir=articles_dir)
    published_urls: set[str] = history["urls"]

    raw_items, run_report = fetch_recent_rss(hours=hours)

    seen_urls: set[str] = set()
    filtered_out = 0
    deduped_items: list[dict[str, Any]] = []
    candidates: list[dict[str, Any]] = []
    already_published_count = 0

    for item in raw_items:
        if not isinstance(item, dict):
            continue
        norm_u = normalize_url(str(item.get("url") or item.get("link") or ""))
        if norm_u and norm_u in published_urls:
            already_published_count += 1
            continue
        if norm_u:
            if norm_u in seen_urls:
                deduped_items.append(item)
                continue
            seen_urls.add(norm_u)
        if _is_junk_item(item):
            filtered_out += 1
            continue
        candidates.append(item)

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
        "fetch_report": run_report,
        "already_published_count": already_published_count,
        "published_fps": history["fps"],
        "published_fp_meta": history["fp_meta"],
        "filtered_out": filtered_out,
        "candidates": candidates,
        "related_links": [],
        "deduped_items": deduped_items,
        "deduped_count": len(deduped_items),
    }


def now_taipei() -> datetime:
    return datetime.now(TAIPEI_TZ)