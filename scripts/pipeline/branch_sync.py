"""
純 GitHub 三分支（主程式 / 今日資料 / 按日歸檔）、Pages 統一組裝與 Firestore 推送失敗救援模組。

職責分工：
- 主程式分支 (`main`): 存放管線程式、提示詞與純前端 HTML/CSS/JS 資源。
- 今日資料分支 (`pages_publisher`): 不含前端碼，僅保存台北當日每次工作流的精簡 JSON 與延續狀態
  (`data/editions/YY/MM/DD/latest.json`, `data/system_status.json`, `data/topics.json`,
   `data/dedup_state.json`, `data/topic_candidate_pool.json`, `data/meta.json`)。
  每日台北換日後第一次執行且前一日歸檔成功推送後，由工作流以 `--orphan` 無父提交方式重置為乾淨新一天。
- 歸檔分支 (`archive_data`): 僅於換日結算時寫入，將過往單日合併精簡成按日單一自足 JSON 檔
  (`editions/YY/MM/DD/latest.json`) 並維護 `manifest.json`、`topics.json`、`system_status.json`。
- Firestore 救援暫存 (`stage_cache/git_push_recovery_*`): 平時零寫入；僅當 Git 推送失敗時將待歸檔與
  今日未落地資料以 gzip+base64 分塊暫存，下一輪啟動自動合併還原並補推，成功後即刻清空。
"""
from __future__ import annotations

import argparse
import base64
from datetime import datetime
import gzip
import json
import os
from pathlib import Path
import re
import shutil
import sys
from typing import Any
from urllib.parse import urlparse

from zoneinfo import ZoneInfo

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from tools.tool_config import (
    export_public_site_config,
    get_frontend_shell_dir,
    get_publisher_overrides,
    get_region_context,
    get_timezone,
    get_timezone_name,
    resolve_site_config_path,
)
from tools.tool_storage import load_json_dict, write_json_file

TAIPEI_TZ = ZoneInfo("Asia/Taipei")


def _get_tz() -> ZoneInfo:
    try:
        return get_timezone()
    except Exception:
        return TAIPEI_TZ


def now_taipei() -> datetime:
    return datetime.now(_get_tz())


def parse_iso_taipei(raw: Any) -> datetime | None:
    text = str(raw or "").strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    tz = _get_tz()
    if dt.tzinfo is None:
        return dt.replace(tzinfo=tz)
    return dt.astimezone(tz)


def _chunk_text(text: str, chunk_size: int) -> list[str]:
    if not text:
        return [""]
    size = max(1, int(chunk_size))
    return [text[i : i + size] for i in range(0, len(text), size)]


RECOVERY_META_DOC_ID = "git_push_recovery_meta"
RECOVERY_CHUNK_PREFIX = "git_push_recovery_"
RECOVERY_CHUNK_SIZE = 420_000
MAX_ARCHIVED_TOPICS = 150
MAX_RECENT_EDITIONS = 36
MAX_DAILY_USAGE_DAYS = 45
MAX_SLOT_USAGE_DAYS = 2
ARCHIVE_SCHEMA_VERSION = 2
_DATE_DIR_RE = re.compile(r"^(\d{2})/(\d{2})/(\d{2})$")
_REPO_ROOT = Path(__file__).resolve().parents[2]
_KNOWN_PUB_IDS_CACHE: tuple[str, set[str]] | None = None
_EDITION_ALLOWED_KEYS = {
    "fp", "title", "category", "tag", "published_at", "updated_at",
    "background", "perspectives", "notice", "needs_followup", "image",
    "importance_score", "google_hot_rank", "google_hot_score",
    "google_hot_matched", "google_fallback", "previous_edition",
    "updates", "merged_from_fps", "community_comments", "followup_comments",
}
_DIGEST_ALLOWED_KEYS = {
    "fp", "title", "category", "tag", "published_at",
    "background", "image", "importance_score",
    "google_hot_rank", "google_hot_score", "google_hot_matched",
    "google_fallback", "merged_from_fps",
}


def _load_known_publisher_ids() -> set[str]:
    global _KNOWN_PUB_IDS_CACHE
    try:
        cfg_key = str(resolve_site_config_path())
    except Exception:
        cfg_key = "default"
    if _KNOWN_PUB_IDS_CACHE is not None and _KNOWN_PUB_IDS_CACHE[0] == cfg_key:
        return _KNOWN_PUB_IDS_CACHE[1]
    ids: set[str] = set()
    try:
        overrides = get_publisher_overrides()
    except Exception:
        overrides = {"publishers_file": "", "publishers": [], "aggregators": []}
    pub_rel = str(overrides.get("publishers_file") or "").strip()
    if pub_rel:
        cand = Path(pub_rel)
        reg_path = cand if cand.is_absolute() else (_REPO_ROOT / cand).resolve()
        if reg_path.is_file():
            data = load_json_dict(reg_path)
            for group_key in ("publishers", "aggregators"):
                for entry in data.get(group_key) or []:
                    if isinstance(entry, dict) and entry.get("id"):
                        ids.add(str(entry["id"]).strip().lower())
    for group_key in ("publishers", "aggregators"):
        for entry in overrides.get(group_key) or []:
            if isinstance(entry, dict) and entry.get("id"):
                ids.add(str(entry["id"]).strip().lower())
    _KNOWN_PUB_IDS_CACHE = (cfg_key, ids)
    return ids


def _yymmdd_to_iso_date(yymmdd: str) -> str:
    m = _DATE_DIR_RE.fullmatch(str(yymmdd or "").strip())
    if not m:
        return ""
    yy, mm, dd = int(m.group(1)), int(m.group(2)), int(m.group(3))
    return f"{2000 + yy:04d}-{mm:02d}-{dd:02d}"


def _iso_date_to_yymmdd(iso_date: str) -> str:
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", str(iso_date or "").strip())
    if not m:
        return ""
    return f"{int(m.group(1)) % 100:02d}/{int(m.group(2)):02d}/{int(m.group(3)):02d}"


def _compact_source_entry(entry: dict[str, Any], *, known_pids: set[str]) -> dict[str, str] | None:
    raw_url = str(entry.get("url") or entry.get("link") or entry.get("href") or "").strip()
    if not raw_url.startswith(("http://", "https://")):
        return None
    out: dict[str, str] = {}
    pid = str(entry.get("pid") or entry.get("publisher_id") or "").strip().lower()
    raw_src = str(entry.get("source") or entry.get("publisher") or "").strip()
    if pid and pid in known_pids:
        out["pid"] = pid
    elif raw_src:
        out["source"] = raw_src
    elif pid:
        out["pid"] = pid
    title = str(entry.get("title") or entry.get("headline") or "").strip()
    if title and title != raw_url:
        out["title"] = title
    out["url"] = raw_url
    pub_at = str(entry.get("published_at") or "").strip()
    if pub_at:
        out["published_at"] = pub_at
    img = str(entry.get("image") or entry.get("image_url") or entry.get("thumbnail") or "").strip()
    if img.startswith(("http://", "https://")):
        out["image"] = img
    return out


def compact_sources_grouped(raw: dict[str, Any]) -> dict[str, list[dict[str, str]]]:
    """將各類重複來源欄位收斂成結構區分的 `{"adopted": [...], "related": [...]}`。"""
    known_pids = _load_known_publisher_ids()
    raw_sources = raw.get("sources")
    adopted: list[dict[str, str]] = []
    related: list[dict[str, str]] = []
    seen_adopted: set[str] = set()
    seen_related: set[str] = set()

    def _add(bucket: str, entry: Any) -> None:
        if not isinstance(entry, dict):
            return
        comp = _compact_source_entry(entry, known_pids=known_pids)
        if not comp:
            return
        key = comp["url"].rstrip("/").lower()
        if bucket == "adopted":
            if key in seen_adopted:
                # 若新條目含有較完整欄位（例如 known pid 取代純字串 source、補齊 title/published_at/image），就地升級
                for idx, prev in enumerate(adopted):
                    if prev["url"].rstrip("/").lower() == key:
                        merged_entry = dict(prev)
                        if "pid" in comp and "pid" not in merged_entry:
                            merged_entry["pid"] = comp["pid"]
                            merged_entry.pop("source", None)
                        for fld in ("title", "published_at", "image"):
                            if comp.get(fld) and not merged_entry.get(fld):
                                merged_entry[fld] = comp[fld]
                        adopted[idx] = merged_entry
                        break
                return
            seen_adopted.add(key)
            # 若同一連結曾先被放進 related，升級移至 adopted
            if key in seen_related:
                seen_related.discard(key)
                related[:] = [r for r in related if r["url"].rstrip("/").lower() != key]
            adopted.append(comp)
        else:
            if key in seen_adopted or key in seen_related:
                return
            seen_related.add(key)
            related.append(comp)

    if isinstance(raw_sources, dict):
        for entry in raw_sources.get("adopted") or []:
            _add("adopted", entry)
        for entry in raw_sources.get("related") or []:
            _add("related", entry)
    else:
        primary = raw.get("primary") or raw.get("primary_source")
        primary_url_key = ""
        if isinstance(primary, dict):
            pu = str(primary.get("url") or primary.get("link") or primary.get("href") or "").strip()
            if pu.startswith(("http://", "https://")):
                primary_url_key = pu.rstrip("/").lower()
            _add("adopted", primary)
        if isinstance(raw_sources, list):
            for entry in raw_sources:
                if not isinstance(entry, dict):
                    continue
                role = str(entry.get("role") or entry.get("tag") or "").strip()
                bucket = "adopted" if role == "整合採納" else "related"
                _add(bucket, entry)
        for list_key in ("supplemental_refs", "related_links", "related_coverage"):
            arr = raw.get(list_key)
            if isinstance(arr, list):
                for entry in arr:
                    _add("related", entry)
        if primary_url_key and len(adopted) > 1:
            for idx, entry in enumerate(adopted):
                if entry["url"].rstrip("/").lower() == primary_url_key:
                    if idx > 0:
                        adopted.insert(0, adopted.pop(idx))
                    break

    grouped: dict[str, list[dict[str, str]]] = {}
    if adopted:
        grouped["adopted"] = adopted
    if related:
        grouped["related"] = related
    return grouped


def _compact_perspectives(raw_persp: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_persp, list):
        return []
    out: list[dict[str, Any]] = []
    for entry in raw_persp:
        if not isinstance(entry, dict):
            continue
        actor = str(entry.get("actor") or entry.get("label") or "").strip()
        pts_raw = entry.get("points") if isinstance(entry.get("points"), list) else []
        pts = [str(p).strip() for p in pts_raw if str(p or "").strip()]
        if not actor and not pts:
            continue
        item: dict[str, Any] = {}
        if actor:
            item["actor"] = actor
        if pts:
            item["points"] = pts
        out.append(item)
    return out


def _compact_updates(raw_updates: Any) -> list[dict[str, str]]:
    if not isinstance(raw_updates, list):
        return []
    out: list[dict[str, str]] = []
    for u in raw_updates:
        if not isinstance(u, dict):
            continue
        note = str(u.get("note") or "").strip()
        ts = str(u.get("updated_at") or u.get("at") or "").strip()
        if not note:
            continue
        row: dict[str, str] = {"note": note}
        if ts:
            row["at"] = ts
        out.append(row)
    return out


def _compact_previous_edition(raw_prev: Any) -> dict[str, str] | None:
    if not isinstance(raw_prev, dict):
        return None
    fp = str(raw_prev.get("fp") or "").strip()
    if not fp:
        return None
    out: dict[str, str] = {"fp": fp}
    title = str(raw_prev.get("title") or "").strip()
    if title:
        out["title"] = title
    pub_at = str(raw_prev.get("published_at") or "").strip()
    if pub_at:
        out["published_at"] = pub_at
    return out


