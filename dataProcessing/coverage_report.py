#!/usr/bin/env python3
"""Generate the state and district coverage report for MediCast.

The backend predicts disease burden per state and calendar month. This
script measures what the checked-in artifacts actually support, classifies
each state into a coverage tier, and reports district data readiness.

It reads:

- dataProcessing/data_used/dengue_monthly.csv
- dataProcessing/data_used/dengue_model.json
- backend/src/app/data/cholera_model.json
- backend/src/app/data/rain_latest.json
- dataProcessing/original/Final_data.csv
- dataProcessing/original/2026_district_wise_rain_data.csv

It writes:

- project_context/state_district_coverage_README.md (generated blocks)
- dataProcessing/data_used/coverage_report.json
- dataProcessing/data_used/district_coverage.csv

Usage:
    python dataProcessing/coverage_report.py
    python dataProcessing/coverage_report.py --check

``--check`` does not write anything and exits 1 when the README, JSON, or
CSV no longer match the current data. It is intended for CI.

Only the Python standard library is used so the report runs anywhere the
repository is checked out.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

DENGUE_MONTHLY = ROOT / "dataProcessing" / "data_used" / "dengue_monthly.csv"
DENGUE_MODEL = ROOT / "dataProcessing" / "data_used" / "dengue_model.json"
CHOLERA_MODEL = ROOT / "backend" / "src" / "app" / "data" / "cholera_model.json"
RAIN_LATEST = ROOT / "backend" / "src" / "app" / "data" / "rain_latest.json"
DENGUE_RAW = ROOT / "dataProcessing" / "original" / "Final_data.csv"
RAIN_2026 = ROOT / "dataProcessing" / "original" / "2026_district_wise_rain_data.csv"
FORM_DISTRICTS = ROOT / "frontend" / "src" / "data" / "districts.ts"

README = ROOT / "project_context" / "state_district_coverage_README.md"
REPORT_JSON = ROOT / "dataProcessing" / "data_used" / "coverage_report.json"
DISTRICT_CSV = ROOT / "dataProcessing" / "data_used" / "district_coverage.csv"

# --- Classification thresholds -------------------------------------------------

TRAIN_END_YEAR = 2019
MIN_YEARS_PER_MONTH = 2
VALIDATED_MIN_TEST_ROWS = 5
VALIDATED_MAX_MAE_LOG = 1.5
SUPPORTED_MIN_TRAIN_ROWS = 12
SUPPORTED_MIN_SUPPORTED_MONTHS = 4

# --- Name normalisation --------------------------------------------------------

# Canonical state/UT keys and the display name used in the report. The list
# mirrors the 28 states + 8 union territories of India. Dadra and Nagar Haveli
# and Daman and Diu are treated as one UT, matching the pipeline.
STATE_DISPLAY = {
    "andhra pradesh": "Andhra Pradesh",
    "arunachal pradesh": "Arunachal Pradesh",
    "assam": "Assam",
    "bihar": "Bihar",
    "chhattisgarh": "Chhattisgarh",
    "goa": "Goa",
    "gujarat": "Gujarat",
    "haryana": "Haryana",
    "himachal pradesh": "Himachal Pradesh",
    "jharkhand": "Jharkhand",
    "karnataka": "Karnataka",
    "kerala": "Kerala",
    "madhya pradesh": "Madhya Pradesh",
    "maharashtra": "Maharashtra",
    "manipur": "Manipur",
    "meghalaya": "Meghalaya",
    "mizoram": "Mizoram",
    "nagaland": "Nagaland",
    "odisha": "Odisha",
    "punjab": "Punjab",
    "rajasthan": "Rajasthan",
    "sikkim": "Sikkim",
    "tamil nadu": "Tamil Nadu",
    "telangana": "Telangana",
    "tripura": "Tripura",
    "uttar pradesh": "Uttar Pradesh",
    "uttarakhand": "Uttarakhand",
    "west bengal": "West Bengal",
    "andaman and nicobar islands": "Andaman and Nicobar Islands",
    "chandigarh": "Chandigarh",
    "dadra and nagar haveli and daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
    "delhi": "Delhi",
    "jammu and kashmir": "Jammu and Kashmir",
    "ladakh": "Ladakh",
    "lakshadweep": "Lakshadweep",
    "puducherry": "Puducherry",
}

CANONICAL_STATES = list(STATE_DISPLAY)

# Alternate spellings that appear in the raw sources. Keeping these here makes
# the normalization auditable instead of hiding it inside each loader.
STATE_ALIASES = {
    "nct of delhi": "delhi",
    "chhatisgarh": "chhattisgarh",
    "tamilnadu": "tamil nadu",
    "andaman and nicobar": "andaman and nicobar islands",
    "dadra and nagar haveli": "dadra and nagar haveli and daman and diu",
    "daman and diu": "dadra and nagar haveli and daman and diu",
    "the dadra and nagar haveli and daman and diu": "dadra and nagar haveli and daman and diu",
}

DISTRICT_ALIASES = {
    "pudukkottai": "pudukottai",
    "bangalore": "bengaluru",
    "bangalore rural": "bengaluru rural",
    "bangalore urban": "bengaluru urban",
    "mysore": "mysuru",
    "mangalore": "dakshina kannada",
    "cochin": "ernakulam",
    "trivandrum": "thiruvananthapuram",
    "calicut": "kozhikode",
    "tuticorin": "thoothukudi",
    "trichy": "tiruchirapalli",
    "pondicherry": "puducherry",
    "burdwan": "bardhaman",
}

# This mirrors NAME_MAPPING in backend/src/app/services/helpers/rain.py. The
# backend applies it at request time, so it decides whether a model state can
# find a row in rain_latest.json. It deliberately does not include
# "chhatisgarh", "tamilnadu", or "nct of delhi".
BACKEND_RAIN_MAPPING = {
    "pudukkottai": "pudukottai",
    "dadra and nagar haveli": "the dadra and nagar haveli and daman and diu",
    "daman and diu": "the dadra and nagar haveli and daman and diu",
    "andaman and nicobar": "andaman and nicobar islands",
}


def backend_rain_key(value: object) -> str:
    key = normalize_name(value)
    return BACKEND_RAIN_MAPPING.get(key, key)



def normalize_name(value: object) -> str:
    if value is None:
        return ""
    text = str(value).strip().lower().replace("&", " and ")
    return " ".join(text.split())


def normalize_state(value: object) -> str:
    key = normalize_name(value)
    return STATE_ALIASES.get(key, key)


def normalize_district(value: object) -> str:
    key = normalize_name(value)
    return DISTRICT_ALIASES.get(key, key)


def display(key: str) -> str:
    return STATE_DISPLAY.get(key, key.title())


def mean(values: list[float]) -> float:
    return sum(values) / len(values)


# --- Loaders -------------------------------------------------------------------


def load_dengue_rows(path: Path) -> list[dict]:
    rows: list[dict] = []
    with path.open(newline="", encoding="utf-8") as handle:
        for raw in csv.DictReader(handle):
            if not raw.get("cases") or not raw.get("rain_prev_departure"):
                continue
            try:
                cases = float(raw["cases"])
                departure = float(raw["rain_prev_departure"])
            except (TypeError, ValueError):
                continue
            month = raw["month"]
            rows.append(
                {
                    "state": normalize_state(raw["state"]),
                    "month": month,
                    "year": int(month[:4]),
                    "month_num": int(month[5:7]),
                    "cases": cases,
                    "departure": departure,
                    "log_cases": math.log1p(cases),
                }
            )
    return rows


def fit_dengue(rows: list[dict]) -> dict:
    """Reproduce the notebook's seasonal baseline and rainfall regression."""

    train = [row for row in rows if row["year"] <= TRAIN_END_YEAR]
    test = [row for row in rows if row["year"] > TRAIN_END_YEAR]

    overall_mean = mean([row["log_cases"] for row in train])

    seasonal: dict[tuple[str, int], list[float]] = defaultdict(list)
    month_values: dict[int, list[float]] = defaultdict(list)
    for row in train:
        seasonal[(row["state"], row["month_num"])].append(row["log_cases"])
        month_values[row["month_num"]].append(row["log_cases"])

    seasonal_mean = {key: mean(values) for key, values in seasonal.items()}
    month_fallback = {key: mean(values) for key, values in month_values.items()}

    def baseline(row: dict) -> float:
        key = (row["state"], row["month_num"])
        if key in seasonal_mean:
            return seasonal_mean[key]
        if row["month_num"] in month_fallback:
            return month_fallback[row["month_num"]]
        return overall_mean

    clip_min, clip_max = -1.0, 2.0

    def clip(value: float) -> float:
        return max(clip_min, min(clip_max, value))

    xs = [clip(row["departure"]) for row in train]
    ys = [row["log_cases"] - baseline(row) for row in train]
    x_mean = mean(xs)
    y_mean = mean(ys)
    denominator = sum((x - x_mean) ** 2 for x in xs)
    if denominator == 0:
        raise RuntimeError("cannot fit rainfall regression: no variation in departure")
    slope = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, ys)) / denominator
    intercept = y_mean - slope * x_mean

    def adjusted(row: dict) -> float:
        return baseline(row) + intercept + slope * clip(row["departure"])

    def errors(rows_: list[dict]) -> dict:
        if not rows_:
            return {"mae_log": None, "mae_cases": None}
        return {
            "mae_log": mean([abs(row["log_cases"] - adjusted(row)) for row in rows_]),
            "mae_cases": mean(
                [
                    abs(row["cases"] - math.expm1(adjusted(row)))
                    for row in rows_
                ]
            ),
        }

    return {
        "train": train,
        "test": test,
        "overall_mean": overall_mean,
        "seasonal_mean": seasonal_mean,
        "month_fallback": month_fallback,
        "slope": slope,
        "intercept": intercept,
        "baseline": baseline,
        "adjusted": adjusted,
        "errors": errors,
    }


