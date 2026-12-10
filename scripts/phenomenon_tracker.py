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

# 長期結構性議題種子關鍵字（少子化、核能、長照等）
_LONG_TERM_SEED_KEYWORDS = [
    "少子化 高齡化 人口結構 政策",
    "核能 核電 能源政策 供電",
    "長照 3.0 照顧人力 醫療",
    "居住正義 社宅 房市 政策",
]

# 短期時事現象種子關鍵字（以政治現象／韓流／洋流等時事為主，排除天氣現象）
_SHORT_TERM_SEED_KEYWORDS = [
    "韓國瑜 政治 動向 議事",
    "政治 風向 民調 選情 陣營",
    "立法院 政黨 攻防 時事焦點",
]

# 純自然天氣／氣象關鍵字：不納入脈絡追蹤
_WEATHER_EXCLUDE_PATTERN = re.compile(
    r"(?:颱風|豪雨|大雨特報|低溫特報|寒流來襲|氣象署|天氣預報|降雨機率|洋流流速|海溫觀測)"
)


def _load_phenomena_store(store_path: Path) -> dict[str, Any]:
    if store_path.is_file():
        try:
            data = json.loads(store_path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("phenomena"), list):
                return data
        except Exception:
            pass
    return {"updated_at": "", "count": 0, "phenomena": []}


def _pick_search_plan(events: list[dict[str, Any]], store: dict[str, Any]) -> tuple[str, str]:
    """回傳 (search_keyword, preferred_horizon)；交替兼顧長期議題與短期時事現象。"""
    hour = now_taipei().hour
    preferred_horizon = "long_term" if hour % 2 == 0 else "short_term"

    for ev in events:
        kws = [str(k).strip() for k in (ev.get("search_keywords") or []) if str(k).strip()]
        for kw in kws:
            if not _WEATHER_EXCLUDE_PATTERN.search(kw):
                return kw, preferred_horizon

    existing = store.get("phenomena") or []
    same_horizon = [p for p in existing if p.get("horizon") == preferred_horizon]
    if same_horizon:
        picked = same_horizon[hour % len(same_horizon)]
        kws = picked.get("keywords") or []
        if kws:
            return str(kws[0]).strip(), preferred_horizon

    pool = _LONG_TERM_SEED_KEYWORDS if preferred_horizon == "long_term" else _SHORT_TERM_SEED_KEYWORDS
    return pool[hour % len(pool)], preferred_horizon


def _search_current_news_for_keyword(keyword: str, max_items: int = 8, timeout: int = 10) -> list[dict[str, str]]:
    """依一般新聞報導檢索近期相關新聞線索。"""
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


def _normalize_horizon(raw: Any, fallback: str) -> str:
    val = str(raw or "").strip().lower()
    if val in {"long_term", "long", "topic", "長期", "長期議題"}:
        return "long_term"
    if val in {"short_term", "short", "phenomenon", "短期", "短期現象"}:
        return "short_term"
    return fallback


def run_phenomenon_tracker(
    events: list[dict[str, Any]],
    docs_dir: str = "docs",
    model: str = DEFAULT_SCOUT_MODEL,
    prompt_file: str = DEFAULT_PHENOMENON_PROMPT_FILE,
    max_retries: int = 3,
) -> dict[str, Any]:
    """
    現象與議題脈絡追蹤流程：
    1. Python 依關鍵字檢索一般新聞報導（排除純天氣現象）
    2. 離線 AI 確認是否成立並區分 long_term（長期議題）或 short_term（短期現象）
    3. Python 判斷並寫入/更新 docs/phenomena.json
    """
    store_path = resolve_path(f"{docs_dir}/phenomena.json")
    store = _load_phenomena_store(store_path)
    keyword, preferred_horizon = _pick_search_plan(events, store)

    if _WEATHER_EXCLUDE_PATTERN.search(keyword):
        return {
            "status": "excluded_weather",
            "horizon": preferred_horizon,
            "keyword_used": keyword,
            "recorded": False,
            "phenomenon_id": "",
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    news_hits = _search_current_news_for_keyword(keyword, max_items=8)
    if len(news_hits) < 2:
        return {
            "status": "insufficient_hits",
            "horizon": preferred_horizon,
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
            "horizon": p.get("horizon", "long_term"),
            "title": p.get("title", ""),
            "keywords": p.get("keywords", [])[:4],
        }
        for p in (store.get("phenomena") or [])[:36]
    ]
    news_lines = "\n".join(
        f"- [{it['source']}] {it['title']} ({it['published_at']})" for it in news_hits
    )
    prompt = (
        prompt_tpl.replace("{current_time}", current_time)
        + f"\n\n檢索關鍵字：{keyword}\n"
        + f"建議觀察方向：{preferred_horizon}\n"
        + f"既有追蹤清單索引：{json.dumps(compact_existing, ensure_ascii=False)}\n"
        + f"近期新聞報導線索：\n{news_lines}"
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
            "horizon": preferred_horizon,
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
            "horizon": preferred_horizon,
            "keyword_used": keyword,
            "recorded": False,
            "phenomenon_id": "",
            "usage": usage,
        }

    if _WEATHER_EXCLUDE_PATTERN.search(f"{title} {observation}"):
        return {
            "status": "excluded_weather_ai",
            "horizon": preferred_horizon,
            "keyword_used": keyword,
            "recorded": False,
            "phenomenon_id": "",
            "usage": usage,
        }

    horizon = _normalize_horizon(parsed.get("horizon"), preferred_horizon)
    refined_kws = [
        str(k).strip()
        for k in (parsed.get("refined_keywords") or [])
        if str(k).strip() and not _WEATHER_EXCLUDE_PATTERN.search(str(k))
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
        target_record["horizon"] = horizon
        target_record["observed_at"] = now_iso
        target_record["updated_at"] = now_iso
        target_record["latest_observation"] = observation
        merged_kws = list(dict.fromkeys([*refined_kws, *(target_record.get("keywords") or [])]))[:6]
        target_record["keywords"] = merged_kws
        target_record["recent_links"] = sample_links
        target_record["hit_count"] = int(target_record.get("hit_count") or 1) + 1
        ph_id = str(target_record["id"])
    else:
        ph_id = ("lt_" if horizon == "long_term" else "st_") + hashlib.sha256(
            f"{horizon}:{title}".encode("utf-8")
        ).hexdigest()[:10]
        new_rec = {
            "id": ph_id,
            "horizon": horizon,
            "title": title,
            "category": str(parsed.get("category") or ("政治" if horizon == "short_term" else "社會")).strip(),
            "created_at": now_iso,
            "observed_at": now_iso,
            "updated_at": now_iso,
            "latest_observation": observation,
            "keywords": refined_kws[:6],
            "hit_count": 1,
            "recent_links": sample_links,
        }
        phenomena_list.insert(0, new_rec)
        phenomena_list = phenomena_list[:72]

    store_payload = {
        "updated_at": now_iso,
        "count": len(phenomena_list),
        "long_term_count": sum(1 for x in phenomena_list if x.get("horizon") == "long_term"),
        "short_term_count": sum(1 for x in phenomena_list if x.get("horizon") == "short_term"),
        "phenomena": phenomena_list,
    }
    store_path.parent.mkdir(parents=True, exist_ok=True)
    store_path.write_text(json.dumps(store_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return {
        "status": "ok",
        "horizon": horizon,
        "keyword_used": keyword,
        "recorded": True,
        "phenomenon_id": ph_id,
        "phenomenon_title": title,
        "usage": usage,
    }