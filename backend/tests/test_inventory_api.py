"""End-to-end inventory API tests against a temporary hospital.

Runs without pytest: `python backend/tests/test_inventory_api.py`.

The fixture creates hospitals, users, and sessions, calls the FastAPI app with
the TestClient, and deletes every test row in a finally block.
"""

import sys
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

_REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(_REPO_ROOT / "backend" / "src"))

from app import inventory_repo  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def _insert_hospital(connection, label):
    hospital = connection.execute(
        """
        insert into hospitals (name, state, join_code, pincode, hospital_type)
        values (%s, %s, %s, '560001', 'government')
        returning id
        """,
        (f"API test {label}", "Karnataka", f"T{uuid4().hex[:8].upper()}"),
    ).fetchone()
    users = {}
    for role in ("admin", "staff"):
        user = connection.execute(
            """
            insert into users (hospital_id, name, email, password_hash, role)
            values (%s, %s, %s, 'test-hash', %s)
            returning id
            """,
            (
                hospital["id"],
                f"API {role} {label}",
                f"api-{role}-{uuid4().hex}@test.local",
                role,
            ),
        ).fetchone()
        token = f"test-{uuid4().hex}"
        connection.execute(
            "insert into sessions (token, user_id) values (%s, %s)",
            (token, user["id"]),
        )
        users[role] = {"id": int(user["id"]), "token": token}
    inventory_repo.ensure_default_medicines(connection, hospital["id"])
    return int(hospital["id"]), users


@contextmanager
def _api_fixture():
    connection = psycopg.connect(settings.database_url, row_factory=dict_row)
    hospital_a, users_a = _insert_hospital(connection, "A")
    hospital_b, users_b = _insert_hospital(connection, "B")
    connection.commit()
    try:
        yield connection, hospital_a, users_a, hospital_b, users_b
    finally:
        for hospital_id in (hospital_a, hospital_b):
            connection.execute(
                """
                delete from stock_movements
                where medicine_id in (
                    select id from medicines where hospital_id = %s
                )
                """,
                (hospital_id,),
            )
            connection.execute(
                "delete from medicines where hospital_id = %s", (hospital_id,)
            )
            connection.execute(
                "delete from sessions where user_id in (select id from users where hospital_id = %s)",
                (hospital_id,),
            )
            connection.execute(
                "delete from users where hospital_id = %s", (hospital_id,)
            )
            connection.execute("delete from hospitals where id = %s", (hospital_id,))
        connection.commit()
        connection.close()


def _headers(token):
    return {"Authorization": f"Bearer {token}"}


def _items(response):
    assert response.status_code == 200, response.text
    return {item["medicine"]: item for item in response.json()}


def test_inventory_requires_authentication():
    response = client.get("/api/inventory")
    assert response.status_code == 401


def test_member_can_read_but_cannot_mutate():
    with _api_fixture() as (_c, _a, users_a, _b, _users_b):
        member = _headers(users_a["staff"]["token"])
        assert client.get("/api/inventory", headers=member).status_code == 200
        response = client.post(
            "/api/inventory",
            headers=member,
            json={"medicine": "Dengue medicines", "quantity": 1},
        )
        assert response.status_code == 403