def assert_matches_model(fit: dict, model: dict) -> None:
    """Fail loudly if the checked-in model no longer matches the data."""

    expected_rows = len(model["seasonal_table"])
    actual_rows = len(fit["seasonal_mean"])
    if expected_rows != actual_rows:
        raise SystemExit(
            f"dengue_model.json has {expected_rows} seasonal rows but the "
            f"data produces {actual_rows}. Retrain and republish the model."
        )

    checks = [
        ("overall_mean", fit["overall_mean"], float(model["overall_mean"])),
        ("slope", fit["slope"], float(model["slope"])),
        ("intercept", fit["intercept"], float(model["intercept"])),
    ]
    for label, actual, expected in checks:
        if not math.isclose(actual, expected, rel_tol=1e-9, abs_tol=1e-9):
            raise SystemExit(
                f"dengue_model.json {label}={expected!r} does not match the "
                f"recomputed value {actual!r}. Retrain and republish the model."
            )


def load_rain(path: Path) -> dict:
    rows = json.loads(path.read_text(encoding="utf-8"))
    raw_keys = {normalize_name(row["state"]) for row in rows}
    return {"raw_keys": raw_keys, "rows": rows}


def load_dengue_districts(path: Path) -> dict[str, set[str]]:
    per_state: dict[str, set[str]] = defaultdict(set)
    with path.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        for raw in csv.DictReader(handle):
            if normalize_name(raw.get("Disease")) != "dengue":
                continue
            key = normalize_state(raw.get("state_ut"))
            district = normalize_district(raw.get("district"))
            if key and district:
                per_state[key].add(district)
    return per_state


