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
import threading
import time
from typing import Any
from zoneinfo import ZoneInfo

from google import genai
from google.genai import errors, types

from tools.tool_config import (
    get_timezone,
    load_local_env,
    render_prompt_template,
)
from tools.tool_storage import resolve_path

TAIPEI_TZ = ZoneInfo("Asia/Taipei")
DEFAULT_MODEL = "gemini-3.5-flash-lite"
GLOBAL_FALLBACK_MODELS: tuple[str, ...] = ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite")
GEMMA_SEMANTIC_MODELS: tuple[str, ...] = ("gemma-4-26b-a4b-it", "gemma-4-31b-it")
_gemma_rotation_lock = threading.Lock()
_gemma_rotation_cursor = 0


def get_site_tz() -> ZoneInfo:
    """回傳目前站點設定檔所指定之時區（預設 Asia/Taipei）。"""
    try:
        return get_timezone()
    except Exception:
        return TAIPEI_TZ


def now_taipei() -> datetime:
    """回傳目前站點設定時區時間（預設為台北時區 Asia/Taipei）。"""
    return datetime.now(get_site_tz())


def parse_iso_taipei(raw: Any) -> datetime | None:
    """
    將 ISO 時間字串解析為站點設定時區 datetime。

    輸入：
    - raw: ISO 時間字串（支援 `Z` 結尾）。

    輸出：
    - 帶站點設定時區的 datetime；無效或空字串回傳 None。
    """
    if not isinstance(raw, str) or not raw.strip():
        return None
    tz = get_site_tz()
    try:
        dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        return dt.astimezone(tz) if dt.tzinfo else dt.replace(tzinfo=tz)
    except ValueError:
        return None


def resolve_api_key(*env_names: str) -> str:
    """
    依序檢查環境變數（自動載入本地 `.env`）並回傳第一個非空的 API Key。

    輸入：
    - env_names: 優先順序排列的環境變數名稱。

    輸出：
    - 非空 API Key 字串；全部缺失時拋出 RuntimeError。
    """
    load_local_env()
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


_v1beta_clients_lock = threading.Lock()
_v1beta_clients: dict[str, genai.Client] = {}


def create_genai_client(api_key: str, api_version: str | None = None) -> genai.Client:
    """建立並回傳 Google GenAI 用戶端實例。"""
    kwargs: dict[str, Any] = {"api_key": api_key}
    if api_version:
        kwargs["http_options"] = (
            types.HttpOptions(api_version=api_version)
            if hasattr(types, "HttpOptions")
            else {"api_version": api_version}
        )
    return genai.Client(**kwargs)


def _get_v1beta_client(base_client: genai.Client) -> genai.Client:
    """為需要 v1beta 端點的模型（如 gemini-3-flash-preview）取得或快取對應的 v1beta Client。"""
    api_client = getattr(base_client, "_api_client", None)
    http_opts = getattr(api_client, "_http_options", None)
    if getattr(http_opts, "api_version", None) == "v1beta":
        return base_client
    api_key = str(getattr(api_client, "api_key", "") or "").strip()
    if not api_key:
        api_key = resolve_api_key("GEMINI_KEY_WRITER", "GEMINI_KEY_SCOUT", "GEMINI_API_KEY")
    with _v1beta_clients_lock:
        cached = _v1beta_clients.get(api_key)
        if cached is None:
            cached = create_genai_client(api_key, api_version="v1beta")
            _v1beta_clients[api_key] = cached
        return cached


def _build_thinking_config(thinking_level: str | None) -> Any | None:
    """依指定思考層級建構 ThinkingConfig（如 `MINIMAL`）；不支援時回傳 None。"""
    level = str(thinking_level or "").strip().upper()
    if not level or not hasattr(types, "ThinkingConfig"):
        return None
    try:
        return types.ThinkingConfig(thinking_level=level)
    except Exception:
        return None


def build_json_generation_config(
    system_instruction: str = "",
    temperature: float | None = 0.1,
    thinking_level: str | None = None,
    max_output_tokens: int | None = None,
) -> types.GenerateContentConfig:
    """組裝固定回傳 `application/json` 的模型生成設定物件。"""
    kwargs: dict[str, Any] = {
        "response_mime_type": "application/json",
    }
    if system_instruction:
        kwargs["system_instruction"] = system_instruction
    if temperature is not None:
        kwargs["temperature"] = temperature
    thinking_cfg = _build_thinking_config(thinking_level)
    if thinking_cfg is not None:
        kwargs["thinking_config"] = thinking_cfg
    if max_output_tokens is not None and max_output_tokens > 0:
        kwargs["max_output_tokens"] = int(max_output_tokens)
    return types.GenerateContentConfig(**kwargs)


