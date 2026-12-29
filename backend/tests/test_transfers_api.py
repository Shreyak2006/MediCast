"""End-to-end hospital-to-hospital stock transfer API tests.

Runs without pytest: `python backend/tests/test_transfers_api.py`.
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

PARACETAMOL = "Paracetamol 500 mg tablets"


def _insert_hospital(connection, label: str):
    hospital = connection.execute(
        """
        insert into hospitals (name, state, district, join_code, pincode, hospital_type)
        values (%s, %s, %s, %s, '560001', 'government')
        returning id
        """,
        (
            f"Transfer test {label}",
            "Karnataka",
            "Bengaluru",
            f"T{uuid4().hex[:8].upper()}",
        ),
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
                f"Transfer {role} {label}",
                f"transfer-{role}-{uuid4().hex}@test.local",
                role,
            ),
        ).fetchone()
        token = f"test-{uuid4().hex}"
        connection.execute(
            "insert into sessions (token, user_id) values (%s, %s)",
            (token, user["id"]),
        )
        users[role] = {"id": int(user["id"]), "token": token}
    inventory_repo.ensure_default_inventory(connection, hospital["id"])
    return int(hospital["id"]), users


def _cleanup_hospital(connection, hospital_id: int) -> None:
    connection.execute(
        """
        delete from stock_transfers
        where from_hospital_id = %s or to_hospital_id = %s
        """,
        (hospital_id, hospital_id),
    )
    connection.execute(
        """
        delete from stock_movements
        where medicine_id in (
            select id from medicines where hospital_id = %s
        )
        """,
        (hospital_id,),
    )
    connection.execute("delete from medicines where hospital_id = %s", (hospital_id,))
    connection.execute(
        "delete from sessions where user_id in (select id from users where hospital_id = %s)",
        (hospital_id,),
    )
    connection.execute("delete from users where hospital_id = %s", (hospital_id,))
    connection.execute("delete from hospitals where id = %s", (hospital_id,))


@contextmanager
def _transfer_fixture():
    connection = psycopg.connect(settings.database_url, row_factory=dict_row)
    hospital_a, users_a = _insert_hospital(connection, "A")
    hospital_b, users_b = _insert_hospital(connection, "B")
    hospital_c, users_c = _insert_hospital(connection, "C")
    connection.commit()
    try:
        yield (
            connection,
            (hospital_a, users_a),
            (hospital_b, users_b),
            (hospital_c, users_c),
        )
    finally:
        for hid in (hospital_a, hospital_b, hospital_c):
            _cleanup_hospital(connection, hid)
        connection.commit()
        connection.close()


def _headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _medicine_id(connection, hospital_id: int, name: str) -> int:
    row = connection.execute(
        """
        select id from medicines
        where hospital_id = %s and lower(btrim(name)) = lower(btrim(%s))
        """,
        (hospital_id, name),
    ).fetchone()
    assert row is not None, f"Missing medicine {name} for hospital {hospital_id}"
    return int(row["id"])


def _paracetamol_required(headers: dict[str, str]) -> int:
    plan = client.get("/api/supply-plan?days=30", headers=headers)
    assert plan.status_code == 200, plan.text
    for item in plan.json()["medicines"]:
        if item["medicine"] == PARACETAMOL:
            return int(item["required"])
    raise AssertionError("Paracetamol missing from supply plan")


def test_transfers_require_auth_and_organization():
    assert client.get("/api/transfers/surplus").status_code == 401
    assert client.get("/api/transfers").status_code == 401
    assert (
        client.post(
            "/api/transfers",
            json={
                "from_hospital_id": 1,
                "from_medicine_id": 1,
                "to_medicine_id": 2,
                "quantity": 1,
            },
        ).status_code
        == 401
    )

    connection = psycopg.connect(settings.database_url, row_factory=dict_row)
    email = f"noorg-{uuid4().hex}@test.local"
    token = f"test-{uuid4().hex}"
    user_id = None
    try:
        row = connection.execute(
            """
            insert into users (hospital_id, name, email, password_hash, role)
            values (null, 'No Org', %s, 'test-hash', 'staff')
            returning id
            """,
            (email,),
        ).fetchone()
        user_id = int(row["id"])
        connection.execute(
            "insert into sessions (token, user_id) values (%s, %s)",
            (token, user_id),
        )
        connection.commit()

        assert client.get("/api/transfers/surplus", headers=_headers(token)).status_code == 403
        assert client.get("/api/transfers", headers=_headers(token)).status_code == 403
    finally:
        connection.execute("delete from sessions where token = %s", (token,))
        if user_id is not None:
            connection.execute("delete from users where id = %s", (user_id,))
        connection.commit()
        connection.close()


def test_medicine_matching_respects_strength_and_unit():
    with _transfer_fixture() as (connection, (hid_a, users_a), (hid_b, users_b), _c):
        req_headers = _headers(users_a["staff"]["token"])
        sup_headers = _headers(users_b["staff"]["token"])

        # Hospital A has a shortfall on custom "Amoxicillin 500mg capsules" (no space before mg)
        # and on catalog Paracetamol 500 mg tablets (already seeded with dengue rate).
        assert (
            client.post(
                "/api/medicines",
                headers=req_headers,
                json={"medicine": "Amoxicillin 500mg capsules", "unit": "capsules"},
            ).status_code
            == 201
        )
        assert (
            client.put(
                "/api/inventory/rates",
                headers=req_headers,
                json={
                    "medicine": "Amoxicillin 500mg capsules",
                    "disease": "dengue",
                    "per_case": 1,
                    "applies_to": "all",
                    "applies_to_share": 1.0,
                },
            ).status_code
            == 200
        )

        # Hospital B has matching "Amoxicillin 500 mg capsules" (with space),
        # plus non-matching variants: 650 mg, no strength, and mismatched unit.
        for med_name, unit, qty in [
            ("Amoxicillin 500 mg capsules", "capsules", 5000),
            ("Amoxicillin 650 mg capsules", "capsules", 5000),
            ("Amoxicillin capsules", "capsules", 5000),
            ("Paracetamol 650 mg tablets", "tablets", 5000),
            ("Paracetamol tablets", "tablets", 5000),
            ("Paracetamol 500 mg boxes", "tablets", 5000),
        ]:
            assert (
                client.post(
                    "/api/inventory",
                    headers=sup_headers,
                    json={"medicine": med_name, "quantity": qty, "unit": unit},
                ).status_code
                == 200
            )
            assert (
                client.put(
                    "/api/inventory/rates",
                    headers=sup_headers,
                    json={
                        "medicine": med_name,
                        "disease": "dengue",
                        "per_case": 1,
                        "applies_to": "all",
                        "applies_to_share": 1.0,
                    },
                ).status_code
                == 200
            )

        # Also stock a unit mismatch where name matches Paracetamol 500 mg tablets?
        # Unit mismatch check via custom medicine at B: same normalized name "Cefixime 200 mg", diff unit.
        assert (
            client.post(
                "/api/inventory",
                headers=req_headers,
                json={"medicine": "Cefixime 200 mg", "quantity": 1, "unit": "tablets"},
            ).status_code
            == 200
        )
        assert (
            client.put(
                "/api/inventory/rates",
                headers=req_headers,
                json={
                    "medicine": "Cefixime 200 mg",
                    "disease": "dengue",
                    "per_case": 5,
                    "applies_to": "all",
                    "applies_to_share": 1.0,
                },
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/inventory",
                headers=sup_headers,
                json={"medicine": "Cefixime 200 mg", "quantity": 5000, "unit": "boxes"},
            ).status_code
            == 200
        )
        assert (
            client.put(
                "/api/inventory/rates",
                headers=sup_headers,
                json={
                    "medicine": "Cefixime 200 mg",
                    "disease": "dengue",
                    "per_case": 1,
                    "applies_to": "all",
                    "applies_to_share": 1.0,
                },
            ).status_code
            == 200
        )

        surplus = client.get("/api/transfers/surplus", headers=req_headers)
        assert surplus.status_code == 200, surplus.text
        offers = surplus.json()
        offered_names = {item["supplier_medicine"] for item in offers}

        assert "Amoxicillin 500 mg capsules" in offered_names
        assert "Amoxicillin 650 mg capsules" not in offered_names
        assert "Amoxicillin capsules" not in offered_names
        assert "Paracetamol 650 mg tablets" not in offered_names
        assert "Paracetamol tablets" not in offered_names
        assert "Cefixime 200 mg" not in offered_names

        # Direct POST trying to cross-match 500 mg with 650 mg or un-strengthed fails with 422
        para_a_id = _medicine_id(connection, hid_a, PARACETAMOL)
        para_650_b_id = _medicine_id(connection, hid_b, "Paracetamol 650 mg tablets")
        para_plain_b_id = _medicine_id(connection, hid_b, "Paracetamol tablets")
        cefix_a_id = _medicine_id(connection, hid_a, "Cefixime 200 mg")
        cefix_b_id = _medicine_id(connection, hid_b, "Cefixime 200 mg")

        for bad_from_id, to_id in [
            (para_650_b_id, para_a_id),
            (para_plain_b_id, para_a_id),
            (cefix_b_id, cefix_a_id),
        ]:
            resp = client.post(
                "/api/transfers",
                headers=req_headers,
                json={
                    "from_hospital_id": hid_b,
                    "from_medicine_id": bad_from_id,
                    "to_medicine_id": to_id,
                    "quantity": 10,
                },
            )
            assert resp.status_code == 422, resp.text


def test_surplus_hides_unrated_and_non_surplus_inventory():
    with _transfer_fixture() as (connection, (hid_a, users_a), (hid_b, users_b), _c):
        req_headers = _headers(users_a["staff"]["token"])
        sup_headers = _headers(users_b["staff"]["token"])

        # Supplier adds plenty of "IV cannula" (whose dengue rate is NULL -> required is None)
        # and stocks Paracetamol slightly below required.
        assert (
            client.post(
                "/api/inventory",
                headers=sup_headers,
                json={"medicine": "IV cannula", "quantity": 500},
            ).status_code
            == 200
        )
        # Give requester a rate on IV cannula so requester has a shortfall on it.
        assert (
            client.put(
                "/api/inventory/rates",
                headers=req_headers,
                json={
                    "medicine": "IV cannula",
                    "disease": "dengue",
                    "per_case": 2,
                    "applies_to": "all",
                    "applies_to_share": 1.0,
                },
            ).status_code
            == 200
        )

        # Give supplier exact required Paracetamol (0 surplus) and verify it is not offered.
        sup_req = _paracetamol_required(sup_headers)
        assert (
            client.post(
                "/api/inventory",
                headers=sup_headers,
                json={"medicine": PARACETAMOL, "quantity": sup_req},
            ).status_code
            == 200
        )

        surplus = client.get("/api/transfers/surplus", headers=req_headers)
        assert surplus.status_code == 200, surplus.text
        fixture_offers = [
            o for o in surplus.json() if o["supplier_hospital_id"] == hid_b
        ]
        assert fixture_offers == []

        # Adding 25 spare units makes only 25 available, and response does not expose on_hand/required.
        assert (
            client.post(
                "/api/inventory",
                headers=sup_headers,
                json={"medicine": PARACETAMOL, "quantity": 25},
            ).status_code
            == 200
        )
        surplus = client.get("/api/transfers/surplus", headers=req_headers)
        assert surplus.status_code == 200
        offers = [
            o for o in surplus.json() if o["supplier_hospital_id"] == hid_b
        ]
        assert len(offers) == 1
        assert offers[0]["available_surplus"] == 25
        assert "on_hand" not in offers[0]
        assert "required" not in offers[0]

        # Requesting 26 (> 25 available surplus) fails with 409.
        para_a_id = _medicine_id(connection, hid_a, PARACETAMOL)
        para_b_id = _medicine_id(connection, hid_b, PARACETAMOL)
        over = client.post(
            "/api/transfers",
            headers=req_headers,
            json={
                "from_hospital_id": hid_b,
                "from_medicine_id": para_b_id,
                "to_medicine_id": para_a_id,
                "quantity": 26,
            },
        )
        assert over.status_code == 409, over.text


def test_double_accept_and_competing_requests():
    with _transfer_fixture() as (
        connection,
        (hid_a, users_a),
        (hid_b, users_b),
        (hid_c, users_c),
    ):
        headers_a = _headers(users_a["staff"]["token"])
        headers_b = _headers(users_b["staff"]["token"])
        headers_c = _headers(users_c["staff"]["token"])

        sup_req = _paracetamol_required(headers_b)
        assert (
            client.post(
                "/api/inventory",
                headers=headers_b,
                json={"medicine": PARACETAMOL, "quantity": sup_req + 30},
            ).status_code
            == 200
        )

        para_a_id = _medicine_id(connection, hid_a, PARACETAMOL)
        para_b_id = _medicine_id(connection, hid_b, PARACETAMOL)
        para_c_id = _medicine_id(connection, hid_c, PARACETAMOL)

        # Both A and C request 20 units (each <= 30 surplus, combined 40 > 30)
        req1 = client.post(
            "/api/transfers",
            headers=headers_a,
            json={
                "from_hospital_id": hid_b,
                "from_medicine_id": para_b_id,
                "to_medicine_id": para_a_id,
                "quantity": 20,
            },
        )
        assert req1.status_code == 201, req1.text
        t1_id = req1.json()["id"]

        req2 = client.post(
            "/api/transfers",
            headers=headers_c,
            json={
                "from_hospital_id": hid_b,
                "from_medicine_id": para_b_id,
                "to_medicine_id": para_c_id,
                "quantity": 20,
            },
        )
        assert req2.status_code == 201, req2.text
        t2_id = req2.json()["id"]

        # Accepting t1 succeeds; accepting t1 a second time fails with 409
        acc1 = client.post(f"/api/transfers/{t1_id}/accept", headers=headers_b)
        assert acc1.status_code == 200, acc1.text
        assert acc1.json()["status"] == "accepted"

        double_acc = client.post(f"/api/transfers/{t1_id}/accept", headers=headers_b)
        assert double_acc.status_code == 409, double_acc.text

        # Accepting competing t2 fails with 409 (only 10 surplus left after t1 reserved 20)
        acc2 = client.post(f"/api/transfers/{t2_id}/accept", headers=headers_b)
        assert acc2.status_code == 409, acc2.text

        # Surplus endpoint for C now shows only 10 remaining from B
        surplus_c = [
            o
            for o in client.get("/api/transfers/surplus", headers=headers_c).json()
            if o["supplier_hospital_id"] == hid_b
        ]
        assert len(surplus_c) == 1
        assert surplus_c[0]["available_surplus"] == 10


def test_unauthorized_actions_blocked():
    with _transfer_fixture() as (
        connection,
        (hid_a, users_a),
        (hid_b, users_b),
        (_hid_c, users_c),
    ):
        headers_a = _headers(users_a["staff"]["token"])
        headers_b = _headers(users_b["staff"]["token"])
        headers_c = _headers(users_c["staff"]["token"])

        sup_req = _paracetamol_required(headers_b)
        assert (
            client.post(
                "/api/inventory",
                headers=headers_b,
                json={"medicine": PARACETAMOL, "quantity": sup_req + 50},
            ).status_code
            == 200
        )

        para_a_id = _medicine_id(connection, hid_a, PARACETAMOL)
        para_b_id = _medicine_id(connection, hid_b, PARACETAMOL)

        # Hospital A cannot pass Hospital B's medicine id as to_medicine_id
        forged = client.post(
            "/api/transfers",
            headers=headers_a,
            json={
                "from_hospital_id": hid_b,
                "from_medicine_id": para_b_id,
                "to_medicine_id": para_b_id,
                "quantity": 5,
            },
        )
        assert forged.status_code == 403, forged.text

        created = client.post(
            "/api/transfers",
            headers=headers_a,
            json={
                "from_hospital_id": hid_b,
                "from_medicine_id": para_b_id,
                "to_medicine_id": para_a_id,
                "quantity": 15,
            },
        )
        assert created.status_code == 201
        tid = created.json()["id"]

        # Requester (A) and unrelated hospital (C) cannot accept, reject, or dispatch
        for actor in (headers_a, headers_c):
            assert client.post(f"/api/transfers/{tid}/accept", headers=actor).status_code == 403
            assert client.post(f"/api/transfers/{tid}/reject", headers=actor).status_code == 403
            assert client.post(f"/api/transfers/{tid}/dispatch", headers=actor).status_code == 403

        # Supplier (B) and unrelated hospital (C) cannot cancel or receive
        for actor in (headers_b, headers_c):
            assert client.post(f"/api/transfers/{tid}/cancel", headers=actor).status_code == 403
            assert client.post(f"/api/transfers/{tid}/receive", headers=actor).status_code == 403

        # Unrelated hospital C does not see this transfer in its list
        c_list = client.get("/api/transfers", headers=headers_c).json()
        assert c_list["incoming"] == []
        assert c_list["outgoing"] == []


def test_full_transfer_lifecycle_and_stock_movements():
    with _transfer_fixture() as (connection, (hid_a, users_a), (hid_b, users_b), _c):
        headers_a = _headers(users_a["staff"]["token"])
        headers_b = _headers(users_b["staff"]["token"])

        sup_req = _paracetamol_required(headers_b)
        initial_b_qty = sup_req + 40
        assert (
            client.post(
                "/api/inventory",
                headers=headers_b,
                json={"medicine": PARACETAMOL, "quantity": initial_b_qty},
            ).status_code
            == 200
        )

        para_a_id = _medicine_id(connection, hid_a, PARACETAMOL)
        para_b_id = _medicine_id(connection, hid_b, PARACETAMOL)

        created = client.post(
            "/api/transfers",
            headers=headers_a,
            json={
                "from_hospital_id": hid_b,
                "from_medicine_id": para_b_id,
                "to_medicine_id": para_a_id,
                "quantity": 18,
            },
        )
        assert created.status_code == 201
        tid = created.json()["id"]

        # Accept
        assert client.post(f"/api/transfers/{tid}/accept", headers=headers_b).status_code == 200
        # Dispatch deducts supplier stock and records transfer_out
        dispatched = client.post(f"/api/transfers/{tid}/dispatch", headers=headers_b)
        assert dispatched.status_code == 200
        assert dispatched.json()["status"] == "dispatched"

        # Double dispatch and post-dispatch cancel both fail with 409
        assert client.post(f"/api/transfers/{tid}/dispatch", headers=headers_b).status_code == 409
        assert client.post(f"/api/transfers/{tid}/cancel", headers=headers_a).status_code == 409

        # Supplier stock deducted
        b_qty = connection.execute(
            "select quantity from medicines where id = %s", (para_b_id,)
        ).fetchone()["quantity"]
        assert b_qty == initial_b_qty - 18

        # Receive adds requester stock and records transfer_in
        received = client.post(f"/api/transfers/{tid}/receive", headers=headers_a)
        assert received.status_code == 200
        assert received.json()["status"] == "received"
        assert client.post(f"/api/transfers/{tid}/receive", headers=headers_a).status_code == 409

        a_qty = connection.execute(
            "select quantity from medicines where id = %s", (para_a_id,)
        ).fetchone()["quantity"]
        assert a_qty == 18

        out_mv = connection.execute(
            "select change, reason from stock_movements where medicine_id = %s order by id desc limit 1",
            (para_b_id,),
        ).fetchone()
        in_mv = connection.execute(
            "select change, reason from stock_movements where medicine_id = %s order by id desc limit 1",
            (para_a_id,),
        ).fetchone()
        assert out_mv == {"change": -18, "reason": "transfer_out"}
        assert in_mv == {"change": 18, "reason": "transfer_in"}


def test_reject_and_cancel_release_surplus():
    with _transfer_fixture() as (connection, (hid_a, users_a), (hid_b, users_b), _c):
        headers_a = _headers(users_a["staff"]["token"])
        headers_b = _headers(users_b["staff"]["token"])

        sup_req = _paracetamol_required(headers_b)
        assert (
            client.post(
                "/api/inventory",
                headers=headers_b,
                json={"medicine": PARACETAMOL, "quantity": sup_req + 20},
            ).status_code
            == 200
        )

        para_a_id = _medicine_id(connection, hid_a, PARACETAMOL)
        para_b_id = _medicine_id(connection, hid_b, PARACETAMOL)

        # Reject flow
        r1 = client.post(
            "/api/transfers",
            headers=headers_a,
            json={
                "from_hospital_id": hid_b,
                "from_medicine_id": para_b_id,
                "to_medicine_id": para_a_id,
                "quantity": 10,
            },
        ).json()["id"]
        assert client.post(f"/api/transfers/{r1}/reject", headers=headers_b).status_code == 200
        assert client.post(f"/api/transfers/{r1}/reject", headers=headers_b).status_code == 409
        assert client.post(f"/api/transfers/{r1}/accept", headers=headers_b).status_code == 409

        # Cancel after accept releases reserved 20 units back to surplus
        r2 = client.post(
            "/api/transfers",
            headers=headers_a,
            json={
                "from_hospital_id": hid_b,
                "from_medicine_id": para_b_id,
                "to_medicine_id": para_a_id,
                "quantity": 20,
            },
        ).json()["id"]
        assert client.post(f"/api/transfers/{r2}/accept", headers=headers_b).status_code == 200
        b_offers_during = [
            o
            for o in client.get("/api/transfers/surplus", headers=headers_a).json()
            if o["supplier_hospital_id"] == hid_b
        ]
        assert b_offers_during == []

        assert client.post(f"/api/transfers/{r2}/cancel", headers=headers_a).status_code == 200
        assert client.post(f"/api/transfers/{r2}/cancel", headers=headers_a).status_code == 409
        surplus_after = [
            o
            for o in client.get("/api/transfers/surplus", headers=headers_a).json()
            if o["supplier_hospital_id"] == hid_b
        ]
        assert len(surplus_after) == 1
        assert surplus_after[0]["available_surplus"] == 20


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
