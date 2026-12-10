from __future__ import annotations

from datetime import datetime, timedelta
import json
from pathlib import Path
import re
from typing import Any
from urllib.parse import quote, unquote
import xml.etree.ElementTree as ET

from google import genai
from google.genai import types

from gemini_core import (
    DEFAULT_PHENOMENON_MODEL,
    DEFAULT_PHENOMENON_PROMPT_FILE,
    TAIPEI_TZ,
    call_with_503_retry,
    extract_usage,
    load_prompt_text,
    now_taipei,
    resolve_api_key,
    resolve_path,
    trim_text,
)

_NOISE_PATTERNS = [
    r"(業配|廣編|特企|贊助|廣告|折扣碼|優惠券|蝦皮|團購|抽獎|限時特賣|買一送一|懶人包|星座運勢|塔羅)",
    r"^(快訊|獨家|直擊|影|圖|影音|即時)[／｜｜:\-\s]+",
]

_EMOTIONAL_WORDS = [
    "震驚", "崩潰", "傻眼", "扯爆", "太狂", "瘋傳", "洗版", "怒轟", "痛批",
    "氣炸", "哭暈", "超扯", "驚呆", "最狂", "必看", "史上最", "罕見", "驚人",
    "曝光", "真相", "內幕", "狠打臉", "炸鍋", "翻車",
]

_FILLER_PHRASES = [
    "原來如此", "網友直呼", "網友表示", "引發熱議", "引起討論", "怎麼回事",
    "一文看懂", "帶你看", "一次看", "最新消息", "全曝光", "大揭秘", "搶先看",
]


def _sanitize_tag(raw: Any) -> str:
    tag = re.sub(r"\s+", "", str(raw or "").strip())
    return tag[:4] if len(tag) > 4 else tag


def _parse_iso_dt(raw: Any) -> datetime | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        return dt.astimezone(TAIPEI_TZ) if dt.tzinfo else dt.replace(tzinfo=TAIPEI_TZ)
    except ValueError:
        return None


def _is_noise_item(item: dict[str, Any]) -> bool:
    title = str(item.get("title") or "").strip()
    if len(title) < 6:
        return True
    summary = str(item.get("summary") or item.get("rss_text") or "").strip()
    source = str(item.get("source") or "").strip()
    combined = f"{source} {title} {summary[:80]}"
    for pat in _NOISE_PATTERNS:
        if re.search(pat, combined, flags=re.IGNORECASE):
            return True
    return False


def compress_title(raw_title: str, max_chars: int = 24) -> str:
    """去除情緒詞、贅字與多餘標點，保留主體與核心事實，但不做跨條目去重。"""
    text = str(raw_title or "").strip()
    if not text:
        return ""

    # 去除文末常見括號媒體/來源標註
    text = re.sub(r"[（(][^（）()]{1,12}[）)]\s*$", "", text).strip()
    text = re.sub(r"\s*[-–—|｜/／]\s*[^-–—|｜/／]{1,12}$", "", text).strip()

    for phrase in _FILLER_PHRASES:
        text = text.replace(phrase, "")

    for word in _EMOTIONAL_WORDS:
        text = text.replace(word, "")

    # 壓縮連續驚嘆號/問號與多餘空白
    text = re.sub(r"[!?！？~～]{2,}", "！", text)
    text = re.sub(r"[!?！？~～]+", "", text)
    text = re.sub(r"\s+", " ", text).strip(" 　,，.。:：;；、")

    if len(text) > max_chars:
        text = text[:max_chars].rstrip(" 　,，、")
    return text


def prepare_compressed_titles(
    rss_items: list[dict[str, Any]],
    max_items: int = 80,
    max_chars: int = 24,
) -> list[dict[str, str]]:
    """
    接收上游傳來的 RSS 清單：
    - 僅過濾雜項，不過濾重複（重複本身反映當下報導集中度）
    - 壓縮標題供現象辨識使用
    """
    compressed: list[dict[str, str]] = []
    for item in rss_items:
        if not isinstance(item, dict):
            continue
        if _is_noise_item(item):
            continue
        raw_title = str(item.get("title") or "").strip()
        short_title = compress_title(raw_title, max_chars=max_chars)
        if not short_title:
            continue
        compressed.append({
            "title": short_title,
            "source": str(item.get("source") or "").strip(),
            "published_at": str(item.get("published_at") or "").strip(),
        })
        if len(compressed) >= max_items:
            break
    return compressed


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


