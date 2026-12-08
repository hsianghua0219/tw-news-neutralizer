import argparse
from datetime import datetime, timezone, timedelta
import json
import os
from pathlib import Path
import re
import sys
import time
from typing import Any
from zoneinfo import ZoneInfo

from google import genai
from google.genai import errors, types

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from dedup import deduplicate_items
from fetch_rss import fetch_recent_rss, print_run_report

DEFAULT_SCOUT_MODEL = "gemini-3.5-flash-lite"
DEFAULT_WRITER_MODEL = "gemini-3.5-flash-lite"
DEFAULT_SCOUT_PROMPT_FILE = "prompts/scout.md"
DEFAULT_ONLINE_PROMPT_FILE = "prompts/editor.md"
DEFAULT_OFFLINE_PROMPT_FILE = "prompts/editor_offline.md"
TAIPEI_TZ = ZoneInfo("Asia/Taipei")

FALLBACK_SCOUT_INSTRUCTION = """# Strict Output Format (Traditional Chinese / zh-TW)
1. Select ONLY qualifying public-interest events; drop advertorials, gossip, lottery, horoscopes, and trivial quarrels.
2. Output keyword-based event fingerprints (`fp`), NOT headlines, formatted as `MMDD_核心主體_關鍵事件詞` (12 to 26 chars total, Taiwanese Traditional Chinese `zh-TW`, no spaces).
3. Cross-batch deduplication using `existing_fps`:
   - New event: output `{"fp": "MMDD_主體_關鍵詞", "primary_id": "N1", "duplicate_ids": ["N3"]}`.
   - Duplicate of an existing `fp`: reuse that exact `fp`, set `"primary_id": ""`, and put matching batch IDs in `"duplicate_ids"` as supplemental references.
   - No qualifying events: output `[]`.
4. Output ONLY a raw JSON array of objects (no markdown blocks, no extra text).
"""

DEFAULT_ONLINE_PROMPT = """News editor | {fingerprint} | {current_time} | +search | facts only, no fake.

Rules:
1. 繁中禁簡；keep modern/law/tech terms. Style: 淺近文白相間民初報刊體, 簡約持重; use: 據悉、惟、然則、揆諸、尚待釐清、姑誌於此、各執一詞、嗣後.
2. 主詞動作開頭; ban AI clichés (總而言之、值得注意的是、引發廣泛關注、展現出) & clickbait/感官詞 (打臉、痛批、網炸鍋、驚爆、神隱、甩鍋). Use calm verbs (指稱、表示、提出質疑、回應、駁斥、說明); 標註主張；非官方或法院裁決不定論.
3. `side_a`/`side_b`: only stated positions/impacts; none/no reply -> `points:[]` or 註無公開回應, no fake/filler.
4. `notice`: wiki-style note, `""` if none; `needs_followup`: bool (developing or 宜日檢).
5. Raw JSON only:

{
  "category": "台灣政治 | 民生經濟 | 社會公共 | 國際動態 | 科技產業",
  "title": "20-35字, no ?/!",
  "background": "100-180字, 時間地點主體起因",
  "perspectives": {
    "side_a": { "label": "中性標籤", "points": [] },
    "side_b": { "label": "中性標籤", "points": [] }
  },
  "notice": "",
  "needs_followup": true
}"""

DEFAULT_OFFLINE_PROMPT = """News editor | {fingerprint} | {current_time} | RSS only | no guess, no fake.

Rules:
1. 繁中禁簡；keep modern/law/tech terms. Style: 淺近文白相間民初報刊體, 簡約持重; use: 據悉、惟、然則、揆諸、尚待釐清、姑誌於此、各執一詞、嗣後.
2. 文內為限, 未載勿補. 主詞動作開頭; ban AI clichés (總而言之、值得注意的是、引發廣泛關注、展現出) & clickbait/感官詞 (打臉、痛批、網炸鍋、驚爆、神隱、甩鍋). Use calm verbs (指稱、表示、提出質疑、回應、駁斥、說明); 標註文內主張；非文載官方或法院裁決不定論.
3. `side_a`/`side_b`: only stated positions/impacts in text; none -> `points:[]`, no fake/filler.
4. `notice`: wiki-style note, `""` if none; `needs_followup`: bool (developing or 宜日檢).
5. Raw JSON only:

{
  "category": "台灣政治 | 民生經濟 | 社會公共 | 國際動態 | 科技產業",
  "title": "20-35字, no ?/!",
  "background": "100-180字, 時間地點主體起因",
  "perspectives": {
    "side_a": { "label": "中性標籤", "points": [] },
    "side_b": { "label": "中性標籤", "points": [] }
  },
  "notice": "",
  "needs_followup": true
}"""