def build_text_generation_config(
    system_instruction: str = "",
    temperature: float | None = 0.1,
    thinking_level: str | None = None,
    max_output_tokens: int | None = None,
) -> types.GenerateContentConfig:
    """組裝純文字回傳的模型生成設定物件。"""
    kwargs: dict[str, Any] = {}
    if system_instruction:
        kwargs["system_instruction"] = system_instruction
    if temperature is not None:
        kwargs["temperature"] = temperature
    thinking_cfg = _build_thinking_config(thinking_level)
    if thinking_cfg is not None:
        kwargs["thinking_config"] = thinking_cfg
    if max_output_tokens is not None and max_output_tokens > 0:
        kwargs["max_output_tokens"] = int(max_output_tokens)
    return types.GenerateContentConfig(**kwargs)


def _resolve_model_config(
    model_name: str,
    config: types.GenerateContentConfig,
) -> types.GenerateContentConfig:
    """依模型相容性調整生成設定（Gemini 4 系列不支援 temperature 等取樣參數）。"""
    normalized = str(model_name or "").strip().lower()
    if normalized.startswith("gemini-4-") and hasattr(config, "model_copy"):
        updates: dict[str, Any] = {
            "temperature": None,
            "top_p": None,
            "top_k": None,
            "candidate_count": None,
        }
        t_cfg = getattr(config, "thinking_config", None)
        t_lvl = str(getattr(t_cfg, "thinking_level", "") or "").strip().upper()
        if "MINIMAL" in t_lvl:
            updates["thinking_config"] = None
        return config.model_copy(update=updates)
    return config


def extract_usage(response: Any) -> dict[str, int]:
    """
    從模型回應物件抽取 Token 用量統計（含 thinking/thoughts tokens 安全校驗）。

    輸入：
    - response: GenAI 回應物件。

    輸出：
    - 含 `prompt_tokens`、`candidates_tokens`、`total_tokens` 整數欄位的字典；
      若回應帶 `thoughts_token_count` 且大於 0，同步附上 `thoughts_tokens`。
    """
    usage = getattr(response, "usage_metadata", None)
    if not usage:
        return {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}
    prompt_tokens = int(getattr(usage, "prompt_token_count", 0) or 0)
    candidates_tokens = int(getattr(usage, "candidates_token_count", 0) or 0)
    thoughts_tokens = int(getattr(usage, "thoughts_token_count", 0) or 0)
    raw_total = int(getattr(usage, "total_tokens", getattr(usage, "total_token_count", 0)) or 0)
    total_tokens = max(raw_total, prompt_tokens + candidates_tokens + thoughts_tokens)
    out: dict[str, int] = {
        "prompt_tokens": prompt_tokens,
        "candidates_tokens": candidates_tokens,
        "total_tokens": total_tokens,
    }
    if thoughts_tokens > 0:
        out["thoughts_tokens"] = thoughts_tokens
    return out


