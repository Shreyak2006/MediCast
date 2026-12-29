"""Build a per-disease supply plan from hospital inventory and demand rates.


A disease case consumes many items. Each row in ``medicine_demand_rates`` says
how many units of one medicine a case needs, and what share of cases the rate
applies to (for example severe cases only). The plan multiplies the forecast
case count by that rate and compares the result with the hospital's on-hand
quantity.

Missing inputs are never replaced with invented numbers:

- ``per_case = NULL`` yields ``needs_rate``;
- an unavailable forecast yields ``no_forecast``.
"""
import calendar
from datetime import date, timedelta

import math

from .cholera import cholera_expected_cases_for_horizon
from .dengue_data import dengue_expected_cases_for_horizon

TARGET_DAYS = 30

_DISEASE_ORDER = {"dengue": 0, "cholera": 1}


def month_segments(start: date, days: int) -> list[tuple[int, int, int]]:
    """Split [start, start + days) into a list of (year, month, days_in_that_segment).

    Each segment covers whole calendar months. The last segment may be shorter
    than a full month if the horizon doesn't end on a month boundary.
    """
    segments: list[tuple[int, int, int]] = []
    cur = start
    end = start + timedelta(days=days)
    while cur < end:
        year = cur.year
        month = cur.month
        days_in_month = calendar.monthrange(year, month)[1]
        seg_end = min(end, date(year, month, days_in_month) + timedelta(days=1))
        seg_days = (seg_end - cur).days
        segments.append((year, month, seg_days))
        cur = seg_end
    return segments


_STATUS_SEVERITY = {
    "available": 0,
    "month_not_observed": 1,
    "insufficient_history": 2,
    "no_data": 3,
    "no_model": 4,
}


def _forecast(
    disease: str,
    *,
    state: str | None,
    start_date: date,
    days: int,
) -> tuple[float | None, str, str | None]:
    segments = month_segments(start_date, days)
    total_cases = 0.0
    worst_status = "available"
    reason: str | None = None

    for seg_year, seg_month, seg_days in segments:
        if disease == "dengue":
            cases: float | None = float(
                dengue_expected_cases_for_horizon(
                    state=state,
                    month=seg_month,
                    days=seg_days,
                    year=seg_year,
                )
            )
            seg_status = "available"
            seg_reason = None
        elif disease == "cholera":
            cases, seg_status, seg_reason = cholera_expected_cases_for_horizon(
                state=state,
                month=seg_month,
                days=seg_days,
                year=seg_year,
            )
        else:
            cases, seg_status, seg_reason = (
                None,
                "no_model",
                f"No forecast model is available for {disease}",
            )

        # Combine statuses: the worst one wins (anything other than
        # "available" beats "available").
        if _STATUS_SEVERITY.get(seg_status, 99) > _STATUS_SEVERITY.get(worst_status, 99):
            worst_status = seg_status
        if seg_reason is not None and reason is None:
            reason = seg_reason

        if cases is not None:
            total_cases += cases

    # If any segment was not "available", the horizon forecast is unavailable;
    # never present a partial sum as a complete number.
    if worst_status != "available":
        return None, worst_status, reason

    return float(total_cases), "available", None


def _cover_status(days_of_cover: float | None, required: int | None) -> str:
    if required is None:
        return "needs_rate"
    if required <= 0:
        return "good"
    if days_of_cover is None:
        return "critical"
    if days_of_cover >= TARGET_DAYS:
        return "good"
    if days_of_cover >= 14:
        return "watch"
    return "critical"


def _days_of_cover(required: int | None, on_hand: int, days: int) -> float | None:
    if required is None or required <= 0 or days <= 0:
        return None
    daily_use = required / days
    if daily_use <= 0:
        return None
    return on_hand / daily_use


