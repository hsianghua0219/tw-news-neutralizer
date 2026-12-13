from __future__ import annotations

from datetime import datetime
import json
import re
from typing import Any

from google import genai
from google.genai import types

from external_search import extract_og_image_url, fetch_dual_news_evidence
from gemini_core import (
    DEFAULT_SCOUT_MODEL,
    DEFAULT_SCOUT_PROMPT_FILE,
    TAIPEI_TZ,
    call_with_503_retry,
    compact_text_for_ai,
    extract_usage,
    is_placeholder_fp,
    load_prompt_text,
    now_taipei,
    resolve_api_key,
)

_ALLOWED_CATEGORIES = {"政治", "政策", "民生", "社會", "國際", "科技"}
_MAX_FP_LEN = 24


def _build_batches(candidates: list[dict[str, Any]], batch_size: int, max_integrate: int) -> list[list[dict[str, Any]]]:
    safe_size = max(1, batch_size)
    batches = [candidates[i : i + safe_size] for i in range(0, len(candidates), safe_size)]
    return batches[:max_integrate] if max_integrate > 0 else batches


def _format_compact_line(code: str, item: dict[str, Any], summary_max_chars: int) -> str:
    title = compact_text_for_ai(str(item.get("title") or ""), max_chars=90)
    raw_body = item.get("summary") or item.get("rss_text") or ""
    snippet = compact_text_for_ai(str(raw_body), max_chars=summary_max_chars)
    if snippet and snippet != title:
        return f"[{code}] {title}｜{snippet}"
    return f"[{code}] {compact_text_for_ai(title, max_chars=summary_max_chars)}"


def _resolve_batch_mmdd(batch_items: list[dict[str, Any]]) -> str:
    for item in batch_items:
        raw_dt = str(item.get("published_at") or "").strip()
        if not raw_dt:
            continue
        try:
            dt = datetime.fromisoformat(raw_dt)
            dt = dt.replace(tzinfo=TAIPEI_TZ) if dt.tzinfo is None else dt.astimezone(TAIPEI_TZ)
            return dt.strftime("%m%d")
        except Exception:
            continue
    return now_taipei().strftime("%m%d")


def _sanitize_fp(raw_fp: str) -> str:
    cleaned = re.sub(r"[^\w\u4e00-\u9fff]+", "_", str(raw_fp or "").strip())
    cleaned = re.sub(r"_+", "_", cleaned).strip("_")
    return cleaned[:_MAX_FP_LEN].rstrip("_") if len(cleaned) > _MAX_FP_LEN else cleaned


def _split_fp_slots(fp: str) -> tuple[str, str, str]:
    s = (fp or "").strip()
    m = re.match(r"^(\d{4})_?(.+)$", s)
    if m:
        mmdd = m.group(1)
        rest = m.group(2)
    else:
        mmdd = ""
        rest = s

    parts = [p for p in rest.split("_") if p]
    target = parts[0] if len(parts) >= 1 else ""
    anchor = "_".join(parts[1:]) if len(parts) >= 2 else ""
    return mmdd, target, anchor


def _text_tokens(text: str) -> set[str]:
    norm = re.sub(r"[^\w\u4e00-\u9fff]+", "", (text or "").lower())
    if not norm:
        return set()
    if len(norm) == 1:
        return {norm}
    tokens = {norm[i : i + 2] for i in range(len(norm) - 1)}
    if len(norm) >= 2:
        tokens.add(norm)
    return tokens


def _slot_similarity(a: str, b: str) -> float:
    sa = re.sub(r"[^\w\u4e00-\u9fff]+", "", (a or "").lower())
    sb = re.sub(r"[^\w\u4e00-\u9fff]+", "", (b or "").lower())
    if not sa or not sb:
        return 0.0
    if sa == sb:
        return 1.0
    if sa in sb or sb in sa:
        return min(len(sa), len(sb)) / max(len(sa), len(sb))
    ta = _text_tokens(sa)
    tb = _text_tokens(sb)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / min(len(ta), len(tb))


def _find_matching_existing_fp(candidate_fp: str, existing_fps: list[str]) -> str | None:
    if candidate_fp in existing_fps:
        return candidate_fp

    cand_mmdd, cand_target, cand_anchor = _split_fp_slots(candidate_fp)
    if not cand_target and not cand_anchor:
        return None

    best_fp: str | None = None
    best_score = 0.0

    for prev_fp in existing_fps:
        prev_mmdd, prev_target, prev_anchor = _split_fp_slots(prev_fp)
        if cand_mmdd and prev_mmdd and cand_mmdd != prev_mmdd:
            continue

        target_sim = _slot_similarity(cand_target, prev_target)
        anchor_sim = _slot_similarity(cand_anchor, prev_anchor)

        if target_sim >= 0.65:
            score = 0.75 * target_sim + 0.25 * anchor_sim
            if score > best_score:
                best_score = score
                best_fp = prev_fp
            continue

        if cand_anchor and prev_anchor and anchor_sim >= 0.75 and target_sim >= 0.45:
            score = 0.5 * target_sim + 0.5 * anchor_sim
            if score > best_score:
                best_score = score
                best_fp = prev_fp

    return best_fp


