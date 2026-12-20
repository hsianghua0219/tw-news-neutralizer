"""
GitHub Actions 工作流 -> Cloudflare Workers KV 主動推送補充快取腳本。

架構職責：
- GitHub 每日兩次靜態歸檔（11:45 / 19:15）為前端主力資料來源。
- 本腳本僅在工作流執行時將「尚未歸檔文章」、「更新後議題」與「24 小時焦點／同步中繼」增量推送至 Cloudflare KV，
  Cloudflare Worker 完全不連線 Cloud Firestore，亦不持有任何 Firebase 憑證。
- 先向 Worker 查詢 `GET /internal/versions` 比對 `v` 版本號，只推送新增或內容改寫後的項目；
  若 Worker 短暫異常，預設僅列印警告並正常結束，絕不阻斷主力 GitHub 歸檔。
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
from typing import Any

import requests

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from tools.tool_ai import now_taipei
from tools.tool_firestore import (
    get_firestore_client,
    is_firestore_configured,
    to_cache_version_token,
    to_firestore_doc_id,
)

DEFAULT_CHUNK_MAX_BYTES = 2_500_000
DEFAULT_TIMEOUT_SEC = 20


def resolve_cloudflare_push_config() -> tuple[str, str]:
    base_url = (
        str(os.environ.get("CLOUDFLARE_CACHE_BASE_URL") or "").strip()
        or str(os.environ.get("FIREBASE_CACHE_BASE_URL") or "").strip()
    ).rstrip("/")
    push_token = str(os.environ.get("CLOUDFLARE_PUSH_TOKEN") or "").strip()
    return base_url, push_token


def build_push_snapshot(
    client: Any,
    *,
    existing_versions: dict[str, Any] | None = None,
    force: bool = False,
) -> dict[str, Any]:
    """
    從 Firestore 收集補充快取內容並過濾內部欄位，同時依既有版本號做增量篩選。
    """
    sync_meta = client.get_sync_meta() or {}
    raw_status = client.get_document("system_status", "main")
    system_status: dict[str, Any] | None = None
    if isinstance(raw_status, dict):
        system_status = {k: v for k, v in raw_status.items() if k != "_doc_id"}
        if sync_meta.get("last_github_sync_at") and not system_status.get("last_github_sync_at"):
            system_status["last_github_sync_at"] = sync_meta["last_github_sync_at"]

    raw_articles = client.list_collection_docs("articles") or []
    raw_topics = client.list_collection_docs("topics") or []

    known_art_versions = (
        existing_versions.get("articles", {})
        if isinstance(existing_versions, dict) and isinstance(existing_versions.get("articles"), dict)
        else {}
    )
    known_topic_versions = (
        existing_versions.get("topics", {})
        if isinstance(existing_versions, dict) and isinstance(existing_versions.get("topics"), dict)
        else {}
    )

    articles_index: list[dict[str, str]] = []
    articles_to_push: list[dict[str, Any]] = []
    seen_art_ids: set[str] = set()

    for doc in raw_articles:
        if not isinstance(doc, dict):
            continue
        fp = str(doc.get("fp") or "").strip()
        if not fp:
            continue
        if str(doc.get("synced_to_github") or "").strip() == "1":
            continue
        doc_id = str(doc.get("_doc_id") or to_firestore_doc_id(fp)).strip()
        if not doc_id or doc_id in seen_art_ids:
            continue
        seen_art_ids.add(doc_id)

        ver = to_cache_version_token(
            doc.get("updated_at") or doc.get("generated_at") or doc.get("published_at") or ""
        ) or "1"
        articles_index.append({"id": doc_id, "fp": fp, "v": ver})

        if force or str(known_art_versions.get(doc_id) or "") != ver:
            clean = {k: v for k, v in doc.items() if k not in {"_doc_id", "synced_to_github"}}
            clean["_fromFirestore"] = True
            articles_to_push.append({"id": doc_id, "v": ver, "data": clean})

    topics_index: list[dict[str, str]] = []
    topics_to_push: list[dict[str, Any]] = []
    seen_topic_ids: set[str] = set()

    for doc in raw_topics:
        if not isinstance(doc, dict):
            continue
        tid = str(doc.get("id") or "").strip()
        if not tid and not doc.get("issue_title"):
            continue
        doc_id = str(doc.get("_doc_id") or to_firestore_doc_id(tid)).strip()
        if not doc_id or doc_id in seen_topic_ids:
            continue
        seen_topic_ids.add(doc_id)

        ver = to_cache_version_token(doc.get("updated_at") or doc.get("created_at") or "") or "1"
        topics_index.append({"id": doc_id, "v": ver})

        if force or str(known_topic_versions.get(doc_id) or "") != ver:
            clean = {k: v for k, v in doc.items() if k != "_doc_id"}
            topics_to_push.append({"id": doc_id, "v": ver, "data": clean})

    manifest = {
        "syncMeta": {str(k): str(v) for k, v in sync_meta.items() if str(k).strip()},
        "systemStatus": system_status,
        "articlesIndex": articles_index,
        "topicsIndex": topics_index,
        "generatedAt": now_taipei().isoformat(timespec="seconds"),
    }

    return {
        "manifest": manifest,
        "articles": articles_to_push,
        "topics": topics_to_push,
        "stats": {
            "total_unarchived_articles": len(articles_index),
            "total_topics": len(topics_index),
            "push_articles": len(articles_to_push),
            "push_topics": len(topics_to_push),
        },
    }


def _fetch_remote_versions(
    session: Any,
    base_url: str,
    push_token: str,
    timeout_sec: int = DEFAULT_TIMEOUT_SEC,
) -> dict[str, Any]:
    try:
        res = session.get(
            f"{base_url}/internal/versions",
            headers={
                "Authorization": f"Bearer {push_token}",
                "Accept": "application/json",
            },
            timeout=timeout_sec,
        )
        if res.status_code == 200:
            data = res.json()
            if isinstance(data, dict):
                return data
    except Exception:
        pass
    return {"articles": {}, "topics": {}}


def _chunk_items(items: list[dict[str, Any]], max_bytes: int = DEFAULT_CHUNK_MAX_BYTES) -> list[list[dict[str, Any]]]:
    if not items:
        return []
    chunks: list[list[dict[str, Any]]] = []
    current: list[dict[str, Any]] = []
    current_bytes = 0
    for item in items:
        item_bytes = len(json.dumps(item, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        if current and current_bytes + item_bytes > max_bytes:
            chunks.append(current)
            current = [item]
            current_bytes = item_bytes
        else:
            current.append(item)
            current_bytes += item_bytes
    if current:
        chunks.append(current)
    return chunks


def push_cloudflare_cache(
    *,
    force: bool = False,
    chunk_max_bytes: int = DEFAULT_CHUNK_MAX_BYTES,
    timeout_sec: int = DEFAULT_TIMEOUT_SEC,
    session: Any | None = None,
) -> dict[str, Any]:
    base_url, push_token = resolve_cloudflare_push_config()
    if not base_url or not push_token:
        return {
            "pushed": False,
            "reason": "cloudflare_push_not_configured",
            "has_base_url": bool(base_url),
            "has_push_token": bool(push_token),
        }

    if not is_firestore_configured(require_write=False):
        return {"pushed": False, "reason": "firestore_not_configured"}

    http = session or requests.Session()
    headers = {
        "Authorization": f"Bearer {push_token}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    existing_versions = {} if force else _fetch_remote_versions(http, base_url, push_token, timeout_sec=timeout_sec)
    client = get_firestore_client(require_write=False)
    snapshot = build_push_snapshot(client, existing_versions=existing_versions, force=force)

    art_chunks = _chunk_items(snapshot["articles"], max_bytes=chunk_max_bytes)
    topic_chunks = _chunk_items(snapshot["topics"], max_bytes=chunk_max_bytes)

    payloads: list[dict[str, Any]] = []
    for chunk in art_chunks:
        payloads.append({"articles": chunk, "topics": []})
    for chunk in topic_chunks:
        payloads.append({"articles": [], "topics": chunk})

    # manifest 放在最後一筆一起生效，確保前端拿到新目錄時對應單篇已存在於 KV；舊項目不主動刪除，交由 KV 時限自動失效
    if payloads:
        payloads[-1]["manifest"] = snapshot["manifest"]
    else:
        payloads.append(
            {
                "articles": [],
                "topics": [],
                "manifest": snapshot["manifest"],
            }
        )

    wrote_articles = 0
    wrote_topics = 0

    for idx, payload in enumerate(payloads, start=1):
        res = http.post(
            f"{base_url}/internal/push",
            headers=headers,
            json=payload,
            timeout=timeout_sec,
        )
        if res.status_code >= 400:
            detail = (getattr(res, "text", "") or "")[:200]
            raise RuntimeError(f"Cloudflare push HTTP {res.status_code} on batch {idx}/{len(payloads)}: {detail}")
        try:
            body = res.json()
        except Exception:
            body = {}
        if isinstance(body, dict):
            wrote_articles += int(body.get("wroteArticles") or 0)
            wrote_topics += int(body.get("wroteTopics") or 0)

    return {
        "pushed": True,
        "batches": len(payloads),
        "wrote_articles": wrote_articles,
        "wrote_topics": wrote_topics,
        **snapshot["stats"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="推送 Firestore 暫存補充快取至 Cloudflare Workers KV")
    parser.add_argument("--force", action="store_true", help="忽略遠端版本比對，強制重推所有暫存文章與議題")
    parser.add_argument("--post-sync", action="store_true", help="每日兩次歸檔完成後刷新 manifest 目錄與 sync_meta（舊單篇快取依 TTL 自動失效）")
    parser.add_argument("--strict", action="store_true", help="推送失敗時回傳非零結束碼（預設僅警告不阻斷主流程）")
    args = parser.parse_args()

    try:
        result = push_cloudflare_cache(force=args.force)
    except Exception as exc:
        err_result = {"pushed": False, "error": str(exc)}
        print(f"[警告] 推送 Cloudflare 補充快取失敗（不影響每日兩次 GitHub 靜態歸檔）：{exc}")
        print(json.dumps(err_result, ensure_ascii=False))
        if args.strict:
            sys.exit(1)
        return

    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
