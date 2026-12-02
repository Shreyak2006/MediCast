"""PostgreSQL-backed inventory helpers.

Every query is scoped to a single hospital. Routers open one connection per
request, so callers can combine reads, writes, and the stock-movement audit row
in the same transaction.
"""

from psycopg import Connection
from psycopg.errors import UniqueViolation

DEFAULT_MEDICINES = ("Dengue medicines", "Cholera medicines")

_CATEGORY_DISEASES = {
    "dengue medicines": "dengue",
    "cholera medicines": "cholera",
}

_ITEM_COLUMNS = "id, name, quantity, yearly_sales"


class MedicineNotFound(Exception):
    """Raised when the hospital has no medicine with the requested name."""


class DuplicateMedicine(Exception):
    """Raised when the hospital already has a medicine with the requested name."""


class InsufficientStock(Exception):
    """Raised when a removal would take stock below zero."""


def normalize_medicine_name(medicine: str) -> str:
    return medicine.strip()


def disease_name_for(medicine: str) -> str | None:
    """Map the two tracked categories to their diseases; custom names are None."""
    return _CATEGORY_DISEASES.get(normalize_medicine_name(medicine).lower())


def _item(row: dict) -> dict:
    return {
        "medicine": row["name"],
        "quantity": int(row["quantity"] or 0),
        "yearly_sales": row["yearly_sales"],
    }


def _select_medicine(
    connection: Connection,
    hospital_id: int,
    medicine: str,
    *,
    for_update: bool = False,
) -> dict | None:
    lock = " for update" if for_update else ""
    return connection.execute(
        f"""
        select {_ITEM_COLUMNS}
        from medicines
        where hospital_id = %s
          and lower(btrim(name)) = lower(btrim(%s))
        {lock}
        """,
        (hospital_id, medicine),
    ).fetchone()


def list_inventory(connection: Connection, hospital_id: int) -> list[dict]:
    rows = connection.execute(
        f"""
        select {_ITEM_COLUMNS}
        from medicines
        where hospital_id = %s
        order by
            case lower(btrim(name))
                when 'dengue medicines' then 0
                when 'cholera medicines' then 1
                else 2
            end,
            lower(btrim(name)),
            id
        """,
        (hospital_id,),
    ).fetchall()
    return [_item(row) for row in rows]


def get_inventory_item(
    connection: Connection, hospital_id: int, medicine: str
) -> dict | None:
    row = _select_medicine(connection, hospital_id, medicine)
    return _item(row) if row is not None else None


def create_medicine(
    connection: Connection,
    hospital_id: int,
    medicine: str,
    yearly_sales: int | None = None,
) -> dict:
    name = normalize_medicine_name(medicine)
    try:
        row = connection.execute(
            """
            insert into medicines
                (hospital_id, name, disease_id, quantity, yearly_sales)
            values (
                %s, %s,
                (select id from diseases where lower(name) = %s),
                0, %s
            )
            returning id, name, quantity, yearly_sales
            """,
            (hospital_id, name, disease_name_for(name), yearly_sales),
        ).fetchone()
    except UniqueViolation as error:
        raise DuplicateMedicine(name) from error

    return _item(row)


def add_stock(
    connection: Connection,
    hospital_id: int,
    medicine: str,
    quantity: int,
    yearly_sales: int | None,
    user_id: int,
) -> dict:
    """Add stock, creating the medicine when it does not exist yet.

    The insert/update is a single UPSERT so concurrent receipts cannot overwrite
    each other. The movement row is written in the same transaction.
    """
    name = normalize_medicine_name(medicine)
    row = connection.execute(
        """
        insert into medicines
            (hospital_id, name, disease_id, quantity, yearly_sales)
        values (
            %s, %s,
            (select id from diseases where lower(name) = %s),
            %s, %s
        )
        on conflict (hospital_id, lower(btrim(name))) do update
        set quantity = medicines.quantity + excluded.quantity,
            yearly_sales = coalesce(medicines.yearly_sales, excluded.yearly_sales)
        returning id, name, quantity, yearly_sales, quantity - %s as old_quantity
        """,
        (
            hospital_id,
            name,
            disease_name_for(name),
            quantity,
            yearly_sales,
            quantity,
        ),
    ).fetchone()

    _record_movement(
        connection,
        row["id"],
        user_id,
        int(row["old_quantity"]),
        int(row["quantity"]),
        "add",
    )
    return _item(row)


def remove_stock(
    connection: Connection,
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

    updated = connection.execute(
        """
        update medicines
        set quantity = %s
        where id = %s
        returning id, name, quantity, yearly_sales
        """,
        (old_quantity - quantity, row["id"]),
    ).fetchone()
    _record_movement(
        connection,
        row["id"],
        user_id,
        old_quantity,
        old_quantity - quantity,
        "remove",
    )
    return _item(updated)


def set_yearly_sales(
    connection: Connection,
    hospital_id: int,
    medicine: str,
    yearly_sales: int,
) -> dict:
    row = connection.execute(
        """
        update medicines
        set yearly_sales = %s
        where hospital_id = %s
          and lower(btrim(name)) = lower(btrim(%s))
        returning id, name, quantity, yearly_sales
        """,
        (yearly_sales, hospital_id, medicine),
    ).fetchone()
    if row is None:
        raise MedicineNotFound(normalize_medicine_name(medicine))
    return _item(row)


def ensure_default_medicines(connection: Connection, hospital_id: int) -> None:
    """Create the two tracked category rows for a hospital when missing."""
    for medicine in DEFAULT_MEDICINES:
        connection.execute(
            """
            insert into medicines (hospital_id, name, disease_id, quantity)
            select %s, %s, d.id, 0
            from diseases d
            where lower(d.name) = %s
              and not exists (
                  select 1
                  from medicines m
                  where m.hospital_id = %s
                    and lower(btrim(m.name)) = lower(btrim(%s))
              )
            """,
            (
                hospital_id,
                medicine,
                disease_name_for(medicine),
                hospital_id,
                medicine,
            ),
        )


def _record_movement(
    connection: Connection,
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