def build_supply_plan(
    *,
    inventory: list[dict],
    state: str | None,
    start_date: date | None = None,
    days: int,
) -> dict:
    if start_date is None:
        start_date = date.today()
    forecasts: dict[str, tuple[float | None, str, str | None]] = {}
    disease_items: dict[str, list[dict]] = {}
    medicine_totals: dict[str, dict] = {}

    for item in inventory:
        if not item.get("is_active", True):
            continue

        on_hand = int(item.get("quantity") or 0)
        unit = item.get("unit") or "units"
        yearly_sales = item.get("yearly_sales")

        rates = item.get("rates", [])
        total = medicine_totals.setdefault(
            item["medicine"],
            {
                "medicine": item["medicine"],
                "unit": unit,
                "on_hand": on_hand,
                "required": 0,
                "has_rated": False,
                "has_unrated": False,
                "has_no_forecast": False,
                "diseases": [],
                "yearly_sales": yearly_sales,
            },
        )
        if not rates:
            # Keep active medicines with no rates visible as a setup gap.
            total["has_unrated"] = True

        for rate in rates:
            disease = rate["disease"]
            if disease not in forecasts:
                forecasts[disease] = _forecast(
                    disease,
                    state=state,
                    start_date=start_date,
                    days=days,
                )

            expected_cases, forecast_status, reason = forecasts[disease]
            per_case = rate["per_case"]
            share = float(rate["applies_to_share"])

            required: int | None = None
            if per_case is not None and expected_cases is not None:
                required = math.ceil(float(expected_cases) * share * float(per_case))

            days_of_cover = _days_of_cover(required, on_hand, days)
            gap = max(0, required - on_hand) if required is not None else None

            if per_case is None:
                status = "needs_rate"
            elif expected_cases is None:
                status = "no_forecast"
            else:
                status = _cover_status(days_of_cover, required)

            disease_items.setdefault(disease, []).append(
                {
                    "medicine": item["medicine"],
                    "unit": unit,
                    "per_case": per_case,
                    "applies_to": rate["applies_to"],
                    "applies_to_share": share,
                    "required": required,
                    "on_hand": on_hand,
                    "gap": gap,
                    "days_of_cover": days_of_cover,
                    "status": status,
                    "note": rate.get("note"),
                }
            )

            if disease not in total["diseases"]:
                total["diseases"].append(disease)
            if per_case is None:
                total["has_unrated"] = True
            elif expected_cases is None:
                total["has_no_forecast"] = True
            else:
                total["has_rated"] = True
                total["required"] += int(required or 0)

    diseases = []
    for disease in sorted(
        disease_items,
        key=lambda name: (_DISEASE_ORDER.get(name, 99), name),
    ):
        expected_cases, forecast_status, reason = forecasts[disease]
        diseases.append(
            {
                "disease": disease,
                "expected_cases": expected_cases,
                "status": forecast_status,
                "reason": reason,
                "items": disease_items[disease],
            }
        )

    medicines = []
    for name in sorted(medicine_totals, key=lambda value: value.lower()):
        total = medicine_totals[name]
        yearly_sales = total["yearly_sales"]
        incomplete = total["has_unrated"] or total["has_no_forecast"]
        outbreak_required = total["required"]

        # Baseline: hospital's normal usage over the horizon.
        if yearly_sales is not None:
            baseline_units = math.ceil(yearly_sales / 365 * days)
            has_no_baseline = False
        else:
            baseline_units = None
            has_no_baseline = True

        # Combined required, preserving existing rules.
        if has_no_baseline:
            # yearly_sales is NULL → required from outbreak part only,
            # but existing rules still apply (withhold if any disease is
            # unrated or forecast‑less).
            required = outbreak_required if (not incomplete and total["has_rated"]) else None
        elif incomplete or not total["has_rated"]:
            # Existing rule: withhold combined required if any disease is
            # unrated or forecast‑less.
            required = None
        else:
            required = baseline_units + outbreak_required

        # Compare combined demand with the one shared stock quantity.
        gap = (
            None
            if required is None
            else max(0, required - total["on_hand"])
        )
        days_of_cover = _days_of_cover(required, total["on_hand"], days)

        if total["has_unrated"]:
            status = "needs_rate"
        elif total["has_no_forecast"]:
            status = "no_forecast"
        else:
            status = _cover_status(days_of_cover, required)

        medicines.append(
            {
                "medicine": name,
                "unit": total["unit"],
                "on_hand": total["on_hand"],
                "required": required,
                "gap": gap,
                "days_of_cover": days_of_cover,
                "status": status,
                "diseases": sorted(
                    total["diseases"],
                    key=lambda value: (_DISEASE_ORDER.get(value, 99), value),
                ),
                "has_unrated": total["has_unrated"],
                "has_no_forecast": total["has_no_forecast"],
                "baseline": baseline_units,
                "outbreak": outbreak_required if required is not None else None,
                "has_no_baseline": has_no_baseline,
            }
        )

    return {
        "year": start_date.year,
        "month": start_date.month,
        "days": days,
        "state": state,
        "diseases": diseases,
        "medicines": medicines,
    }
