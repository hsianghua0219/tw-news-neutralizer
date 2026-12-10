from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import re
from typing import Any

from google import genai
from google.genai import types

from gemini_core import (
    DEFAULT_PHENOMENON_MODEL,
    DEFAULT_PHENOMENON_PROMPT_FILE,
    call_with_503_retry,
    extract_usage,
    load_prompt_text,
    now_taipei,
    resolve_api_key,
    resolve_path,
    trim_text,
)


def _sanitize_tag(raw: Any) -> str:
    tag = re.sub(r"\s+", "", str(raw or "").strip())
    return tag[:4] if len(tag) > 4 else tag


def _load_phenomena_store(store_path: Path) -> list[dict[str, Any]]:
    if not store_path.is_file():
        return []
    try:
        data = json.loads(store_path.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return [x for x in data if isinstance(x, dict)]
        if isinstance(data, dict) and isinstance(data.get("phenomena"), list):
            return [x for x in data["phenomena"] if isinstance(x, dict)]
    except Exception:
        pass
    return []


def _save_phenomena_store(store_path: Path, items: list[dict[str, Any]], updated_at: str) -> str:
    store_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "updated_at": updated_at,
        "count": len(items),
        "phenomena": items,
    }
    store_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return store_path.as_posix()


def _select_source_event(
    events: list[dict[str, Any]],
    articles: list[dict[str, Any]],
) -> dict[str, Any] | None:
    for ev in events:
        if isinstance(ev, dict) and bool(ev.get("promote_to_edition")):
            return ev
    for ev in events:
        if isinstance(ev, dict) and (ev.get("title") or ev.get("digest")):
            return ev
    for art_rec in articles:
        if isinstance(art_rec, dict) and art_rec.get("status") == "ok" and isinstance(art_rec.get("article"), dict):
            return art_rec
    return None


