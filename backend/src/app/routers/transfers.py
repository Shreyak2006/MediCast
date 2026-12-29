from fastapi import APIRouter, Depends, HTTPException

from ..db import get_connection
from ..dependencies import get_current_user
from ..schemas import SurplusOffer, TransferCreate, TransferRecord, TransfersOverview
from ..services import transfers as transfer_service

router = APIRouter(prefix="/api/transfers", tags=["transfers"])

_DOMAIN_ERRORS = (
    transfer_service.TransferNotFound,
    transfer_service.ForbiddenTransferAction,
    transfer_service.InvalidTransferTransition,
    transfer_service.InsufficientSurplus,
    transfer_service.MedicineMismatch,
    transfer_service.SameHospitalTransfer,
    transfer_service.NoShortfallForMedicine,
)


def _hospital_id(user: dict) -> int:
    hospital_id = user.get("hospital_id")
    if hospital_id is None:
        raise HTTPException(status_code=403, detail="An organization is required")
    return int(hospital_id)


def _handle_transfer_error(error: Exception) -> HTTPException:
    if isinstance(error, transfer_service.TransferNotFound):
        return HTTPException(status_code=404, detail=str(error))
    if isinstance(error, transfer_service.ForbiddenTransferAction):
        return HTTPException(status_code=403, detail=str(error))
    if isinstance(
        error,
        (
            transfer_service.InvalidTransferTransition,
            transfer_service.InsufficientSurplus,
            transfer_service.NoShortfallForMedicine,
        ),
    ):
        return HTTPException(status_code=409, detail=str(error))
    if isinstance(
        error,
        (transfer_service.MedicineMismatch, transfer_service.SameHospitalTransfer),
    ):
        return HTTPException(status_code=422, detail=str(error))
    raise error


@router.get("/surplus", response_model=list[SurplusOffer])
def read_available_surplus(user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        return transfer_service.list_available_surplus(connection, hospital_id)


@router.get("", response_model=TransfersOverview)
def read_transfers(user: dict = Depends(get_current_user)):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        return transfer_service.list_transfers(connection, hospital_id)


@router.post("", response_model=TransferRecord, status_code=201)
def create_transfer_request(
    payload: TransferCreate,
    user: dict = Depends(get_current_user),
):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        try:
            return transfer_service.create_transfer(
                connection,
                requester_hospital_id=hospital_id,
                user_id=int(user["id"]),
                from_hospital_id=payload.from_hospital_id,
                from_medicine_id=payload.from_medicine_id,
                to_medicine_id=payload.to_medicine_id,
                quantity=payload.quantity,
            )
        except _DOMAIN_ERRORS as error:
            raise _handle_transfer_error(error) from error


@router.post("/{transfer_id}/accept", response_model=TransferRecord)
def accept_transfer_request(
    transfer_id: int,
    user: dict = Depends(get_current_user),
):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        try:
            return transfer_service.accept_transfer(
                connection,
                transfer_id=transfer_id,
                hospital_id=hospital_id,
                user_id=int(user["id"]),
            )
        except _DOMAIN_ERRORS as error:
            raise _handle_transfer_error(error) from error


@router.post("/{transfer_id}/reject", response_model=TransferRecord)
def reject_transfer_request(
    transfer_id: int,
    user: dict = Depends(get_current_user),
):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        try:
            return transfer_service.reject_transfer(
                connection,
                transfer_id=transfer_id,
                hospital_id=hospital_id,
                user_id=int(user["id"]),
            )
        except _DOMAIN_ERRORS as error:
            raise _handle_transfer_error(error) from error


@router.post("/{transfer_id}/cancel", response_model=TransferRecord)
def cancel_transfer_request(
    transfer_id: int,
    user: dict = Depends(get_current_user),
):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        try:
            return transfer_service.cancel_transfer(
                connection,
                transfer_id=transfer_id,
                hospital_id=hospital_id,
                user_id=int(user["id"]),
            )
        except _DOMAIN_ERRORS as error:
            raise _handle_transfer_error(error) from error


@router.post("/{transfer_id}/dispatch", response_model=TransferRecord)
def dispatch_transfer_request(
    transfer_id: int,
    user: dict = Depends(get_current_user),
):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        try:
            return transfer_service.dispatch_transfer(
                connection,
                transfer_id=transfer_id,
                hospital_id=hospital_id,
                user_id=int(user["id"]),
            )
        except _DOMAIN_ERRORS as error:
            raise _handle_transfer_error(error) from error


@router.post("/{transfer_id}/receive", response_model=TransferRecord)
def receive_transfer_request(
    transfer_id: int,
    user: dict = Depends(get_current_user),
):
    hospital_id = _hospital_id(user)
    with get_connection() as connection:
        try:
            return transfer_service.receive_transfer(
                connection,
                transfer_id=transfer_id,
                hospital_id=hospital_id,
                user_id=int(user["id"]),
            )
        except _DOMAIN_ERRORS as error:
            raise _handle_transfer_error(error) from error
