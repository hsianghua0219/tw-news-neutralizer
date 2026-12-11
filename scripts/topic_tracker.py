from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import re
from typing import Any
from urllib.parse import quote
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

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
檢視當批次新聞／事件／正刊報導、外部預查線索與既有議題紀錄，判斷是否有具公共、政策、法制、經濟或社會價值的議題正在形成或延續，並整合多篇報導脈絡。單次最多聚焦 1 個核心議題。
- 若符合既有議題，請填入 matched_existing_id 並更新議題標題與整合摘要，並在 related_indices 列出相關候選索引。
- 若為新的公共／政策／社會議題，請建立新議題（matched_existing_id 留空字串），提供 10-22 字中性議題名稱與 40-100 字客觀整合摘要，並列出 related_indices。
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


def _collect_search_keywords(
    events: list[dict[str, Any]] | None = None,
    articles: list[dict[str, Any]] | None = None,
    max_keywords: int = 4,
) -> list[str]:
    """從上游 events / articles 收集 search_keywords，供 Python 預查外部資料。"""
    keywords: list[str] = []
    seen: set[str] = set()

    def _add_list(raw_list: Any) -> None:
        if not isinstance(raw_list, list):
            return
        for kw in raw_list:
            cleaned = " ".join(str(kw or "").split()).strip()
            if len(cleaned) >= 2 and cleaned not in seen:
                seen.add(cleaned)
                keywords.append(cleaned)
                if len(keywords) >= max_keywords:
                    return

    for ev in events or []:
        if isinstance(ev, dict):
            _add_list(ev.get("search_keywords"))
            if len(keywords) >= max_keywords:
                return keywords

    for art in articles or []:
        if isinstance(art, dict):
            a = art.get("article") if isinstance(art.get("article"), dict) else {}
            _add_list(art.get("search_keywords") or a.get("search_keywords"))
            if len(keywords) >= max_keywords:
                return keywords

    return keywords


def _fetch_external_evidence_by_keywords(
    keywords: list[str],
    per_keyword_limit: int = 3,
    timeout_sec: int = 8,
) -> list[dict[str, str]]:
    """純 Python 依關鍵字查詢公開 Google News RSS，不呼叫 Gemini 搜尋工具。"""
    results: list[dict[str, str]] = []
    seen_urls: set[str] = set()

    for kw in keywords:
        encoded = quote(kw)
        url = f"https://news.google.com/rss/search?q={encoded}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"
        req = Request(url, headers={"User-Agent": "Mozilla/5.0"})
        try:
            with urlopen(req, timeout=timeout_sec) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
        except Exception:
            continue

        count_for_kw = 0
        for item in root.findall("./channel/item"):
            title = " ".join((item.findtext("title") or "").split()).strip()
            link = (item.findtext("link") or "").strip()
            pub_date = (item.findtext("pubDate") or "").strip()
            source_el = item.find("source")
            source = " ".join(((source_el.text if source_el is not None else "") or "").split()).strip()
            if not title or not link or link in seen_urls:
                continue
            seen_urls.add(link)
            results.append({
                "keyword": kw,
                "title": trim_text(title, 50),
                "source": source,
                "url": link,
                "published_at": pub_date,
            })
            count_for_kw += 1
            if count_for_kw >= per_keyword_limit:
                break

    return results


