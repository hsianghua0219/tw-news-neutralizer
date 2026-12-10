from __future__ import annotations

import argparse
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

# 只掃描這些目錄與指定檔案底下的 .json，非 .json 一律不動
SCAN_TARGETS: list[Path] = [
    REPO_ROOT / "docs",
    REPO_ROOT / "output",
    REPO_ROOT / "phenomena.json",
]


def _iter_json_files(target: Path) -> list[Path]:
    if not target.exists():
        return []
    if target.is_file():
        return [target] if target.suffix.lower() == ".json" else []
    return [p for p in sorted(target.rglob("*.json")) if p.is_file() and p.suffix.lower() == ".json"]


def clean_json_only(dry_run: bool = False) -> int:
    seen: set[Path] = set()
    json_files: list[Path] = []

    for base in SCAN_TARGETS:
        for f in _iter_json_files(base):
            resolved = f.resolve()
            if resolved not in seen:
                seen.add(resolved)
                json_files.append(f)

    for f in json_files:
        rel = f.relative_to(REPO_ROOT) if f.is_relative_to(REPO_ROOT) else f
        print(f"[{'預覽' if dry_run else '刪除'} JSON] {rel}")
        if not dry_run:
            f.unlink()

    return len(json_files)


def main() -> None:
    parser = argparse.ArgumentParser(description="只清理指定範圍內的 .json 檔，其他檔案與目錄一律不動")
    parser.add_argument("--dry-run", action="store_true", help="只列出將刪除的 .json，不實際刪除")
    args = parser.parse_args()

    count = clean_json_only(dry_run=args.dry_run)
    action = "預計刪除" if args.dry_run else "已刪除"
    print(f"{action} {count} 個 .json 檔案（其餘檔案與目錄皆未更動）。")


if __name__ == "__main__":
    main()