def _load_phenomena_store(store_path: Path) -> list[dict[str, Any]]:
    data = _load_json_dict(store_path)
    items = data.get("phenomena")
    if isinstance(items, list):
        return [x for x in items if isinstance(x, dict)]
    return []


def _save_phenomena_store(store_path: Path, items: list[dict[str, Any]], updated_at: str) -> str:
    return _write_json(
        store_path,
        {
            "updated_at": updated_at,
            "count": len(items),
            "phenomena": items,
        },
    )


def _load_pending_queue(pending_path: Path, now_dt: datetime, ttl_hours: int = 48) -> list[dict[str, Any]]:
    data = _load_json_dict(pending_path)
    raw_list = data.get("pending_keywords")
    if not isinstance(raw_list, list):
        return []
    cutoff = now_dt - timedelta(hours=max(1, ttl_hours))
    valid: list[dict[str, Any]] = []
    for entry in raw_list:
        if not isinstance(entry, dict):
            continue
        kws = [str(k).strip() for k in (entry.get("keywords") or []) if str(k).strip()][:3]
        if not kws:
            continue
        created_dt = _parse_iso_dt(entry.get("created_at"))
        if created_dt and created_dt < cutoff:
            continue
        valid.append({
            "id": str(entry.get("id") or "").strip(),
            "keywords": kws,
            "reason": str(entry.get("reason") or "").strip(),
            "horizon_hint": "long_term" if str(entry.get("horizon_hint") or "").strip() == "long_term" else "short_term",
            "category": str(entry.get("category") or "社會").strip() or "社會",
            "tag": _sanitize_tag(entry.get("tag")),
            "created_at": entry.get("created_at") or now_dt.isoformat(timespec="seconds"),
            "attempts": int(entry.get("attempts") or 0),
        })
    return valid[-5:]


def _save_pending_queue(pending_path: Path, queue: list[dict[str, Any]], updated_at: str) -> str:
    return _write_json(
        pending_path,
        {
            "updated_at": updated_at,
            "count": len(queue),
            "pending_keywords": queue[-5:],
        },
    )


def _fetch_keyword_search_snippets(
    keywords: list[str],
    per_keyword_limit: int = 5,
    timeout_sec: float = 8.0,
) -> list[dict[str, str]]:
    """
    針對待查關鍵字抓取公開 Google News RSS 搜尋摘要（標題 + 來源 + 時間），
    僅在有 pending_keywords 需二次驗證時呼叫，避免佔用大量 Token。
    """
    from urllib.request import Request, urlopen

    snippets: list[dict[str, str]] = []
    seen_titles: set[str] = set()

    for kw in keywords[:3]:
        clean_kw = " ".join(str(kw or "").split()).strip()
        if not clean_kw:
            continue
        url = (
            "https://news.google.com/rss/search"
            f"?q={quote(clean_kw)}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"
        )
        req = Request(url, headers={"User-Agent": "Mozilla/5.0"})
        try:
            with urlopen(req, timeout=timeout_sec) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
            count_for_kw = 0
            for item_el in root.findall(".//item"):
                raw_t = (item_el.findtext("title") or "").strip()
                pub_d = (item_el.findtext("pubDate") or "").strip()
                src_el = item_el.find("source")
                src_name = (src_el.text or "").strip() if src_el is not None else ""

                # Google News RSS 標題常見「標題 - 來源」格式
                if " - " in raw_t and not src_name:
                    parts = raw_t.rsplit(" - ", 1)
                    raw_t, src_name = parts[0].strip(), parts[1].strip()
                elif raw_t.endswith(f" - {src_name}") and src_name:
                    raw_t = raw_t[: -len(f" - {src_name}")].strip()

                short_t = compress_title(unquote(raw_t), max_chars=28)
                if not short_t:
                    continue
                dedup_key = f"{short_t}|{src_name}"
                if dedup_key in seen_titles:
                    continue
                seen_titles.add(dedup_key)
                snippets.append({
                    "keyword": clean_kw,
                    "title": short_t,
                    "source": src_name,
                    "published_at": pub_d,
                })
                count_for_kw += 1
                if count_for_kw >= per_keyword_limit:
                    break
        except Exception:
            continue

    return snippets[:15]


