"""
24 小時新聞摘要懶人包自動化產出管線。

架構與規格：
1. 動態取得台北當日日期（YYYY年MM月DD日）。
2. 發送 3 組固定 Bing 關鍵字搜尋請求，並嚴格依據發布時間過濾掉非當日報導。
3. 雙 Gemma 模型交替搜尋與總結（最多兩輪）：
   - 第 1 棒（Gemma A）：評估今日新聞廣度；充足則直接輸出終稿；不足則產出階段性上下文與新關鍵字。
   - 第 2 棒（Gemma B，僅在需要補強時觸發）：依新關鍵字重搜並過濾當日新聞，結合第 1 棒上下文強制收斂終稿。
4. 儲存與持久化：
   - 依 `STORAGE_MODE` 寫入 Firebase Cloud Firestore 之 `system_status/main`（`ai_summary_24h` 欄位），或於 `git_branches` 模式寫入 `<docs_dir>/system_status.json`。
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import email.utils
import json
from pathlib import Path
import re
import sys
from typing import Any
from zoneinfo import ZoneInfo

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[2]
for _p in (str(SCRIPTS_DIR), str(REPO_ROOT)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

TAIPEI_TZ = ZoneInfo("Asia/Taipei")
DEFAULT_GEMMA_MODELS: tuple[str, ...] = ("gemma-4-26b-a4b-it", "gemma-4-31b-it")

_DEFAULT_ROUND1_PROMPT_PATH = REPO_ROOT / "prompts" / "summary_round1.md"
_DEFAULT_ROUND2_PROMPT_PATH = REPO_ROOT / "prompts" / "summary_round2.md"
_DEFAULT_INCREMENTAL_PROMPT_PATH = REPO_ROOT / "prompts" / "summary_incremental.md"

ROUND1_PROMPT_PATH = _DEFAULT_ROUND1_PROMPT_PATH
ROUND2_PROMPT_PATH = _DEFAULT_ROUND2_PROMPT_PATH
INCREMENTAL_PROMPT_PATH = _DEFAULT_INCREMENTAL_PROMPT_PATH


def _resolve_summary_prompt_path(role: str, current_path: Path, default_path: Path) -> Path:
    if current_path != default_path:
        return current_path
    try:
        from tools.tool_config import get_prompt_file
        rel = get_prompt_file(role)
        p = Path(rel)
        return p if p.is_absolute() else (REPO_ROOT / p)
    except Exception:
        return current_path


def _get_tz() -> ZoneInfo:
    try:
        from tools.tool_config import get_timezone
        return get_timezone()
    except Exception:
        return TAIPEI_TZ


def _now_taipei() -> datetime:
    try:
        from tools.tool_ai import now_taipei
        return now_taipei()
    except Exception:
        return datetime.now(_get_tz())


def format_taipei_date_label(dt: datetime) -> str:
    """產出如 '2026年12月17日' 之標準站點當日標籤。"""
    local = dt.astimezone(_get_tz())
    return f"{local.year}年{local.month:02d}月{local.day:02d}日"


def parse_rfc822_datetime(raw_str: str) -> datetime | None:
    """解析 RFC-822 / GMT / ISO / 常見時戳字串為具時區之 datetime 物件。"""
    s = str(raw_str or "").strip()
    if not s:
        return None
    try:
        dt = email.utils.parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        pass
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        pass
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y/%m/%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            dt = datetime.strptime(s, fmt)
            return dt.replace(tzinfo=_get_tz())
        except Exception:
            continue
    return None


def clean_html_text(raw: str) -> str:
    """清理 HTML 標籤與實體字元。"""
    s = re.sub(r"<[^>]*>", " ", str(raw or ""))
    s = (
        s.replace("&quot;", '"')
        .replace("&apos;", "'")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
    )
    return re.sub(r"\s+", " ", s).strip()


def filter_same_day_news(
    items: list[dict[str, Any]],
    target_dt: datetime,
) -> list[dict[str, Any]]:
    """
    嚴格過濾新聞清單：僅保留發布時間符合台北當日日期之有效報導。
    """
    target_date = target_dt.astimezone(_get_tz()).date()
    valid_items: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    for item in items:
        if not isinstance(item, dict):
            continue
        link = str(item.get("link") or item.get("url") or "").strip()
        clean_link = link.rstrip("/").lower()
        if clean_link and clean_link in seen_urls:
            continue

        raw_pub = str(item.get("pubDate") or item.get("published_at") or "").strip()
        pub_dt = parse_rfc822_datetime(raw_pub)
        if pub_dt is None:
            continue

        pub_taipei = pub_dt.astimezone(_get_tz())
        if pub_taipei.date() != target_date:
            continue

        if clean_link:
            seen_urls.add(clean_link)
        title = clean_html_text(str(item.get("title") or ""))
        desc = clean_html_text(
            str(item.get("snippet") or item.get("description") or item.get("summary") or "")
        )
        source = str(item.get("source") or item.get("publisher") or "").strip()

        try:
            from tools.tool_config import get_prompt_profile
            _is_tw = get_prompt_profile() == "taiwan"
        except Exception:
            _is_tw = True

        valid_items.append({
            "title": title,
            "url": link,
            "source": source or ("新聞媒體" if _is_tw else "News Media"),
            "pub_date_taipei": pub_taipei.strftime("%Y-%m-%d %H:%M"),
            "description": desc,
        })

    return valid_items


def format_news_items_for_prompt(items: list[dict[str, Any]], max_items: int = 35) -> str:
    """將已過濾為同日的新聞項目格式化為精簡純文字清單（省去重複日期與媒體名）。"""
    try:
        from tools.tool_config import get_prompt_profile
        _is_tw = get_prompt_profile() == "taiwan"
    except Exception:
        _is_tw = True
    if not items:
        return "（無新報導）" if _is_tw else "(No new reports)"
    lines = []
    for idx, it in enumerate(items[:max_items], 1):
        title = str(it.get("title") or ("無標題" if _is_tw else "Untitled")).strip()
        desc = str(it.get("description") or "").strip()
        raw_pub = str(it.get("pub_date_taipei") or "").strip()
        hm = raw_pub[-5:] if len(raw_pub) >= 5 and ":" in raw_pub[-5:] else ""
        head = f"{idx}. {title}" + (f" ({hm})" if hm else "")
        if desc and desc != title:
            lines.append(f"{head}｜{desc[:140]}")
        else:
            lines.append(head)
    return "\n".join(lines)


def _load_existing_summary(docs_dir: str, target_dt: datetime, *, dry_run: bool = False) -> dict[str, Any] | None:
    """讀取同日既有 `ai_summary_24h`，供增量繼承微調使用。"""
    target_date = target_dt.astimezone(_get_tz()).date()
    status_obj: dict[str, Any] = {}
    if not dry_run:
        try:
            from tools.tool_firestore import get_firestore_client, get_storage_mode, is_firestore_configured
            if get_storage_mode() == "firestore" or is_firestore_configured(require_write=True):
                doc = get_firestore_client(require_write=False).get_document("system_status", "main")
                if isinstance(doc, dict):
                    status_obj = doc
        except Exception:
            status_obj = {}
    if not status_obj:
        from tools.tool_storage import load_json_dict, resolve_path
        status_path = resolve_path(f"{docs_dir.rstrip('/')}/system_status.json")
        loaded = load_json_dict(status_path)
        if isinstance(loaded, dict):
            status_obj = loaded

    prev = status_obj.get("ai_summary_24h")
    if not isinstance(prev, dict) or not prev:
        return None
    if not prev.get("lead_summary") and not prev.get("highlights"):
        return None
    raw_ts = str(prev.get("updated_at") or "").strip()
    if not raw_ts:
        return None
    try:
        tz = _get_tz()
        ts_dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
        ts_dt = ts_dt.replace(tzinfo=tz) if ts_dt.tzinfo is None else ts_dt.astimezone(tz)
    except ValueError:
        return None
    if ts_dt.date() != target_date:
        return None
    return prev


def _load_local_same_day_news(
    docs_dir: str,
    target_dt: datetime,
    *,
    since_iso: str = "",
    max_items: int = 20,
) -> list[dict[str, Any]]:
    """自當日已去情緒化的 `editions/YY/MM/DD/latest.json` 抽出精簡條目（可指定只取 `since_iso` 之後的新進展）。"""
    from tools.tool_storage import load_json_dict, resolve_path

    tz = _get_tz()
    yymmdd = target_dt.astimezone(tz).strftime("%y/%m/%d")
    day_path = resolve_path(f"{docs_dir.rstrip('/')}/editions/{yymmdd}/latest.json")
    payload = load_json_dict(day_path)
    if not isinstance(payload, dict):
        return []

    raw_items: list[dict[str, Any]] = []
    for key in ("editions", "digests", "articles"):
        arr = payload.get(key)
        if isinstance(arr, list):
            raw_items.extend(x for x in arr if isinstance(x, dict))
    if not raw_items:
        return []

    since_dt: datetime | None = None
    if since_iso:
        try:
            since_dt = datetime.fromisoformat(since_iso.replace("Z", "+00:00"))
            since_dt = since_dt.replace(tzinfo=tz) if since_dt.tzinfo is None else since_dt.astimezone(tz)
        except ValueError:
            since_dt = None

    items: list[dict[str, Any]] = []
    seen_titles: set[str] = set()
    for art in raw_items:
        title = str(art.get("title") or "").strip()
        if not title or title in seen_titles:
            continue
        raw_ts = str(art.get("updated_at") or art.get("published_at") or "").strip()
        hm = ""
        if raw_ts:
            try:
                art_dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
                art_dt = art_dt.replace(tzinfo=tz) if art_dt.tzinfo is None else art_dt.astimezone(tz)
                if since_dt is not None and art_dt <= since_dt:
                    continue
                hm = art_dt.strftime("%H:%M")
            except ValueError:
                pass
        seen_titles.add(title)
        desc = clean_html_text(str(art.get("digest") or art.get("background") or ""))
        items.append({
            "title": title,
            "url": "",
            "source": "",
            "pub_date_taipei": hm,
            "description": desc[:140],
        })
        if len(items) >= max_items:
            break
    return items


def fetch_bing_news_queries(
    queries: list[str],
    target_dt: datetime,
    *,
    allow_google_fallback: bool = True,
) -> list[dict[str, Any]]:
    """針對一組關鍵字向 Bing News RSS 發送搜尋請求並集中執行嚴格同日篩選。"""
    from tools.tool_web import search_bing_news_rss, search_google_news_rss

    raw_collected: list[dict[str, Any]] = []
    for q in queries:
        clean_q = str(q or "").strip()
        if not clean_q:
            continue
        try:
            feed_items = search_bing_news_rss(clean_q, per_keyword_limit=15, timeout_sec=8.0)
            print(f"  - Bing RSS [{clean_q}] 取得 {len(feed_items)} 筆原始結果")
            raw_collected.extend(feed_items)
        except Exception as exc:
            print(f"[警告] Bing 搜尋失敗 [{clean_q}]：{exc}")

    filtered = filter_same_day_news(raw_collected, target_dt)
    if not filtered and allow_google_fallback:
        print("[提示] Bing RSS 未取得當日有效條目，啟動 Google News RSS 補檢...")
        g_collected: list[dict[str, Any]] = []
        for q in queries[:3]:
            clean_q = str(q or "").strip()
            if not clean_q:
                continue
            try:
                g_items = search_google_news_rss(clean_q, per_keyword_limit=15, timeout_sec=8.0)
                print(f"  - Google RSS [{clean_q}] 取得 {len(g_items)} 筆原始結果")
                g_collected.extend(g_items)
            except Exception as exc:
                print(f"[警告] Google RSS 補檢失敗 [{clean_q}]：{exc}")
        filtered = filter_same_day_news(g_collected, target_dt)

    return filtered


def _add_usage_dict(acc: dict[str, int] | None, usage: dict[str, int] | None) -> None:
    if acc is None or not isinstance(usage, dict):
        return
    for key in ("prompt_tokens", "candidates_tokens", "thoughts_tokens", "total_tokens"):
        val = int(usage.get(key) or 0)
        if val > 0:
            acc[key] = int(acc.get(key) or 0) + val


def _call_summary_model(
    client: Any,
    model_chain: list[str],
    prompt_text: str,
    *,
    usage_acc: dict[str, int] | None = None,
) -> dict[str, Any] | None:
    """呼叫 Gemma / Gemini 模型鏈並安全解析 JSON 結果，並累計 Token 用量。"""
    from tools.tool_ai import (
        build_json_generation_config,
        call_with_fallback_chain,
        extract_usage,
        parse_json_dict,
    )

    gen_config = build_json_generation_config(
        temperature=0.2,
        thinking_level="MINIMAL",
        max_output_tokens=3072,
    )
    response, used_model = call_with_fallback_chain(
        client=client,
        model_chain=model_chain,
        prompt=prompt_text,
        config=gen_config,
        max_retries=2,
        primary_max_retries=0,
    )
    _add_usage_dict(usage_acc, extract_usage(response))
    print(f"  -> 實際採納模型：{used_model}")
    raw_text = (getattr(response, "text", "") or "").strip()
    if not raw_text:
        print("[警告] 模型回傳空白內容。")
        return None
    try:
        return parse_json_dict(raw_text, extract_brace_fallback=True)
    except Exception as exc:
        print(f"[警告] 模型輸出 JSON 解析失敗（{exc}），前段內容：{raw_text[:200]}")
        return None


def run_summary_round1(
    client: Any,
    news_items: list[dict[str, Any]],
    date_label: str,
    model_name: str,
    *,
    usage_acc: dict[str, int] | None = None,
) -> dict[str, Any] | None:
    """執行第一棒：Gemma Model A 評估充足度或產出終稿。"""
    prompt_path = _resolve_summary_prompt_path("summary_round1", ROUND1_PROMPT_PATH, _DEFAULT_ROUND1_PROMPT_PATH)
    if not prompt_path.is_file():
        raise FileNotFoundError(f"找不到第一棒提示詞文件：{prompt_path}")

    from tools.tool_config import render_prompt_template

    prompt_template = render_prompt_template(prompt_path.read_text(encoding="utf-8"))
    formatted_news = format_news_items_for_prompt(news_items, max_items=40)
    prompt_text = (
        prompt_template.replace("{{CURRENT_DATE_TAIPEI}}", date_label)
        .replace("{{CURRENT_DATE_LOCAL}}", date_label)
        .replace("{{NEWS_INPUT}}", formatted_news)
    )

    chain = [model_name] + [m for m in DEFAULT_GEMMA_MODELS if m != model_name]
    return _call_summary_model(client, chain, prompt_text, usage_acc=usage_acc)


def run_summary_round2(
    client: Any,
    interim_context: str,
    round2_news_items: list[dict[str, Any]],
    date_label: str,
    model_name: str,
    *,
    usage_acc: dict[str, int] | None = None,
) -> dict[str, Any] | None:
    """執行第二棒：Gemma Model B 結合上下文與補搜結果強制收斂終稿。"""
    prompt_path = _resolve_summary_prompt_path("summary_round2", ROUND2_PROMPT_PATH, _DEFAULT_ROUND2_PROMPT_PATH)
    if not prompt_path.is_file():
        raise FileNotFoundError(f"找不到第二棒提示詞文件：{prompt_path}")

    from tools.tool_config import render_prompt_template

    prompt_template = render_prompt_template(prompt_path.read_text(encoding="utf-8"))
    formatted_news = format_news_items_for_prompt(round2_news_items, max_items=30)
    try:
        from tools.tool_config import get_prompt_profile
        no_ctx_label = "(No prior round context)" if get_prompt_profile() != "taiwan" else "（無第一輪上下文）"
    except Exception:
        no_ctx_label = "（無第一輪上下文）"
    prompt_text = (
        prompt_template.replace("{{CURRENT_DATE_TAIPEI}}", date_label)
        .replace("{{CURRENT_DATE_LOCAL}}", date_label)
        .replace("{{INTERIM_CONTEXT}}", interim_context.strip() or no_ctx_label)
        .replace("{{ROUND2_NEWS_INPUT}}", formatted_news)
    )

    chain = [model_name] + [m for m in DEFAULT_GEMMA_MODELS if m != model_name]
    return _call_summary_model(client, chain, prompt_text, usage_acc=usage_acc)


def run_summary_incremental(
    client: Any,
    prev_summary: dict[str, Any],
    new_news_items: list[dict[str, Any]],
    date_label: str,
    model_name: str,
    *,
    usage_acc: dict[str, int] | None = None,
) -> dict[str, Any] | None:
    """執行增量微調：繼承同日前次摘要重點，僅針對新增條目決定維持或局部更新。"""
    prompt_path = _resolve_summary_prompt_path("summary_incremental", INCREMENTAL_PROMPT_PATH, _DEFAULT_INCREMENTAL_PROMPT_PATH)
    if not prompt_path.is_file():
        raise FileNotFoundError(f"找不到增量摘要提示詞文件：{prompt_path}")

    from tools.tool_config import render_prompt_template

    compact_prev = {
        "lead": str(prev_summary.get("lead_summary") or "").strip()[:220],
        "highlights": [
            {"c": str(h.get("category") or "").strip(), "t": str(h.get("text") or "").strip()[:80]}
            for h in (prev_summary.get("highlights") or [])[:5]
            if isinstance(h, dict) and str(h.get("text") or "").strip()
        ],
        "sections": [
            {
                "c": str(s.get("category") or "").strip(),
                "h": str(s.get("headline") or "").strip()[:40],
                "s": str(s.get("summary") or "").strip()[:120],
            }
            for s in (prev_summary.get("full_sections") or [])[:4]
            if isinstance(s, dict) and (s.get("headline") or s.get("summary"))
        ],
    }
    prompt_template = render_prompt_template(prompt_path.read_text(encoding="utf-8"))
    prompt_text = (
        prompt_template.replace("{{CURRENT_DATE_TAIPEI}}", date_label)
        .replace("{{CURRENT_DATE_LOCAL}}", date_label)
        .replace("{{PREV_SUMMARY}}", json.dumps(compact_prev, ensure_ascii=False, separators=(",", ":")))
        .replace("{{NEW_NEWS_INPUT}}", format_news_items_for_prompt(new_news_items, max_items=20))
    )
    chain = [model_name] + [m for m in DEFAULT_GEMMA_MODELS if m != model_name]
    return _call_summary_model(client, chain, prompt_text, usage_acc=usage_acc)


def validate_and_normalize_summary(
    raw_summary: dict[str, Any] | None,
    date_label: str,
    now_dt: datetime,
) -> dict[str, Any] | None:
    """校驗並標準化新聞摘要結構，確保符合前端渲染合約。"""
    if not isinstance(raw_summary, dict):
        return None

    inner = raw_summary.get("summary") if isinstance(raw_summary.get("summary"), dict) else raw_summary

    lead = str(inner.get("lead_summary") or inner.get("lead") or "").strip()
    highlights_raw = inner.get("highlights") or []
    full_sections_raw = inner.get("full_sections") or []

    cleaned_highlights: list[dict[str, str]] = []
    if isinstance(highlights_raw, list):
        for h in highlights_raw:
            if not isinstance(h, dict):
                continue
            cat = str(h.get("category") or "焦點").strip()
            text = str(h.get("text") or h.get("summary") or "").strip()
            if text:
                cleaned_highlights.append({"category": cat, "text": text})

    cleaned_sections: list[dict[str, str]] = []
    if isinstance(full_sections_raw, list):
        for s in full_sections_raw:
            if not isinstance(s, dict):
                continue
            cat = str(s.get("category") or "綜合").strip()
            headline = str(s.get("headline") or s.get("title") or "").strip()
            summary = str(s.get("summary") or "").strip()
            if headline or summary:
                cleaned_sections.append({
                    "category": cat,
                    "headline": headline or "重點議題",
                    "summary": summary,
                })

    if not lead and not cleaned_highlights:
        return None

    now_iso = now_dt.astimezone(_get_tz()).isoformat(timespec="seconds")
    window_label = str(inner.get("window_label") or f"{date_label} 重點摘要").strip()

    return {
        "updated_at": now_iso,
        "window_label": window_label,
        "lead_summary": lead,
        "highlights": cleaned_highlights,
        "full_sections": cleaned_sections,
    }


def persist_summary_to_firestore(summary_obj: dict[str, Any]) -> bool:
    """
    將最新摘要寫入 Firebase Cloud Firestore 之固定狀態文件 `system_status/main` 下的 `ai_summary_24h` 欄位。
    絕不寫入 GitHub。
    """
    from tools.tool_firestore import get_firestore_client, is_firestore_configured

    if not is_firestore_configured(require_write=True):
        print("[警告] Firestore 寫入憑證未配置（缺少 FIREBASE_SERVICE_ACCOUNT_JSON 或專案設定），無法寫入 system_status/main。")
        return False

    client = get_firestore_client(require_write=True)
    now_iso = summary_obj.get("updated_at") or _now_taipei().isoformat(timespec="seconds")

    try:
        current_status = client.get_document("system_status", "main") or {}
    except Exception as exc:
        print(f"[提示] 讀取現有 system_status 失敗，將以全新文件建立：{exc}")
        current_status = {}

    current_status["ai_summary_24h"] = summary_obj
    current_status["updated_at"] = now_iso
    current_status.setdefault("edition_total_count", 0)

    client.upsert_documents("system_status", [("main", current_status)])
    client.set_sync_meta({"ai_summary_updated_at": now_iso}, updated_at=now_iso)
    print(f"[成功] 24 小時新聞摘要已寫入 Firestore system_status/main (時戳: {now_iso})，未寫回 GitHub。")
    return True


def persist_summary_to_local_status(summary_obj: dict[str, Any], docs_dir: str = "docs") -> bool:
    """
    將最新 24 小時摘要寫入本地 `<docs_dir>/system_status.json` 的 `ai_summary_24h` 欄位。
    供純 Git 三分支模式（`STORAGE_MODE=git_branches`）直接打包至 Pages 靜態站使用。
    """
    from tools.tool_storage import load_json_dict, resolve_path, write_json_file

    status_path = resolve_path(f"{docs_dir.rstrip('/')}/system_status.json")
    now_iso = summary_obj.get("updated_at") or _now_taipei().isoformat(timespec="seconds")
    current_status = load_json_dict(status_path)
    if not isinstance(current_status, dict):
        current_status = {}
    current_status["ai_summary_24h"] = summary_obj
    current_status["updated_at"] = now_iso
    current_status.setdefault("edition_total_count", 0)
    write_json_file(status_path, current_status)
    print(f"[成功] 24 小時新聞摘要已寫入 {status_path} (時戳: {now_iso})。")
    return True


def run_summary_24h_pipeline(
    dry_run: bool = False,
    output_path: Path | None = None,
    client: Any = None,
    target_dt: datetime | None = None,
    docs_dir: str = "docs",
    usage_out: dict[str, int] | None = None,
    prev_summary: dict[str, Any] | None = None,
    force_full: bool = False,
    use_incremental: bool = True,
) -> dict[str, Any] | None:
    """
    執行 24 小時新聞摘要自動產出全流程（同日已有前次摘要時自動採增量繼承微調，大幅節省 Tokens）。
    """
    if usage_out is not None:
        usage_out.setdefault("prompt_tokens", 0)
        usage_out.setdefault("candidates_tokens", 0)
        usage_out.setdefault("total_tokens", 0)
    run_dt = target_dt or _now_taipei()
    date_label = format_taipei_date_label(run_dt)
    from tools.tool_config import get_region_context, get_summary_24h_queries

    region_ctx = get_region_context()
    query_sets = get_summary_24h_queries(date_label)
    print(f"=== 開始執行 24 小時新聞摘要管線｜目標日期（{region_ctx['region_name']}）：{date_label} ===")

    try:
        from tools.tool_ai import GEMMA_SEMANTIC_MODELS
    except Exception:
        GEMMA_SEMANTIC_MODELS = DEFAULT_GEMMA_MODELS
    model_a = GEMMA_SEMANTIC_MODELS[0]
    model_b = GEMMA_SEMANTIC_MODELS[1] if len(GEMMA_SEMANTIC_MODELS) > 1 else GEMMA_SEMANTIC_MODELS[0]

    # ── 增量繼承模式：若同日已有有效前次摘要，僅取新增條目與 1-2 組精準搜尋做微調 ──
    inherited_summary = prev_summary if isinstance(prev_summary, dict) else (
        _load_existing_summary(docs_dir, run_dt, dry_run=dry_run) if (use_incremental and not force_full and not dry_run) else None
    )
    if use_incremental and not force_full and inherited_summary:
        since_iso = str(inherited_summary.get("updated_at") or "").strip()
        delta_items = _load_local_same_day_news(docs_dir, run_dt, since_iso=since_iso, max_items=15)
        inc_queries = query_sets["incremental"]
        bing_delta = fetch_bing_news_queries(inc_queries, run_dt, allow_google_fallback=False)
        seen_titles = {str(x.get("title") or "").strip() for x in delta_items if x.get("title")}
        for b_it in bing_delta:
            bt = str(b_it.get("title") or "").strip()
            if bt and bt not in seen_titles:
                seen_titles.add(bt)
                delta_items.append(b_it)
            if len(delta_items) >= 20:
                break

        if not delta_items:
            print("[增量摘要] 無新增報導，直接沿用同日前次摘要（0 tokens）。")
            return inherited_summary

        if client is None:
            from tools.tool_ai import create_genai_client, resolve_api_key
            api_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY", "GEMINI_KEY_WRITER")
            client = create_genai_client(api_key)

        print(f"[增量摘要] 繼承同日前次摘要，僅以 {len(delta_items)} 筆新增報導進行微調...")
        inc_res = run_summary_incremental(client, inherited_summary, delta_items, date_label, model_a, usage_acc=usage_out)
        if isinstance(inc_res, dict) and inc_res.get("unchanged") is True:
            print("[增量摘要] 模型判定今日焦點格局未變，沿用前次摘要。")
            return inherited_summary
        updated_summary = validate_and_normalize_summary(inc_res, date_label, run_dt)
        if not updated_summary:
            print("[增量摘要] 微調輸出無效，保守沿用前次摘要。")
            return inherited_summary
        if not dry_run:
            from tools.tool_firestore import get_storage_mode, is_firestore_configured
            if get_storage_mode() == "firestore" or is_firestore_configured(require_write=True):
                ok = persist_summary_to_firestore(updated_summary)
            else:
                ok = persist_summary_to_local_status(updated_summary, docs_dir=docs_dir)
            if not ok:
                print("[警告] 增量摘要寫入失敗，沿用前次摘要。")
                return inherited_summary
        return updated_summary

    local_items = _load_local_same_day_news(docs_dir, run_dt, max_items=20) if not dry_run else []
    round1_queries = query_sets["round1"]
    print(f"[第 1 輪] 向 Bing 搜尋 {len(round1_queries)} 組關鍵字並過濾非當日條目...")
    bing_items = fetch_bing_news_queries(round1_queries, run_dt, allow_google_fallback=(len(local_items) < 8))
    round1_items: list[dict[str, Any]] = list(local_items)
    seen_r1 = {str(x.get("title") or "").strip() for x in round1_items if x.get("title")}
    for b_it in bing_items:
        bt = str(b_it.get("title") or "").strip()
        if bt and bt not in seen_r1:
            seen_r1.add(bt)
            round1_items.append(b_it)
    print(f"[第 1 輪] 合併本地 {len(local_items)} 筆 + 檢索 {len(bing_items)} 筆 -> 共 {len(round1_items)} 篇今日有效報導。")

    if not round1_items:
        print(f"[警告] 第一輪未檢索到當日報導，改以{region_ctx['region_name']}焦點補充關鍵字重試...")
        fallback_queries = query_sets["fallback"]
        round1_items = fetch_bing_news_queries(fallback_queries, run_dt)
        print(f"[第 1 輪補充] 過濾後取得 {len(round1_items)} 篇當日有效報導。")

    if not round1_items:
        print("[錯誤] 今日無任何符合當日時間的檢索新聞，無法產出 24 小時摘要。")
        return None

    if client is None:
        from tools.tool_ai import create_genai_client, resolve_api_key
        api_key = resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY", "GEMINI_KEY_WRITER")
        client = create_genai_client(api_key)

    print(f"[第 1 棒] 呼叫 Gemma Model A ({model_a}) 進行今日新聞初審...")
    r1_result = run_summary_round1(client, round1_items, date_label, model_a, usage_acc=usage_out)

    final_summary_dict: dict[str, Any] | None = None

    if isinstance(r1_result, dict) and r1_result.get("status") == "complete":
        print("[第 1 棒] 判斷今日資訊已充足，一次到位產出終稿！")
        final_summary_dict = validate_and_normalize_summary(
            r1_result.get("summary") or r1_result,
            date_label,
            run_dt,
        )
    elif isinstance(r1_result, dict) and r1_result.get("status") == "need_more_info":
        interim = str(r1_result.get("interim_context") or "").strip()
        raw_queries = r1_result.get("new_queries") or []
        new_queries = [str(q).strip() for q in raw_queries if str(q).strip()][:3] if isinstance(raw_queries, list) else []
        print(f"[第 1 棒] 需補充延伸脈絡，產出 {len(new_queries)} 組新關鍵字：{new_queries}")

        if new_queries:
            print("[第 2 輪] 依新關鍵字向 Bing 發起補搜...")
            round2_items = fetch_bing_news_queries(new_queries, run_dt)
            print(f"[第 2 輪] 補搜取得 {len(round2_items)} 篇今日有效報導。")
        else:
            round2_items = []

        print(f"[第 2 棒] 呼叫 Gemma Model B ({model_b}) 結合上下文與補搜報導強制終審定稿...")
        r2_result = run_summary_round2(client, interim, round2_items, date_label, model_b, usage_acc=usage_out)
        final_summary_dict = validate_and_normalize_summary(r2_result, date_label, run_dt)
    else:
        final_summary_dict = validate_and_normalize_summary(r1_result, date_label, run_dt)

    if not final_summary_dict:
        print("[錯誤] 雙 Gemma 管線未能成功產出有效新聞摘要結構。")
        return None

    print(f"[完成] 成功產出 24 小時新聞摘要：{final_summary_dict.get('window_label')}")
    print(
        f"導讀長度：{len(final_summary_dict.get('lead_summary', ''))} 字｜"
        f"焦點要點：{len(final_summary_dict.get('highlights', []))} 則｜"
        f"深度門類：{len(final_summary_dict.get('full_sections', []))} 篇"
    )

    if output_path:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(json.dumps(final_summary_dict, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[本地除錯] 已寫入測試檔案：{output_path}")

    if not dry_run:
        from tools.tool_firestore import get_storage_mode, is_firestore_configured

        if get_storage_mode() == "firestore" or is_firestore_configured(require_write=True):
            ok = persist_summary_to_firestore(final_summary_dict)
            if not ok:
                print("[錯誤] 寫入 Firestore 失敗，請檢查 Firebase 憑證設定。")
                return None
        else:
            ok = persist_summary_to_local_status(final_summary_dict, docs_dir=docs_dir)
            if not ok:
                print("[錯誤] 寫入本地 system_status.json 失敗。")
                return None
    else:
        print("[Dry Run] 略過寫入 24 小時摘要。")

    return final_summary_dict


def main() -> None:
    parser = argparse.ArgumentParser(description="24 小時新聞摘要懶人包自動化產出管線")
    parser.add_argument("--dry-run", action="store_true", help="僅執行搜尋與模型運算，不寫入儲存層")
    parser.add_argument("--output", type=str, default="", help="本地除錯輸出檔案路徑（不應納入 Git）")
    parser.add_argument("--docs-dir", type=str, default="docs", help="前端目錄（git_branches 模式寫入 system_status.json）")
    args = parser.parse_args()

    out_p = Path(args.output).resolve() if args.output else None
    res = run_summary_24h_pipeline(dry_run=args.dry_run, output_path=out_p, docs_dir=args.docs_dir)
    if res is None:
        sys.exit(1)


if __name__ == "__main__":
    main()
