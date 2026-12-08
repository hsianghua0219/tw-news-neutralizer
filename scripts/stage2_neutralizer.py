from __future__ import annotations

from datetime import datetime
import hashlib
import json
from pathlib import Path
import re
from typing import Any

from google import genai
from google.genai import types

from gemini_core import (
    DEFAULT_OFFLINE_PROMPT_FILE,
    DEFAULT_ONLINE_PROMPT_FILE,
    DEFAULT_WRITER_MODEL,
    FALLBACK_OFFLINE_PROMPT,
    FALLBACK_ONLINE_PROMPT,
    TAIPEI_TZ,
    call_with_503_retry,
    extract_usage,
    load_text_or_fallback,
    now_taipei,
    parse_json_object,
    resolve_api_key,
    resolve_path,
)


def _slugify_title(title: str, max_len: int = 20) -> str:
    cleaned = re.sub(r"[^\w\u4e00-\u9fff-]+", "-", (title or "").strip())
    cleaned = re.sub(r"-{2,}", "-", cleaned).strip("-_")
    return cleaned[:max_len].rstrip("-_") or "news"


def _resolve_article_dt(item_result: dict[str, Any], article: dict[str, Any]) -> datetime:
    primary = item_result.get("primary") or {}
    for raw in (
        article.get("published_at"),
        primary.get("published_at"),
        item_result.get("published_at"),
    ):
        if isinstance(raw, str) and raw.strip():
            try:
                dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
                return dt.astimezone(TAIPEI_TZ) if dt.tzinfo else dt.replace(tzinfo=TAIPEI_TZ)
            except ValueError:
                continue
    return now_taipei()


def write_article_jsons(articles: list[dict[str, Any]], articles_dir: str = "output/articles") -> list[str]:
    """將每篇成功產出的新聞 JSON 依時間與標題指紋寫入獨立檔案，回傳相對或實際路徑清單。"""
    root = resolve_path(articles_dir)
    saved_paths: list[str] = []

    for item in articles:
        if item.get("status") != "ok" or not isinstance(item.get("article"), dict):
            continue
        art = item["article"]
        title = str(art.get("title") or "untitled")
        fp = str(item.get("fp") or "").strip()
        if not fp:
            seed = f"{title}|{(item.get('primary') or {}).get('url', '')}"
            fp = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8]

        dt = _resolve_article_dt(item, art)
        slug = _slugify_title(title)
        day_dir = root / f"{dt:%Y}" / f"{dt:%m}" / f"{dt:%d}"
        day_dir.mkdir(parents=True, exist_ok=True)

        existing = list(day_dir.glob(f"*-{fp}.json"))
        target = existing[0] if existing else (day_dir / f"{dt:%H%M%S}-{slug}-{fp}.json")

        payload = {
            "fp": fp,
            "mode": item.get("mode"),
            "generated_at": now_taipei().isoformat(),
            **art,
            "slug": slug,
            "file_path": target.as_posix(),
            "primary_source": item.get("primary"),
            "supplemental_refs": item.get("supplemental_refs") or [],
            "related_coverage": item.get("related_coverage") or [],
        }
        target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        saved_paths.append(target.as_posix())

    return saved_paths


def _build_event_source_context(event: dict[str, Any], include_related: bool = False) -> str:
    primary = event.get("primary") or {}
    refs = event.get("supplemental_refs") or []
    related = event.get("related_coverage") or []
    parts: list[str] = []

    if primary:
        parts.append(
            f"[主來源] {primary.get('source', '')} | {primary.get('title', '')} | {primary.get('url', '')}\n"
            f"摘要：{primary.get('summary', '')}\n"
            f"內文：{primary.get('rss_text', '')}"
        )
    for idx, ref in enumerate(refs, start=1):
        parts.append(
            f"[補充 {idx}] {ref.get('source', '')} | {ref.get('title', '')} | {ref.get('url', '')}\n"
            f"摘要：{ref.get('summary', '')}\n"
            f"內文：{ref.get('rss_text', '')}"
        )
    if include_related:
        for idx, rel in enumerate(related, start=1):
            parts.append(
                f"[查重相關報導 {idx}] {rel.get('source', '')} | {rel.get('title', '')} | {rel.get('url', '')}\n"
                f"摘要：{rel.get('summary', '')}"
            )
    return "\n\n".join(p.strip() for p in parts if p.strip())