def load_2026_rain_districts(path: Path) -> dict[str, set[str]]:
    per_state: dict[str, set[str]] = defaultdict(set)
    with path.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        for raw in csv.DictReader(handle):
            key = normalize_state(raw.get("State"))
            district = normalize_district(raw.get("District"))
            if key and district:
                per_state[key].add(district)
    return per_state


# --- Analysis ------------------------------------------------------------------


def build_runtime_rain(rain: dict) -> dict[str, dict[str, dict]]:
    """Mirror the backend's own rain key mapping for lookup checks."""

    runtime: dict[str, dict[str, dict]] = defaultdict(dict)
    for row in rain["rows"]:
        runtime[backend_rain_key(row["state"])][row["month"]] = row
    return runtime


def analyse_rain(model: dict, rain: dict) -> dict:
    model_state_by_key: dict[str, str] = {}
    for row in model["seasonal_table"]:
        model_state_by_key[normalize_state(row["state"])] = row["state"]

    runtime = build_runtime_rain(rain)

    raw_by_canonical: dict[str, set[str]] = defaultdict(set)
    available_districts: dict[str, int] = defaultdict(int)
    for row in rain["rows"]:
        key = normalize_state(row["state"])
        raw_by_canonical[key].add(normalize_name(row["state"]))
        available_districts[key] = max(
            available_districts[key], row.get("districts") or 0
        )

    duplicates = [
        {"state": display(key), "spellings": sorted(values)}
        for key, values in raw_by_canonical.items()
        if len(values) > 1
    ]

    missing: list[str] = []
    reduced: list[dict] = []
    for key, model_state in sorted(model_state_by_key.items()):
        runtime_rows = runtime.get(backend_rain_key(model_state), {})
        if not runtime_rows:
            missing.append(display(key))
            continue
        runtime_districts = max(
            (row.get("districts") or 0) for row in runtime_rows.values()
        )
        if available_districts.get(key, 0) > runtime_districts:
            reduced.append(
                {
                    "state": display(key),
                    "runtime_districts": runtime_districts,
                    "available_districts": available_districts[key],
                }
            )

    complete_by_month: dict[str, int] = defaultdict(int)
    total_by_month: dict[str, int] = defaultdict(int)
    for row in rain["rows"]:
        total_by_month[row["month"]] += 1
        if row.get("is_complete"):
            complete_by_month[row["month"]] += 1

    return {
        "runtime_missing_states": sorted(missing),
        "runtime_reduced_states": sorted(reduced, key=lambda item: item["state"]),
        "duplicate_spellings": sorted(duplicates, key=lambda item: item["state"]),
        "complete_by_month": {
            month: complete_by_month.get(month, 0) for month in sorted(total_by_month)
        },
        "total_by_month": {
            month: total_by_month[month] for month in sorted(total_by_month)
        },
        "raw_keys": sorted(rain["raw_keys"]),
    }


