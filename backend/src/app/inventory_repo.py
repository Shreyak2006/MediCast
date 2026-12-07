"""PostgreSQL-backed inventory helpers.

Every query is scoped to a single hospital. Routers open one connection per
request, so callers can combine reads, writes, and the stock-movement audit row
in the same transaction.

A medicine is a physical stock item. Its demand rates link that one item to one
or more diseases, so a shared item such as ORS keeps a single quantity while
serving both dengue and cholera.
"""

from psycopg import Connection, Cursor
from psycopg.errors import UniqueViolation
from psycopg.rows import DictRow

from .services.supply_catalog import CATALOG

_RATES_SELECT = """
select
    r.id as rate_id,
    r.per_case,
    r.applies_to,
    r.applies_to_share,
    r.note,
    d.name as disease
from medicine_demand_rates r
join diseases d on d.id = r.disease_id
where r.medicine_id = %s
  and r.is_active
order by d.name, r.id
"""


class MedicineNotFound(Exception):
    """Raised when the hospital has no medicine with the requested name."""


class DiseaseNotFound(Exception):
    """Raised when the requested disease does not exist."""


class DuplicateMedicine(Exception):
    """Raised when the hospital already has a medicine with the requested name."""


class InsufficientStock(Exception):
    """Raised when a removal would take stock below zero."""


def normalize_medicine_name(medicine: str) -> str:
    return medicine.strip()


def _required_row(cursor: Cursor[DictRow]) -> DictRow:
    """Return the single expected row, failing loudly if the query returned none."""
    row = cursor.fetchone()
    if row is None:
        raise RuntimeError("Expected a row from the database but got none")
    return row


def _rates(connection: Connection[DictRow], medicine_id: int) -> list[dict]:
    rows = connection.execute(_RATES_SELECT, (medicine_id,)).fetchall()
    return [
        {
            "disease": row["disease"],
            "per_case": (
                float(row["per_case"]) if row["per_case"] is not None else None
            ),
            "applies_to": row["applies_to"],
            "applies_to_share": float(row["applies_to_share"]),
            "note": row["note"],
        }
        for row in rows
    ]


def _item(connection: Connection[DictRow], row: DictRow) -> dict:
    yearly_sales = row.get("yearly_sales")
    return {
        "medicine": row["name"],
        "unit": row["unit"] or "units",
        "quantity": int(row["quantity"] or 0),
        "is_active": bool(row["is_active"]),
        "rates": _rates(connection, int(row["id"])),
        "yearly_sales": int(yearly_sales) if yearly_sales is not None else None,
    }


def _item_with_yearly_sales(connection: Connection[DictRow], row: DictRow) -> dict:
    return _item(connection, row)


def _select_medicine(
    connection: Connection[DictRow],
    hospital_id: int,
    medicine: str,
    *,
    for_update: bool = False,
) -> DictRow | None:
    lock = " for update" if for_update else ""
    return connection.execute(
        f"""
        select id, name, unit, quantity, is_active, yearly_sales
        from medicines
        where hospital_id = %s
          and lower(btrim(name)) = lower(btrim(%s))
        {lock}
        """,
        (hospital_id, medicine),
    ).fetchone()


def list_inventory(connection: Connection[DictRow], hospital_id: int) -> list[dict]:
    rows = connection.execute(
        """
        select id, name, unit, quantity, is_active, yearly_sales
        from medicines
        where hospital_id = %s
        order by
            is_active desc,
            lower(btrim(name)),
            id
        """,
        (hospital_id,),
    ).fetchall()
    return [_item_with_yearly_sales(connection, row) for row in rows]


def get_inventory_item(
    connection: Connection[DictRow], hospital_id: int, medicine: str
) -> dict | None:
    row = _select_medicine(connection, hospital_id, medicine)
    return _item(connection, row) if row is not None else None


def create_medicine(
    connection: Connection[DictRow],
    hospital_id: int,
    medicine: str,
    unit: str = "units",
) -> dict:
    name = normalize_medicine_name(medicine)
    try:
        # A failed INSERT aborts the whole transaction in PostgreSQL. Scope the
        # insert to a savepoint so a duplicate raises DuplicateMedicine without
        # leaving the caller's transaction unusable.
        with connection.transaction():
            row = _required_row(
                connection.execute(
                    """
                    insert into medicines (hospital_id, name, unit, quantity)
                    values (%s, %s, %s, 0)
                    returning id, name, unit, quantity, is_active, yearly_sales
                    """,
                    (hospital_id, name, unit.strip() or "units"),
                )
            )
    except UniqueViolation as error:
        raise DuplicateMedicine(name) from error

    return _item(connection, row)


def retire_medicine(
    connection: Connection[DictRow],
    hospital_id: int,
    medicine: str,
) -> dict:
    """Mark a medicine inactive while keeping its stock and history."""
    row = _select_medicine(connection, hospital_id, medicine, for_update=True)
    if row is None:
        raise MedicineNotFound(normalize_medicine_name(medicine))

    updated = _required_row(
        connection.execute(
            """
            update medicines
            set is_active = false
            where id = %s
            returning id, name, unit, quantity, is_active, yearly_sales
            """,
            (row["id"],),
        )
    )
    return _item(connection, updated)