def _collect_candidate_reports(
    events: list[dict[str, Any]] | None = None,
    articles: list[dict[str, Any]] | None = None,
    rss_items: list[dict[str, Any]] | None = None,
    external_evidence: list[dict[str, str]] | None = None,
    max_items: int = 35,
) -> list[dict[str, str]]:
    """彙整當批次可整合的報導／事件／外部預查線索，展開同事件多篇報導。"""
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
        url: Any = "",
        kind: str = "report",
    ) -> None:
        t = " ".join(str(title or "").split()).strip()
        s = " ".join(str(summary or "").split()).strip()
        u = str(url or "").strip()
        if not t and not s:
            return
        cat = str(category or "").strip()
        clean_tag = _sanitize_tag(tag)
        clean_fp = str(fp or "").strip()
        dedup_key = u or f"{t}|{s[:40]}"
        if dedup_key in seen_keys:
            return
        seen_keys.add(dedup_key)
        candidates.append({
            "kind": kind,
            "title": trim_text(t or s, 45),
            "summary": trim_text(s or t, 110),
            "source": str(source or "").strip(),
            "category": cat,
            "tag": clean_tag,
            "fp": clean_fp,
            "url": u,
            "published_at": str(published_at or "").strip(),
        })

    for ev in events or []:
        if not isinstance(ev, dict):
            continue
        p = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
        base_cat = ev.get("category")
        base_tag = ev.get("tag")
        base_fp = ev.get("fp")

        _add(
            title=ev.get("title") or p.get("title"),
            summary=ev.get("digest") or ev.get("summary") or p.get("summary") or p.get("rss_text"),
            source=p.get("source"),
            category=base_cat,
            tag=base_tag,
            fp=base_fp,
            published_at=p.get("published_at"),
            url=p.get("url") or p.get("link") or ev.get("url"),
            kind="event_primary",
        )
        if len(candidates) >= max_items:
            return candidates

        dups = ev.get("duplicates")
        if isinstance(dups, list):
            for dup in dups:
                if not isinstance(dup, dict):
                    continue
                _add(
                    title=dup.get("title"),
                    summary=dup.get("summary") or dup.get("rss_text") or ev.get("digest"),
                    source=dup.get("source"),
                    category=base_cat,
                    tag=base_tag,
                    fp=base_fp,
                    published_at=dup.get("published_at"),
                    url=dup.get("url") or dup.get("link"),
                    kind="event_duplicate",
                )
                if len(candidates) >= max_items:
                    return candidates

    for art in articles or []:
        if not isinstance(art, dict):
            continue
        a = art.get("article") if isinstance(art.get("article"), dict) else {}
        p = art.get("primary") if isinstance(art.get("primary"), dict) else {}
        art_cat = art.get("category") or a.get("category")
        art_tag = art.get("tag") or a.get("tag")
        art_fp = art.get("fp") or a.get("fp")

        _add(
            title=a.get("title") or art.get("title") or p.get("title"),
            summary=a.get("background") or a.get("summary") or art.get("summary") or p.get("summary"),
            source=p.get("source") or a.get("source"),
            category=art_cat,
            tag=art_tag,
            fp=art_fp,
            published_at=a.get("published_at") or art.get("published_at"),
            url=a.get("url") or p.get("url") or art.get("url"),
            kind="edition_article",
        )
        if len(candidates) >= max_items:
            return candidates

        extra_sources = art.get("sources") or a.get("sources")
        if isinstance(extra_sources, list):
            for src_item in extra_sources:
                if isinstance(src_item, dict):
                    _add(
                        title=src_item.get("title") or a.get("title") or art.get("title"),
                        summary=src_item.get("summary") or src_item.get("snippet") or a.get("summary"),
                        source=src_item.get("source") or src_item.get("name"),
                        category=art_cat,
                        tag=art_tag,
                        fp=art_fp,
                        published_at=src_item.get("published_at"),
                        url=src_item.get("url") or src_item.get("link"),
                        kind="edition_source",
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
            url=it.get("url") or it.get("link"),
            kind="rss",
        )
        if len(candidates) >= max_items:
            return candidates

    for ext in external_evidence or []:
        if not isinstance(ext, dict):
            continue
        kw = str(ext.get("keyword") or "").strip()
        ext_title = str(ext.get("title") or "").strip()
        _add(
            title=ext_title,
            summary=f"關鍵字「{kw}」外部預查線索：{ext_title}" if kw else ext_title,
            source=ext.get("source"),
            category="",
            tag="",
            fp="",
            published_at=ext.get("published_at"),
            url=ext.get("url"),
            kind="external_search",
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


def _merge_external_links(
    existing_links: Any,
    matched_candidates: list[dict[str, str]],
    external_evidence: list[dict[str, str]],
) -> list[dict[str, str]]:
    links: list[dict[str, str]] = []
    seen_urls: set[str] = set()

    if isinstance(existing_links, list):
        for item in existing_links:
            if not isinstance(item, dict):
                continue
            u = str(item.get("url") or "").strip()
            if u and u not in seen_urls:
                seen_urls.add(u)
                links.append({
                    "title": str(item.get("title") or "").strip(),
                    "source": str(item.get("source") or "").strip(),
                    "url": u,
                })

    for c in matched_candidates:
        u = str(c.get("url") or "").strip()
        if u and u not in seen_urls:
            seen_urls.add(u)
            links.append({
                "title": str(c.get("title") or "").strip(),
                "source": str(c.get("source") or "").strip(),
                "url": u,
            })

    if not matched_candidates:
        for ext in external_evidence[:5]:
            u = str(ext.get("url") or "").strip()
            if u and u not in seen_urls:
                seen_urls.add(u)
                links.append({
                    "title": str(ext.get("title") or "").strip(),
                    "source": str(ext.get("source") or "").strip(),
                    "url": u,
                })

    return links[-20:]


def _upsert_issue(
    existing_items: list[dict[str, Any]],
    parsed: dict[str, Any],
    candidates: list[dict[str, str]],
    external_evidence: list[dict[str, str]],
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

        target_item["external_links"] = _merge_external_links(
            target_item.get("external_links"),
            matched_candidates,
            external_evidence,
        )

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
        "external_links": _merge_external_links([], matched_candidates, external_evidence),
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
    max_candidates: int = 35,
    max_retries: int = 3,
) -> dict[str, Any]:
    """
    專責議題長期追蹤與多篇報導脈絡整合：
    - 沿用上游既有 category / tag 與指紋
    - 展開同事件／正刊多篇報導，並由 Python 依關鍵字預查外部連結
    - 不呼叫 Gemini 搜尋工具
    """
    base_dt = run_dt or now_taipei()
    now_iso = base_dt.isoformat(timespec="seconds")
    store_path = resolve_path(topics_file)
    existing_items = _load_topics_store(store_path)

    keywords = _collect_search_keywords(events=events, articles=articles, max_keywords=4)
    external_evidence = _fetch_external_evidence_by_keywords(keywords, per_keyword_limit=3)

    candidates = _collect_candidate_reports(
        events=events,
        articles=articles,
        rss_items=rss_items,
        external_evidence=external_evidence,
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
            "kind": c["kind"],
            "title": c["title"],
            "summary": c["summary"],
            "source": c["source"],
            "url": c["url"],
            "category": c["category"],
            "tag": c["tag"],
        }
        for i, c in enumerate(candidates)
    ]

    user_prompt = (
        "請比對以下當批次候選報導／外部預查線索與既有議題，判斷是否形成或延續公共／政策／社會議題（單次最多 1 個），並整合相關報導脈絡：\n\n"
        "候選報導與外部預查清單：\n"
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
        external_evidence=external_evidence,
        now_dt=base_dt,
    )
    _save_topics_store(store_path, existing_items[:150], now_iso)

    return {
        "status": "ok",
        "prompt_source": prompt_source,
        "candidate_count": len(candidates),
        "external_count": len(external_evidence),
        "recorded": True,
        "issue_id": issue_id,
        "category": (saved_item or {}).get("category", ""),
        "tag": (saved_item or {}).get("tag", ""),
        "topics_file": store_path.as_posix(),
        "usage": usage,
    }