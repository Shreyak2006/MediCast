from datetime import date

from fastapi import APIRouter, Depends, Query

from ..dependencies import get_current_user
from ..schemas import DengueSeasonalityPoint, DengueStateCase
from ..services.dengue_data import (
    MONTH_LABELS,
    predicted_dengue_cases,
    seasonality_for_state,
)

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


def _parse_month(month: str | None) -> tuple[int, int]:
    if month:
        year_text, month_text = month.split("-", 1)
        return int(year_text), int(month_text)
    today = date.today()
    return today.year, today.month


@router.get("/dengue-states", response_model=list[DengueStateCase])
def dengue_states(
    month: str | None = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    _user: dict = Depends(get_current_user),
):
    year, month_num = _parse_month(month)
    return predicted_dengue_cases(year=year, month=month_num)


@router.get("/dengue-seasonality", response_model=list[DengueSeasonalityPoint])
def dengue_seasonality(
    state: str | None = Query(default=None),
    _user: dict = Depends(get_current_user),
):
    values = seasonality_for_state(state)
    return [
        DengueSeasonalityPoint(month=i + 1, label=MONTH_LABELS[i], predicted_cases=values[i])
        for i in range(12)
    ]
