"""
Cloud Firestore REST API v1 無狀態讀寫與救援／備援封裝模組（僅限工作流 Service Account OAuth2）。

職責：
- 解析環境變數（`FIREBASE_SERVICE_ACCOUNT_JSON` / `FIREBASE_CREDENTIALS_JSON` / `GOOGLE_APPLICATION_CREDENTIALS`、
  `FIREBASE_PROJECT_ID`、`FIREBASE_DATABASE_ID`）與僅作為專案／資料庫識別碼後備之 `firebase-applet-config.json`。
- 嚴格強制使用 Service Account OAuth2（`datastore` scope），全面停用公開 Web API Key 讀寫。
- 優先傳入具名資料庫 `firestoreDatabaseId`；若環境變數與本地設定皆缺漏則退回 `"(default)"` 並輸出提醒日誌。
- 提供 Python 原生結構 <-> Firestore Typed Value（`mapValue` / `arrayValue` / 數值 / 布林 / 字串）編解碼。
- 提供文件級 Upsert、分批 `:commit`（自動切分 <= 400 寫入與安全位元組上限）、整組集合同步與指數退避重試。

邊界條件：
- 未提供 Service Account 憑證時一律拒絕任何 Firestore 讀寫請求。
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
import sys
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


def _load_local_firebase_identifiers() -> dict[str, str]:
    p = REPO_ROOT / "firebase-applet-config.json"
    if p.is_file():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(data, dict) and data.get("projectId"):
                return {
                    "projectId": str(data.get("projectId") or "").strip(),
                    "firestoreDatabaseId": str(data.get("firestoreDatabaseId") or "").strip(),
                }
        except Exception:
            pass
    return {}


_WARNED_DEFAULT_DB = False


def resolve_firestore_credentials() -> tuple[str, str, dict[str, Any] | None]:
    """
    解析工作流專用 Firestore 連線設定（僅允許 Service Account OAuth2，不讀取任何 Web API Key）：
    回傳 `(project_id, database_id, service_account_info)`。
    """
    local_ids = _load_local_firebase_identifiers()

    sa_info = _parse_service_account_dict(os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON"))
    if sa_info is None:
        sa_info = _parse_service_account_dict(os.environ.get("FIREBASE_CREDENTIALS_JSON"))
    if sa_info is None:
        gac_path = str(os.environ.get("GOOGLE_APPLICATION_CREDENTIALS") or "").strip()
        if gac_path:
            p = Path(gac_path)
            if p.is_file():
                sa_info = _parse_service_account_dict(p.read_text(encoding="utf-8"))

    project_id = str(
        os.environ.get("FIREBASE_PROJECT_ID")
        or (sa_info or {}).get("project_id")
        or local_ids.get("projectId")
        or ""
    ).strip()
    if project_id == "remixed-project-id":
        project_id = str((sa_info or {}).get("project_id") or "").strip()

    env_db_id = str(os.environ.get("FIREBASE_DATABASE_ID") or "").strip()
    local_db_id = str(local_ids.get("firestoreDatabaseId") or "").strip()
    database_id = env_db_id or local_db_id
    if not database_id:
        global _WARNED_DEFAULT_DB
        if not _WARNED_DEFAULT_DB:
            _WARNED_DEFAULT_DB = True
            print(
                "[警告] 未設定 FIREBASE_DATABASE_ID 且本地設定缺少 firestoreDatabaseId，已退回預設資料庫 '(default)'。",
                file=sys.stderr,
            )
        database_id = "(default)"

    return project_id, database_id, sa_info


def get_storage_mode() -> str:
    """回傳目前儲存模式：`git_branches`（預設純 Git 三分支）、`local_json`（本地靜態 JSON）或 `firestore`。"""
    raw = str(os.environ.get("STORAGE_MODE") or "git_branches").strip().lower()
    if raw in {"firestore", "firebase", "db"}:
        return "firestore"
    if raw in {"local_json", "local", "json"}:
        return "local_json"
    return "git_branches"


def is_firestore_credentials_present(require_write: bool = True) -> bool:
    """檢查目前工作流環境是否具備 Service Account 憑證（讀寫一律要求 Service Account，不接受 API Key）。"""
    del require_write
    project_id, database_id, sa_info = resolve_firestore_credentials()
    return bool(project_id and database_id and sa_info is not None)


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
    ) -> None:
        self.project_id = project_id
        self.database_id = database_id or "(default)"
        self.service_account_info = service_account_info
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
            else:
                raise RuntimeError(
                    "Firestore 僅限透過工作流 Service Account OAuth2 存取，請設定 `FIREBASE_SERVICE_ACCOUNT_JSON`"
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

_client_lock = threading.Lock()
_cached_client: tuple[tuple[str, str, str], FirestoreClient] | None = None


def get_firestore_client(require_write: bool = True) -> FirestoreClient:
    """取得快取的工作流專用 FirestoreClient 實例（強制 Service Account OAuth2）；未設定時拋出 RuntimeError。"""
    del require_write
    global _cached_client
    project_id, database_id, sa_info = resolve_firestore_credentials()
    if not project_id:
        raise RuntimeError("未設定 `FIREBASE_PROJECT_ID`（或 `firebase-applet-config.json`）")
    if sa_info is None:
        raise RuntimeError("Firestore 僅限透過工作流 Service Account OAuth2 存取，請設定 `FIREBASE_SERVICE_ACCOUNT_JSON`")

    sa_sig = str(sa_info.get("private_key_id") or sa_info.get("client_email") or "")
    cache_key = (project_id, database_id, sa_sig)
    with _client_lock:
        if _cached_client is not None and _cached_client[0] == cache_key:
            return _cached_client[1]
        client = FirestoreClient(
            project_id=project_id,
            database_id=database_id,
            service_account_info=sa_info,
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
