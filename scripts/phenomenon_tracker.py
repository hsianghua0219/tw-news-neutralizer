from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
from typing import Any
from urllib.parse import quote_plus
import xml.etree.ElementTree as ET

import requests
from google import genai
from google.genai import types

from gemini_core import (
    DEFAULT_PHENOMENON_PROMPT_FILE,
    DEFAULT_SCOUT_MODEL,
    call_with_503_retry,
    extract_usage,
    load_prompt_text,
    now_taipei,
    parse_json_object,
    resolve_api_key,
    resolve_path,
)

_SEED_KEYWORDS = [
    "台灣 少子化 高齡化 政策",
    "台灣 電力 能源 供需",
    "台灣 AI 產業 算力",
    "台灣 房價 居住 政策",
    "台灣 詐騙 防制 金融",
]


def _load_phenomena_store(store_path: Path) -> dict[str, Any]:
    if store_path.is_file():
        try:
            data = json.loads(store_path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("phenomena"), list):
                return data
        except Exception:
            pass
    return {"updated_at": "", "count": 0, "phenomena": []}


def _pick_search_keyword(events: list[dict[str, Any]], store: dict[str, Any]) -> str:
    """優先從本輪事件關鍵詞挑選，若無則輪替既有追蹤脈絡或種子趨勢關鍵字。"""
    for ev in events:
        kws = ev.get("search_keywords") or []
        if kws:
            return str(kws[0]).strip()
    for ev in events:
        fp = re.sub(r"^\d{4}_", "", str(ev.get("fp") or "")).replace("_", " ").strip()
        if len(fp) >= 4:
            return fp

    tracked = store.get("phenomena") or []
    idx = now_taipei().hour % (len(tracked) + len(_SEED_KEYWORDS))
    if idx < len(tracked):
        item = tracked[idx]
        kws = item.get("keywords") or []
        if kws:
            return str(kws[0]).strip()
    return _SEED_KEYWORDS[idx % len(_SEED_KEYWORDS)]


def _search_current_news_for_keyword(keyword: str, max_items: int = 8, timeout: int = 10) -> list[dict[str, str]]:
    q = quote_plus(keyword)
    rss_url = f"https://news.google.com/rss/search?q={q}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"
    try:
        resp = requests.get(
            rss_url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0"},
            timeout=timeout,
        )
        resp.raise_for_status()
        root = ET.fromstring(resp.content)
    except Exception:
        return []

    items: list[dict[str, str]] = []
    for node in root.findall(".//item")[:max_items]:
        title = " ".join((node.findtext("title") or "").split()).strip()
        link = " ".join((node.findtext("link") or "").split()).strip()
        pub_date = (node.findtext("pubDate") or "").strip()
        src_el = node.find("source")
        source = (src_el.text if src_el is not None else "") or "新聞來源"
        if title and link:
            items.append({
                "source": source.strip(),
                "title": title,
                "url": link,
                "published_at": pub_date,
            })
    return items