def resolve_api_key(*env_names: str) -> str:
    """依序檢查環境變數 Key，找不到或為空則往後回退。"""
    for name in env_names:
        if not name:
            continue
        val = (os.environ.get(name) or "").strip()
        if val:
            return val
    raise RuntimeError(f"找不到可用的 Gemini API Key（已檢查：{', '.join(env_names)}）")


def _resolve_path(path_str: str) -> Path:
    p = Path(path_str.strip())
    if not p.is_absolute():
        repo_candidate = Path(__file__).resolve().parent.parent / p
        if repo_candidate.is_file():
            return repo_candidate
    return p


def _load_text_or_fallback(path_str: str | None, fallback: str) -> tuple[str, str]:
    if path_str:
        p = _resolve_path(path_str)
        if p.is_file():
            content = p.read_text(encoding="utf-8").strip()
            if content:
                return content, str(p)
    return fallback, "built-in-fallback"


def _write_json(path_str: str, payload: dict[str, Any]) -> None:
    out_file = _resolve_path(path_str)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def _build_batches(
    candidates: list[dict[str, Any]],
    batch_size: int,
    max_integrate: int,
) -> list[list[dict[str, Any]]]:
    safe_batch_size = max(1, batch_size)
    batches = [candidates[i : i + safe_batch_size] for i in range(0, len(candidates), safe_batch_size)]
    return batches[:max_integrate] if max_integrate > 0 else batches


