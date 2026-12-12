from __future__ import annotations

import json
import re
from typing import Any

from google import genai
from google.genai import types

from gemini_core import (
    DEFAULT_EDITION_PROMPT_FILE,
    DEFAULT_WRITER_MODEL,
    call_with_503_retry,
    compact_text_for_ai,
    extract_usage,
    load_prompt_text,
    resolve_api_key,
)

MAX_SUPP_REFS = 5
MAX_ARTICLE_CHARS = 750


def _sanitize_tag(raw: Any) -> str:
    tag = re.sub(r"\s+", "", str(raw or "").strip())
    return tag[:4] if len(tag) > 4 else tag


def _select_edition_candidates(
    events: list[dict[str, Any]],
    max_editions: int,
) -> list[dict[str, Any]]:
    promoted = [
        ev
        for ev in events
        if isinstance(ev, dict) and bool(ev.get("to_edition", ev.get("promote_to_edition")))
    ]
    if max_editions > 0:
        return promoted[:max_editions]
    return promoted


def _build_ref_registry(ev: dict[str, Any]) -> tuple[dict[str, dict[str, Any]], list[tuple[str, dict[str, Any]]]]:
    primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
    supps = ev.get("supplemental_refs") if isinstance(ev.get("supplemental_refs"), list) else []

    registry: dict[str, dict[str, Any]] = {}
    ordered_supps: list[tuple[str, dict[str, Any]]] = []

    if primary:
        registry["main"] = {**primary, "role": primary.get("role") or "整合採納"}

    for idx, ref in enumerate(supps[:MAX_SUPP_REFS], start=1):
        if isinstance(ref, dict):
            ref_id = f"supp_{idx}"
            registry[ref_id] = {**ref, "role": ref.get("role") or "相關新聞"}
            ordered_supps.append((ref_id, ref))

    return registry, ordered_supps


def _collect_source_meta(
    primary: dict[str, Any],
    supps: list[dict[str, Any]],
    fallback_ev: dict[str, Any],
    adopted_ids: set[str] | None = None,
) -> tuple[list[str], list[dict[str, str]]]:
    sources: list[str] = []
    source_links: list[dict[str, str]] = []
    seen_links: set[str] = set()
    adopted_set = adopted_ids or set()

    ordered_entries: list[tuple[str, dict[str, Any], bool]] = []
    if isinstance(primary, dict) and primary:
        ordered_entries.append(("main", primary, True))
    for idx, ref in enumerate(supps or [], start=1):
        if isinstance(ref, dict):
            ref_id = str(ref.get("ref_id") or f"supp_{idx}")
            ordered_entries.append((ref_id, ref, False))

    for ref_id, ref, is_primary in ordered_entries:
        src = " ".join(str(ref.get("source") or "").split()).strip()
        title = " ".join(str(ref.get("title") or fallback_ev.get("title") or "").split()).strip()
        url = str(ref.get("url") or ref.get("link") or "").strip()
        if src and src not in sources:
            sources.append(src)
        key = url or f"{src}:{title}"
        if (url or title) and key not in seen_links:
            seen_links.add(key)
            is_adopted = is_primary or (ref_id in adopted_set) or (ref.get("role") == "整合採納")
            source_links.append({
                "source": src,
                "title": title,
                "url": url,
                "role": "整合採納" if is_adopted else "相關新聞",
            })

    return sources, source_links