def _parse_bool_flag(val: Any, default: bool = False) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    if isinstance(val, str):
        low = val.strip().lower()
        if low in {"true", "1", "yes", "y"}:
            return True
        if low in {"false", "0", "no", "n"}:
            return False
    return default


def _normalize_category(raw: Any) -> str:
    cat = str(raw or "").strip()
    return cat if cat in _ALLOWED_CATEGORIES else "社會"


def _normalize_tag(raw: Any) -> str:
    tag = re.sub(r"\s+", "", str(raw or "").strip())
    return tag[:4] if len(tag) > 4 else tag


def _normalize_keywords(raw: Any) -> list[str]:
    if not isinstance(raw, list):
        return []
    out: list[str] = []
    for k in raw:
        kw = " ".join(str(k or "").split()).strip()
        if kw and kw not in out:
            out.append(kw[:24])
        if len(out) >= 3:
            break
    return out


def _normalize_scout_action(raw_action: Any, match_existing: bool, has_matched_fp: bool, primary_id: str) -> str:
    act = str(raw_action or "").strip().lower()
    if act in {"pass", "duplicate", "skip"}:
        return "pass"
    if act in {"append_update", "append", "update", "followup"}:
        return "append_update"
    if act in {"new_stage", "new_edition", "new_article"}:
        return "new_stage"
    if act == "new":
        return "new"
    if match_existing or has_matched_fp or not primary_id:
        return "pass"
    return "new"


def _make_distinct_stage_fp(
    raw_fp: str,
    matched_fp: str,
    batch_mmdd: str,
    known_fps: list[str],
) -> str:
    known_set = set(known_fps)
    if raw_fp and not is_placeholder_fp(raw_fp) and raw_fp != matched_fp and raw_fp not in known_set:
        return raw_fp
    _, target, _ = _split_fp_slots(matched_fp)
    base_target = target or "後續進展"
    for suffix in ("新階段", "進展", "續報", "後續"):
        cand = _sanitize_fp(f"{batch_mmdd}_{base_target}_{suffix}")
        if cand and cand != matched_fp and cand not in known_set:
            return cand
    idx = 2
    while True:
        cand = _sanitize_fp(f"{batch_mmdd}_{base_target}_續{idx}")
        if cand and cand != matched_fp and cand not in known_set:
            return cand
        idx += 1


