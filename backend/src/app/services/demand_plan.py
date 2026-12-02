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

import math

from .cholera import cholera_expected_cases_for_horizon
from .dengue_data import dengue_expected_cases_for_horizon

TARGET_DAYS = 30

_DISEASE_ORDER = {"dengue": 0, "cholera": 1}


def _forecast(
    disease: str,
    *,
    state: str | None,
    year: int,
    month: int,
    days: int,
) -> tuple[float | None, str, str | None]:
    if disease == "dengue":
        cases = dengue_expected_cases_for_horizon(
            state=state,
            month=month,
            days=days,
            year=year,
        )
        return float(cases), "available", None

    if disease == "cholera":
        return cholera_expected_cases_for_horizon(
            state=state,
            month=month,
            days=days,
            year=year,
        )

    return None, "no_model", f"No forecast model is available for {disease}"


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
    year: int,
    month: int,
    days: int,
) -> dict:
    forecasts: dict[str, tuple[float | None, str, str | None]] = {}
    disease_items: dict[str, list[dict]] = {}
    medicine_totals: dict[str, dict] = {}

    for item in inventory:
        if not item.get("is_active", True):
            continue

        on_hand = int(item.get("quantity") or 0)
        unit = item.get("unit") or "units"

        for rate in item.get("rates", []):
            disease = rate["disease"]
            if disease not in forecasts:
                forecasts[disease] = _forecast(
                    disease,
                    state=state,
                    year=year,
                    month=month,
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
                },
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
        incomplete = total["has_unrated"] or total["has_no_forecast"]
        # Never present a partial sum as the full requirement. If one disease
        # using this medicine lacks a rate or forecast, the combined figure
        # cannot be compared safely with stock.
        required = (
            None if incomplete or not total["has_rated"] else total["required"]
        )
        # Compare combined demand with the one shared stock quantity. Summing
        # per-disease gaps would double-count the same on-hand units.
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
            }
        )

    return {
        "year": year,
        "month": month,
        "days": days,
        "state": state,
        "diseases": diseases,
        "medicines": medicines,
    }