def _format_event_for_writer(
    ev: dict[str, Any],
    ordered_supps: list[tuple[str, dict[str, Any]]],
    summary_max_chars: int = 240,
) -> str:
    primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
    length_hint = str(ev.get("length_hint") or "").strip()

    lines = [
        f"指紋：{ev.get('fp') or ''}",
        f"上游分類：{ev.get('category') or '社會'}",
        f"上游標籤：{_sanitize_tag(ev.get('tag'))}",
        f"初擬標題：{compact_text_for_ai(str(ev.get('title') or primary.get('title') or ''), max_chars=100)}",
        f"初擬摘要：{compact_text_for_ai(str(ev.get('digest') or ''), max_chars=300)}",
    ]
    if length_hint:
        lines.append(f"篇幅評估建議：{length_hint}（全篇嚴格控制在 {MAX_ARTICLE_CHARS} 字以內，勿無限延伸發散）")

    if primary:
        lines.append(
            f"[ID: main] 來源：{primary.get('source') or '未知'}｜{compact_text_for_ai(str(primary.get('title') or ''), max_chars=90)}｜{primary.get('url') or ''}"
        )
        p_sum = compact_text_for_ai(str(primary.get("summary") or ""), max_chars=summary_max_chars)
        if p_sum:
            lines.append(f"[ID: main] 來源摘要：{p_sum}")
    else:
        lines.append("主來源：無")

    for ref_id, ref in ordered_supps:
        r_sum = compact_text_for_ai(str(ref.get("summary") or ""), max_chars=160)
        lines.append(
            f"[ID: {ref_id}] 來源：{ref.get('source') or '未知'}｜{compact_text_for_ai(str(ref.get('title') or ''), max_chars=90)}｜{ref.get('url') or ''}"
            + (f"｜{r_sum}" if r_sum else "")
        )

    bing_notes = [compact_text_for_ai(str(n), max_chars=180) for n in (ev.get("search_comparison_notes") or []) if str(n).strip()]
    if bing_notes:
        lines.append("Bing 搜尋對照線索（僅供脈絡與細節核對，勿擅自擴編無依據事實）：")
        lines.extend(f"- {n}" for n in bing_notes[:4])

    google_angles = [compact_text_for_ai(str(a), max_chars=90) for a in (ev.get("google_cross_angles") or []) if str(a).strip()]
    if google_angles:
        lines.append("Google 新聞交叉視角（供多方切入點比對）：")
        lines.extend(f"- {a}" for a in google_angles[:5])

    lines.append(
        "請在 JSON 中回傳 used_ref_ids（字串陣列，僅填入實際融入報導且有效之來源 ID，例如 [\"main\", \"supp_1\"]；"
        "若某補充來源無關、錯誤或未採用，請勿放入 used_ref_ids，也勿在閱讀提醒中提及剔除或錯誤引用）。"
    )
    return "\n".join(lines)


def _normalize_perspectives(raw_persp: Any) -> dict[str, Any]:
    persp = raw_persp if isinstance(raw_persp, dict) else {}

    def _norm_side(side_key: str, default_label: str, allow_empty: bool) -> dict[str, Any]:
        side_obj = persp.get(side_key)
        if not isinstance(side_obj, dict):
            return {"label": "" if allow_empty else default_label, "points": []}
        label = str(side_obj.get("label") or "").strip()
        raw_pts = side_obj.get("points") if isinstance(side_obj.get("points"), list) else []
        points = [compact_text_for_ai(str(p), max_chars=240) for p in raw_pts if str(p).strip()]
        if allow_empty and not points and not label:
            return {"label": "", "points": []}
        return {"label": label or default_label, "points": points}

    return {
        "side_a": _norm_side("side_a", "重點整理", allow_empty=False),
        "side_b": _norm_side("side_b", "", allow_empty=True),
    }


def _filter_sources_by_ids(
    parsed: dict[str, Any],
    registry: dict[str, dict[str, Any]],
    ordered_supps: list[tuple[str, dict[str, Any]]],
    fallback_primary: dict[str, Any],
    fallback_supps: list[dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]], list[str]]:
    if "used_ref_ids" not in parsed or not isinstance(parsed.get("used_ref_ids"), list):
        return fallback_primary, fallback_supps, []

    valid_ids: list[str] = []
    seen_ids: set[str] = set()
    for raw_id in parsed["used_ref_ids"]:
        ref_id = str(raw_id or "").strip()
        if ref_id in registry and ref_id not in seen_ids:
            seen_ids.add(ref_id)
            valid_ids.append(ref_id)

    filtered_primary = registry["main"] if "main" in seen_ids else fallback_primary
    filtered_supps = [ref for ref_id, ref in ordered_supps if ref_id in seen_ids]
    return filtered_primary, filtered_supps, valid_ids


def _parse_writer_article(
    parsed: dict[str, Any],
    fallback_ev: dict[str, Any],
) -> tuple[dict[str, Any], list[Any]]:
    primary = fallback_ev.get("primary") if isinstance(fallback_ev.get("primary"), dict) else {}
    title = str(
        parsed.get("title")
        or fallback_ev.get("title")
        or primary.get("title")
        or "未命名正刊報導"
    ).strip() or "未命名正刊報導"

    published_at = str(
        parsed.get("published_at")
        or primary.get("published_at")
        or ""
    ).strip()

    background = compact_text_for_ai(
        str(
            parsed.get("background")
            or parsed.get("summary")
            or fallback_ev.get("digest")
            or ""
        ),
        max_chars=MAX_ARTICLE_CHARS,
    )

    inherited_category = str(fallback_ev.get("category") or "社會").strip() or "社會"
    inherited_tag = _sanitize_tag(fallback_ev.get("tag"))

    raw_used_ids = parsed.get("used_ref_ids") if isinstance(parsed.get("used_ref_ids"), list) else []

    article_obj = {
        "title": title,
        "category": inherited_category,
        "tag": inherited_tag,
        "published_at": published_at,
        "background": background,
        "perspectives": _normalize_perspectives(parsed.get("perspectives")),
        "notice": compact_text_for_ai(str(parsed.get("notice") or ""), max_chars=240),
        "needs_followup": bool(parsed.get("needs_followup", False)),
    }
    return article_obj, raw_used_ids


