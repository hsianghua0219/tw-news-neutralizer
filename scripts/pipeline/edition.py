"""
正刊長文生成、同事件進展追加與關聯脈絡組裝模組。

職責：
- 依配額挑選正刊候選並建立來源索引表（`main`, `supp_1..N`）。
- 區分全新正刊（`new`）、跨階段續寫（`new_stage`，串接前篇脈絡）與同事件補充（`append_update`）三種編輯提示。
- 呼叫編輯模型並依 `used_ref_ids` 嚴格回篩實際採納與相關連結，正規化雙觀點結構。

邊界條件：
- 候選筆數為 0 時直接回傳空報表而不讀取 API Key。
- 單篇產出或解析失敗時記錄錯誤紀錄並繼續處理其餘候選。
"""
from __future__ import annotations

import json
from typing import Any

from tools.tool_ai import (
    DEFAULT_MODEL,
    GLOBAL_FALLBACK_MODELS,
    build_json_generation_config,
    call_with_503_retry,
    call_with_fallback_chain,
    compact_text,
    create_genai_client,
    extract_usage,
    load_prompt_text,
    parse_json_dict,
    resolve_api_key,
)
from pipeline.topic import normalize_perspectives
from tools.tool_comments import collect_and_filter_community_comments
from tools.tool_config import get_prompt_file, render_prompt_template
from tools.tool_filter import (
    clamp_compact_label,
    extract_canonical_publisher,
    get_publisher_display_name,
    is_known_publisher_id,
)
from tools.tool_firestore import get_firestore_client, is_firestore_configured
from tools.tool_storage import load_json_dict, resolve_path

WRITER_ROTATION_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.6-flash",
)
DEFAULT_WRITER_MODEL = WRITER_ROTATION_MODELS[0]
DEFAULT_EDITION_PROMPT_FILE = "prompts/editor.md"
MAX_SUPP_REFS = 5
MAX_ARTICLE_CHARS = 750


def _select_edition_candidates(events: list[dict[str, Any]], max_editions: int) -> list[dict[str, Any]]:
    """
    篩選待進入編輯室的正刊候選：
    - `append_update`：完全不受單輪 `max_editions` 手動上限影響，只要通過台灣實質關聯即放行。
    - `new` / `new_stage`：`max_editions <= 0` 時全數放行（交由統一標準與動態單日上限控管）；
      手動指定正整數時依 `(特重大優先, edition_score, google_hot_score)` 排序截斷。
    """
    promoted = [
        ev
        for ev in events
        if isinstance(ev, dict)
        and ev.get("taiwan_relevant") is not False
        and bool(ev.get("to_edition", ev.get("promote_to_edition")))
    ]
    append_updates = [ev for ev in promoted if str(ev.get("event_action") or "new").strip().lower() == "append_update"]
    fresh_editions = [ev for ev in promoted if str(ev.get("event_action") or "new").strip().lower() != "append_update"]
    fresh_editions.sort(
        key=lambda ev: (
            1 if str(ev.get("edition_tier") or "").strip().lower() == "critical" else 0,
            int(ev.get("edition_score") or 0),
            float(ev.get("google_hot_score") or 0.0),
            float(ev.get("candidate_weight") or 0.0),
        ),
        reverse=True,
    )
    if max_editions > 0:
        fresh_editions = fresh_editions[:max_editions]
    return [*fresh_editions, *append_updates]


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
        pub_id = str(ref.get("publisher_id") or extract_canonical_publisher(ref) or "").strip()
        src = " ".join(str(ref.get("source") or "").split()).strip()
        if not src and pub_id:
            src = get_publisher_display_name(pub_id)
        title = " ".join(str(ref.get("title") or fallback_ev.get("title") or "").split()).strip()
        url = str(ref.get("url") or ref.get("link") or "").strip()
        if src and src not in sources:
            sources.append(src)
        key = url or f"{src}:{title}"
        if (url or title) and key not in seen_links:
            seen_links.add(key)
            is_adopted = is_primary or (ref_id in adopted_set) or (ref.get("role") == "整合採納")
            entry_out = {
                "source": src,
                "title": title,
                "url": url,
                "role": "整合採納" if is_adopted else "相關新聞",
            }
            if pub_id and is_known_publisher_id(pub_id):
                entry_out["publisher_id"] = pub_id
            img = str(ref.get("image") or ref.get("image_url") or "").strip()
            if img.startswith(("http://", "https://")):
                entry_out["image"] = img
            source_links.append(entry_out)

    return sources, source_links


