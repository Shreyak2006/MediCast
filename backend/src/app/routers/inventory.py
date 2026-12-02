from datetime import date

from fastapi import APIRouter, Depends, HTTPException

from ..db import get_connection
from ..dependencies import get_current_user
from ..schemas import InventoryCoverItem, InventoryItem, InventoryUpdate, MedicineCreate
from ..services.helpers.rain import get_rain_prev_departure
from ..services.index import calculate
from ..store import get_inventory_item, inventory_data

router = APIRouter(prefix="/api", tags=["inventory"])


def _normalize_medicine_name(medicine: str) -> str:
    name = medicine.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Medicine is required")
    return name


def _inventory_item(medicine: str) -> InventoryItem:
    item = get_inventory_item(medicine)
    if item is None:
        raise HTTPException(status_code=404, detail="Medicine not found")
    return InventoryItem(
        medicine=medicine,
        quantity=int(item["quantity"] or 0),
        yearly_sales=item.get("yearly_sales"),
    )


def _resolve_rain_prev_departure(
    *,
    medicine: str,
    state: str | None,
    today: date,
    month: int,
    cache: dict[tuple[str, int, int], float | None],
) -> float | None:
    if not state or medicine == "Cholera medicines":
        return None
    key = (state, today.year, month)
    if key not in cache:
        cache[key] = get_rain_prev_departure(state, today.year, month)
    return cache[key]

router = APIRouter(prefix="/api", tags=["inventory"])


@router.get("/inventory", response_model=list[InventoryItem])
def read_inventory():
    return [_inventory_item(medicine) for medicine in inventory_data]


@router.post("/medicines", response_model=InventoryItem, status_code=201)
def add_medicine(payload: MedicineCreate):
    medicine = _normalize_medicine_name(payload.medicine)

    if medicine in inventory_data:
        raise HTTPException(status_code=409, detail="Medicine already exists")

    inventory_data[medicine] = {"quantity": 0, "yearly_sales": payload.yearly_sales}
    return _inventory_item(medicine)


@router.post("/inventory", response_model=InventoryItem)
def add_inventory(update: InventoryUpdate):
    medicine = _normalize_medicine_name(update.medicine)

    item = get_inventory_item(medicine)
    if item is None:
        inventory_data[medicine] = {
            "quantity": update.quantity,
            "yearly_sales": update.yearly_sales,
        }
    else:
        item["quantity"] = int(item["quantity"] or 0) + update.quantity
        if update.yearly_sales is not None and item.get("yearly_sales") is None:
            item["yearly_sales"] = update.yearly_sales
    return _inventory_item(medicine)


@router.post("/inventory/remove", response_model=InventoryItem)
def remove_inventory(update: InventoryUpdate):
    medicine = _normalize_medicine_name(update.medicine)

    item = get_inventory_item(medicine)
    if item is None:
        raise HTTPException(status_code=404, detail="Medicine not found")

    current_quantity = int(item["quantity"] or 0)
    if update.quantity > current_quantity:
        raise HTTPException(status_code=409, detail="Not enough stock to remove")

    item["quantity"] = current_quantity - update.quantity
    return _inventory_item(medicine)


@router.get("/inventory/cover", response_model=list[InventoryCoverItem], response_model_exclude_none=True)
def read_inventory_cover(user: dict = Depends(get_current_user)):
    with get_connection() as connection:
        hospital = connection.execute(
            "select state from hospitals where id = %s",
            (user["hospital_id"],),
        ).fetchone()

    state = hospital["state"] if hospital else None
    today = date.today()
    month = today.month
    rain_cache: dict[tuple[str, int, int], float | None] = {}
    results: list[InventoryCoverItem] = []

    for medicine in inventory_data:
        item = get_inventory_item(medicine)
        current_stock = int(item["quantity"] or 0) if item else 0
        yearly_sales = item.get("yearly_sales") if item else None

        if medicine == "Dengue medicines" and yearly_sales is None:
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

        if medicine == "Cholera medicines":
            forecast_cases = calculation.get("forecast_cases")
            if forecast_cases is None:
                forecast_cases = calculation.get("predicted_cases")
            if forecast_cases is not None:
                from ..services.cholera import UNITS_PER_CASE

                expected_daily_use = float(forecast_cases) * UNITS_PER_CASE.get(medicine, 0) / 30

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
