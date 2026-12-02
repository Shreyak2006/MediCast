from datetime import date

from fastapi import APIRouter, Depends, HTTPException

from .. import inventory_repo
from ..db import get_connection
from ..dependencies import get_admin_user, get_current_user
from ..schemas import (
    InventoryCoverItem,
    InventoryItem,
    InventoryUpdate,
    InventoryYearlySalesUpdate,
    MedicineCreate,
)
from ..services.helpers.rain import get_rain_prev_departure
from ..services.index import calculate

router = APIRouter(prefix="/api", tags=["inventory"])


def _normalize_medicine_name(medicine: str) -> str:
    name = medicine.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Medicine is required")
    return name


def _hospital_id(user: dict) -> int:
    hospital_id = user.get("hospital_id")
    if hospital_id is None:
        raise HTTPException(status_code=403, detail="An organization is required")
    return int(hospital_id)


def _is_category(medicine: str, category: str) -> bool:
    return medicine.strip().lower() == category


def _is_dengue(medicine: str) -> bool:
    return _is_category(medicine, "dengue medicines")


def _is_cholera(medicine: str) -> bool:
    return _is_category(medicine, "cholera medicines")


def _resolve_rain_prev_departure(
    *,
    medicine: str,
    state: str | None,
    today: date,
    month: int,
    cache: dict[tuple[str, int, int], float | None],
) -> float | None:
    if not state or _is_cholera(medicine):
        return None
    key = (state, today.year, month)
    if key not in cache:
        cache[key] = get_rain_prev_departure(state, today.year, month)
    return cache[key]


@router.get("/inventory", response_model=list[InventoryItem])
def read_inventory(user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        return inventory_repo.list_inventory(connection, hospital_id)


@router.post("/medicines", response_model=InventoryItem, status_code=201)
def add_medicine(payload: MedicineCreate, admin: dict = Depends(get_admin_user)):
    medicine = _normalize_medicine_name(payload.medicine)

    with get_connection() as connection:
        try:
            return inventory_repo.create_medicine(
                connection,
                int(admin["hospital_id"]),
                medicine,
                payload.yearly_sales,
            )
        except inventory_repo.DuplicateMedicine:
            raise HTTPException(status_code=409, detail="Medicine already exists")


@router.post("/inventory", response_model=InventoryItem)
def add_inventory(update: InventoryUpdate, admin: dict = Depends(get_admin_user)):
    medicine = _normalize_medicine_name(update.medicine)

    with get_connection() as connection:
        return inventory_repo.add_stock(
            connection,
            int(admin["hospital_id"]),
            medicine,
            update.quantity,
            update.yearly_sales,
            int(admin["id"]),
        )


@router.patch("/inventory", response_model=InventoryItem)
def update_inventory_yearly_sales(
    update: InventoryYearlySalesUpdate,
    admin: dict = Depends(get_admin_user),
):
    medicine = _normalize_medicine_name(update.medicine)

    with get_connection() as connection:
        try:
            return inventory_repo.set_yearly_sales(
                connection,
                int(admin["hospital_id"]),
                medicine,
                update.yearly_sales,
            )
        except inventory_repo.MedicineNotFound:
            raise HTTPException(status_code=404, detail="Medicine not found")


@router.post("/inventory/remove", response_model=InventoryItem)
def remove_inventory(update: InventoryUpdate, admin: dict = Depends(get_admin_user)):
    medicine = _normalize_medicine_name(update.medicine)

    with get_connection() as connection:
        try:
            return inventory_repo.remove_stock(
                connection,
                int(admin["hospital_id"]),
                medicine,
                update.quantity,
                int(admin["id"]),
            )
        except inventory_repo.MedicineNotFound:
            raise HTTPException(status_code=404, detail="Medicine not found")
        except inventory_repo.InsufficientStock:
            raise HTTPException(status_code=409, detail="Not enough stock to remove")


@router.get(
    "/inventory/cover",
    response_model=list[InventoryCoverItem],
    response_model_exclude_none=True,
)
def read_inventory_cover(user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)

    with get_connection() as connection:
        hospital = connection.execute(
            "select state from hospitals where id = %s",
            (hospital_id,),
        ).fetchone()
        inventory = inventory_repo.list_inventory(connection, hospital_id)

    state = hospital["state"] if hospital else None
    today = date.today()
    month = today.month
    rain_cache: dict[tuple[str, int, int], float | None] = {}
    results: list[InventoryCoverItem] = []

    for item in inventory:
        medicine = item["medicine"]
        current_stock = int(item["quantity"] or 0)
        yearly_sales = item.get("yearly_sales")

        if _is_dengue(medicine) and yearly_sales is None:
            results.append(
                InventoryCoverItem(
                    name=medicine,
                    current_stock=current_stock,
                    target_stock=None,
                    shortfall=None,
                    expected_daily_use=None,
                    days_of_cover=None,
                    status="unknown",
                    reason="Add yearly sales to estimate",
                )
            )
            continue

        calculation = calculate(
            medicine=medicine,
            current_stock=current_stock,
            yearly_sales=int(yearly_sales or 0),
            days=30,
            state=state,
            month=month,
            rain_prev_departure=_resolve_rain_prev_departure(
                medicine=medicine,
                state=state,
                today=today,
                month=month,
                cache=rain_cache,
            ),
        )

        target_stock = calculation.get("target_stock")
        shortfall = calculation.get("shortfall")
        expected_daily_use = calculation.get("expected_daily_use")

        if _is_cholera(medicine):
            forecast_cases = calculation.get("forecast_cases")
            if forecast_cases is None:
                forecast_cases = calculation.get("predicted_cases")
            if forecast_cases is not None:
                from ..services.cholera import UNITS_PER_CASE

                expected_daily_use = (
                    float(forecast_cases) * UNITS_PER_CASE.get(medicine, 0) / 30
                )

        if expected_daily_use is None or target_stock is None or shortfall is None:
            results.append(
                InventoryCoverItem(
                    name=medicine,
                    current_stock=current_stock,
                    target_stock=target_stock,
                    shortfall=shortfall,
                    expected_daily_use=expected_daily_use,
                    days_of_cover=None,
                    status=calculation.get("status", "unknown"),
                    reason=calculation.get("fallback_reason"),
                )
            )
            continue

        days_of_cover = None
        if float(expected_daily_use) > 0:
            days_of_cover = current_stock / float(expected_daily_use)

        results.append(
            InventoryCoverItem(
                name=medicine,
                current_stock=current_stock,
                target_stock=int(target_stock),
                shortfall=int(shortfall),
                expected_daily_use=float(expected_daily_use),
                days_of_cover=days_of_cover,
                status=calculation.get("status", "unknown"),
                reason=calculation.get("fallback_reason"),
            )
        )

    return results
