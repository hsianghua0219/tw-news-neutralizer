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
    TAIPEI_TZ,
    call_with_503_retry,
    extract_usage,
    load_prompt_text,
    now_taipei,
    parse_json_object,
    resolve_api_key,
    resolve_path,
)


def _sanitize_title_filename(title: str, max_len: int = 180) -> str:
    """保留完整標題可讀性，僅替換檔案系統與 URL 禁用字元。"""
    cleaned = re.sub(r'[\\/:*?"<>|]+', "＿", (title or "").strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if not cleaned:
        cleaned = "untitled"
    if len(cleaned) > max_len:
        short_hash = hashlib.md5(title.encode("utf-8")).hexdigest()[:6]
        cleaned = f"{cleaned[: max_len - 7]}_{short_hash}"
    return f"{cleaned}.json"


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


def _write_articles_index(
    out_dir: Path,
    index_items: list[dict[str, Any]],
    writer_model: str,
    online_ok: int,
    offline_ok: int,
    total_usage: dict[str, int],
) -> None:
    index_payload = {
        "generated_at": now_taipei().isoformat(timespec="seconds"),
        "writer_model": writer_model,
        "online_ok_count": online_ok,
        "offline_ok_count": offline_ok,
        "total_usage": total_usage,
        "count": len(index_items),
        "items": index_items,
    }
    (out_dir / "index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def write_article_jsons(
    articles: list[dict[str, Any]],
    articles_dir: str = "docs/articles",
    writer_model: str = DEFAULT_WRITER_MODEL,
    online_ok: int = 0,
    offline_ok: int = 0,
    total_usage: dict[str, int] | None = None,
) -> list[str]:
    """將每篇成功產出的新聞 JSON 依完整標題寫入 docs/articles/<完整標題>.json，並更新 index.json。"""
    root = resolve_path(articles_dir)
    root.mkdir(parents=True, exist_ok=True)

    saved_paths: list[str] = []
    index_items: list[dict[str, Any]] = []
    used_filenames: set[str] = set()

    for item in articles:
        if item.get("status") != "ok" or not isinstance(item.get("article"), dict):
            continue
        art = item["article"]
        title = str(art.get("title") or item.get("title") or "未命名報導").strip() or "未命名報導"
        fp = str(item.get("fp") or "").strip()
        primary = item.get("primary") or {}
        if not fp:
            seed = f"{title}|{primary.get('url', '')}"
            fp = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8]

        dt = _resolve_article_dt(item, art)
        base_name = _sanitize_title_filename(title)
        filename = base_name
        if filename in used_filenames:
            filename = f"{Path(base_name).stem}_{fp[:6]}.json"
        used_filenames.add(filename)

        target = root / filename
        rel_file = f"./articles/{filename}"

        payload = {
            "fp": fp,
            "mode": item.get("mode"),
            "generated_at": now_taipei().isoformat(),
            **art,
            "title": title,
            "published_at": art.get("published_at") or primary.get("published_at") or dt.isoformat(),
            "file_path": target.as_posix(),
            "json_file": rel_file,
            "primary_source": primary,
            "supplemental_refs": item.get("supplemental_refs") or [],
            "related_coverage": item.get("related_coverage") or [],
        }
        target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        saved_paths.append(target.as_posix())

        # 同步回填 json_file 欄位供單次運行完整 JSON 參考
        item["json_file"] = rel_file

        perspectives = art.get("perspectives") if isinstance(art.get("perspectives"), dict) else {}
        side_a = perspectives.get("side_a") if isinstance(perspectives.get("side_a"), dict) else {}
        side_b = perspectives.get("side_b") if isinstance(perspectives.get("side_b"), dict) else {}

        index_items.append({
            "fp": fp,
            "title": title,
            "category": str(art.get("category") or "綜合"),
            "mode": str(item.get("mode") or "offline_rss"),
            "published_at": str(primary.get("published_at") or item.get("published_at") or ""),
            "source_name": str(primary.get("source") or ""),
            "background_preview": str(art.get("background") or "")[:140],
            "side_a_label": str(side_a.get("label") or "相關方甲"),
            "side_b_label": str(side_b.get("label") or "相關方乙"),
            "notice": str(art.get("notice") or ""),
            "needs_followup": bool(art.get("needs_followup", False)),
            "file": rel_file,
        })

    _write_articles_index(
        out_dir=root,
        index_items=index_items,
        writer_model=writer_model,
        online_ok=online_ok,
        offline_ok=offline_ok,
        total_usage=total_usage or {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
    )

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
    online_prompt_tpl: str,
    offline_prompt_tpl: str,
    model: str = DEFAULT_WRITER_MODEL,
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
    articles_dir: str = "docs/articles",
) -> dict[str, Any]:
    writer_key = resolve_api_key("GEMINI_KEY_WRITER", "GEMINI_API_KEY")
    client = genai.Client(api_key=writer_key)
    online_tpl, online_src = load_prompt_text(online_prompt_file)
    offline_tpl, offline_src = load_prompt_text(offline_prompt_file)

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
        )
        results.append(out)
        for k in total_usage:
            total_usage[k] += out["usage"].get(k, 0)
        if out.get("status") == "ok":
            if out.get("mode") == "online_search":
                online_ok += 1
            elif out.get("mode") == "offline_rss":
                offline_ok += 1

    saved_article_files = write_article_jsons(
        articles=results,
        articles_dir=articles_dir,
        writer_model=writer_model,
        online_ok=online_ok,
        offline_ok=offline_ok,
        total_usage=total_usage,
    )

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
