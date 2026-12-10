from __future__ import annotations

from datetime import datetime
import html
import re
from typing import Any
from urllib.parse import quote_plus, urlparse
import xml.etree.ElementTree as ET

import requests
from google import genai
from google.genai import types

from gemini_core import (
    DEFAULT_EDITION_PROMPT_FILE,
    DEFAULT_WRITER_MODEL,
    call_with_503_retry,
    extract_usage,
    load_prompt_text,
    normalize_url,
    now_taipei,
    parse_json_object,
    resolve_api_key,
)

_HTTP_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
}

_NOISE_LINE_PATTERNS = re.compile(
    r"(?:延伸閱讀|相關新聞|更多新聞|點擊訂閱|加入會員|下載APP|看更多|▲|▼|圖／|記者.+報導|編輯／)"
)


def _extract_domain(url: str) -> str:
    try:
        host = urlparse(url).netloc.lower()
        return host.removeprefix("www.")
    except Exception:
        return ""


def _resolve_redirect_url(url: str, timeout: int = 8) -> str:
    if "news.google.com" not in url:
        return url
    try:
        resp = requests.head(url, headers=_HTTP_HEADERS, allow_redirects=True, timeout=timeout)
        if resp.url and "news.google.com" not in resp.url:
            return resp.url
    except Exception:
        pass
    return url