def _extract_error_code(exc: Exception) -> int | None:
    """從 GenAI API 例外物件或錯誤訊息中抽取 HTTP 狀態碼（如 404、429、503）。"""
    for attr in ("code", "status_code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int):
            return val
        if isinstance(val, str) and val.strip().isdigit():
            return int(val.strip())
    msg = str(exc)
    for candidate in (404, 429, 503):
        if str(candidate) in msg:
            return candidate
    upper_msg = msg.upper()
    if "RESOURCE_EXHAUSTED" in upper_msg or "TOO MANY REQUESTS" in upper_msg:
        return 429
    if "NOT_FOUND" in upper_msg:
        return 404
    return None


def call_with_503_retry(
    client: genai.Client,
    model: str,
    prompt: str,
    config: types.GenerateContentConfig,
    max_retries: int,
) -> Any:
    """
    呼叫 Gemini 生成介面並在遇 503 暫時性錯誤時依 `[3, 6, 12, 20]` 秒退避重試；
    若遇 429 或 404 則不重試並立即向上拋出交由備援鏈接手。

    輸入：
    - client: GenAI 用戶端。
    - model: 模型名稱。
    - prompt: 使用者提示詞內容。
    - config: GenerateContentConfig 設定物件。
    - max_retries: 503 最大重試次數（<=0 時不重試）。

    輸出：
    - 原始模型回應物件；429/404、非 503 例外或重試耗盡時直接向上拋出。
    """
    delays = [3, 6, 12, 20]
    effective_config = _resolve_model_config(model, config)
    retries = max(0, max_retries)
    active_client = _get_v1beta_client(client) if model == "gemini-3-flash-preview" else client

    for attempt in range(retries + 1):
        try:
            return active_client.models.generate_content(
                model=model,
                contents=prompt,
                config=effective_config,
            )
        except errors.APIError as exc:
            err_code = _extract_error_code(exc)
            if err_code in (404, 429):
                raise
            is_503 = err_code == 503
            if not is_503 or attempt >= retries:
                raise
            wait_sec = delays[min(attempt, len(delays) - 1)]
            print(f"[503 退避重試] {model} 第 {attempt + 1}/{retries} 次，等待 {wait_sec} 秒...")
            time.sleep(wait_sec)


def call_with_fallback_chain(
    client: genai.Client,
    model_chain: list[str],
    prompt: str,
    config: types.GenerateContentConfig,
    max_retries: int = 1,
    primary_max_retries: int | None = None,
    include_global_fallback: bool = True,
) -> tuple[Any, str]:
    """
    依序嘗試模型鏈路 (model_chain)，若失敗（含 429/404 直接轉備援）則自動降級至下一順位與總備援模型。

    總備援預設順位：優先 `gemini-3.5-flash-lite`，次之 `gemini-3.1-flash-lite`。

    輸入：
    - client: GenAI 用戶端。
    - model_chain: 優先順序排列的模型名稱清單。
    - prompt: 提示詞內容。
    - config: 生成設定。
    - max_retries: 總備援模型的 503 重試次數（當未指定 `primary_max_retries` 時亦套用於主模型）。
    - primary_max_retries: 主模型／輪替模型的 503 重試次數上限；設定後可讓主模型快速失敗並切入總備援。
    - include_global_fallback: True 時自動在鏈路尾端補上 `GLOBAL_FALLBACK_MODELS`（預設 True）。

    輸出：
    - `(response, 實際成功採用的模型名稱)`。
    """
    cleaned_chain: list[str] = []
    for m in model_chain:
        name = str(m).strip()
        if name and name not in cleaned_chain:
            cleaned_chain.append(name)

    if include_global_fallback:
        for fb_model in GLOBAL_FALLBACK_MODELS:
            if fb_model not in cleaned_chain:
                cleaned_chain.append(fb_model)

    last_exc = None
    for idx, model_name in enumerate(cleaned_chain):
        is_global_fallback = model_name in GLOBAL_FALLBACK_MODELS
        model_retries = (
            max_retries
            if (primary_max_retries is None or is_global_fallback)
            else primary_max_retries
        )
        try:
            res = call_with_503_retry(client, model_name, prompt, config, max_retries=model_retries)
            if idx > 0:
                print(f"[模型降級成功] 已從前序模型平滑降級至：{model_name}")
            return res, model_name
        except Exception as exc:
            last_exc = exc
            err_code = _extract_error_code(exc)
            err_str = str(exc)
            if err_code in (404, 429):
                print(f"[模型快速備援] 模型 `{model_name}` 回傳 {err_code}，直接轉入下一順位／備援（{err_str}）")
            else:
                print(f"[模型調度警告] 嘗試模型 `{model_name}` 失敗（{err_str}），嘗試降級至下一順位...")
            continue

    raise RuntimeError(f"模型鏈路全部嘗試失敗（共 {len(cleaned_chain)} 個模型）。最後錯誤：{last_exc}")


def _next_gemma_semantic_chain(rotation_index: int | None = None) -> list[str]:
    """取得短語句語意判斷的 Gemma 4 呼叫順序（預設 26B 優先、31B 次之；有指定 rotation_index 時依序輪替）。"""
    if rotation_index is None:
        return list(GEMMA_SEMANTIC_MODELS)
    idx = int(rotation_index) % len(GEMMA_SEMANTIC_MODELS)
    return [
        GEMMA_SEMANTIC_MODELS[(idx + offset) % len(GEMMA_SEMANTIC_MODELS)]
        for offset in range(len(GEMMA_SEMANTIC_MODELS))
    ]


def call_gemma_semantic_judge(
    prompt: str,
    system_instruction: str = "",
    expect_json: bool = False,
    temperature: float | None = 0.1,
    thinking_level: str | None = "MINIMAL",
    max_output_tokens: int | None = None,
    client: genai.Client | None = None,
    api_key: str | None = None,
    max_retries: int = 3,
    rotation_index: int | None = None,
) -> dict[str, Any]:
    """
    預留給短語句語意判斷的 Gemma 4 共用接口（支援純文字與 JSON 回傳）。

    調度規則：
    - 預設優先呼叫 `gemma-4-26b-a4b-it`，失敗再降級 `gemma-4-31b-it`（無 30 秒等待間隔）。
    - 預設套用 `thinking_level="MINIMAL"` 嚴格壓抑發散思考 Token。
    - 同一模型報錯不重試不等待，直接降級切換另一顆 Gemma 4；兩者皆失敗才走總備援。

    輸入：
    - prompt: 待判斷短語句與任務提示詞。
    - system_instruction: 選填系統指令。
    - expect_json: True 回傳 JSON 並解析至 `data`；False 回傳純文字。
    - temperature: 取樣溫度（預設 0.1）。
    - thinking_level: 思考層級（預設 `"MINIMAL"` 禁止發散思考）。
    - max_output_tokens: 選填最大輸出 Token 上限。
    - client, api_key: 選填 GenAI 用戶端或 API Key（預設讀取 `GEMINI_KEY_SCOUT` / `GEMINI_API_KEY`）。
    - max_retries: 總備援層的 503 重試次數（Gemma 4 本身固定為 0 次重試）。
    - rotation_index: 選填輪替序號（未指定時自動遞增輪替）。

    輸出：
    - 含 `text`、`data`、`model`、`usage` 的結果字典。
    """
    active_client = client or create_genai_client(api_key or resolve_api_key("GEMINI_KEY_SCOUT", "GEMINI_API_KEY"))
    config = (
        build_json_generation_config(
            system_instruction=system_instruction,
            temperature=temperature,
            thinking_level=thinking_level,
            max_output_tokens=max_output_tokens,
        )
        if expect_json
        else build_text_generation_config(
            system_instruction=system_instruction,
            temperature=temperature,
            thinking_level=thinking_level,
            max_output_tokens=max_output_tokens,
        )
    )
    gemma_chain = _next_gemma_semantic_chain(rotation_index=rotation_index)
    response, used_model = call_with_fallback_chain(
        active_client,
        gemma_chain,
        prompt,
        config,
        max_retries=max_retries,
        primary_max_retries=0,
    )
    raw_text = (getattr(response, "text", "") or "").strip()
    parsed_data: Any = None
    if expect_json:
        cleaned = strip_markdown_fences(raw_text)
        if not cleaned:
            raise ValueError("模型回傳空白內容")
        try:
            parsed_data = json.loads(cleaned)
        except json.JSONDecodeError:
            parsed_data = parse_json_dict(raw_text, extract_brace_fallback=True)
    return {
        "text": raw_text,
        "data": parsed_data,
        "model": used_model,
        "usage": extract_usage(response),
    }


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


def _extract_fenced_json_block(text: str) -> str:
    """若文字中內嵌 ```json ... ``` 圍欄，擷取其內文。"""
    match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, flags=re.IGNORECASE)
    return match.group(1).strip() if match else ""