def _extract_usage(response: Any) -> dict[str, int]:
    usage = getattr(response, "usage_metadata", None)
    if not usage:
        return {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    return {
        "prompt_tokens": int(getattr(usage, "prompt_token_count", 0) or 0),
        "candidates_tokens": int(getattr(usage, "candidates_token_count", 0) or 0),
        "total_tokens": int(getattr(usage, "total_token_count", 0) or 0),
    }


def _call_with_503_retry(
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


def _trim_text(text: str, max_chars: int) -> str:
    cleaned = " ".join((text or "").split())
    if max_chars > 0 and len(cleaned) > max_chars:
        return cleaned[:max_chars] + "…"
    return cleaned


def _format_compact_line(code: str, item: dict[str, Any], summary_max_chars: int) -> str:
    raw_body = item.get("summary") or item.get("rss_text") or item.get("title") or ""
    body = _trim_text(str(raw_body), summary_max_chars)
    return f"[{code}]{body}"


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
    return datetime.now(TAIPEI_TZ).strftime("%m%d")


def _sanitize_fp(raw_fp: str) -> str:
    fp = re.sub(r"[^\w\u4e00-\u9fff]", "", str(raw_fp or "").strip())
    return fp[:30] if len(fp) > 30 else fp


def _fp_core_tokens(fp: str) -> set[str]:
    body = re.sub(r"^\d{4}_", "", (fp or "").strip()).lower()
    parts = [p for p in re.split(r"[_\W]+", body) if p]
    tokens: set[str] = set()
    for part in parts:
        if len(part) >= 2:
            tokens.add(part)
        for i in range(len(part) - 1):
            tokens.add(part[i : i + 2])
    return tokens


def _find_matching_existing_fp(candidate_fp: str, existing_fps: list[str]) -> str | None:
    if candidate_fp in existing_fps:
        return candidate_fp
    cand_tokens = _fp_core_tokens(candidate_fp)
    if not cand_tokens:
        return None
    best_fp: str | None = None
    best_score = 0.0
    for prev_fp in existing_fps:
        prev_tokens = _fp_core_tokens(prev_fp)
        if not prev_tokens:
            continue
        overlap = len(cand_tokens & prev_tokens) / min(len(cand_tokens), len(prev_tokens))
        if overlap >= 0.72 and overlap > best_score:
            best_score = overlap
            best_fp = prev_fp
    return best_fp


def _parse_scout_entries(raw_text: str) -> list[dict[str, Any]]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = "\n".join(line for line in text.splitlines() if not line.strip().startswith("```")).strip()

    parsed = json.loads(text)
    if not isinstance(parsed, list):
        raise ValueError("模型回傳非 JSON 陣列")

    entries: list[dict[str, Any]] = []
    for elem in parsed:
        if isinstance(elem, str):
            fp = _sanitize_fp(elem)
            if fp:
                entries.append({"fp": fp, "primary_id": "", "duplicate_ids": []})
        elif isinstance(elem, dict):
            fp = _sanitize_fp(str(elem.get("fp") or ""))
            if not fp:
                continue
            primary_id = str(elem.get("primary_id") or "").strip().upper()
            raw_dups = elem.get("duplicate_ids") or []
            dup_ids: list[str] = []
            if isinstance(raw_dups, list):
                for d in raw_dups:
                    code = str(d or "").strip().upper()
                    if code and code != primary_id and code not in dup_ids:
                        dup_ids.append(code)
            entries.append({"fp": fp, "primary_id": primary_id, "duplicate_ids": dup_ids})
    return entries


def _item_to_ref(code: str, item: dict[str, Any]) -> dict[str, str]:
    return {
        "batch_code": code,
        "id": str(item.get("id") or item.get("url") or ""),
        "source": str(item.get("source") or ""),
        "title": str(item.get("title") or ""),
        "url": str(item.get("url") or ""),
        "published_at": str(item.get("published_at") or ""),
        "summary": str(item.get("summary") or ""),
        "rss_text": str(item.get("rss_text") or ""),
    }


def _append_unique_ref(ref_list: list[dict[str, str]], ref: dict[str, str]) -> bool:
    target_url = ref.get("url")
    if not target_url or any(r.get("url") == target_url for r in ref_list):
        return False
    ref_list.append(ref)
    return True


def _extract_match_terms(text: str) -> set[str]:
    cleaned = re.sub(r"[^\w\u4e00-\u9fff]+", " ", (text or "").lower())
    terms: set[str] = set()
    for seg in cleaned.split():
        if len(seg) >= 2:
            terms.add(seg)
        if re.fullmatch(r"[\u4e00-\u9fff]+", seg) and len(seg) >= 2:
            for i in range(len(seg) - 1):
                terms.add(seg[i : i + 2])
    return terms


def _attach_deduped_related_coverage(
    event_records: dict[str, dict[str, Any]],
    all_fps: list[str],
    deduped_items: list[dict[str, Any]],
    max_per_event: int = 3,
) -> int:
    """將查重階段剔除的相關報導配對掛載到對應事件，供離線整合與相關報導連結使用。"""
    for fp in all_fps:
        event_records[fp].setdefault("related_coverage", [])

    if not all_fps or not deduped_items:
        return 0

    event_terms_map: dict[str, set[str]] = {}
    for fp in all_fps:
        primary = event_records[fp].get("primary") or {}
        fp_body = re.sub(r"^\d{4}_", "", fp.replace("_", " "))
        terms = (
            _extract_match_terms(fp_body)
            | _extract_match_terms(str(primary.get("title") or ""))
            | _extract_match_terms(str(primary.get("summary") or "")[:120])
        )
        event_terms_map[fp] = terms

    attached_count = 0
    for item in deduped_items:
        url = str(item.get("url") or "").strip()
        if not url:
            continue

        item_terms = (
            _extract_match_terms(str(item.get("title") or ""))
            | _extract_match_terms(str(item.get("summary") or "")[:120])
        )
        if not item_terms:
            continue

        best_fp: str | None = None
        best_hits = 0
        for fp in all_fps:
            ev_terms = event_terms_map[fp]
            hits = len(ev_terms & item_terms)
            if hits >= 3 and hits > best_hits:
                best_hits = hits
                best_fp = fp

        if not best_fp:
            continue

        rec = event_records[best_fp]
        if len(rec["related_coverage"]) >= max_per_event:
            continue

        existing_urls = {
            str((rec.get("primary") or {}).get("url") or ""),
            *(str(r.get("url") or "") for r in (rec.get("supplemental_refs") or [])),
            *(str(r.get("url") or "") for r in rec["related_coverage"]),
        }
        if url in existing_urls:
            continue

        rec["related_coverage"].append(
            {
                "source": str(item.get("source") or ""),
                "title": str(item.get("title") or ""),
                "url": url,
                "published_at": str(item.get("published_at") or ""),
                "summary": str(item.get("summary") or ""),
            }
        )
        attached_count += 1

    return attached_count


def run_offline_fp_batch(
    client: genai.Client,
    model: str,
    system_instruction: str,
    batch_items: list[dict[str, Any]],
    batch_index: int,
    existing_fps: list[str],
    summary_max_chars: int = 120,
    max_retries: int = 3,
) -> dict[str, Any]:
    lines = [_format_compact_line(f"N{idx}", item, summary_max_chars) for idx, item in enumerate(batch_items, start=1)]
    batch_mmdd = _resolve_batch_mmdd(batch_items)
    prompt = (
        f"日期提示: {batch_mmdd}\n"
        f"既有已發布關鍵字指紋(勿重複開新事件，若重複請回傳該fp並將編號填入duplicate_ids): "
        f"{json.dumps(existing_fps, ensure_ascii=False, separators=(',', ':'))}\n"
        "候選清單:\n"
        + "\n".join(lines)
    )
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.1,
        response_mime_type="application/json",
    )

    try:
        response = _call_with_503_retry(client, model, prompt, config, max_retries)
    except Exception as exc:
        print(f"[錯誤] 第 {batch_index} 批呼叫失敗：{exc}")
        return {
            "batch_index": batch_index,
            "status": "error",
            "error": str(exc),
            "input_count": len(lines),
            "entries": [],
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            "raw_text": "",
        }

    raw_text = (getattr(response, "text", "") or "").strip()
    usage = _extract_usage(response)

    try:
        entries = _parse_scout_entries(raw_text)
        status, error_msg = "ok", ""
    except Exception as exc:
        entries, status, error_msg = [], "json_parse_error", str(exc)
        print(f"[警告] 第 {batch_index} 批解析失敗：{exc}")

    return {
        "batch_index": batch_index,
        "status": status,
        "error": error_msg,
        "input_count": len(lines),
        "entries": entries,
        "usage": usage,
        "raw_text": raw_text,
    }


def _parse_json_object(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("模型回傳非 JSON 物件")
    return parsed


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
    online_prompt_tpl: str = DEFAULT_ONLINE_PROMPT,
    offline_prompt_tpl: str = DEFAULT_OFFLINE_PROMPT,
    force_offline: bool = False,
    max_retries: int = 3,
) -> dict[str, Any]:
    """第二階段：聯網搜尋優先；失敗或 force_offline 時自動降級為 RSS 文本處理。"""
    fp = str(event.get("fp") or "unknown_fp")
    current_time = datetime.now(TAIPEI_TZ).strftime("%Y-%m-%d %H:%M:%S %z")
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
            resp = _call_with_503_retry(client, model, online_prompt, online_cfg, max_retries)
            usage = _extract_usage(resp)
            article = _parse_json_object(getattr(resp, "text", "") or "")
            return {
                "fp": fp,
                "mode": "online_search",
                "status": "ok",
                "article": article,
                "usage": usage,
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
        resp = _call_with_503_retry(client, model, offline_prompt, offline_cfg, max_retries)
        usage = _extract_usage(resp)
        article = _parse_json_object(getattr(resp, "text", "") or "")
        return {
            "fp": fp,
            "mode": "offline_rss",
            "status": "ok",
            "article": article,
            "usage": usage,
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
    online_tpl, online_src = _load_text_or_fallback(online_prompt_file, DEFAULT_ONLINE_PROMPT)
    offline_tpl, offline_src = _load_text_or_fallback(offline_prompt_file, DEFAULT_OFFLINE_PROMPT)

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


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 抓取、去重與兩階段 Gemini 處理（Stage 1 Scout + Stage 2 Neutralizer）")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="執行第一階段 Scout 產出事件指紋")
    parser.add_argument("--neutralize", action="store_true", help="執行第二階段 Neutralizer 產出中立民初報刊體 JSON")
    parser.add_argument("--full", action="store_true", help="完整執行第一階段 + 第二階段")
    parser.add_argument("--force-offline", action="store_true", help="第二階段強制走離線 RSS 模式")
    parser.add_argument("--hours", type=int, default=16, help="時間窗（小時，預設 16）")
    parser.add_argument("--threshold", type=float, default=0.24, help="第一輪關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=0, help="第一階段最多處理幾個批次（0 代表全數分批）")
    parser.add_argument("--batch-size", type=int, default=6, help="第一階段每批候選筆數")
    parser.add_argument("--summary-max-chars", type=int, default=120, help="第一階段摘要/備援最大字元數（0 不截斷）")
    parser.add_argument("--model", type=str, default=DEFAULT_SCOUT_MODEL, help="第一階段 Scout 模型名稱")
    parser.add_argument("--writer-model", type=str, default=DEFAULT_WRITER_MODEL, help="第二階段 Neutralizer 模型名稱")
    parser.add_argument("--prompt-file", type=str, default=DEFAULT_SCOUT_PROMPT_FILE, help="第一階段提示詞路徑")
    parser.add_argument("--online-prompt-file", type=str, default=DEFAULT_ONLINE_PROMPT_FILE, help="第二階段聯網提示詞路徑")
    parser.add_argument("--offline-prompt-file", type=str, default=DEFAULT_OFFLINE_PROMPT_FILE, help="第二階段離線提示詞路徑")
    parser.add_argument("--max-retries", type=int, default=3, help="遇到 503 時最大退避重試次數")
    parser.add_argument("--output", type=str, default="output/dry_run_preview.json", help="乾跑預覽輸出路徑")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="第一階段輸出路徑")
    parser.add_argument("--neutralize-output", type=str, default="output/neutralized_articles.json", help="第二階段輸出路徑")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    run_stage1 = args.digest or args.full
    run_stage2 = args.neutralize or args.full

    if args.dry_run or (not run_stage1 and not run_stage2):
        raw_items, run_report = fetch_recent_rss(hours=args.hours)
        dedup_res = deduplicate_items(raw_items, threshold=args.threshold, max_candidates=None)
        candidates = dedup_res["candidates"]
        related_links = dedup_res["related_links"]
        deduped_items = [x for x in related_links if x.get("status") == "deduped"]
        deduped_count = len(deduped_items)

        print_run_report(
            run_report,
            deduped_count=len(candidates),
            dropped_count=deduped_count,
            sample_items=candidates,
        )
        _write_json(
            args.output,
            {
                "hours": args.hours,
                "raw_count": len(raw_items),
                "filtered_out": dedup_res.get("filtered_out", 0),
                "deduped_count": deduped_count,
                "candidate_count": len(candidates),
                "candidates": candidates,
                "related_links": related_links,
            },
        )
        print(f"=== 本地預覽完成（未呼叫 Gemini）｜輸出：{args.output} ===")
        for idx, item in enumerate(candidates, start=1):
            print(f"{idx}. [{item['source']}] {item['title']} ({item['url']})")
        return

    events_for_stage2: list[dict[str, Any]] = []

    if run_stage1:
        scout_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
        raw_items, run_report = fetch_recent_rss(hours=args.hours)
        dedup_res = deduplicate_items(raw_items, threshold=args.threshold, max_candidates=None)
        candidates = dedup_res["candidates"]
        related_links = dedup_res["related_links"]
        deduped_items = [x for x in related_links if x.get("status") == "deduped"]
        deduped_count = len(deduped_items)

        print_run_report(
            run_report,
            deduped_count=len(candidates),
            dropped_count=deduped_count,
            sample_items=candidates,
        )

        system_instruction, prompt_source = _load_text_or_fallback(args.prompt_file, FALLBACK_SCOUT_INSTRUCTION)
        batches = _build_batches(candidates, batch_size=args.batch_size, max_integrate=args.max_integrate)
        print(f"[Scout FP] 模型：{args.model} | 提示詞：{prompt_source} | 候選：{len(candidates)} | 批次：{len(batches)}")

        client = genai.Client(api_key=scout_key)
        batch_results: list[dict[str, Any]] = []
        event_records: dict[str, dict[str, Any]] = {}
        all_fps: list[str] = []
        total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

        for idx, batch in enumerate(batches, start=1):
            id_map = {f"N{i}": item for i, item in enumerate(batch, start=1)}
            res = run_offline_fp_batch(
                client=client,
                model=args.model,
                system_instruction=system_instruction,
                batch_items=batch,
                batch_index=idx,
                existing_fps=all_fps,
                summary_max_chars=args.summary_max_chars,
                max_retries=args.max_retries,
            )
            batch_results.append(res)

            added_events = 0
            added_refs = 0
            if res.get("status") == "ok":
                for k in total_usage:
                    total_usage[k] += res["usage"].get(k, 0)

                for entry in res.get("entries", []):
                    raw_fp = entry["fp"]
                    matched_fp = _find_matching_existing_fp(raw_fp, all_fps)
                    primary_code = entry.get("primary_id", "")
                    dup_codes = entry.get("duplicate_ids", [])

                    if matched_fp:
                        record = event_records[matched_fp]
                        for code in ([primary_code] if primary_code else []) + dup_codes:
                            if code in id_map:
                                if _append_unique_ref(record["supplemental_refs"], _item_to_ref(code, id_map[code])):
                                    added_refs += 1
                    else:
                        primary_item = id_map.get(primary_code)
                        if not primary_item and dup_codes:
                            primary_code = dup_codes[0]
                            primary_item = id_map.get(primary_code)
                            dup_codes = dup_codes[1:]
                        if not primary_item:
                            continue

                        all_fps.append(raw_fp)
                        added_events += 1
                        supp_refs: list[dict[str, str]] = []
                        for code in dup_codes:
                            if code in id_map:
                                if _append_unique_ref(supp_refs, _item_to_ref(code, id_map[code])):
                                    added_refs += 1

                        event_records[raw_fp] = {
                            "fp": raw_fp,
                            "primary": _item_to_ref(primary_code, primary_item),
                            "supplemental_refs": supp_refs,
                            "related_coverage": [],
                        }

            print(
                f"[批次 {idx}/{len(batches)}] 狀態：{res.get('status')} | "
                f"新增事件：{added_events}（累計 {len(all_fps)}）| 掛載參考補充：{added_refs}"
            )

        attached_related = _attach_deduped_related_coverage(event_records, all_fps, deduped_items)
        ok_batches = sum(1 for b in batch_results if b.get("status") == "ok")
        events_for_stage2 = [event_records[fp] for fp in all_fps]
        _write_json(
            args.digest_output,
            {
                "phase": "stage1_scout_keyword_fp_bound",
                "model": args.model,
                "prompt_source": prompt_source,
                "hours": args.hours,
                "threshold": args.threshold,
                "raw_count": len(raw_items),
                "filtered_out": dedup_res.get("filtered_out", 0),
                "deduped_count": deduped_count,
                "attached_related_coverage_count": attached_related,
                "candidate_count": len(candidates),
                "processed_batch_count": len(batch_results),
                "planned_batch_count": len(batches),
                "ok_batch_count": ok_batches,
                "failed_batch_count": len(batch_results) - ok_batches,
                "fp_count": len(all_fps),
                "fps": all_fps,
                "events": events_for_stage2,
                "total_usage": total_usage,
                "batches": batch_results,
            },
        )

        print(
            f"=== Scout 關鍵字指紋完成｜輸出：{args.digest_output}｜成功批次：{ok_batches}/{len(batches)}｜"
            f"事件數：{len(all_fps)}｜掛載查重相關報導：{attached_related}｜Tokens：{total_usage['total_tokens']} ==="
        )
    elif run_stage2:
        digest_path = _resolve_path(args.digest_output)
        if not digest_path.is_file():
            raise FileNotFoundError(f"找不到第一階段輸出檔：{digest_path}，請先執行 --digest 或改用 --full")
        digest_data = json.loads(digest_path.read_text(encoding="utf-8"))
        events_for_stage2 = digest_data.get("events") or []

    if run_stage2:
        print(f"[Neutralizer] 事件數：{len(events_for_stage2)} | 強制離線：{args.force_offline}")
        stage2_report = run_stage2_pipeline(
            events=events_for_stage2,
            writer_model=args.writer_model,
            online_prompt_file=args.online_prompt_file,
            offline_prompt_file=args.offline_prompt_file,
            force_offline=args.force_offline,
            max_retries=args.max_retries,
        )
        _write_json(args.neutralize_output, stage2_report)
        print(
            f"=== 第二階段完成｜輸出：{args.neutralize_output}｜"
            f"聯網成功：{stage2_report['online_ok_count']}｜離線降級成功：{stage2_report['offline_ok_count']}｜"
            f"Tokens：{stage2_report['total_usage']['total_tokens']} ==="
        )


if __name__ == "__main__":
    main()
