"""Tests for the PostgreSQL-backed inventory repository.

Runs without pytest: `python backend/tests/test_inventory_repo.py`.

The tests create a temporary hospital and user inside a transaction and roll
everything back, so they need a migrated database but leave no rows behind.
"""

import sys
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import psycopg
from psycopg.rows import dict_row

_REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(_REPO_ROOT / "backend" / "src"))

from app import inventory_repo  # noqa: E402
from app.config import settings  # noqa: E402
from app.services.supply_catalog import CATALOG  # noqa: E402

DEFAULT_NAMES = {entry["name"] for entry in CATALOG}
PARACETAMOL = "Paracetamol 500 mg tablets"


def _create_hospital(connection, label):
    hospital = connection.execute(
        """
        insert into hospitals (name, state, join_code, pincode, hospital_type)
        values (%s, %s, %s, '560001', 'government')
        returning id
        """,
        (f"Inventory test {label}", "Karnataka", f"T{uuid4().hex[:8].upper()}"),
    ).fetchone()
    user = connection.execute(
        """
        insert into users (hospital_id, name, email, password_hash, role)
        values (%s, %s, %s, 'test-hash', 'admin')
        returning id
        """,
        (
            hospital["id"],
            f"Inventory admin {label}",
            f"inventory-{uuid4().hex}@test.local",
        ),
    ).fetchone()
    return int(hospital["id"]), int(user["id"])


@contextmanager
def _fixture():
    connection = psycopg.connect(settings.database_url, row_factory=dict_row)
    try:
        hospital_id, user_id = _create_hospital(connection, "A")
        other_hospital_id, other_user_id = _create_hospital(connection, "B")
        inventory_repo.ensure_default_inventory(connection, hospital_id)
        inventory_repo.ensure_default_inventory(connection, other_hospital_id)
        yield (
            connection,
            hospital_id,
            user_id,
            other_hospital_id,
            other_user_id,
        )
    finally:
        connection.rollback()
        connection.close()


def _medicine_id(connection, hospital_id, medicine):
    row = connection.execute(
        """
        select id from medicines
        where hospital_id = %s
          and lower(btrim(name)) = lower(btrim(%s))
        """,
        (hospital_id, medicine),
    ).fetchone()
    return int(row["id"])


def _rates_by_disease(item):
    return {rate["disease"]: rate for rate in item["rates"]}


def test_defaults_are_created_once():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        inventory_repo.ensure_default_inventory(connection, hospital_id)
        items = inventory_repo.list_inventory(connection, hospital_id)

        assert {item["medicine"] for item in items} == DEFAULT_NAMES
        assert all(item["quantity"] == 0 for item in items)
        assert all(item["unit"] for item in items)
        assert all(item["is_active"] for item in items)
        assert all(item["rates"] for item in items)
        assert "Dengue medicines" not in {item["medicine"] for item in items}


def test_seeded_rates_can_be_edited_and_are_not_overwritten():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        ors = inventory_repo.get_inventory_item(connection, hospital_id, "ORS")
        rates = _rates_by_disease(ors)
        assert rates["cholera"]["per_case"] == 10
        assert rates["dengue"]["per_case"] is None

        inventory_repo.set_demand_rate(
            connection,
            hospital_id,
            "ORS",
            "dengue",
            2.5,
            "group_bc",
            0.25,
        )
        inventory_repo.ensure_default_inventory(connection, hospital_id)

        edited = _rates_by_disease(
            inventory_repo.get_inventory_item(connection, hospital_id, "ORS")
        )["dengue"]
        assert edited["per_case"] == 2.5
        assert edited["applies_to"] == "group_bc"
        assert edited["applies_to_share"] == 0.25


def test_add_update_remove_and_movements():
    with _fixture() as (connection, hospital_id, user_id, _other_id, _other_user):
        first = inventory_repo.add_stock(
            connection, hospital_id, PARACETAMOL, 10, user_id
        )
        assert first["medicine"] == PARACETAMOL
        assert first["quantity"] == 10
        assert first["unit"] == "tablets"
        assert first["is_active"] is True

        second = inventory_repo.add_stock(
            connection, hospital_id, PARACETAMOL, 5, user_id
        )
        assert second["quantity"] == 15
        assert second["unit"] == "tablets"

        third = inventory_repo.remove_stock(
            connection, hospital_id, PARACETAMOL, 3, user_id
        )
        assert third["quantity"] == 12

        medicine_id = _medicine_id(connection, hospital_id, PARACETAMOL)
        movements = connection.execute(
            """
            select old_quantity, new_quantity, change, reason
            from stock_movements
            where medicine_id = %s
            order by id
            """,
            (medicine_id,),
        ).fetchall()

        assert [(row["reason"], row["change"]) for row in movements] == [
            ("add", 10),
            ("add", 5),
            ("remove", -3),
        ]
        assert movements[-1]["old_quantity"] == 15
        assert movements[-1]["new_quantity"] == 12


