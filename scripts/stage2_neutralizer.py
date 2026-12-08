from __future__ import annotations

from datetime import datetime
from typing import Any

from google import genai
from google.genai import types

from gemini_core import (
    DEFAULT_OFFLINE_PROMPT_FILE,
    DEFAULT_ONLINE_PROMPT_FILE,
    DEFAULT_WRITER_MODEL,
    call_with_503_retry,
    extract_usage,
    load_prompt_text,
    now_taipei,
    parse_json_object,
    resolve_api_key,
)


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
    online_prompt_tpl: str,
    offline_prompt_tpl: str,
    model: str = DEFAULT_WRITER_MODEL,
    force_offline: bool = False,
    max_retries: int = 3,
    ref_dt: datetime | None = None,
) -> dict[str, Any]:
    fp = str(event.get("fp") or "unknown_fp")
    current_time = (ref_dt or now_taipei()).strftime("%Y-%m-%d %H:%M:%S %z")
    related_coverage = event.get("related_coverage") or []
    needs_online_search = bool(event.get("needs_online_search", False))

    if (not force_offline) and needs_online_search:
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
            parsed = parse_json_object(getattr(resp, "text", "") or "")
            if not isinstance(parsed, dict):
                raise ValueError("聯網模式回傳內容非 JSON 物件")
            return {
                "fp": fp,
                "mode": "online_search",
                "status": "ok",
                "article": parsed,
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
        parsed = parse_json_object(getattr(resp, "text", "") or "")
        if not isinstance(parsed, dict):
            raise ValueError("離線模式回傳內容非 JSON 物件")
        return {
            "fp": fp,
            "mode": "offline_rss",
            "status": "ok",
            "article": parsed,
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
    online_tpl, online_src = load_prompt_text(online_prompt_file)
    offline_tpl, offline_src = load_prompt_text(offline_prompt_file)
    ref_dt = now_taipei()

    results: list[dict[str, Any]] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    online_ok = 0
    offline_ok = 0

    for ev in events:
        out = run_stage2_neutralize_event(
            client=client,
            event=ev,
            online_prompt_tpl=online_tpl,
            offline_prompt_tpl=offline_tpl,
            model=writer_model,
            force_offline=force_offline,
            max_retries=max_retries,
            ref_dt=ref_dt,
        )
        results.append(out)
        for k in total_usage:
            total_usage[k] += out["usage"].get(k, 0)
        if out.get("status") == "ok":
            if out.get("mode") == "online_search":
                online_ok += 1
            elif out.get("mode") == "offline_rss":
                offline_ok += 1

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
        "total_usage": total_usage,
        "articles": results,
    }
