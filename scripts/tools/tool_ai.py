"""
Gemini AI 呼叫封裝、重試控制、輸入精簡與回應解析工具模組。

職責：
- 解析環境變數 API Key 與讀取外部系統提示詞。
- 封裝 Gemini 呼叫、503 指數退避重試與 Token 用量抽取。
- 統一提供輸入文字壓縮、時區時間轉換與 JSON 物件／陣列安全解析。

邊界條件：
- 嚴禁寫入預設模型提示詞路徑或新聞業務 Schema 規則。
- 模型回傳非預期 JSON 結構時直接拋出 ValueError 交由上層處置。
"""
from __future__ import annotations

from datetime import datetime
import json
import os
from pathlib import Path
import re
import time
from typing import Any
from zoneinfo import ZoneInfo

from google import genai
from google.genai import errors, types

from tools.tool_storage import resolve_path

TAIPEI_TZ = ZoneInfo("Asia/Taipei")
DEFAULT_MODEL = "gemini-3.5-flash-lite"


def now_taipei() -> datetime:
    """回傳目前台北時區（Asia/Taipei）時間。"""
    return datetime.now(TAIPEI_TZ)


def parse_iso_taipei(raw: Any) -> datetime | None:
    """
    將 ISO 時間字串解析為台北時區 datetime。

    輸入：
    - raw: ISO 時間字串（支援 `Z` 結尾）。

    輸出：
    - 帶台北時區的 datetime；無效或空字串回傳 None。
    """
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        return dt.astimezone(TAIPEI_TZ) if dt.tzinfo else dt.replace(tzinfo=TAIPEI_TZ)
    except ValueError:
        return None


def resolve_api_key(*env_names: str) -> str:
    """
    依序檢查環境變數並回傳第一個非空的 API Key。

    輸入：
    - env_names: 優先順序排列的環境變數名稱。

    輸出：
    - 非空 API Key 字串；全部缺失時拋出 RuntimeError。
    """
    for name in env_names:
        if name:
            val = (os.environ.get(name) or "").strip()
            if val:
                return val
    raise RuntimeError(f"找不到可用的 Gemini API Key（已檢查：{', '.join(env_names)}）")


def load_prompt_text(path_str: str | None) -> tuple[str, str]:
    """
    讀取外部提示詞檔案內容。

    輸入：
    - path_str: 提示詞檔案路徑字串。

    輸出：
    - `(去頭尾空白之提示詞全文, 解析後實體路徑字串)`。

    邊界條件：
    - 路徑為空、檔案不存在或內容為空時直接拋出例外中斷。
    """
    if not path_str or not path_str.strip():
        raise ValueError("未指定提示詞檔案路徑")
    p = resolve_path(path_str)
    if not p.is_file():
        raise FileNotFoundError(f"找不到提示詞檔案：{p}")
    content = p.read_text(encoding="utf-8").strip()
    if not content:
        raise ValueError(f"提示詞檔案內容為空：{p}")
    return content, str(p)


def create_genai_client(api_key: str) -> genai.Client:
    """建立並回傳 Google GenAI 用戶端實例。"""
    return genai.Client(api_key=api_key)


def build_json_generation_config(
    system_instruction: str,
    temperature: float = 0.1,
) -> types.GenerateContentConfig:
    """組裝固定回傳 `application/json` 的模型生成設定物件。"""
    return types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=temperature,
        response_mime_type="application/json",
    )