def _load_existing_edition_doc(meta: dict[str, Any] | None) -> tuple[dict[str, Any], str]:
    if not isinstance(meta, dict):
        return {}, ""
    inline_doc = meta.get("canonical_doc")
    if isinstance(inline_doc, dict) and inline_doc:
        fp = str(inline_doc.get("fp") or meta.get("fp") or "").strip()
        rel_or_file = str(inline_doc.get("article_file") or meta.get("article_file") or meta.get("file_path") or f"firestore://articles/{fp}").strip()
        return dict(inline_doc), rel_or_file

    target_fp = str(meta.get("fp") or "").strip()
    if target_fp and is_firestore_configured(require_write=False):
        try:
            client = get_firestore_client(require_write=False)
            doc = client.get_document("articles", target_fp)
            if isinstance(doc, dict) and doc:
                clean_doc = {k: v for k, v in doc.items() if k != "_doc_id"}
                return clean_doc, str(clean_doc.get("article_file") or f"firestore://articles/{target_fp}")
        except Exception as exc:
            print(f"[警告] 自 Firestore 讀取既有正刊失敗（fp={target_fp}）：{exc}")

    candidates: list[str] = []
    fp_str = str(meta.get("file_path") or "").strip()
    if fp_str:
        candidates.append(fp_str)
    rel_str = str(meta.get("article_file") or "").strip()
    if rel_str:
        clean_rel = rel_str.lstrip("./")
        candidates.append(f"docs/{clean_rel}" if not clean_rel.startswith("docs/") else clean_rel)

    for raw_path in candidates:
        p = resolve_path(raw_path)
        data = load_json_dict(p)
        if data:
            return data, str(p)
    return {}, ""


def _select_editor_system_prompt(raw_prompt: str, mode: str) -> str:
    """依寫作模式動態保留共用原則與當下模式規則，避免把無關模式的 Schema 一起送入模型。"""
    text = str(raw_prompt or "")
    std_start, std_end = "<!-- MODE:STANDARD -->", "<!-- /MODE:STANDARD -->"
    app_start, app_end = "<!-- MODE:APPEND -->", "<!-- /MODE:APPEND -->"
    if std_start not in text or app_start not in text:
        return text
    if mode == "append_update":
        drop_s, drop_e = std_start, std_end
        keep_s, keep_e = app_start, app_end
    else:
        drop_s, drop_e = app_start, app_end
        keep_s, keep_e = std_start, std_end
    if drop_s in text and drop_e in text:
        head, rest = text.split(drop_s, 1)
        _, tail = rest.split(drop_e, 1)
        text = f"{head.rstrip()}\n\n{tail.lstrip()}"
    return text.replace(keep_s, "").replace(keep_e, "").strip()


