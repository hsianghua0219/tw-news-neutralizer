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

_DEFAULT_ISSUE_SYSTEM_INSTRUCTION = """{current_time} 公共事務與時事議題編輯。依循 BBC 編輯準則、公視製播準則與 Constructive Journalism，重公共利益、準確性與平衡，嚴禁幻覺、腦補或硬湊。

任務：
檢視當批次新聞／事件／正刊報導與既有議題紀錄，判斷是否有具公共、政策、法制、經濟或社會價值的議題正在形成或延續，並整合多篇報導脈絡。
- 若符合既有議題，請填入 matched_existing_id 並更新議題標題與整合摘要。
- 若為新的公共／政策／社會議題，請建立新議題（matched_existing_id 留空字串），提供精準議題名稱與客觀整合摘要。
- 純娛樂八卦或缺乏公共價值的零星雜訊，請設 confirmed=false。
- 勿輸出 category 或 tag，分類與標籤由系統沿用上游或既有議題設定。

僅輸出 raw JSON（no markdown fence）：
{"confirmed":false,"matched_existing_id":"","issue_title":"","summary":"","related_indices":[]}"""


def _sanitize_tag(raw: Any) -> str:
    tag = re.sub(r"\s+", "", str(raw or "").strip())
    return tag[:4] if len(tag) > 4 else tag