def test_admin_stock_and_yearly_sales_flow():
    with _api_fixture() as (connection, hospital_a, users_a, _b, _users_b):
        admin = _headers(users_a["admin"]["token"])

        added = client.post(
            "/api/inventory",
            headers=admin,
            json={"medicine": "Dengue medicines", "quantity": 5, "yearly_sales": 1200},
        )
        assert added.status_code == 200, added.text
        assert added.json()["quantity"] == 5

        patched = client.patch(
            "/api/inventory",
            headers=admin,
            json={"medicine": "Dengue medicines", "yearly_sales": 2400},
        )
        assert patched.status_code == 200, patched.text
        assert patched.json()["yearly_sales"] == 2400

        removed = client.post(
            "/api/inventory/remove",
            headers=admin,
            json={"medicine": "Dengue medicines", "quantity": 2},
        )
        assert removed.status_code == 200, removed.text
        assert removed.json()["quantity"] == 3

        items = _items(client.get("/api/inventory", headers=admin))
        assert items["Dengue medicines"]["quantity"] == 3
        assert items["Dengue medicines"]["yearly_sales"] == 2400

        cover = client.get("/api/inventory/cover", headers=admin)
        assert cover.status_code == 200, cover.text
        cover_names = {item["name"] for item in cover.json()}
        assert {"Dengue medicines", "Cholera medicines"} <= cover_names

        medicine_id = connection.execute(
            """
            select id from medicines
            where hospital_id = %s and lower(btrim(name)) = 'dengue medicines'
            """,
            (hospital_a,),
        ).fetchone()["id"]
        movements = connection.execute(
            """
            select reason, change from stock_movements
            where medicine_id = %s order by id
            """,
            (medicine_id,),
        ).fetchall()
        assert [(row["reason"], row["change"]) for row in movements] == [
            ("add", 5),
            ("remove", -2),
        ]


def test_conflicts_and_unknown_medicines():
    with _api_fixture() as (_c, _a, users_a, _b, _users_b):
        admin = _headers(users_a["admin"]["token"])

        too_much = client.post(
            "/api/inventory/remove",
            headers=admin,
            json={"medicine": "Dengue medicines", "quantity": 99},
        )
        assert too_much.status_code == 409

        unknown_patch = client.patch(
            "/api/inventory",
            headers=admin,
            json={"medicine": "Not tracked", "yearly_sales": 10},
        )
        assert unknown_patch.status_code == 404

        duplicate = client.post(
            "/api/medicines",
            headers=admin,
            json={"medicine": "Dengue medicines"},
        )
        assert duplicate.status_code == 409


def test_inventory_is_isolated_between_hospitals():
    with _api_fixture() as (_c, _a, users_a, _b, users_b):
        admin_a = _headers(users_a["admin"]["token"])
        admin_b = _headers(users_b["admin"]["token"])

        created = client.post(
            "/api/inventory",
            headers=admin_a,
            json={"medicine": "Paracetamol", "quantity": 4},
        )
        assert created.status_code == 200, created.text

        items_a = _items(client.get("/api/inventory", headers=admin_a))
        items_b = _items(client.get("/api/inventory", headers=admin_b))
        assert items_a["Paracetamol"]["quantity"] == 4
        assert "Paracetamol" not in items_b


def test_new_organization_gets_default_medicines():
    email = f"org-{uuid4().hex}@example.com"
    connection = psycopg.connect(settings.database_url, row_factory=dict_row)
    hospital_id = None
    token = None
    try:
        signup = client.post(
            "/api/auth/signup",
            json={"name": "Org seed test", "email": email, "password": "test-password"},
        )
        assert signup.status_code == 201, signup.text
        token = signup.json()["token"]

        created = client.post(
            "/api/organizations",
            headers=_headers(token),
            json={
                "name": "Org seed test hospital",
                "state": "Karnataka",
                "district": "Bengaluru",
                "pincode": "560001",
                "hospital_type": "government",
            },
        )
        assert created.status_code == 201, created.text
        hospital_id = int(created.json()["id"])

        items = _items(client.get("/api/inventory", headers=_headers(token)))
        assert set(items) == {"Dengue medicines", "Cholera medicines"}
        assert all(item["quantity"] == 0 for item in items.values())
    finally:
        if token is not None:
            connection.execute("delete from sessions where token = %s", (token,))
        if hospital_id is not None:
            connection.execute(
                """
                delete from stock_movements
                where medicine_id in (
                    select id from medicines where hospital_id = %s
                )
                """,
                (hospital_id,),
            )
            connection.execute(
                "delete from medicines where hospital_id = %s", (hospital_id,)
            )
            connection.execute(
                "delete from users where hospital_id = %s", (hospital_id,)
            )
            connection.execute("delete from hospitals where id = %s", (hospital_id,))
        else:
            connection.execute("delete from sessions where user_id in (select id from users where email = %s)", (email,))
            connection.execute("delete from users where email = %s", (email,))
        connection.commit()
        connection.close()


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