def _infer_upstream_meta(
    rss_items: list[dict[str, Any]],
    events: list[dict[str, Any]],
    articles: list[dict[str, Any]],
) -> tuple[str, str, list[str]]:
    """沿用上游已有的 category / tag 與指紋，不在現象階段重複產出分類與標籤。"""
    for ev in events:
        if isinstance(ev, dict) and (ev.get("category") or ev.get("tag")):
            cat = str(ev.get("category") or "社會").strip() or "社會"
            tag = _sanitize_tag(ev.get("tag"))
            fps = [str(e.get("fp") or "").strip() for e in events if isinstance(e, dict) and str(e.get("fp") or "").strip()]
            return cat, tag, fps[:10]

    for art in articles:
        if isinstance(art, dict) and (art.get("category") or art.get("tag")):
            cat = str(art.get("category") or "社會").strip() or "社會"
            tag = _sanitize_tag(art.get("tag"))
            fps = [str(a.get("fp") or "").strip() for a in articles if isinstance(a, dict) and str(a.get("fp") or "").strip()]
            return cat, tag, fps[:10]

    for it in rss_items:
        if isinstance(it, dict) and (it.get("category") or it.get("tag")):
            cat = str(it.get("category") or "社會").strip() or "社會"
            tag = _sanitize_tag(it.get("tag"))
            return cat, tag, []

    return "社會", "", []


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

    raw_pending = parsed.get("pending_keywords") if isinstance(parsed.get("pending_keywords"), list) else []
    pending_keywords = [str(k).strip() for k in raw_pending if str(k).strip()][:3]
    pending_reason = str(parsed.get("pending_reason") or "").strip()

    return {
        "confirmed": confirmed,
        "horizon": horizon,
        "matched_existing_id": matched_id,
        "phenomenon_title": title,
        "core_observation": observation,
        "pending_keywords": pending_keywords,
        "pending_reason": pending_reason,
    }


def _upsert_phenomenon(
    existing_items: list[dict[str, Any]],
    parsed: dict[str, Any],
    default_category: str,
    default_tag: str,
    source_fps: list[str],
    now_dt: datetime,
) -> str:
    now_iso = now_dt.isoformat(timespec="seconds")
    matched_id = parsed["matched_existing_id"]
    target_item: dict[str, Any] | None = None

    if matched_id:
        for it in existing_items:
            if str(it.get("id") or "").strip() == matched_id:
                target_item = it
                break

    if target_item is not None:
        resolved_category = str(target_item.get("category") or default_category).strip() or default_category
        resolved_tag = _sanitize_tag(target_item.get("tag") or default_tag)
        target_item["category"] = resolved_category
        target_item["tag"] = resolved_tag
        target_item["horizon"] = parsed["horizon"]
        target_item["phenomenon_title"] = parsed["phenomenon_title"]
        target_item["core_observation"] = parsed["core_observation"] or str(target_item.get("core_observation") or "")
        target_item["updated_at"] = now_iso
        target_item["hit_count"] = int(target_item.get("hit_count") or 1) + 1
        fps = list(target_item.get("source_fps") or [])
        for fp in source_fps:
            if fp and fp not in fps:
                fps.append(fp)
        target_item["source_fps"] = fps[-20:]
        return str(target_item.get("id") or matched_id)

    new_id = f"ph_{now_dt.strftime('%Y%m%d_%H%M%S')}_{len(existing_items) + 1}"
    existing_items.insert(
        0,
        {
            "id": new_id,
            "horizon": parsed["horizon"],
            "category": default_category,
            "tag": default_tag,
            "phenomenon_title": parsed["phenomenon_title"],
            "core_observation": parsed["core_observation"],
            "source_fps": source_fps[:20],
            "hit_count": 1,
            "created_at": now_iso,
            "updated_at": now_iso,
        },
    )
    return new_id