def test_names_match_case_insensitively_and_trimmed():
    with _fixture() as (connection, hospital_id, user_id, _other_id, _other_user):
        item = inventory_repo.add_stock(
            connection, hospital_id, "  paracetamol 500 MG TABLETS  ", 7, user_id
        )
        assert item["medicine"] == PARACETAMOL
        assert item["quantity"] == 7
        assert item["unit"] == "tablets"

        fetched = inventory_repo.get_inventory_item(
            connection, hospital_id, " PARACETAMOL 500 mg tablets "
        )
        assert fetched["medicine"] == PARACETAMOL
        assert fetched["quantity"] == 7
        assert fetched["unit"] == "tablets"


def test_inventory_is_scoped_to_the_hospital():
    with _fixture() as (connection, hospital_id, user_id, other_id, other_user):
        inventory_repo.add_stock(
            connection, hospital_id, "Paracetamol", 4, user_id, "tablets"
        )
        inventory_repo.add_stock(
            connection, other_id, "Paracetamol", 9, other_user, "tablets"
        )

        first = {
            item["medicine"]: item["quantity"]
            for item in inventory_repo.list_inventory(connection, hospital_id)
        }
        second = {
            item["medicine"]: item["quantity"]
            for item in inventory_repo.list_inventory(connection, other_id)
        }

        assert first["Paracetamol"] == 4
        assert second["Paracetamol"] == 9
        assert (
            inventory_repo.get_inventory_item(connection, hospital_id, "ORS")[
                "quantity"
            ]
            == 0
        )


def test_remove_more_than_available_is_rejected():
    with _fixture() as (connection, hospital_id, user_id, _other_id, _other_user):
        inventory_repo.add_stock(connection, hospital_id, PARACETAMOL, 2, user_id)
        try:
            inventory_repo.remove_stock(
                connection, hospital_id, PARACETAMOL, 3, user_id
            )
        except inventory_repo.InsufficientStock:
            pass
        else:
            raise AssertionError("expected InsufficientStock")

        item = inventory_repo.get_inventory_item(
            connection, hospital_id, PARACETAMOL
        )
        assert item["quantity"] == 2


def test_duplicate_create_is_rejected():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        try:
            inventory_repo.create_medicine(connection, hospital_id, PARACETAMOL)
        except inventory_repo.DuplicateMedicine:
            pass
        else:
            raise AssertionError("expected DuplicateMedicine")


def test_custom_medicine_starts_without_rates():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        created = inventory_repo.create_medicine(
            connection, hospital_id, "Paracetamol", "tablets"
        )
        assert created["quantity"] == 0
        assert created["unit"] == "tablets"
        assert created["rates"] == []
        assert created["is_active"] is True


def test_custom_medicine_can_be_rated_for_a_disease():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        inventory_repo.create_medicine(connection, hospital_id, "Paracetamol", "tablets")
        updated = inventory_repo.set_demand_rate(
            connection,
            hospital_id,
            "Paracetamol",
            "dengue",
            12,
            "all",
            1,
        )
        rates = _rates_by_disease(updated)
        assert rates["dengue"]["per_case"] == 12

        try:
            inventory_repo.set_demand_rate(
                connection,
                hospital_id,
                "Paracetamol",
                "not-a-disease",
                1,
                "all",
                1,
            )
        except inventory_repo.DiseaseNotFound:
            pass
        else:
            raise AssertionError("expected DiseaseNotFound")


def test_yearly_sales_can_be_set_and_cleared():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        updated = inventory_repo.set_yearly_sales(
            connection, hospital_id, PARACETAMOL, 1200
        )
        assert updated["yearly_sales"] == 1200

        listed = {
            item["medicine"]: item
            for item in inventory_repo.list_inventory(connection, hospital_id)
        }
        assert listed[PARACETAMOL]["yearly_sales"] == 1200

        cleared = inventory_repo.set_yearly_sales(
            connection, hospital_id, PARACETAMOL, None
        )
        assert cleared["yearly_sales"] is None


def test_retire_medicine_keeps_it_listed_but_inactive():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        retired = inventory_repo.retire_medicine(
            connection, hospital_id, PARACETAMOL
        )
        assert retired["is_active"] is False
        assert retired["rates"]

        listed = {
            item["medicine"]: item
            for item in inventory_repo.list_inventory(connection, hospital_id)
        }
        assert listed[PARACETAMOL]["is_active"] is False

        try:
            inventory_repo.retire_medicine(connection, hospital_id, "Not tracked")
        except inventory_repo.MedicineNotFound:
            pass
        else:
            raise AssertionError("expected MedicineNotFound")


if __name__ == "__main__":
    failures = []
    for name in sorted(n for n in dir() if n.startswith("test_")):
        try:
            globals()[name]()
            print(f"PASS {name}")
        except Exception as exc:  # noqa: BLE001
            failures.append((name, exc))
            print(f"FAIL {name}: {exc!r}")
    total = len([n for n in dir() if n.startswith("test_")])
    print(f"TOTAL: {total}; FAILED: {len(failures)}")
    if failures:
        raise SystemExit(1)