def run_phenomenon_tracker(
    events: list[dict[str, Any]],
    docs_dir: str = "docs",
    model: str = DEFAULT_SCOUT_MODEL,
    prompt_file: str = DEFAULT_PHENOMENON_PROMPT_FILE,
    max_retries: int = 3,
) -> dict[str, Any]:
    """
    現象脈絡追蹤流程：
    1. Python 依關鍵字搜尋當下新聞
    2. 離線 AI 確認是否構成現象脈絡並提煉相關關鍵字
    3. Python 判斷並寫入/更新 docs/phenomena.json
    """
    store_path = resolve_path(f"{docs_dir}/phenomena.json")
    store = _load_phenomena_store(store_path)
    keyword = _pick_search_keyword(events, store)
    news_hits = _search_current_news_for_keyword(keyword, max_items=8)

    if len(news_hits) < 2:
        return {
            "status": "insufficient_hits",
            "keyword_used": keyword,
            "recorded": False,
            "phenomenon_id": "",
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    prompt_tpl, _ = load_prompt_text(prompt_file)
    now_dt = now_taipei()
    current_time = now_dt.strftime("%Y-%m-%d %H:%M:%S %z")

    compact_existing = [
        {
            "id": p.get("id", ""),
            "title": p.get("title", ""),
            "keywords": p.get("keywords", [])[:4],
        }
        for p in (store.get("phenomena") or [])[:30]
    ]
    news_lines = "\n".join(
        f"- [{it['source']}] {it['title']} ({it['published_at']})" for it in news_hits
    )
    prompt = (
        prompt_tpl.replace("{current_time}", current_time)
        + f"\n\n檢索關鍵字：{keyword}\n"
        + f"既有追蹤脈絡索引：{json.dumps(compact_existing, ensure_ascii=False)}\n"
        + f"當下新聞搜尋結果：\n{news_lines}"
    )

    api_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    client = genai.Client(api_key=api_key)
    cfg = types.GenerateContentConfig(
        temperature=0.15,
        response_mime_type="application/json",
    )

    try:
        resp = call_with_503_retry(client, model, prompt, cfg, max_retries)
        usage = extract_usage(resp)
        parsed = parse_json_object(getattr(resp, "text", "") or "")
    except Exception as exc:
        return {
            "status": "error",
            "error": str(exc),
            "keyword_used": keyword,
            "recorded": False,
            "phenomenon_id": "",
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    confirmed = bool(parsed.get("confirmed", False))
    title = str(parsed.get("phenomenon_title") or "").strip()
    observation = str(parsed.get("core_observation") or "").strip()
    if not confirmed or not title or not observation:
        return {
            "status": "not_confirmed",
            "keyword_used": keyword,
            "recorded": False,
            "phenomenon_id": "",
            "usage": usage,
        }

    refined_kws = [
        str(k).strip()
        for k in (parsed.get("refined_keywords") or [])
        if str(k).strip()
    ][:5]
    if keyword not in refined_kws:
        refined_kws.insert(0, keyword)

    matched_id = str(parsed.get("matched_existing_id") or "").strip()
    now_iso = now_dt.isoformat(timespec="seconds")
    phenomena_list: list[dict[str, Any]] = list(store.get("phenomena") or [])

    target_record: dict[str, Any] | None = None
    if matched_id:
        for rec in phenomena_list:
            if rec.get("id") == matched_id:
                target_record = rec
                break

    sample_links = [
        {"source": it["source"], "title": it["title"], "url": it["url"], "published_at": it["published_at"]}
        for it in news_hits[:4]
    ]

    if target_record is not None:
        target_record["updated_at"] = now_iso
        target_record["latest_observation"] = observation
        merged_kws = list(dict.fromkeys([*refined_kws, *(target_record.get("keywords") or [])]))[:6]
        target_record["keywords"] = merged_kws
        target_record["recent_links"] = sample_links
        target_record["hit_count"] = int(target_record.get("hit_count") or 1) + 1
        ph_id = str(target_record["id"])
    else:
        ph_id = "ph_" + hashlib.sha256(title.encode("utf-8")).hexdigest()[:10]
        new_rec = {
            "id": ph_id,
            "title": title,
            "category": str(parsed.get("category") or "社會").strip(),
            "created_at": now_iso,
            "updated_at": now_iso,
            "latest_observation": observation,
            "keywords": refined_kws[:6],
            "hit_count": 1,
            "recent_links": sample_links,
        }
        phenomena_list.insert(0, new_rec)
        phenomena_list = phenomena_list[:60]

    store_payload = {
        "updated_at": now_iso,
        "count": len(phenomena_list),
        "phenomena": phenomena_list,
    }
    store_path.parent.mkdir(parents=True, exist_ok=True)
    store_path.write_text(json.dumps(store_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return {
        "status": "ok",
        "keyword_used": keyword,
        "recorded": True,
        "phenomenon_id": ph_id,
        "phenomenon_title": title,
        "usage": usage,
    }