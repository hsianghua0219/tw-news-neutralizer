import json
import os
from datetime import datetime, timezone
from pathlib import Path
from google import genai
from google.genai import types

MODEL_NAME = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

PROMPT = """
請先在腦中自行捏造 1 則貼近台灣常見媒體口吻的市政或交通短新聞（約 150～220 字，包含帶情緒或立場的描述），
接著立刻依照以下規則將它整理處理後輸出：
1. 語氣去情緒化、客觀中立，若有單一立場請補齊「另一方可能關切或回應的觀點」的平衡說明。
2. 敘事風格採用沉穩、克制、帶早期民國報刊敘事韻味但現代讀者能讀懂的繁體中文。
3. 嚴格以 JSON 物件輸出，不要加 markdown 程式碼圍欄，欄位如下：
{
  "fabricated_raw": "捏造的原始短新聞",
  "neutralized_title": "改寫後標題",
  "neutralized_body": "平衡改寫後正文",
  "counter_perspective": "補充的另一方視角或待查證點"
}
"""


def main() -> None:
  api_key = os.getenv("GEMINI_API_KEY")
  if not api_key:
    raise RuntimeError("缺少 GEMINI_API_KEY 環境變數")

  client = genai.Client(api_key=api_key)

  # 先不啟用 GoogleSearch 工具，只測純模型生成與處理
  response = client.models.generate_content(
      model=MODEL_NAME,
      contents=PROMPT,
      config=types.GenerateContentConfig(
          temperature=0.7,
          response_mime_type="application/json",
      ),
  )

  raw_text = response.text or ""
  parsed = json.loads(raw_text)

  out_dir = Path("output")
  out_dir.mkdir(parents=True, exist_ok=True)
  out_path = out_dir / "smoke_result.json"

  payload = {
      "generated_at": datetime.now(timezone.utc).isoformat(),
      "model": MODEL_NAME,
      "result": parsed,
  }
  out_path.write_text(
      json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
  )

  usage = getattr(response, "usage_metadata", None)
  print("=== 煙霧測試成功 ===")
  print(f"輸出檔案：{out_path}")
  if usage:
    print(f"Prompt Tokens: {getattr(usage, 'prompt_token_count', 'N/A')}")
    print(f"Candidates Tokens: {getattr(usage, 'candidates_token_count', 'N/A')}")
    print(f"Total Tokens: {getattr(usage, 'total_token_count', 'N/A')}")
  print("\n--- 處理後內容預覽 ---")
  print(json.dumps(parsed, ensure_ascii=False, indent=2))


if __name__ == "__main__":
  main()
