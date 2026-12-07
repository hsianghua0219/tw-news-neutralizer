import re
from typing import Any


def normalize_title(title: str) -> str:
    text = title.strip().lower()
    # 移除常見前綴與標點／空白，保留中英數字
    text = re.sub(r"^(\[[^\]]+\]|【[^】]+】|快訊[:：]?|獨家[:：]?)\s*", "", text)
    text = re.sub(r"[^\w\u4e00-\u9fff]+", "", text)
    return text


def _ngrams(text: str, ns: tuple[int, ...] = (2, 3)) -> set[str]:
    grams: set[str] = set()
    for n in ns:
        if len(text) >= n:
            grams.update(text[i : i + n] for i in range(len(text) - n + 1))
    if not grams and text:
        grams.add(text)
    return grams


def similarity(a: str, b: str) -> float:
    na, nb = normalize_title(a), normalize_title(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    ga, gb = _ngrams(na), _ngrams(nb)
    union = ga | gb
    return (len(ga & gb) / len(union)) if union else 0.0


def _to_link_record(item: dict[str, Any], status: str) -> dict[str, str]:
    return {
        "title": item["title"],
        "source": item["source"],
        "url": item["url"],
        "published_at": item.get("published_at", ""),
        "status": status,
    }


def deduplicate_items(
    items: list[dict[str, Any]],
    threshold: float = 0.55,
    max_candidates: int = 6,
) -> dict[str, Any]:
    """
    回傳：
      - candidates: 供後續整合用的去重代表清單（最多 max_candidates 筆）
      - related_links: 含已合併重複（deduped）與未進主候選（unreferenced）的完整連結池
    """
    clusters: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    all_links: list[dict[str, str]] = []

    for item in items:
        url = item["url"].strip()
        if not url or url in seen_urls:
            continue
        seen_urls.add(url)

        matched_cluster = None
        for cluster in clusters:
            rep = cluster["representative"]
            if similarity(item["title"], rep["title"]) >= threshold:
                matched_cluster = cluster
                break

        if matched_cluster is None:
            clusters.append(
                {
                    "representative": item,
                    "extras": [],
                }
            )
        else:
            matched_cluster["extras"].append(_to_link_record(item, status="deduped"))

    candidates: list[dict[str, Any]] = []
    for idx, cluster in enumerate(clusters):
        rep = cluster["representative"]
        if idx < max_candidates:
            candidates.append(rep)
            all_links.append(_to_link_record(rep, status="candidate"))
        else:
            all_links.append(_to_link_record(rep, status="unreferenced"))
        all_links.extend(cluster["extras"])

    # 依 url 再做一次去重保底
    deduped_links: list[dict[str, str]] = []
    seen_link_urls: set[str] = set()
    for link_item in all_links:
        if link_item["url"] not in seen_link_urls:
            seen_link_urls.add(link_item["url"])
            deduped_links.append(link_item)

    return {
        "candidates": candidates,
        "related_links": deduped_links,
    }


if __name__ == "__main__":
    sample = [
        {
            "title": "北市府推人行道拓寬工程，商圈店家憂生意受衝擊",
            "source": "媒體A",
            "url": "https://example.com/1",
            "published_at": "2026-12-07T20:00:00+08:00",
        },
        {
            "title": "人行道拓寬惹議！北市店家擔心生意下滑、停車格減少",
            "source": "媒體B",
            "url": "https://example.com/2",
            "published_at": "2026-12-07T20:10:00+08:00",
        },
        {
            "title": "臺中捷運藍線延伸段環評進度說明",
            "source": "媒體C",
            "url": "https://example.com/3",
            "published_at": "2026-12-07T21:00:00+08:00",
        },
    ]
    res = deduplicate_items(sample, threshold=0.50)
    print("主候選數：", len(res["candidates"]))
    print("參考連結總數：", len(res["related_links"]))
    for r in res["related_links"]:
        print(" -", f"[{r['status']}]", r["source"], r["title"])