def analyse_dengue(
    rows: list[dict],
    model: dict,
    runtime_rain: dict[str, dict[str, dict]],
) -> dict:
    fit = fit_dengue(rows)
    assert_matches_model(fit, model)

    model_state_by_key: dict[str, str] = {}
    for row in model["seasonal_table"]:
        model_state_by_key[normalize_state(row["state"])] = row["state"]
    model_states = set(model_state_by_key)

    train_by_state: dict[str, list[dict]] = defaultdict(list)
    test_by_state: dict[str, list[dict]] = defaultdict(list)
    for row in fit["train"]:
        train_by_state[row["state"]].append(row)
    for row in fit["test"]:
        test_by_state[row["state"]].append(row)

    states: list[dict] = []
    for key in CANONICAL_STATES:
        train_rows = train_by_state.get(key, [])
        test_rows = test_by_state.get(key, [])
        support = Counter(row["month_num"] for row in train_rows)
        supported_months = sum(
            1 for count in support.values() if count >= MIN_YEARS_PER_MONTH
        )
        model_months = len(support)
        state_errors = fit["errors"](test_rows)

        if key in model_states:
            runtime_rows = runtime_rain.get(
                backend_rain_key(model_state_by_key[key]), {}
            )
            rain_months = len(runtime_rows)
            rain_complete = sum(
                1 for row in runtime_rows.values() if row.get("is_complete")
            )
        else:
            rain_months = 0
            rain_complete = 0

        if key not in model_states:
            tier = "D"
        elif (
            len(test_rows) >= VALIDATED_MIN_TEST_ROWS
            and state_errors["mae_log"] is not None
            and state_errors["mae_log"] <= VALIDATED_MAX_MAE_LOG
        ):
            tier = "A"
        elif (
            len(train_rows) >= SUPPORTED_MIN_TRAIN_ROWS
            and supported_months >= SUPPORTED_MIN_SUPPORTED_MONTHS
        ):
            tier = "B"
        else:
            tier = "C"

        states.append(
            {
                "state": key,
                "display": display(key),
                "tier": tier,
                "in_model": key in model_states,
                "train_rows": len(train_rows),
                "test_rows": len(test_rows),
                "modeled_months": model_months,
                "supported_months": supported_months,
                "median_support": (
                    statistics.median(support.values()) if support else None
                ),
                "test_mae_log": state_errors["mae_log"],
                "test_mae_cases": state_errors["mae_cases"],
                "rain_complete_months": rain_complete,
                "rain_months": rain_months,
            }
        )

    by_tier: dict[str, list[str]] = defaultdict(list)
    for state in states:
        by_tier[state["tier"]].append(state["display"])

    return {
        "train_rows": len(fit["train"]),
        "test_rows": len(fit["test"]),
        "seasonal_cells": len(fit["seasonal_mean"]),
        "possible_cells": len(model_states) * 12,
        "modeled_states": len(model_states),
        "states_total": len(CANONICAL_STATES),
        "overall_errors": fit["errors"](fit["test"]),
        "by_tier": {tier: sorted(values) for tier, values in by_tier.items()},
        "states": states,
    }


