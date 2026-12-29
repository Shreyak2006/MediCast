"""Hospital-to-hospital stock transfer service.

All surplus checks and status transitions run inside the caller's PostgreSQL
transaction. Row locks (``FOR UPDATE``) on ``stock_transfers`` and
``medicines`` ensure stock cannot be double-promised across concurrent accepts,
and stock deductions/receipts are recorded in ``stock_movements`` using
``transfer_out`` and ``transfer_in``.
"""

from datetime import date
import re

from psycopg import Connection
from psycopg.rows import DictRow

from .. import inventory_repo
from .demand_plan import TARGET_DAYS, build_supply_plan

_SPACE_RE = re.compile(r"\s+")
_UNIT_SPACING_RE = re.compile(r"(\d)\s*(mg|mcg|ml|g|kg|iu|l)\b", re.IGNORECASE)


class TransferNotFound(Exception):
    """Raised when the transfer or target medicine record does not exist."""


class ForbiddenTransferAction(Exception):
    """Raised when a user tries to act on a transfer for another hospital."""


class InvalidTransferTransition(Exception):
    """Raised when a transfer status change is not valid from its current state."""


class InsufficientSurplus(Exception):
    """Raised when requested quantity exceeds available spare stock."""


class MedicineMismatch(Exception):
    """Raised when supplier and requester medicines do not match on name and unit."""


class SameHospitalTransfer(Exception):
    """Raised when a hospital attempts to request stock from itself."""


class NoShortfallForMedicine(Exception):
    """Raised when the requesting hospital has no 30-day shortfall for the item."""


def normalize_medicine_match_name(name: str) -> str:
    collapsed = _SPACE_RE.sub(" ", name.strip().lower())
    return _UNIT_SPACING_RE.sub(r"\1 \2", collapsed)


def normalize_medicine_unit(unit: str | None) -> str:
    return _SPACE_RE.sub(" ", (unit or "units").strip().lower())


def medicine_match_key(name: str, unit: str | None) -> tuple[str, str]:
    return (normalize_medicine_match_name(name), normalize_medicine_unit(unit))


def _hospital_30d_plan(connection: Connection[DictRow], hospital_id: int) -> dict:
    hospital = connection.execute(
        "select state from hospitals where id = %s",
        (hospital_id,),
    ).fetchone()
    inventory = inventory_repo.list_inventory(connection, hospital_id)
    return build_supply_plan(
        inventory=inventory,
        state=hospital["state"] if hospital else None,
        start_date=date.today(),
        days=TARGET_DAYS,
    )


def _compute_supplier_surplus(
    connection: Connection[DictRow],
    supplier_hospital_id: int,
    supplier_medicine_id: int,
    *,
    lock_medicine: bool,
) -> tuple[dict, int]:
    """Return (medicine_row, available_surplus) for a single supplier medicine."""
    lock = " for update" if lock_medicine else ""
    med_row = connection.execute(
        f"""
        select id, hospital_id, name, unit, quantity, is_active
        from medicines
        where id = %s
        {lock}
        """,
        (supplier_medicine_id,),
    ).fetchone()
    if med_row is None or int(med_row["hospital_id"]) != supplier_hospital_id or not med_row["is_active"]:
        raise TransferNotFound("Supplier medicine not found")

    plan = _hospital_30d_plan(connection, supplier_hospital_id)
    plan_entry = next(
        (item for item in plan["medicines"] if item["medicine"] == med_row["name"]),
        None,
    )
    if plan_entry is None or plan_entry["required"] is None:
        return dict(med_row), 0

    reserved_row = connection.execute(
        """
        select coalesce(sum(quantity), 0) as reserved
        from stock_transfers
        where from_medicine_id = %s
          and status = 'accepted'
        """,
        (supplier_medicine_id,),
    ).fetchone()
    reserved = int(reserved_row["reserved"]) if reserved_row else 0
    on_hand = int(med_row["quantity"] or 0)
    required = int(plan_entry["required"])
    available = max(0, on_hand - required - reserved)
    return dict(med_row), available