_ALLOWED_COMMENT_HOSTS = frozenset({
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "youtu.be",
    "www.ptt.cc",
    "ptt.cc",
    "www.plurk.com",
    "plurk.com",
    "forum.gamer.com.tw",
    "www.dcard.tw",
    "dcard.tw",
    "www.threads.net",
    "threads.net",
    "www.threads.com",
    "threads.com",
})
_COMMENT_PLATFORM_DEFAULTS = {
    "youtube": ("YT", "YouTube"),
    "ptt": ("PTT", "PTT"),
    "plurk": ("PLK", "Plurk 噗浪"),
    "bahamut": ("BH", "巴哈姆特"),
    "dcard": ("DC", "Dcard"),
    "threads": ("TH", "Threads"),
}
_DCARD_POST_PATH_RE = re.compile(r"^/f/[A-Za-z0-9_]+/p/\d{6,12}(?:#b\d+)?$")
_THREADS_POST_PATH_RE = re.compile(r"^/(?:@[A-Za-z0-9._]{1,32}/post/[A-Za-z0-9_\-]{6,32}|t/[A-Za-z0-9_\-]{6,32})/?$")
_PUBLIC_DOMAIN_RE = re.compile(r"^(?!localhost$)(?:[a-z0-9](?:[a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$")
_IPV4_RE = re.compile(r"^\d{1,3}(?:\.\d{1,3}){3}$")
_MAX_ARCHIVE_COMMENT_CHARS = 100
_MAX_ARCHIVE_COMMENTS = 40


def _compact_community_comments(raw_comments: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_comments, list):
        return []
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for raw in raw_comments:
        if not isinstance(raw, dict):
            continue
        platform = str(raw.get("platform") or "").strip().lower()
        if platform not in _COMMENT_PLATFORM_DEFAULTS:
            continue
        url = str(raw.get("url") or "").strip()
        try:
            parsed = urlparse(url)
        except Exception:
            continue
        host = (parsed.hostname or "").lower()
        prefix, fallback_label = _COMMENT_PLATFORM_DEFAULTS[platform]
        source_label = str(raw.get("source_label") or fallback_label).strip()[:28]
        if parsed.scheme != "https" or parsed.username or parsed.password:
            continue
        if platform == "dcard" and source_label.startswith("Dcard 轉引") and host not in _ALLOWED_COMMENT_HOSTS:
            if not host or _IPV4_RE.fullmatch(host) or not _PUBLIC_DOMAIN_RE.fullmatch(host) or "bing.com" in host or "docomo.ne.jp" in host:
                continue
        else:
            if host not in _ALLOWED_COMMENT_HOSTS:
                continue
            if platform == "ptt" and not parsed.path.startswith("/bbs/"):
                continue
            if platform == "plurk" and not parsed.path.startswith("/p/"):
                continue
            if platform == "bahamut" and (host != "forum.gamer.com.tw" or not parsed.path.startswith("/C.php")):
                continue
            if platform == "dcard":
                path_with_frag = parsed.path + (f"#{parsed.fragment}" if parsed.fragment else "")
                if not _DCARD_POST_PATH_RE.fullmatch(path_with_frag):
                    continue
            if platform == "threads" and not _THREADS_POST_PATH_RE.fullmatch(parsed.path):
                continue
        excerpt_raw = re.sub(r"\s+", " ", str(raw.get("excerpt") or "")).strip()
        if not excerpt_raw:
            continue
        truncated = bool(raw.get("truncated", False))
        if len(excerpt_raw) > _MAX_ARCHIVE_COMMENT_CHARS:
            excerpt_raw = excerpt_raw[:_MAX_ARCHIVE_COMMENT_CHARS].rstrip()
            truncated = True
        dedup_key = f"{platform}:{excerpt_raw[:32]}"
        if dedup_key in seen:
            continue
        seen.add(dedup_key)
        prefix, fallback_label = _COMMENT_PLATFORM_DEFAULTS[platform]
        item: dict[str, Any] = {
            "id": str(raw.get("id") or f"{prefix}{len(out) + 1}").strip().upper()[:10],
            "platform": platform,
            "source_label": str(raw.get("source_label") or fallback_label).strip()[:28],
            "excerpt": excerpt_raw,
            "truncated": truncated,
            "url": url,
        }
        author = re.sub(r"[\x00-\x1f\x7f]+", "", str(raw.get("author") or ""))
        author = re.sub(r"\s+", " ", author).strip().rstrip(":：").strip()[:36]
        if author:
            item["author"] = author
        title = re.sub(r"\s+", " ", str(raw.get("title") or "")).strip()[:80]
        if title:
            item["title"] = title
        try:
            likes = max(0, int(raw.get("likes") or 0))
        except (TypeError, ValueError):
            likes = 0
        if likes > 0:
            item["likes"] = likes
        out.append(item)
        if len(out) >= _MAX_ARCHIVE_COMMENTS:
            break
    return out


def _compact_article_for_archive(
    raw: dict[str, Any],
    *,
    default_type: str = "digest",
    keep_digest: bool = True,
) -> tuple[str, dict[str, Any]] | None:
    if not isinstance(raw, dict):
        return None
    fp = str(raw.get("fp") or "").strip()
    if not fp:
        return None
    content_type = str(raw.get("content_type") or default_type).strip().lower()
    if content_type not in {"edition", "digest"}:
        content_type = default_type
    if not keep_digest and content_type != "edition":
        return None

    allowed = _EDITION_ALLOWED_KEYS if content_type == "edition" else _DIGEST_ALLOWED_KEYS
    card: dict[str, Any] = {"fp": fp}

    for k in ("title", "category", "tag", "published_at", "updated_at", "background", "notice", "image"):
        if k not in allowed:
            continue
        val = str(raw.get(k) or "").strip()
        if not val:
            continue
        if k == "updated_at" and val == str(raw.get("published_at") or "").strip():
            continue
        card[k] = val

    if "perspectives" in allowed:
        persp = _compact_perspectives(raw.get("perspectives"))
        if persp:
            card["perspectives"] = persp

    if "needs_followup" in allowed and bool(raw.get("needs_followup")):
        card["needs_followup"] = True

    if "google_hot_matched" in allowed and bool(raw.get("google_hot_matched")):
        card["google_hot_matched"] = True

    if "google_fallback" in allowed and bool(raw.get("google_fallback")):
        card["google_fallback"] = True

    for int_key in ("google_hot_rank",):
        if int_key in allowed:
            iv = int(raw.get(int_key) or 0)
            if iv > 0:
                card[int_key] = iv

    for float_key in ("importance_score", "google_hot_score"):
        if float_key in allowed:
            try:
                fv = float(raw.get(float_key) or 0.0)
            except (TypeError, ValueError):
                fv = 0.0
            if fv > 0:
                card[float_key] = round(fv, 1 if float_key == "importance_score" else 2)

    if "previous_edition" in allowed:
        prev_ed = _compact_previous_edition(raw.get("previous_edition"))
        if prev_ed:
            card["previous_edition"] = prev_ed

    if "updates" in allowed:
        updates = _compact_updates(raw.get("updates"))
        if updates:
            card["updates"] = updates

    if "merged_from_fps" in allowed and isinstance(raw.get("merged_from_fps"), list):
        mf = list(dict.fromkeys(str(x).strip() for x in raw["merged_from_fps"] if str(x or "").strip()))
        if mf:
            card["merged_from_fps"] = mf

    if "community_comments" in allowed:
        comments = _compact_community_comments(raw.get("community_comments"))
        if comments:
            card["community_comments"] = comments

    if "followup_comments" in allowed:
        followup_raw = raw.get("followup_comments")
        if isinstance(followup_raw, list) and followup_raw:
            base_comments = card.get("community_comments") if isinstance(card.get("community_comments"), list) else []
            base_keys = {
                f"{str(x.get('platform') or '').strip().lower()}:{str(x.get('excerpt') or '').strip()[:32]}"
                for x in base_comments
                if isinstance(x, dict)
            }
            compact_followup = [
                x
                for x in _compact_community_comments(followup_raw)
                if f"{x['platform']}:{x['excerpt'][:32]}" not in base_keys
            ]
            if compact_followup:
                card["followup_comments"] = compact_followup

    grouped_sources = compact_sources_grouped(raw)
    if grouped_sources:
        card["sources"] = grouped_sources

    return content_type, card


def unpack_edition_payload(payload: dict[str, Any] | None) -> list[dict[str, Any]]:
    """相容解包 Schema v2（`editions` / `digests`）與舊版 v1（`articles`）單日檔為統一文章字典清單。"""
    if not isinstance(payload, dict):
        return []
    items: list[dict[str, Any]] = []
    for raw in payload.get("editions") or []:
        if isinstance(raw, dict):
            item = dict(raw)
            item.setdefault("content_type", "edition")
            items.append(item)
    for raw in payload.get("digests") or []:
        if isinstance(raw, dict):
            item = dict(raw)
            item.setdefault("content_type", "digest")
            items.append(item)
    for raw in payload.get("articles") or []:
        if isinstance(raw, dict):
            item = dict(raw)
            ct = "edition" if str(item.get("content_type") or "").strip().lower() == "edition" else "digest"
            item["content_type"] = ct
            items.append(item)
    return items


def _article_freshness_key(content_type: str, card: dict[str, Any]) -> tuple[int, str, int]:
    is_edition = 1 if content_type == "edition" else 0
    ts = str(card.get("updated_at") or card.get("published_at") or "")
    upd_len = len(card.get("updates")) if isinstance(card.get("updates"), list) else 0
    return (is_edition, ts, upd_len)


def merge_edition_payloads(
    base_payload: dict[str, Any] | None,
    overlay_payload: dict[str, Any] | None,
    *,
    yymmdd: str,
    keep_digest: bool = True,
    merged_fps: set[str] | None = None,
) -> dict[str, Any]:
    """依 `fp` 合併兩份單日 JSON，輸出 Schema v2 精簡結構（`editions` / `digests` 分層 + `sources` 分組）。"""
    excluded = merged_fps or set()
    by_fp: dict[str, tuple[str, dict[str, Any]]] = {}

    for src in (base_payload or {}, overlay_payload or {}):
        for raw_item in unpack_edition_payload(src):
            default_type = str(raw_item.get("content_type") or "digest")
            packed = _compact_article_for_archive(
                raw_item,
                default_type=default_type,
                keep_digest=keep_digest,
            )
            if not packed:
                continue
            ctype, cleaned = packed
            fp = cleaned["fp"]
            if fp in excluded:
                continue
            prev = by_fp.get(fp)
            if prev is None or _article_freshness_key(ctype, cleaned) >= _article_freshness_key(prev[0], prev[1]):
                by_fp[fp] = (ctype, cleaned)

    editions = [card for ctype, card in by_fp.values() if ctype == "edition"]
    digests = [card for ctype, card in by_fp.values() if ctype == "digest"]
    sort_key = lambda x: str(x.get("published_at") or x.get("updated_at") or "")
    editions.sort(key=sort_key, reverse=True)
    digests.sort(key=sort_key, reverse=True)

    meta_src = overlay_payload if isinstance(overlay_payload, dict) and overlay_payload else (base_payload or {})
    updated_at = str(
        meta_src.get("updated_at")
        or meta_src.get("generated_at")
        or (base_payload or {}).get("updated_at")
        or (base_payload or {}).get("generated_at")
        or ""
    ).strip()

    out: dict[str, Any] = {
        "v": ARCHIVE_SCHEMA_VERSION,
        "date": yymmdd,
    }
    if updated_at:
        out["updated_at"] = updated_at
    if editions:
        out["editions"] = editions
    if keep_digest and digests:
        out["digests"] = digests
    return out