def analyse_cholera(model: dict) -> dict:
    by_state = {}
    for row in model["states"]:
        key = normalize_state(row["state"])
        by_state[key] = row

    states: list[dict] = []
    for key in CANONICAL_STATES:
        row = by_state.get(key)
        if row is None:
            tier = "D"
            status = "not_modeled"
            observed = 0
            supported_months = 0
        else:
            status = row.get("status", "unknown")
            observed = int(row.get("total_observed_state_months", 0))
            supported_months = sum(
                1
                for item in row.get("monthly_stats", [])
                if int(item.get("observations", 0)) >= MIN_YEARS_PER_MONTH
            )
            if status == "complete":
                tier = "A"
            elif status == "partial":
                tier = "B"
            else:
                tier = "C"
        states.append(
            {
                "state": key,
                "display": display(key),
                "tier": tier,
                "status": status,
                "observed_state_months": observed,
                "supported_months": supported_months,
            }
        )

    by_tier: dict[str, list[str]] = defaultdict(list)
    for state in states:
        by_tier[state["tier"]].append(state["display"])

    return {
        "states_total": len(CANONICAL_STATES),
        "modeled_states": len(by_state),
        "thresholds": model.get("thresholds", {}),
        "by_tier": {tier: sorted(values) for tier, values in by_tier.items()},
        "states": states,
    }


def analyse_districts(
    dengue: dict[str, set[str]], rain: dict[str, set[str]]
) -> dict:
    states: list[dict] = []
    total_dengue = total_rain = total_both = 0
    csv_rows: list[dict] = []

    for key in CANONICAL_STATES:
        dengue_set = dengue.get(key, set())
        rain_set = rain.get(key, set())
        both = dengue_set & rain_set
        total_dengue += len(dengue_set)
        total_rain += len(rain_set)
        total_both += len(both)
        states.append(
            {
                "state": key,
                "display": display(key),
                "dengue_districts": len(dengue_set),
                "rain_districts": len(rain_set),
                "both": len(both),
            }
        )
        for district in sorted(dengue_set | rain_set):
            csv_rows.append(
                {
                    "state": display(key),
                    "district": district,
                    "has_dengue_history": district in dengue_set,
                    "has_2026_rainfall": district in rain_set,
                    "has_both": district in both,
                }
            )

    return {
        "dengue_districts": total_dengue,
        "rain_districts": total_rain,
        "both": total_both,
        "predicted_districts": 0,
        "states": states,
        "csv_rows": csv_rows,
    }


def count_form_options() -> tuple[int | None, int | None]:
    """Count the sample state/district options in the organization form."""

    if not FORM_DISTRICTS.exists():
        return None, None
    text = FORM_DISTRICTS.read_text(encoding="utf-8")
    pattern = re.compile(
        r"(?:'([^']+)'|([A-Za-z][A-Za-z ]*?))\s*:\s*\[([^\]]*)\]"
    )
    states = 0
    districts = 0
    for match in pattern.finditer(text):
        array = match.group(3).strip()
        if not array:
            continue
        states += 1
        districts += len([item for item in array.split(",") if item.strip()])
    return (states or None), (districts or None)


# --- Rendering -----------------------------------------------------------------