def list_available_surplus(
    connection: Connection[DictRow],
    hospital_id: int,
) -> list[dict]:
    """Return matching spare stock at other hospitals for this hospital's 30-day shortfalls."""
    requester_plan = _hospital_30d_plan(connection, hospital_id)
    shortfall_by_name = {
        item["medicine"]: int(item["gap"])
        for item in requester_plan["medicines"]
        if (item["gap"] or 0) > 0
    }
    if not shortfall_by_name:
        return []

    req_med_rows = connection.execute(
        """
        select id, name, unit
        from medicines
        where hospital_id = %s
          and is_active = true
        """,
        (hospital_id,),
    ).fetchall()

    needed_by_key: dict[tuple[str, str], dict] = {}
    for row in req_med_rows:
        shortfall = shortfall_by_name.get(row["name"])
        if not shortfall:
            continue
        key = medicine_match_key(row["name"], row["unit"])
        needed_by_key[key] = {
            "medicine_id": int(row["id"]),
            "medicine": row["name"],
            "unit": row["unit"] or "units",
            "shortfall": shortfall,
        }

    if not needed_by_key:
        return []

    candidate_rows = connection.execute(
        """
        select
            m.id as medicine_id,
            m.hospital_id,
            m.name as medicine_name,
            m.unit as medicine_unit,
            m.quantity,
            h.name as hospital_name,
            h.state as hospital_state,
            h.district as hospital_district
        from medicines m
        join hospitals h on h.id = m.hospital_id
        where m.hospital_id <> %s
          and m.is_active = true
          and m.quantity > 0
        order by h.name, lower(btrim(m.name)), m.id
        """,
        (hospital_id,),
    ).fetchall()

    candidates_by_hospital: dict[int, list[dict]] = {}
    for row in candidate_rows:
        key = medicine_match_key(row["medicine_name"], row["medicine_unit"])
        if key not in needed_by_key:
            continue
        candidates_by_hospital.setdefault(int(row["hospital_id"]), []).append(
            {**dict(row), "match_key": key}
        )

    if not candidates_by_hospital:
        return []

    reserved_rows = connection.execute(
        """
        select from_medicine_id, coalesce(sum(quantity), 0) as reserved
        from stock_transfers
        where status = 'accepted'
          and from_hospital_id = any(%s)
        group by from_medicine_id
        """,
        (list(candidates_by_hospital.keys()),),
    ).fetchall()
    reserved_by_med = {
        int(row["from_medicine_id"]): int(row["reserved"]) for row in reserved_rows
    }

    offers: list[dict] = []
    for supplier_id, med_list in candidates_by_hospital.items():
        supplier_plan = _hospital_30d_plan(connection, supplier_id)
        required_by_name = {
            item["medicine"]: item["required"]
            for item in supplier_plan["medicines"]
        }
        for candidate in med_list:
            required = required_by_name.get(candidate["medicine_name"])
            if required is None:
                continue
            reserved = reserved_by_med.get(int(candidate["medicine_id"]), 0)
            available = max(
                0,
                int(candidate["quantity"]) - int(required) - reserved,
            )
            if available <= 0:
                continue

            req_need = needed_by_key[candidate["match_key"]]
            offers.append(
                {
                    "supplier_hospital_id": supplier_id,
                    "supplier_hospital_name": candidate["hospital_name"],
                    "supplier_state": candidate["hospital_state"],
                    "supplier_district": candidate["hospital_district"],
                    "supplier_medicine_id": int(candidate["medicine_id"]),
                    "supplier_medicine": candidate["medicine_name"],
                    "supplier_unit": candidate["medicine_unit"] or "units",
                    "requester_medicine_id": req_need["medicine_id"],
                    "requester_medicine": req_need["medicine"],
                    "requester_unit": req_need["unit"],
                    "requester_shortfall": req_need["shortfall"],
                    "available_surplus": available,
                }
            )

    return offers


