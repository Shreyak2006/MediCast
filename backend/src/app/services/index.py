from datetime import date

from .cholera import calculate_cholera
from .dengue_data import calculate_dengue, dengue_expected_cases_for_horizon
from .supply_profiles import supply_breakdown


def calculate(
    *,
    medicine: str,
    current_stock: int,
    yearly_sales: int,
    days: int,
    state: str | None = None,
    month: int | None = None,
    rain_prev_departure: float | None = None,
) -> dict:
    selected_month = month if month is not None else date.today().month

    if medicine == "Dengue medicines":
        result = calculate_dengue(
            current_stock=current_stock,
            yearly_sales=yearly_sales,
            days=days,
            state=state,
            month=selected_month,
            rain_prev_departure=rain_prev_departure,
        )
        expected_cases = dengue_expected_cases_for_horizon(
            state=state,
            month=selected_month,
            days=days,
            rain_prev_departure=rain_prev_departure,
        )
        supplies = supply_breakdown("dengue", expected_cases)
        if supplies is not None:
            result["supplies"] = supplies
            result["forecast_cases"] = expected_cases
            result["horizon_days"] = days
        return result
    if medicine == "Cholera medicines":
        result = calculate_cholera(
            state=state,
            month=selected_month,
            medicine=medicine,
            current_stock=current_stock,
            days=days,
        )
        forecast_cases = result.get("forecast_cases")
        if forecast_cases is None and result.get("status") == "available":
            forecast_cases = result.get("predicted_cases")
        supplies = supply_breakdown("cholera", forecast_cases)
        if supplies is not None:
            result["supplies"] = supplies
        return result
    return {"status": "received"}