def compact_topics_payload(topics_data: dict[str, Any] | None, *, max_items: int = MAX_ARCHIVED_TOPICS) -> dict[str, Any]:
    """精簡 `topics.json`（移除與 `external_links` 完全重複的 `related_links`，已知媒體以 `pid` 替代）。"""
    src = topics_data if isinstance(topics_data, dict) else {}
    known_pids = _load_known_publisher_ids()
    raw_topics = src.get("topics") if isinstance(src.get("topics"), list) else []
    compact_list: list[dict[str, Any]] = []

    for raw in raw_topics[:max_items]:
        if not isinstance(raw, dict):
            continue
        item: dict[str, Any] = {}
        for k in ("id", "category", "tag", "issue_title", "summary", "created_at", "updated_at", "edition_fp"):
            val = str(raw.get(k) or "").strip()
            if val:
                item[k] = val
        if not item.get("id") and not item.get("issue_title"):
            continue
        rc = int(raw.get("report_count") or raw.get("hit_count") or 0)
        if rc > 0:
            item["report_count"] = rc
        persp = _compact_perspectives(raw.get("perspectives"))
        if persp:
            item["perspectives"] = persp
        refl = [str(x).strip() for x in (raw.get("reflection") or []) if str(x or "").strip()]
        if refl:
            item["reflection"] = refl
        fps = list(dict.fromkeys(str(x).strip() for x in (raw.get("source_fps") or []) if str(x or "").strip()))
        if fps:
            item["source_fps"] = fps

        ext_links: list[dict[str, str]] = []
        seen_urls: set[str] = set()
        for entry in (raw.get("external_links") or raw.get("related_links") or []):
            if not isinstance(entry, dict):
                continue
            comp = _compact_source_entry(entry, known_pids=known_pids)
            if not comp:
                continue
            uk = comp["url"].rstrip("/").lower()
            if uk in seen_urls:
                continue
            seen_urls.add(uk)
            ext_links.append(comp)
        if ext_links:
            item["external_links"] = ext_links
        else:
            # 僅於缺乏連結明細時保留文字來源與標題備援
            sources_txt = [str(x).strip() for x in (raw.get("sources") or []) if str(x or "").strip()]
            recent_titles = [str(x).strip() for x in (raw.get("recent_titles") or []) if str(x or "").strip()]
            if sources_txt:
                item["sources"] = sources_txt
            if recent_titles:
                item["recent_titles"] = recent_titles
        compact_list.append(item)

    out: dict[str, Any] = {"v": ARCHIVE_SCHEMA_VERSION}
    updated_at = str(src.get("updated_at") or "").strip()
    if updated_at:
        out["updated_at"] = updated_at
    if compact_list:
        out["topics"] = compact_list
    return out


def _clean_int_map(raw: Any, *, max_keys: int = 0) -> dict[str, int]:
    if not isinstance(raw, dict):
        return {}
    cleaned = {
        str(k).strip(): int(v or 0)
        for k, v in raw.items()
        if str(k).strip() and int(v or 0) > 0
    }
    if max_keys > 0 and len(cleaned) > max_keys:
        keep_keys = sorted(cleaned.keys(), reverse=True)[:max_keys]
        return {k: cleaned[k] for k in keep_keys}
    return cleaned


def _clean_slot_usage(raw: Any, *, max_days: int = MAX_SLOT_USAGE_DAYS) -> dict[str, dict[str, int]]:
    if not isinstance(raw, dict):
        return {}
    cleaned: dict[str, dict[str, int]] = {}
    for d_raw, slots_raw in raw.items():
        d_key = str(d_raw or "").strip()
        if not d_key or not isinstance(slots_raw, dict):
            continue
        slots = _clean_int_map(slots_raw)
        if slots:
            cleaned[d_key] = slots
    if max_days > 0 and len(cleaned) > max_days:
        keep_days = sorted(cleaned.keys(), reverse=True)[:max_days]
        return {d: cleaned[d] for d in keep_days}
    return cleaned


def _rollup_recent_editions(
    entries: list[Any],
    *,
    daily_usage: dict[str, int] | None = None,
    slot_usage: dict[str, dict[str, int]] | None = None,
) -> list[dict[str, Any]]:
    """
    將同日多筆執行紀錄精簡合併為「每日 1 筆」，同時確保：
    - 前端 `state-data.js` 仍可透過 `recent_editions` 取得最多 36 個不同歸檔日期；
    - 單日 `total_tokens` 優先採用權威 `daily_usage[cycle_date]`，不會因壓縮掉 `slot` 而只剩單次執行量或重跑雙算。
    """
    du_map = daily_usage if isinstance(daily_usage, dict) else {}
    by_date: dict[str, list[dict[str, Any]]] = {}
    for raw_entry in entries or []:
        if not isinstance(raw_entry, dict):
            continue
        d = str(raw_entry.get("date") or "").strip()
        if not d:
            continue
        by_date.setdefault(d, []).append(raw_entry)

    rolled: list[dict[str, Any]] = []
    for d in sorted(by_date.keys(), reverse=True)[:MAX_RECENT_EDITIONS]:
        group = by_date[d]
        cycle_date = ""
        latest_gen = ""
        ed_cnt = 0
        dg_cnt = 0
        slot_tokens_by_id: dict[str, int] = {}
        slotless_tokens = 0
        slotless_ed = 0
        slotless_dg = 0
        slotless_gen = ""

        for raw_entry in group:
            c = str(raw_entry.get("cycle_date") or "").strip()
            if c and c != d:
                cycle_date = c
            gen_at = str(raw_entry.get("generated_at") or "").strip()
            if gen_at and gen_at > latest_gen:
                latest_gen = gen_at
            slot = str(raw_entry.get("slot") or "").strip()
            e_cnt = int(raw_entry.get("edition_count") or 0)
            g_cnt = int(raw_entry.get("digest_count") or 0)
            tok = int(raw_entry.get("total_tokens") or 0)
            if slot:
                if slot not in slot_tokens_by_id:
                    slot_tokens_by_id[slot] = tok
                    ed_cnt += e_cnt
                    dg_cnt += g_cnt
                else:
                    slot_tokens_by_id[slot] = max(slot_tokens_by_id[slot], tok)
            else:
                if gen_at > slotless_gen or (gen_at == slotless_gen and tok > slotless_tokens):
                    slotless_gen = gen_at
                    slotless_tokens = max(slotless_tokens, tok)
                    slotless_ed = max(slotless_ed, e_cnt)
                    slotless_dg = max(slotless_dg, g_cnt)
                else:
                    slotless_tokens = max(slotless_tokens, tok)
                    slotless_ed = max(slotless_ed, e_cnt)
                    slotless_dg = max(slotless_dg, g_cnt)

        lookup_key = cycle_date or d
        if lookup_key in du_map and int(du_map[lookup_key] or 0) > 0:
            day_tokens = int(du_map[lookup_key])
        elif slot_usage and lookup_key in slot_usage:
            day_tokens = sum(int(v or 0) for v in slot_usage[lookup_key].values())
        else:
            day_tokens = slotless_tokens + sum(slot_tokens_by_id.values())

        out: dict[str, Any] = {"date": d}
        if cycle_date and cycle_date != d:
            out["cycle_date"] = cycle_date
        total_ed = slotless_ed + ed_cnt
        total_dg = slotless_dg + dg_cnt
        if total_ed > 0:
            out["edition_count"] = total_ed
        if total_dg > 0:
            out["digest_count"] = total_dg
        if day_tokens > 0:
            out["total_tokens"] = day_tokens
        if latest_gen:
            out["generated_at"] = latest_gen
        rolled.append(out)
    return rolled


def _compact_recent_edition_entry(entry: dict[str, Any]) -> dict[str, Any] | None:
    d = str(entry.get("date") or "").strip()
    if not d:
        return None
    out: dict[str, Any] = {"date": d}
    cycle_date = str(entry.get("cycle_date") or "").strip()
    if cycle_date and cycle_date != d:
        out["cycle_date"] = cycle_date
    ed_cnt = int(entry.get("edition_count") or 0)
    dg_cnt = int(entry.get("digest_count") or 0)
    tok = int(entry.get("total_tokens") or 0)
    if ed_cnt > 0:
        out["edition_count"] = ed_cnt
    if dg_cnt > 0:
        out["digest_count"] = dg_cnt
    if tok > 0:
        out["total_tokens"] = tok
    gen_at = str(entry.get("generated_at") or "").strip()
    if gen_at:
        out["generated_at"] = gen_at
    return out


def compact_system_status(status: dict[str, Any] | None) -> dict[str, Any]:
    """精簡 `system_status.json`（保留前端統計看板、快取版號、精確日/月用量與 24h 摘要所需之非重複欄位）。"""
    src = status if isinstance(status, dict) else {}
    if not src:
        return {}
    out: dict[str, Any] = {"v": ARCHIVE_SCHEMA_VERSION}
    for k in ("updated_at", "last_github_sync_at", "active_date", "github_repo", "quota_status", "retention_policy"):
        val = str(src.get(k) or "").strip()
        if val:
            out[k] = val
    reset_hr = int(src.get("daily_reset_hour") or 0)
    if reset_hr > 0:
        out["daily_reset_hour"] = reset_hr
    ed_total = int(src.get("edition_total_count") or 0)
    if ed_total >= 0:
        out["edition_total_count"] = ed_total
    tu = src.get("total_usage") if isinstance(src.get("total_usage"), dict) else {}
    if int(tu.get("total_tokens") or 0) > 0:
        out["total_usage"] = {"total_tokens": int(tu["total_tokens"])}

    clean_mu = _clean_int_map(src.get("monthly_usage"))
    clean_du = _clean_int_map(src.get("daily_usage"), max_keys=MAX_DAILY_USAGE_DAYS)
    clean_su = _clean_slot_usage(src.get("slot_usage"), max_days=MAX_SLOT_USAGE_DAYS)

    raw_recent = src.get("recent_editions") if isinstance(src.get("recent_editions"), list) else []
    # 若舊格式未帶 daily_usage / slot_usage，由原始 recent_editions 自動補齊
    inferred_slots: dict[str, dict[str, int]] = {}
    inferred_daily: dict[str, int] = {}
    for entry in raw_recent:
        if not isinstance(entry, dict):
            continue
        d = str(entry.get("date") or "").strip()
        if not d:
            continue
        c_key = str(entry.get("cycle_date") or d).strip() or d
        slot = str(entry.get("slot") or "").strip()
        tok = int(entry.get("total_tokens") or 0)
        if tok <= 0:
            continue
        if slot:
            prev_s = inferred_slots.setdefault(c_key, {}).get(slot, 0)
            inferred_slots[c_key][slot] = max(prev_s, tok)
        else:
            inferred_daily[c_key] = max(inferred_daily.get(c_key, 0), tok)

    for c_key, slots_map in inferred_slots.items():
        if c_key not in clean_su:
            clean_su[c_key] = dict(slots_map)
        else:
            for sk, sv in slots_map.items():
                clean_su[c_key].setdefault(sk, sv)
        if c_key not in clean_du:
            clean_du[c_key] = inferred_daily.get(c_key, 0) + sum(slots_map.values())
    for c_key, tok in inferred_daily.items():
        if c_key not in clean_du:
            clean_du[c_key] = tok

    clean_du = _clean_int_map(clean_du, max_keys=MAX_DAILY_USAGE_DAYS)
    clean_su = _clean_slot_usage(clean_su, max_days=MAX_SLOT_USAGE_DAYS)

    if clean_mu:
        out["monthly_usage"] = clean_mu
    if clean_du:
        out["daily_usage"] = clean_du
    if clean_su:
        out["slot_usage"] = clean_su

    if isinstance(src.get("ai_summary_24h"), dict) and src["ai_summary_24h"]:
        out["ai_summary_24h"] = src["ai_summary_24h"]
    if isinstance(src.get("focus_override"), list) and src["focus_override"]:
        out["focus_override"] = src["focus_override"]
    if isinstance(src.get("latest_edition"), dict):
        le = _compact_recent_edition_entry(src["latest_edition"])
        if le:
            out["latest_edition"] = le
    recent_clean = _rollup_recent_editions(raw_recent, daily_usage=clean_du, slot_usage=clean_su)
    if recent_clean:
        out["recent_editions"] = recent_clean[:MAX_RECENT_EDITIONS]
    return out