def join_states(values: list[str]) -> str:
    return ", ".join(values) if values else "—"


def render_headline(report: dict) -> str:
    dengue = report["dengue"]
    cholera = report["cholera"]
    districts = report["districts"]
    tiers = dengue["by_tier"]
    cholera_tiers = cholera["by_tier"]
    form_states, form_districts = count_form_options()
    form_text = (
        f"**{form_states}** states and **{form_districts}** districts"
        if form_states is not None
        else "an unknown number of states and districts"
    )

    return "\n".join(
        [
            f"- **{dengue['states_total']}** states and union territories are in scope.",
            f"- **{dengue['modeled_states']}** are modeled for dengue; "
            f"**{len(tiers.get('D', []))}** are not.",
            f"- **{len(tiers.get('A', []))}** dengue states are validated (A), "
            f"**{len(tiers.get('B', []))}** are supported but unvalidated (B), and "
            f"**{len(tiers.get('C', []))}** are thin (C).",
            f"- Cholera has **{len(cholera_tiers.get('A', []))}** complete, "
            f"**{len(cholera_tiers.get('B', []))}** partial, "
            f"**{len(cholera_tiers.get('C', []))}** insufficient, and "
            f"**{len(cholera_tiers.get('D', []))}** unsupported states.",
            f"- **{districts['predicted_districts']}** districts are predicted. "
            f"**{districts['both']:,}** districts have both historical dengue "
            f"reports and 2026 rainfall.",
            f"- The organization form currently offers {form_text}.",
        ]
    )


def render_layer_table(report: dict) -> str:
    dengue = report["dengue"]
    cholera = report["cholera"]
    districts = report["districts"]
    form_states, form_districts = count_form_options()
    form_text = (
        f"{form_states} states, {form_districts} districts"
        if form_states is not None
        else "not parsed"
    )
    rows = [
        (
            "Organization form (`frontend/src/data/districts.ts`)",
            form_text,
        ),
        (
            "Dengue model (`dengue_model.json`)",
            f"{dengue['modeled_states']} state keys, "
            f"{dengue['seasonal_cells']} state-month cells",
        ),
        (
            "Cholera model (`cholera_model.json`)",
            f"{cholera['modeled_states']} states",
        ),
        ("District-level predictions", f"{districts['predicted_districts']} districts"),
    ]
    lines = ["| Layer | Current coverage |", "|---|---|"]
    lines.extend(f"| {label} | {value} |" for label, value in rows)
    return "\n".join(lines)


def render_rain_quality(report: dict) -> str:
    rain = report["rain"]
    complete = "; ".join(
        f"{month}: {count}/{rain['total_by_month'][month]}"
        for month, count in rain["complete_by_month"].items()
    )
    missing = join_states(rain["runtime_missing_states"])
    reduced = (
        ", ".join(
            f"{item['state']} ({item['runtime_districts']} of "
            f"{item['available_districts']})"
            for item in rain["runtime_reduced_states"]
        )
        or "—"
    )
    duplicates = (
        ", ".join(
            f"{item['state']} ({' / '.join(item['spellings'])})"
            for item in rain["duplicate_spellings"]
        )
        or "—"
    )
    lines = [
        "| Check | Result |",
        "|---|---|",
        f"| Complete raw state-months by month | {complete} |",
        f"| Model states with no runtime rainfall row | {missing} |",
        f"| Model states with fewer runtime districts than available | {reduced} |",
        f"| Duplicate rainfall spellings | {duplicates} |",
    ]
    return "\n".join(lines)


def render_dengue_tiers(report: dict) -> str:
    tiers = report["dengue"]["by_tier"]
    rules = {
        "A": f"≥{VALIDATED_MIN_TEST_ROWS} held-out rows and log-MAE ≤ {VALIDATED_MAX_MAE_LOG}",
        "B": f"≥{SUPPORTED_MIN_TRAIN_ROWS} training rows and ≥{SUPPORTED_MIN_SUPPORTED_MONTHS} months with ≥{MIN_YEARS_PER_MONTH} years",
        "C": "modeled, but below the B rule",
        "D": "absent from the model",
    }
    names = {
        "A": "A · Validated",
        "B": "B · Supported, unvalidated",
        "C": "C · Thin / fallback-heavy",
        "D": "D · Unsupported",
    }
    lines = ["| Tier | Rule | Count | States |", "|---|---|---:|---|"]
    for tier in "ABCD":
        values = tiers.get(tier, [])
        lines.append(
            f"| {names[tier]} | {rules[tier]} | {len(values)} | {join_states(values)} |"
        )
    return "\n".join(lines)


