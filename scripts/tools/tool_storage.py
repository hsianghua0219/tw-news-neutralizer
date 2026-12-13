"""
檔案系統與 JSON 儲存工具模組。

職責：
- 解析相對於專案根目錄的檔案路徑。
- 讀取、寫入與依修改時間排序掃描 `.json` 檔案。
- 依呼叫端指定目標執行 `.json` 檔案清理（支援預覽模式）。

邊界條件：
- 嚴禁寫入任何業務目錄預設值或前端文件結構解析邏輯。
- 所有寫入操作皆自動建立父目錄並統一附加結尾換行。
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]


def resolve_path(path_str: str, base_root: Path | None = None) -> Path:
    """
    將路徑字串解析為實體 Path 物件。

    輸入：
    - path_str: 絕對或相對路徑字串。
    - base_root: 可選基準根目錄（預設為專案根目錄）。

    輸出：
    - 解析後的 Path；若相對路徑指向既存在於基準目錄內的目標或父目錄，回傳基準目錄拼接結果。

    邊界條件：
    - 空字串或空白字串拋出 ValueError。
    """
    cleaned = str(path_str or "").strip()
    if not cleaned:
        raise ValueError("路徑字串不可為空")
    p = Path(cleaned)
    root = base_root or REPO_ROOT
    if not p.is_absolute():
        candidate = root / p
        if candidate.exists() or candidate.parent.exists():
            return candidate
    return p


def load_json_dict(path: Path) -> dict[str, Any]:
    """
    讀取單一 JSON 檔案並確保回傳字典物件。

    輸入：
    - path: 目標 JSON 檔案路徑。

    輸出：
    - 解析後的 dict；若檔案不存在、損毀或頂層非物件則回傳空字典。
    """
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def write_json_file(target: Path, payload: dict[str, Any]) -> str:
    """
    將字典序列化為 UTF-8 格式化 JSON 並寫入磁碟。

    輸入：
    - target: 輸出檔案路徑。
    - payload: 欲寫入的 JSON 物件。

    輸出：
    - 寫入後的 POSIX 路徑字串。

    邊界條件：
    - 父目錄不存在時自動遞迴建立。
    """
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return target.as_posix()


def _safe_mtime(path: Path) -> float:
    try:
        return path.stat().st_mtime
    except Exception:
        return 0.0


def scan_recent_json_dicts(
    directory: Path,
    limit: int = 400,
) -> list[tuple[Path, dict[str, Any]]]:
    """
    依修改時間由新到舊掃描目錄內 `.json` 檔案並載入字典。

    輸入：
    - directory: 掃描根目錄。
    - limit: 最多讀取檔案數上限（預設 400）。

    輸出：
    - `(檔案路徑, JSON 字典)` 串列；損毀或非字典檔案自動略過。

    邊界條件：
    - 目錄不存在或 `limit <= 0` 時回傳空串列。
    """
    if not directory.exists() or limit <= 0:
        return []
    json_files = sorted(
        directory.rglob("*.json"),
        key=lambda p: (_safe_mtime(p), p.as_posix()),
        reverse=True,
    )[:limit]

    results: list[tuple[Path, dict[str, Any]]] = []
    for jf in json_files:
        data = load_json_dict(jf)
        if data:
            results.append((jf, data))
    return results


def _iter_json_targets(target: Path) -> list[Path]:
    if not target.exists():
        return []
    if target.is_file():
        return [target] if target.suffix.lower() == ".json" else []
    return [p for p in sorted(target.rglob("*.json")) if p.is_file() and p.suffix.lower() == ".json"]


def clean_json_targets(
    targets: list[Path],
    dry_run: bool = False,
    base_root: Path | None = None,
) -> list[Path]:
    """
    僅刪除指定目標範圍內的 `.json` 檔案，保留其他檔案與目錄結構。

    輸入：
    - targets: 待掃描的檔案或目錄 Path 清單。
    - dry_run: True 時僅回傳與列印清單而不實際刪除。
    - base_root: 計算相對顯示路徑用的根目錄（預設為專案根目錄）。

    輸出：
    - 實際刪除（或預覽命中）的 `.json` 檔案 Path 清單（已依解析路徑去重）。
    """
    root = base_root or REPO_ROOT
    seen: set[Path] = set()
    matched: list[Path] = []

    for base in targets:
        for file_path in _iter_json_targets(base):
            resolved = file_path.resolve()
            if resolved not in seen:
                seen.add(resolved)
                matched.append(file_path)

    for file_path in matched:
        rel = file_path.relative_to(root) if file_path.is_relative_to(root) else file_path
        print(f"[{'預覽' if dry_run else '刪除'} JSON] {rel}")
        if not dry_run:
            file_path.unlink()

    return matched