def extract_usage(response: Any) -> dict[str, int]:
    """
    從模型回應物件抽取 Token 用量統計。

    輸入：
    - response: GenAI 回應物件。

    輸出：
    - 含 `prompt_tokens`、`candidates_tokens`、`total_tokens` 整數欄位的字典。
    """
    usage = getattr(response, "usage_metadata", None)
    if not usage:
        return {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    return {
        "prompt_tokens": int(getattr(usage, "prompt_token_count", 0) or 0),
        "candidates_tokens": int(getattr(usage, "candidates_token_count", 0) or 0),
        "total_tokens": int(getattr(usage, "total_tokens", getattr(usage, "total_token_count", 0)) or 0),
    }


def call_with_503_retry(
    client: genai.Client,
    model: str,
    prompt: str,
    config: types.GenerateContentConfig,
    max_retries: int,
) -> Any:
    """
    呼叫 Gemini 生成介面並在遇 503 暫時性錯誤時依 `[3, 6, 12, 20]` 秒退避重試。

    輸入：
    - client: GenAI 用戶端。
    - model: 模型名稱。
    - prompt: 使用者提示詞內容。
    - config: GenerateContentConfig 設定物件。
    - max_retries: 503 最大重試次數（<=0 時不重試）。

    輸出：
    - 原始模型回應物件；非 503 例外或重試耗盡時直接向上拋出。
    """
    delays = [3, 6, 12, 20]
    for attempt in range(max(0, max_retries) + 1):
        try:
            return client.models.generate_content(model=model, contents=prompt, config=config)
        except errors.APIError as exc:
            is_503 = getattr(exc, "code", None) == 503 or "503" in str(exc)
            if not is_503 or attempt >= max_retries:
                raise
            wait_sec = delays[min(attempt, len(delays) - 1)]
            print(f"[503 退避重試] 第 {attempt + 1}/{max_retries} 次，等待 {wait_sec} 秒...")
            time.sleep(wait_sec)


def compact_text(text: str, max_chars: int = 600) -> str:
    """
    壓縮送入模型或欄位的純文字：正規化換行空白、去除重複句段並限制字數上限。

    輸入：
    - text: 原始文字。
    - max_chars: 最大字元數（<=0 時不截斷）。

    輸出：
    - 去重且精簡後的文字，超長時於結尾補上省略符號 `…`。
    """
    if not text:
        return ""
    cleaned = re.sub(r"\r\n?", "\n", str(text))
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()

    parts = [p.strip() for p in re.split(r"(?<=[。！？；\n])", cleaned) if p.strip()]
    seen_parts: set[str] = set()
    deduped_parts: list[str] = []
    for part in parts:
        key = re.sub(r"[\s\W_]+", "", part)
        if not key or key in seen_parts:
            continue
        seen_parts.add(key)
        deduped_parts.append(part)

    merged = "".join(deduped_parts) if deduped_parts else cleaned
    merged = re.sub(r"\n{3,}", "\n\n", merged).strip()
    if max_chars > 0 and len(merged) > max_chars:
        return merged[: max_chars - 1].rstrip() + "…"
    return merged


def strip_markdown_fences(raw_text: str) -> str:
    """移除模型輸出外圍的 ```json ... ``` Markdown 程式碼圍欄。"""
    text = (raw_text or "").strip()
    if text.startswith("```"):
        lines = [line for line in text.splitlines() if not line.strip().startswith("```")]
        return "\n".join(lines).strip()
    return text


def parse_json_dict(raw_text: str, extract_brace_fallback: bool = False) -> dict[str, Any]:
    """
    解析模型回傳之 JSON 物件字串。

    輸入：
    - raw_text: 模型原始回應文字。
    - extract_brace_fallback: True 時於解析失敗後嘗試擷取首尾 `{...}` 區塊再解析，且若結果為首項是字典的單元素陣列則解開。

    輸出：
    - 解析後的 dict；空白或非字典時拋出 ValueError / json.JSONDecodeError。
    """
    text = strip_markdown_fences(raw_text)
    if not text:
        raise ValueError("模型回傳空白內容")

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        if not extract_brace_fallback:
            raise
        start = text.find("{")
        end = text.rfind("}")
        if start == -1 or end <= start:
            raise
        parsed = json.loads(text[start : end + 1])

    if extract_brace_fallback and isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
        parsed = parsed[0]

    if not isinstance(parsed, dict):
        raise ValueError("模型回傳非 JSON 物件")
    return parsed


def parse_json_list(raw_text: str) -> list[Any]:
    """
    解析模型回傳之 JSON 陣列字串。

    輸入：
    - raw_text: 模型原始回應文字。

    輸出：
    - 解析後的 list；非陣列時拋出 ValueError。
    """
    text = strip_markdown_fences(raw_text)
    parsed = json.loads(text)
    if not isinstance(parsed, list):
        raise ValueError("模型回傳非 JSON 陣列")
    return parsed