def _fetch_article_paragraphs(url: str, timeout: int = 10) -> tuple[str, list[str]]:
    """抓取網頁正文並切分為乾淨的完整段落（不硬切字元）。"""
    resolved = _resolve_redirect_url(url, timeout=timeout)
    try:
        resp = requests.get(resolved, headers=_HTTP_HEADERS, timeout=timeout)
        resp.raise_for_status()
        final_url = resp.url or resolved
        raw_html = resp.text
    except Exception:
        return resolved, []

    cleaned_html = re.sub(
        r"<(script|style|nav|header|footer|aside|form|noscript|iframe)[^>]*>.*?</\1>",
        " ",
        raw_html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    p_blocks = re.findall(r"<p\b[^>]*>(.*?)</p>", cleaned_html, flags=re.IGNORECASE | re.DOTALL)
    paragraphs: list[str] = []
    for block in p_blocks:
        txt = re.sub(r"<[^>]+>", " ", html.unescape(block))
        txt = " ".join(txt.split()).strip()
        if len(txt) < 28:
            continue
        if _NOISE_LINE_PATTERNS.search(txt) and len(txt) < 55:
            continue
        paragraphs.append(txt)
    return final_url, paragraphs


def search_multi_source_articles(
    keywords: list[str],
    exclude_urls: set[str],
    exclude_domains: set[str],
    target_sources: int = 3,
    timeout: int = 10,
) -> list[dict[str, Any]]:
    """依第一階段關鍵詞搜尋 Google News RSS，挑選出 2~3 篇不同媒體來源報導並抓段落。"""
    collected: list[dict[str, Any]] = []
    seen_urls = set(exclude_urls)
    seen_domains = set(exclude_domains)

    for kw in keywords[:3]:
        if len(collected) >= target_sources:
            break
        q = quote_plus(kw)
        rss_url = f"https://news.google.com/rss/search?q={q}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"
        try:
            resp = requests.get(rss_url, headers=_HTTP_HEADERS, timeout=timeout)
            resp.raise_for_status()
            root = ET.fromstring(resp.content)
        except Exception:
            continue

        for item in root.findall(".//item")[:12]:
            if len(collected) >= target_sources:
                break
            title = " ".join((item.findtext("title") or "").split()).strip()
            link = " ".join((item.findtext("link") or "").split()).strip()
            source_elem = item.find("source")
            source_name = (source_elem.text if source_elem is not None else "") or "新聞來源"
            pub_date = (item.findtext("pubDate") or "").strip()
            if not title or not link:
                continue

            final_url, paragraphs = _fetch_article_paragraphs(link, timeout=timeout)
            norm_u = normalize_url(final_url)
            domain = _extract_domain(final_url) or source_name.strip().lower()
            if not norm_u or norm_u in seen_urls or domain in seen_domains:
                continue

            seen_urls.add(norm_u)
            seen_domains.add(domain)
            collected.append({
                "source": source_name.strip(),
                "title": title,
                "url": final_url,
                "published_at": pub_date,
                "paragraphs": paragraphs,
            })

    return collected


def _paragraph_bigrams(text: str) -> set[str]:
    clean = re.sub(r"[^\w\u4e00-\u9fff]+", "", text.lower())
    if len(clean) < 2:
        return {clean} if clean else set()
    return {clean[i : i + 2] for i in range(len(clean) - 1)}


def _select_deduped_paragraphs(
    sources_with_paras: list[dict[str, Any]],
    char_budget: int = 2600,
) -> list[dict[str, Any]]:
    """
    對多源段落做語意詞塊去重，並依完整段落挑選至字數預算上限（絕不硬切字元）。
    """
    accepted_sets: list[set[str]] = []
    selected_by_source: list[dict[str, Any]] = []
    used_chars = 0

    for src in sources_with_paras:
        kept_paras: list[str] = []
        for para in src.get("paragraphs") or []:
            grams = _paragraph_bigrams(para)
            if not grams:
                continue
            is_dup = False
            for prev in accepted_sets:
                overlap = len(grams & prev) / min(len(grams), len(prev))
                if overlap >= 0.65:
                    is_dup = True
                    break
            if is_dup:
                continue
            if used_chars + len(para) > char_budget and used_chars > 0:
                continue
            accepted_sets.append(grams)
            kept_paras.append(para)
            used_chars += len(para)

        selected_by_source.append({
            "source": src["source"],
            "title": src["title"],
            "url": src["url"],
            "published_at": src.get("published_at", ""),
            "paragraphs": kept_paras,
        })

    return selected_by_source


def _preprocess_edition_materials(event: dict[str, Any]) -> tuple[str, list[dict[str, str]]]:
    """Python 預處理：抓主來源正文 ＋ 搜尋 2~3 篇不同源 ＋ 段落去重與完整段落控字數。"""
    primary = event.get("primary") or {}
    primary_url = str(primary.get("url") or "").strip()
    keywords = list(event.get("search_keywords") or [])
    if not keywords:
        fp_clean = re.sub(r"^\d{4}_", "", str(event.get("fp") or "")).replace("_", " ").strip()
        if fp_clean:
            keywords = [fp_clean]

    raw_sources: list[dict[str, Any]] = []
    exclude_urls: set[str] = set()
    exclude_domains: set[str] = set()

    if primary_url:
        resolved_p_url, p_paras = _fetch_article_paragraphs(primary_url)
        if not p_paras and primary.get("summary"):
            p_paras = [str(primary["summary"]).strip()]
        raw_sources.append({
            "source": str(primary.get("source") or "主來源"),
            "title": str(primary.get("title") or event.get("title") or ""),
            "url": resolved_p_url,
            "published_at": str(primary.get("published_at") or ""),
            "paragraphs": p_paras,
        })
        if normalize_url(resolved_p_url):
            exclude_urls.add(normalize_url(resolved_p_url))
        if _extract_domain(resolved_p_url):
            exclude_domains.add(_extract_domain(resolved_p_url))

    extra_sources = search_multi_source_articles(
        keywords=keywords,
        exclude_urls=exclude_urls,
        exclude_domains=exclude_domains,
        target_sources=3,
    )
    raw_sources.extend(extra_sources)

    deduped_sources = _select_deduped_paragraphs(raw_sources, char_budget=2600)

    context_blocks: list[str] = []
    valid_refs: list[dict[str, str]] = []
    for idx, src in enumerate(deduped_sources, start=1):
        valid_refs.append({
            "source": src["source"],
            "title": src["title"],
            "url": src["url"],
            "published_at": src.get("published_at", ""),
        })
        body = "\n".join(src["paragraphs"]) if src["paragraphs"] else "(僅取得標題與基本資訊)"
        context_blocks.append(
            f"[來源 {idx}｜{src['source']}] {src['title']}\n網址：{src['url']}\n{body}"
        )

    return "\n\n---\n\n".join(context_blocks), valid_refs


def _is_flagged_advertorial(parsed: dict[str, Any]) -> bool:
    for key in ("is_advertorial", "skip_advertorial", "rejected_advertorial"):
        val = parsed.get(key)
        if isinstance(val, bool) and val:
            return True
        if isinstance(val, str) and val.strip().lower() in {"true", "1", "yes"}:
            return True
    return False


def run_stage2_neutralize_event(
    client: genai.Client,
    event: dict[str, Any],
    edition_prompt_tpl: str,
    model: str = DEFAULT_WRITER_MODEL,
    max_retries: int = 3,
    ref_dt: datetime | None = None,
) -> dict[str, Any]:
    fp = str(event.get("fp") or "unknown_fp")
    current_time = (ref_dt or now_taipei()).strftime("%Y-%m-%d %H:%M:%S %z")
    digest_hint = str(event.get("digest") or "").strip()

    source_ctx, searched_refs = _preprocess_edition_materials(event)
    prompt = (
        edition_prompt_tpl.replace("{fingerprint}", fp).replace("{current_time}", current_time)
        + f"\n\nStage 1 Digest:\n{digest_hint}"
        + f"\n\nPreprocessed Multi-Source Context:\n{source_ctx}"
    )
    cfg = types.GenerateContentConfig(
        temperature=0.2,
        response_mime_type="application/json",
    )

    try:
        resp = call_with_503_retry(client, model, prompt, cfg, max_retries)
        parsed = parse_json_object(getattr(resp, "text", "") or "")
        if not isinstance(parsed, dict):
            raise ValueError("正刊模型回傳內容非 JSON 物件")
        if _is_flagged_advertorial(parsed):
            return {
                "fp": fp,
                "content_type": "edition",
                "status": "skipped_advertorial",
                "article": None,
                "usage": extract_usage(resp),
                "primary": event.get("primary"),
                "supplemental_refs": searched_refs,
                "related_coverage": event.get("supplemental_refs") or [],
            }
        return {
            "fp": fp,
            "content_type": "edition",
            "status": "ok",
            "article": parsed,
            "usage": extract_usage(resp),
            "primary": event.get("primary"),
            "supplemental_refs": searched_refs,
            "related_coverage": event.get("supplemental_refs") or [],
        }
    except Exception as exc:
        return {
            "fp": fp,
            "content_type": "edition",
            "status": "error",
            "error": str(exc),
            "article": None,
            "usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            "primary": event.get("primary"),
            "supplemental_refs": searched_refs,
            "related_coverage": event.get("supplemental_refs") or [],
        }


def run_stage2_pipeline(
    events: list[dict[str, Any]],
    writer_model: str = DEFAULT_WRITER_MODEL,
    edition_prompt_file: str = DEFAULT_EDITION_PROMPT_FILE,
    max_retries: int = 3,
    max_editions_per_run: int = 3,
) -> dict[str, Any]:
    """僅針對第一階段標記 promote_to_edition=True 的事件（分散配額上限）撰寫正刊長文。"""
    promoted = [ev for ev in events if isinstance(ev, dict) and ev.get("promote_to_edition")]
    if max_editions_per_run > 0:
        promoted = promoted[:max_editions_per_run]

    edition_tpl, edition_src = load_prompt_text(edition_prompt_file)
    if not promoted:
        return {
            "phase": "stage2_edition_articles",
            "writer_model": writer_model,
            "edition_prompt_source": edition_src,
            "total_events": 0,
            "edition_ok_count": 0,
            "failed_count": 0,
            "skipped_advertorial_count": 0,
            "total_usage": {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0},
            "articles": [],
        }

    writer_key = resolve_api_key("GEMINI_KEY_WRITER", "GEMINI_API_KEY")
    client = genai.Client(api_key=writer_key)
    ref_dt = now_taipei()

    results: list[dict[str, Any]] = []
    total_usage = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    edition_ok = 0
    failed_count = 0
    ad_skipped_count = 0

    for ev in promoted:
        out = run_stage2_neutralize_event(
            client=client,
            event=ev,
            edition_prompt_tpl=edition_tpl,
            model=writer_model,
            max_retries=max_retries,
            ref_dt=ref_dt,
        )
        results.append(out)
        for k in total_usage:
            total_usage[k] += out["usage"].get(k, 0)
        st = out.get("status")
        if st == "ok":
            edition_ok += 1
        elif st == "skipped_advertorial":
            ad_skipped_count += 1
        else:
            failed_count += 1

    return {
        "phase": "stage2_edition_articles",
        "writer_model": writer_model,
        "edition_prompt_source": edition_src,
        "total_events": len(promoted),
        "edition_ok_count": edition_ok,
        "failed_count": failed_count,
        "skipped_advertorial_count": ad_skipped_count,
        "total_usage": total_usage,
        "articles": results,
    }