def _hydrate_transfer(row: DictRow) -> dict:
    return {
        "id": int(row["id"]),
        "from_hospital_id": int(row["from_hospital_id"]),
        "from_hospital_name": row["from_hospital_name"],
        "from_hospital_state": row["from_hospital_state"],
        "from_hospital_district": row["from_hospital_district"],
        "to_hospital_id": int(row["to_hospital_id"]),
        "to_hospital_name": row["to_hospital_name"],
        "to_hospital_state": row["to_hospital_state"],
        "to_hospital_district": row["to_hospital_district"],
        "from_medicine_id": int(row["from_medicine_id"]),
        "to_medicine_id": int(row["to_medicine_id"]),
        "medicine": row["medicine_name"],
        "unit": row["medicine_unit"] or "units",
        "quantity": int(row["quantity"]),
        "status": row["status"],
        "created_at": row["created_at"].isoformat(),
        "accepted_at": row["accepted_at"].isoformat() if row["accepted_at"] else None,
        "dispatched_at": row["dispatched_at"].isoformat() if row["dispatched_at"] else None,
        "received_at": row["received_at"].isoformat() if row["received_at"] else None,
        "rejected_at": row["rejected_at"].isoformat() if row["rejected_at"] else None,
        "cancelled_at": row["cancelled_at"].isoformat() if row["cancelled_at"] else None,
    }


_TRANSFER_SELECT = """
select
    t.id,
    t.from_hospital_id,
    fh.name as from_hospital_name,
    fh.state as from_hospital_state,
    fh.district as from_hospital_district,
    t.to_hospital_id,
    th.name as to_hospital_name,
    th.state as to_hospital_state,
    th.district as to_hospital_district,
    t.from_medicine_id,
    t.to_medicine_id,
    fm.name as medicine_name,
    fm.unit as medicine_unit,
    t.quantity,
    t.status,
    t.created_at,
    t.accepted_at,
    t.dispatched_at,
    t.received_at,
    t.rejected_at,
    t.cancelled_at
from stock_transfers t
join hospitals fh on fh.id = t.from_hospital_id
join hospitals th on th.id = t.to_hospital_id
join medicines fm on fm.id = t.from_medicine_id
"""


def _get_hydrated_transfer(connection: Connection[DictRow], transfer_id: int) -> dict:
    row = connection.execute(
        f"{_TRANSFER_SELECT} where t.id = %s",
        (transfer_id,),
    ).fetchone()
    if row is None:
        raise TransferNotFound(f"Transfer {transfer_id} not found")
    return _hydrate_transfer(row)


def list_transfers(connection: Connection[DictRow], hospital_id: int) -> dict:
    incoming_rows = connection.execute(
        f"""
        {_TRANSFER_SELECT}
        where t.from_hospital_id = %s
        order by t.created_at desc, t.id desc
        """,
        (hospital_id,),
    ).fetchall()
    outgoing_rows = connection.execute(
        f"""
        {_TRANSFER_SELECT}
        where t.to_hospital_id = %s
        order by t.created_at desc, t.id desc
        """,
        (hospital_id,),
    ).fetchall()
    return {
        "incoming": [_hydrate_transfer(row) for row in incoming_rows],
        "outgoing": [_hydrate_transfer(row) for row in outgoing_rows],
    }