def _repair_json_text(text: str) -> str:
    """
    對模型回傳之微損 JSON 進行字串感知（string-aware）安全修補：
    - 字串內部：僅跳脫原始控制字元（換行、歸位、Tab 與 <0x20 控制碼）。
    - 字串外部：移除 `//` 與 `/* ... */` 註解、尾隨或多餘逗號（`,}` / `,]` / `,,`），
      並替物件位置上未加雙引號或單引號包覆的 ASCII 鍵名補上雙引號。
    """
    # 第一階段：逃逸字串內控制字元、移除字串外註解
    stage1: list[str] = []
    i = 0
    n = len(text)
    in_string = False
    escape = False
    while i < n:
        ch = text[i]
        if in_string:
            if escape:
                stage1.append(ch)
                escape = False
            elif ch == "\\":
                stage1.append(ch)
                escape = True
            elif ch == '"':
                stage1.append(ch)
                in_string = False
            elif ch == "\n":
                stage1.append("\\n")
            elif ch == "\r":
                stage1.append("\\r")
            elif ch == "\t":
                stage1.append("\\t")
            elif ord(ch) < 0x20:
                stage1.append(f"\\u{ord(ch):04x}")
            else:
                stage1.append(ch)
            i += 1
            continue

        if ch == '"':
            stage1.append(ch)
            in_string = True
            i += 1
        elif ch == "/" and i + 1 < n and text[i + 1] == "/":
            i += 2
            while i < n and text[i] != "\n":
                i += 1
        elif ch == "/" and i + 1 < n and text[i + 1] == "*":
            i += 2
            while i + 1 < n and not (text[i] == "*" and text[i + 1] == "/"):
                i += 1
            i += 2
        else:
            stage1.append(ch)
            i += 1

    cleaned = "".join(stage1)

    # 第二階段：字串外移除尾隨／重複逗號，並修補 { key: / , key: / 'key':
    stage2: list[str] = []
    i = 0
    n = len(cleaned)
    in_string = False
    escape = False
    expect_key = False
    while i < n:
        ch = cleaned[i]
        if in_string:
            stage2.append(ch)
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            i += 1
            continue

        if ch == '"':
            stage2.append(ch)
            in_string = True
            expect_key = False
            i += 1
            continue

        if ch == "{":
            stage2.append(ch)
            expect_key = True
            i += 1
            continue

        if ch == ",":
            j = i + 1
            while j < n and cleaned[j] in " \t\r\n":
                j += 1
            # 略過尾隨逗號或連續逗號
            if j >= n or cleaned[j] in "]},":
                i += 1
                continue
            stage2.append(ch)
            # 若身處物件層級（前一個未閉合括號是 `{`）則下一個 token 預期為鍵名
            expect_key = _is_in_json_object(stage2)
            i += 1
            continue

        if ch in "}]":
            stage2.append(ch)
            expect_key = False
            i += 1
            continue

        if ch in " \t\r\n":
            stage2.append(ch)
            i += 1
            continue

        if expect_key:
            # 單引號鍵名：'key':
            if ch == "'":
                m = re.match(r"'([A-Za-z_][A-Za-z0-9_]*)'\s*:", cleaned[i:])
                if m:
                    stage2.append(f'"{m.group(1)}"')
                    i += len(m.group(0)) - 1
                    expect_key = False
                    continue
            # 未加引號的 ASCII 鍵名：key:
            m = re.match(r"([A-Za-z_][A-Za-z0-9_]*)\s*:", cleaned[i:])
            if m:
                stage2.append(f'"{m.group(1)}"')
                i += len(m.group(0)) - 1
                expect_key = False
                continue
            expect_key = False

        stage2.append(ch)
        i += 1

    return "".join(stage2)


