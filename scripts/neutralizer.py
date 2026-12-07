from __future__ import annotations

import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal

from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import BaseModel, Field

TZ_TW = timezone(timedelta(hours=8))

ROOT_DIR = Path(__file__).resolve().parent.parent
PROMPTS_DIR = ROOT_DIR / "prompts"
DATA_DIR = ROOT_DIR / "data"
EVENTS_DIR = DATA_DIR / "events"
INDEX_PATH = DATA_DIR / "index.json"


# --- 與 prompts/editor.md 100% 對齊之結構化模型 ---


class MediaTimelineItem(BaseModel):
    stage: Literal["首發報導", "跟進報導", "補充報導", "官方回應"]
    time: str
    media: str
    summary: str
    url: str


class PerspectiveSide(BaseModel):
    label: str
    points: list[str] = Field(default_factory=list)


class Perspectives(BaseModel):
    side_a: PerspectiveSide
    side_b: PerspectiveSide


class SourceItem(BaseModel):
    media: str
    url: str


class EditorReport(BaseModel):
    fp: str
    category: Literal["台灣政治", "民生經濟", "社會公共", "國際動態", "科技產業"]
    title: str
    background: str
    media_timeline: list[MediaTimelineItem] = Field(default_factory=list)
    perspectives: Perspectives
    open_questions: list[str] = Field(default_factory=list)
    sources: list[SourceItem] = Field(default_factory=list)


# --- 輔助函式 ---


def load_prompt(filename: str) -> str:
    path = PROMPTS_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"找不到提示詞檔案：{path}")
    return path.read_text(encoding="utf-8")


def render_template(template: str, variables: dict[str, str]) -> str:
    """使用顯式字串替換，避免提示詞內的 JSON 範例大括號觸發 KeyError。"""
    result = template
    for key, value in variables.items():
        result = result.replace(f"{{{key}}}", value)
    return result


def sanitize_filename(fp: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\s]+', "_", fp.strip())
    return cleaned[:120] or "untitled_event"


