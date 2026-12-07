import argparse
import json
import os
from pathlib import Path
from typing import Any

from dedup import deduplicate_items
from fetch_rss import fetch_recent_rss

DEFAULT_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")

SMOKE_PROMPT = """
請先以繁體中文捏造一則帶有強烈情緒詞彙與單方指責的短新聞（約120~180字，主題自訂，例如市政工程或交通爭議），
接著將其改寫為沉穩、克制、帶早期報刊敘事韻味的平衡報導，並補充另一方觀點。
請嚴格以 JSON 格式輸出，包含以下欄位：
fabricated_raw, neutralized_title, neutralized_body, counter_perspective
"""


def build_digest_prompt(candidates: list[dict[str, Any]]) -> str:
    compact_items = [
        {
            "id": i + 1,
            "source": c["source"],
            "title": c["title"],
            "summary": c.get("summary", ""),
            "published_at": c.get("published_at", ""),
        }
        for i, c in enumerate(candidates)
    ]
    return f"""
你是一位講究克制、平衡與早期報刊敘事韻味的繁體中文新聞編輯。
請根據以下「已去重候選新聞清單」，整理出一份平衡報導摘要（不要憑空捏造未提及的事實，僅依據提供的標題與摘要做客觀梳理）：
1. neutralized_title：沉穩、客觀、具早期報刊敘事韻味的整合標題。
2. neutralized_body：去情緒化、平鋪直敘、交代主要事實與各方關切重點的整合內文。
3. perspectives：列出不同立場或受影響方的觀點摘要（陣列，每項含 party 與 viewpoint）。
4. cited_ids：列出這份整合主要參考到的候選編號（整數陣列，例如 [1, 2]）。

候選新聞清單（JSON）：
{json.dumps(compact_items, ensure_ascii=False, indent=2)}

請嚴格輸出合法 JSON，不要包含多餘說明文字。
"""


def run_gemini_json(prompt: str, model: str = DEFAULT_MODEL) -> tuple[dict[str, Any], dict[str, int]]:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("缺少環境變數 GEMINI_API_KEY")

    # 僅在真正呼叫 Gemini 時才匯入，避免 --dry-run 因未裝 google-genai 而中斷
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.3,
        ),
    )
    raw_text = (response.text or "").strip()
    parsed = json.loads(raw_text)

    usage = response.usage_metadata
    token_stats = {
        "prompt_tokens": getattr(usage, "prompt_token_count", 0) or 0,
        "candidates_tokens": getattr(usage, "candidates_token_count", 0) or 0,
        "total_tokens": getattr(usage, "total_token_count", 0) or 0,
    }
    return parsed, token_stats