def _parse_scout_entries(raw_text: str) -> tuple[list[dict[str, Any]], int]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = "\n".join(line for line in text.splitlines() if not line.strip().startswith("```")).strip()

    parsed = json.loads(text)
    if not isinstance(parsed, list):
        raise ValueError("模型回傳非 JSON 陣列")

    entries: list[dict[str, Any]] = []
    advertorial_skipped = 0
    for elem in parsed:
        if isinstance(elem, str):
            fp = _sanitize_fp(elem)
            if fp and not is_placeholder_fp(fp):
                entries.append({
                    "fp": fp,
                    "matched_fp": fp,
                    "match_existing": True,
                    "action": "pass",
                    "has_new_progress": False,
                    "progress_summary": "",
                    "primary_id": "",
                    "duplicate_ids": [],
                    "category": "社會",
                    "tag": "",
                    "title": "",
                    "digest": "",
                    "has_public_value": True,
                    "to_digest": True,
                    "to_edition": False,
                    "is_topic_candidate": False,
                    "promote_to_edition": False,
                    "search_keywords": [],
                })
        elif isinstance(elem, dict):
            if _parse_bool_flag(elem.get("is_advertorial"), default=False):
                advertorial_skipped += 1
                continue

            raw_fp = _sanitize_fp(str(elem.get("fp") or ""))
            raw_matched_fp = _sanitize_fp(str(elem.get("matched_fp") or ""))
            fp = "" if is_placeholder_fp(raw_fp) else raw_fp
            matched_fp = "" if is_placeholder_fp(raw_matched_fp) else raw_matched_fp
            if not fp and not matched_fp:
                continue
            if not fp and matched_fp:
                fp = matched_fp

            primary_id = str(elem.get("primary_id") or "").strip().upper()
            raw_dups = elem.get("duplicate_ids")
            dup_list = raw_dups if isinstance(raw_dups, list) else []
            dup_ids = [
                str(d).strip().upper()
                for d in dup_list
                if str(d).strip().upper() and str(d).strip().upper() != primary_id
            ]

            match_existing = _parse_bool_flag(elem.get("match_existing"), default=bool(matched_fp))
            action = _normalize_scout_action(
                elem.get("action"),
                match_existing=match_existing,
                has_matched_fp=bool(matched_fp),
                primary_id=primary_id,
            )
            if action in {"pass", "append_update", "new_stage"}:
                match_existing = True
                if not matched_fp:
                    matched_fp = fp

            has_new_progress = _parse_bool_flag(
                elem.get("has_new_progress"),
                default=(action in {"append_update", "new_stage"}),
            )
            progress_summary = str(
                elem.get("progress_summary")
                or elem.get("update_summary")
                or elem.get("digest")
                or elem.get("summary")
                or ""
            ).strip()

            raw_promote = elem.get("promote_to_edition")
            if raw_promote is None:
                raw_promote = elem.get("needs_edition") or elem.get("needs_online_search")

            promote = _parse_bool_flag(raw_promote, default=(action in {"append_update", "new_stage"}))
            has_public_value = _parse_bool_flag(elem.get("has_public_value"), default=True)
            to_digest = _parse_bool_flag(elem.get("to_digest"), default=(action != "append_update"))
            to_edition = (
                _parse_bool_flag(elem.get("to_edition"), default=promote)
                or promote
                or action in {"append_update", "new_stage"}
            )
            is_topic_candidate = _parse_bool_flag(
                elem.get("is_topic_candidate"),
                default=(has_public_value and (to_edition or len(dup_ids) >= 1)),
            )
            keywords = _normalize_keywords(elem.get("search_keywords")) if (to_edition or to_digest) else []

            entries.append({
                "fp": fp,
                "matched_fp": matched_fp,
                "match_existing": match_existing,
                "action": action,
                "has_new_progress": has_new_progress,
                "progress_summary": progress_summary,
                "primary_id": primary_id,
                "duplicate_ids": list(dict.fromkeys(dup_ids)),
                "category": _normalize_category(elem.get("category")),
                "tag": _normalize_tag(elem.get("tag")),
                "title": str(elem.get("title") or "").strip(),
                "digest": str(elem.get("digest") or elem.get("summary") or progress_summary).strip(),
                "has_public_value": has_public_value,
                "to_digest": to_digest,
                "to_edition": to_edition,
                "is_topic_candidate": is_topic_candidate,
                "promote_to_edition": to_edition,
                "search_keywords": keywords,
            })
    return entries, advertorial_skipped


def _item_to_ref(code: str, item: dict[str, Any], role: str = "相關新聞") -> dict[str, str]:
    ref = {
        "batch_code": code,
        "id": str(item.get("id") or item.get("url") or ""),
        "source": str(item.get("source") or ""),
        "title": str(item.get("title") or ""),
        "url": str(item.get("url") or ""),
        "published_at": str(item.get("published_at") or ""),
        "summary": str(item.get("summary") or ""),
        "role": role,
    }
    img_url = str(item.get("image") or item.get("image_url") or "").strip()
    if img_url.startswith(("http://", "https://")):
        ref["image"] = img_url
    return ref


def _append_unique_ref(ref_list: list[dict[str, str]], ref: dict[str, str]) -> bool:
    target_url = ref.get("url")
    if not target_url or any(r.get("url") == target_url for r in ref_list):
        return False
    ref_list.append(ref)
    return True


def _build_multi_source_fields(
    primary_ref: dict[str, str],
    supp_refs: list[dict[str, str]],
    adopted_urls: set[str] | None = None,
) -> tuple[list[str], list[dict[str, str]]]:
    sources: list[str] = []
    source_links: list[dict[str, str]] = []
    seen_links: set[str] = set()
    adopted_set = adopted_urls or set()

    all_refs = [(primary_ref, True)] + [(r, False) for r in (supp_refs or [])]
    for ref, is_primary in all_refs:
        if not isinstance(ref, dict):
            continue
        src = " ".join(str(ref.get("source") or "").split()).strip()
        title = " ".join(str(ref.get("title") or "").split()).strip()
        url = str(ref.get("url") or "").strip()
        if src and src not in sources:
            sources.append(src)
        key = url or f"{src}:{title}"
        if (url or title) and key not in seen_links:
            seen_links.add(key)
            is_adopted = is_primary or (url in adopted_set) or (ref.get("role") == "整合採納")
            source_links.append({
                "source": src,
                "title": title,
                "url": url,
                "role": "整合採納" if is_adopted else "相關新聞",
            })
    return sources, source_links


def _compute_event_weight(has_public_value: bool, dup_count: int, source_count: int, to_edition: bool) -> float:
    if not has_public_value:
        return 0.1
    multi_source_bonus = max(0, source_count - 1) * 0.5
    return round(1.0 + dup_count * 1.0 + multi_source_bonus + (2.0 if to_edition else 0.0), 2)