def collect_recent_fingerprints(now_tw: datetime, hours: int = 48) -> list[str]:
    """掃描 data/events/*.json，收集過去 48 小時內已收錄之事件指紋（fp）。"""
    if not EVENTS_DIR.exists():
        return []

    cutoff = now_tw - timedelta(hours=hours)
    seen: list[str] = []

    for json_path in sorted(EVENTS_DIR.glob("*.json")):
        if json_path.name.endswith((".append.json", ".conflict.json")):
            continue
        try:
            payload = json.loads(json_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue

        fp = str(payload.get("fp") or payload.get("fingerprint") or "").strip()
        created_raw = payload.get("archived_at_tw") or payload.get("created_at_tw")
        include = True

        if isinstance(created_raw, str):
            try:
                created_dt = datetime.fromisoformat(created_raw)
                if created_dt.tzinfo is None:
                    created_dt = created_dt.replace(tzinfo=TZ_TW)
                include = created_dt >= cutoff
            except ValueError:
                include = True

        if fp and include and fp not in seen:
            seen.append(fp)

    return seen


def extract_json_payload(raw_text: str) -> Any:
    """剝除可能殘留的 Markdown 圍欄並解析 JSON。"""
    cleaned = raw_text.strip()
    if not cleaned:
        raise ValueError("模型未回傳任何文字內容。")

    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
    if fenced:
        cleaned = fenced.group(1).strip()

    return json.loads(cleaned)


def call_gemini_grounded(
    client: genai.Client,
    model: str,
    system_prompt: str,
    user_message: str,
    response_schema: Any | None = None,
    max_attempts: int = 4,
    base_delay: float = 2.0,
) -> types.GenerateContentResponse:
    """呼叫聯網搜尋之 Gemini 模型；含 503/429 指數退避與 schema 相容降級。"""
    use_schema = response_schema is not None
    last_err: Exception | None = None

    for attempt in range(1, max_attempts + 1):
        config_kwargs: dict[str, Any] = {
            "system_instruction": system_prompt,
            "tools": [types.Tool(google_search=types.GoogleSearch())],
            "temperature": 0.2,
        }
        if use_schema:
            config_kwargs["response_mime_type"] = "application/json"
            config_kwargs["response_schema"] = response_schema

        try:
            return client.models.generate_content(
                model=model,
                contents=user_message,
                config=types.GenerateContentConfig(**config_kwargs),
            )
        except APIError as exc:
            last_err = exc
            code = getattr(exc, "code", None)
            # 若特定模型在啟用 Google Search 時拒絕 response_schema，自動降級為純文字 JSON 輸出重試
            if code == 400 and use_schema:
                use_schema = False
                continue
            if code in (429, 500, 502, 503, 504) and attempt < max_attempts:
                time.sleep(base_delay * (2 ** (attempt - 1)))
                continue
            raise

    assert last_err is not None
    raise last_err


# --- 兩階段管線 ---


def run_scout(
    client: genai.Client,
    model: str,
    now_tw: datetime,
    recent_fingerprints: list[str],
) -> list[str]:
    raw_prompt = load_prompt("scout.md")
    current_time_str = now_tw.strftime("%Y-%m-%d %H:%M:%S (UTC+8)")
    recent_str = "\n".join(f"- {fp}" for fp in recent_fingerprints) if recent_fingerprints else "（過去 48 小時暫無已收錄事件）"

    rendered_prompt = render_template(
        raw_prompt,
        {
            "current_time": current_time_str,
            "recent_fingerprints": recent_str,
        },
    )

    response = call_gemini_grounded(
        client=client,
        model=model,
        system_prompt=rendered_prompt,
        user_message=f"請依系統規範執行聯網新聞篩選（目前台灣時間：{current_time_str}），僅輸出事件指紋 JSON 陣列。",
        response_schema=list[str],
    )

    if isinstance(response.parsed, list):
        candidates = response.parsed
    else:
        candidates = extract_json_payload(response.text or "")

    if not isinstance(candidates, list):
        raise ValueError(f"Scout 回傳格式非 JSON 陣列：{type(candidates)}")

    existing_set = set(recent_fingerprints)
    fresh: list[str] = []
    for item in candidates:
        fp = str(item).strip()
        if fp and fp not in existing_set and fp not in fresh:
            fresh.append(fp)

    return fresh


def run_editor(
    client: genai.Client,
    model: str,
    now_tw: datetime,
    fingerprint: str,
) -> dict[str, Any]:
    raw_prompt = load_prompt("editor.md")
    current_time_str = now_tw.strftime("%Y-%m-%d %H:%M:%S (UTC+8)")

    rendered_prompt = render_template(
        raw_prompt,
        {
            "current_time": current_time_str,
            "fingerprint": fingerprint,
        },
    )

    response = call_gemini_grounded(
        client=client,
        model=model,
        system_prompt=rendered_prompt,
        user_message=f"請針對事件指紋「{fingerprint}」執行多源聯網查證與民初報刊體整理，僅輸出指定之 Raw JSON 物件。",
        response_schema=EditorReport,
    )

    if isinstance(response.parsed, EditorReport):
        report = response.parsed
    else:
        raw_obj = extract_json_payload(response.text or "")
        report = EditorReport.model_validate(raw_obj)

    record = report.model_dump()
    # 強制鎖定指紋與系統歸檔時間戳
    record["fp"] = fingerprint
    record["archived_at_tw"] = now_tw.isoformat()
    return record


def write_event_immutable(record: dict[str, Any]) -> Path | None:
    """主文鎖死、僅可追加原則：既有主檔絕不覆寫。"""
    EVENTS_DIR.mkdir(parents=True, exist_ok=True)
    base_name = sanitize_filename(record["fp"])
    target_path = EVENTS_DIR / f"{base_name}.json"

    if target_path.exists():
        conflict_path = EVENTS_DIR / f"{base_name}.{int(time.time())}.conflict.json"
        conflict_path.write_text(
            json.dumps(record, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        return None

    target_path.write_text(
        json.dumps(record, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return target_path


def rebuild_index() -> None:
    """重建 data/index.json 輕量索引，供靜態網頁直接載入列表。"""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    entries: list[dict[str, Any]] = []

    if EVENTS_DIR.exists():
        for json_path in EVENTS_DIR.glob("*.json"):
            if json_path.name.endswith((".append.json", ".conflict.json")):
                continue
            try:
                data = json.loads(json_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue

            append_path = EVENTS_DIR / f"{json_path.stem}.append.json"
            entries.append(
                {
                    "fp": data.get("fp", json_path.stem),
                    "file": f"events/{json_path.name}",
                    "has_append": append_path.exists(),
                    "category": data.get("category", ""),
                    "title": data.get("title", ""),
                    "background": data.get("background", ""),
                    "archived_at_tw": data.get("archived_at_tw", ""),
                    "source_count": len(data.get("sources") or []),
                }
            )

    entries.sort(key=lambda x: x.get("archived_at_tw", ""), reverse=True)
    INDEX_PATH.write_text(
        json.dumps(
            {
                "updated_at_tw": datetime.now(TZ_TW).isoformat(),
                "total": len(entries),
                "events": entries,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )


def main() -> None:
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError("缺少 GEMINI_API_KEY 或 GOOGLE_API_KEY 環境變數。")

    
    scout_model = os.environ.get("SCOUT_MODEL", "gemini-3.5-flash-lite")
    editor_model = os.environ.get("EDITOR_MODEL", "gemini-3.5-flash-lite")

    now_tw = datetime.now(TZ_TW)
    recent_fps = collect_recent_fingerprints(now_tw=now_tw, hours=48)

    client = genai.Client(api_key=api_key)

    fingerprints = run_scout(
        client=client,
        model=scout_model,
        now_tw=now_tw,
        recent_fingerprints=recent_fps,
    )
    print(f"[Scout] 篩出新事件指紋共 {len(fingerprints)} 筆：{fingerprints}")

    saved_count = 0
    for fp in fingerprints:
        try:
            record = run_editor(
                client=client,
                model=editor_model,
                now_tw=now_tw,
                fingerprint=fp,
            )
            out_path = write_event_immutable(record)
            if out_path is not None:
                saved_count += 1
                print(f"[Editor] 歸檔成功：{out_path.name}")
            else:
                print(f"[Editor] 主文已鎖定，略過覆寫：{fp}")
        except Exception as exc:
            print(f"[Editor][Error] 指紋「{fp}」處理失敗：{exc}")

    rebuild_index()
    print(f"[Done] 本輪新增 {saved_count} / {len(fingerprints)} 筆，索引已更新。")


if __name__ == "__main__":
    main()