def run_stage2_pipeline(
    events: list[dict[str, Any]],
    max_editions_per_run: int = 3,
    writer_model: str = DEFAULT_WRITER_MODEL,
    edition_prompt_file: str = DEFAULT_EDITION_PROMPT_FILE,
    max_retries: int = 3,
) -> dict[str, Any]:
    candidates = _select_edition_candidates(events, max_editions=max_editions_per_run)
    if not candidates:
        return {
            "phase": "stage2_neutralize_edition",
            "writer_model": writer_model,
            "total_events": 0,
            "edition_ok_count": 0,
            "failed_count": 0,
            "articles": [],
            "total_usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    writer_key = resolve_api_key("GEMINI_KEY_WRITER", "GEMINI_API_KEY")
    system_instruction, prompt_source = load_prompt_text(edition_prompt_file)
    print(f"[Editor 正刊] 模型：{writer_model} | 提示詞：{prompt_source} | 候選：{len(candidates)}")

    client = genai.Client(api_key=writer_key)
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.2,
        response_mime_type="application/json",
    )

    articles_out: list[dict[str, Any]] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    ok_count = 0
    failed_count = 0

    for ev in candidates:
        fp = str(ev.get("fp") or "").strip()
        inherited_category = str(ev.get("category") or "社會").strip() or "社會"
        inherited_tag = _sanitize_tag(ev.get("tag"))
        fallback_primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
        fallback_supps = ev.get("supplemental_refs") if isinstance(ev.get("supplemental_refs"), list) else []
        related_links = list(ev.get("related_links") or [])

        registry, ordered_supps = _build_ref_registry(ev)
        user_prompt = (
            "請依據以下事件資料撰寫平衡正刊 JSON（分類與標籤已由上游決定，無需另行分類）：\n\n"
            + _format_event_for_writer(ev, ordered_supps)
        )

        try:
            response = call_with_503_retry(client, writer_model, user_prompt, config, max_retries)
            raw_text = (getattr(response, "text", "") or "").strip()
            usage = extract_usage(response)
            for k in total_usage:
                total_usage[k] += int(usage.get(k) or 0)

            cleaned_json_text = raw_text
            if cleaned_json_text.startswith("```"):
                cleaned_json_text = "\n".join(
                    line for line in cleaned_json_text.splitlines() if not line.strip().startswith("```")
                ).strip()
            parsed_obj = json.loads(cleaned_json_text)
            if not isinstance(parsed_obj, dict):
                raise ValueError("正刊模型回傳非 JSON 物件")

            article_obj, _ = _parse_writer_article(parsed_obj, ev)
            out_primary, out_supps, used_ids = _filter_sources_by_ids(
                parsed=parsed_obj,
                registry=registry,
                ordered_supps=ordered_supps,
                fallback_primary=fallback_primary,
                fallback_supps=fallback_supps,
            )
            sources, source_links = _collect_source_meta(
                out_primary,
                out_supps,
                ev,
                adopted_ids=set(used_ids),
            )

            articles_out.append({
                "fp": fp,
                "status": "ok",
                "error": "",
                "category": inherited_category,
                "tag": inherited_tag,
                "title": article_obj["title"],
                "published_at": article_obj["published_at"],
                "primary": out_primary,
                "supplemental_refs": out_supps,
                "related_links": related_links,
                "sources": sources,
                "source_links": source_links,
                "used_ref_ids": used_ids,
                "article": article_obj,
                "usage": usage,
            })
            ok_count += 1
        except Exception as exc:
            failed_count += 1
            print(f"[警告] 正刊產出失敗（fp={fp}）：{exc}")
            sources, source_links = _collect_source_meta(fallback_primary, fallback_supps, ev)
            articles_out.append({
                "fp": fp,
                "status": "error",
                "error": str(exc),
                "category": inherited_category,
                "tag": inherited_tag,
                "title": str(ev.get("title") or "").strip(),
                "published_at": "",
                "primary": fallback_primary,
                "supplemental_refs": fallback_supps,
                "related_links": related_links,
                "sources": sources,
                "source_links": source_links,
                "used_ref_ids": [],
                "article": None,
                "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            })

    return {
        "phase": "stage2_neutralize_edition",
        "writer_model": writer_model,
        "prompt_source": prompt_source,
        "total_events": len(candidates),
        "edition_ok_count": ok_count,
        "failed_count": failed_count,
        "articles": articles_out,
        "total_usage": total_usage,
    }


run_stage2_neutralize = run_stage2_pipeline