def _parse_phenomenon_response(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = "\n".join(line for line in text.splitlines() if not line.strip().startswith("```")).strip()
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("現象模型回傳非 JSON 物件")

    confirmed = bool(parsed.get("confirmed", False))
    horizon_raw = str(parsed.get("horizon") or "short_term").strip().lower()
    horizon = "long_term" if horizon_raw == "long_term" else "short_term"
    matched_id = str(parsed.get("matched_existing_id") or "").strip()
    title = str(parsed.get("phenomenon_title") or "").strip()
    observation = str(parsed.get("core_observation") or "").strip()

    raw_kw = parsed.get("refined_keywords") if isinstance(parsed.get("refined_keywords"), list) else []
    keywords = [str(k).strip() for k in raw_kw if str(k).strip()][:3]

    return {
        "confirmed": confirmed,
        "horizon": horizon,
        "matched_existing_id": matched_id,
        "phenomenon_title": title,
        "core_observation": observation,
        "refined_keywords": keywords,
    }


def run_phenomenon_tracker(
    events: list[dict[str, Any]] | None = None,
    articles: list[dict[str, Any]] | None = None,
    phenomena_file: str = "docs/phenomena.json",
    model: str = DEFAULT_PHENOMENON_MODEL,
    prompt_file: str = DEFAULT_PHENOMENON_PROMPT_FILE,
    run_dt: datetime | None = None,
    max_retries: int = 3,
) -> dict[str, Any]:
    base_dt = run_dt or now_taipei()
    now_iso = base_dt.isoformat(timespec="seconds")
    store_path = resolve_path(phenomena_file)
    existing_items = _load_phenomena_store(store_path)

    source_ev = _select_source_event(events or [], articles or [])
    if not source_ev:
        return {
            "status": "skipped",
            "reason": "no_source_event",
            "keyword_used": "",
            "recorded": False,
            "phenomenon_id": "",
            "phenomena_file": store_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    # 優先沿用上游事件的 category 與 tag；若為正刊紀錄則取其已帶入的 category / tag
    ev_category = str(source_ev.get("category") or "社會").strip() or "社會"
    ev_tag = _sanitize_tag(source_ev.get("tag"))
    ev_title = str(source_ev.get("title") or "").strip()
    ev_digest = trim_text(str(source_ev.get("digest") or source_ev.get("background") or ""), 220)
    ev_fp = str(source_ev.get("fp") or "").strip()

    compact_existing = [
        {
            "id": str(it.get("id") or ""),
            "horizon": str(it.get("horizon") or "short_term"),
            "title": str(it.get("phenomenon_title") or ""),
            "category": str(it.get("category") or ev_category),
            "tag": _sanitize_tag(it.get("tag") or ev_tag),
            "core_observation": trim_text(str(it.get("core_observation") or ""), 120),
        }
        for it in existing_items[-20:]
    ]

    api_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    raw_prompt, prompt_source = load_prompt_text(prompt_file)
    system_instruction = raw_prompt.replace("{current_time}", base_dt.strftime("%Y-%m-%d %H:%M"))

    user_prompt = (
        f"候選事件指紋：{ev_fp}\n"
        f"候選事件標題：{ev_title}\n"
        f"候選事件摘要：{ev_digest}\n"
        f"既有現象脈絡（僅供比對延續，分類與標籤由系統沿用）：\n"
        f"{json.dumps(compact_existing, ensure_ascii=False, separators=(',', ':'))}"
    )

    client = genai.Client(api_key=api_key)
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.15,
        response_mime_type="application/json",
    )

    try:
        response = call_with_503_retry(client, model, user_prompt, config, max_retries)
        raw_text = (getattr(response, "text", "") or "").strip()
        usage = extract_usage(response)
        parsed = _parse_phenomenon_response(raw_text)
    except Exception as exc:
        print(f"[警告] 現象追蹤失敗：{exc}")
        return {
            "status": "error",
            "error": str(exc),
            "keyword_used": ev_title[:24],
            "recorded": False,
            "phenomenon_id": "",
            "phenomena_file": store_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    if not parsed["confirmed"] or not parsed["phenomenon_title"]:
        return {
            "status": "not_confirmed",
            "keyword_used": ev_title[:24],
            "recorded": False,
            "phenomenon_id": "",
            "phenomena_file": store_path.as_posix(),
            "usage": usage,
        }

    matched_id = parsed["matched_existing_id"]
    target_item: dict[str, Any] | None = None
    if matched_id:
        for it in existing_items:
            if str(it.get("id") or "").strip() == matched_id:
                target_item = it
                break

    if target_item is not None:
        # 延續既有現象時保留既有分類與標籤（若為空則補上游值）
        resolved_category = str(target_item.get("category") or ev_category).strip() or ev_category
        resolved_tag = _sanitize_tag(target_item.get("tag") or ev_tag)
        target_item["category"] = resolved_category
        target_item["tag"] = resolved_tag
        target_item["horizon"] = parsed["horizon"]
        target_item["phenomenon_title"] = parsed["phenomenon_title"]
        target_item["core_observation"] = parsed["core_observation"] or str(target_item.get("core_observation") or "")
        target_item["refined_keywords"] = parsed["refined_keywords"] or list(target_item.get("refined_keywords") or [])
        target_item["updated_at"] = now_iso
        target_item["hit_count"] = int(target_item.get("hit_count") or 1) + 1
        fps_list = list(target_item.get("source_fps") or [])
        if ev_fp and ev_fp not in fps_list:
            fps_list.append(ev_fp)
        target_item["source_fps"] = fps_list[-20:]
        phenomenon_id = str(target_item.get("id") or matched_id)
    else:
        phenomenon_id = f"ph_{base_dt.strftime('%Y%m%d_%H%M%S')}_{len(existing_items) + 1}"
        new_item = {
            "id": phenomenon_id,
            "horizon": parsed["horizon"],
            "category": ev_category,
            "tag": ev_tag,
            "phenomenon_title": parsed["phenomenon_title"],
            "core_observation": parsed["core_observation"],
            "refined_keywords": parsed["refined_keywords"],
            "source_fps": [ev_fp] if ev_fp else [],
            "hit_count": 1,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        existing_items.insert(0, new_item)

    saved_path = _save_phenomena_store(store_path, existing_items[:100], now_iso)
    return {
        "status": "ok",
        "prompt_source": prompt_source,
        "keyword_used": ev_title[:24],
        "recorded": True,
        "phenomenon_id": phenomenon_id,
        "category": ev_category,
        "tag": ev_tag,
        "phenomena_file": saved_path,
        "usage": usage,
    }