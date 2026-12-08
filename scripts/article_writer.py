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


def build_title_slug(title: str, max_len: int = 20) -> str:
    """萃取標題關鍵字片段，移除標點與不安全字元，保留中英數與底線/連字號。"""
    cleaned = re.sub(r"[^\w\u4e00-\u9fff-]+", "-", title.strip())
    cleaned = re.sub(r"-{2,}", "-", cleaned).strip("-_")
    if not cleaned:
        return "news"
    return cleaned[:max_len].rstrip("-_") or "news"


def build_fingerprint(title: str, source_url: str = "", extra_key: str = "", length: int = 6) -> str:
    """根據標題與來源/指紋資訊產生短雜湊，兼顧防撞名與可追溯性。"""
    raw = f"{title.strip()}|{source_url.strip()}|{extra_key.strip()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:length]


def build_article_path(
    base_dir: str | Path,
    title: str,
    published_at: datetime | str | None = None,
    source_url: str = "",
    fingerprint: str | None = None,
) -> Path:
    dt = _parse_time(published_at)
    slug = build_title_slug(title)
    fp = (fingerprint or build_fingerprint(title, source_url)).strip()
    return (
        Path(base_dir)
        / f"{dt:%Y}"
        / f"{dt:%m}"
        / f"{dt:%d}"
        / f"{dt:%H%M%S}-{slug}-{fp}.json"
    )


def save_article_json(
    article: dict[str, Any],
    base_dir: str | Path = "data/articles",
    published_at: datetime | str | None = None,
    source_url: str = "",
    fingerprint: str | None = None,
) -> Path:
    """將單篇新聞 JSON 寫入按時間與標題指紋命名的檔案，回傳實際檔案路徑。"""
    title = str(article.get("title") or "未命名新聞")
    out_path = build_article_path(
        base_dir=base_dir,
        title=title,
        published_at=published_at or article.get("published_at") or article.get("current_time"),
        source_url=source_url or str(article.get("source_url") or ""),
        fingerprint=fingerprint or article.get("fingerprint"),
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)

    payload = {
        **article,
        "slug": out_path.stem.split("-", 1)[1].rsplit("-", 1)[0],
        "file_path": out_path.as_posix(),
    }

    # 若同一路徑已存在（例如同秒同標題同指紋重跑），加上序號避免覆蓋
    final_path = out_path
    counter = 2
    while final_path.exists():
        final_path = out_path.with_name(f"{out_path.stem}-{counter}.json")
        counter += 1

    payload["file_path"] = final_path.as_posix()
    final_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return final_path