def run_stage2_neutralize_event(
    client: genai.Client,
    event: dict[str, Any],
    model: str = DEFAULT_WRITER_MODEL,
    online_prompt_tpl: str = FALLBACK_ONLINE_PROMPT,
    offline_prompt_tpl: str = FALLBACK_OFFLINE_PROMPT,
    force_offline: bool = False,
    max_retries: int = 3,
) -> dict[str, Any]:
    fp = str(event.get("fp") or "unknown_fp")
    current_time = now_taipei().strftime("%Y-%m-%d %H:%M:%S %z")
    related_coverage = event.get("related_coverage") or []

    if not force_offline:
        source_ctx = _build_event_source_context(event, include_related=False)
        online_prompt = (
            online_prompt_tpl.replace("{fingerprint}", fp).replace("{current_time}", current_time)
            + f"\n\nEvent Sources:\n{source_ctx}"
        )
        online_cfg = types.GenerateContentConfig(
            temperature=0.2,
            response_mime_type="application/json",
            tools=[{"google_search": {}}],
        )
        try:
            resp = call_with_503_retry(client, model, online_prompt, online_cfg, max_retries)
            return {
                "fp": fp,
                "mode": "online_search",
                "status": "ok",
                "article": parse_json_object(getattr(resp, "text", "") or ""),
                "usage": extract_usage(resp),
                "primary": event.get("primary"),
                "supplemental_refs": event.get("supplemental_refs") or [],
                "related_coverage": related_coverage,
            }
        except Exception as exc:
            print(f"[降級 RSS] {fp} 聯網失敗，改走離線 RSS 模式：{exc}")

    offline_ctx = _build_event_source_context(event, include_related=True)
    offline_prompt = (
        offline_prompt_tpl.replace("{fingerprint}", fp).replace("{current_time}", current_time)
        + f"\n\nRSS Only Context:\n{offline_ctx}"
    )
    offline_cfg = types.GenerateContentConfig(
        temperature=0.2,
        response_mime_type="application/json",
    )
    try:
        resp = call_with_503_retry(client, model, offline_prompt, offline_cfg, max_retries)
        return {
            "fp": fp,
            "mode": "offline_rss",
            "status": "ok",
            "article": parse_json_object(getattr(resp, "text", "") or ""),
            "usage": extract_usage(resp),
            "primary": event.get("primary"),
            "supplemental_refs": event.get("supplemental_refs") or [],
            "related_coverage": related_coverage,
        }
    except Exception as exc:
        return {
            "fp": fp,
            "mode": "offline_rss",
            "status": "error",
            "error": str(exc),
            "article": None,
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            "primary": event.get("primary"),
            "supplemental_refs": event.get("supplemental_refs") or [],
            "related_coverage": related_coverage,
        }


def run_stage2_pipeline(
    events: list[dict[str, Any]],
    writer_model: str = DEFAULT_WRITER_MODEL,
    online_prompt_file: str = DEFAULT_ONLINE_PROMPT_FILE,
    offline_prompt_file: str = DEFAULT_OFFLINE_PROMPT_FILE,
    force_offline: bool = False,
    max_retries: int = 3,
) -> dict[str, Any]:
    writer_key = resolve_api_key("GEMINI_KEY_WRITER", "GEMINI_API_KEY")
    client = genai.Client(api_key=writer_key)
    online_tpl, online_src = load_text_or_fallback(online_prompt_file, FALLBACK_ONLINE_PROMPT)
    offline_tpl, offline_src = load_text_or_fallback(offline_prompt_file, FALLBACK_OFFLINE_PROMPT)

    results: list[dict[str, Any]] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    online_ok = 0
    offline_ok = 0

    for ev in events:
        out = run_stage2_neutralize_event(
            client=client,
            event=ev,
            model=writer_model,
            online_prompt_tpl=online_tpl,
            offline_prompt_tpl=offline_tpl,
            force_offline=force_offline,
            max_retries=max_retries,
        )
        results.append(out)
        for k in total_usage:
            total_usage[k] += out["usage"].get(k, 0)
        if out.get("status") == "ok":
            if out.get("mode") == "online_search":
                online_ok += 1
            elif out.get("mode") == "offline_rss":
                offline_ok += 1

    saved_article_files = write_article_jsons(results)

    return {
        "phase": "stage2_neutralized_articles",
        "writer_model": writer_model,
        "online_prompt_source": online_src,
        "offline_prompt_source": offline_src,
        "force_offline": force_offline,
        "total_events": len(events),
        "online_ok_count": online_ok,
        "offline_ok_count": offline_ok,
        "failed_count": len(events) - online_ok - offline_ok,
        "saved_article_count": len(saved_article_files),
        "saved_article_files": saved_article_files,
        "total_usage": total_usage,
        "articles": results,
    }