def _format_refs_block(
    ev: dict[str, Any],
    ordered_supps: list[tuple[str, dict[str, Any]]],
    summary_max_chars: int = 240,
) -> list[str]:
    primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
    lines: list[str] = []
    if primary:
        lines.append(
            f"[main] {primary.get('source') or '未知'}｜{compact_text(str(primary.get('title') or ''), max_chars=90)}"
        )
        p_sum = compact_text(str(primary.get("summary") or ""), max_chars=summary_max_chars)
        if p_sum:
            lines.append(f"摘要：{p_sum}")
    else:
        lines.append("主來源：無")

    for ref_id, ref in ordered_supps:
        r_sum = compact_text(str(ref.get("summary") or ""), max_chars=160)
        lines.append(
            f"[{ref_id}] {ref.get('source') or '未知'}｜{compact_text(str(ref.get('title') or ''), max_chars=90)}"
            + (f"｜{r_sum}" if r_sum else "")
        )

    bing_notes = [compact_text(str(n), max_chars=180) for n in (ev.get("search_comparison_notes") or []) if str(n).strip()]
    if bing_notes:
        lines.append("Bing對照：")
        lines.extend(f"- {n}" for n in bing_notes[:4])

    google_angles = [compact_text(str(a), max_chars=90) for a in (ev.get("google_cross_angles") or []) if str(a).strip()]
    if google_angles:
        lines.append("交叉視角：")
        lines.extend(f"- {a}" for a in google_angles[:5])
    return lines


def _format_event_for_writer(
    ev: dict[str, Any],
    ordered_supps: list[tuple[str, dict[str, Any]]],
    summary_max_chars: int = 240,
    prev_edition_doc: dict[str, Any] | None = None,
) -> str:
    primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
    length_hint = str(ev.get("length_hint") or "").strip()
    lines: list[str] = []

    # 僅在主來源無摘要時補送上游初擬摘要，避免與 [main] 重複
    draft_digest = compact_text(str(ev.get("digest") or ""), max_chars=260)
    if draft_digest and not str(primary.get("summary") or "").strip():
        lines.append(f"事件摘要：{draft_digest}")
    if length_hint:
        lines.append(f"篇幅建議：{length_hint}（<={MAX_ARTICLE_CHARS}字）")

    if prev_edition_doc:
        prev_title = str(prev_edition_doc.get("title") or "").strip()
        prev_bg = compact_text(str(prev_edition_doc.get("background") or ""), max_chars=320)
        lines.append(
            f"前情（new_stage｜{prev_title}）：\n{prev_bg}\n"
            "請於 background 開頭簡潔銜接前情與新階段。"
        )

    lines.extend(_format_refs_block(ev, ordered_supps, summary_max_chars=summary_max_chars))
    return "\n".join(lines)


def _format_append_update_prompt(
    ev: dict[str, Any],
    existing_doc: dict[str, Any],
    ordered_supps: list[tuple[str, dict[str, Any]]],
    summary_max_chars: int = 240,
) -> str:
    existing_title = str(existing_doc.get("title") or ev.get("title") or "").strip()
    existing_bg = compact_text(str(existing_doc.get("background") or ""), max_chars=480)
    existing_persp = normalize_perspectives(existing_doc.get("perspectives"), max_items=8, max_point_chars=200)
    existing_pts: list[str] = []
    for entry in existing_persp:
        lbl = str(entry.get("actor") or "").strip()
        pts = [str(x).strip() for x in (entry.get("points") or []) if str(x).strip()]
        if pts:
            existing_pts.append(f"{lbl}：{'；'.join(pts[:3])}" if lbl else "；".join(pts[:3]))

    lines = [
        f"既有標題：{existing_title}",
        f"既有內文：{existing_bg}",
    ]
    if existing_pts:
        lines.append("既有觀點：" + " ｜ ".join(existing_pts))
    progress_hint = compact_text(str(ev.get("progress_summary") or ""), max_chars=180)
    if progress_hint:
        lines.append(f"上游新進展線索：{progress_hint}")

    lines.append("\n新收錄來源：")
    lines.extend(_format_refs_block(ev, ordered_supps, summary_max_chars=summary_max_chars))
    return "\n".join(lines)


