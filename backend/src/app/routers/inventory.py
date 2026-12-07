from fastapi import APIRouter, Depends, HTTPException

from .. import inventory_repo
from ..db import get_connection
from ..dependencies import get_current_user
from ..schemas import (
    DemandRateUpdate,
    YearlySalesUpdate,
    InventoryItem,
    InventoryUpdate,
    MedicineCreate,
)

router = APIRouter(prefix="/api", tags=["inventory"])


def _normalize_medicine_name(medicine: str) -> str:
    name = medicine.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Medicine is required")
    return name


def _normalize_unit(unit: str | None) -> str:
    return (unit or "").strip() or "units"


def _hospital_id(user: dict) -> int:
    hospital_id = user.get("hospital_id")
    if hospital_id is None:
        raise HTTPException(status_code=403, detail="An organization is required")
    return int(hospital_id)


@router.get("/inventory", response_model=list[InventoryItem])
def read_inventory(user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        return inventory_repo.list_inventory(connection, hospital_id)


@router.post("/medicines", response_model=InventoryItem, status_code=201)
def add_medicine(payload: MedicineCreate, user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)
    medicine = _normalize_medicine_name(payload.medicine)

    with get_connection() as connection:
        try:
            return inventory_repo.create_medicine(
                connection,
                hospital_id,
                medicine,
                _normalize_unit(payload.unit),
            )
        except inventory_repo.DuplicateMedicine:
            raise HTTPException(status_code=409, detail="Medicine already exists")


@router.post("/medicines/retire", response_model=InventoryItem)
def retire_medicine(payload: MedicineCreate, user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)
    medicine = _normalize_medicine_name(payload.medicine)

    with get_connection() as connection:
        try:
            return inventory_repo.retire_medicine(
                connection,
                hospital_id,
                medicine,
            )
        except inventory_repo.MedicineNotFound:
            raise HTTPException(status_code=404, detail="Medicine not found")


@router.post("/inventory", response_model=InventoryItem)
def add_inventory(update: InventoryUpdate, user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)
    medicine = _normalize_medicine_name(update.medicine)

    with get_connection() as connection:
        return inventory_repo.add_stock(
            connection,
            hospital_id,
            medicine,
            update.quantity,
            int(user["id"]),
            _normalize_unit(update.unit),
        )


@router.post("/inventory/remove", response_model=InventoryItem)
def remove_inventory(update: InventoryUpdate, user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)
    medicine = _normalize_medicine_name(update.medicine)

    with get_connection() as connection:
        try:
            return inventory_repo.remove_stock(
                connection,
                hospital_id,
                medicine,
                update.quantity,
                int(user["id"]),
            )
        except inventory_repo.MedicineNotFound:
            raise HTTPException(status_code=404, detail="Medicine not found")
        except inventory_repo.InsufficientStock:
            raise HTTPException(status_code=409, detail="Not enough stock to remove")


@router.put("/inventory/rates", response_model=InventoryItem)
def update_demand_rate(
    update: DemandRateUpdate,
    user: dict = Depends(get_current_user),
):
    hospital_id = _hospital_id(user)
    medicine = _normalize_medicine_name(update.medicine)
    disease = update.disease.strip().lower()
    if not disease:
        raise HTTPException(status_code=422, detail="Disease is required")

    with get_connection() as connection:
        try:
            item = inventory_repo.set_demand_rate(
                connection,
                hospital_id,
                medicine,
                disease,
                update.per_case,
                update.applies_to,
                update.applies_to_share,
            )
            if "yearly_sales" in update.model_fields_set:
                item = inventory_repo.set_yearly_sales(
                    connection,
                    hospital_id,
                    medicine,
                    update.yearly_sales,
                )
            return item
        except inventory_repo.MedicineNotFound:
            raise HTTPException(status_code=404, detail="Medicine not found")
        except inventory_repo.DiseaseNotFound:
            raise HTTPException(status_code=422, detail="Unknown disease")


@router.put("/inventory/yearly-sales", response_model=InventoryItem)
def set_yearly_sales(
    update: YearlySalesUpdate,
    user: dict = Depends(get_current_user),
):
    hospital_id = _hospital_id(user)
    medicine = _normalize_medicine_name(update.medicine)
    with get_connection() as connection:
        try:
            return inventory_repo.set_yearly_sales(
                connection,
                hospital_id,
                medicine,
                update.yearly_sales,
            )
        except inventory_repo.MedicineNotFound:
            raise HTTPException(status_code=404, detail="Medicine not found")
