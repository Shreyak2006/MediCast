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
        inventory_repo.ensure_default_medicines(connection, hospital_id)
        inventory_repo.ensure_default_medicines(connection, other_hospital_id)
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


def test_defaults_are_created_once():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        inventory_repo.ensure_default_medicines(connection, hospital_id)
        items = inventory_repo.list_inventory(connection, hospital_id)

        assert [item["medicine"] for item in items] == [
            "Dengue medicines",
            "Cholera medicines",
        ]
        assert all(item["quantity"] == 0 for item in items)
        assert all(item["yearly_sales"] is None for item in items)


def test_add_update_remove_and_movements():
    with _fixture() as (connection, hospital_id, user_id, _other_id, _other_user):
        first = inventory_repo.add_stock(
            connection, hospital_id, "Dengue medicines", 10, 1200, user_id
        )
        assert first == {
            "medicine": "Dengue medicines",
            "quantity": 10,
            "yearly_sales": 1200,
        }

        second = inventory_repo.add_stock(
            connection, hospital_id, "Dengue medicines", 5, 9999, user_id
        )
        assert second["quantity"] == 15
        assert second["yearly_sales"] == 1200, "Existing yearly sales must be kept"

        third = inventory_repo.remove_stock(
            connection, hospital_id, "Dengue medicines", 3, user_id
        )
        assert third["quantity"] == 12

        updated = inventory_repo.set_yearly_sales(
            connection, hospital_id, "Dengue medicines", 2400
        )
        assert updated["yearly_sales"] == 2400

        medicine_id = _medicine_id(connection, hospital_id, "Dengue medicines")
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
            connection, hospital_id, "  dengue MEDICINES  ", 7, None, user_id
        )
        assert item["medicine"] == "Dengue medicines"
        assert item["quantity"] == 7

        fetched = inventory_repo.get_inventory_item(
            connection, hospital_id, " Dengue Medicines "
        )
        assert fetched == {
            "medicine": "Dengue medicines",
            "quantity": 7,
            "yearly_sales": None,
        }


def test_inventory_is_scoped_to_the_hospital():
    with _fixture() as (connection, hospital_id, user_id, other_id, other_user):
        inventory_repo.add_stock(
            connection, hospital_id, "Paracetamol", 4, None, user_id
        )
        inventory_repo.add_stock(
            connection, other_id, "Paracetamol", 9, None, other_user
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
        assert inventory_repo.get_inventory_item(
            connection, hospital_id, "Cholera medicines"
        )["quantity"] == 0


def test_remove_more_than_available_is_rejected():
    with _fixture() as (connection, hospital_id, user_id, _other_id, _other_user):
        inventory_repo.add_stock(
            connection, hospital_id, "Dengue medicines", 2, None, user_id
        )
        try:
            inventory_repo.remove_stock(
                connection, hospital_id, "Dengue medicines", 3, user_id
            )
        except inventory_repo.InsufficientStock:
            pass
        else:
            raise AssertionError("expected InsufficientStock")

        item = inventory_repo.get_inventory_item(
            connection, hospital_id, "Dengue medicines"
        )
        assert item["quantity"] == 2


def test_duplicate_create_is_rejected():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        try:
            inventory_repo.create_medicine(
                connection, hospital_id, "Dengue medicines"
            )
        except inventory_repo.DuplicateMedicine:
            pass
        else:
            raise AssertionError("expected DuplicateMedicine")


def test_custom_medicine_has_no_disease_mapping():
    with _fixture() as (connection, hospital_id, _user_id, _other_id, _other_user):
        created = inventory_repo.create_medicine(connection, hospital_id, "Paracetamol")
        assert created["quantity"] == 0
        assert created["yearly_sales"] is None

        row = connection.execute(
            "select disease_id from medicines where id = %s",
            (_medicine_id(connection, hospital_id, "Paracetamol"),),
        ).fetchone()
        assert row["disease_id"] is None

        for medicine, disease in (
            ("Dengue medicines", "dengue"),
            ("Cholera medicines", "cholera"),
        ):
            mapped = connection.execute(
                """
                select d.name
                from medicines m
                join diseases d on d.id = m.disease_id
                where m.id = %s
                """,
                (_medicine_id(connection, hospital_id, medicine),),
            ).fetchone()
            assert mapped["name"] == disease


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