def fmt(value: float | None, digits: int = 2) -> str:
    if value is None:
        return "—"
    return f"{value:.{digits}f}"


def render_dengue_states(report: dict) -> str:
    lines = [
        "| State | Tier | Train rows | Modeled months | Months ≥2 yrs | Test rows | Test log-MAE | 2026 rain complete |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    order = {"A": 0, "B": 1, "C": 2, "D": 3}
    for state in sorted(
        report["dengue"]["states"], key=lambda item: (order[item["tier"]], item["display"])
    ):
        lines.append(
            "| {display} | {tier} | {train_rows} | {modeled_months} | "
            "{supported_months} | {test_rows} | {mae} | {rain} |".format(
                display=state["display"],
                tier=state["tier"],
                train_rows=state["train_rows"],
                modeled_months=state["modeled_months"],
                supported_months=state["supported_months"],
                test_rows=state["test_rows"],
                mae=fmt(state["test_mae_log"]),
                rain=(
                    f"{state['rain_complete_months']}/{state['rain_months']}"
                    if state["in_model"]
                    else "—"
                ),
            )
        )
    return "\n".join(lines)


def render_cholera_tiers(report: dict) -> str:
    tiers = report["cholera"]["by_tier"]
    names = {
        "A": "A · Complete",
        "B": "B · Partial",
        "C": "C · Insufficient history",
        "D": "D · Unsupported",
    }
    lines = ["| Tier | Count | States |", "|---|---:|---|"]
    for tier in "ABCD":
        values = tiers.get(tier, [])
        lines.append(f"| {names[tier]} | {len(values)} | {join_states(values)} |")
    return "\n".join(lines)


def render_cholera_states(report: dict) -> str:
    status_labels = {
        "complete": "complete",
        "partial": "partial",
        "insufficient_history": "insufficient",
        "not_modeled": "not modeled",
    }
    lines = [
        "| State | Tier | Artifact status | Observed state-months | Months with ≥2 yrs |",
        "|---|---|---|---:|---:|",
    ]
    order = {"A": 0, "B": 1, "C": 2, "D": 3}
    for state in sorted(
        report["cholera"]["states"],
        key=lambda item: (order[item["tier"]], item["display"]),
    ):
        lines.append(
            f"| {state['display']} | {state['tier']} | "
            f"{status_labels.get(state['status'], state['status'])} | "
            f"{state['observed_state_months']} | {state['supported_months']} |"
        )
    return "\n".join(lines)


def render_districts(report: dict) -> str:
    lines = [
        "| State | Historical dengue districts | 2026 rain districts | Districts with both |",
        "|---|---:|---:|---:|",
    ]
    for state in sorted(
        report["districts"]["states"], key=lambda item: item["display"]
    ):
        lines.append(
            f"| {state['display']} | {state['dengue_districts']} | "
            f"{state['rain_districts']} | {state['both']} |"
        )
    lines.append(
        f"| **Total** | **{report['districts']['dengue_districts']}** | "
        f"**{report['districts']['rain_districts']}** | "
        f"**{report['districts']['both']}** |"
    )
    return "\n".join(lines)


BLOCKS = {
    "headline": render_headline,
    "layer-table": render_layer_table,
    "dengue-tiers": render_dengue_tiers,
    "dengue-states-table": render_dengue_states,
    "rain-quality": render_rain_quality,
    "cholera-tiers": render_cholera_tiers,
    "cholera-states-table": render_cholera_states,
    "district-counts": render_districts,
}


def replace_generated_block(text: str, name: str, body: str) -> str:
    start = f"<!-- BEGIN GENERATED: {name} -->"
    end = f"<!-- END GENERATED: {name} -->"
    before, separator, rest = text.partition(start)
    if not separator:
        raise SystemExit(f"{README} is missing the '{name}' start marker")
    _, separator, after = rest.partition(end)
    if not separator:
        raise SystemExit(f"{README} is missing the '{name}' end marker")
    return f"{before}{start}\n{body.strip()}\n{end}{after}"


# --- Output --------------------------------------------------------------------


def build_report() -> dict:
    for path in (
        DENGUE_MONTHLY,
        DENGUE_MODEL,
        CHOLERA_MODEL,
        RAIN_LATEST,
        DENGUE_RAW,
        RAIN_2026,
    ):
        if not path.exists():
            raise SystemExit(f"missing required input: {path}")

    dengue_rows = load_dengue_rows(DENGUE_MONTHLY)
    dengue_model = json.loads(DENGUE_MODEL.read_text(encoding="utf-8"))
    cholera_model = json.loads(CHOLERA_MODEL.read_text(encoding="utf-8"))
    rain = load_rain(RAIN_LATEST)
    runtime_rain = build_runtime_rain(rain)

    dengue = analyse_dengue(dengue_rows, dengue_model, runtime_rain)
    cholera = analyse_cholera(cholera_model)
    districts = analyse_districts(
        load_dengue_districts(DENGUE_RAW),
        load_2026_rain_districts(RAIN_2026),
    )
    rain_quality = analyse_rain(dengue_model, rain)

    return {
        "thresholds": {
            "train_end_year": TRAIN_END_YEAR,
            "min_years_per_month": MIN_YEARS_PER_MONTH,
            "validated_min_test_rows": VALIDATED_MIN_TEST_ROWS,
            "validated_max_mae_log": VALIDATED_MAX_MAE_LOG,
            "supported_min_train_rows": SUPPORTED_MIN_TRAIN_ROWS,
            "supported_min_supported_months": SUPPORTED_MIN_SUPPORTED_MONTHS,
        },
        "dengue": dengue,
        "cholera": cholera,
        "districts": districts,
        "rain": rain_quality,
    }


def render_readme(report: dict) -> str:
    text = README.read_text(encoding="utf-8")
    for name, renderer in BLOCKS.items():
        text = replace_generated_block(text, name, renderer(report))
    return text


def render_report_json(report: dict) -> str:
    clean = dict(report)
    clean["districts"] = {
        key: value
        for key, value in report["districts"].items()
        if key != "csv_rows"
    }
    return json.dumps(clean, indent=2, sort_keys=True) + "\n"


def render_district_csv(rows: list[dict]) -> str:
    import io

    buffer = io.StringIO()
    fields = [
        "state",
        "district",
        "has_dengue_history",
        "has_2026_rainfall",
        "has_both",
    ]
    writer = csv.DictWriter(buffer, fieldnames=fields, lineterminator="\n")
    writer.writeheader()
    for row in rows:
        writer.writerow(
            {
                "state": row["state"],
                "district": row["district"],
                "has_dengue_history": str(row["has_dengue_history"]).lower(),
                "has_2026_rainfall": str(row["has_2026_rainfall"]).lower(),
                "has_both": str(row["has_both"]).lower(),
            }
        )
    return buffer.getvalue()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="verify the generated files are up to date without writing",
    )
    args = parser.parse_args()

    report = build_report()
    district_rows = report["districts"].pop("csv_rows")
    expected = {
        README: render_readme(report),
        REPORT_JSON: render_report_json(report),
        DISTRICT_CSV: render_district_csv(district_rows),
    }

    if args.check:
        stale = []
        for path, content in expected.items():
            if not path.exists():
                stale.append(f"{path.relative_to(ROOT)} (missing)")
            elif path.read_text(encoding="utf-8") != content:
                stale.append(f"{path.relative_to(ROOT)} (out of date)")
        if stale:
            print("Coverage report is stale:", file=sys.stderr)
            for item in stale:
                print(f"  - {item}", file=sys.stderr)
            print("Run: python dataProcessing/coverage_report.py", file=sys.stderr)
            return 1
        print("Coverage report is up to date.")
        return 0

    for path, content in expected.items():
        path.write_text(content, encoding="utf-8")
        print(f"Wrote {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
