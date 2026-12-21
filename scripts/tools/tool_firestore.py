"""
Cloud Firestore REST API v1 無狀態讀寫與臨時資料庫封裝模組。

職責：
- 解析環境變數與本地 `firebase-applet-config.json`（含 `projectId`、`firestoreDatabaseId`、`apiKey`）
  以及寫入用 Service Account 憑證（`FIREBASE_SERVICE_ACCOUNT_JSON` / `GOOGLE_APPLICATION_CREDENTIALS`）。
- 嚴格傳入具名資料庫 `firestoreDatabaseId`（絕不硬寫 `(default)`）。
- 提供 Python 原生結構 <-> Firestore Typed Value（`mapValue` / `arrayValue` / 數值 / 布林 / 字串）編解碼。
- 提供文件級 Upsert、分批 `:commit`（自動切分 <= 400 寫入與安全位元組上限）、整組集合同步與指數退避重試。

邊界條件：
- Firebase Web API Key 僅支援受 `firestore.rules` 允許之公開唯讀請求；寫入與內部集合讀寫必須具備 Service Account OAuth2 憑證。
- Firestore 單文件上限為 1 MiB；文件 ID 會自動正規化為 `[a-zA-Z0-9_-]{1,128}` 以符合安全規則路徑檢核。
"""
from __future__ import annotations

import base64
from datetime import datetime
import hashlib
import json
import math
import os
from pathlib import Path
import re
import threading
import time
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

import requests

TAIPEI_TZ = ZoneInfo("Asia/Taipei")
FIRESTORE_API_BASE = "https://firestore.googleapis.com/v1"
FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore"
FIRESTORE_DOC_SAFE_LIMIT = 750000
REPO_ROOT = Path(__file__).resolve().parents[2]


def _parse_json_dict(raw: str | None) -> dict[str, Any] | None:
    text = str(raw or "").strip()
    if not text:
        return None
    candidates = [text]
    if not text.startswith("{"):
        try:
            decoded = base64.b64decode(text, validate=True).decode("utf-8").strip()
            if decoded.startswith("{"):
                candidates.append(decoded)
        except Exception:
            pass
    for cand in candidates:
        try:
            obj = json.loads(cand)
        except Exception:
            continue
        if isinstance(obj, dict):
            return obj
    return None


def _parse_service_account_dict(raw: str | None) -> dict[str, Any] | None:
    obj = _parse_json_dict(raw)
    if obj and obj.get("client_email") and obj.get("private_key"):
        return obj
    return None


def _load_local_firebase_config() -> dict[str, Any]:
    for rel in ("firebase-applet-config.json", "docs/firebase-config.json"):
        p = REPO_ROOT / rel
        if p.is_file():
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(data, dict) and data.get("projectId"):
                    return data
            except Exception:
                continue
    return {}