def create_transfer(
    connection: Connection[DictRow],
    *,
    requester_hospital_id: int,
    user_id: int,
    from_hospital_id: int,
    from_medicine_id: int,
    to_medicine_id: int,
    quantity: int,
) -> dict:
    if from_hospital_id == requester_hospital_id:
        raise SameHospitalTransfer("Cannot request a transfer from your own hospital")

    to_med = connection.execute(
        """
        select id, hospital_id, name, unit, is_active
        from medicines
        where id = %s
        """,
        (to_medicine_id,),
    ).fetchone()
    if to_med is None:
        raise TransferNotFound("Target medicine not found")
    if int(to_med["hospital_id"]) != requester_hospital_id:
        raise ForbiddenTransferAction("You can only request stock for your own hospital")
    if not to_med["is_active"]:
        raise InvalidTransferTransition("Cannot request stock for a retired medicine")

    from_med, available = _compute_supplier_surplus(
        connection,
        from_hospital_id,
        from_medicine_id,
        lock_medicine=True,
    )

    if medicine_match_key(from_med["name"], from_med["unit"]) != medicine_match_key(
        to_med["name"], to_med["unit"]
    ):
        raise MedicineMismatch("Selected medicines do not match on name and unit")

    requester_plan = _hospital_30d_plan(connection, requester_hospital_id)
    req_entry = next(
        (item for item in requester_plan["medicines"] if item["medicine"] == to_med["name"]),
        None,
    )
    if req_entry is None or (req_entry["gap"] or 0) <= 0:
        raise NoShortfallForMedicine("Your hospital has no 30-day shortfall for this medicine")

    if quantity > available:
        raise InsufficientSurplus(
            f"Requested quantity ({quantity}) exceeds available surplus ({available})"
        )

    inserted = connection.execute(
        """
        insert into stock_transfers (
            from_hospital_id,
            to_hospital_id,
            from_medicine_id,
            to_medicine_id,
            quantity,
            status,
            requested_by_user_id
        )
        values (%s, %s, %s, %s, %s, 'requested', %s)
        returning id
        """,
        (
            from_hospital_id,
            requester_hospital_id,
            from_medicine_id,
            to_medicine_id,
            quantity,
            user_id,
        ),
    ).fetchone()
    if inserted is None:
        raise RuntimeError("Failed to create stock transfer")

    return _get_hydrated_transfer(connection, int(inserted["id"]))


def _lock_transfer(connection: Connection[DictRow], transfer_id: int) -> DictRow:
    row = connection.execute(
        """
        select id, from_hospital_id, to_hospital_id, from_medicine_id, to_medicine_id,
               quantity, status
        from stock_transfers
        where id = %s
        for update
        """,
        (transfer_id,),
    ).fetchone()
    if row is None:
        raise TransferNotFound(f"Transfer {transfer_id} not found")
    return row


def accept_transfer(
    connection: Connection[DictRow],
    *,
    transfer_id: int,
    hospital_id: int,
    user_id: int,
) -> dict:
    transfer = _lock_transfer(connection, transfer_id)
    if int(transfer["from_hospital_id"]) != hospital_id:
        raise ForbiddenTransferAction("Only the supplying hospital can accept this request")
    if transfer["status"] != "requested":
        raise InvalidTransferTransition(
            f"Cannot accept a transfer in '{transfer['status']}' status"
        )

    _med_row, available = _compute_supplier_surplus(
        connection,
        hospital_id,
        int(transfer["from_medicine_id"]),
        lock_medicine=True,
    )
    if int(transfer["quantity"]) > available:
        raise InsufficientSurplus(
            f"Requested quantity ({transfer['quantity']}) exceeds available surplus ({available})"
        )

    connection.execute(
        """
        update stock_transfers
        set status = 'accepted',
            accepted_by_user_id = %s,
            accepted_at = now()
        where id = %s
        """,
        (user_id, transfer_id),
    )
    return _get_hydrated_transfer(connection, transfer_id)


def reject_transfer(
    connection: Connection[DictRow],
    *,
    transfer_id: int,
    hospital_id: int,
    user_id: int,
) -> dict:
    transfer = _lock_transfer(connection, transfer_id)
    if int(transfer["from_hospital_id"]) != hospital_id:
        raise ForbiddenTransferAction("Only the supplying hospital can reject this request")
    if transfer["status"] != "requested":
        raise InvalidTransferTransition(
            f"Cannot reject a transfer in '{transfer['status']}' status"
        )

    connection.execute(
        """
        update stock_transfers
        set status = 'rejected',
            rejected_by_user_id = %s,
            rejected_at = now()
        where id = %s
        """,
        (user_id, transfer_id),
    )
    return _get_hydrated_transfer(connection, transfer_id)