def add_stock(
    connection: Connection[DictRow],
    hospital_id: int,
    medicine: str,
    quantity: int,
    user_id: int,
    unit: str = "units",
) -> dict:
    """Add stock, creating the medicine when it does not exist yet.

    The insert/update is a single UPSERT so concurrent receipts cannot overwrite
    each other. The movement row is written in the same transaction.
    """
    name = normalize_medicine_name(medicine)
    row = _required_row(
        connection.execute(
            """
            insert into medicines (hospital_id, name, unit, quantity)
            values (%s, %s, %s, %s)
            on conflict (hospital_id, lower(btrim(name))) do update
            set quantity = medicines.quantity + excluded.quantity
            returning id, name, unit, quantity, is_active, yearly_sales,
                      quantity - %s as old_quantity
            """,
            (hospital_id, name, unit.strip() or "units", quantity, quantity),
        )
    )

    _record_movement(
        connection,
        row["id"],
        user_id,
        int(row["old_quantity"]),
        int(row["quantity"]),
        "add",
    )
    return _item(connection, row)


def remove_stock(
    connection: Connection[DictRow],
    hospital_id: int,
    medicine: str,
    quantity: int,
    user_id: int,
) -> dict:
    name = normalize_medicine_name(medicine)
    row = _select_medicine(connection, hospital_id, name, for_update=True)
    if row is None:
        raise MedicineNotFound(name)

    old_quantity = int(row["quantity"] or 0)
    if quantity > old_quantity:
        raise InsufficientStock(name)

    updated = _required_row(
        connection.execute(
            """
            update medicines
            set quantity = %s
            where id = %s
            returning id, name, unit, quantity, is_active, yearly_sales
            """,
            (old_quantity - quantity, row["id"]),
        )
    )
    _record_movement(
        connection,
        row["id"],
        user_id,
        old_quantity,
        old_quantity - quantity,
        "remove",
    )
    return _item(connection, updated)


def set_demand_rate(
    connection: Connection[DictRow],
    hospital_id: int,
    medicine: str,
    disease: str,
    per_case: float | None,
    applies_to: str,
    applies_to_share: float,
) -> dict:
    row = _select_medicine(connection, hospital_id, medicine)
    if row is None:
        raise MedicineNotFound(normalize_medicine_name(medicine))

    disease_row = connection.execute(
        "select id from diseases where lower(name) = lower(%s)",
        (disease,),
    ).fetchone()
    if disease_row is None:
        raise DiseaseNotFound(disease)

    connection.execute(
        """
        insert into medicine_demand_rates
            (medicine_id, disease_id, per_case, applies_to, applies_to_share)
        values (%s, %s, %s, %s, %s)
        on conflict (medicine_id, disease_id) do update
        set per_case = excluded.per_case,
            applies_to = excluded.applies_to,
            applies_to_share = excluded.applies_to_share,
            is_active = true
        """,
        (
            row["id"],
            disease_row["id"],
            per_case,
            applies_to,
            applies_to_share,
        ),
    )
    return _item(connection, row)


def set_yearly_sales(
    connection: Connection[DictRow],
    hospital_id: int,
    medicine: str,
    yearly_sales: int | None,
) -> dict:
    """Set or clear yearly_sales for a medicine at this hospital.

    Available to any authenticated organization member. The medicine is looked
    up by normalized name within the caller's hospital. Sets yearly_sales to
    the given integer (>= 0) or clears it to NULL.
    """
    name = medicine.strip()
    row = _select_medicine(connection, hospital_id, name)
    if row is None:
        raise MedicineNotFound(name)

    updated = _required_row(
        connection.execute(
            """
            update medicines
            set yearly_sales = %s
            where id = %s
            returning id, name, unit, quantity, is_active, yearly_sales
            """,
            (yearly_sales, row["id"]),
        )
    )
    return _item_with_yearly_sales(connection, updated)


def ensure_default_inventory(connection: Connection[DictRow], hospital_id: int) -> None:
    """Seed the canonical medicine catalog and its rates for a hospital.

    Existing rows are left untouched: this is safe to call more than once and
    never overwrites stock, units, or an edited rate.
    """
    for disease in ("dengue", "cholera"):
        connection.execute(
            """
            insert into diseases (name)
            select %s
            where not exists (
                select 1 from diseases where lower(name) = %s
            )
            """,
            (disease, disease),
        )

    for entry in CATALOG:
        connection.execute(
            """
            insert into medicines (hospital_id, name, unit, quantity)
            select %s, %s, %s, 0
            where not exists (
                select 1
                from medicines
                where hospital_id = %s
                  and lower(btrim(name)) = lower(btrim(%s))
            )
            """,
            (hospital_id, entry["name"], entry["unit"], hospital_id, entry["name"]),
        )
        medicine_row = _select_medicine(connection, hospital_id, entry["name"])
        if medicine_row is None:
            continue

        for rate in entry["rates"]:
            connection.execute(
                """
                insert into medicine_demand_rates
                    (medicine_id, disease_id, per_case, applies_to,
                     applies_to_share, note)
                select %s, d.id, %s, %s, %s, %s
                from diseases d
                where lower(d.name) = %s
                on conflict (medicine_id, disease_id) do nothing
                """,
                (
                    medicine_row["id"],
                    rate["per_case"],
                    rate["applies_to"],
                    rate["applies_to_share"],
                    rate["note"],
                    rate["disease"],
                ),
            )


def _record_movement(
    connection: Connection[DictRow],
    medicine_id: int,
    user_id: int,
    old_quantity: int,
    new_quantity: int,
    reason: str,
) -> None:
    connection.execute(
        """
        insert into stock_movements
            (medicine_id, user_id, old_quantity, new_quantity, change, reason)
        values (%s, %s, %s, %s, %s, %s)
        """,
        (
            medicine_id,
            user_id,
            old_quantity,
            new_quantity,
            new_quantity - old_quantity,
            reason,
        ),
    )