def _is_in_json_object(buf: list[str]) -> bool:
    """判斷目前字串外緩衝區尾端最內層未閉合結構是否為 `{}` 物件。"""
    stack: list[str] = []
    in_str = False
    esc = False
    for part in buf:
        for ch in part:
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == '"':
                    in_str = False
            elif ch == '"':
                in_str = True
            elif ch in "{[":
                stack.append(ch)
            elif ch in "}]" and stack:
                stack.pop()
    return bool(stack and stack[-1] == "{")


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
    except json.JSONDecodeError as orig_exc:
        candidates: list[str] = [text]
        fenced = _extract_fenced_json_block(raw_text or "")
        if fenced and fenced != text:
            candidates.append(fenced)
        if extract_brace_fallback:
            for src in list(candidates):
                start = src.find("{")
                end = src.rfind("}")
                if start != -1 and end > start:
                    snippet = src[start : end + 1]
                    if snippet not in candidates:
                        candidates.append(snippet)

        parsed = None
        recovered = False
        for cand in candidates:
            for variant in (cand, _repair_json_text(cand)):
                try:
                    parsed = json.loads(variant)
                    recovered = True
                    break
                except json.JSONDecodeError:
                    continue
            if recovered:
                break
        if not recovered:
            raise orig_exc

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
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        parsed = json.loads(_repair_json_text(text))
    if not isinstance(parsed, list):
        raise ValueError("模型回傳非 JSON 陣列")
    return parsed