def merge_system_status(base_status: dict[str, Any] | None, overlay_status: dict[str, Any] | None) -> dict[str, Any]:
    base = base_status if isinstance(base_status, dict) else {}
    over = overlay_status if isinstance(overlay_status, dict) else {}
    if not base:
        return compact_system_status(over)
    if not over:
        return compact_system_status(base)

    base_ts = str(base.get("updated_at") or "")
    over_ts = str(over.get("updated_at") or "")
    older, newer = (base, over) if over_ts >= base_ts else (over, base)
    merged = {**older, **newer}

    older_mu = _clean_int_map(older.get("monthly_usage"))
    newer_mu = _clean_int_map(newer.get("monthly_usage"))
    merged_mu = {
        k: max(older_mu.get(k, 0), newer_mu.get(k, 0))
        for k in set(older_mu) | set(newer_mu)
    }
    if merged_mu:
        merged["monthly_usage"] = merged_mu

    older_su = _clean_slot_usage(older.get("slot_usage"), max_days=0)
    newer_su = _clean_slot_usage(newer.get("slot_usage"), max_days=0)
    merged_su: dict[str, dict[str, int]] = {}
    for d in set(older_su) | set(newer_su):
        o_slots = older_su.get(d) or {}
        n_slots = newer_su.get(d) or {}
        combined_slots = {**o_slots, **n_slots}
        if combined_slots:
            merged_su[d] = combined_slots
    if merged_su:
        merged["slot_usage"] = _clean_slot_usage(merged_su, max_days=MAX_SLOT_USAGE_DAYS)

    older_du = _clean_int_map(older.get("daily_usage"), max_keys=0)
    newer_du = _clean_int_map(newer.get("daily_usage"), max_keys=0)
    merged_du: dict[str, int] = {}
    for d in set(older_du) | set(newer_du) | set(merged_su):
        o_val = older_du.get(d, 0)
        n_val = newer_du.get(d, 0)
        s_val = sum((merged_su.get(d) or {}).values())
        extra_slots_from_older = bool(set(older_su.get(d) or {}) - set(newer_su.get(d) or {}))
        if d in newer_du and d in newer_su and not extra_slots_from_older:
            merged_du[d] = max(n_val, s_val)
        else:
            merged_du[d] = max(o_val, n_val, s_val)
    if merged_du:
        merged["daily_usage"] = _clean_int_map(merged_du, max_keys=MAX_DAILY_USAGE_DAYS)

    raw_recent_all: list[Any] = []
    for src in (newer.get("recent_editions") or [], older.get("recent_editions") or []):
        if isinstance(src, list):
            raw_recent_all.extend(src)
    recent_all = _rollup_recent_editions(
        raw_recent_all,
        daily_usage=merged.get("daily_usage"),
        slot_usage=merged.get("slot_usage"),
    )
    if recent_all:
        merged["recent_editions"] = recent_all[:MAX_RECENT_EDITIONS]

    s_new = newer.get("ai_summary_24h") if isinstance(newer.get("ai_summary_24h"), dict) else None
    s_old = older.get("ai_summary_24h") if isinstance(older.get("ai_summary_24h"), dict) else None
    if s_new and s_old:
        merged["ai_summary_24h"] = (
            s_new if str(s_new.get("updated_at") or "") >= str(s_old.get("updated_at") or "") else s_old
        )
    elif s_new or s_old:
        merged["ai_summary_24h"] = s_new or s_old

    merged["edition_total_count"] = max(
        int(base.get("edition_total_count") or 0),
        int(over.get("edition_total_count") or 0),
    )
    return compact_system_status(merged)


def _pick_newer_topics(base_topics: dict[str, Any] | None, overlay_topics: dict[str, Any] | None) -> dict[str, Any]:
    base = base_topics if isinstance(base_topics, dict) else {}
    over = overlay_topics if isinstance(overlay_topics, dict) else {}
    b_list = base.get("topics") if isinstance(base.get("topics"), list) else []
    o_list = over.get("topics") if isinstance(over.get("topics"), list) else []
    if not b_list and not o_list:
        return {}
    if not b_list:
        return compact_topics_payload(over)
    if not o_list:
        return compact_topics_payload(base)
    chosen = over if str(over.get("updated_at") or "") >= str(base.get("updated_at") or "") else base
    return compact_topics_payload(chosen)


def _merge_dedup_states(base_state: dict[str, Any] | None, overlay_state: dict[str, Any] | None) -> dict[str, Any]:
    base = base_state if isinstance(base_state, dict) else {}
    over = overlay_state if isinstance(overlay_state, dict) else {}
    reviewed = {
        **(base.get("reviewed_pairs") if isinstance(base.get("reviewed_pairs"), dict) else {}),
        **(over.get("reviewed_pairs") if isinstance(over.get("reviewed_pairs"), dict) else {}),
    }
    merged_fps = {
        **(base.get("merged_fps") if isinstance(base.get("merged_fps"), dict) else {}),
        **(over.get("merged_fps") if isinstance(over.get("merged_fps"), dict) else {}),
    }
    return {
        "reviewed_pairs": reviewed,
        "merged_fps": merged_fps,
        "updated_at": max(str(base.get("updated_at") or ""), str(over.get("updated_at") or "")),
    }


def _merge_topic_pools(base_pool: dict[str, Any] | None, overlay_pool: dict[str, Any] | None) -> dict[str, Any]:
    base = base_pool if isinstance(base_pool, dict) else {}
    over = overlay_pool if isinstance(overlay_pool, dict) else {}
    b_items = base.get("items") if isinstance(base.get("items"), dict) else {}
    o_items = over.get("items") if isinstance(over.get("items"), dict) else {}
    merged_items = dict(b_items)
    for k, v in o_items.items():
        if not isinstance(v, dict):
            continue
        prev = merged_items.get(k)
        if not isinstance(prev, dict) or str(v.get("updated_at") or "") >= str(prev.get("updated_at") or ""):
            merged_items[k] = v
    sorted_items = dict(
        sorted(merged_items.items(), key=lambda kv: float((kv[1] or {}).get("weight") or 0.0), reverse=True)[:150]
    )
    return {
        "updated_at": max(str(base.get("updated_at") or ""), str(over.get("updated_at") or "")),
        "count": len(sorted_items),
        "items": sorted_items,
    }


def _iter_edition_files(editions_root: Path) -> list[tuple[str, Path]]:
    results: list[tuple[str, Path]] = []
    if not editions_root.is_dir():
        return results
    for latest_file in sorted(editions_root.rglob("latest.json")):
        rel = latest_file.relative_to(editions_root).as_posix()
        parts = rel.split("/")
        if len(parts) == 4 and parts[3] == "latest.json":
            yymmdd = f"{parts[0]}/{parts[1]}/{parts[2]}"
            if _DATE_DIR_RE.fullmatch(yymmdd):
                results.append((yymmdd, latest_file))
    return results


def _read_legacy_articles_by_date(articles_root: Path) -> dict[str, list[dict[str, Any]]]:
    by_date: dict[str, list[dict[str, Any]]] = {}
    if not articles_root.is_dir():
        return by_date
    for jf in sorted(articles_root.rglob("*.json")):
        rel = jf.relative_to(articles_root).as_posix()
        parts = rel.split("/")
        if len(parts) != 4:
            continue
        yymmdd = f"{parts[0]}/{parts[1]}/{parts[2]}"
        if not _DATE_DIR_RE.fullmatch(yymmdd):
            continue
        data = load_json_dict(jf)
        if data and data.get("fp"):
            by_date.setdefault(yymmdd, []).append(data)
    return by_date


def _today_data_root(today_dir: Path) -> Path:
    data_dir = today_dir / "data"
    if data_dir.is_dir():
        return data_dir
    legacy_docs = today_dir / "docs"
    if legacy_docs.is_dir():
        return legacy_docs
    return data_dir


def _collect_merged_fps_from_dir(today_dir: Path) -> set[str]:
    data_root = _today_data_root(today_dir)
    dedup = load_json_dict(data_root / "dedup_state.json")
    raw_merged = dedup.get("merged_fps") if isinstance(dedup.get("merged_fps"), dict) else {}
    return {str(k).strip() for k in raw_merged.keys() if str(k).strip()}


def detect_rollover(today_dir: Path, now_dt: datetime | None = None) -> dict[str, Any]:
    """判斷今日資料分支是否已跨過台北時間午夜 `00:00` 需要結算歸檔並無父重置。"""
    local_dt = (now_dt or now_taipei()).astimezone(_get_tz())
    today_iso = local_dt.strftime("%Y-%m-%d")
    today_yymmdd = local_dt.strftime("%y/%m/%d")

    meta_path = today_dir / "data" / "meta.json"
    meta = load_json_dict(meta_path)
    active_date = str(meta.get("active_date") or "").strip()

    # 若尚未遷移至新目錄格式（舊版 pages_publisher 含 docs/index.html 或 docs/editions），偵測舊日期以觸發整理
    has_legacy_layout = (today_dir / "docs" / "editions").is_dir() or (today_dir / "docs" / "articles").is_dir()
    data_root = _today_data_root(today_dir)

    past_dates: list[str] = []
    for yymmdd, _ in _iter_edition_files(data_root / "editions"):
        iso = _yymmdd_to_iso_date(yymmdd)
        if iso and iso < today_iso:
            past_dates.append(yymmdd)
    for yymmdd in _read_legacy_articles_by_date(data_root / "articles").keys():
        iso = _yymmdd_to_iso_date(yymmdd)
        if iso and iso < today_iso and yymmdd not in past_dates:
            past_dates.append(yymmdd)
    past_dates.sort()

    if active_date and active_date < today_iso:
        needs_rollover = True
        rollover_reason = f"active_date_past({active_date}<{today_iso})"
    elif not active_date and past_dates:
        needs_rollover = True
        rollover_reason = f"past_dates({','.join(past_dates)})"
    elif not active_date and has_legacy_layout:
        needs_rollover = True
        rollover_reason = "legacy_layout_without_active_date"
    else:
        needs_rollover = False
        rollover_reason = "same_day"
    return {
        "today_iso": today_iso,
        "today_yymmdd": today_yymmdd,
        "active_date": active_date,
        "past_dates": past_dates,
        "has_legacy_layout": has_legacy_layout,
        "needs_rollover": needs_rollover,
        "rollover_reason": rollover_reason,
    }