def cancel_transfer(
    connection: Connection[DictRow],
    *,
    transfer_id: int,
    hospital_id: int,
    user_id: int,
) -> dict:
    transfer = _lock_transfer(connection, transfer_id)
    if int(transfer["to_hospital_id"]) != hospital_id:
        raise ForbiddenTransferAction("Only the requesting hospital can cancel this request")
    if transfer["status"] not in ("requested", "accepted"):
        raise InvalidTransferTransition(
            f"Cannot cancel a transfer in '{transfer['status']}' status"
        )

    connection.execute(
        """
        update stock_transfers
        set status = 'cancelled',
            cancelled_by_user_id = %s,
            cancelled_at = now()
        where id = %s
        """,
        (user_id, transfer_id),
    )
    return _get_hydrated_transfer(connection, transfer_id)


def dispatch_transfer(
    connection: Connection[DictRow],
    *,
    transfer_id: int,
    hospital_id: int,
    user_id: int,
) -> dict:
    transfer = _lock_transfer(connection, transfer_id)
    if int(transfer["from_hospital_id"]) != hospital_id:
        raise ForbiddenTransferAction("Only the supplying hospital can mark this dispatched")
    if transfer["status"] != "accepted":
        raise InvalidTransferTransition(
            f"Cannot dispatch a transfer in '{transfer['status']}' status"
        )

    med_row = connection.execute(
        """
        select id, quantity
        from medicines
        where id = %s and hospital_id = %s
        for update
        """,
        (transfer["from_medicine_id"], hospital_id),
    ).fetchone()
    if med_row is None:
        raise TransferNotFound("Supplier medicine not found")

    old_qty = int(med_row["quantity"] or 0)
    qty = int(transfer["quantity"])
    if qty > old_qty:
        raise InsufficientSurplus("Not enough on-hand stock to dispatch this transfer")

    new_qty = old_qty - qty
    connection.execute(
        "update medicines set quantity = %s where id = %s",
        (new_qty, med_row["id"]),
    )
    inventory_repo._record_movement(
        connection,
        int(med_row["id"]),
        user_id,
        old_qty,
        new_qty,
        "transfer_out",
    )
    connection.execute(
        """
        update stock_transfers
        set status = 'dispatched',
            dispatched_by_user_id = %s,
            dispatched_at = now()
        where id = %s
        """,
        (user_id, transfer_id),
    )
    return _get_hydrated_transfer(connection, transfer_id)


def receive_transfer(
    connection: Connection[DictRow],
    *,
    transfer_id: int,
    hospital_id: int,
    user_id: int,
) -> dict:
    transfer = _lock_transfer(connection, transfer_id)
    if int(transfer["to_hospital_id"]) != hospital_id:
        raise ForbiddenTransferAction("Only the requesting hospital can mark this received")
    if transfer["status"] != "dispatched":
        raise InvalidTransferTransition(
            f"Cannot mark received when transfer is in '{transfer['status']}' status"
        )

    med_row = connection.execute(
        """
        select id, quantity
        from medicines
        where id = %s and hospital_id = %s
        for update
        """,
        (transfer["to_medicine_id"], hospital_id),
    ).fetchone()
    if med_row is None:
        raise TransferNotFound("Receiver medicine not found")

    old_qty = int(med_row["quantity"] or 0)
    qty = int(transfer["quantity"])
    new_qty = old_qty + qty
    connection.execute(
        "update medicines set quantity = %s where id = %s",
        (new_qty, med_row["id"]),
    )
    inventory_repo._record_movement(
        connection,
        int(med_row["id"]),
        user_id,
        old_qty,
        new_qty,
        "transfer_in",
    )
    connection.execute(
        """
        update stock_transfers
        set status = 'received',
            received_by_user_id = %s,
            received_at = now()
        where id = %s
        """,
        (user_id, transfer_id),
    )
    return _get_hydrated_transfer(connection, transfer_id)