def _normalize_perspectives(raw_persp: Any) -> list[dict[str, Any]]:
    return normalize_perspectives(raw_persp, max_items=8, max_point_chars=240)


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

    published_at = str(parsed.get("published_at") or primary.get("published_at") or "").strip()
    background = compact_text(
        str(parsed.get("background") or parsed.get("summary") or fallback_ev.get("digest") or ""),
        max_chars=MAX_ARTICLE_CHARS,
    )
    inherited_category = str(fallback_ev.get("category") or "社會").strip() or "社會"
    inherited_tag = clamp_compact_label(fallback_ev.get("tag"), max_chars=4)
    raw_used_ids = parsed.get("used_ref_ids") if isinstance(parsed.get("used_ref_ids"), list) else []

    article_obj = {
        "title": title,
        "category": inherited_category,
        "tag": inherited_tag,
        "published_at": published_at,
        "background": background,
        "perspectives": _normalize_perspectives(parsed.get("perspectives")),
        "notice": compact_text(str(parsed.get("notice") or ""), max_chars=240),
        "needs_followup": bool(parsed.get("needs_followup", False)),
    }
    return article_obj, raw_used_ids


def _call_writer_json(
    client: Any,
    writer_chain: list[str],
    user_prompt: str,
    config: Any,
    max_retries: int,
    primary_max_retries: int = 1,
    usage_out: dict[str, int] | None = None,
    fp: str = "",
) -> tuple[dict[str, Any], dict[str, int], str]:
    """
    呼叫編輯模型鏈並以容錯方式解析 JSON；
    若模型回傳 HTTP 200 但 JSON 結構損毀且無法安全修補，則自動改用下一順位模型重試，
    並將所有嘗試之 Token 用量累加回 `usage_out`。
    """
    full_chain: list[str] = []
    for name in [*writer_chain, *GLOBAL_FALLBACK_MODELS]:
        cleaned = str(name or "").strip()
        if cleaned and cleaned not in full_chain:
            full_chain.append(cleaned)

    accum_usage: dict[str, int] = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    if usage_out is not None:
        usage_out.clear()
        usage_out.update(accum_usage)

    attempted_models: set[str] = set()
    last_exc: Exception | None = None

    while True:
        remaining = [m for m in full_chain if m not in attempted_models]
        if not remaining:
            break

        response, used_m = call_with_fallback_chain(
            client,
            remaining,
            user_prompt,
            config,
            max_retries=max_retries,
            primary_max_retries=primary_max_retries,
            include_global_fallback=False,
        )
        usage = extract_usage(response)
        for k in accum_usage:
            accum_usage[k] += int(usage.get(k) or 0)
        if usage.get("thoughts_tokens"):
            accum_usage["thoughts_tokens"] = accum_usage.get("thoughts_tokens", 0) + int(usage["thoughts_tokens"])
        if usage_out is not None:
            usage_out.clear()
            usage_out.update(accum_usage)

        raw_text = (getattr(response, "text", "") or "").strip()
        try:
            parsed_obj = parse_json_dict(raw_text, extract_brace_fallback=True)
            return parsed_obj, accum_usage, used_m
        except (json.JSONDecodeError, ValueError) as exc:
            last_exc = exc
            if not used_m or used_m in attempted_models:
                break
            attempted_models.add(used_m)
            # 若 call_with_fallback_chain 已跳過前序模型並降級至 used_m，前序模型視為已嘗試失敗，不再重複呼叫
            if used_m in remaining:
                for skipped in remaining[: remaining.index(used_m)]:
                    attempted_models.add(skipped)
            preview = " ".join(raw_text.split())[:120]
            next_candidates = [m for m in full_chain if m not in attempted_models]
            fp_tag = f"fp={fp}, " if fp else ""
            if next_candidates:
                print(
                    f"[正刊 JSON 重試] 模型 `{used_m}` 回傳無法解析之 JSON（{fp_tag}{exc}；片段={preview!r}），"
                    f"改由 `{next_candidates[0]}` 重試..."
                )
            else:
                print(
                    f"[警告] 正刊 JSON 解析失敗且已無備援模型（{fp_tag}model={used_m}；片段={preview!r}）：{exc}"
                )

    if last_exc is not None:
        raise last_exc
    raise RuntimeError("編輯模型鏈路無可用模型")


