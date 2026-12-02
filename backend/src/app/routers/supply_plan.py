from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query

from .. import inventory_repo
from ..db import get_connection
from ..dependencies import get_current_user
from ..schemas import SupplyPlanResponse
from ..services.demand_plan import build_supply_plan

router = APIRouter(prefix="/api", tags=["supply-plan"])


@router.get("/supply-plan", response_model=SupplyPlanResponse)
def read_supply_plan(
    days: int = Query(default=30, ge=15, le=365),
    month: str | None = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    user: dict = Depends(get_current_user),
):
    hospital_id = user.get("hospital_id")
    if hospital_id is None:
        raise HTTPException(status_code=403, detail="An organization is required")

    with get_connection() as connection:
        hospital = connection.execute(
            "select state from hospitals where id = %s",
            (hospital_id,),
        ).fetchone()
        inventory = inventory_repo.list_inventory(connection, int(hospital_id))

    if month is None:
        selected_year = date.today().year
        selected_month = date.today().month
    else:
        selected_year = int(month[:4])
        selected_month = int(month[5:])

    return build_supply_plan(
        inventory=inventory,
        state=hospital["state"] if hospital else None,
        year=selected_year,
        month=selected_month,
        days=days,
    )
