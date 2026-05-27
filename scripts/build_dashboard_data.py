#!/usr/bin/env python3
"""Build precomputed JSON marts for the DI plan-fact dashboard.

The script intentionally keeps plan calculations at DI-group x credit-goal level
and time calculations at measurement level. This prevents the two double-counting
pitfalls called out in the technical brief.
"""

from __future__ import annotations

import csv
import json
import math
import re
import statistics
from collections import Counter, defaultdict
from datetime import date, datetime
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Iterable

import openpyxl


ROOT = Path(__file__).resolve().parents[1]
INPUT_FILE = ROOT / "input" / "финальный_файл_для_анализа_сокращенный.xlsx"
DATA_DIR = ROOT / "public" / "data"
LOG_DIR = ROOT / "logs"
REPORT_DIR = ROOT / "reports"
MIN_CONTENT_SHARE_FOR_FULL_EQUIVALENT = 0.35
VISUAL_OUTLIER_MIN_DURATION_MIN = 0.5
VISUAL_OUTLIER_MAX_DURATION_MIN = 60
VISUAL_OUTLIER_MIN_OBSERVED_RATIO = 0.15
VISUAL_OUTLIER_MAX_OBSERVED_RATIO = 10
EXCLUDED_FROM_ADJUSTED_PLAN_OPERATION_IDS = {
    "DI-016",
    "DI-017",
    "DI-024",
    "DI-025",
    "DI-038",
}

SHEETS = {
    "plan_item": "01_План_детально",
    "fact_item": "02_Факт_детально",
    "remaining_slot": "03_Остаток_плана",
    "custom_action": "04_Кастомные_операции",
    "audit_event": "05_Тех_аудит",
}

NUMERIC_FIELDS = {
    "assignment_measurement_no",
    "comments_count",
    "coverage_ratio",
    "covered_measurements",
    "custom_items_count_in_group",
    "duration_min",
    "fact_measurements_count",
    "fact_to_group_norm_ratio",
    "fact_to_selected_norm_ratio",
    "group_norm_minutes",
    "item_norm_minutes",
    "item_norm_share_in_group",
    "match_score",
    "measurement_no",
    "planned_measurements",
    "planned_minutes",
    "remaining_measurements",
    "selected_item_count",
    "selected_items_norm_sum_in_measurement",
    "selected_norm_share_in_group",
}

STOP_WORDS = {
    "без",
    "была",
    "были",
    "было",
    "для",
    "или",
    "как",
    "над",
    "нет",
    "при",
    "про",
    "под",
    "что",
    "это",
    "этот",
    "этой",
    "заявка",
    "заявки",
    "операция",
    "операции",
    "работа",
}


def json_value(value: Any) -> Any:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.isoformat(timespec="seconds")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return None
        if value.is_integer():
            return int(value)
    return value


def read_sheet(workbook: openpyxl.Workbook, sheet_name: str) -> list[dict[str, Any]]:
    sheet = workbook[sheet_name]
    iterator = sheet.iter_rows(values_only=True)
    headers = [str(cell).strip() if cell is not None else "" for cell in next(iterator)]
    rows: list[dict[str, Any]] = []
    for row_index, row in enumerate(iterator, start=2):
        record = {
            header: json_value(row[i] if i < len(row) else None)
            for i, header in enumerate(headers)
            if header
        }
        if not any(value not in ("", None) for value in record.values()):
            continue
        record["_source_row"] = row_index
        rows.append(coerce_record(record))
    return rows


def coerce_record(record: dict[str, Any]) -> dict[str, Any]:
    for field in NUMERIC_FIELDS:
        if field in record:
            record[field] = to_number(record.get(field), default=None)
    return record