def _estimate_length_hint(record: dict[str, Any]) -> str:
    """依現有素材量估算合理新聞篇幅，抓一般媒體深度報導上限（約 750 字）避免無限發散。"""
    supp_count = len(record.get("supplemental_refs") or [])
    notes_count = len(record.get("search_comparison_notes") or [])
    angles_count = len(record.get("google_cross_angles") or [])
    digest_len = len(str(record.get("digest") or ""))
    material_score = supp_count * 2 + notes_count * 2 + angles_count + (1 if digest_len >= 90 else 0)

    if material_score >= 7:
        return "素材較充足（多方線索齊備），可寫成較完整新聞長文約 550-750 字（上限 750 字，勿無根據擴寫）"
    if material_score >= 3:
        return "素材中等，建議寫成標準新聞報導約 400-550 字（上限 750 字，緊扣現有事實與各方觀點）"
    return "素材較精簡，建議寫成精煉新聞報導約 280-400 字（上限 750 字，不足處點出待釐清，不硬湊篇幅）"


def _resolve_event_image(record: dict[str, Any]) -> str:
    direct = str(record.get("image") or record.get("image_url") or "").strip()
    if direct.startswith(("http://", "https://")):
        return direct
    primary = record.get("primary")
    if isinstance(primary, dict):
        p_img = str(primary.get("image") or primary.get("image_url") or "").strip()
        if p_img.startswith(("http://", "https://")):
            return p_img
    for key in ("supplemental_refs", "related_links"):
        for ref in record.get(key) or []:
            if isinstance(ref, dict):
                r_img = str(ref.get("image") or ref.get("image_url") or "").strip()
                if r_img.startswith(("http://", "https://")):
                    return r_img
    return ""


def _enrich_event_search(
    record: dict[str, Any],
    is_edition: bool,
    enable_external_search: bool = True,
    enable_fulltext: bool = False,
) -> None:
    record.setdefault("related_links", [])
    record.setdefault("search_comparison_notes", [])
    record.setdefault("google_cross_angles", [])
    record["image"] = _resolve_event_image(record)

    if not enable_external_search:
        record["length_hint"] = _estimate_length_hint(record)
        return

    kws = [str(k).strip() for k in (record.get("search_keywords") or []) if str(k).strip()]
    if not kws:
        base_title = str(record.get("title") or "").strip()
        if base_title:
            kws = [compact_text_for_ai(base_title, max_chars=24)]

    if kws:
        bundle = fetch_dual_news_evidence(
            keywords=kws[:3] if is_edition else kws[:1],
            per_keyword_limit=3 if is_edition else 2,
            max_links=5 if is_edition else 3,
            enable_fulltext=enable_fulltext if is_edition else False,
            max_fulltext_items=1 if is_edition else 0,
            timeout_sec=6.0,
        )
        existing_links = list(record.get("related_links") or [])
        seen_urls = {str(x.get("url") or "").strip() for x in existing_links if isinstance(x, dict) and x.get("url")}
        link_cap = 6 if is_edition else 3
        for rl in bundle["related_links"]:
            u = str(rl.get("url") or "").strip()
            if u and u not in seen_urls:
                seen_urls.add(u)
                existing_links.append(rl)
            if len(existing_links) >= link_cap:
                break

        record["related_links"] = existing_links[:link_cap]
        if is_edition:
            record["search_comparison_notes"] = bundle["bing_notes"][:4]
            record["google_cross_angles"] = bundle["google_angles"][:5]

    record["image"] = _resolve_event_image(record)
    if not record["image"]:
        probe_urls: list[str] = []
        primary = record.get("primary")
        if isinstance(primary, dict) and primary.get("url"):
            probe_urls.append(str(primary["url"]))
        for ref in (record.get("supplemental_refs") or []) + (record.get("related_links") or []):
            if isinstance(ref, dict) and ref.get("url"):
                probe_urls.append(str(ref["url"]))
        for target_u in probe_urls[:3]:
            og_img = extract_og_image_url(target_u, timeout_sec=4.0)
            if og_img:
                record["image"] = og_img
                break

    if is_edition:
        record["length_hint"] = _estimate_length_hint(record)


def _format_existing_fps_for_prompt(
    existing_fps: list[str],
    existing_fp_meta: dict[str, dict[str, Any]] | None = None,
    limit: int = 220,
) -> list[dict[str, str]]:
    meta_map = existing_fp_meta or {}
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for fp in existing_fps:
        clean_fp = str(fp or "").strip()
        if not clean_fp or is_placeholder_fp(clean_fp) or clean_fp in seen:
            continue
        seen.add(clean_fp)
        meta = meta_map.get(clean_fp) or {}
        ctype = "edition" if str(meta.get("content_type") or "").strip().lower() == "edition" else "digest"
        title = compact_text_for_ai(str(meta.get("title") or ""), max_chars=36)
        out.append({"fp": clean_fp, "type": ctype, "title": title})
        if len(out) >= limit:
            break
    return out


