from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

TZ_TAIPEI = ZoneInfo("Asia/Taipei")


def _parse_time(dt_value: datetime | str | None) -> datetime:
    if isinstance(dt_value, datetime):
        return dt_value.astimezone(TZ_TAIPEI) if dt_value.tzinfo else dt_value.replace(tzinfo=TZ_TAIPEI)
    if isinstance(dt_value, str) and dt_value.strip():
        try:
            parsed = datetime.fromisoformat(dt_value.replace("Z", "+00:00"))
            return parsed.astimezone(TZ_TAIPEI) if parsed.tzinfo else parsed.replace(tzinfo=TZ_TAIPEI)
        except ValueError:
            pass
    return datetime.now(TZ_TAIPEI)


def build_title_filename(title: str, max_len: int = 180) -> str:
    """保留完整標題可讀性，僅替換檔案系統與 URL 禁用字元。"""
    cleaned = re.sub(r'[\\/:*?"<>|]+', "＿", (title or "").strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if not cleaned:
        cleaned = "untitled"
    if len(cleaned) > max_len:
        short_hash = hashlib.md5(title.encode("utf-8")).hexdigest()[:6]
        cleaned = f"{cleaned[: max_len - 7]}_{short_hash}"
    return f"{cleaned}.json"


def build_fingerprint(title: str, source_url: str = "", extra_key: str = "", length: int = 12) -> str:
    """根據標題與來源/指紋資訊產生雜湊，兼顧防撞名與可追溯性。"""
    raw = f"{title.strip()}|{source_url.strip()}|{extra_key.strip()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:length]


def build_article_path(
    base_dir: str | Path,
    title: str,
    published_at: datetime | str | None = None,
    source_url: str = "",
    fingerprint: str | None = None,
) -> Path:
    """改為直接以完整標題命名輸出至 base_dir（預設 docs/articles/<完整標題>.json）。"""
    _ = _parse_time(published_at)
    _ = source_url
    _ = fingerprint
    filename = build_title_filename(title)
    return Path(base_dir) / filename


def save_article_json(
    article: dict[str, Any],
    base_dir: str | Path = "docs/articles",
    published_at: datetime | str | None = None,
    source_url: str = "",
    fingerprint: str | None = None,
    used_names: set[str] | None = None,
) -> Path:
    """將單篇新聞 JSON 依完整標題寫入 base_dir，回傳實際檔案路徑。"""
    title = str(article.get("title") or "未命名新聞").strip() or "未命名新聞"
    fp = (fingerprint or str(article.get("fingerprint") or article.get("fp") or "")).strip()
    if not fp:
        fp = build_fingerprint(title, source_url)

    out_dir = Path(base_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    base_name = build_title_filename(title)
    filename = base_name

    if used_names is not None:
        if filename in used_names:
            filename = f"{Path(base_name).stem}_{fp[:6]}.json"
        used_names.add(filename)
        final_path = out_dir / filename
    else:
        final_path = out_dir / filename
        counter = 2
        while final_path.exists():
            final_path = out_dir / f"{Path(base_name).stem}_{fp[:6]}-{counter}.json"
            counter += 1

    rel_web_path = f"./articles/{final_path.name}"
    payload = {
        **article,
        "title": title,
        "fp": fp,
        "file_path": final_path.as_posix(),
        "json_file": rel_web_path,
    }

    final_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return final_path


def save_run_and_publish_articles(
    run_payload: dict[str, Any],
    run_output_path: str | Path = "output/run_latest.json",
    articles_dir: str | Path = "docs/articles",
) -> dict[str, Any]:
    """
    1. 保留單次運行的完整 JSON 至 output/run_latest.json
    2. 將每篇成功文章依完整標題拆分至 docs/articles/<完整標題>.json
    3. 產出首頁索引 docs/articles/index.json
    """
    now_iso = datetime.now(TZ_TAIPEI).isoformat(timespec="seconds")
    full_run = {
        **run_payload,
        "generated_at": run_payload.get("generated_at") or now_iso,
    }

    # 1. 寫入單次運行完整 JSON（保留原始／完整執行結果）
    run_file = Path(run_output_path)
    run_file.parent.mkdir(parents=True, exist_ok=True)
    run_file.write_text(
        json.dumps(full_run, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # 2. 拆分每篇文章為獨立標題 JSON，並收集首頁索引
    out_dir = Path(articles_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    raw_items = full_run.get("articles") or []
    used_names: set[str] = set()
    index_items: list[dict[str, Any]] = []

    for item in raw_items:
        if not isinstance(item, dict):
            continue
        if item.get("status") != "ok" or not isinstance(item.get("article"), dict):
            continue

        art = item["article"]
        title = str(art.get("title") or item.get("title") or "未命名新聞").strip() or "未命名新聞"
        primary = item.get("primary") or {}
        pub_at = primary.get("published_at") or item.get("published_at") or ""
        src_url = primary.get("url") or primary.get("link") or ""
        fp = str(item.get("fp") or art.get("fp") or build_fingerprint(title, src_url))

        saved_path = save_article_json(
            article={
                **item,
                "title": title,
                "fp": fp,
                "article": {**art, "title": title},
            },
            base_dir=out_dir,
            published_at=pub_at,
            source_url=src_url,
            fingerprint=fp,
            used_names=used_names,
        )

        rel_file = f"./articles/{saved_path.name}"
        perspectives = art.get("perspectives") or {}
        side_a = perspectives.get("side_a") or {}
        side_b = perspectives.get("side_b") or {}

        index_items.append({
            "fp": fp,
            "title": title,
            "category": art.get("category", "綜合"),
            "mode": item.get("mode", "offline_text"),
            "published_at": pub_at,
            "source_name": primary.get("source", ""),
            "background_preview": str(art.get("background") or "")[:140],
            "side_a_label": side_a.get("label", "相關方甲"),
            "side_b_label": side_b.get("label", "相關方乙"),
            "notice": art.get("notice", ""),
            "needs_followup": bool(art.get("needs_followup", False)),
            "file": rel_file,
        })

    # 3. 寫入首頁索引 docs/articles/index.json
    index_payload = {
        "generated_at": full_run["generated_at"],
        "writer_model": full_run.get("writer_model", "Gemini"),
        "online_ok_count": full_run.get("online_ok_count", 0),
        "offline_ok_count": full_run.get("offline_ok_count", 0),
        "total_usage": full_run.get("total_usage", {}),
        "count": len(index_items),
        "items": index_items,
    }

    (out_dir / "index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    return index_payload
