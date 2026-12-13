from __future__ import annotations

import argparse
from datetime import datetime
import json
from pathlib import Path
import re
import sys
from typing import Any
from urllib.parse import urlsplit, urlunsplit

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from article_writer import (
    persist_pipeline_log,
    persist_pipeline_outputs,
    persist_stage1_digest,
    sanitize_slot_name,
)
from dedup import is_lottery_or_promo_noise
from gemini_core import (
    DEFAULT_EDITION_PROMPT_FILE,
    DEFAULT_PHENOMENON_PROMPT_FILE,
    DEFAULT_SCOUT_MODEL,
    DEFAULT_SCOUT_PROMPT_FILE,
    DEFAULT_WRITER_MODEL,
    TAIPEI_TZ,
    collect_candidates,
    compact_text_for_ai,
    now_taipei,
    resolve_path,
)
from stage1_scout import run_stage1_scout
from stage2_neutralizer import run_stage2_pipeline
from topic_tracker import run_topic_tracker

_JUNK_TITLE_PATTERNS = (
    re.compile(r"(限時特賣|免運|折扣碼|團購|抽獎|點此領取|免費領|贈品|業配|贊助廣告)", re.IGNORECASE),
    re.compile(r"^(廣告|特企|快訊直播|影音)$"),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RSS 抓取、去重與離線 Gemini 摘要／正刊／議題追蹤管線")
    parser.add_argument("--dry-run", action="store_true", help="只做本地抓取與去重預覽，不呼叫 Gemini")
    parser.add_argument("--digest", action="store_true", help="僅執行第一階段即時摘要與正刊線索篩選")
    parser.add_argument("--neutralize", action="store_true", help="僅執行第二階段正刊長文生成")
    parser.add_argument("--full", action="store_true", help="完整執行摘要 ＋ 正刊長文 ＋ 議題追蹤")
    parser.add_argument("--skip-topic", action="store_true", help="略過議題追蹤")
    parser.add_argument("--force-topic", action="store_true", help="忽略每日一次限制，強制執行議題追蹤")
    parser.add_argument("--enable-fulltext", action="store_true", help="對搜尋連結啟用 trafilatura 正文擷取與壓縮")
    parser.add_argument("--slot", type=str, default="", help="執行批次標籤（留空自動以時間戳記命名）")
    parser.add_argument("--hours", type=int, default=4, help="時間窗（小時，預設 4）")
    parser.add_argument("--threshold", type=float, default=0.42, help="關聯建圖門檻")
    parser.add_argument("--max-integrate", type=int, default=3, help="第一階段最多處理幾個批次（0 為全數，預設 3）")
    parser.add_argument("--batch-size", type=int, default=20, help="第一階段每批候選筆數（預設 20）")
    parser.add_argument("--summary-max-chars", type=int, default=120, help="第一階段輸入摘要最大字元數")
    parser.add_argument("--max-editions", type=int, default=6, help="單輪最多生成的正刊長文篇數（分散配額，預設 6）")
    parser.add_argument("--model", type=str, default=DEFAULT_SCOUT_MODEL, help="第一階段與議題追蹤模型")
    parser.add_argument("--writer-model", type=str, default=DEFAULT_WRITER_MODEL, help="第二階段正刊模型")
    parser.add_argument("--prompt-file", type=str, default=DEFAULT_SCOUT_PROMPT_FILE, help="第一階段提示詞路徑")
    parser.add_argument("--edition-prompt-file", type=str, default=DEFAULT_EDITION_PROMPT_FILE, help="第二階段正刊提示詞路徑")
    parser.add_argument("--topic-prompt-file", type=str, default=DEFAULT_PHENOMENON_PROMPT_FILE, help="議題追蹤提示詞路徑")
    parser.add_argument("--max-retries", type=int, default=3, help="503 最大退避重試次數")
    parser.add_argument("--docs-dir", type=str, default="docs", help="前端目錄")
    parser.add_argument("--log-dir", type=str, default="output", help="運行診斷日誌目錄")
    parser.add_argument("--digest-output", type=str, default="output/digest_preview.json", help="第一階段暫存檔路徑")
    return parser.parse_args()


def _parse_iso_taipei(raw: Any) -> datetime | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return dt.astimezone(TAIPEI_TZ) if dt.tzinfo else dt.replace(tzinfo=TAIPEI_TZ)
    except ValueError:
        return None


def _normalize_url(raw_url: Any) -> str:
    text = str(raw_url or "").strip()
    if not text:
        return ""
    try:
        parts = urlsplit(text)
        scheme = (parts.scheme or "https").lower()
        netloc = (parts.netloc or "").lower()
        path = re.sub(r"/+$", "", parts.path or "")
        return urlunsplit((scheme, netloc, path, parts.query, ""))
    except Exception:
        return text


def _is_junk_candidate(item: dict[str, Any]) -> bool:
    title = " ".join(str(item.get("title") or "").split()).strip()
    summary = " ".join(str(item.get("summary") or item.get("rss_text") or "").split()).strip()
    if len(title) < 4 and len(summary) < 8:
        return True
    if is_lottery_or_promo_noise(title, summary):
        return True
    if title and any(p.search(title) for p in _JUNK_TITLE_PATTERNS):
        return True
    return False


def _preprocess_py_filter(collected: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(collected, dict):
        return collected
    seen_urls: set[str] = set()
    filtered_count = 0

    def _filter_list(raw_list: Any) -> list[Any]:
        nonlocal filtered_count
        if not isinstance(raw_list, list):
            return []
        out: list[Any] = []
        for entry in raw_list:
            if not isinstance(entry, dict):
                out.append(entry)
                continue
            norm_u = _normalize_url(entry.get("url") or entry.get("link"))
            if norm_u:
                if norm_u in seen_urls:
                    filtered_count += 1
                    continue
                seen_urls.add(norm_u)
            if _is_junk_candidate(entry):
                filtered_count += 1
                continue
            out.append(entry)
        return out

    updated = dict(collected)
    for key in ("candidates", "items", "articles", "news"):
        if key in updated and isinstance(updated[key], list):
            updated[key] = _filter_list(updated[key])

    stats = dict(updated.get("stats") or {}) if isinstance(updated.get("stats"), dict) else {}
    stats["pre_py_filtered"] = int(stats.get("pre_py_filtered") or 0) + filtered_count
    updated["stats"] = stats
    return updated


def _postprocess_py_routing(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    routed: list[dict[str, Any]] = []
    for ev in events:
        if not isinstance(ev, dict):
            continue
        item = dict(ev)
        primary = item.get("primary") if isinstance(item.get("primary"), dict) else {}
        dups = item.get("duplicates") if isinstance(item.get("duplicates"), list) else []
        related_links = item.get("related_links") if isinstance(item.get("related_links"), list) else []

        sources: list[str] = []
        source_links: list[dict[str, str]] = []
        seen_links: set[str] = set()

        def _add_ref(ref: dict[str, Any], is_primary: bool = False) -> None:
            src = " ".join(str(ref.get("source") or "").split()).strip()
            title = compact_text_for_ai(str(ref.get("title") or item.get("title") or ""), max_chars=90)
            url = str(ref.get("url") or ref.get("link") or "").strip()
            img = str(ref.get("image") or ref.get("image_url") or "").strip()
            if src and src not in sources:
                sources.append(src)
            dedup_key = url or f"{src}:{title}"
            if (url or title) and dedup_key not in seen_links:
                seen_links.add(dedup_key)
                role = "整合採納" if (is_primary or ref.get("role") == "整合採納") else "相關新聞"
                link_obj = {
                    "source": src,
                    "title": title,
                    "url": url,
                    "role": role,
                    "tag": role,
                }
                if img.startswith(("http://", "https://")):
                    link_obj["image"] = img
                source_links.append(link_obj)

        if primary:
            _add_ref(primary, is_primary=True)
        for d in dups:
            if isinstance(d, dict):
                _add_ref(d, is_primary=False)
        for rl in related_links:
            if isinstance(rl, dict):
                _add_ref(rl, is_primary=False)

        ev_url = str(item.get("url") or "").strip()
        if ev_url:
            _add_ref(
                {"source": item.get("source") or "", "title": item.get("title") or "", "url": ev_url, "image": item.get("image") or ""},
                is_primary=not bool(primary),
            )

        if not str(item.get("image") or "").strip():
            first_img = next((sl.get("image") for sl in source_links if sl.get("image")), "")
            if first_img:
                item["image"] = first_img

        item["sources"] = sources
        item["source_links"] = source_links

        dup_count = len([d for d in dups if isinstance(d, dict)])
        event_action = str(item.get("event_action") or "new").strip().lower()
        promoted = bool(item.get("to_edition", item.get("promote_to_edition")))
        has_public_value = bool(item.get("has_public_value", True))

        if event_action == "append_update":
            item["to_digest"] = False
            item["to_edition"] = True
            item["promote_to_edition"] = True
        else:
            if "to_digest" not in item:
                item["to_digest"] = True
            if "to_edition" not in item:
                item["to_edition"] = promoted
        if "is_topic_candidate" not in item:
            item["is_topic_candidate"] = has_public_value and (promoted or dup_count >= 1 or len(sources) >= 2)

        weight = (1.0 + dup_count * 1.0 + (2.0 if promoted else 0.0)) if has_public_value else 0.1
        item["candidate_weight"] = round(weight, 2)
        routed.append(item)

    return routed


def main() -> None:
    args = parse_args()
    run_dt = now_taipei()
    run_label = sanitize_slot_name(args.slot or run_dt.strftime("run_%H%M"))
    articles_dir = (Path(args.docs_dir) / "articles").as_posix()
    topics_file = (Path(args.docs_dir) / "topics.json").as_posix()
    pool_file = (Path(args.log_dir) / "topic_candidate_pool.json").as_posix()

    run_stage1 = args.digest or args.full
    run_stage2 = args.neutralize or args.full

    collected: dict[str, Any] | None = None
    if args.dry_run or (not run_stage1 and not run_stage2) or run_stage1:
        raw_collected = collect_candidates(
            hours=args.hours,
            threshold=args.threshold,
            articles_dir=articles_dir,
        )
        collected = _preprocess_py_filter(raw_collected)

    if args.dry_run or (not run_stage1 and not run_stage2):
        log_file = persist_pipeline_log(
            run_dt=run_dt,
            slot=run_label,
            mode_label="dry-run",
            collected=collected,
            stage1_report=None,
            stage2_report=None,
            phenomenon_report=None,
            log_dir=args.log_dir,
        )
        print(f"=== 本地預覽完成（未呼叫 Gemini）｜日誌：{log_file} ===")
        return

    stage1_report: dict[str, Any] | None = None
    events_for_downstream: list[dict[str, Any]] = []

    if run_stage1:
        stage1_report = run_stage1_scout(
            collected=collected,
            hours=args.hours,
            threshold=args.threshold,
            batch_size=args.batch_size,
            max_integrate=args.max_integrate,
            summary_max_chars=args.summary_max_chars,
            model=args.model,
            prompt_file=args.prompt_file,
            max_retries=args.max_retries,
            enable_external_search=True,
            enable_fulltext=args.enable_fulltext,
        )
        stage1_report["slot"] = run_label
        stage1_report["generated_at"] = run_dt.isoformat(timespec="seconds")
        events_for_downstream = _postprocess_py_routing(stage1_report.get("events") or [])
        stage1_report["events"] = events_for_downstream
        persist_stage1_digest(stage1_report=stage1_report, digest_output=args.digest_output)
    elif run_stage2:
        digest_path = resolve_path(args.digest_output)
        if not digest_path.is_file():
            raise FileNotFoundError(f"找不到第一階段輸出檔：{digest_path}，請先執行 --digest 或改用 --full")
        digest_data = json.loads(digest_path.read_text(encoding="utf-8"))
        if isinstance(digest_data, dict):
            stage1_report = digest_data
            events_for_downstream = _postprocess_py_routing(digest_data.get("events") or [])
            stage1_report["events"] = events_for_downstream
            parsed_dt = _parse_iso_taipei(digest_data.get("generated_at"))
            if parsed_dt is not None:
                run_dt = parsed_dt

    edition_events = [ev for ev in events_for_downstream if bool(ev.get("to_edition", ev.get("promote_to_edition")))]
    stage2_report: dict[str, Any] | None = None
    if run_stage2:
        stage2_report = run_stage2_pipeline(
            events=edition_events,
            writer_model=args.writer_model,
            edition_prompt_file=args.edition_prompt_file,
            max_retries=args.max_retries,
            max_editions_per_run=args.max_editions,
        )

    persisted = persist_pipeline_outputs(
        stage1_report=stage1_report if run_stage1 else None,
        stage2_report=stage2_report,
        docs_dir=args.docs_dir,
        slot=run_label,
        run_dt=run_dt,
    )
    if stage2_report is not None:
        stage2_report.update(persisted)

    articles_for_topic = (stage2_report or {}).get("articles") or []
    topic_events = [ev for ev in events_for_downstream if bool(ev.get("is_topic_candidate", True))]
    topic_report: dict[str, Any] | None = None
    if args.full and not args.skip_topic:
        topic_report = run_topic_tracker(
            events=topic_events,
            articles=articles_for_topic,
            topics_file=topics_file,
            pool_file=pool_file,
            model=args.model,
            prompt_file=args.topic_prompt_file,
            run_dt=run_dt,
            max_retries=args.max_retries,
            once_per_day=not args.force_topic,
            enable_fulltext=args.enable_fulltext,
        )

    log_file = persist_pipeline_log(
        run_dt=run_dt,
        slot=run_label,
        mode_label="full" if args.full else ("digest" if run_stage1 else "neutralize"),
        collected=collected,
        stage1_report=stage1_report,
        stage2_report=stage2_report,
        phenomenon_report=topic_report,
        log_dir=args.log_dir,
    )

    s1_tokens = int((((stage1_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    s2_tokens = int((((stage2_report or {}).get("total_usage") or {}).get("total_tokens")) or 0)
    tp_tokens = int((((topic_report or {}).get("usage") or {}).get("total_tokens")) or 0)
    updated_file = persisted.get("edition_file") or persisted.get("digest_file") or ""
    print(
        f"=== 完成｜更新檔案：{updated_file}｜"
        f"摘要：{persisted.get('digest_saved_count', 0)} 篇｜正刊：{persisted.get('edition_saved_count', 0)} 篇｜"
        f"更新舊文：{persisted.get('edition_updated_count', 0)} 篇｜"
        f"議題狀態：{(topic_report or {}).get('status', 'skipped')}｜"
        f"日誌：{log_file}｜Tokens：{s1_tokens + s2_tokens + tp_tokens} ==="
    )


if __name__ == "__main__":
    main()