def run_offline_fp_batch(
    client: genai.Client,
    model: str,
    system_instruction: str,
    batch_items: list[dict[str, Any]],
    batch_index: int,
    existing_fps: list[str],
    existing_fp_meta: dict[str, dict[str, Any]] | None = None,
    summary_max_chars: int = 120,
    max_retries: int = 3,
) -> dict[str, Any]:
    lines = [_format_compact_line(f"N{idx}", item, summary_max_chars) for idx, item in enumerate(batch_items, start=1)]
    batch_mmdd = _resolve_batch_mmdd(batch_items)
    existing_prompt_items = _format_existing_fps_for_prompt(existing_fps, existing_fp_meta)
    prompt = (
        f"日期提示: {batch_mmdd}\n"
        "existing_fps（每個命中的既有事件請各自輸出獨立物件，逐字複製對應 fp 到 matched_fp，嚴禁合併不同事件或輸出佔位字）:\n"
        f"{json.dumps(existing_prompt_items, ensure_ascii=False, separators=(',', ':'))}\n"
        "候選清單:\n"
        + "\n".join(lines)
    )
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.1,
        response_mime_type="application/json",
    )

    try:
        response = call_with_503_retry(client, model, prompt, config, max_retries)
    except Exception as exc:
        print(f"[錯誤] 第 {batch_index} 批呼叫失敗：{exc}")
        return {
            "batch_index": batch_index,
            "status": "error",
            "error": str(exc),
            "input_count": len(lines),
            "entries": [],
            "advertorial_skipped": 0,
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            "raw_text": "",
        }

    raw_text = (getattr(response, "text", "") or "").strip()
    usage = extract_usage(response)
    try:
        entries, ad_skipped = _parse_scout_entries(raw_text)
        status, error_msg = "ok", ""
    except Exception as exc:
        entries, ad_skipped, status, error_msg = [], 0, "json_parse_error", str(exc)
        print(f"[警告] 第 {batch_index} 批解析失敗：{exc}")

    return {
        "batch_index": batch_index,
        "status": status,
        "error": error_msg,
        "input_count": len(lines),
        "entries": entries,
        "advertorial_skipped": ad_skipped,
        "usage": usage,
        "raw_text": raw_text,
    }


def _resolve_batch_items_for_entry(
    primary_code: str,
    dup_codes: list[str],
    id_map: dict[str, dict[str, Any]],
) -> tuple[str, dict[str, Any] | None, list[str]]:
    p_code = primary_code
    p_item = id_map.get(p_code)
    remaining_dups = list(dup_codes)
    if not p_item and remaining_dups:
        for idx, code in enumerate(remaining_dups):
            if code in id_map:
                p_code = code
                p_item = id_map[code]
                remaining_dups = remaining_dups[:idx] + remaining_dups[idx + 1 :]
                break
    return p_code, p_item, remaining_dups


