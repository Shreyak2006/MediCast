import calendar
import json
import math
from datetime import date
from pathlib import Path

from .helpers.rain import get_rain_prev_departure, normalize_state as _normalize_state

MODEL_PATH = Path(__file__).resolve().parent.parent / "data" / "dengue_model.json"

with MODEL_PATH.open(encoding="utf-8") as model_file:
    _DENGUE_MODEL = json.load(model_file)

_SEASONAL = {
    (row["state"], int(row["month_num"])): float(row["mean_log_cases"])
    for row in _DENGUE_MODEL["seasonal_table"]
}
_MONTH_FALLBACK = {
    int(month_num): float(value)
    for month_num, value in _DENGUE_MODEL["month_fallback"].items()
}
_OVERALL_MEAN = float(_DENGUE_MODEL["overall_mean"])
_SLOPE = float(_DENGUE_MODEL["slope"])
_INTERCEPT = float(_DENGUE_MODEL["intercept"])
_CLIP_MIN, _CLIP_MAX = (float(bound) for bound in _DENGUE_MODEL["clip_bounds"])

MONTH_LABELS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
]

def normalize_state(state: str | None) -> str | None:
    return _normalize_state(state)


def baseline_log_cases(state: str | None, month: int) -> tuple[float, str]:
    state_key = normalize_state(state)
    if state_key is not None and (state_key, month) in _SEASONAL:
        return _SEASONAL[(state_key, month)], "state_month"
    if month in _MONTH_FALLBACK:
        return _MONTH_FALLBACK[month], "month_fallback"
    return _OVERALL_MEAN, "overall"


def predicted_cases_for_state_month(
    state: str | None,
    month: int,
    *,
    rain_prev_departure: float | None = None,
) -> tuple[float, bool]:
    baseline_log, _ = baseline_log_cases(state, month)
    requested_log = baseline_log
    adjustment_applied = rain_prev_departure is not None
    if adjustment_applied:
        clipped_departure = max(_CLIP_MIN, min(_CLIP_MAX, float(rain_prev_departure)))
        requested_log = baseline_log + _INTERCEPT + _SLOPE * clipped_departure
    return math.expm1(requested_log), adjustment_applied


def model_states() -> list[str]:
    return sorted({state for state, _ in _SEASONAL})


def dengue_expected_cases_for_horizon(
    *,
    state: str | None,
    month: int,
    days: int,
    rain_prev_departure: float | None = None,
    year: int | None = None,
) -> float:
    """Predicted dengue cases over a planning horizon.

    Uses the same state-month baseline + rainfall adjustment as the dengue model,
    then projects monthly cases across the horizon like cholera:
    predicted_monthly * days / days_in_selected_month.
    """
    selected_year = date.today().year if year is None else year
    departure = rain_prev_departure
    if departure is None and state:
        departure = get_rain_prev_departure(state, selected_year, month)
    predicted_monthly, _ = predicted_cases_for_state_month(
        state,
        month,
        rain_prev_departure=departure,
    )
    days_in_month = calendar.monthrange(selected_year, month)[1]
    return predicted_monthly * days / days_in_month


def predicted_dengue_cases(*, year: int, month: int) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    for state in model_states():
        rain_prev_departure = get_rain_prev_departure(state, year, month)
        predicted_cases, adjustment_applied = predicted_cases_for_state_month(
            state,
            month,
            rain_prev_departure=rain_prev_departure,
        )
        rows.append(
            {
                "state": state,
                "predicted_cases": predicted_cases,
                "adjustment_applied": adjustment_applied,
            }
        )
    return rows


def seasonality_for_state(state: str | None) -> list[float]:
    return [math.expm1(baseline_log_cases(state, month)[0]) for month in range(1, 13)]


def calculate_dengue(
    *,
    current_stock: int,
    yearly_sales: int,
    days: int,
    state: str | None,
    month: int,
    rain_prev_departure: float | None,
) -> dict:
    annual_mean = sum(seasonality_for_state(state)) / 12
    baseline_log, baseline_source = baseline_log_cases(state, month)
    requested_value, adjustment_applied = predicted_cases_for_state_month(
        state,
        month,
        rain_prev_departure=rain_prev_departure,
    )
    baseline_value = math.expm1(baseline_log)

    raw_seasonal_factor = requested_value / annual_mean
    capped = raw_seasonal_factor < 0.25 or raw_seasonal_factor > 4.0
    seasonal_factor = max(0.25, min(4.0, raw_seasonal_factor))

    daily_average = yearly_sales / 365
    expected_daily_use = daily_average * seasonal_factor
    target_stock = math.ceil(expected_daily_use * days)
    shortfall = max(0, target_stock - current_stock)
    status = "Order needed" if shortfall > 0 else "Stock sufficient"

    return {
        "daily_average": daily_average,
        "seasonal_factor": seasonal_factor,
        "expected_daily_use": expected_daily_use,
        "target_stock": target_stock,
        "shortfall": shortfall,
        "status": status,
        "baseline_source": baseline_source,
        "adjustment_applied": adjustment_applied,
        "capped": capped,
    }