def check_schedule_fallback(
    today_dir: Path,
    max_age_minutes: int = 60,
    *,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    檢查今日分支中前次執行時間戳記是否在指定時間（預設 60 分鐘）內。
    若一小時內已有執行紀錄，回傳 skip_schedule=True，使 GitHub 排程作為備援略過執行。
    """
    local_dt = (now_dt or now_taipei()).astimezone(_get_tz())
    data_root = _today_data_root(today_dir)

    last_dt: datetime | None = None
    for p in (data_root / "system_status.json", data_root / "meta.json"):
        if p.is_file():
            d = load_json_dict(p)
            dt = parse_iso_taipei(d.get("updated_at"))
            if dt:
                last_dt = dt
                break

    if not last_dt:
        return {"skip_schedule": False, "reason": "no_prior_record"}

    diff_minutes = (local_dt - last_dt).total_seconds() / 60
    if 0 <= diff_minutes < max_age_minutes:
        print(f"[備援排程] 過去 {diff_minutes:.1f} 分鐘前已有執行紀錄（小於 {max_age_minutes} 分鐘），外部呼叫正常，備援排程退出 (exit 0)。")
        return {
            "skip_schedule": True,
            "elapsed_minutes": round(diff_minutes, 1),
            "last_run_at": last_dt.isoformat(timespec="seconds"),
        }

    print(f"[備援排程] 距前次執行已 {diff_minutes:.1f} 分鐘（超過 {max_age_minutes} 分鐘），觸發備援補跑機制。")
    return {
        "skip_schedule": False,
        "elapsed_minutes": round(diff_minutes, 1),
        "last_run_at": last_dt.isoformat(timespec="seconds"),
    }


def consolidate_past_days_to_archive(
    today_dir: Path,
    archive_dir: Path,
    *,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    將今日資料分支中所有「早於台北當日」的資料合併精簡成按日單一檔案寫入 `archive_dir`。
    同時支援首次從舊版 `docs/articles` 與 `docs/editions` 結構平滑遷移。
    """
    local_dt = (now_dt or now_taipei()).astimezone(_get_tz())
    today_iso = local_dt.strftime("%Y-%m-%d")
    now_iso = local_dt.isoformat(timespec="seconds")

    data_root = _today_data_root(today_dir)
    scan_roots = [data_root]
    legacy_docs = today_dir / "docs"
    if legacy_docs.is_dir() and legacy_docs != data_root:
        scan_roots.append(legacy_docs)

    merged_fps = _collect_merged_fps_from_dir(today_dir)
    legacy_by_date: dict[str, list[dict[str, Any]]] = {}
    candidates_by_date: dict[str, dict[str, Any]] = {}

    for root in scan_roots:
        for yymmdd, fpath in _iter_edition_files(root / "editions"):
            iso = _yymmdd_to_iso_date(yymmdd)
            if iso and iso < today_iso:
                candidates_by_date[yymmdd] = merge_edition_payloads(
                    candidates_by_date.get(yymmdd),
                    load_json_dict(fpath),
                    yymmdd=yymmdd,
                    keep_digest=False,
                    merged_fps=merged_fps,
                )
        for yymmdd, items in _read_legacy_articles_by_date(root / "articles").items():
            legacy_by_date.setdefault(yymmdd, []).extend(items)

    for yymmdd, legacy_items in legacy_by_date.items():
        iso = _yymmdd_to_iso_date(yymmdd)
        if not iso or iso >= today_iso:
            continue
        existing = candidates_by_date.get(yymmdd)
        candidates_by_date[yymmdd] = merge_edition_payloads(
            existing,
            {"date": yymmdd, "slot": "legacy_migration", "generated_at": now_iso, "articles": legacy_items},
            yymmdd=yymmdd,
            keep_digest=False,
            merged_fps=merged_fps,
        )

    archived_dates: list[str] = []
    archived_articles = 0
    for yymmdd, payload in sorted(candidates_by_date.items()):
        arch_file = archive_dir / "editions" / yymmdd / "latest.json"
        existing_arch = load_json_dict(arch_file)
        merged_day = merge_edition_payloads(
            existing_arch,
            payload,
            yymmdd=yymmdd,
            keep_digest=False,
            merged_fps=merged_fps,
        )
        if merged_day.get("editions") or merged_day.get("digests") or existing_arch:
            write_json_file(arch_file, merged_day)
            archived_dates.append(yymmdd)
            archived_articles += len(merged_day.get("editions") or [])

    # 同步最新議題與系統狀態進歸檔分支
    today_topics = load_json_dict(data_root / "topics.json")
    arch_topics = load_json_dict(archive_dir / "topics.json")
    chosen_topics = _pick_newer_topics(arch_topics, today_topics)
    if chosen_topics:
        items = chosen_topics.get("topics") if isinstance(chosen_topics.get("topics"), list) else []
        chosen_topics = compact_topics_payload({
            "updated_at": chosen_topics.get("updated_at") or "",
            "topics": items[:MAX_ARCHIVED_TOPICS],
        })
        write_json_file(archive_dir / "topics.json", chosen_topics)

    today_status = load_json_dict(data_root / "system_status.json")
    arch_status = load_json_dict(archive_dir / "system_status.json")
    merged_status = merge_system_status(arch_status, today_status)
    if merged_status:
        merged_status["last_github_sync_at"] = now_iso
        write_json_file(archive_dir / "system_status.json", compact_system_status(merged_status))

    all_dates = sorted((d for d, _ in _iter_edition_files(archive_dir / "editions")), reverse=True)
    manifest = {
        "v": ARCHIVE_SCHEMA_VERSION,
        "updated_at": now_iso,
        "archived_dates": all_dates,
    }
    write_json_file(archive_dir / "manifest.json", manifest)

    return {
        "archived_dates": archived_dates,
        "archived_articles": archived_articles,
        "total_archive_days": len(all_dates),
        "updated_at": now_iso,
    }


def seed_workspace_from_branches(
    today_dir: Path,
    archive_dir: Path,
    work_docs_dir: Path,
    work_log_dir: Path,
    *,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    工作流起始時將「歸檔分支歷史單日檔」與「今日資料分支當日狀態」合併還原至本機工作目錄，
    確保管線起始的網址／指紋去重、二次合併、話題池與 24h 焦點完整銜接。
    """
    local_dt = (now_dt or now_taipei()).astimezone(_get_tz())
    today_yymmdd = local_dt.strftime("%y/%m/%d")
    data_root = _today_data_root(today_dir)

    work_docs_dir.mkdir(parents=True, exist_ok=True)
    work_log_dir.mkdir(parents=True, exist_ok=True)

    # 1. 複製歸檔分支單日檔案（與舊版 articles/ 相容）
    arch_editions = 0
    for yymmdd, fpath in _iter_edition_files(archive_dir / "editions"):
        dst = work_docs_dir / "editions" / yymmdd / "latest.json"
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(fpath, dst)
        arch_editions += 1

    if (archive_dir / "articles").is_dir():
        shutil.copytree(archive_dir / "articles", work_docs_dir / "articles", dirs_exist_ok=True)

    # 2. 合併今日資料分支的單日檔案（覆蓋或補充同日）
    today_editions = 0
    for yymmdd, fpath in _iter_edition_files(data_root / "editions"):
        dst = work_docs_dir / "editions" / yymmdd / "latest.json"
        merged_day = merge_edition_payloads(
            load_json_dict(dst),
            load_json_dict(fpath),
            yymmdd=yymmdd,
            keep_digest=True,
        )
        write_json_file(dst, merged_day)
        today_editions += 1

    # 3. 若有舊版 articles 目錄也納入本輪去重種子
    if (data_root / "articles").is_dir():
        shutil.copytree(data_root / "articles", work_docs_dir / "articles", dirs_exist_ok=True)

    # 4. 合併 topics.json / system_status.json / dedup_state.json / topic_candidate_pool.json
    chosen_topics = _pick_newer_topics(
        load_json_dict(archive_dir / "topics.json"),
        load_json_dict(data_root / "topics.json"),
    )
    if chosen_topics:
        write_json_file(work_docs_dir / "topics.json", chosen_topics)

    merged_status = merge_system_status(
        load_json_dict(archive_dir / "system_status.json"),
        load_json_dict(data_root / "system_status.json"),
    )
    if merged_status:
        write_json_file(work_docs_dir / "system_status.json", merged_status)

    dedup_data = load_json_dict(data_root / "dedup_state.json")
    if dedup_data:
        write_json_file(work_log_dir / "dedup_state.json", dedup_data)

    pool_data = load_json_dict(data_root / "topic_candidate_pool.json")
    if pool_data:
        write_json_file(work_log_dir / "topic_candidate_pool.json", pool_data)

    # 保留當日執行日誌
    today_log_src = today_dir / "output" / today_yymmdd
    if today_log_src.is_dir():
        shutil.copytree(today_log_src, work_log_dir / today_yymmdd, dirs_exist_ok=True)

    return {
        "seeded_archive_editions": arch_editions,
        "seeded_today_editions": today_editions,
        "has_topics": bool(chosen_topics),
        "has_status": bool(merged_status),
        "has_dedup": bool(dedup_data),
        "has_pool": bool(pool_data),
    }


def export_workspace_to_today_dir(
    work_docs_dir: Path,
    work_log_dir: Path,
    today_dir: Path,
    archive_dir: Path | None = None,
    *,
    now_dt: datetime | None = None,
    rollover_reset: bool = False,
) -> dict[str, Any]:
    """
    將本輪執行後的新資料寫入純資料結構之 `today_dir/data/`（不含任何前端 HTML/CSS/JS）。
    - `rollover_reset=True` 時，會先清空 `today_dir` 僅保留新的一天乾淨種子（並保留跨日去重與議題／狀態）。
    - 若本輪有 `append_update` 改寫了早於今日的舊日期單日檔，會一併同步回 `archive_dir/editions/...` 避免更新遺失。
    """
    local_dt = (now_dt or now_taipei()).astimezone(_get_tz())
    today_iso = local_dt.strftime("%Y-%m-%d")
    today_yymmdd = local_dt.strftime("%y/%m/%d")
    now_iso = local_dt.isoformat(timespec="seconds")

    # 先保留當日既有單日檔快照（含 data/ 與舊版 docs/），避免移除舊目錄或換日重置時遺失當日既有文章
    preserved_today_payload: dict[str, Any] = {}
    before_today_count = 0
    if today_dir.exists():
        for candidate_root in (today_dir / "data", today_dir / "docs"):
            candidate_file = candidate_root / "editions" / today_yymmdd / "latest.json"
            if candidate_file.is_file():
                preserved_today_payload = merge_edition_payloads(
                    preserved_today_payload or None,
                    load_json_dict(candidate_file),
                    yymmdd=today_yymmdd,
                    keep_digest=True,
                )
        if preserved_today_payload:
            before_today_count = len(preserved_today_payload.get("editions") or []) + len(
                preserved_today_payload.get("digests") or []
            )
    if rollover_reset and today_dir.exists():
        for entry in list(today_dir.iterdir()):
            if entry.name == ".git":
                continue
            if entry.is_dir() and not entry.is_symlink():
                shutil.rmtree(entry)
            else:
                entry.unlink()

    data_out = today_dir / "data"
    data_out.mkdir(parents=True, exist_ok=True)

    # 確保舊版前端碼不殘留在今日資料分支
    if (today_dir / "docs").exists():
        shutil.rmtree(today_dir / "docs")

    merged_fps_set: set[str] = set()
    dedup_src = load_json_dict(work_log_dir / "dedup_state.json")
    if isinstance(dedup_src.get("merged_fps"), dict):
        merged_fps_set = {str(k).strip() for k in dedup_src["merged_fps"].keys() if str(k).strip()}

    # 1. 今日單日檔（保留 digest 與 edition 結構分區與完整內文欄位）
    today_feed_src = work_docs_dir / "editions" / today_yymmdd / "latest.json"
    today_feed_dst = data_out / "editions" / today_yymmdd / "latest.json"
    today_src_payload = load_json_dict(today_feed_src) if today_feed_src.is_file() else {}
    src_today_count = len(unpack_edition_payload(today_src_payload)) if today_src_payload else 0
    today_article_count = 0
    base_today_payload = preserved_today_payload or load_json_dict(today_feed_dst)
    if today_src_payload or base_today_payload:
        merged_today = merge_edition_payloads(
            base_today_payload or None,
            today_src_payload or None,
            yymmdd=today_yymmdd,
            keep_digest=True,
            merged_fps=merged_fps_set,
        )
        write_json_file(today_feed_dst, merged_today)
        today_article_count = len(merged_today.get("editions") or []) + len(merged_today.get("digests") or [])
        if today_article_count < before_today_count:
            print(
                f"[警告] 今日 {today_yymmdd} 篇數由 {before_today_count} 降至 {today_article_count}（請檢查 merged_fps 或來源資料）。"
            )

    # 2. 若本輪有 append_update 改動過去日期的 edition，同步回 archive_dir
    updated_archive_dates: list[str] = []
    if archive_dir is not None and archive_dir.exists():
        for yymmdd, fpath in _iter_edition_files(work_docs_dir / "editions"):
            iso = _yymmdd_to_iso_date(yymmdd)
            if not iso or iso >= today_iso:
                continue
            arch_file = archive_dir / "editions" / yymmdd / "latest.json"
            existing_arch = load_json_dict(arch_file)
            candidate_arch = merge_edition_payloads(
                existing_arch,
                load_json_dict(fpath),
                yymmdd=yymmdd,
                keep_digest=False,
                merged_fps=merged_fps_set,
            )
            existing_norm = (
                existing_arch
                if int(existing_arch.get("v") or 0) == ARCHIVE_SCHEMA_VERSION
                else merge_edition_payloads(None, existing_arch, yymmdd=yymmdd, keep_digest=False, merged_fps=merged_fps_set)
            )
            if (candidate_arch.get("editions") or []) != (existing_norm.get("editions") or []) or (
                not existing_arch and candidate_arch.get("editions")
            ):
                if candidate_arch.get("editions") or existing_arch:
                    write_json_file(arch_file, candidate_arch)
                    updated_archive_dates.append(yymmdd)

    # 3. 寫入共用狀態檔（精簡 v2 結構）
    topics_src = load_json_dict(work_docs_dir / "topics.json")
    if topics_src:
        write_json_file(data_out / "topics.json", compact_topics_payload(topics_src))

    status_src = load_json_dict(work_docs_dir / "system_status.json")
    if status_src:
        status_src["active_date"] = today_iso
        write_json_file(data_out / "system_status.json", compact_system_status(status_src))

    if dedup_src:
        write_json_file(data_out / "dedup_state.json", dedup_src)

    pool_src = load_json_dict(work_log_dir / "topic_candidate_pool.json")
    if pool_src:
        write_json_file(data_out / "topic_candidate_pool.json", pool_src)

    alerts_src = work_docs_dir / "alerts.json"
    if alerts_src.is_file():
        shutil.copy2(alerts_src, data_out / "alerts.json")

    meta_prev = load_json_dict(data_out / "meta.json")
    write_json_file(
        data_out / "meta.json",
        {
            "active_date": today_iso,
            "updated_at": now_iso,
            "last_rollover_date": today_iso if rollover_reset else str(meta_prev.get("last_rollover_date") or ""),
            "today_article_count": today_article_count,
        },
    )

    # 僅保留當日日誌
    today_log_src = work_log_dir / today_yymmdd
    if today_log_src.is_dir():
        shutil.copytree(today_log_src, today_dir / "output" / today_yymmdd, dirs_exist_ok=True)

    return {
        "active_date": today_iso,
        "before_today_count": before_today_count,
        "src_today_count": src_today_count,
        "today_article_count": today_article_count,
        "updated_archive_dates": updated_archive_dates,
        "rollover_reset": rollover_reset,
    }


def assemble_pages_site(
    main_docs_dir: Path,
    archive_dir: Path,
    today_dir: Path,
    site_dir: Path,
    *,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    將 [主程式前端碼] + [歸檔分支按日單檔] + [今日分支當日 JSON] 整合成同源 GitHub Pages 發布目錄 `_site/`。
    """
    if site_dir.exists():
        shutil.rmtree(site_dir)
    site_dir.mkdir(parents=True, exist_ok=True)

    runtime_dirs = {"articles", "editions"}
    runtime_files = {"topics.json", "system_status.json", "intro_dashboard.json", "site.config.json", "publishers.json", "alerts.json"}

    # 1. 複製公版純前端資源
    if main_docs_dir.is_dir():
        for entry in main_docs_dir.iterdir():
            if entry.name in runtime_dirs or entry.name in runtime_files:
                continue
            dst = site_dir / entry.name
            if entry.is_dir():
                shutil.copytree(entry, dst, dirs_exist_ok=True)
            else:
                shutil.copy2(entry, dst)

    # 1b. 若啟用中的設定套件提供專屬前端覆寫（如 profiles/zh-tw/frontend），疊加覆寫
    shell_dir = get_frontend_shell_dir()
    if shell_dir is not None and shell_dir.is_dir():
        for entry in shell_dir.iterdir():
            if entry.name in runtime_dirs or entry.name in runtime_files:
                continue
            dst = site_dir / entry.name
            if entry.is_dir():
                shutil.copytree(entry, dst, dirs_exist_ok=True)
            else:
                shutil.copy2(entry, dst)

    # 2. 複製歸檔分支每日單檔（確保輸出一致為精簡 v2，相容舊版 articles/ 若存在）
    total_days: set[str] = set()
    for yymmdd, fpath in _iter_edition_files(archive_dir / "editions"):
        dst = site_dir / "editions" / yymmdd / "latest.json"
        raw_arch = load_json_dict(fpath)
        if int(raw_arch.get("v") or 0) == ARCHIVE_SCHEMA_VERSION:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(fpath, dst)
        else:
            write_json_file(dst, merge_edition_payloads(None, raw_arch, yymmdd=yymmdd, keep_digest=False))
        total_days.add(yymmdd)

    if (archive_dir / "articles").is_dir():
        shutil.copytree(archive_dir / "articles", site_dir / "articles", dirs_exist_ok=True)

    # 3. 疊加今日資料分支（若同日同時有歸檔與今日檔，依 fp 合併）
    data_root = _today_data_root(today_dir)
    for yymmdd, fpath in _iter_edition_files(data_root / "editions"):
        dst = site_dir / "editions" / yymmdd / "latest.json"
        merged_day = merge_edition_payloads(
            load_json_dict(dst),
            load_json_dict(fpath),
            yymmdd=yymmdd,
            keep_digest=True,
        )
        write_json_file(dst, merged_day)
        total_days.add(yymmdd)

    if (data_root / "articles").is_dir():
        shutil.copytree(data_root / "articles", site_dir / "articles", dirs_exist_ok=True)

    # 4. 合併 topics.json 與 system_status.json（精簡 v2，保留 ai_summary_24h 與完整 recent_editions）
    chosen_topics = _pick_newer_topics(
        load_json_dict(archive_dir / "topics.json"),
        load_json_dict(data_root / "topics.json"),
    )
    if chosen_topics:
        write_json_file(site_dir / "topics.json", chosen_topics)
    else:
        write_json_file(site_dir / "topics.json", {"v": ARCHIVE_SCHEMA_VERSION, "updated_at": ""})

    merged_status = merge_system_status(
        load_json_dict(archive_dir / "system_status.json"),
        load_json_dict(data_root / "system_status.json"),
    )
    sorted_days = sorted(total_days, reverse=True)
    if sorted_days:
        daily_usage_map = _clean_int_map(merged_status.get("daily_usage"), max_keys=MAX_DAILY_USAGE_DAYS)
        existing_recent = merged_status.get("recent_editions") if isinstance(merged_status.get("recent_editions"), list) else []
        by_date = {str(x.get("date")): x for x in existing_recent if isinstance(x, dict) and x.get("date")}
        rebuilt_recent: list[dict[str, Any]] = []
        for d in sorted_days[:MAX_RECENT_EDITIONS]:
            if d in by_date:
                entry = _compact_recent_edition_entry(by_date[d]) or {"date": d}
                c_key = str(entry.get("cycle_date") or d).strip() or d
                du_tok = int(daily_usage_map.get(c_key) or 0)
                if du_tok > 0:
                    entry["total_tokens"] = max(int(entry.get("total_tokens") or 0), du_tok)
                rebuilt_recent.append(entry)
            else:
                day_json = load_json_dict(site_dir / "editions" / d / "latest.json")
                unpacked = unpack_edition_payload(day_json)
                ed_cnt = sum(1 for x in unpacked if x.get("content_type") == "edition")
                dg_cnt = sum(1 for x in unpacked if x.get("content_type") == "digest")
                entry = {"date": d}
                if ed_cnt:
                    entry["edition_count"] = ed_cnt
                if dg_cnt:
                    entry["digest_count"] = dg_cnt
                du_tok = int(daily_usage_map.get(d) or 0)
                if du_tok > 0:
                    entry["total_tokens"] = du_tok
                upd_ts = str(day_json.get("updated_at") or day_json.get("generated_at") or "").strip()
                if upd_ts:
                    entry["generated_at"] = upd_ts
                rebuilt_recent.append(entry)
        merged_status["recent_editions"] = rebuilt_recent
        cur_latest = merged_status.get("latest_edition") if isinstance(merged_status.get("latest_edition"), dict) else {}
        if not cur_latest or str(rebuilt_recent[0].get("date") or "") > str(cur_latest.get("date") or ""):
            merged_status["latest_edition"] = rebuilt_recent[0]
    merged_status.setdefault("updated_at", (now_dt or now_taipei()).astimezone(_get_tz()).isoformat(timespec="seconds"))
    write_json_file(site_dir / "system_status.json", compact_system_status(merged_status))

    export_public_site_config(site_dir.resolve())

    alerts_today_file = data_root / "alerts.json"
    if alerts_today_file.is_file():
        shutil.copy2(alerts_today_file, site_dir / "alerts.json")

    (site_dir / ".nojekyll").write_text("", encoding="utf-8")

    days_summary: dict[str, dict[str, int]] = {}
    for d in sorted_days:
        day_json = load_json_dict(site_dir / "editions" / d / "latest.json")
        unpacked = unpack_edition_payload(day_json)
        days_summary[d] = {
            "editions": sum(1 for x in unpacked if x.get("content_type") == "edition"),
            "digests": sum(1 for x in unpacked if x.get("content_type") == "digest"),
        }

    return {
        "site_dir": site_dir.as_posix(),
        "total_edition_days": len(sorted_days),
        "latest_date": sorted_days[0] if sorted_days else "",
        "days_summary": days_summary,
    }


def init_data_branches(
    today_dir: Path,
    archive_dir: Path,
    *,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    以冪等方式初始化空白的 `pages_publisher`（today_dir）與 `archive_data`（archive_dir）結構。
    僅於對應檔案不存在時寫入初始骨架，絕不覆蓋既有新聞歸檔或當日紀錄。
    """
    dt = (now_dt or now_taipei()).astimezone(_get_tz())
    today_iso = dt.date().isoformat()
    now_iso = dt.isoformat(timespec="seconds")

    archive_dir.mkdir(parents=True, exist_ok=True)
    today_dir.mkdir(parents=True, exist_ok=True)

    archive_created: list[str] = []
    if not (archive_dir / "manifest.json").is_file():
        write_json_file(archive_dir / "manifest.json", {"v": ARCHIVE_SCHEMA_VERSION, "days": {}, "updated_at": now_iso})
        archive_created.append("manifest.json")
    if not (archive_dir / "topics.json").is_file():
        write_json_file(archive_dir / "topics.json", {"v": ARCHIVE_SCHEMA_VERSION, "updated_at": now_iso})
        archive_created.append("topics.json")
    if not (archive_dir / "system_status.json").is_file():
        write_json_file(
            archive_dir / "system_status.json",
            {"v": ARCHIVE_SCHEMA_VERSION, "updated_at": now_iso, "recent_editions": []},
        )
        archive_created.append("system_status.json")
    ed_keep = archive_dir / "editions" / ".gitkeep"
    if not (archive_dir / "editions").is_dir():
        ed_keep.parent.mkdir(parents=True, exist_ok=True)
        ed_keep.write_text("", encoding="utf-8")
        archive_created.append("editions/.gitkeep")

    data_root = today_dir / "data"
    data_root.mkdir(parents=True, exist_ok=True)
    today_created: list[str] = []
    if not (data_root / "meta.json").is_file():
        write_json_file(
            data_root / "meta.json",
            {
                "active_date": today_iso,
                "updated_at": now_iso,
                "last_rollover_date": "",
                "today_article_count": 0,
            },
        )
        today_created.append("data/meta.json")
    if not (data_root / "topics.json").is_file():
        write_json_file(data_root / "topics.json", {"v": ARCHIVE_SCHEMA_VERSION, "updated_at": now_iso})
        today_created.append("data/topics.json")
    if not (data_root / "system_status.json").is_file():
        write_json_file(
            data_root / "system_status.json",
            {"v": ARCHIVE_SCHEMA_VERSION, "active_date": today_iso, "updated_at": now_iso},
        )
        today_created.append("data/system_status.json")
    td_keep = data_root / "editions" / ".gitkeep"
    if not (data_root / "editions").is_dir():
        td_keep.parent.mkdir(parents=True, exist_ok=True)
        td_keep.write_text("", encoding="utf-8")
        today_created.append("data/editions/.gitkeep")

    return {
        "active_date": today_iso,
        "archive_created": archive_created,
        "today_created": today_created,
    }


def _pack_recovery_payload(bundle: dict[str, Any]) -> list[str]:
    raw_bytes = json.dumps(bundle, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    compressed = gzip.compress(raw_bytes, compresslevel=9)
    b64 = base64.b64encode(compressed).decode("ascii")
    return _chunk_text(b64, RECOVERY_CHUNK_SIZE)


def _unpack_recovery_payload(chunks: list[str]) -> dict[str, Any]:
    b64 = "".join(chunks)
    if not b64:
        return {}
    raw_bytes = gzip.decompress(base64.b64decode(b64))
    parsed = json.loads(raw_bytes.decode("utf-8"))
    return parsed if isinstance(parsed, dict) else {}


def build_recovery_bundle_from_dirs(
    today_dir: Path,
    archive_dir: Path,
    *,
    needs_archive_push: bool,
    needs_today_push: bool,
    needs_orphan_reset: bool,
    failed_targets: list[str] | None = None,
    error_message: str = "",
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """收集尚未成功推送至 GitHub 的歸檔單日檔與今日完整狀態，組成精簡救援包。"""
    now_iso = (now_dt or now_taipei()).astimezone(_get_tz()).isoformat(timespec="seconds")
    data_root = _today_data_root(today_dir)

    today_editions: dict[str, dict[str, Any]] = {}
    for yymmdd, fpath in _iter_edition_files(data_root / "editions"):
        today_editions[yymmdd] = load_json_dict(fpath)

    archive_editions: dict[str, dict[str, Any]] = {}
    if needs_archive_push or needs_orphan_reset:
        for yymmdd, fpath in _iter_edition_files(archive_dir / "editions"):
            archive_editions[yymmdd] = load_json_dict(fpath)

    return {
        "schemaVersion": 1,
        "saved_at": now_iso,
        "needs_archive_push": bool(needs_archive_push),
        "needs_today_push": bool(needs_today_push),
        "needs_orphan_reset": bool(needs_orphan_reset),
        "failed_targets": list(failed_targets or []),
        "error": str(error_message or "")[:400],
        "today": {
            "meta": load_json_dict(data_root / "meta.json"),
            "system_status": load_json_dict(data_root / "system_status.json"),
            "topics": load_json_dict(data_root / "topics.json"),
            "dedup_state": load_json_dict(data_root / "dedup_state.json"),
            "topic_candidate_pool": load_json_dict(data_root / "topic_candidate_pool.json"),
            "editions": today_editions,
        },
        "archive": {
            "manifest": load_json_dict(archive_dir / "manifest.json"),
            "system_status": load_json_dict(archive_dir / "system_status.json"),
            "topics": load_json_dict(archive_dir / "topics.json"),
            "editions": archive_editions,
        },
    }


def save_recovery_bundle(
    today_dir: Path,
    archive_dir: Path,
    *,
    needs_archive_push: bool,
    needs_today_push: bool,
    needs_orphan_reset: bool,
    failed_targets: list[str] | None = None,
    error_message: str = "",
    client: Any | None = None,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """Git 推送失敗時將未落地資料以 gzip+base64 分塊暫存至 Firestore `stage_cache`。"""
    if client is None:
        from tools.tool_firestore import get_firestore_client, is_firestore_credentials_present

        if not is_firestore_credentials_present(require_write=True):
            return {"saved": False, "reason": "firestore_not_configured"}
        client = get_firestore_client(require_write=True)

    bundle = build_recovery_bundle_from_dirs(
        today_dir,
        archive_dir,
        needs_archive_push=needs_archive_push,
        needs_today_push=needs_today_push,
        needs_orphan_reset=needs_orphan_reset,
        failed_targets=failed_targets,
        error_message=error_message,
        now_dt=now_dt,
    )
    chunks = _pack_recovery_payload(bundle)
    now_iso = bundle["saved_at"]

    docs_to_save: list[tuple[str, dict[str, Any]]] = [
        (
            f"{RECOVERY_CHUNK_PREFIX}{idx:03d}",
            {
                "chunk_key": f"{RECOVERY_CHUNK_PREFIX}{idx:03d}",
                "value": chunk,
                "updated_at": now_iso,
            },
        )
        for idx, chunk in enumerate(chunks)
    ]
    meta_obj = {
        "status": "pending",
        "chunk_count": len(chunks),
        "needs_archive_push": bundle["needs_archive_push"],
        "needs_today_push": bundle["needs_today_push"],
        "needs_orphan_reset": bundle["needs_orphan_reset"],
        "failed_targets": bundle["failed_targets"],
        "error": bundle["error"],
        "saved_at": now_iso,
    }
    docs_to_save.append(
        (
            RECOVERY_META_DOC_ID,
            {
                "chunk_key": RECOVERY_META_DOC_ID,
                "value": json.dumps(meta_obj, ensure_ascii=False, separators=(",", ":")),
                "updated_at": now_iso,
            },
        )
    )

    new_ids = {k for k, _ in docs_to_save}
    existing_docs = client.list_collection_docs("stage_cache") or []
    stale_ids = [
        str(d.get("_doc_id") or d.get("chunk_key") or "").strip()
        for d in existing_docs
        if str(d.get("_doc_id") or d.get("chunk_key") or "").startswith(RECOVERY_CHUNK_PREFIX)
        and str(d.get("_doc_id") or d.get("chunk_key") or "") not in new_ids
    ]

    client.upsert_documents("stage_cache", docs_to_save)
    if stale_ids:
        client.delete_documents("stage_cache", stale_ids)

    return {"saved": True, "chunk_count": len(chunks), **meta_obj}


def load_and_apply_recovery_bundle(
    today_dir: Path,
    archive_dir: Path,
    *,
    client: Any | None = None,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    工作流起始時僅做 1 次輕量檢查 `stage_cache/git_push_recovery_meta`：
    - 若無待救援暫存：立即回傳 `has_recovery=False`，零額外讀取。
    - 若存在待救援暫存：讀取分塊並合併進 `today_dir` 與 `archive_dir`，確保下一次一併補推。
    """
    if client is None:
        from tools.tool_firestore import get_firestore_client, is_firestore_credentials_present

        if not is_firestore_credentials_present(require_write=True):
            return {"has_recovery": False, "reason": "firestore_not_configured"}
        client = get_firestore_client(require_write=True)

    meta_doc = client.get_document("stage_cache", RECOVERY_META_DOC_ID)
    if not isinstance(meta_doc, dict) or not meta_doc.get("value"):
        return {"has_recovery": False}

    try:
        meta = json.loads(str(meta_doc["value"]))
    except Exception:
        return {"has_recovery": False}

    if not isinstance(meta, dict) or meta.get("status") != "pending":
        return {"has_recovery": False}

    chunk_count = int(meta.get("chunk_count") or 0)
    chunks: list[str] = []
    for idx in range(chunk_count):
        doc = client.get_document("stage_cache", f"{RECOVERY_CHUNK_PREFIX}{idx:03d}")
        if not isinstance(doc, dict) or "value" not in doc:
            return {"has_recovery": False, "error": f"missing_recovery_chunk_{idx:03d}"}
        chunks.append(str(doc.get("value") or ""))

    bundle = _unpack_recovery_payload(chunks)
    if not bundle:
        return {"has_recovery": False, "error": "empty_recovery_bundle"}

    merged_fps = _collect_merged_fps_from_dir(today_dir)
    today_bundle = bundle.get("today") if isinstance(bundle.get("today"), dict) else {}
    rec_dedup = today_bundle.get("dedup_state") if isinstance(today_bundle.get("dedup_state"), dict) else {}
    if isinstance(rec_dedup.get("merged_fps"), dict):
        merged_fps |= {str(k).strip() for k in rec_dedup["merged_fps"].keys() if str(k).strip()}

    # 1. 合併還原 archive_dir
    arch_bundle = bundle.get("archive") if isinstance(bundle.get("archive"), dict) else {}
    arch_editions = arch_bundle.get("editions") if isinstance(arch_bundle.get("editions"), dict) else {}
    restored_archive_dates: list[str] = []
    for yymmdd, payload in arch_editions.items():
        if not _DATE_DIR_RE.fullmatch(str(yymmdd)):
            continue
        arch_file = archive_dir / "editions" / yymmdd / "latest.json"
        merged_day = merge_edition_payloads(
            load_json_dict(arch_file),
            payload,
            yymmdd=yymmdd,
            keep_digest=False,
            merged_fps=merged_fps,
        )
        write_json_file(arch_file, merged_day)
        restored_archive_dates.append(yymmdd)

    arch_topics = _pick_newer_topics(
        load_json_dict(archive_dir / "topics.json"),
        arch_bundle.get("topics") if isinstance(arch_bundle.get("topics"), dict) else None,
    )
    if arch_topics:
        write_json_file(archive_dir / "topics.json", arch_topics)

    arch_status = merge_system_status(
        load_json_dict(archive_dir / "system_status.json"),
        arch_bundle.get("system_status") if isinstance(arch_bundle.get("system_status"), dict) else None,
    )
    if arch_status:
        write_json_file(archive_dir / "system_status.json", arch_status)

    # 2. 合併還原 today_dir/data
    data_out = today_dir / "data"
    data_out.mkdir(parents=True, exist_ok=True)
    today_editions = today_bundle.get("editions") if isinstance(today_bundle.get("editions"), dict) else {}
    restored_today_dates: list[str] = []
    for yymmdd, payload in today_editions.items():
        if not _DATE_DIR_RE.fullmatch(str(yymmdd)):
            continue
        today_file = data_out / "editions" / yymmdd / "latest.json"
        merged_day = merge_edition_payloads(
            load_json_dict(today_file),
            payload,
            yymmdd=yymmdd,
            keep_digest=True,
            merged_fps=merged_fps,
        )
        write_json_file(today_file, merged_day)
        restored_today_dates.append(yymmdd)

    chosen_topics = _pick_newer_topics(
        load_json_dict(data_out / "topics.json"),
        today_bundle.get("topics") if isinstance(today_bundle.get("topics"), dict) else None,
    )
    if chosen_topics:
        write_json_file(data_out / "topics.json", chosen_topics)

    merged_status = merge_system_status(
        load_json_dict(data_out / "system_status.json"),
        today_bundle.get("system_status") if isinstance(today_bundle.get("system_status"), dict) else None,
    )
    if merged_status:
        write_json_file(data_out / "system_status.json", merged_status)

    merged_dedup = _merge_dedup_states(load_json_dict(data_out / "dedup_state.json"), rec_dedup)
    if merged_dedup.get("reviewed_pairs") or merged_dedup.get("merged_fps"):
        write_json_file(data_out / "dedup_state.json", merged_dedup)

    merged_pool = _merge_topic_pools(
        load_json_dict(data_out / "topic_candidate_pool.json"),
        today_bundle.get("topic_candidate_pool") if isinstance(today_bundle.get("topic_candidate_pool"), dict) else None,
    )
    if merged_pool.get("items"):
        write_json_file(data_out / "topic_candidate_pool.json", merged_pool)

    rec_meta = today_bundle.get("meta") if isinstance(today_bundle.get("meta"), dict) else {}
    cur_meta = load_json_dict(data_out / "meta.json")
    rec_key = (str(rec_meta.get("active_date") or ""), str(rec_meta.get("updated_at") or ""))
    cur_key = (str(cur_meta.get("active_date") or ""), str(cur_meta.get("updated_at") or ""))
    if rec_meta and rec_key >= cur_key:
        write_json_file(data_out / "meta.json", rec_meta)

    roll_after_restore = detect_rollover(today_dir, now_dt=now_dt)
    raw_needs_orphan = bool(bundle.get("needs_orphan_reset"))
    effective_needs_orphan = raw_needs_orphan and bool(roll_after_restore.get("needs_rollover"))
    orphan_downgraded = bool(raw_needs_orphan and not effective_needs_orphan)
    effective_needs_today = bool(bundle.get("needs_today_push")) or orphan_downgraded

    return {
        "has_recovery": True,
        "needs_archive_push": bool(bundle.get("needs_archive_push")),
        "needs_today_push": effective_needs_today,
        "needs_orphan_reset": effective_needs_orphan,
        "orphan_downgraded": orphan_downgraded,
        "restored_archive_dates": restored_archive_dates,
        "restored_today_dates": restored_today_dates,
        "saved_at": bundle.get("saved_at", ""),
    }


def clear_recovery_bundle(*, client: Any | None = None) -> dict[str, Any]:
    """待補推資料成功落地至 GitHub 後，清空 Firestore 救援暫存分塊與旗標。"""
    if client is None:
        from tools.tool_firestore import get_firestore_client, is_firestore_credentials_present

        if not is_firestore_credentials_present(require_write=True):
            return {"cleared": False, "reason": "firestore_not_configured"}
        client = get_firestore_client(require_write=True)

    existing_docs = client.list_collection_docs("stage_cache") or []
    remove_ids = [
        str(d.get("_doc_id") or d.get("chunk_key") or "").strip()
        for d in existing_docs
        if str(d.get("_doc_id") or d.get("chunk_key") or "").startswith(RECOVERY_CHUNK_PREFIX)
    ]
    if remove_ids:
        client.delete_documents("stage_cache", remove_ids)
    return {"cleared": True, "deleted_docs": len(remove_ids)}


def _write_gh_outputs(path_str: str, kv: dict[str, Any]) -> None:
    if not path_str:
        return
    with open(path_str, "a", encoding="utf-8") as fh:
        for k, v in kv.items():
            if isinstance(v, bool):
                val = "true" if v else "false"
            else:
                val = str(v)
            fh.write(f"{k}={val}\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="GitHub 三分支滾動歸檔、Pages 整合與 Firestore 推送失敗救援工具")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_recover = sub.add_parser("recover-check", help="檢查並合併還原 Firestore 中上次失敗的暫存救援包")
    p_recover.add_argument("--today-dir", required=True)
    p_recover.add_argument("--archive-dir", required=True)
    p_recover.add_argument("--github-output", default="")

    p_seed = sub.add_parser("seed", help="從歸檔分支與今日分支還原工作目錄供去重與管線續接")
    p_seed.add_argument("--today-dir", required=True)
    p_seed.add_argument("--archive-dir", required=True)
    p_seed.add_argument("--work-docs", default="docs")
    p_seed.add_argument("--work-logs", default="output")
    p_seed.add_argument("--github-output", default="")

    p_rollover = sub.add_parser("prepare-rollover", help="檢查台北換日並合併精簡前一日資料進歸檔分支")
    p_rollover.add_argument("--today-dir", required=True)
    p_rollover.add_argument("--archive-dir", required=True)
    p_rollover.add_argument("--force", action="store_true")
    p_rollover.add_argument("--github-output", default="")

    p_export = sub.add_parser("export-today", help="輸出本輪最新資料至純資料結構之今日分支目錄")
    p_export.add_argument("--work-docs", default="docs")
    p_export.add_argument("--work-logs", default="output")
    p_export.add_argument("--today-dir", required=True)
    p_export.add_argument("--archive-dir", default="")
    p_export.add_argument("--rollover-reset", action="store_true")
    p_export.add_argument("--github-output", default="")

    p_site = sub.add_parser("assemble-site", help="整合主程式前端碼＋歸檔分支＋今日分支成 _site/")
    p_site.add_argument("--main-docs", default="docs")
    p_site.add_argument("--archive-dir", required=True)
    p_site.add_argument("--today-dir", required=True)
    p_site.add_argument("--site-dir", required=True)

    p_save_rec = sub.add_parser("save-recovery", help="Git 推送失敗時將待落地資料暫存進 Firestore")
    p_save_rec.add_argument("--today-dir", required=True)
    p_save_rec.add_argument("--archive-dir", required=True)
    p_save_rec.add_argument("--needs-archive-push", action="store_true")
    p_save_rec.add_argument("--needs-today-push", action="store_true")
    p_save_rec.add_argument("--needs-orphan-reset", action="store_true")
    p_save_rec.add_argument("--failed-targets", default="")
    p_save_rec.add_argument("--error-message", default="")

    sub.add_parser("clear-recovery", help="確認推送全部成功後清空 Firestore 救援暫存")

    p_check = sub.add_parser("check-schedule-fallback", help="檢查前次執行是否在一小時內以決定備援排程是否略過")
    p_check.add_argument("--today-dir", required=True)
    p_check.add_argument("--max-age-minutes", type=int, default=60)
    p_check.add_argument("--github-output", default="")

    p_init = sub.add_parser("init-branches", help="初始化空白的 pages_publisher 與 archive_data 目錄結構（不覆寫既有資料）")
    p_init.add_argument("--today-dir", required=True)
    p_init.add_argument("--archive-dir", required=True)
    p_init.add_argument("--github-output", default="")

    p_prof = sub.add_parser("resolve-profile-env", help="讀取生效站點設定並輸出 TZ 與 Profile 資訊給工作流")
    p_prof.add_argument("--github-output", default="")
    p_prof.add_argument("--github-env", default="")

    args = parser.parse_args()
    out: dict[str, Any] = {}

    if args.cmd == "recover-check":
        out = load_and_apply_recovery_bundle(Path(args.today_dir), Path(args.archive_dir))
        _write_gh_outputs(
            args.github_output,
            {
                "has_recovery": bool(out.get("has_recovery")),
                "recovery_needs_archive": bool(out.get("needs_archive_push")),
                "recovery_needs_today": bool(out.get("needs_today_push")),
                "recovery_needs_orphan": bool(out.get("needs_orphan_reset")),
            },
        )
    elif args.cmd == "seed":
        roll = detect_rollover(Path(args.today_dir))
        out = seed_workspace_from_branches(
            Path(args.today_dir),
            Path(args.archive_dir),
            Path(args.work_docs),
            Path(args.work_logs),
        )
        out["rollover"] = roll
        _write_gh_outputs(
            args.github_output,
            {
                "needs_rollover": bool(roll.get("needs_rollover")),
                "active_date": roll.get("active_date", ""),
                "today_iso": roll.get("today_iso", ""),
            },
        )
    elif args.cmd == "prepare-rollover":
        roll = detect_rollover(Path(args.today_dir))
        do_consolidate = bool(args.force or roll.get("needs_rollover"))
        do_orphan_reset = bool(roll.get("needs_rollover"))
        if do_consolidate:
            res = consolidate_past_days_to_archive(Path(args.today_dir), Path(args.archive_dir))
            out = {"did_consolidate": True, "orphan_reset_allowed": do_orphan_reset, "rollover": roll, **res}
        else:
            out = {"did_consolidate": False, "orphan_reset_allowed": False, "rollover": roll}
        _write_gh_outputs(
            args.github_output,
            {
                "needs_archive_push": do_consolidate,
                "needs_orphan_reset": do_orphan_reset,
            },
        )
    elif args.cmd == "export-today":
        arch_path = Path(args.archive_dir) if args.archive_dir else None
        out = export_workspace_to_today_dir(
            Path(args.work_docs),
            Path(args.work_logs),
            Path(args.today_dir),
            archive_dir=arch_path,
            rollover_reset=bool(args.rollover_reset),
        )
        _write_gh_outputs(
            args.github_output,
            {
                "archive_updated_by_append": bool(out.get("updated_archive_dates")),
            },
        )
    elif args.cmd == "assemble-site":
        out = assemble_pages_site(
            Path(args.main_docs),
            Path(args.archive_dir),
            Path(args.today_dir),
            Path(args.site_dir),
        )
    elif args.cmd == "save-recovery":
        targets = [x.strip() for x in args.failed_targets.split(",") if x.strip()]
        out = save_recovery_bundle(
            Path(args.today_dir),
            Path(args.archive_dir),
            needs_archive_push=bool(args.needs_archive_push),
            needs_today_push=bool(args.needs_today_push),
            needs_orphan_reset=bool(args.needs_orphan_reset),
            failed_targets=targets,
            error_message=args.error_message,
        )
    elif args.cmd == "clear-recovery":
        out = clear_recovery_bundle()
    elif args.cmd == "check-schedule-fallback":
        out = check_schedule_fallback(
            Path(args.today_dir),
            max_age_minutes=int(args.max_age_minutes or 60),
        )
        _write_gh_outputs(
            args.github_output,
            {
                "skip_schedule": bool(out.get("skip_schedule")),
                "elapsed_minutes": out.get("elapsed_minutes", 0),
            },
        )
    elif args.cmd == "init-branches":
        out = init_data_branches(Path(args.today_dir), Path(args.archive_dir))
        _write_gh_outputs(
            args.github_output,
            {
                "archive_initialized": bool(out.get("archive_created")),
                "today_initialized": bool(out.get("today_created")),
            },
        )
    elif args.cmd == "resolve-profile-env":
        ctx = get_region_context()
        tz_name = get_timezone_name()
        out = {
            "timezone": tz_name,
            "region_id": ctx.get("region_id", ""),
            "prompt_profile": ctx.get("prompt_profile", "generic"),
            "config_path": str(resolve_site_config_path()),
        }
        _write_gh_outputs(args.github_output, out)
        _write_gh_outputs(args.github_env, {"TZ": tz_name})

    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
