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


def build_digest_prompt(candidates: list[dict[str, Any]], batch_index: int = 1, total_batches: int = 1) -> str:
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
目前處理第 {batch_index}/{total_batches} 批去重後的候選新聞。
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


def _chunk_list(items: list[dict[str, Any]], batch_size: int) -> list[list[dict[str, Any]]]:
    size = max(1, batch_size)
    return [items[i : i + size] for i in range(0, len(items), size)]


def run_smoke(model: str) -> None:
    parsed, stats = run_gemini_json(SMOKE_PROMPT, model=model)
    out_path = Path("output/smoke_result.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(parsed, ensure_ascii=False, indent=2), encoding="utf-8")
    print("=== 煙霧測試成功 ===")
    print(f"輸出檔案：{out_path}")
    print(f"Prompt Tokens: {stats['prompt_tokens']}")
    print(f"Candidates Tokens: {stats['candidates_tokens']}")
    print(f"Total Tokens: {stats['total_tokens']}")


def run_digest(model: str, hours: int, batch_size: int, dry_run: bool = False) -> None:
    import fetch_rss as fetch_rss_mod

    print(f"[診斷] 目前工作目錄：{Path.cwd()} | fetch_rss 路徑：{fetch_rss_mod.__file__}")
    raw_items = fetch_recent_rss(hours=hours)
    print(f"[診斷] fetch_recent_rss 回傳總筆數：{len(raw_items)}")

    # 不設 max_candidates 上限，保留所有去重後不重複的群組代表
    dedup_res = deduplicate_items(raw_items, threshold=0.55, max_candidates=None)
    candidates = dedup_res["candidates"]
    related_links = dedup_res["related_links"]

    if dry_run:
        preview_payload = {
            "mode": "dry_run_no_ai",
            "hours": hours,
            "batch_size": batch_size,
            "raw_count": len(raw_items),
            "candidate_count": len(candidates),
            "related_links_count": len(related_links),
            "candidates": candidates,
            "related_links": related_links,
        }
        out_path = Path("output/dry_run_preview.json")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(preview_payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print("=== 純本地預覽完成（未呼叫 Gemini） ===")
        print(f"輸出檔案：{out_path}")
        print(
            f"時間窗：{hours} 小時 | 原始抓取：{len(raw_items)} 筆 | "
            f"不重複候選全出：{len(candidates)} 筆 | 參考連結：{len(related_links)} 筆"
        )
        for i, c in enumerate(candidates, 1):
            print(f"{i}. [{c['source']}] {c['title']} ({c['url']})")
        return

    if not candidates:
        print("目前沒有可整合的候選新聞，略過呼叫 Gemini。")
        return

    batches = _chunk_list(candidates, batch_size=batch_size)
    total_batches = len(batches)
    digests_out: list[dict[str, Any]] = []
    cited_urls: set[str] = set()
    total_stats = {"prompt_tokens": 0, "candidates_tokens": 0, "total_tokens": 0}

    for idx, batch_items in enumerate(batches, 1):
        print(f"[批次整合] 執行第 {idx}/{total_batches} 批（共 {len(batch_items)} 篇）...")
        parsed, stats = run_gemini_json(
            build_digest_prompt(batch_items, batch_index=idx, total_batches=total_batches),
            model=model,
        )
        cited_ids = set(parsed.get("cited_ids") or [])
        for cid in cited_ids:
            if isinstance(cid, int) and 1 <= cid <= len(batch_items):
                cited_urls.add(batch_items[cid - 1]["url"])

        digests_out.append(
            {
                "batch": idx,
                "total_batches": total_batches,
                "candidate_count": len(batch_items),
                "digest": parsed,
            }
        )
        for key in total_stats:
            total_stats[key] += stats[key]

    for link_item in related_links:
        if link_item["url"] in cited_urls:
            link_item["status"] = "cited"
        elif link_item["status"] == "candidate":
            link_item["status"] = "unreferenced"

    final_payload = {
        "model": model,
        "batch_size": batch_size,
        "batch_count": total_batches,
        "total_candidates": len(candidates),
        "token_usage": total_stats,
        "batches": digests_out,
        "related_links": related_links,
    }

    out_path = Path("output/digest.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(final_payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print("=== RSS 分批整合測試完成 ===")
    print(f"輸出檔案：{out_path}")
    print(f"不重複候選總數：{len(candidates)} | 分批數：{total_batches}（每批最多 {batch_size} 篇） | 參考連結：{len(related_links)}")
    print(f"Prompt Tokens: {total_stats['prompt_tokens']}")
    print(f"Candidates Tokens: {total_stats['candidates_tokens']}")
    print(f"Total Tokens: {total_stats['total_tokens']}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--digest", action="store_true", help="執行 RSS 抓取、查重與分批整合改寫")
    parser.add_argument("--dry-run", action="store_true", help="只跑 RSS 抓取與本地查重，不呼叫 Gemini")
    parser.add_argument("--hours", type=int, default=12, help="抓取最近幾小時的 RSS")
    parser.add_argument(
        "--batch-size",
        "--max-integrate",
        dest="batch_size",
        type=int,
        default=5,
        help="每批送進 Gemini 整合的候選篇數上限（相容舊參數 --max-integrate）",
    )
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL)
    args = parser.parse_args()

    try:
        if args.digest or args.dry_run:
            run_digest(
                model=args.model,
                hours=args.hours,
                batch_size=args.batch_size,
                dry_run=args.dry_run,
            )
        else:
            run_smoke(model=args.model)
    except Exception as exc:
        err_msg = str(exc)
        if "402" in err_msg or "prepayment" in err_msg.lower():
            print("[提示] 偵測到 402 / 預付額度耗盡：請確認 GEMINI_API_KEY 所屬專案的計費／預付狀態，或改用純免費專案金鑰。")
        raise


if __name__ == "__main__":
    main()