def run_stage1_scout(
    collected: dict[str, Any],
    hours: int,
    threshold: float,
    batch_size: int,
    max_integrate: int,
    summary_max_chars: int,
    model: str = DEFAULT_SCOUT_MODEL,
    prompt_file: str = DEFAULT_SCOUT_PROMPT_FILE,
    max_retries: int = 3,
    enable_external_search: bool = True,
    enable_fulltext: bool = False,
) -> dict[str, Any]:
    scout_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    candidates = collected["candidates"]
    system_instruction, prompt_source = load_prompt_text(prompt_file)
    batches = _build_batches(candidates, batch_size=batch_size, max_integrate=max_integrate)
    print(f"[Scout 摘要] 模型：{model} | 提示詞：{prompt_source} | 候選：{len(candidates)} | 批次：{len(batches)}")

    client = genai.Client(api_key=scout_key)
    batch_results: list[dict[str, Any]] = []
    event_records: dict[str, dict[str, Any]] = {}

    inherited_fp_meta: dict[str, dict[str, Any]] = dict(collected.get("published_fp_meta") or {})
    inherited_fps: set[str] = {
        str(fp).strip()
        for fp in (collected.get("published_fps") or [])
        if str(fp).strip() and not is_placeholder_fp(fp)
    } | set(inherited_fp_meta.keys())

    known_fps: list[str] = list(dict.fromkeys(list(inherited_fp_meta.keys()) + list(inherited_fps)))
    known_fp_meta: dict[str, dict[str, Any]] = dict(inherited_fp_meta)
    new_fps: list[str] = []
    update_keys: list[str] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    total_ad_skipped = 0

    skipped_digest_hits = 0
    skipped_edition_no_progress = 0
    invalid_match_dropped = 0

    for idx, batch in enumerate(batches, start=1):
        id_map = {f"N{i}": item for i, item in enumerate(batch, start=1)}
        batch_mmdd = _resolve_batch_mmdd(batch)
        prompt_fps = list(dict.fromkeys(new_fps + known_fps))
        res = run_offline_fp_batch(
            client=client,
            model=model,
            system_instruction=system_instruction,
            batch_items=batch,
            batch_index=idx,
            existing_fps=prompt_fps,
            existing_fp_meta=known_fp_meta,
            summary_max_chars=summary_max_chars,
            max_retries=max_retries,
        )
        batch_results.append(res)
        total_ad_skipped += int(res.get("advertorial_skipped") or 0)

        added_events = 0
        matched_history_or_existing = 0
        appended_updates = 0
        new_stage_events = 0

        if res.get("status") == "ok":
            for k in total_usage:
                total_usage[k] += res["usage"].get(k, 0)

            for entry in res.get("entries", []):
                raw_fp = entry["fp"]
                matched_fp_raw = entry.get("matched_fp", "")
                match_existing = bool(entry.get("match_existing"))
                action = str(entry.get("action") or "new").strip().lower()
                has_new_progress = bool(entry.get("has_new_progress", False))
                progress_summary = str(entry.get("progress_summary") or "").strip()

                primary_code = entry.get("primary_id", "")
                dup_codes = entry.get("duplicate_ids", [])
                to_edition = bool(entry.get("to_edition", entry.get("promote_to_edition", False)))
                has_public_value = bool(entry.get("has_public_value", True))
                to_digest = bool(entry.get("to_digest", True))
                is_topic_candidate = bool(entry.get("is_topic_candidate", has_public_value and (to_edition or bool(dup_codes))))
                keywords = list(entry.get("search_keywords") or [])

                lookup_fp = matched_fp_raw or raw_fp
                matched_fp = _find_matching_existing_fp(lookup_fp, known_fps)

                if (match_existing or action in {"pass", "append_update", "new_stage"} or not primary_code) and not matched_fp:
                    invalid_match_dropped += 1
                    print(
                        f"[警告] 第 {idx} 批比對既有指紋失敗（matched_fp={matched_fp_raw!r}, fp={raw_fp!r}, action={action!r}），已略過避免誤建假事件"
                    )
                    continue

                if matched_fp and matched_fp in event_records:
                    matched_history_or_existing += 1
                    record = event_records[matched_fp]
                    if not record.get("tag") and entry.get("tag"):
                        record["tag"] = entry["tag"]
                    if len(entry.get("digest") or "") > len(record.get("digest") or ""):
                        record["digest"] = entry["digest"]
                    if to_edition:
                        record["promote_to_edition"] = True
                        record["to_edition"] = True
                        for kw in keywords:
                            if kw not in record["search_keywords"] and len(record["search_keywords"]) < 3:
                                record["search_keywords"].append(kw)
                    for code in ([primary_code] if primary_code else []) + dup_codes:
                        if code in id_map:
                            _append_unique_ref(record["supplemental_refs"], _item_to_ref(code, id_map[code], role="相關新聞"))
                    record["duplicates"] = list(record["supplemental_refs"])
                    sources, source_links = _build_multi_source_fields(record["primary"], record["supplemental_refs"])
                    record["sources"] = sources
                    record["source_links"] = source_links
                    record["has_public_value"] = bool(record.get("has_public_value", True) and has_public_value)
                    record["is_topic_candidate"] = bool(record.get("is_topic_candidate") or is_topic_candidate)
                    record["candidate_weight"] = _compute_event_weight(
                        has_public_value=record["has_public_value"],
                        dup_count=len(record["supplemental_refs"]),
                        source_count=len(sources),
                        to_edition=bool(record.get("to_edition")),
                    )
                    known_fp_meta[matched_fp] = {
                        "fp": matched_fp,
                        "content_type": "edition" if record.get("to_edition") else "digest",
                        "title": record.get("title") or "",
                    }
                    continue

                if matched_fp and matched_fp in inherited_fps:
                    matched_history_or_existing += 1
                    prev_meta = inherited_fp_meta.get(matched_fp) or {
                        "fp": matched_fp,
                        "content_type": "digest",
                        "title": "",
                        "background": "",
                        "article_file": "",
                        "file_path": "",
                    }
                    prev_type = str(prev_meta.get("content_type") or "digest").strip().lower()

                    if prev_type != "edition":
                        # 命中導讀 (digest)：直接 pass（不補源）
                        skipped_digest_hits += 1
                        continue

                    # 命中正刊 (edition)：依是否有實質新進展分流
                    if action == "pass" or not has_new_progress:
                        skipped_edition_no_progress += 1
                        continue

                    p_code, p_item, rem_dups = _resolve_batch_items_for_entry(primary_code, dup_codes, id_map)
                    if not p_item:
                        continue

                    if action == "append_update" and prev_meta.get("file_path"):
                        update_key = f"{matched_fp}__update"
                        supp_refs: list[dict[str, str]] = []
                        for code in rem_dups:
                            if code in id_map:
                                _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code], role="相關新聞"))
                        primary_ref = _item_to_ref(p_code, p_item, role="整合採納")

                        if update_key in event_records:
                            rec = event_records[update_key]
                            _append_unique_ref(rec["supplemental_refs"], primary_ref)
                            for sr in supp_refs:
                                _append_unique_ref(rec["supplemental_refs"], sr)
                            rec["duplicates"] = list(rec["supplemental_refs"])
                            sources, source_links = _build_multi_source_fields(rec["primary"], rec["supplemental_refs"])
                            rec["sources"] = sources
                            rec["source_links"] = source_links
                            if len(progress_summary) > len(rec.get("progress_summary") or ""):
                                rec["progress_summary"] = progress_summary
                                rec["digest"] = progress_summary
                        else:
                            sources, source_links = _build_multi_source_fields(primary_ref, supp_refs)
                            if not keywords:
                                keywords = [re.sub(r"^\d{4}_?", "", matched_fp).replace("_", " ").strip()]
                            event_records[update_key] = {
                                "fp": matched_fp,
                                "event_action": "append_update",
                                "target_fp": matched_fp,
                                "existing_article_meta": prev_meta,
                                "content_type": "edition",
                                "category": prev_meta.get("category") or entry.get("category") or "社會",
                                "tag": prev_meta.get("tag") or entry.get("tag") or "",
                                "title": prev_meta.get("title") or entry.get("title") or primary_ref["title"],
                                "digest": progress_summary or entry.get("digest") or primary_ref["summary"] or primary_ref["title"],
                                "progress_summary": progress_summary or entry.get("digest") or primary_ref["summary"],
                                "has_public_value": True,
                                "to_digest": False,
                                "to_edition": True,
                                "is_topic_candidate": True,
                                "promote_to_edition": True,
                                "candidate_weight": _compute_event_weight(
                                    has_public_value=True,
                                    dup_count=len(supp_refs),
                                    source_count=len(sources),
                                    to_edition=True,
                                ),
                                "search_keywords": keywords,
                                "primary": primary_ref,
                                "supplemental_refs": supp_refs,
                                "duplicates": list(supp_refs),
                                "sources": sources,
                                "source_links": source_links,
                                "related_links": [],
                                "search_comparison_notes": [],
                                "google_cross_angles": [],
                                "length_hint": "",
                            }
                            update_keys.append(update_key)
                            appended_updates += 1
                        continue

                    # 進入全新階段 / 重大轉折 / 跨日長線演變 → 寫新文（並串接舊文脈絡）
                    new_stage_fp = _make_distinct_stage_fp(raw_fp, matched_fp, batch_mmdd, known_fps)
                    known_fps.append(new_stage_fp)
                    new_fps.append(new_stage_fp)
                    new_stage_events += 1
                    added_events += 1

                    supp_refs = []
                    for code in rem_dups:
                        if code in id_map:
                            _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code], role="相關新聞"))
                    primary_ref = _item_to_ref(p_code, p_item, role="整合採納")
                    sources, source_links = _build_multi_source_fields(primary_ref, supp_refs)
                    title = entry.get("title") or primary_ref["title"]
                    digest_text = entry.get("digest") or progress_summary or primary_ref["summary"] or title
                    if not keywords:
                        keywords = [re.sub(r"^\d{4}_?", "", new_stage_fp).replace("_", " ").strip()]

                    event_records[new_stage_fp] = {
                        "fp": new_stage_fp,
                        "event_action": "new_stage",
                        "previous_fp": matched_fp,
                        "previous_edition_meta": prev_meta,
                        "content_type": "edition",
                        "category": entry.get("category") or prev_meta.get("category") or "社會",
                        "tag": entry.get("tag") or prev_meta.get("tag") or "",
                        "title": title,
                        "digest": digest_text,
                        "has_public_value": has_public_value,
                        "to_digest": True,
                        "to_edition": True,
                        "is_topic_candidate": True,
                        "promote_to_edition": True,
                        "candidate_weight": _compute_event_weight(
                            has_public_value=has_public_value,
                            dup_count=len(supp_refs),
                            source_count=len(sources),
                            to_edition=True,
                        ),
                        "search_keywords": keywords,
                        "primary": primary_ref,
                        "supplemental_refs": supp_refs,
                        "duplicates": list(supp_refs),
                        "sources": sources,
                        "source_links": source_links,
                        "related_links": [],
                        "search_comparison_notes": [],
                        "google_cross_angles": [],
                        "length_hint": "",
                    }
                    known_fp_meta[new_stage_fp] = {
                        "fp": new_stage_fp,
                        "content_type": "edition",
                        "title": title,
                    }
                    continue

                # 全新事件
                if not raw_fp or is_placeholder_fp(raw_fp):
                    continue
                p_code, primary_item, rem_dups = _resolve_batch_items_for_entry(primary_code, dup_codes, id_map)
                if not primary_item:
                    continue

                known_fps.append(raw_fp)
                new_fps.append(raw_fp)
                added_events += 1
                supp_refs = []
                for code in rem_dups:
                    if code in id_map:
                        _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code], role="相關新聞"))

                primary_ref = _item_to_ref(p_code, primary_item, role="整合採納")
                sources, source_links = _build_multi_source_fields(primary_ref, supp_refs)
                title = entry.get("title") or primary_ref["title"]
                digest_text = entry.get("digest") or primary_ref["summary"] or title
                if (to_edition or to_digest) and not keywords:
                    keywords = [re.sub(r"^\d{4}_?", "", raw_fp).replace("_", " ").strip()]

                event_records[raw_fp] = {
                    "fp": raw_fp,
                    "event_action": "new",
                    "content_type": "digest",
                    "category": entry.get("category") or "社會",
                    "tag": entry.get("tag") or "",
                    "title": title,
                    "digest": digest_text,
                    "has_public_value": has_public_value,
                    "to_digest": to_digest,
                    "to_edition": to_edition,
                    "is_topic_candidate": is_topic_candidate,
                    "promote_to_edition": to_edition,
                    "candidate_weight": _compute_event_weight(
                        has_public_value=has_public_value,
                        dup_count=len(supp_refs),
                        source_count=len(sources),
                        to_edition=to_edition,
                    ),
                    "search_keywords": keywords,
                    "primary": primary_ref,
                    "supplemental_refs": supp_refs,
                    "duplicates": list(supp_refs),
                    "sources": sources,
                    "source_links": source_links,
                    "related_links": [],
                    "search_comparison_notes": [],
                    "google_cross_angles": [],
                    "length_hint": "",
                }
                known_fp_meta[raw_fp] = {
                    "fp": raw_fp,
                    "content_type": "edition" if to_edition else "digest",
                    "title": title,
                }

        print(
            f"[批次 {idx}/{len(batches)}] 狀態：{res.get('status')} | "
            f"新增事件：{added_events}（新階段：{new_stage_events}，累計 {len(new_fps)}）| "
            f"舊正刊補源追加：{appended_updates} | 命中既有指紋：{matched_history_or_existing}"
        )

    events_for_downstream = [event_records[k] for k in new_fps + update_keys]
    for ev in events_for_downstream:
        is_ed = bool(ev.get("to_edition", ev.get("promote_to_edition")))
        is_dg = bool(ev.get("to_digest", True))
        if is_ed or is_dg:
            _enrich_event_search(
                ev,
                is_edition=is_ed,
                enable_external_search=enable_external_search,
                enable_fulltext=enable_fulltext,
            )

    ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
    edition_candidates_count = sum(1 for ev in events_for_downstream if ev.get("to_edition", ev.get("promote_to_edition")))
    digest_new_count = sum(1 for k in new_fps if not event_records[k].get("to_edition", event_records[k].get("promote_to_edition")))

    print(
        f"=== Scout 摘要完成｜成功批次：{ok_batches}/{len(batches)}｜"
        f"本輪新事件：{len(new_fps)}（正刊候選：{edition_candidates_count - len(update_keys)}、僅摘要：{digest_new_count}）｜"
        f"舊正刊追加：{len(update_keys)}｜導讀略過：{skipped_digest_hits}｜無進展正刊略過：{skipped_edition_no_progress}｜"
        f"無效比對剔除：{invalid_match_dropped}｜業配剔除：{total_ad_skipped}｜Tokens：{total_usage['total_tokens']} ==="
    )

    return {
        "phase": "stage1_scout_digest",
        "model": model,
        "prompt_source": prompt_source,
        "hours": hours,
        "threshold": threshold,
        "raw_count": len(collected["raw_items"]),
        "already_published_count": collected.get("already_published_count", 0),
        "inherited_fp_count": len(inherited_fps),
        "filtered_out": collected["filtered_out"],
        "deduped_count": collected["deduped_count"],
        "advertorial_skipped": total_ad_skipped,
        "skipped_digest_hits": skipped_digest_hits,
        "skipped_edition_no_progress": skipped_edition_no_progress,
        "invalid_match_dropped": invalid_match_dropped,
        "append_update_count": len(update_keys),
        "candidate_count": len(candidates),
        "processed_batch_count": len(batch_results),
        "planned_batch_count": len(batches),
        "ok_batch_count": ok_batches,
        "failed_batch_count": len(batch_results) - ok_batches,
        "fp_count": len(new_fps),
        "fps": new_fps,
        "known_fps": known_fps,
        "edition_candidate_count": edition_candidates_count,
        "events": events_for_downstream,
        "total_usage": total_usage,
        "batches": batch_results,
    }