def run_edition(
    events: list[dict[str, Any]],
    max_editions_per_run: int = 0,
    writer_model: str = DEFAULT_WRITER_MODEL,
    edition_prompt_file: str | None = None,
    max_retries: int = 3,
) -> dict[str, Any]:
    """
    執行第二階段正刊長文生成與舊正刊進展追加判斷。

    輸入：
    - events: 經下游路由的正刊候選事件串列。
    - max_editions_per_run: 選填手動安全截斷上限（預設 0＝不限制單輪篇數，完全由統一標準與動態單日上限決定；不影響 append_update）。
    - writer_model, edition_prompt_file, max_retries: 編輯模型設定與重試次數。

    輸出：
    - 第二階段報告字典，含成功/跳過/失敗計數、Token 用量及 `articles` 產物陣列。
    """
    custom_writer = str(writer_model or "").strip()
    use_rotation = not custom_writer or custom_writer in WRITER_ROTATION_MODELS
    writer_label = " / ".join(WRITER_ROTATION_MODELS) if use_rotation else custom_writer

    candidates = _select_edition_candidates(events, max_editions=max_editions_per_run)
    if not candidates:
        return {
            "phase": "stage2_neutralize_edition",
            "writer_model": writer_label,
            "total_events": 0,
            "edition_ok_count": 0,
            "append_ok_count": 0,
            "skipped_no_progress_count": 0,
            "failed_count": 0,
            "articles": [],
            "total_usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    writer_key = resolve_api_key("GEMINI_KEY_WRITER", "GEMINI_API_KEY")
    resolved_prompt_file = edition_prompt_file or get_prompt_file("editor")
    raw_instruction, prompt_source = load_prompt_text(resolved_prompt_file)
    system_instruction = render_prompt_template(raw_instruction)
    print(f"[Editor 正刊] 模型：{writer_label} | 提示詞：{prompt_source} | 候選：{len(candidates)}")

    client = create_genai_client(writer_key)
    standard_config = build_json_generation_config(
        system_instruction=_select_editor_system_prompt(system_instruction, "standard"),
        temperature=0.2,
    )
    append_config = build_json_generation_config(
        system_instruction=_select_editor_system_prompt(system_instruction, "append_update"),
        temperature=0.2,
    )

    articles_out: list[dict[str, Any]] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    ok_count = 0
    append_ok_count = 0
    skipped_no_progress_count = 0
    failed_count = 0
    community_comments_count = 0
    followup_comments_count = 0

    for idx, ev in enumerate(candidates):
        fp = str(ev.get("fp") or "").strip()
        event_action = str(ev.get("event_action") or "new").strip().lower()
        inherited_category = str(ev.get("category") or "社會").strip() or "社會"
        inherited_tag = clamp_compact_label(ev.get("tag"), max_chars=4)
        fallback_primary = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
        fallback_supps = ev.get("supplemental_refs") if isinstance(ev.get("supplemental_refs"), list) else []
        related_links = list(ev.get("related_links") or [])

        registry, ordered_supps = _build_ref_registry(ev)

        # 輕／舊模型優先、新模型後用（3.5 Flash Lite -> 3 Flash -> 3.6 Flash）；失敗依序降級至總備援
        writer_chain = list(WRITER_ROTATION_MODELS) if use_rotation else [custom_writer]

        if event_action == "append_update":
            existing_doc, existing_file_path = _load_existing_edition_doc(ev.get("existing_article_meta"))
            if existing_doc and existing_file_path:
                user_prompt = _format_append_update_prompt(ev, existing_doc, ordered_supps)
                attempt_usage: dict[str, int] = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
                try:
                    parsed_obj, usage, used_m = _call_writer_json(
                        client,
                        writer_chain,
                        user_prompt,
                        append_config,
                        max_retries=max_retries,
                        primary_max_retries=1,
                        usage_out=attempt_usage,
                        fp=fp,
                    )
                    for k in total_usage:
                        total_usage[k] += int(usage.get(k) or 0)
                    has_new_progress = bool(parsed_obj.get("has_new_progress", False))
                    update_note = compact_text(str(parsed_obj.get("update_note") or ""), max_chars=240)
                    if not has_new_progress or not update_note:
                        skipped_no_progress_count += 1
                        articles_out.append({
                            "fp": fp,
                            "mode": "append_update",
                            "status": "skipped_no_progress",
                            "error": "",
                            "category": inherited_category,
                            "tag": inherited_tag,
                            "title": str(existing_doc.get("title") or ev.get("title") or "").strip(),
                            "published_at": str(existing_doc.get("published_at") or "").strip(),
                            "article": None,
                            "usage": usage,
                        })
                        continue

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
                    raw_new_persp = parsed_obj.get("new_perspectives")
                    if raw_new_persp is None:
                        fallback_legacy: list[dict[str, Any]] = []
                        sa_pts = [
                            compact_text(str(p), max_chars=240)
                            for p in (parsed_obj.get("side_a_new_points") or [])
                            if str(p).strip()
                        ]
                        sb_pts = [
                            compact_text(str(p), max_chars=240)
                            for p in (parsed_obj.get("side_b_new_points") or [])
                            if str(p).strip()
                        ]
                        if sa_pts:
                            fallback_legacy.append({"actor": "重點整理", "points": sa_pts})
                        if sb_pts:
                            fallback_legacy.append({"actor": "最新回應", "points": sb_pts})
                        raw_new_persp = fallback_legacy
                    new_persp = normalize_perspectives(raw_new_persp, max_items=8, max_point_chars=240)
                    # 續報／追報時覆抓一次與初次「社群風向」不同的高熱度留言（嚴格門檻、寧缺勿濫）
                    followup_comments: list[dict[str, Any]] = []
                    followup_usage: dict[str, int] = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
                    try:
                        existing_seen_comments: list[dict[str, Any]] = []
                        if isinstance(existing_doc.get("community_comments"), list):
                            existing_seen_comments.extend(existing_doc["community_comments"])
                        if isinstance(existing_doc.get("followup_comments"), list):
                            existing_seen_comments.extend(existing_doc["followup_comments"])
                        followup_ev = {
                            **ev,
                            "title": str(existing_doc.get("title") or ev.get("title") or "").strip(),
                            "category": str(existing_doc.get("category") or inherited_category),
                            "tag": clamp_compact_label(existing_doc.get("tag") or inherited_tag, max_chars=4),
                            "digest": f"續報進展：{update_note}",
                        }
                        followup_comments, followup_usage = collect_and_filter_community_comments(
                            followup_ev,
                            max_retries=min(2, max_retries),
                            client=client,
                            exclude_comments=existing_seen_comments,
                            followup_mode=True,
                        )
                        for k in total_usage:
                            total_usage[k] += int(followup_usage.get(k) or 0)
                        if followup_comments:
                            followup_comments_count += len(followup_comments)
                    except Exception as fc_exc:
                        print(f"[警告] 續報網友熱評擷取略過（fp={fp}）：{fc_exc}")

                    combined_append_usage = {
                        k: int(usage.get(k) or 0) + int(followup_usage.get(k) or 0)
                        for k in ("prompt_tokens", "candidates_tokens", "total_tokens")
                    }
                    combined_append_thoughts = int(usage.get("thoughts_tokens") or 0) + int(
                        followup_usage.get("thoughts_tokens") or 0
                    )
                    if combined_append_thoughts > 0:
                        combined_append_usage["thoughts_tokens"] = combined_append_thoughts
                    append_out: dict[str, Any] = {
                        "fp": fp,
                        "mode": "append_update",
                        "status": "ok",
                        "error": "",
                        "existing_file_path": existing_file_path,
                        "existing_canonical_doc": existing_doc,
                        "category": str(existing_doc.get("category") or inherited_category),
                        "tag": clamp_compact_label(existing_doc.get("tag") or inherited_tag, max_chars=4),
                        "title": str(existing_doc.get("title") or ev.get("title") or "").strip(),
                        "published_at": str(existing_doc.get("published_at") or "").strip(),
                        "image": str(ev.get("image") or out_primary.get("image") or "").strip(),
                        "primary": out_primary,
                        "supplemental_refs": out_supps,
                        "related_links": related_links,
                        "sources": sources,
                        "source_links": source_links,
                        "used_ref_ids": used_ids,
                        "google_hot_rank": int(ev.get("google_hot_rank") or 0),
                        "google_hot_score": float(ev.get("google_hot_score") or 0.0),
                        "google_hot_matched": bool(ev.get("google_hot_matched", False)),
                        "google_fallback": bool(ev.get("google_fallback", False)),
                        "update_payload": {
                            "update_note": update_note,
                            "new_perspectives": new_persp,
                            "notice": compact_text(str(parsed_obj.get("notice") or ""), max_chars=240),
                        },
                        "article": None,
                        "usage": combined_append_usage,
                    }
                    if followup_comments:
                        append_out["followup_comments"] = followup_comments
                    if ev.get("merged_from_fps"):
                        append_out["merged_from_fps"] = list(dict.fromkeys(str(x).strip() for x in ev["merged_from_fps"] if str(x).strip()))
                    articles_out.append(append_out)
                    append_ok_count += 1
                    continue
                except Exception as exc:
                    for k in total_usage:
                        total_usage[k] += int(attempt_usage.get(k) or 0)
                    failed_count += 1
                    print(f"[警告] 正刊進展補充失敗（fp={fp}）：{exc}")
                    articles_out.append({
                        "fp": fp,
                        "mode": "append_update",
                        "status": "error",
                        "error": str(exc),
                        "category": inherited_category,
                        "tag": inherited_tag,
                        "title": str(ev.get("title") or "").strip(),
                        "published_at": "",
                        "article": None,
                        "usage": dict(attempt_usage),
                    })
                    continue

        prev_edition_doc: dict[str, Any] | None = None
        prev_edition_meta = ev.get("previous_edition_meta") if isinstance(ev.get("previous_edition_meta"), dict) else None
        if event_action == "new_stage" and prev_edition_meta:
            loaded_prev, _ = _load_existing_edition_doc(prev_edition_meta)
            prev_edition_doc = loaded_prev or prev_edition_meta

        # 寫文前：擷取 YouTube (yt-dlp) 與 PTT 熱門留言各前百字，交由 AI 僅回覆保留 ID 清單，由後端整合（AI 不改寫）
        kept_comments: list[dict[str, Any]] = []
        comment_usage: dict[str, int] = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
        try:
            kept_comments, comment_usage = collect_and_filter_community_comments(
                ev,
                max_retries=min(2, max_retries),
                client=client,
            )
            for k in total_usage:
                total_usage[k] += int(comment_usage.get(k) or 0)
            if kept_comments:
                community_comments_count += len(kept_comments)
        except Exception as c_exc:
            print(f"[警告] 正刊前置社群留言擷取略過（fp={fp}）：{c_exc}")

        user_prompt = _format_event_for_writer(ev, ordered_supps, prev_edition_doc=prev_edition_doc)

        attempt_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
        try:
            parsed_obj, usage, used_m = _call_writer_json(
                client,
                writer_chain,
                user_prompt,
                standard_config,
                max_retries=max_retries,
                primary_max_retries=1,
                usage_out=attempt_usage,
                fp=fp,
            )
            for k in total_usage:
                total_usage[k] += int(usage.get(k) or 0)
            combined_article_usage = {
                k: int(usage.get(k) or 0) + int(comment_usage.get(k) or 0)
                for k in ("prompt_tokens", "candidates_tokens", "total_tokens")
            }
            combined_article_thoughts = int(usage.get("thoughts_tokens") or 0) + int(
                comment_usage.get("thoughts_tokens") or 0
            )
            if combined_article_thoughts > 0:
                combined_article_usage["thoughts_tokens"] = combined_article_thoughts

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

            resolved_image = str(ev.get("image") or out_primary.get("image") or "").strip()
            resolved_image_src = str(ev.get("image_source") or out_primary.get("source") or "").strip()
            resolved_image_link = str(ev.get("image_link") or out_primary.get("url") or "").strip()
            if not resolved_image:
                for x in (out_supps + related_links):
                    if isinstance(x, dict):
                        x_img = str(x.get("image") or "").strip()
                        if x_img.startswith(("http://", "https://")):
                            resolved_image = x_img
                            resolved_image_src = str(x.get("source") or x.get("publisher") or "").strip()
                            resolved_image_link = str(x.get("url") or "").strip()
                            break

            out_record: dict[str, Any] = {
                "fp": fp,
                "mode": "new_stage" if event_action == "new_stage" else "new",
                "status": "ok",
                "error": "",
                "category": inherited_category,
                "tag": inherited_tag,
                "title": article_obj["title"],
                "published_at": article_obj["published_at"],
                "image": resolved_image,
                "image_source": resolved_image_src,
                "image_link": resolved_image_link,
                "primary": out_primary,
                "supplemental_refs": out_supps,
                "related_links": related_links,
                "sources": sources,
                "source_links": source_links,
                "used_ref_ids": used_ids,
                "google_hot_rank": int(ev.get("google_hot_rank") or 0),
                "google_hot_score": float(ev.get("google_hot_score") or 0.0),
                "google_hot_matched": bool(ev.get("google_hot_matched", False)),
                "google_fallback": bool(ev.get("google_fallback", False)),
                "article": article_obj,
                "usage": combined_article_usage,
            }
            if kept_comments:
                out_record["community_comments"] = kept_comments
            for _meta_key in ("edition_tier", "edition_score", "edition_rubric", "edition_reason", "single_source_exception", "edition_breakthrough", "edition_budget_zone"):
                if _meta_key in ev:
                    out_record[_meta_key] = ev[_meta_key]
            if ev.get("merged_from_fps"):
                out_record["merged_from_fps"] = list(dict.fromkeys(str(x).strip() for x in ev["merged_from_fps"] if str(x).strip()))
            if event_action == "new_stage" and prev_edition_meta:
                out_record["previous_edition"] = {
                    "fp": str(ev.get("previous_fp") or prev_edition_meta.get("fp") or "").strip(),
                    "title": str(prev_edition_meta.get("title") or "").strip(),
                    "published_at": str(prev_edition_meta.get("published_at") or "").strip(),
                    "article_file": str(prev_edition_meta.get("article_file") or "").strip(),
                }

            articles_out.append(out_record)
            ok_count += 1
        except Exception as exc:
            for k in total_usage:
                total_usage[k] += int(attempt_usage.get(k) or 0)
            failed_count += 1
            print(f"[警告] 正刊產出失敗（fp={fp}）：{exc}")
            sources, source_links = _collect_source_meta(fallback_primary, fallback_supps, ev)
            articles_out.append({
                "fp": fp,
                "mode": "new_stage" if event_action == "new_stage" else "new",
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
                "usage": {
                    k: int(attempt_usage.get(k) or 0) + int(comment_usage.get(k) or 0)
                    for k in ("prompt_tokens", "candidates_tokens", "total_tokens")
                },
            })

    return {
        "phase": "stage2_neutralize_edition",
        "writer_model": writer_label,
        "prompt_source": prompt_source,
        "total_events": len(candidates),
        "edition_ok_count": ok_count,
        "append_ok_count": append_ok_count,
        "skipped_no_progress_count": skipped_no_progress_count,
        "failed_count": failed_count,
        "community_comments_count": community_comments_count,
        "followup_comments_count": followup_comments_count,
        "articles": articles_out,
        "total_usage": total_usage,
    }
