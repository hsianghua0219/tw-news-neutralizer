"""
統一正刊資格標準、四維度質化評分、單源例外檢核與動態單日比例配額協調模組。

核心政策：
- 無寫死單輪正刊篇數上限（`--max-editions 0` 代表自動交由本模組控管）。
- 既有正刊後續補充（`append_update`）獨立於新正刊配額之外，完全不限次數、不計入 `E`/`D`。
- 單日全新正刊（含 `new` 與 `new_stage`）以當日獨立導讀數 `D` 為基準：
  - `E <= floor(D / 3)`：常規區間（`normal`），門檻 `>= 65`。
  - `floor(D / 3) < E <= floor(D / 2)`：價值調節區間（`selective`），門檻收緊至 `>= 75`。
  - `E > floor(D / 2)`：封頂突破區間（`capped`），僅特重大事件（`critical`，總分 `>= 85`）可超額突破。
  - 無硬性下限：冷門或無達標事件時可為 0 篇，絕不硬湊。
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

from pipeline.branch_sync import unpack_edition_payload
from tools.tool_ai import now_taipei
from tools.tool_filter import normalize_publisher_name, summarize_canonical_publishers
from tools.tool_firestore import get_firestore_client, is_firestore_configured
from tools.tool_storage import load_json_dict, resolve_path

EDITION_STANDARD_SCORE = 65
EDITION_SELECTIVE_SCORE = 75
EDITION_CRITICAL_SCORE = 85
EDITION_EXCLUSIVE_MIN_IMPACT = 20
EDITION_EXCLUSIVE_MIN_SCORE = 72
DAILY_RATIO_SOFT_DENOM = 3
DAILY_RATIO_HARD_DENOM = 2
RUBRIC_KEYS: tuple[str, ...] = ("impact", "controversy", "significance", "evidence")
VALID_SINGLE_SOURCE_EXCEPTIONS: set[str] = {"official_primary", "major_exclusive"}


def _clamp_score(raw: Any, min_val: int = 0, max_val: int = 25) -> int:
    try:
        val = int(round(float(raw)))
    except (TypeError, ValueError):
        return 0
    return max(min_val, min(max_val, val))


def compute_edition_rubric_score(raw_rubric: Any) -> tuple[dict[str, int], int] | None:
    """正規化四維度質化評分（各 0–25，總分 0–100）；缺少有效欄位時回傳 None。"""
    if not isinstance(raw_rubric, dict):
        return None
    if not any(k in raw_rubric for k in RUBRIC_KEYS):
        return None
    rubric = {key: _clamp_score(raw_rubric.get(key), 0, 25) for key in RUBRIC_KEYS}
    total = sum(rubric.values())
    return rubric, total


def get_event_independent_source_count(ev: dict[str, Any]) -> int:
    """綜合 primary、supplemental_refs、cluster_publishers 與 google_cluster_count 計算獨立媒體數。"""
    pub_inputs: list[dict[str, Any] | str] = []
    primary = ev.get("primary")
    if isinstance(primary, dict):
        pub_inputs.append(primary)
        for cpub in primary.get("cluster_publishers") or []:
            if str(cpub or "").strip():
                pub_inputs.append(str(cpub).strip())
    for ref in (ev.get("supplemental_refs") or ev.get("duplicates") or []):
        if isinstance(ref, dict):
            pub_inputs.append(ref)
            for cpub in ref.get("cluster_publishers") or []:
                if str(cpub or "").strip():
                    pub_inputs.append(str(cpub).strip())
    for key in ("unique_publishers", "cluster_publishers", "sources"):
        for raw_pub in ev.get(key) or []:
            if isinstance(raw_pub, str) and raw_pub.strip():
                pub_inputs.append(raw_pub.strip())

    # 避免重複灌水但保留所有獨立正規化媒體
    norm_seen: set[str] = set()
    if pub_inputs:
        summary = summarize_canonical_publishers(pub_inputs)
        for pub in summary.get("unique_publishers") or []:
            norm_seen.add(pub)
        count = max(len(norm_seen), int(summary.get("independent_source_count") or 0))
    else:
        count = 0

    for fallback_key in ("source_count", "google_cluster_count"):
        raw_n = ev.get(fallback_key)
        try:
            n = int(raw_n or 0)
        except (TypeError, ValueError):
            n = 0
        if n > count:
            count = n

    if count == 0 and isinstance(primary, dict):
        src_name = normalize_publisher_name(str(primary.get("source") or primary.get("publisher") or ""))
        if src_name or primary.get("url"):
            count = 1
    return max(0, count)


def evaluate_edition_source_eligibility(
    ev: dict[str, Any],
    total_score: int,
    impact_score: int,
    *,
    official_primary: bool = False,
    major_exclusive: bool = False,
) -> tuple[bool, bool, str]:
    """
    判定候選事件是否符合來源佐證門檻：
    - 常規放行：獨立媒體數 >= 2 或命中 Google 熱度榜。
    - 單源例外：第一手官方／司法／主管機關公告（official_primary），
      或高公共利益重大獨家調查（major_exclusive 且 impact >= 20、total >= 72）。
    回傳 `(eligible, single_source_exception, reason_code)`。
    """
    src_count = get_event_independent_source_count(ev)
    hot_matched = bool(ev.get("google_hot_matched", False))
    if src_count >= 2 or hot_matched:
        return True, False, "corroborated"
    if official_primary:
        return True, True, "official_primary"
    if (major_exclusive or impact_score >= EDITION_EXCLUSIVE_MIN_IMPACT) and (
        impact_score >= EDITION_EXCLUSIVE_MIN_IMPACT and total_score >= EDITION_EXCLUSIVE_MIN_SCORE
    ):
        return True, True, "major_exclusive"
    return False, False, "single_source_not_exceptional"


def classify_edition_tier(
    *,
    taiwan_relevant: bool,
    has_public_value: bool,
    total_score: int,
    source_eligible: bool,
    source_reason: str,
    critical_eligible: bool = True,
) -> tuple[str, str]:
    """
    依統一正刊標準輸出分級 `(tier, blocked_reason)`。
    - `tier`: `"critical" | "standard" | "digest_only"`
    - `blocked_reason`: 通過時回傳 `""`，降級時回傳標準化原因代碼。
    """
    if not taiwan_relevant:
        return "digest_only", "taiwan_not_relevant"
    if not has_public_value:
        return "digest_only", "no_public_value"
    if not source_eligible:
        return "digest_only", source_reason or "single_source_not_exceptional"
    if total_score >= EDITION_CRITICAL_SCORE and critical_eligible:
        return "critical", ""
    if total_score >= EDITION_STANDARD_SCORE:
        return "standard", ""
    return "digest_only", "below_standard_score"


def resolve_budget_zone(e_next: int, d_after: int) -> tuple[str, int, int]:
    """
    依試算後的 `(e_next, d_after)` 回傳 `(zone, soft_target, hard_cap)`。
    - `soft_target = floor(d_after / 3)`
    - `hard_cap = floor(d_after / 2)`
    """
    safe_d = max(0, int(d_after))
    safe_e = max(0, int(e_next))
    soft_target = safe_d // DAILY_RATIO_SOFT_DENOM
    hard_cap = safe_d // DAILY_RATIO_HARD_DENOM
    if safe_e <= soft_target:
        return "normal", soft_target, hard_cap
    if safe_e <= hard_cap:
        return "selective", soft_target, hard_cap
    return "capped", soft_target, hard_cap


def load_daily_content_counts(
    docs_dir: str | Path = "docs",
    target_dt: datetime | None = None,
) -> dict[str, Any]:
    """
    讀取指定台北日期（YY/MM/DD）已發布之獨立導讀數 `D` 與獨立正刊數 `E`。
    支援 Firestore 與本地/git_branches `latest.json` 雙模式。
    """
    base_dt = target_dt or now_taipei()
    yymmdd = base_dt.strftime("%y/%m/%d")
    if is_firestore_configured(require_write=False):
        try:
            client = get_firestore_client(require_write=False)
            docs = client.list_collection_docs("articles")
            digest_count = 0
            edition_count = 0
            for raw_doc in docs:
                if not isinstance(raw_doc, dict):
                    continue
                if str(raw_doc.get("date") or "").strip() != yymmdd:
                    continue
                ctype = str(raw_doc.get("content_type") or "digest").strip().lower()
                if ctype == "edition":
                    edition_count += 1
                else:
                    digest_count += 1
            return {
                "date": yymmdd,
                "digest_count": digest_count,
                "edition_count": edition_count,
                "source": "firestore",
            }
        except Exception as exc:
            print(f"[警告] 自 Firestore 讀取當日正刊/導讀計數失敗（改讀本地歸檔）：{exc}")

    docs_root = resolve_path(str(docs_dir))
    feed_path = docs_root / "editions" / yymmdd / "latest.json"
    if feed_path.is_file():
        payload = load_json_dict(feed_path)
        if isinstance(payload.get("editions"), list) or isinstance(payload.get("digests"), list):
            return {
                "date": yymmdd,
                "digest_count": len(payload.get("digests") or []),
                "edition_count": len(payload.get("editions") or []),
                "source": "local_json",
            }
        unpacked = unpack_edition_payload(payload)
        digest_count = sum(1 for a in unpacked if str(a.get("content_type") or "digest").strip().lower() != "edition")
        edition_count = sum(1 for a in unpacked if str(a.get("content_type") or "").strip().lower() == "edition")
        return {
            "date": yymmdd,
            "digest_count": digest_count,
            "edition_count": edition_count,
            "source": "local_json_legacy",
        }
    return {
        "date": yymmdd,
        "digest_count": 0,
        "edition_count": 0,
        "source": "empty",
    }


def _recompute_downgraded_weight(ev: dict[str, Any]) -> float:
    has_public_value = bool(ev.get("has_public_value", True))
    if not has_public_value:
        return 0.1
    supps = ev.get("supplemental_refs") or ev.get("duplicates") or []
    dup_count = len(supps) if isinstance(supps, list) else 0
    source_count = float(ev.get("effective_source_count") or ev.get("source_count") or 1.0)
    multi_source_bonus = max(0.0, source_count - 1.0) * 0.5
    hot_bonus = float(ev.get("google_hot_score") or 0.0) * 0.25
    return round(1.0 + dup_count * 1.0 + multi_source_bonus + hot_bonus, 2)


def _priority_sort_key(ev: dict[str, Any]) -> tuple[int, int, float, int, float]:
    tier = str(ev.get("edition_tier") or "standard").strip().lower()
    is_critical = 1 if tier == "critical" else 0
    score = int(ev.get("edition_score") or 0)
    hot = float(ev.get("google_hot_score") or 0.0)
    src_cnt = get_event_independent_source_count(ev)
    weight = float(ev.get("candidate_weight") or 0.0)
    return (is_critical, score, hot, src_cnt, weight)


def apply_daily_edition_budget(
    events: list[dict[str, Any]],
    *,
    existing_digest_count: int = 0,
    existing_edition_count: int = 0,
    target_date: str = "",
    count_source: str = "local_json",
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    對本輪所有事件套用動態單日比例上限（`1/3` 參考、`1/2` 上限、特重大突破、零下限）。
    - `append_update` 完全不參與名額競爭、不受上限約束、不計入 `E` 與 `D`。
    - `new` / `new_stage` 候選依 `(critical 優先, edition_score, google_hot_score, independent_source_count)`
      降序逐篇試算，嚴格維護升格後的守恆關係（升格 1 篇則 `E+1, D-1`）。
    """
    safe_existing_d = max(0, int(existing_digest_count or 0))
    safe_existing_e = max(0, int(existing_edition_count or 0))

    append_unlimited_count = 0
    fixed_digest_in_run = 0
    edition_pool: list[dict[str, Any]] = []

    for ev in events or []:
        if not isinstance(ev, dict):
            continue
        action = str(ev.get("event_action") or "new").strip().lower()
        is_promoted = bool(ev.get("to_edition", ev.get("promote_to_edition")))
        if action == "append_update":
            if is_promoted and ev.get("taiwan_relevant") is not False:
                append_unlimited_count += 1
                ev.setdefault("edition_tier", "append_update")
                ev.setdefault("edition_breakthrough", False)
            continue

        if is_promoted and ev.get("taiwan_relevant") is not False:
            if not ev.get("edition_tier"):
                ev["edition_tier"] = "standard"
            edition_pool.append(ev)
        else:
            fixed_digest_in_run += 1

    edition_pool.sort(key=_priority_sort_key, reverse=True)

    e_curr = safe_existing_e
    d_rem = safe_existing_d + fixed_digest_in_run + len(edition_pool)

    selected_standard = 0
    selected_critical = 0
    critical_breakthrough = 0
    selective_downgraded = 0
    cap_downgraded = 0
    downgraded_fps: list[str] = []
    breakthrough_fps: list[str] = []

    for ev in edition_pool:
        tier = str(ev.get("edition_tier") or "standard").strip().lower()
        score = int(ev.get("edition_score") or 0)
        is_critical = tier == "critical"

        e_next = e_curr + 1
        d_after = max(0, d_rem - 1)
        zone, _soft, _hard = resolve_budget_zone(e_next, d_after)

        accept = False
        breakthrough = False
        block_reason = ""

        if zone == "normal":
            if is_critical or score >= EDITION_STANDARD_SCORE or "edition_score" not in ev:
                accept = True
            else:
                block_reason = "below_standard_score"
        elif zone == "selective":
            if is_critical or score >= EDITION_SELECTIVE_SCORE:
                accept = True
            else:
                block_reason = f"daily_budget:selective_zone_score_{score}_lt_{EDITION_SELECTIVE_SCORE}"
                selective_downgraded += 1
        else:  # capped
            if is_critical:
                accept = True
                breakthrough = True
            else:
                block_reason = f"daily_budget:cap_exceeded_{e_next}_gt_{d_after // DAILY_RATIO_HARD_DENOM}"
                cap_downgraded += 1

        if accept:
            ev["to_edition"] = True
            ev["promote_to_edition"] = True
            ev["edition_budget_zone"] = zone
            ev["edition_breakthrough"] = breakthrough
            ev["edition_blocked_reason"] = ""
            e_curr = e_next
            d_rem = d_after
            if is_critical:
                selected_critical += 1
                if breakthrough:
                    critical_breakthrough += 1
                    fp = str(ev.get("fp") or "").strip()
                    if fp:
                        breakthrough_fps.append(fp)
            else:
                selected_standard += 1
        else:
            ev["to_edition"] = False
            ev["promote_to_edition"] = False
            ev["content_type"] = "digest"
            ev["to_digest"] = True
            ev["edition_budget_zone"] = zone
            ev["edition_breakthrough"] = False
            ev["edition_blocked_reason"] = block_reason
            ev["candidate_weight"] = _recompute_downgraded_weight(ev)
            fp = str(ev.get("fp") or "").strip()
            if fp:
                downgraded_fps.append(fp)

    final_zone, final_soft_target, final_hard_cap = resolve_budget_zone(e_curr, d_rem)
    report: dict[str, Any] = {
        "date": target_date,
        "count_source": count_source,
        "existing_digest_count": safe_existing_d,
        "existing_edition_count": safe_existing_e,
        "run_fixed_digest_count": fixed_digest_in_run,
        "run_candidate_edition_count": len(edition_pool),
        "final_digest_count": d_rem,
        "final_edition_count": e_curr,
        "soft_target": final_soft_target,
        "hard_cap": final_hard_cap,
        "current_zone": final_zone,
        "selected_standard_count": selected_standard,
        "selected_critical_count": selected_critical,
        "critical_breakthrough_count": critical_breakthrough,
        "selective_downgraded_count": selective_downgraded,
        "cap_downgraded_count": cap_downgraded,
        "append_update_unlimited_count": append_unlimited_count,
        "breakthrough_fps": breakthrough_fps,
        "downgraded_fps": downgraded_fps,
        "thresholds": {
            "standard": EDITION_STANDARD_SCORE,
            "selective": EDITION_SELECTIVE_SCORE,
            "critical": EDITION_CRITICAL_SCORE,
            "soft_ratio": f"1/{DAILY_RATIO_SOFT_DENOM}",
            "hard_ratio": f"1/{DAILY_RATIO_HARD_DENOM}",
            "min_daily_floor": 0,
        },
    }
    return events, report
