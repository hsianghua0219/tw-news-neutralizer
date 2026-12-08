import json
import os
import re
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import types


DEFAULT_ONLINE_PROMPT = """News editor | {fingerprint} | {current_time} | +search | facts only, no fake.

Rules:
1. 繁中禁簡；keep modern/law/tech terms. Style: 淺近文白相間民初報刊體, 簡約持重; use: 據悉、惟、然則、揆諸、尚待釐清、姑誌於此、各執一詞、嗣後.
2. 主詞動作開頭; ban AI clichés (總而言之、值得注意的是、引發廣泛關注、展現出) & clickbait/感官詞 (打臉、痛批、網炸鍋、驚爆、神隱、甩鍋). Use calm verbs (指稱、表示、提出質疑、回應、駁斥、說明); 標註主張；非官方或法院裁決不定論.
3. `side_a`/`side_b`: only stated positions/impacts; none/no reply -> `points:[]` or 註無公開回應, no fake/filler.
4. `notice`: wiki-style note, `""` if none; `needs_followup`: bool (developing or 宜日檢).
5. Raw JSON only:

{
  "category": "台灣政治 | 民生經濟 | 社會公共 | 國際動態 | 科技產業",
  "title": "20-35字, no ?/!",
  "background": "100-180字, 時間地點主體起因",
  "perspectives": {
    "side_a": { "label": "中性標籤", "points": [] },
    "side_b": { "label": "中性標籤", "points": [] }
  },
  "notice": "",
  "needs_followup": true
}"""

DEFAULT_OFFLINE_PROMPT = """News editor | {fingerprint} | {current_time} | RSS only | no guess, no fake.

Rules:
1. 繁中禁簡；keep modern/law/tech terms. Style: 淺近文白相間民初報刊體, 簡約持重; use: 據悉、惟、然則、揆諸、尚待釐清、姑誌於此、各執一詞、嗣後.
2. 文內為限, 未載勿補. 主詞動作開頭; ban AI clichés (總而言之、值得注意的是、引發廣泛關注、展現出) & clickbait/感官詞 (打臉、痛批、網炸鍋、驚爆、神隱、甩鍋). Use calm verbs (指稱、表示、提出質疑、回應、駁斥、說明); 標註文內主張；非文載官方或法院裁決不定論.
3. `side_a`/`side_b`: only stated positions/impacts in text; none -> `points:[]`, no fake/filler.
4. `notice`: wiki-style note, `""` if none; `needs_followup`: bool (developing or 宜日檢).
5. Raw JSON only:

{
  "category": "台灣政治 | 民生經濟 | 社會公共 | 國際動態 | 科技產業",
  "title": "20-35字, no ?/!",
  "background": "100-180字, 時間地點主體起因",
  "perspectives": {
    "side_a": { "label": "中性標籤", "points": [] },
    "side_b": { "label": "中性標籤", "points": [] }
  },
  "notice": "",
  "needs_followup": true
}"""


def resolve_api_key(preferred_env: str = "GEMINI_KEY_WRITER", fallback_env: str = "GEMINI_API_KEY") -> str:
    """檢查指定 Key，無效或未設定則退回預設 Key。"""
    for env_name in (preferred_env, fallback_env):
        val = (os.getenv(env_name) or "").strip()
        if val:
            return val
    raise RuntimeError(f"找不到可用的 Gemini API Key（已檢查 {preferred_env} 與 {fallback_env}）。")


def load_prompt_template(path: str, fallback: str) -> str:
    p = Path(path)
    if p.exists() and p.is_file():
        content = p.read_text(encoding="utf-8").strip()
        if content:
            return content
    return fallback


def get_current_tw_time() -> str:
    tz = timezone(timedelta(hours=8))
    return datetime.now(tz).strftime("%Y-%m-%d %H:%M:%S +08:00")


def extract_rss_text(item: Dict[str, Any]) -> str:
    """安全擷取現有欄位；目前 fetch_rss 尚無完整內文欄位時，先彙整可用摘要/標題。"""
    parts: List[str] = []
    for key in ("title", "source", "published", "link", "summary", "description", "content", "rss_content"):
        val = item.get(key)
        if isinstance(val, str) and val.strip():
            parts.append(f"[{key}] {val.strip()}")
    return "\n".join(parts)


def parse_json_response(raw_text: str) -> Dict[str, Any]:
    text = (raw_text or "").strip()
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    return json.loads(text)


def call_gemini(
    client: genai.Client,
    model: str,
    prompt: str,
    enable_search: bool,
) -> Dict[str, Any]:
    config = types.GenerateContentConfig(
        temperature=0.2,
        response_mime_type="application/json",
        tools=[{"google_search": {}}] if enable_search else None,
    )
    resp = client.models.generate_content(
        model=model,
        contents=prompt,
        config=config,
    )
    if not resp.text:
        raise ValueError("Gemini 回應為空")
    return parse_json_response(resp.text)


def neutralize_item(
    item: Dict[str, Any],
    client: genai.Client,
    model: str = "gemini-2.5-flash",
    online_prompt_path: str = "prompts/editor.md",
    offline_prompt_path: str = "prompts/editor_offline.md",
    force_offline: bool = False,
) -> Dict[str, Any]:
    fingerprint = str(item.get("fingerprint") or item.get("id") or item.get("title") or "unknown")
    current_time = get_current_tw_time()
    rss_text = extract_rss_text(item)

    online_tpl = load_prompt_template(online_prompt_path, DEFAULT_ONLINE_PROMPT)
    offline_tpl = load_prompt_template(offline_prompt_path, DEFAULT_OFFLINE_PROMPT)

    # 1. 聯網模式（除非強制離線）
    if not force_offline:
        try:
            online_prompt = (
                online_tpl.replace("{fingerprint}", fingerprint).replace("{current_time}", current_time)
                + f"\n\nInput:\n{rss_text}"
            )
            result = call_gemini(client=client, model=model, prompt=online_prompt, enable_search=True)
            result["_mode"] = "online_search"
            return result
        except Exception as e:
            print(f"[warn] 聯網模式失敗（{fingerprint}），改走離線 RSS 降級：{e}")

    # 2. 離線 RSS 降級模式
    offline_prompt = (
        offline_tpl.replace("{fingerprint}", fingerprint).replace("{current_time}", current_time)
        + f"\n\nRSS:\n{rss_text}"
    )
    result = call_gemini(client=client, model=model, prompt=offline_prompt, enable_search=False)
    result["_mode"] = "offline_rss"
    return result


def run_batch(
    items: List[Dict[str, Any]],
    model: str = "gemini-3.5-flash-lite",
    force_offline: bool = False,
) -> List[Dict[str, Any]]:
    api_key = resolve_api_key(preferred_env="GEMINI_KEY_WRITER", fallback_env="GEMINI_API_KEY")
    client = genai.Client(api_key=api_key)

    outputs: List[Dict[str, Any]] = []
    for item in items:
        outputs.append(
            neutralize_item(
                item=item,
                client=client,
                model=model,
                force_offline=force_offline,
            )
        )
    return outputs


if __name__ == "__main__":
    sample_items = [
        {
            "fingerprint": "demo-001",
            "title": "範例新聞標題",
            "summary": "目前尚未接入完整 RSS 內文欄位，先以現有摘要測試。",
        }
    ]
    res = run_batch(sample_items)
    print(json.dumps(res, ensure_ascii=False, indent=2))