def resolve_firestore_credentials() -> tuple[str, str, dict[str, Any] | None, str]:
    """
    解析 Firestore 連線設定：
    回傳 `(project_id, database_id, service_account_info, web_api_key)`。
    """
    web_cfg = _parse_json_dict(
        os.environ.get("FIREBASE_WEB_CONFIG_JSON") or os.environ.get("FIREBASE_CONFIG_JSON")
    )
    local_cfg = _load_local_firebase_config()
    merged_cfg = {**local_cfg, **(web_cfg or {})}

    sa_info = _parse_service_account_dict(os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON"))
    if sa_info is None:
        sa_info = _parse_service_account_dict(os.environ.get("FIREBASE_CREDENTIALS_JSON"))
    if sa_info is None:
        gac_path = str(os.environ.get("GOOGLE_APPLICATION_CREDENTIALS") or "").strip()
        if gac_path:
            p = Path(gac_path)
            if p.is_file():
                sa_info = _parse_service_account_dict(p.read_text(encoding="utf-8"))

    raw_api_key = str(
        os.environ.get("FIREBASE_WEB_API_KEY")
        or os.environ.get("FIREBASE_API_KEY")
        or merged_cfg.get("apiKey")
        or ""
    ).strip()
    web_api_key = ""
    if raw_api_key:
        maybe_sa = _parse_service_account_dict(raw_api_key)
        if maybe_sa is not None:
            if sa_info is None:
                sa_info = maybe_sa
        else:
            web_api_key = raw_api_key

    project_id = str(
        os.environ.get("FIREBASE_PROJECT_ID")
        or merged_cfg.get("projectId")
        or (sa_info or {}).get("project_id")
        or ""
    ).strip()
    if project_id == "remixed-project-id":
        project_id = str((sa_info or {}).get("project_id") or "").strip()

    database_id = str(
        os.environ.get("FIREBASE_DATABASE_ID")
        or merged_cfg.get("firestoreDatabaseId")
        or "(default)"
    ).strip() or "(default)"

    return project_id, database_id, sa_info, web_api_key


def get_storage_mode() -> str:
    """回傳目前儲存模式：`git_branches`（預設純 Git 三分支）或 `firestore`（舊版全雲端資料庫後備模式）。"""
    raw = str(os.environ.get("STORAGE_MODE") or "git_branches").strip().lower()
    if raw in {"firestore", "firebase", "db"}:
        return "firestore"
    return "git_branches"


def is_firestore_credentials_present(require_write: bool = True) -> bool:
    """檢查目前環境是否具備 Cloud Firestore 連線憑證（忽略 STORAGE_MODE，供推送失敗救援暫存使用）。"""
    project_id, database_id, sa_info, web_api_key = resolve_firestore_credentials()
    if not project_id or not database_id:
        return False
    if require_write:
        return sa_info is not None
    return sa_info is not None or bool(web_api_key)


def is_firestore_configured(require_write: bool = True, *, ignore_storage_mode: bool = False) -> bool:
    """
    檢查是否應走 Cloud Firestore 主資料路徑。
    - 預設 `STORAGE_MODE=git_branches` 時回傳 False，確保常態管線完全不消耗 Firestore 讀寫。
    - 若設定 `STORAGE_MODE=firestore`（後備切換）或明確傳入 `ignore_storage_mode=True`（救援暫存），才回傳真實憑證狀態。
    """
    if not ignore_storage_mode and get_storage_mode() != "firestore":
        return False
    return is_firestore_credentials_present(require_write=require_write)


def to_firestore_doc_id(raw_id: str) -> str:
    """將任意鍵值轉為符合 Firestore 安全規則 `^[a-zA-Z0-9_-]{1,128}$` 的穩定文件 ID。"""
    text = str(raw_id or "").strip()
    if re.fullmatch(r"[a-zA-Z0-9_\-]{1,110}", text):
        return text
    digest = hashlib.sha256((text or "empty").encode("utf-8")).hexdigest()[:28]
    return f"id_{digest}"


def encode_firestore_value(val: Any) -> dict[str, Any]:
    """將 Python 原生型別轉為 Firestore REST API Value JSON。"""
    if val is None:
        return {"nullValue": None}
    if isinstance(val, bool):
        return {"booleanValue": val}
    if isinstance(val, int):
        return {"integerValue": str(val)}
    if isinstance(val, float):
        if math.isnan(val) or math.isinf(val):
            return {"doubleValue": 0.0}
        return {"doubleValue": val}
    if isinstance(val, str):
        return {"stringValue": val}
    if isinstance(val, (list, tuple)):
        return {"arrayValue": {"values": [encode_firestore_value(x) for x in val]}}
    if isinstance(val, dict):
        fields: dict[str, Any] = {}
        for k, v in val.items():
            key_str = str(k)
            if not key_str:
                continue
            fields[key_str] = encode_firestore_value(v)
        return {"mapValue": {"fields": fields}}
    return {"stringValue": str(val)}


def encode_firestore_fields(doc: dict[str, Any]) -> dict[str, Any]:
    """將文件頂層字典轉為 Firestore `fields` 對應表。"""
    out: dict[str, Any] = {}
    for k, v in (doc or {}).items():
        key_str = str(k)
        if not key_str:
            continue
        out[key_str] = encode_firestore_value(v)
    return out


def decode_firestore_value(fv: Any) -> Any:
    """將 Firestore REST API Value JSON 還原為 Python 原生型別。"""
    if not isinstance(fv, dict):
        return fv
    if "stringValue" in fv:
        return str(fv["stringValue"])
    if "integerValue" in fv:
        try:
            return int(fv["integerValue"])
        except (ValueError, TypeError):
            return 0
    if "doubleValue" in fv:
        try:
            return float(fv["doubleValue"])
        except (ValueError, TypeError):
            return 0.0
    if "booleanValue" in fv:
        return bool(fv["booleanValue"])
    if "nullValue" in fv:
        return None
    if "timestampValue" in fv:
        return str(fv["timestampValue"])
    if "arrayValue" in fv:
        vals = (fv.get("arrayValue") or {}).get("values") or []
        return [decode_firestore_value(x) for x in vals]
    if "mapValue" in fv:
        fields = (fv.get("mapValue") or {}).get("fields") or {}
        return {str(k): decode_firestore_value(v) for k, v in fields.items()}
    return None


def decode_firestore_document(raw_doc: dict[str, Any]) -> dict[str, Any]:
    """解析單一 Firestore REST Document JSON，並補入 `_doc_id`。"""
    fields = raw_doc.get("fields") or {}
    parsed = {str(k): decode_firestore_value(v) for k, v in fields.items()}
    name = str(raw_doc.get("name") or "")
    if name:
        parsed["_doc_id"] = name.rsplit("/", 1)[-1]
    return parsed


class FirestoreClient:
    """封裝 Cloud Firestore REST API v1 請求與集合讀寫。"""

    def __init__(
        self,
        project_id: str,
        database_id: str = "(default)",
        service_account_info: dict[str, Any] | None = None,
        web_api_key: str = "",
    ) -> None:
        self.project_id = project_id
        self.database_id = database_id or "(default)"
        self.service_account_info = service_account_info
        self.web_api_key = web_api_key
        self._credentials: Any = None
        self._token_lock = threading.Lock()

    @property
    def can_write(self) -> bool:
        return self.service_account_info is not None

    @property
    def db_resource_prefix(self) -> str:
        return f"projects/{self.project_id}/databases/{self.database_id}/documents"

    @property
    def documents_base_url(self) -> str:
        proj = quote(self.project_id, safe="")
        db = quote(self.database_id, safe="()")
        return f"{FIRESTORE_API_BASE}/projects/{proj}/databases/{db}/documents"

    def _get_access_token(self, force_refresh: bool = False) -> str:
        if not self.service_account_info:
            raise RuntimeError(
                "缺少 Firestore 寫入憑證：請設定 GitHub Secret `FIREBASE_SERVICE_ACCOUNT_JSON`（Service Account JSON）"
            )
        with self._token_lock:
            if self._credentials is None:
                from google.auth.transport.requests import Request
                from google.oauth2 import service_account

                self._credentials = service_account.Credentials.from_service_account_info(
                    self.service_account_info,
                    scopes=[FIRESTORE_SCOPE],
                )
                self._credentials.refresh(Request())
            elif force_refresh or not self._credentials.valid or not self._credentials.token:
                from google.auth.transport.requests import Request

                self._credentials.refresh(Request())
            return str(self._credentials.token or "")

    def _request(
        self,
        method: str,
        path: str = "",
        *,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
        require_auth: bool = False,
        allow_404: bool = False,
        timeout_sec: int = 30,
    ) -> dict[str, Any] | None:
        url = f"{self.documents_base_url}{path}"
        delays = [2, 5, 10, 20]
        last_exc: Exception | None = None
        refreshed_once = False

        for attempt in range(len(delays) + 1):
            req_params = dict(params or {})
            headers: dict[str, str] = {"Accept": "application/json"}
            if json_body is not None:
                headers["Content-Type"] = "application/json; charset=utf-8"

            if self.service_account_info is not None:
                token = self._get_access_token(force_refresh=False)
                headers["Authorization"] = f"Bearer {token}"
            elif not require_auth and self.web_api_key:
                req_params["key"] = self.web_api_key
            else:
                raise RuntimeError(
                    "缺少 Firestore API 憑證（寫入需設定 `FIREBASE_SERVICE_ACCOUNT_JSON`，唯讀需設定 Web API Key）"
                )

            try:
                resp = requests.request(
                    method=method.upper(),
                    url=url,
                    params=req_params,
                    headers=headers,
                    json=json_body,
                    timeout=timeout_sec,
                )
                if resp.status_code == 401 and self.service_account_info is not None and not refreshed_once:
                    refreshed_once = True
                    self._get_access_token(force_refresh=True)
                    continue
                if allow_404 and resp.status_code == 404:
                    return None
                if resp.status_code in (429, 500, 502, 503, 504) and attempt < len(delays):
                    wait_s = delays[attempt]
                    print(f"[Firestore API 重試] HTTP {resp.status_code}，等待 {wait_s} 秒後重試...")
                    time.sleep(wait_s)
                    continue
                if not resp.ok:
                    raise RuntimeError(f"Firestore API 錯誤 HTTP {resp.status_code}: {resp.text[:500]}")
                return resp.json() if resp.text else {}
            except Exception as exc:
                last_exc = exc
                if attempt < len(delays) and isinstance(exc, requests.RequestException):
                    wait_s = delays[attempt]
                    print(f"[Firestore 連線重試] {exc}，等待 {wait_s} 秒...")
                    time.sleep(wait_s)
                    continue
                raise

        raise RuntimeError(f"Firestore API 請求失敗：{last_exc}")

    def get_document(self, collection_name: str, raw_doc_id: str) -> dict[str, Any] | None:
        doc_id = to_firestore_doc_id(raw_doc_id)
        col_seg = quote(collection_name, safe="")
        id_seg = quote(doc_id, safe="")
        resp = self._request("GET", f"/{col_seg}/{id_seg}", require_auth=False, allow_404=True)
        if not resp or not isinstance(resp, dict) or "fields" not in resp:
            return None
        return decode_firestore_document(resp)

    def list_collection_docs(self, collection_name: str, page_size: int = 300) -> list[dict[str, Any]]:
        col_seg = quote(collection_name, safe="")
        docs: list[dict[str, Any]] = []
        page_token = ""
        while True:
            params: dict[str, Any] = {"pageSize": max(1, min(300, int(page_size)))}
            if page_token:
                params["pageToken"] = page_token
            resp = self._request("GET", f"/{col_seg}", params=params, require_auth=False, allow_404=True)
            if not resp or not isinstance(resp, dict):
                break
            for raw_doc in resp.get("documents") or []:
                if isinstance(raw_doc, dict):
                    docs.append(decode_firestore_document(raw_doc))
            page_token = str(resp.get("nextPageToken") or "").strip()
            if not page_token:
                break
        return docs

    def _commit_writes(self, writes: list[dict[str, Any]]) -> int:
        if not writes:
            return 0
        if not self.can_write:
            raise RuntimeError("寫入 Firestore 需要設定 `FIREBASE_SERVICE_ACCOUNT_JSON`")

        committed = 0
        batch: list[dict[str, Any]] = []
        batch_bytes = 0
        max_writes = 350
        max_bytes = 3500000

        def _flush() -> None:
            nonlocal committed, batch, batch_bytes
            if not batch:
                return
            self._request("POST", ":commit", json_body={"writes": batch}, require_auth=True, timeout_sec=60)
            committed += len(batch)
            batch = []
            batch_bytes = 0

        for w in writes:
            w_bytes = len(json.dumps(w, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
            if batch and (len(batch) >= max_writes or batch_bytes + w_bytes > max_bytes):
                _flush()
            batch.append(w)
            batch_bytes += w_bytes
        _flush()
        return committed

    def upsert_documents(self, collection_name: str, items: list[tuple[str, dict[str, Any]]]) -> int:
        if not items:
            return 0
        deduped: dict[str, dict[str, Any]] = {}
        for raw_id, doc_data in items:
            if not isinstance(doc_data, dict):
                continue
            doc_id = to_firestore_doc_id(raw_id)
            deduped[doc_id] = doc_data

        writes: list[dict[str, Any]] = []
        for doc_id, doc_data in deduped.items():
            clean_data = {k: v for k, v in doc_data.items() if k != "_doc_id"}
            writes.append({
                "update": {
                    "name": f"{self.db_resource_prefix}/{collection_name}/{doc_id}",
                    "fields": encode_firestore_fields(clean_data),
                }
            })
        return self._commit_writes(writes)

    def delete_documents(self, collection_name: str, raw_doc_ids: list[str] | set[str]) -> int:
        if not raw_doc_ids:
            return 0
        doc_ids = sorted({to_firestore_doc_id(x) for x in raw_doc_ids if str(x or "").strip()})
        writes = [
            {"delete": f"{self.db_resource_prefix}/{collection_name}/{doc_id}"}
            for doc_id in doc_ids
        ]
        return self._commit_writes(writes)

    def replace_collection(self, collection_name: str, items: list[tuple[str, dict[str, Any]]]) -> int:
        existing = self.list_collection_docs(collection_name)
        existing_ids = {str(d.get("_doc_id") or "") for d in existing if d.get("_doc_id")}

        new_map: dict[str, dict[str, Any]] = {}
        for raw_id, doc_data in items:
            if isinstance(doc_data, dict):
                new_map[to_firestore_doc_id(raw_id)] = doc_data

        upserts = [(doc_id, data) for doc_id, data in new_map.items()]
        stale_ids = [doc_id for doc_id in existing_ids if doc_id not in new_map]

        count = self.upsert_documents(collection_name, upserts)
        if stale_ids:
            self.delete_documents(collection_name, stale_ids)
        return count

    def ensure_connection_probe(self) -> None:
        if self.can_write:
            self.upsert_documents("test", [("connection", {"ok": True})])

    def get_sync_meta(self) -> dict[str, str]:
        docs = self.list_collection_docs("sync_meta")
        meta: dict[str, str] = {}
        for doc in docs:
            k = str(doc.get("key") or doc.get("_doc_id") or "").strip()
            if k:
                meta[k] = str(doc.get("value") or "")
        return meta

    def set_sync_meta(self, updates: dict[str, Any], updated_at: str = "") -> int:
        ts = updated_at or datetime.now(TAIPEI_TZ).isoformat(timespec="seconds")
        items: list[tuple[str, dict[str, Any]]] = []
        for k, v in updates.items():
            key_clean = str(k).strip()
            if not key_clean:
                continue
            items.append((
                key_clean,
                {
                    "key": key_clean,
                    "value": "" if v is None else str(v),
                    "updated_at": ts,
                },
            ))
        return self.upsert_documents("sync_meta", items)

    def rebuild_public_manifest(
        self,
        *,
        article_docs: list[dict[str, Any]] | None = None,
        topic_docs: list[dict[str, Any]] | None = None,
        updated_at: str = "",
    ) -> dict[str, Any]:
        """建立單一精簡公開目錄文件 (`stage_cache/public_manifest`) 供 Cloudflare Worker 短快取索引使用。"""
        ts = updated_at or datetime.now(TAIPEI_TZ).isoformat(timespec="seconds")
        raw_articles = article_docs if article_docs is not None else self.list_collection_docs("articles")
        raw_topics = topic_docs if topic_docs is not None else self.list_collection_docs("topics")

        articles_idx: list[dict[str, str]] = []
        for doc in raw_articles:
            if not isinstance(doc, dict):
                continue
            fp = str(doc.get("fp") or "").strip()
            if not fp or str(doc.get("synced_to_github") or "").strip() == "1":
                continue
            doc_id = str(doc.get("_doc_id") or to_firestore_doc_id(fp)).strip()
            ver = to_cache_version_token(
                doc.get("updated_at") or doc.get("generated_at") or doc.get("published_at") or ""
            ) or "1"
            articles_idx.append({"id": doc_id, "fp": fp, "v": ver})

        topics_idx: list[dict[str, str]] = []
        for doc in raw_topics:
            if not isinstance(doc, dict):
                continue
            tid = str(doc.get("id") or "").strip()
            if not tid and not doc.get("issue_title"):
                continue
            doc_id = str(doc.get("_doc_id") or to_firestore_doc_id(tid)).strip()
            ver = to_cache_version_token(doc.get("updated_at") or doc.get("created_at") or "") or "1"
            topics_idx.append({"id": doc_id, "v": ver})

        manifest_obj = {
            "updated_at": ts,
            "articles": articles_idx,
            "topics": topics_idx,
        }
        if self.can_write:
            self.upsert_documents(
                "stage_cache",
                [
                    (
                        "public_manifest",
                        {
                            "chunk_key": "public_manifest",
                            "value": json.dumps(manifest_obj, ensure_ascii=False, separators=(",", ":")),
                            "updated_at": ts,
                        },
                    )
                ],
            )
        return manifest_obj


def to_cache_version_token(raw: Any) -> str:
    """將時間戳記或識別字串正規化為單一版本 token（與前端 toCacheVersionToken 一致）。"""
    s = str(raw or "").strip()
    if not s:
        return ""
    digits = re.sub(r"\D+", "", s)
    if len(digits) >= 8:
        return digits[:14]
    return re.sub(r"[^a-zA-Z0-9_-]", "", s)[:24]


_client_lock = threading.Lock()
_cached_client: tuple[tuple[str, str, str, str], FirestoreClient] | None = None


def get_firestore_client(require_write: bool = True) -> FirestoreClient:
    """取得快取的 FirestoreClient 實例；未設定時拋出 RuntimeError。"""
    global _cached_client
    project_id, database_id, sa_info, web_api_key = resolve_firestore_credentials()
    if not project_id:
        raise RuntimeError("未設定 `FIREBASE_PROJECT_ID`（或 `firebase-applet-config.json`）")
    if require_write and sa_info is None:
        raise RuntimeError("寫入 Firestore 需要設定 `FIREBASE_SERVICE_ACCOUNT_JSON`")
    if not require_write and sa_info is None and not web_api_key:
        raise RuntimeError("讀取 Firestore 需要設定 `FIREBASE_SERVICE_ACCOUNT_JSON` 或 Web API Key")

    sa_sig = str((sa_info or {}).get("private_key_id") or (sa_info or {}).get("client_email") or "")
    cache_key = (project_id, database_id, sa_sig, web_api_key)
    with _client_lock:
        if _cached_client is not None and _cached_client[0] == cache_key:
            return _cached_client[1]
        client = FirestoreClient(
            project_id=project_id,
            database_id=database_id,
            service_account_info=sa_info,
            web_api_key=web_api_key,
        )
        _cached_client = (cache_key, client)
        return client


def reset_firestore_client_cache() -> None:
    """清除快取的 Firestore 客戶端（主要供測試切換環境變數使用）。"""
    global _cached_client
    with _client_lock:
        _cached_client = None


def chunk_text_for_firestore(text: str, chunk_size: int = 450000) -> list[str]:
    """將長字串依指定大小切分，確保遠低於 Firestore 1 MiB 單文件限制。"""
    raw = str(text or "")
    if not raw:
        return [""]
    size = max(1000, min(FIRESTORE_DOC_SAFE_LIMIT, int(chunk_size)))
    return [raw[i : i + size] for i in range(0, len(raw), size)]