def run_phenomenon_tracker(
    rss_items: list[dict[str, Any]] | None = None,
    events: list[dict[str, Any]] | None = None,
    articles: list[dict[str, Any]] | None = None,
    phenomena_file: str = "docs/phenomena.json",
    pending_file: str = "output/pending_phenomena.json",
    model: str = DEFAULT_PHENOMENON_MODEL,
    prompt_file: str = DEFAULT_PHENOMENON_PROMPT_FILE,
    run_dt: datetime | None = None,
    max_titles: int = 80,
    pending_ttl_hours: int = 48,
    max_retries: int = 3,
) -> dict[str, Any]:
    """
    1. 接收上游傳來的 rss_items（不重抓 RSS），僅濾雜項、不過濾重複，壓縮標題後辨識當下焦點。
    2. 若上一輪留有 pending_keywords，先由 Python 抓關鍵字搜尋摘要交給 AI 二次驗證。
    3. 仍無法證實但具潛在線索時，寫入 pending_file 等下次觸發再驗證；分類與標籤直接沿用上游／既有紀錄。
    """
    base_dt = run_dt or now_taipei()
    now_iso = base_dt.isoformat(timespec="seconds")
    store_path = resolve_path(phenomena_file)
    pending_path = resolve_path(pending_file)

    existing_items = _load_phenomena_store(store_path)
    pending_queue = _load_pending_queue(pending_path, base_dt, ttl_hours=pending_ttl_hours)

    upstream_rss = list(rss_items or [])
    if not upstream_rss:
        # 備援：若未直接傳入 rss_items，則從 events / articles 抽取標題資訊，不重抓 RSS
        for ev in events or []:
            if isinstance(ev, dict):
                p = ev.get("primary") if isinstance(ev.get("primary"), dict) else {}
                upstream_rss.append({
                    "title": ev.get("title") or p.get("title") or "",
                    "source": p.get("source") or "",
                    "published_at": p.get("published_at") or "",
                    "category": ev.get("category") or "",
                    "tag": ev.get("tag") or "",
                })
        for art in articles or []:
            if isinstance(art, dict):
                a = art.get("article") if isinstance(art.get("article"), dict) else {}
                p = art.get("primary") if isinstance(art.get("primary"), dict) else {}
                upstream_rss.append({
                    "title": a.get("title") or art.get("title") or "",
                    "source": p.get("source") or "",
                    "published_at": a.get("published_at") or art.get("published_at") or "",
                    "category": art.get("category") or "",
                    "tag": art.get("tag") or "",
                })

    compressed_titles = prepare_compressed_titles(upstream_rss, max_items=max_titles, max_chars=24)
    default_category, default_tag, source_fps = _infer_upstream_meta(
        upstream_rss, events or [], articles or []
    )

    # 若上一輪有待查關鍵字，先由 Python 抓搜尋結果做二次驗證
    search_snippets: list[dict[str, str]] = []
    active_pending = pending_queue[0] if pending_queue else None
    if active_pending:
        search_snippets = _fetch_keyword_search_snippets(active_pending["keywords"], per_keyword_limit=5)

    if not compressed_titles and not search_snippets:
        _save_pending_queue(pending_path, pending_queue, now_iso)
        return {
            "status": "skipped",
            "reason": "no_valid_titles_or_snippets",
            "keyword_used": (active_pending["keywords"][0] if active_pending else ""),
            "recorded": False,
            "phenomenon_id": "",
            "phenomena_file": store_path.as_posix(),
            "pending_file": pending_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    api_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    raw_prompt, prompt_source = load_prompt_text(prompt_file)
    system_instruction = raw_prompt.replace("{current_time}", base_dt.strftime("%Y-%m-%d %H:%M"))

    compact_existing = [
        {
            "id": str(it.get("id") or ""),
            "horizon": str(it.get("horizon") or "short_term"),
            "title": str(it.get("phenomenon_title") or ""),
            "summary": trim_text(str(it.get("core_observation") or ""), 90),
        }
        for it in existing_items[:15]
    ]

    title_lines = [
        f"- {t['title']}" + (f" ({t['source']})" if t.get("source") else "")
        for t in compressed_titles
    ]

    prompt_parts = [
        "請依據以下精簡標題清單（已濾雜項、保留重複、壓縮情緒與贅字）判斷當下新聞焦點是否形成或延續現象：",
        f"標題數：{len(title_lines)}",
        "\n".join(title_lines) if title_lines else "（無當輪標題）",
    ]

    if active_pending:
        prompt_parts.append(
            "待驗證關鍵字紀錄："
            + json.dumps(
                {
                    "id": active_pending["id"],
                    "keywords": active_pending["keywords"],
                    "reason": active_pending["reason"],
                    "attempts": active_pending["attempts"] + 1,
                },
                ensure_ascii=False,
                separators=(",", ":"),
            )
        )
        prompt_parts.append(
            "關鍵字搜尋摘要："
            + json.dumps(search_snippets, ensure_ascii=False, separators=(",", ":"))
        )

    prompt_parts.append(
        "既有現象簡表（勿重複生出分類與標籤）："
        + json.dumps(compact_existing, ensure_ascii=False, separators=(",", ":"))
    )

    client = genai.Client(api_key=api_key)
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.15,
        response_mime_type="application/json",
    )

    try:
        response = call_with_503_retry(client, model, "\n\n".join(prompt_parts), config, max_retries)
        raw_text = (getattr(response, "text", "") or "").strip()
        usage = extract_usage(response)
        parsed = _parse_phenomenon_response(raw_text)
    except Exception as exc:
        print(f"[警告] 現象追蹤失敗：{exc}")
        _save_pending_queue(pending_path, pending_queue, now_iso)
        return {
            "status": "error",
            "error": str(exc),
            "keyword_used": (active_pending["keywords"][0] if active_pending else ""),
            "recorded": False,
            "phenomenon_id": "",
            "phenomena_file": store_path.as_posix(),
            "pending_file": pending_path.as_posix(),
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
        }

    recorded = False
    phenomenon_id = ""
    status = "not_confirmed"

    if parsed["confirmed"] and parsed["phenomenon_title"]:
        phenomenon_id = _upsert_phenomenon(
            existing_items=existing_items,
            parsed=parsed,
            default_category=default_category,
            default_tag=default_tag,
            source_fps=source_fps,
            now_dt=base_dt,
        )
        _save_phenomena_store(store_path, existing_items[:100], now_iso)
        recorded = True
        status = "ok"
        # 已證實成案或延續，移除剛驗證成功的 pending 項目
        if active_pending:
            pending_queue = [p for p in pending_queue if p.get("id") != active_pending.get("id")]
    else:
        # 尚未證明：若模型給出 pending_keywords，留存等下次觸發再抓搜尋驗證
        if active_pending:
            active_pending["attempts"] += 1
            if active_pending["attempts"] >= 3 and not parsed["pending_keywords"]:
                pending_queue = [p for p in pending_queue if p.get("id") != active_pending.get("id")]
            elif parsed["pending_keywords"]:
                active_pending["keywords"] = parsed["pending_keywords"]
                active_pending["reason"] = parsed["pending_reason"] or active_pending["reason"]

        if parsed["pending_keywords"]:
            dup_existing = next(
                (p for p in pending_queue if p.get("keywords") == parsed["pending_keywords"]),
                None,
            )
            if dup_existing is None:
                pending_queue.append({
                    "id": f"pend_{base_dt.strftime('%Y%m%d_%H%M%S')}_{len(pending_queue) + 1}",
                    "keywords": parsed["pending_keywords"],
                    "reason": parsed["pending_reason"],
                    "horizon_hint": parsed["horizon"],
                    "category": default_category,
                    "tag": default_tag,
                    "created_at": now_iso,
                    "attempts": 0,
                })

    _save_pending_queue(pending_path, pending_queue, now_iso)

    used_kw = ""
    if parsed["pending_keywords"]:
        used_kw = parsed["pending_keywords"][0]
    elif active_pending:
        used_kw = active_pending["keywords"][0]
    elif compressed_titles:
        used_kw = compressed_titles[0]["title"][:20]

    return {
        "status": status,
        "prompt_source": prompt_source,
        "title_count": len(compressed_titles),
        "keyword_used": used_kw,
        "pending_count": len(pending_queue),
        "recorded": recorded,
        "phenomenon_id": phenomenon_id,
        "phenomena_file": store_path.as_posix(),
        "pending_file": pending_path.as_posix(),
        "usage": usage,
    }