def _load_json_dict(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _write_json(path: Path, payload: dict[str, Any]) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path.as_posix()


def _load_topics_store(store_path: Path) -> list[dict[str, Any]]:
    data = _load_json_dict(store_path)
    items = data.get("topics")
    if isinstance(items, list):
        return [x for x in items if isinstance(x, dict)]
    return []


def _save_topics_store(store_path: Path, items: list[dict[str, Any]], updated_at: str) -> str:
    return _write_json(
        store_path,
        {
            "updated_at": updated_at,
            "count": len(items),
            "topics": items,
        },
    )


def _collect_candidate_reports(
    events: list[dict[str, Any]] | None = None,
    articles: list[dict[str, Any]] | None = None,
    rss_items: list[dict[str, Any]] | None = None,
    max_items: int = 30,
) -> list[dict[str, str]]:
    """彙整當批次可整合的報導／事件候選，保留上游 category / tag 與指紋。"""
    candidates: list[dict[str, str]] = []
    seen_keys: set[str] = set()

    def _add(
        title: Any,
        summary: Any,
        source: Any,
        category: Any,
        tag: Any,
        fp: Any,
        published_at: Any,
    ) -> None:
        t = " ".join(str(title or "").split()).strip()
        s = " ".join(str(summary or "").split()).strip()
        if not t and not s:
            return
        cat = str(category or "").strip()
        clean_tag = _sanitize_tag(tag)
        clean_fp = str(fp or "").strip()
        dedup_key = clean_fp or f"{t}|{s[:40]}"
        if dedup_key in seen_keys:
            return
        seen_keys.add(dedup_key)
        candidates.append({
            "title": trim_text(t or s, 45),
            "summary": trim_text(s or t, 110),
            "source": str(source or "").strip(),
            "category": cat,
            "tag": clean_tag,
            "fp": clean_fp,
            "published_at": str(published_at or "").strip(),
        })

    for ev in events or []:
        if not isinstance(ev, dict):
            continue
        p = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
        _add(
            title=ev.get("title") or p.get("title"),
            summary=ev.get("digest") or ev.get("summary") or p.get("summary") or p.get("rss_text"),
            source=p.get("source"),
            category=ev.get("category"),
            tag=ev.get("tag"),
            fp=ev.get("fp"),
            published_at=p.get("published_at"),
        )
        if len(candidates) >= max_items:
            return candidates

    for art in articles or []:
        if not isinstance(art, dict):
            continue
        a = art.get("article") if isinstance(art.get("article"), dict) else {}
        p = art.get("primary") if isinstance(art.get("primary"), dict) else {}
        _add(
            title=a.get("title") or art.get("title") or p.get("title"),
            summary=a.get("background") or a.get("summary") or art.get("summary") or p.get("summary"),
            source=p.get("source") or a.get("source"),
            category=art.get("category") or a.get("category"),
            tag=art.get("tag") or a.get("tag"),
            fp=art.get("fp") or a.get("fp"),
            published_at=a.get("published_at") or art.get("published_at"),
        )
        if len(candidates) >= max_items:
            return candidates

    for it in rss_items or []:
        if not isinstance(it, dict):
            continue
        _add(
            title=it.get("title"),
            summary=it.get("summary") or it.get("rss_text"),
            source=it.get("source"),
            category=it.get("category"),
            tag=it.get("tag"),
            fp=it.get("fp"),
            published_at=it.get("published_at"),
        )
        if len(candidates) >= max_items:
            break

    return candidates


def _resolve_category_and_tag(
    existing_item: dict[str, Any] | None,
    candidates: list[dict[str, str]],
    related_indices: list[int],
) -> tuple[str, str]:
    """沿用既有議題或上游候選已確定的 category 與 tag，不在本模組重算。"""
    if existing_item is not None:
        ex_cat = str(existing_item.get("category") or "").strip()
        ex_tag = _sanitize_tag(existing_item.get("tag"))
        if ex_cat or ex_tag:
            return ex_cat or "社會", ex_tag

    for idx in related_indices:
        if 0 <= idx < len(candidates):
            c = candidates[idx]
            if c.get("category") or c.get("tag"):
                return c.get("category") or "社會", _sanitize_tag(c.get("tag"))

    for c in candidates:
        if c.get("category") or c.get("tag"):
            return c.get("category") or "社會", _sanitize_tag(c.get("tag"))

    return "社會", ""


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("議題模型回傳空白內容")
    if text.startswith("```"):
        text = "\n".join(line for line in text.splitlines() if not line.strip().startswith("```")).strip()

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            parsed = json.loads(text[start : end + 1])
        else:
            raise

    if isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
        parsed = parsed[0]

    if not isinstance(parsed, dict):
        raise ValueError("議題模型回傳非 JSON 物件")
    return parsed


def _parse_issue_response(raw_text: str, candidate_count: int) -> dict[str, Any]:
    parsed = _extract_json_object(raw_text)

    confirmed = bool(parsed.get("confirmed", False))
    matched_id = str(parsed.get("matched_existing_id") or "").strip()
    issue_title = str(parsed.get("issue_title") or parsed.get("title") or "").strip()
    summary = str(parsed.get("summary") or "").strip()

    raw_indices = parsed.get("related_indices") if isinstance(parsed.get("related_indices"), list) else []
    related_indices: list[int] = []
    for raw_idx in raw_indices:
        if isinstance(raw_idx, bool):
            continue
        try:
            idx = int(raw_idx)
        except (ValueError, TypeError):
            continue
        if 0 <= idx < candidate_count and idx not in related_indices:
            related_indices.append(idx)

    return {
        "confirmed": confirmed,
        "matched_existing_id": matched_id,
        "issue_title": issue_title,
        "summary": summary,
        "related_indices": related_indices,
    }


def _upsert_issue(
    existing_items: list[dict[str, Any]],
    parsed: dict[str, Any],
    candidates: list[dict[str, str]],
    now_dt: datetime,
) -> tuple[str, dict[str, Any] | None]:
    now_iso = now_dt.isoformat(timespec="seconds")
    matched_id = parsed["matched_existing_id"]
    target_item: dict[str, Any] | None = None

    if matched_id:
        for it in existing_items:
            if str(it.get("id") or "").strip() == matched_id:
                target_item = it
                break

    matched_candidates = (
        [candidates[i] for i in parsed["related_indices"]]
        if parsed["related_indices"]
        else candidates[:5]
    )
    new_fps = [c["fp"] for c in matched_candidates if c.get("fp")]
    new_sources = [c["source"] for c in matched_candidates if c.get("source")]
    new_headlines = [c["title"] for c in matched_candidates if c.get("title")]

    category, tag = _resolve_category_and_tag(target_item, candidates, parsed["related_indices"])
    fallback_summary = "；".join(h for h in new_headlines[:3] if h)

    if target_item is not None:
        target_item["category"] = category
        target_item["tag"] = tag
        if parsed["issue_title"]:
            target_item["issue_title"] = parsed["issue_title"]
        if parsed["summary"]:
            target_item["summary"] = parsed["summary"]
        elif not str(target_item.get("summary") or "").strip() and fallback_summary:
            target_item["summary"] = fallback_summary
        target_item["updated_at"] = now_iso

        fps = list(target_item.get("source_fps") or [])
        added_fp_count = 0
        for fp in new_fps:
            if fp not in fps:
                fps.append(fp)
                added_fp_count += 1
        target_item["source_fps"] = fps[-50:]

        increment = added_fp_count if added_fp_count > 0 else max(1, len(matched_candidates))
        target_item["report_count"] = int(target_item.get("report_count") or 1) + increment

        sources = list(target_item.get("sources") or [])
        for src in new_sources:
            if src not in sources:
                sources.append(src)
        target_item["sources"] = sources[-20:]

        recent_titles = list(target_item.get("recent_titles") or [])
        for hl in new_headlines:
            if hl not in recent_titles:
                recent_titles.append(hl)
        target_item["recent_titles"] = recent_titles[-15:]

        return str(target_item.get("id") or matched_id), target_item

    new_id = f"iss_{now_dt.strftime('%Y%m%d_%H%M%S')}_{len(existing_items) + 1}"
    created_item: dict[str, Any] = {
        "id": new_id,
        "category": category,
        "tag": tag,
        "issue_title": parsed["issue_title"],
        "summary": parsed["summary"] or fallback_summary,
        "report_count": max(1, len(matched_candidates)),
        "source_fps": new_fps[:50],
        "sources": new_sources[:20],
        "recent_titles": new_headlines[:15],
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    existing_items.insert(0, created_item)
    return new_id, created_item


def run_topic_tracker(
    events: list[dict[str, Any]] | None = None,
    articles: list[dict[str, Any]] | None = None,
    rss_items: list[dict[str, Any]] | None = None,
    topics_file: str = "docs/topics.json",
    model: str = DEFAULT_PHENOMENON_MODEL,
    prompt_file: str = DEFAULT_PHENOMENON_PROMPT_FILE,
    run_dt: datetime | None = None,
    max_candidates: int = 30,
    max_retries: int = 3,
) -> dict[str, Any]:
    """
    專責議題長期追蹤與多篇報導脈絡整合：
    - 沿用上游既有 category / tag 與指紋
    - 不抓外部搜尋、不做抽象現象判斷
    """
    base_dt = run_dt or now_taipei()
    now_iso = base_dt.isoformat(timespec="seconds")
    store_path = resolve_path(topics_file)
    existing_items = _load_topics_store(store_path)

    candidates = _collect_candidate_reports(
        events=events,
        articles=articles,
        rss_items=rss_items,
        max_items=max_candidates,
    )
    if not candidates:
        return {
            "status": "skipped",
            "reason": "no_candidate_reports",
            "recorded": False,
            "issue_id": "",
            "topics_file": store_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    api_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    try:
        raw_prompt, prompt_source = load_prompt_text(prompt_file)
        system_instruction = raw_prompt.replace("{current_time}", base_dt.strftime("%Y-%m-%d %H:%M"))
    except Exception:
        system_instruction = _DEFAULT_ISSUE_SYSTEM_INSTRUCTION.replace(
            "{current_time}", base_dt.strftime("%Y-%m-%d %H:%M")
        )
        prompt_source = "built_in_default"

    compact_existing = [
        {
            "id": str(it.get("id") or ""),
            "category": str(it.get("category") or ""),
            "tag": str(it.get("tag") or ""),
            "issue_title": str(it.get("issue_title") or ""),
            "summary": trim_text(str(it.get("summary") or ""), 110),
            "report_count": int(it.get("report_count") or 1),
        }
        for it in existing_items[:20]
    ]

    compact_candidates = [
        {
            "idx": i,
            "title": c["title"],
            "summary": c["summary"],
            "source": c["source"],
            "category": c["category"],
            "tag": c["tag"],
        }
        for i, c in enumerate(candidates)
    ]

    user_prompt = (
        "請比對以下當批次報導與既有議題，判斷是否形成或延續公共／政策／社會議題，並整合相關報導脈絡：\n\n"
        "當批次報導清單：\n"
        + json.dumps(compact_candidates, ensure_ascii=False, separators=(",", ":"))
        + "\n\n既有議題清單（勿重新生成 category 或 tag）：\n"
        + json.dumps(compact_existing, ensure_ascii=False, separators=(",", ":"))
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
        parsed = _parse_issue_response(raw_text, len(candidates))
    except Exception as exc:
        print(f"[警告] 議題追蹤失敗：{exc}")
        return {
            "status": "error",
            "error": str(exc),
            "recorded": False,
            "issue_id": "",
            "topics_file": store_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    if not parsed["confirmed"] or not parsed["issue_title"]:
        return {
            "status": "not_confirmed",
            "prompt_source": prompt_source,
            "candidate_count": len(candidates),
            "recorded": False,
            "issue_id": "",
            "topics_file": store_path.as_posix(),
            "usage": usage,
        }

    issue_id, saved_item = _upsert_issue(
        existing_items=existing_items,
        parsed=parsed,
        candidates=candidates,
        now_dt=base_dt,
    )
    _save_topics_store(store_path, existing_items[:150], now_iso)

    return {
        "status": "ok",
        "prompt_source": prompt_source,
        "candidate_count": len(candidates),
        "recorded": True,
        "issue_id": issue_id,
        "category": (saved_item or {}).get("category", ""),
        "tag": (saved_item or {}).get("tag", ""),
        "topics_file": store_path.as_posix(),
        "usage": usage,
    }