def write_json(name: str, payload: Any) -> None:
    path = DATA_DIR / f"{name}.json"
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def write_markdown(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


def write_csv(path: Path, rows: list[dict[str, Any]], fieldnames: list[str]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow({field: row.get(field, "") for field in fieldnames})


def text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def lower_text(value: Any) -> str:
    return text(value).lower()


def to_number(value: Any, default: float | None = 0.0) -> float | None:
    if value in ("", None):
        return default
    if isinstance(value, (int, float)):
        if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
            return default
        return float(value)
    try:
        return float(str(value).replace(",", ".").strip())
    except (TypeError, ValueError):
        return default


def safe_div(numerator: float | None, denominator: float | None) -> float | None:
    if numerator is None or denominator in (None, 0):
        return None
    return numerator / denominator


def rounded(value: float | None, digits: int = 4) -> float | None:
    if value is None:
        return None
    return round(value, digits)


def yes(value: Any) -> bool:
    return lower_text(value) in {"да", "true", "1", "yes"}


def no(value: Any) -> bool:
    return lower_text(value) in {"нет", "false", "0", "no"}


def first_non_empty(rows: Iterable[dict[str, Any]], field: str) -> Any:
    for row in rows:
        value = row.get(field, "")
        if value not in ("", None):
            return value
    return ""


def max_numeric(rows: Iterable[dict[str, Any]], field: str) -> float | None:
    values = [to_number(row.get(field), default=None) for row in rows]
    values = [value for value in values if value is not None]
    if not values:
        return None
    return max(values)


def sum_numeric(rows: Iterable[dict[str, Any]], field: str) -> float:
    return sum(to_number(row.get(field), default=0) or 0 for row in rows)


def unique_texts(rows: Iterable[dict[str, Any]], field: str) -> list[str]:
    values = sorted({text(row.get(field)) for row in rows if text(row.get(field))})
    return values


def normalize_text(value: Any) -> str:
    cleaned = lower_text(value).replace("ё", "е")
    cleaned = re.sub(r"[^0-9a-zа-я]+", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def normalize_person_name(value: Any) -> str:
    """Normalize person names to a stable surname + name/initial representation."""
    raw = text(value)
    if not raw:
        return ""
    raw = raw.replace("ё", "е").replace("Ё", "Е")
    raw = re.sub(r"[^А-Яа-яA-Za-z\s.-]+", " ", raw)
    raw = re.sub(r"\s+", " ", raw).strip()
    if not raw:
        return ""
    parts = [part.strip(".") for part in raw.split() if part.strip(".")]
    if len(parts) >= 2:
        return f"{parts[0].capitalize()} {parts[1].capitalize()}"
    return parts[0].capitalize() if parts else ""


def add_person_normalization(rows: list[dict[str, Any]], fields: Iterable[str]) -> None:
    for row in rows:
        for field in fields:
            if field in row:
                row[f"{field}_norm"] = normalize_person_name(row.get(field))


def is_excluded_operation(operation_id: Any) -> bool:
    return text(operation_id) in EXCLUDED_FROM_ADJUSTED_PLAN_OPERATION_IDS


def tokens(value: Any) -> list[str]:
    return [
        token
        for token in normalize_text(value).split()
        if len(token) > 2 and token not in STOP_WORDS
    ]


def token_similarity(left: str, right: str) -> float:
    left_tokens = tokens(left)
    right_tokens = tokens(right)
    if not left_tokens or not right_tokens:
        return 0.0
    left_set = set(left_tokens)
    right_set = set(right_tokens)
    jaccard = len(left_set & right_set) / len(left_set | right_set)
    containment = len(left_set & right_set) / min(len(left_set), len(right_set))
    sorted_left = " ".join(sorted(left_tokens))
    sorted_right = " ".join(sorted(right_tokens))
    sequence = SequenceMatcher(None, sorted_left, sorted_right).ratio()
    raw = 0.42 * sequence + 0.36 * jaccard + 0.22 * containment
    if left_set & right_set:
        raw += 0.04
    return min(raw, 1.0)


def match_status(score: float) -> str:
    if score >= 0.82:
        return "Надежно сопоставлено"
    if score >= 0.68:
        return "Сопоставлено условно"
    return "Не сопоставлено"


def is_norm_problem(value: Any) -> bool:
    status = lower_text(value)
    if not status:
        return False
    problem_markers = (
        "custom",
        "no_norm",
        "not_in_norm",
        "not_in_exact",
        "нет норм",
        "missing",
        "problem",
    )
    return any(marker in status for marker in problem_markers)


def has_comment(value: Any) -> bool:
    return len(text(value)) >= 3


def percentile(values: list[float], pct: float) -> float | None:
    values = sorted(value for value in values if value is not None)
    if not values:
        return None
    if len(values) == 1:
        return values[0]
    position = (len(values) - 1) * pct
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return values[lower]
    return values[lower] * (upper - position) + values[upper] * (position - lower)


def average(values: list[float]) -> float | None:
    clean_values = [
        value
        for value in values
        if value is not None and not (isinstance(value, float) and math.isnan(value))
    ]
    if not clean_values:
        return None
    return sum(clean_values) / len(clean_values)


def build_plan_group(plan_item: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in plan_item:
        key = text(row.get("coverage_key")) or (
            f"{text(row.get('operation_id'))}__{text(row.get('credit_goal_label'))}"
        )
        row["coverage_key"] = key
        grouped[key].append(row)

    result: list[dict[str, Any]] = []
    for key, rows in sorted(grouped.items()):
        first = rows[0]
        planned = max_numeric(rows, "planned_measurements") or 0
        covered_raw = max_numeric(rows, "covered_measurements") or 0
        fact_count = max_numeric(rows, "fact_measurements_count") or 0
        remaining_raw = max_numeric(rows, "remaining_measurements")
        covered_slots = min(covered_raw, planned)
        remaining_slots = max(planned - covered_raw, 0)
        extra_fact_count = max(fact_count - planned, 0)
        group_norm = max_numeric(rows, "group_norm_minutes") or 0
        item_norm_sum = sum_numeric(rows, "item_norm_minutes")
        comments_count = max_numeric(rows, "comments_count") or 0
        result.append(
            {
                "coverage_key": key,
                "operation_id": first_non_empty(rows, "operation_id"),
                "operation_title": first_non_empty(rows, "operation_title"),
                "stage": first_non_empty(rows, "stage"),
                "process_block": first_non_empty(rows, "process_block"),
                "credit_goal_label": first_non_empty(rows, "credit_goal_label"),
                "credit_goal_key": first_non_empty(rows, "credit_goal_key"),
                "group_norm_minutes": group_norm,
                "planned_measurements": planned,
                "covered_measurements": covered_raw,
                "remaining_measurements": remaining_raw
                if remaining_raw is not None
                else remaining_slots,
                "coverage_status": first_non_empty(rows, "coverage_status"),
                "coverage_ratio": safe_div(covered_slots, planned),
                "fact_measurements_count": fact_count,
                "first_fact_date": first_non_empty(rows, "first_fact_date"),
                "last_fact_date": first_non_empty(rows, "last_fact_date"),
                "assignees": "; ".join(unique_texts(rows, "assignees")),
                "auditors": "; ".join(unique_texts(rows, "auditors")),
                "comments_count": comments_count,
                "has_custom_items_in_group": first_non_empty(
                    rows, "has_custom_items_in_group"
                ),
                "custom_items_count_in_group": max_numeric(
                    rows, "custom_items_count_in_group"
                )
                or 0,
                "item_count": len({text(row.get("item_id")) for row in rows if text(row.get("item_id"))}),
                "item_norm_sum": item_norm_sum,
                "norm_reconciliation_delta": round(group_norm - item_norm_sum, 6),
                "planned_slots": planned,
                "covered_slots": covered_slots,
                "extra_fact_count": extra_fact_count,
                "remaining_slots": remaining_slots,
                "planned_group_minutes_total": group_norm * planned,
                "covered_group_minutes_total": group_norm * covered_slots,
                "remaining_group_minutes_total": group_norm * remaining_slots,
                "_source_rows": [row["_source_row"] for row in rows],
            }
        )
        current = result[-1]
        excluded = is_excluded_operation(current["operation_id"])
        current["exclude_from_adjusted_plan"] = "Да" if excluded else "Нет"
        current["adjusted_plan_basis"] = "Исключено из целевого плана" if excluded else "Целевой план"
        current["original_planned_slots"] = current["planned_slots"]
        current["original_covered_slots"] = current["covered_slots"]
        current["original_remaining_slots"] = current["remaining_slots"]
        current["original_extra_fact_count"] = current["extra_fact_count"]
        current["adjusted_planned_slots"] = 0 if excluded else current["planned_slots"]
        current["adjusted_covered_slots"] = 0 if excluded else current["covered_slots"]
        current["adjusted_remaining_slots"] = 0 if excluded else current["remaining_slots"]
        current["adjusted_extra_fact_count"] = 0 if excluded else current["extra_fact_count"]
        current["adjusted_planned_group_minutes_total"] = (
            0 if excluded else current["planned_group_minutes_total"]
        )
        current["adjusted_covered_group_minutes_total"] = (
            0 if excluded else current["covered_group_minutes_total"]
        )
        current["adjusted_remaining_group_minutes_total"] = (
            0 if excluded else current["remaining_group_minutes_total"]
        )
    return result


def build_fact_measurement(fact_item: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in fact_item:
        measurement_id = text(row.get("measurement_id"))
        if measurement_id:
            grouped[measurement_id].append(row)

    result: list[dict[str, Any]] = []
    for measurement_id, rows in sorted(grouped.items()):
        duration = max_numeric(rows, "duration_min")
        group_norm = max_numeric(rows, "group_norm_minutes")
        selected_norm = max_numeric(rows, "selected_items_norm_sum_in_measurement")
        selected_rows = [
            row
            for row in rows
            if text(row.get("item_id"))
            or text(row.get("item_title"))
            or text(row.get("custom_item_text"))
            or yes(row.get("is_custom_item"))
        ]
        custom_rows = [row for row in selected_rows if yes(row.get("is_custom_item"))]
        standard_rows = [
            row
            for row in selected_rows
            if not yes(row.get("is_custom_item")) and text(row.get("item_id"))
        ]
        quality_flags = unique_texts(rows, "quality_flag")
        non_ok_flags = [flag for flag in quality_flags if flag != "ОК"]
        usage_statuses = unique_texts(rows, "fact_usage_status")
        usage_status = usage_statuses[0] if len(usage_statuses) == 1 else "; ".join(usage_statuses)
        is_extra = any(yes(row.get("is_extra_repeat")) for row in rows)
        norm_problem = any(is_norm_problem(row.get("norm_mapping_status")) for row in rows)
        item_id_present = any(text(row.get("item_id")) for row in selected_rows)

        reasons: list[str] = []
        if non_ok_flags:
            reasons.append("quality_flag: " + "; ".join(non_ok_flags))
        if custom_rows:
            reasons.append("есть custom-операция")
        if norm_problem:
            reasons.append("проблема маппинга/норматива")
        if not item_id_present:
            reasons.append("нет выбранной типовой операции")
        if duration is None or duration <= 0.5:
            reasons.append("duration_min <= 0.5 или пусто")
        if duration is not None and duration > 60:
            reasons.append("duration_min > 60")
        if usage_status != "used_for_coverage":
            reasons.append("fact_usage_status != used_for_coverage")
        if is_extra:
            reasons.append("дополнительный повтор сверх плана")

        clean = not reasons
        fact_to_group = safe_div(duration, group_norm)
        fact_to_selected = safe_div(duration, selected_norm)
        quality_class = "Чистый" if clean else ("ОК с ограничениями" if not non_ok_flags else "Проблемный")

        result.append(
            {
                "measurement_id": measurement_id,
                "measurement_date": first_non_empty(rows, "measurement_date"),
                "operation_id": first_non_empty(rows, "operation_id"),
                "operation_title": first_non_empty(rows, "operation_title"),
                "stage": first_non_empty(rows, "stage"),
                "process_block": first_non_empty(rows, "process_block"),
                "credit_goal_label": first_non_empty(rows, "credit_goal_label"),
                "credit_goal_key": first_non_empty(rows, "credit_goal_key"),
                "employee": first_non_empty(rows, "employee"),
                "assignee": first_non_empty(rows, "assignee"),
                "auditor": first_non_empty(rows, "auditor"),
                "duration_min": duration,
                "group_norm_minutes": group_norm,
                "selected_items_norm_sum_in_measurement": selected_norm,
                "selected_items_count": len(selected_rows),
                "selected_standard_items_count": len(standard_rows),
                "selected_custom_items_count": len(custom_rows),
                "has_selected_items": "Да" if selected_rows else "Нет",
                "has_custom_items": "Да" if custom_rows else "Нет",
                "is_extra_repeat": "Да" if is_extra else "Нет",
                "fact_usage_status": usage_status,
                "measurement_quality_class": quality_class,
                "quality_flag": "; ".join(quality_flags),
                "clean_measurement_flag": "Да" if clean else "Нет",
                "reason_not_clean": "" if clean else "; ".join(reasons),
                "fact_to_group_norm_ratio": rounded(fact_to_group),
                "fact_to_selected_norm_ratio": rounded(fact_to_selected),
                "time_delta_vs_group_norm_min": None
                if duration is None or group_norm is None
                else round(duration - group_norm, 4),
                "time_delta_vs_selected_norm_min": None
                if duration is None or selected_norm is None
                else round(duration - selected_norm, 4),
                "coverage_key": first_non_empty(rows, "coverage_key"),
                "_source_rows": [row["_source_row"] for row in rows],
            }
        )
        current = result[-1]
        current["auditor_norm"] = normalize_person_name(current.get("auditor"))
        current["employee_norm"] = normalize_person_name(current.get("employee"))
        current["assignee_norm"] = normalize_person_name(current.get("assignee"))
        current["exclude_from_adjusted_plan"] = (
            "Да" if is_excluded_operation(current.get("operation_id")) else "Нет"
        )
    return result


def enrich_plan_item_with_clean_coverage(
    plan_item: list[dict[str, Any]],
    fact_item: list[dict[str, Any]],
    fact_measurement: list[dict[str, Any]],
) -> None:
    clean_measurements = {
        row["measurement_id"]
        for row in fact_measurement
        if row.get("clean_measurement_flag") == "Да"
    }
    repeats: Counter[tuple[str, str]] = Counter()
    limited_repeats: Counter[tuple[str, str]] = Counter()
    for row in fact_item:
        item_id = text(row.get("item_id"))
        coverage_key = text(row.get("coverage_key"))
        if not item_id or not coverage_key or yes(row.get("is_custom_item")):
            continue
        key = (coverage_key, item_id)
        if row.get("measurement_id") in clean_measurements and to_number(
            row.get("item_norm_minutes"), default=None
        ) is not None:
            repeats[key] += 1
        else:
            limited_repeats[key] += 1

    for row in plan_item:
        key = (text(row.get("coverage_key")), text(row.get("item_id")))
        planned = to_number(row.get("planned_measurements"), default=0) or 0
        clean_count = repeats.get(key, 0)
        limited_count = limited_repeats.get(key, 0)
        capped = min(clean_count, planned)
        row["clean_selected_item_repeats"] = clean_count
        row["limited_selected_item_repeats"] = limited_count
        row["clean_selected_item_repeats_capped"] = capped
        row["clean_normative_item_coverage_ratio_item"] = safe_div(capped, planned)


def build_custom_matches(
    custom_action: list[dict[str, Any]], plan_item: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    candidates = []
    seen_items: set[tuple[str, str, str]] = set()
    for row in plan_item:
        item_id = text(row.get("item_id"))
        operation_id = text(row.get("operation_id"))
        credit_goal = text(row.get("credit_goal_label"))
        key = (operation_id, credit_goal, item_id)
        if not item_id or key in seen_items:
            continue
        seen_items.add(key)
        candidate_text = " ".join(
            [
                text(row.get("item_title")),
                text(row.get("item_text")),
                text(row.get("operation_title")),
            ]
        )
        candidates.append(
            {
                "operation_id": operation_id,
                "operation_title": text(row.get("operation_title")),
                "stage": text(row.get("stage")),
                "credit_goal_label": credit_goal,
                "item_id": item_id,
                "item_title": text(row.get("item_title")),
                "item_text": text(row.get("item_text")),
                "candidate_text": candidate_text,
                "candidate_variants": [
                    text(row.get("item_title")),
                    text(row.get("item_text")),
                    candidate_text,
                ],
            }
        )

    matches: list[dict[str, Any]] = []
    for index, row in enumerate(custom_action, start=1):
        custom_text = (
            text(row.get("custom_item_text"))
            or text(row.get("custom_reason"))
            or text(row.get("comment"))
        )
        parent_stage = text(row.get("stage"))
        parent_goal = text(row.get("credit_goal_label"))
        parent_operation_id = text(row.get("parent_operation_id"))

        scopes = [
            (
                "same_goal_same_stage",
                [
                    candidate
                    for candidate in candidates
                    if candidate["credit_goal_label"] == parent_goal
                    and candidate["stage"] == parent_stage
                ],
            ),
            (
                "same_goal_any_stage",
                [
                    candidate
                    for candidate in candidates
                    if parent_goal and candidate["credit_goal_label"] == parent_goal
                ],
            ),
            (
                "same_stage_any_goal",
                [
                    candidate
                    for candidate in candidates
                    if parent_stage and candidate["stage"] == parent_stage
                ],
            ),
            ("global", candidates),
        ]

        best: dict[str, Any] | None = None
        best_scope = "global"
        best_score = 0.0
        if custom_text:
            for scope, scope_candidates in scopes:
                scope_best = None
                scope_score = 0.0
                for candidate in scope_candidates:
                    score = max(
                        token_similarity(custom_text, variant)
                        for variant in candidate["candidate_variants"]
                        if variant
                    )
                    if parent_operation_id and parent_operation_id == candidate["operation_id"]:
                        score = min(score + 0.03, 1.0)
                    if score > scope_score:
                        scope_score = score
                        scope_best = candidate
                if scope_best and scope_score > best_score:
                    best = scope_best
                    best_scope = scope
                    best_score = scope_score
                if scope_best and scope_score >= 0.68:
                    best = scope_best
                    best_scope = scope
                    best_score = scope_score
                    break

        status = match_status(best_score)
        matched = best if best and status != "Не сопоставлено" else None
        custom_item_id = text(row.get("custom_item_id")) or f"custom-{index:04d}"
        match = {
            "custom_item_id": custom_item_id,
            "custom_item_text": custom_text,
            "parent_operation_id": parent_operation_id,
            "parent_operation_title": text(row.get("parent_operation_title")),
            "parent_stage": parent_stage,
            "parent_credit_goal_label": parent_goal,
            "matched_operation_id": matched["operation_id"] if matched else "",
            "matched_operation_title": matched["operation_title"] if matched else "",
            "matched_item_id": matched["item_id"] if matched else "",
            "matched_item_title": matched["item_title"] if matched else "",
            "matched_stage": matched["stage"] if matched else "",
            "matched_credit_goal_label": matched["credit_goal_label"] if matched else "",
            "match_score": round(best_score, 4),
            "match_scope": best_scope if best else "",
            "match_status": status,
            "match_comment": "Автоматический fallback: нормализация текста + token similarity",
            "same_operation_flag": "Да"
            if matched and parent_operation_id == matched["operation_id"]
            else "Нет",
            "same_stage_flag": "Да" if matched and parent_stage == matched["stage"] else "Нет",
            "same_goal_flag": "Да"
            if matched and parent_goal == matched["credit_goal_label"]
            else "Нет",
            "_source_row": row.get("_source_row", ""),
        }
        matches.append(match)

        row["custom_item_id"] = custom_item_id
        row["custom_text_normalized"] = normalize_text(custom_text)
        row["custom_semantic_match_status"] = status
        row["matched_operation_id"] = match["matched_operation_id"]
        row["matched_operation_title"] = match["matched_operation_title"]
        row["matched_item_id"] = match["matched_item_id"]
        row["matched_item_title"] = match["matched_item_title"]
        row["matched_credit_goal_label"] = match["matched_credit_goal_label"]
        row["matched_stage"] = match["matched_stage"]
        row["match_score"] = match["match_score"]
        row["match_scope"] = match["match_scope"]
        row["match_comment"] = match["match_comment"]
        row["same_operation_flag"] = match["same_operation_flag"]
        row["same_stage_flag"] = match["same_stage_flag"]
        row["same_goal_flag"] = match["same_goal_flag"]
    return matches


def classify_comment(comment_text: str, severity_hint: str = "") -> dict[str, Any]:
    normalized = normalize_text(comment_text)
    topic_rules = [
        (
            "Проблема справочника операций",
            ("справочник", "операц", "нет операции", "кастом", "добавить"),
        ),
        ("Проблема норматива", ("норматив", "время", "минут", "долго", "коротк")),
        (
            "Проблема АПИКС / интерфейса",
            ("апикс", "интерфейс", "система", "слетел", "завис", "ошибка"),
        ),
        (
            "Проблема документов",
            ("документ", "пакет", "договор", "анкета", "справк", "скан"),
        ),
        (
            "Проблема коммуникации",
            ("звон", "письм", "почт", "клиент", "соглас", "коммуникац"),
        ),
        ("Дублирование действий", ("дубл", "повтор", "повторно")),
        (
            "Нерегламентированная нагрузка",
            ("нерегламент", "нет в плане", "вне плана", "дополнительно"),
        ),
        (
            "Методологическое замечание",
            ("методолог", "структур", "перенести", "группа", "этап"),
        ),
    ]
    matched_topic = "Не классифицировано"
    for topic, markers in topic_rules:
        if any(marker in normalized for marker in markers):
            matched_topic = topic
            break
    if matched_topic == "Не классифицировано" and len(normalized) < 18:
        matched_topic = "Технический шум"

    critical_markers = ("потер", "не работает", "невозмож", "критич", "нет норм")
    high_markers = ("ошибка", "сбой", "завис", "не хватает", "нет операции")
    medium_markers = ("долго", "нужно", "добавить", "проверить", "уточнить")
    severity = "Низкая"
    if "критично" in lower_text(severity_hint) or any(
        marker in normalized for marker in critical_markers
    ):
        severity = "Критичная"
    elif any(marker in normalized for marker in high_markers):
        severity = "Высокая"
    elif any(marker in normalized for marker in medium_markers):
        severity = "Средняя"

    actionability = 0.25
    if len(tokens(comment_text)) >= 6:
        actionability += 0.2
    if matched_topic not in {"Не классифицировано", "Технический шум"}:
        actionability += 0.25
    if any(marker in normalized for marker in medium_markers + high_markers + critical_markers):
        actionability += 0.2
    actionability = round(min(actionability, 1.0), 2)

    confidence = 0.52
    if matched_topic not in {"Не классифицировано", "Технический шум"}:
        confidence += 0.22
    if len(tokens(comment_text)) >= 5:
        confidence += 0.12
    if actionability >= 0.7:
        confidence += 0.08
    confidence = round(min(confidence, 0.95), 2)

    summary = comment_text.strip()
    if len(summary) > 150:
        summary = summary[:147].rstrip() + "..."

    actions = {
        "Проблема справочника операций": "Проверить состав справочника и решение по добавлению/переносу операции.",
        "Проблема норматива": "Сравнить фактическое время с нормативом и определить необходимость пересмотра.",
        "Проблема АПИКС / интерфейса": "Передать пример команде системы и оценить влияние на норматив.",
        "Проблема документов": "Проверить влияние качества документов на длительность этапа.",
        "Проблема коммуникации": "Оценить, входит ли коммуникация в нормативную модель процесса.",
        "Дублирование действий": "Проверить дубли в структуре DI-групп и внутренних операций.",
        "Нерегламентированная нагрузка": "Рассмотреть добавление операции или отдельного норматива.",
        "Методологическое замечание": "Передать методологу для ручного решения.",
        "Технический шум": "Использовать как контекст, без влияния на управленческие KPI.",
        "Не классифицировано": "Требуется ручной просмотр комментария.",
    }

    return {
        "topic": matched_topic,
        "severity": severity,
        "actionability_score": actionability,
        "short_summary": summary,
        "recommended_action": actions[matched_topic],
        "confidence": confidence,
    }


def build_comment_analysis(
    fact_item: list[dict[str, Any]],
    fact_measurement: list[dict[str, Any]],
    remaining_slot: list[dict[str, Any]],
    custom_action: list[dict[str, Any]],
    audit_event: list[dict[str, Any]],
) -> dict[str, Any]:
    comments: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str, str]] = set()

    def add_comment(
        source_type: str,
        source_id: str,
        field: str,
        comment: Any,
        row: dict[str, Any],
        severity_hint: str = "",
    ) -> None:
        raw = text(comment)
        if not raw:
            return
        dedupe_key = (source_type, source_id, field, normalize_text(raw))
        if dedupe_key in seen:
            return
        seen.add(dedupe_key)
        comment_id = f"comment-{len(comments) + 1:04d}"
        classified = classify_comment(raw, severity_hint)
        comments.append(
            {
                "comment_id": comment_id,
                "source_type": source_type,
                "source_id": source_id,
                "field": field,
                "comment_text": raw,
                "auditor": text(row.get("auditor")),
                "employee": text(row.get("employee")),
                "operation_id": text(row.get("operation_id") or row.get("parent_operation_id")),
                "operation_title": text(row.get("operation_title") or row.get("parent_operation_title")),
                "stage": text(row.get("stage")),
                "credit_goal_label": text(row.get("credit_goal_label")),
                **classified,
            }
        )

    for row in fact_item:
        measurement_id = text(row.get("measurement_id"))
        item_id = text(row.get("item_id")) or text(row.get("custom_item_id"))
        add_comment("fact_measurement", measurement_id, "measurement_comment", row.get("measurement_comment"), row)
        add_comment("fact_item", f"{measurement_id}:{item_id}", "item_comment", row.get("item_comment"), row)

    for row in remaining_slot:
        add_comment(
            "remaining_slot",
            text(row.get("master_task_key")),
            "remaining_comment",
            row.get("remaining_comment"),
            row,
        )

    for row in custom_action:
        custom_id = text(row.get("custom_item_id")) or text(row.get("measurement_id"))
        add_comment("custom_action", custom_id, "comment", row.get("comment"), row)
        add_comment("custom_action", custom_id, "custom_reason", row.get("custom_reason"), row)

    for row in audit_event:
        add_comment(
            "audit_event",
            text(row.get("object_id") or row.get("measurement_id")),
            "description",
            row.get("description"),
            row,
            severity_hint=text(row.get("severity")),
        )

    measurement_by_auditor: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in fact_measurement:
        auditor = text(row.get("auditor")) or "Не указан"
        measurement_by_auditor[auditor].append(row)

    custom_by_auditor = Counter(text(row.get("auditor")) or "Не указан" for row in custom_action)
    comments_by_auditor: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in comments:
        auditor = text(row.get("auditor")) or "Не указан"
        comments_by_auditor[auditor].append(row)

    auditor_profiles = []
    all_auditors = sorted(
        set(measurement_by_auditor) | set(custom_by_auditor) | set(comments_by_auditor)
    )
    for auditor in all_auditors:
        measurements = measurement_by_auditor.get(auditor, [])
        auditor_comments = comments_by_auditor.get(auditor, [])
        durations = [
            to_number(row.get("duration_min"), default=None)
            for row in measurements
            if to_number(row.get("duration_min"), default=None) is not None
        ]
        clean_count = sum(1 for row in measurements if row.get("clean_measurement_flag") == "Да")
        topic_counts = Counter(row["topic"] for row in auditor_comments)
        stage_counts = Counter(text(row.get("stage")) for row in auditor_comments if text(row.get("stage")))
        operation_counts = Counter(
            text(row.get("operation_id")) for row in auditor_comments if text(row.get("operation_id"))
        )
        actionable = sum(1 for row in auditor_comments if row["actionability_score"] >= 0.65)
        critical = sum(1 for row in auditor_comments if row["severity"] == "Критичная")
        top_topics = [topic for topic, _ in topic_counts.most_common(3)]
        top_stages = [stage for stage, _ in stage_counts.most_common(3)]
        top_operations = [operation for operation, _ in operation_counts.most_common(3)]
        main_topic = top_topics[0] if top_topics else "нет выраженной темы"
        summary = (
            f"Проверяющий чаще всего фиксировал: {main_topic}. "
            f"Полезных комментариев: {actionable} из {len(auditor_comments)}. "
            f"Чистых замеров: {clean_count} из {len(measurements)}."
        )
        auditor_profiles.append(
            {
                "auditor": auditor,
                "measurement_count": len(measurements),
                "clean_measurement_ratio": rounded(safe_div(clean_count, len(measurements))),
                "avg_duration_min": rounded(statistics.mean(durations), 2) if durations else None,
                "custom_actions_count": custom_by_auditor.get(auditor, 0),
                "comments_count": len(auditor_comments),
                "actionable_comments_count": actionable,
                "critical_comments_count": critical,
                "top_comment_topics": top_topics,
                "top_affected_stages": top_stages,
                "top_affected_operations": top_operations,
                "strengths": "Есть полезные предметные комментарии" if actionable else "Комментариев мало или они общие",
                "risks": "Есть критичные замечания" if critical else "Критичных комментариев не выявлено",
                "summary_conclusion": summary,
            }
        )

    topic_summary = [
        {
            "topic": topic,
            "count": count,
            "share": rounded(safe_div(count, len(comments))),
        }
        for topic, count in Counter(row["topic"] for row in comments).most_common()
    ]
    low_confidence = [row for row in comments if row["confidence"] < 0.65]
    return {
        "comments": comments,
        "auditor_profiles": auditor_profiles,
        "topic_summary": topic_summary,
        "low_confidence_count": len(low_confidence),
    }


def group_counts(rows: list[dict[str, Any]], field: str) -> list[dict[str, Any]]:
    total = len(rows)
    return [
        {"label": label or "Не указано", "count": count, "share": rounded(safe_div(count, total))}
        for label, count in Counter(text(row.get(field)) for row in rows).most_common()
    ]


def clean_normative_item_coverage(plan_item: list[dict[str, Any]]) -> float | None:
    numerator = 0.0
    denominator = 0.0
    for row in plan_item:
        item_norm = to_number(row.get("item_norm_minutes"), default=None)
        planned = to_number(row.get("planned_measurements"), default=0) or 0
        clean_capped = to_number(row.get("clean_selected_item_repeats_capped"), default=0) or 0
        if item_norm is None:
            continue
        numerator += item_norm * clean_capped
        denominator += item_norm * planned
    return safe_div(numerator, denominator)


def build_adjusted_plan_changes(
    plan_group: list[dict[str, Any]],
    fact_measurement: list[dict[str, Any]],
    remaining_slot: list[dict[str, Any]],
    custom_action: list[dict[str, Any]],
    custom_matches: list[dict[str, Any]],
    audit_event: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []

    def add(change: dict[str, Any]) -> None:
        change["change_id"] = f"change-{len(changes) + 1:04d}"
        changes.append(change)

    for row in remaining_slot:
        add(
            {
                "change_type": "Остаток исходного плана",
                "source_type": "remaining_slot",
                "source_id": text(row.get("master_task_key")),
                "operation_id": text(row.get("operation_id")),
                "operation_title": text(row.get("operation_title")),
                "stage": text(row.get("stage")),
                "credit_goal_label": text(row.get("credit_goal_label")),
                "item_id": "",
                "item_title": "",
                "change_slots": 1,
                "change_norm_minutes": to_number(row.get("planned_minutes"), default=0) or 0,
                "reason": text(row.get("remaining_comment")) or "Незакрытый плановый слот",
                "confidence": 1,
                "requires_manual_review": "Нет",
                "recommended_action": "Запланировать дозамер по приоритету остатка.",
            }
        )

    for row in fact_measurement:
        if row.get("is_extra_repeat") == "Да" or row.get("fact_usage_status") != "used_for_coverage":
            add(
                {
                    "change_type": "Сверхплановый факт",
                    "source_type": "fact_measurement",
                    "source_id": text(row.get("measurement_id")),
                    "operation_id": text(row.get("operation_id")),
                    "operation_title": text(row.get("operation_title")),
                    "stage": text(row.get("stage")),
                    "credit_goal_label": text(row.get("credit_goal_label")),
                    "item_id": "",
                    "item_title": "",
                    "change_slots": 1,
                    "change_norm_minutes": to_number(row.get("group_norm_minutes"), default=0) or 0,
                    "reason": text(row.get("fact_usage_status")) or "Дополнительный повтор",
                    "confidence": 0.85,
                    "requires_manual_review": "Да",
                    "recommended_action": "Проверить, расширяет ли сверхплановый факт исходный контур исследования.",
                }
            )
        if row.get("clean_measurement_flag") == "Нет" and row.get("fact_usage_status") == "used_for_coverage":
            add(
                {
                    "change_type": "Повторить замер",
                    "source_type": "fact_measurement",
                    "source_id": text(row.get("measurement_id")),
                    "operation_id": text(row.get("operation_id")),
                    "operation_title": text(row.get("operation_title")),
                    "stage": text(row.get("stage")),
                    "credit_goal_label": text(row.get("credit_goal_label")),
                    "item_id": "",
                    "item_title": "",
                    "change_slots": 1,
                    "change_norm_minutes": to_number(row.get("group_norm_minutes"), default=0) or 0,
                    "reason": text(row.get("reason_not_clean")),
                    "confidence": 0.75,
                    "requires_manual_review": "Да",
                    "recommended_action": "Решить, нужен ли повторный чистый нормативный замер.",
                }
            )

    match_by_custom = {row["custom_item_id"]: row for row in custom_matches}
    for row in custom_action:
        custom_id = text(row.get("custom_item_id"))
        match = match_by_custom.get(custom_id, {})
        if match.get("match_status") == "Не сопоставлено":
            change_type = "Добавить новую внутреннюю операцию"
            reason = "Custom не сопоставлен с типовой операцией"
            confidence = 0.55
        elif match.get("same_operation_flag") == "Нет":
            change_type = "Перенести операцию в другую DI-группу"
            reason = "Custom похож на операцию из другой DI-группы"
            confidence = match.get("match_score", 0)
        else:
            change_type = "Добавить новую внутреннюю операцию"
            reason = "Custom условно сопоставлен, требуется решение методолога"
            confidence = match.get("match_score", 0)
        add(
            {
                "change_type": change_type,
                "source_type": "custom_action",
                "source_id": custom_id,
                "operation_id": text(row.get("parent_operation_id") or row.get("matched_operation_id")),
                "operation_title": text(row.get("parent_operation_title") or row.get("matched_operation_title")),
                "stage": text(row.get("stage")),
                "credit_goal_label": text(row.get("credit_goal_label")),
                "item_id": text(row.get("matched_item_id")),
                "item_title": text(row.get("matched_item_title")),
                "change_slots": 1,
                "change_norm_minutes": 0,
                "reason": reason,
                "confidence": confidence,
                "requires_manual_review": "Да",
                "recommended_action": "Принять методологическое решение по custom-операции.",
            }
        )

    for row in audit_event:
        description = lower_text(row.get("description"))
        if "нет норматива" in description or "no_norm" in description:
            add(
                {
                    "change_type": "Добавить норматив",
                    "source_type": "audit_event",
                    "source_id": text(row.get("object_id") or row.get("measurement_id")),
                    "operation_id": text(row.get("operation_id")),
                    "operation_title": "",
                    "stage": "",
                    "credit_goal_label": text(row.get("credit_goal_label")),
                    "item_id": text(row.get("object_id")),
                    "item_title": "",
                    "change_slots": 0,
                    "change_norm_minutes": 0,
                    "reason": text(row.get("description")),
                    "confidence": 0.9 if row.get("severity") == "Критично" else 0.75,
                    "requires_manual_review": "Да",
                    "recommended_action": "Заполнить норматив или подтвердить исключение операции.",
                }
            )

    return changes


def build_observed_plan_fact(
    plan_group: list[dict[str, Any]],
    fact_item: list[dict[str, Any]],
    fact_measurement: list[dict[str, Any]],
    excluded_measurement_ids: set[str] | None = None,
) -> dict[str, Any]:
    """Recreate the old notebook's observed-content plan-fact methodology.

    The denominator is the exact item-level normative sum for selected standard
    items, not the full DI-group norm. This is the source of the 106.9% clean
    plan-fact coefficient in the old project.
    """

    item_seen: set[tuple[str, str]] = set()
    selection: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "selected_item_count": 0,
            "selected_norm_item_count": 0,
            "selected_norm_minutes": 0.0,
            "selected_custom_item_count": 0,
            "selected_missing_base_norm_count": 0,
        }
    )
    exact_statuses = {"exact_goal_measurement_match"}
    for row in fact_item:
        measurement_id = text(row.get("measurement_id"))
        item_id = text(row.get("item_id")) or text(row.get("custom_item_id"))
        if not measurement_id or not item_id:
            continue
        key = (measurement_id, item_id)
        if key in item_seen:
            continue
        item_seen.add(key)
        bucket = selection[measurement_id]
        bucket["selected_item_count"] += 1
        is_custom = yes(row.get("is_custom_item")) or item_id.startswith("CUSTOM-")
        if is_custom:
            bucket["selected_custom_item_count"] += 1
            continue
        norm_status = text(row.get("norm_mapping_status"))
        item_norm = to_number(row.get("item_norm_minutes"), default=None)
        has_exact_norm = item_norm is not None and norm_status in exact_statuses
        if has_exact_norm:
            bucket["selected_norm_item_count"] += 1
            bucket["selected_norm_minutes"] += item_norm or 0
        elif text(row.get("item_id")):
            bucket["selected_missing_base_norm_count"] += 1

    excluded_measurement_ids = excluded_measurement_ids or set()
    comparable_rows: list[dict[str, Any]] = []
    for row in fact_measurement:
        if is_excluded_operation(row.get("operation_id")):
            continue
        if row.get("fact_usage_status") != "used_for_coverage":
            continue
        measurement_id = text(row.get("measurement_id"))
        if measurement_id in excluded_measurement_ids:
            continue
        selected = selection.get(measurement_id)
        if not selected:
            continue
        duration = to_number(row.get("duration_min"), default=None)
        selected_norm = selected["selected_norm_minutes"]
        full_norm = to_number(row.get("group_norm_minutes"), default=None)
        if not duration or duration <= 0 or selected_norm <= 0 or not full_norm or full_norm <= 0:
            continue
        content_share_raw = selected_norm / full_norm
        content_share_for_time = max(0, min(content_share_raw, 1))
        equivalent_full_fact = (
            duration / content_share_for_time if content_share_for_time > 0 else None
        )
        has_unweighted = (
            selected["selected_custom_item_count"] > 0
            or selected["selected_missing_base_norm_count"] > 0
        )
        comparable_rows.append(
            {
                "measurement_id": measurement_id,
                "operation_id": text(row.get("operation_id")),
                "operation_title": text(row.get("operation_title")),
                "stage": text(row.get("stage")),
                "process_block": text(row.get("process_block")),
                "credit_goal_label": text(row.get("credit_goal_label")),
                "credit_goal_key": text(row.get("credit_goal_key")),
                "auditor": text(row.get("auditor")),
                "auditor_norm": text(row.get("auditor_norm")),
                "employee": text(row.get("employee")),
                "employee_norm": text(row.get("employee_norm")),
                "coverage_key": text(row.get("coverage_key")),
                "duration_min_num": duration,
                "selected_norm_minutes": selected_norm,
                "norm_total_minutes": full_norm,
                "content_share_raw": content_share_raw,
                "content_share_for_time": content_share_for_time,
                "observed_ratio_row": duration / selected_norm,
                "has_unweighted_selected_content": has_unweighted,
                "selected_item_count": selected["selected_item_count"],
                "selected_norm_item_count": selected["selected_norm_item_count"],
                "selected_custom_item_count": selected["selected_custom_item_count"],
                "selected_missing_base_norm_count": selected[
                    "selected_missing_base_norm_count"
                ],
                "equivalent_full_fact_duration_min": equivalent_full_fact,
                "full_equivalent_fact_minutes": equivalent_full_fact,
                "is_full_equivalent_reliable": (
                    content_share_for_time >= MIN_CONTENT_SHARE_FOR_FULL_EQUIVALENT
                ),
                "observed_variance_min": duration - selected_norm,
                "full_equivalent_variance_min": None
                if equivalent_full_fact is None
                else equivalent_full_fact - full_norm,
            }
        )

    def summarize(rows: list[dict[str, Any]], name: str, label: str) -> dict[str, Any]:
        fact_minutes = sum(to_number(row.get("duration_min_num"), default=0) or 0 for row in rows)
        observed_norm = sum(
            to_number(row.get("selected_norm_minutes"), default=0) or 0 for row in rows
        )
        full_equivalent_fact = sum(
            to_number(row.get("equivalent_full_fact_duration_min"), default=0) or 0
            for row in rows
        )
        full_norm = sum(to_number(row.get("norm_total_minutes"), default=0) or 0 for row in rows)
        content_values = [
            to_number(row.get("content_share_for_time"), default=None)
            for row in rows
            if to_number(row.get("content_share_for_time"), default=None) is not None
        ]
        return {
            "analysis_slice": name,
            "rows": len(rows),
            "measurements": len({row["measurement_id"] for row in rows}),
            "fact_minutes": round(fact_minutes, 2),
            "observed_norm_minutes": round(observed_norm, 2),
            "full_equivalent_fact_minutes": round(full_equivalent_fact, 10),
            "full_norm_minutes": round(full_norm, 2),
            "avg_content_share_for_time": rounded(average(content_values), 10)
            if content_values
            else None,
            "custom_or_unweighted_rows": sum(
                1 for row in rows if row.get("has_unweighted_selected_content")
            ),
            "observed_ratio": rounded(safe_div(fact_minutes, observed_norm), 10),
            "full_equivalent_ratio": rounded(
                safe_div(full_equivalent_fact, full_norm), 10
            ),
            "observed_variance_min": round(fact_minutes - observed_norm, 2),
            "full_equivalent_variance_min": round(full_equivalent_fact - full_norm, 10),
            "analysis_slice_label": label,
        }

    all_comparable = comparable_rows
    clean_comparable = [
        row for row in comparable_rows if not row["has_unweighted_selected_content"]
    ]
    custom_or_unweighted = [
        row for row in comparable_rows if row["has_unweighted_selected_content"]
    ]
    reliable = [
        row for row in comparable_rows if row["is_full_equivalent_reliable"]
    ]
    plan_fact_summary = [
        summarize(all_comparable, "all_comparable", "Все сопоставимые замеры"),
        summarize(clean_comparable, "clean_comparable", "Только чистые замеры"),
        summarize(
            custom_or_unweighted,
            "custom_or_unweighted",
            "Замеры с ручными добавлениями / без веса",
        ),
        summarize(
            reliable,
            "full_equivalent_reliable",
            f"Надёжная сценарная оценка (≥{MIN_CONTENT_SHARE_FOR_FULL_EQUIVALENT:.0%})",
        ),
    ]

    adjusted_plan = [
        row for row in plan_group if row.get("exclude_from_adjusted_plan") != "Да"
    ]
    adjusted_slots = sum_numeric(adjusted_plan, "planned_slots")
    adjusted_covered = sum_numeric(adjusted_plan, "covered_slots")
    adjusted_remaining = sum_numeric(adjusted_plan, "remaining_slots")
    coverage_diagnostics = [
        {
            "metric": "Строк программы после исключений",
            "value": adjusted_slots,
            "comment": "База плановой программы без исключенных операций",
            "share_of_adjusted_program": safe_div(adjusted_slots, adjusted_slots),
        },
        {
            "metric": "Покрыто замерами",
            "value": adjusted_covered,
            "comment": "Строки, по которым есть связанный measurement_id",
            "share_of_adjusted_program": safe_div(adjusted_covered, adjusted_slots),
        },
        {
            "metric": "Осталось непокрыто",
            "value": adjusted_remaining,
            "comment": "Плановые строки без фактического замера",
            "share_of_adjusted_program": safe_div(adjusted_remaining, adjusted_slots),
        },
        {
            "metric": "Content-comparable замеры",
            "value": len(all_comparable),
            "comment": "Замеры, пригодные для сравнения с нормативным составом",
            "share_of_adjusted_program": safe_div(len(all_comparable), adjusted_slots),
        },
        {
            "metric": "Сопоставимые чистые замеры",
            "value": len(clean_comparable),
            "comment": "Замеры без ручных добавлений / пунктов без веса",
            "share_of_adjusted_program": safe_div(len(clean_comparable), adjusted_slots),
        },
        {
            "metric": "Замеры с ручными добавлениями / пунктами без веса",
            "value": len(custom_or_unweighted),
            "comment": "Замеры, где факт содержит действия без нормативного веса",
            "share_of_adjusted_program": safe_div(len(custom_or_unweighted), adjusted_slots),
        },
    ]

    op_groups: dict[tuple[str, str, str], list[dict[str, Any]]] = defaultdict(list)
    for row in all_comparable:
        op_groups[
            (row["operation_id"], row["operation_title"], row["credit_goal_label"])
        ].append(row)
    operation_plan_fact: list[dict[str, Any]] = []
    for (operation_id, operation_title, credit_goal_label), rows in op_groups.items():
        fact_minutes = sum_numeric(rows, "duration_min_num")
        selected_norm = sum_numeric(rows, "selected_norm_minutes")
        full_equiv = sum_numeric(rows, "equivalent_full_fact_duration_min")
        full_norm = sum_numeric(rows, "norm_total_minutes")
        ratios = [
            to_number(row.get("observed_ratio_row"), default=None)
            for row in rows
            if to_number(row.get("observed_ratio_row"), default=None) is not None
        ]
        operation_plan_fact.append(
            {
                "operation_id": operation_id,
                "operation_title": operation_title,
                "stage": first_non_empty(rows, "stage"),
                "process_block": first_non_empty(rows, "process_block"),
                "credit_goal_label": credit_goal_label,
                "measurements": len({row["measurement_id"] for row in rows}),
                "fact_minutes": round(fact_minutes, 2),
                "selected_norm_minutes": round(selected_norm, 2),
                "full_equivalent_fact_minutes": round(full_equiv, 10),
                "full_norm_minutes": round(full_norm, 2),
                "avg_content_share_for_time": rounded(
                    average(
                        [
                            to_number(row.get("content_share_for_time"), default=0) or 0
                            for row in rows
                        ]
                    ),
                    10,
                ),
                "reliable_full_equivalent_measurements": sum(
                    1 for row in rows if row.get("is_full_equivalent_reliable")
                ),
                "has_unweighted_selected_content": any(
                    row.get("has_unweighted_selected_content") for row in rows
                ),
                "custom_item_count": sum_numeric(rows, "selected_custom_item_count"),
                "missing_base_norm_count": sum_numeric(
                    rows, "selected_missing_base_norm_count"
                ),
                "observed_ratio_std": rounded(statistics.stdev(ratios), 10)
                if len(ratios) > 1
                else None,
                "observed_ratio_min": rounded(min(ratios), 10) if ratios else None,
                "observed_ratio_max": rounded(max(ratios), 10) if ratios else None,
                "observed_ratio": rounded(safe_div(fact_minutes, selected_norm), 10),
                "observed_variance_min": round(fact_minutes - selected_norm, 2),
                "full_equivalent_ratio": rounded(safe_div(full_equiv, full_norm), 10),
                "full_equivalent_variance_min": round(full_equiv - full_norm, 10),
                "norm_coverage": rounded(min(safe_div(selected_norm, full_norm) or 0, 1), 10),
                "content_share_for_time": rounded(
                    average(
                        [
                            to_number(row.get("content_share_for_time"), default=0) or 0
                            for row in rows
                        ]
                    ),
                    10,
                ),
            }
        )
    operation_plan_fact.sort(key=lambda row: row["observed_variance_min"], reverse=True)

    buckets = [
        ("0-25%", 0, 0.25),
        ("25-50%", 0.25, 0.5),
        ("50-75%", 0.5, 0.75),
        ("75-100%", 0.75, 1.0000001),
        (">100%", 1.0000001, float("inf")),
    ]
    content_share_distribution = []
    for label, left, right in buckets:
        rows = [
            row
            for row in all_comparable
            if (to_number(row.get("content_share_raw"), default=0) or 0) >= left
            and (to_number(row.get("content_share_raw"), default=0) or 0) < right
        ]
        if not rows:
            continue
        fact_minutes = sum_numeric(rows, "duration_min_num")
        selected_norm = sum_numeric(rows, "selected_norm_minutes")
        content_share_distribution.append(
            {
                "content_share_bucket": label,
                "rows": len(rows),
                "fact_minutes": round(fact_minutes, 2),
                "selected_norm_minutes": round(selected_norm, 2),
                "observed_ratio": rounded(safe_div(fact_minutes, selected_norm), 10),
            }
        )

    excluded_operations = []
    for row in plan_group:
        if row.get("exclude_from_adjusted_plan") == "Да":
            excluded_operations.append(
                {
                    "operation_id": row.get("operation_id"),
                    "operation_title": row.get("operation_title"),
                    "stage": row.get("stage"),
                    "credit_goal_label": row.get("credit_goal_label"),
                    "planned_slots": row.get("planned_slots"),
                    "covered_slots": row.get("covered_slots"),
                    "remaining_slots": row.get("remaining_slots"),
                    "planned_group_minutes_total": row.get("planned_group_minutes_total"),
                    "reason": "Исключено из целевого плана по методике old_project",
                }
            )

    return {
        "all_comparable_rows": all_comparable,
        "plan_fact_summary": plan_fact_summary,
        "coverage_diagnostics": coverage_diagnostics,
        "operation_plan_fact": operation_plan_fact,
        "content_share_distribution": content_share_distribution,
        "adjusted_plan_exclusions": excluded_operations,
    }


def build_measurement_outliers(
    fact_measurement: list[dict[str, Any]],
    comparable_rows: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    comparable_by_measurement = {
        text(row.get("measurement_id")): row for row in comparable_rows
    }
    result: list[dict[str, Any]] = []
    for row in fact_measurement:
        if is_excluded_operation(row.get("operation_id")):
            continue
        measurement_id = text(row.get("measurement_id"))
        if not measurement_id:
            continue
        duration = to_number(row.get("duration_min"), default=None)
        comparable = comparable_by_measurement.get(measurement_id, {})
        observed_ratio = to_number(comparable.get("observed_ratio_row"), default=None)
        selected_norm = to_number(comparable.get("selected_norm_minutes"), default=None)

        reasons: list[str] = []
        if duration is None:
            reasons.append("duration_min пустой")
        elif duration <= VISUAL_OUTLIER_MIN_DURATION_MIN:
            reasons.append(f"duration_min <= {VISUAL_OUTLIER_MIN_DURATION_MIN:g}")
        elif duration > VISUAL_OUTLIER_MAX_DURATION_MIN:
            reasons.append(f"duration_min > {VISUAL_OUTLIER_MAX_DURATION_MIN:g}")

        if observed_ratio is not None and observed_ratio < VISUAL_OUTLIER_MIN_OBSERVED_RATIO:
            reasons.append(
                f"observed_ratio_row < {VISUAL_OUTLIER_MIN_OBSERVED_RATIO:g}"
            )
        if observed_ratio is not None and observed_ratio > VISUAL_OUTLIER_MAX_OBSERVED_RATIO:
            reasons.append(
                f"observed_ratio_row > {VISUAL_OUTLIER_MAX_OBSERVED_RATIO:g}"
            )
        if not reasons:
            continue

        result.append(
            {
                "measurement_id": measurement_id,
                "measurement_date": row.get("measurement_date"),
                "operation_id": row.get("operation_id"),
                "operation_title": row.get("operation_title"),
                "stage": row.get("stage"),
                "process_block": row.get("process_block"),
                "credit_goal_label": row.get("credit_goal_label"),
                "employee": row.get("employee"),
                "employee_norm": row.get("employee_norm"),
                "auditor": row.get("auditor"),
                "auditor_norm": row.get("auditor_norm"),
                "duration_min": duration,
                "selected_norm_minutes": rounded(selected_norm),
                "observed_ratio_row": rounded(observed_ratio),
                "group_norm_minutes": row.get("group_norm_minutes"),
                "fact_to_group_norm_ratio": row.get("fact_to_group_norm_ratio"),
                "fact_usage_status": row.get("fact_usage_status"),
                "clean_measurement_flag": row.get("clean_measurement_flag"),
                "reason_not_clean": row.get("reason_not_clean"),
                "visual_outlier_reason": "; ".join(reasons),
                "visual_outlier_basis": "Скрывается только во фронте; исходные замеры не удаляются",
                "_source_rows": row.get("_source_rows", []),
            }
        )
    result.sort(
        key=lambda row: (
            text(row.get("operation_id")),
            to_number(row.get("duration_min"), default=0) or 0,
            text(row.get("measurement_id")),
        )
    )
    return result


def build_measurement_outlier_report(
    outliers: list[dict[str, Any]],
    raw_plan_fact_summary: list[dict[str, Any]],
    visual_plan_fact_summary: list[dict[str, Any]],
) -> str:
    def md(value: Any) -> str:
        return text(value).replace("|", "\\|") or "-"

    def fmt(value: Any, digits: int = 2) -> str:
        number = to_number(value, default=None)
        if number is None:
            return "-"
        return f"{number:.{digits}f}"

    def summary_by_slice(rows: list[dict[str, Any]], slice_name: str) -> dict[str, Any]:
        return next((row for row in rows if row.get("analysis_slice") == slice_name), {})

    reason_counts = Counter()
    for row in outliers:
        for reason in text(row.get("visual_outlier_reason")).split("; "):
            if reason:
                reason_counts[reason] += 1

    raw_clean = summary_by_slice(raw_plan_fact_summary, "clean_comparable")
    visual_clean = summary_by_slice(visual_plan_fact_summary, "clean_comparable")
    raw_all = summary_by_slice(raw_plan_fact_summary, "all_comparable")
    visual_all = summary_by_slice(visual_plan_fact_summary, "all_comparable")

    lines = [
        "# Выбросы замеров для визуального интерфейса",
        "",
        f"Сформировано: {datetime.now().isoformat(timespec='seconds')}",
        "",
        "Исходные замеры не удаляются и не перезаписываются. Эти measurement_id исключаются только из витринного слоя фронта, чтобы KPI и графики не разъезжались из-за технически подозрительных таймеров.",
        "",
        "Правило визуального исключения:",
        f"- `duration_min <= {VISUAL_OUTLIER_MIN_DURATION_MIN:g}`",
        f"- `duration_min > {VISUAL_OUTLIER_MAX_DURATION_MIN:g}`",
        f"- для сопоставимых замеров: `observed_ratio_row < {VISUAL_OUTLIER_MIN_OBSERVED_RATIO:g}`",
        f"- для сопоставимых замеров: `observed_ratio_row > {VISUAL_OUTLIER_MAX_OBSERVED_RATIO:g}`",
        "",
        "## Сводка",
        "",
        f"- Найдено выбросов для витрины: **{len(outliers)}**",
        "",
    ]
    for reason, count in reason_counts.most_common():
        lines.append(f"- {reason}: **{count}**")

    lines.extend(
        [
            "",
            "## Влияние на план-факт по времени",
            "",
            "| Срез | Замеров до | Факт до | Норматив до | Отношение до | Замеров после | Факт после | Норматив после | Отношение после |",
            "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
            (
                "| Чистые сопоставимые | "
                f"{md(raw_clean.get('measurements'))} | {fmt(raw_clean.get('fact_minutes'))} | "
                f"{fmt(raw_clean.get('observed_norm_minutes'))} | {fmt(raw_clean.get('observed_ratio'), 4)} | "
                f"{md(visual_clean.get('measurements'))} | {fmt(visual_clean.get('fact_minutes'))} | "
                f"{fmt(visual_clean.get('observed_norm_minutes'))} | {fmt(visual_clean.get('observed_ratio'), 4)} |"
            ),
            (
                "| Все сопоставимые | "
                f"{md(raw_all.get('measurements'))} | {fmt(raw_all.get('fact_minutes'))} | "
                f"{fmt(raw_all.get('observed_norm_minutes'))} | {fmt(raw_all.get('observed_ratio'), 4)} | "
                f"{md(visual_all.get('measurements'))} | {fmt(visual_all.get('fact_minutes'))} | "
                f"{fmt(visual_all.get('observed_norm_minutes'))} | {fmt(visual_all.get('observed_ratio'), 4)} |"
            ),
            "",
            "## Номера замеров",
            "",
            "| # | measurement_id | DI | Факт, мин | observed ratio | Норматив состава | Сотрудник | Проверяющий | Причина |",
            "|---:|---|---|---:|---:|---:|---|---|---|",
        ]
    )
    for index, row in enumerate(outliers, start=1):
        lines.append(
            "| "
            f"{index} | {md(row.get('measurement_id'))} | {md(row.get('operation_id'))} | "
            f"{fmt(row.get('duration_min'))} | {fmt(row.get('observed_ratio_row'), 4)} | "
            f"{fmt(row.get('selected_norm_minutes'))} | {md(row.get('employee_norm') or row.get('employee'))} | "
            f"{md(row.get('auditor_norm') or row.get('auditor'))} | {md(row.get('visual_outlier_reason'))} |"
        )
    lines.append("")
    return "\n".join(lines)


def build_kpi_summary(
    plan_item: list[dict[str, Any]],
    plan_group: list[dict[str, Any]],
    fact_measurement: list[dict[str, Any]],
    custom_action: list[dict[str, Any]],
    custom_matches: list[dict[str, Any]],
    audit_event: list[dict[str, Any]],
    comment_analysis: dict[str, Any],
    adjusted_changes: list[dict[str, Any]],
    observed_plan_fact: dict[str, Any],
) -> dict[str, Any]:
    original_planned_slots = sum_numeric(plan_group, "planned_slots")
    original_covered_slots = sum_numeric(plan_group, "covered_slots")
    original_remaining_slots = sum_numeric(plan_group, "remaining_slots")
    adjusted_plan_group = [
        row for row in plan_group if row.get("exclude_from_adjusted_plan") != "Да"
    ]
    planned_slots = sum_numeric(adjusted_plan_group, "planned_slots")
    covered_slots = sum_numeric(adjusted_plan_group, "covered_slots")
    remaining_slots = sum_numeric(adjusted_plan_group, "remaining_slots")
    extra_fact_count = sum_numeric(adjusted_plan_group, "extra_fact_count")
    original_plan_norm_minutes = sum_numeric(
        adjusted_plan_group, "planned_group_minutes_total"
    )
    clean_measurements = [
        row for row in fact_measurement if row.get("clean_measurement_flag") == "Да"
    ]
    fact_duration = sum_numeric(fact_measurement, "duration_min")
    norm_duration = sum_numeric(fact_measurement, "group_norm_minutes")
    fact_duration_clean = sum_numeric(clean_measurements, "duration_min")
    norm_duration_clean = sum_numeric(clean_measurements, "group_norm_minutes")
    critical_audit = sum(1 for row in audit_event if row.get("severity") == "Критично")
    norm_problem_count = sum(
        1 for row in fact_measurement if "норм" in lower_text(row.get("reason_not_clean"))
    )
    matched_custom = [
        row
        for row in custom_matches
        if row.get("match_status") in {"Надежно сопоставлено", "Сопоставлено условно"}
    ]
    clean_ratio = safe_div(len(clean_measurements), len(fact_measurement))
    coverage_score = safe_div(covered_slots, planned_slots) or 0
    clean_score = clean_ratio or 0
    norm_mapping_score = 1 - safe_div(norm_problem_count, len(fact_measurement)) if fact_measurement else 0
    custom_resolution_score = safe_div(len(matched_custom), len(custom_action)) or 0
    audit_severity_score = 1 - safe_div(critical_audit, len(audit_event)) if audit_event else 1
    comments = comment_analysis.get("comments", [])
    actionable_comments = sum(
        1 for row in comments if row.get("actionability_score", 0) >= 0.65
    )
    comment_explainability_score = safe_div(actionable_comments, len(comments)) or 0
    data_trust_score = (
        0.25 * coverage_score
        + 0.25 * clean_score
        + 0.20 * norm_mapping_score
        + 0.15 * custom_resolution_score
        + 0.10 * audit_severity_score
        + 0.05 * comment_explainability_score
    )
    custom_review_queue = sum(
        1 for row in custom_matches if row.get("match_status") == "Не сопоставлено"
    )
    required_remeasure = sum(
        1
        for row in adjusted_changes
        if row.get("change_type") == "Повторить замер"
    )
    plan_fact_by_slice = {
        row["analysis_slice"]: row
        for row in observed_plan_fact.get("plan_fact_summary", [])
    }
    clean_observed = plan_fact_by_slice.get("clean_comparable", {})
    all_observed = plan_fact_by_slice.get("all_comparable", {})
    observed_fact_duration = clean_observed.get("fact_minutes")
    observed_norm_duration = clean_observed.get("observed_norm_minutes")
    observed_ratio = clean_observed.get("observed_ratio")
    observed_delta = clean_observed.get("observed_variance_min")

    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "source_file": INPUT_FILE.name,
        "overview": {
            "planned_slots": planned_slots,
            "covered_slots": covered_slots,
            "remaining_slots": remaining_slots,
            "extra_fact_count": extra_fact_count,
            "original_full_plan_slots": original_planned_slots,
            "original_full_covered_slots": original_covered_slots,
            "original_full_remaining_slots": original_remaining_slots,
            "excluded_from_adjusted_plan_slots": original_planned_slots - planned_slots,
            "adjusted_plan_basis": "Целевой план после исключения DI-016, DI-017, DI-024, DI-025, DI-038",
            "fact_completion_ratio": rounded(safe_div(covered_slots, planned_slots)),
            "original_plan_norm_minutes": original_plan_norm_minutes,
            "original_plan_operations": len(
                {text(row.get("operation_id")) for row in adjusted_plan_group}
            ),
            "original_plan_goal_pairs": len(adjusted_plan_group),
            "adjusted_plan_slots_soft": planned_slots + extra_fact_count,
            "adjusted_plan_slots_methodology": planned_slots
            + custom_review_queue
            + required_remeasure,
            "custom_review_queue": custom_review_queue,
            "required_remeasure_slots": required_remeasure,
            "clean_measurement_count": len(clean_measurements),
            "fact_measurement_count": len(fact_measurement),
            "clean_measurement_ratio": rounded(clean_ratio),
            "clean_slot_completion_ratio": rounded(
                safe_div(
                    sum(
                        1
                        for row in clean_measurements
                        if row.get("fact_usage_status") == "used_for_coverage"
                    ),
                    planned_slots,
                )
            ),
            "clean_normative_item_coverage_ratio": rounded(
                clean_normative_item_coverage(plan_item)
            ),
            "fact_duration_total": fact_duration,
            "norm_duration_total": norm_duration,
            "time_delta_total_min": fact_duration - norm_duration,
            "time_delta_total_percent": rounded(safe_div(fact_duration, norm_duration) - 1)
            if norm_duration
            else None,
            "fact_duration_clean_total": fact_duration_clean,
            "norm_duration_clean_total": norm_duration_clean,
            "time_delta_clean_total_min": fact_duration_clean - norm_duration_clean,
            "time_delta_clean_total_percent": rounded(
                safe_div(fact_duration_clean, norm_duration_clean) - 1
            )
            if norm_duration_clean
            else None,
            "observed_content_fact_duration_total": observed_fact_duration,
            "observed_content_norm_duration_total": observed_norm_duration,
            "observed_content_time_delta_total_min": observed_delta,
            "observed_content_time_delta_total_percent": rounded(observed_ratio - 1)
            if observed_ratio is not None
            else None,
            "observed_content_ratio_clean": observed_ratio,
            "observed_content_ratio_all": all_observed.get("observed_ratio"),
            "observed_content_measurements_clean": clean_observed.get("measurements"),
            "observed_content_measurements_all": all_observed.get("measurements"),
            "custom_actions_total": len(custom_action),
            "custom_groups_total": sum(
                1 for row in custom_action if row.get("custom_type") == "Кастомная группа"
            ),
            "custom_items_inside_di_total": sum(
                1
                for row in custom_action
                if row.get("custom_type") == "Кастомная операция внутри DI"
            ),
            "critical_audit_count": critical_audit,
            "data_trust_score": rounded(data_trust_score),
        },
        "data_trust_components": {
            "coverage_completeness_score": rounded(coverage_score),
            "clean_measurement_score": rounded(clean_score),
            "norm_mapping_score": rounded(norm_mapping_score),
            "custom_resolution_score": rounded(custom_resolution_score),
            "audit_severity_score": rounded(audit_severity_score),
            "comment_explainability_score": rounded(comment_explainability_score),
        },
        "dimensions": {
            "credit_goals": group_counts(plan_group, "credit_goal_label"),
            "stages": group_counts(plan_group, "stage"),
            "process_blocks": group_counts(plan_group, "process_block"),
            "custom_types": group_counts(custom_action, "custom_type"),
            "audit_severity": group_counts(audit_event, "severity"),
        },
    }


def build_quality_checks(
    plan_group: list[dict[str, Any]],
    fact_item: list[dict[str, Any]],
    fact_measurement: list[dict[str, Any]],
    remaining_slot: list[dict[str, Any]],
    custom_action: list[dict[str, Any]],
    audit_event: list[dict[str, Any]],
) -> dict[str, Any]:
    adjusted_plan_group = [
        row for row in plan_group if row.get("exclude_from_adjusted_plan") != "Да"
    ]
    planned = sum_numeric(adjusted_plan_group, "planned_slots")
    covered = sum_numeric(adjusted_plan_group, "covered_slots")
    remaining = sum_numeric(adjusted_plan_group, "remaining_slots")
    expected_remaining = sum(
        max(
            (to_number(row.get("planned_slots"), default=0) or 0)
            - (to_number(row.get("covered_slots"), default=0) or 0),
            0,
        )
        for row in adjusted_plan_group
    )
    adjusted_remaining_slot_count = sum(
        1 for row in remaining_slot if row.get("exclude_from_adjusted_plan") != "Да"
    )
    fact_item_measurements = {
        text(row.get("measurement_id")) for row in fact_item if text(row.get("measurement_id"))
    }
    checks = [
        {
            "check": "sum(adjusted plan slots) >= sum(adjusted covered slots)",
            "status": "ok" if planned >= covered else "fail",
            "actual": f"{planned} >= {covered}",
        },
        {
            "check": "adjusted remaining_slots equals capped planned minus covered",
            "status": "ok" if round(remaining, 6) == round(expected_remaining, 6) else "fail",
            "actual": f"{remaining} == {expected_remaining}",
        },
        {
            "check": "adjusted plan row count after old_project exclusions",
            "status": "ok" if planned == 327 else "fail",
            "actual": planned,
            "expected": 327,
        },
        {
            "check": "adjusted remaining_slot count after old_project exclusions",
            "status": "ok" if adjusted_remaining_slot_count == 25 else "fail",
            "actual": adjusted_remaining_slot_count,
            "expected": 25,
        },
        {
            "check": "unique measurement_id fact_item equals fact_measurement rows",
            "status": "ok" if len(fact_item_measurements) == len(fact_measurement) else "fail",
            "actual": f"{len(fact_item_measurements)} == {len(fact_measurement)}",
        },
        {
            "check": "remaining_slot row count",
            "status": "ok" if len(remaining_slot) == 51 else "fail",
            "actual": len(remaining_slot),
            "expected": 51,
        },
        {
            "check": "custom_action row count",
            "status": "ok" if len(custom_action) == 271 else "fail",
            "actual": len(custom_action),
            "expected": 271,
        },
        {
            "check": "audit_event row count",
            "status": "ok" if len(audit_event) == 556 else "fail",
            "actual": len(audit_event),
            "expected": 556,
        },
    ]
    return {
        "status": "ok" if all(row["status"] == "ok" for row in checks) else "fail",
        "checks": checks,
    }


def write_logs(
    custom_matches: list[dict[str, Any]], comment_analysis: dict[str, Any]
) -> None:
    unmatched = [
        row for row in custom_matches if row.get("match_status") == "Не сопоставлено"
    ]
    write_csv(
        LOG_DIR / "custom_unmatched.csv",
        unmatched,
        [
            "custom_item_id",
            "custom_item_text",
            "parent_operation_id",
            "parent_operation_title",
            "parent_stage",
            "parent_credit_goal_label",
            "match_score",
            "match_scope",
            "match_status",
            "match_comment",
            "_source_row",
        ],
    )

    low_confidence = [
        row
        for row in comment_analysis.get("comments", [])
        if row.get("confidence", 0) < 0.65
    ]
    write_csv(
        LOG_DIR / "comment_classification_low_confidence.csv",
        low_confidence,
        [
            "comment_id",
            "source_type",
            "source_id",
            "field",
            "auditor",
            "topic",
            "severity",
            "actionability_score",
            "confidence",
            "comment_text",
            "recommended_action",
        ],
    )


def main() -> None:
    if not INPUT_FILE.exists():
        raise FileNotFoundError(f"Input file not found: {INPUT_FILE}")
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    workbook = openpyxl.load_workbook(INPUT_FILE, read_only=True, data_only=True)
    plan_item = read_sheet(workbook, SHEETS["plan_item"])
    fact_item = read_sheet(workbook, SHEETS["fact_item"])
    remaining_slot = read_sheet(workbook, SHEETS["remaining_slot"])
    custom_action = read_sheet(workbook, SHEETS["custom_action"])
    audit_event = read_sheet(workbook, SHEETS["audit_event"])

    add_person_normalization(
        fact_item,
        ["employee", "assignee", "auditor", "observer"],
    )
    add_person_normalization(
        remaining_slot,
        ["initial_assignee", "last_known_assignee", "tail_assignee"],
    )
    add_person_normalization(custom_action, ["employee", "auditor"])
    for row in plan_item:
        row["exclude_from_adjusted_plan"] = (
            "Да" if is_excluded_operation(row.get("operation_id")) else "Нет"
        )
    for row in fact_item:
        row["exclude_from_adjusted_plan"] = (
            "Да" if is_excluded_operation(row.get("operation_id")) else "Нет"
        )
    for row in remaining_slot:
        row["exclude_from_adjusted_plan"] = (
            "Да" if is_excluded_operation(row.get("operation_id")) else "Нет"
        )
    for row in custom_action:
        row["exclude_from_adjusted_plan"] = (
            "Да" if is_excluded_operation(row.get("parent_operation_id")) else "Нет"
        )
    for row in audit_event:
        row["exclude_from_adjusted_plan"] = (
            "Да" if is_excluded_operation(row.get("operation_id")) else "Нет"
        )

    plan_group = build_plan_group(plan_item)
    fact_measurement = build_fact_measurement(fact_item)
    enrich_plan_item_with_clean_coverage(plan_item, fact_item, fact_measurement)
    custom_matches = build_custom_matches(custom_action, plan_item)
    comment_analysis = build_comment_analysis(
        fact_item, fact_measurement, remaining_slot, custom_action, audit_event
    )
    observed_plan_fact = build_observed_plan_fact(plan_group, fact_item, fact_measurement)
    measurement_outliers = build_measurement_outliers(
        fact_measurement, observed_plan_fact["all_comparable_rows"]
    )
    visual_outlier_ids = {
        text(row.get("measurement_id")) for row in measurement_outliers
    }
    visual_observed_plan_fact = build_observed_plan_fact(
        plan_group,
        fact_item,
        fact_measurement,
        excluded_measurement_ids=visual_outlier_ids,
    )
    adjusted_plan_changes = build_adjusted_plan_changes(
        plan_group,
        fact_measurement,
        remaining_slot,
        custom_action,
        custom_matches,
        audit_event,
    )
    kpi_summary = build_kpi_summary(
        plan_item,
        plan_group,
        fact_measurement,
        custom_action,
        custom_matches,
        audit_event,
        comment_analysis,
        adjusted_plan_changes,
        observed_plan_fact,
    )
    quality_checks = build_quality_checks(
        plan_group, fact_item, fact_measurement, remaining_slot, custom_action, audit_event
    )

    marts = {
        "plan_item": plan_item,
        "plan_group": plan_group,
        "fact_item": fact_item,
        "fact_measurement": fact_measurement,
        "remaining_slot": remaining_slot,
        "custom_action": custom_action,
        "custom_matches": custom_matches,
        "audit_event": audit_event,
        "kpi_summary": kpi_summary,
        "comment_analysis": comment_analysis,
        "adjusted_plan_changes": adjusted_plan_changes,
        "quality_checks": quality_checks,
        "plan_fact_summary": observed_plan_fact["plan_fact_summary"],
        "coverage_diagnostics": observed_plan_fact["coverage_diagnostics"],
        "operation_plan_fact": observed_plan_fact["operation_plan_fact"],
        "content_share_distribution": observed_plan_fact["content_share_distribution"],
        "all_comparable_rows": observed_plan_fact["all_comparable_rows"],
        "adjusted_plan_exclusions": observed_plan_fact["adjusted_plan_exclusions"],
        "measurement_outliers": measurement_outliers,
        "visual_plan_fact_summary": visual_observed_plan_fact["plan_fact_summary"],
        "visual_operation_plan_fact": visual_observed_plan_fact["operation_plan_fact"],
        "visual_content_share_distribution": visual_observed_plan_fact[
            "content_share_distribution"
        ],
        "visual_all_comparable_rows": visual_observed_plan_fact["all_comparable_rows"],
    }
    for name, payload in marts.items():
        write_json(name, payload)

    manifest = {
        "generated_at": kpi_summary["generated_at"],
        "source_file": INPUT_FILE.name,
        "files": sorted(f"{name}.json" for name in marts),
        "row_counts": {
            "plan_item": len(plan_item),
            "plan_group": len(plan_group),
            "fact_item": len(fact_item),
            "fact_measurement": len(fact_measurement),
            "remaining_slot": len(remaining_slot),
            "custom_action": len(custom_action),
            "custom_matches": len(custom_matches),
            "audit_event": len(audit_event),
            "adjusted_plan_changes": len(adjusted_plan_changes),
            "comment_analysis.comments": len(comment_analysis.get("comments", [])),
            "plan_fact_summary": len(observed_plan_fact["plan_fact_summary"]),
            "operation_plan_fact": len(observed_plan_fact["operation_plan_fact"]),
            "all_comparable_rows": len(observed_plan_fact["all_comparable_rows"]),
            "measurement_outliers": len(measurement_outliers),
            "visual_all_comparable_rows": len(
                visual_observed_plan_fact["all_comparable_rows"]
            ),
        },
        "quality_status": quality_checks["status"],
    }
    write_json("manifest", manifest)
    write_markdown(
        REPORT_DIR / "measurement_outliers.md",
        build_measurement_outlier_report(
            measurement_outliers,
            observed_plan_fact["plan_fact_summary"],
            visual_observed_plan_fact["plan_fact_summary"],
        ),
    )
    write_logs(custom_matches, comment_analysis)
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
