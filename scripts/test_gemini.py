import os
from google import genai
from google.genai import types

api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
if not api_key:
    raise RuntimeError("請先設定環境變數 GEMINI_API_KEY")

client = genai.Client(api_key=api_key)
model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")

# 最簡測試：只傳一句話確認串接與回傳
resp = client.models.generate_content(
    model=model,
    contents="請用繁體中文回覆「連線成功」四個字。",
)
print("基本連線：", resp.text)

# 進階一步：測試是否能搭配 Google Search 聯網
resp_search = client.models.generate_content(
    model=model,
    contents="今天台灣時間幾點幾分？用一句話簡短回答。",
    config=types.GenerateContentConfig(
        tools=[types.Tool(google_search=types.GoogleSearch())],
    ),
)
print("聯網測試：", resp_search.text)
