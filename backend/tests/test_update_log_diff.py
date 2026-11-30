"""Tests for update-log field diffing and insertion.

Runs without pytest: `python backend/tests/test_update_log_diff.py`.
"""

import sys
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(_REPO_ROOT / "backend" / "src"))

from app.update_logs import diff_fields, record_update  # noqa: E402


PROFILE_LABELS = {"name": "Name", "email": "Email address"}
MEMBER_LABELS = {"name": "Name", "email": "Email address", "role": "Role"}
ORG_LABELS = {
    "name": "Organization name",
    "code": "Join code",
    "state": "State",
    "district": "District",
    "pincode": "Pincode",
    "hospital_type": "Hospital type",
}


def test_no_changes_returns_empty_list():
    assert (
        diff_fields(
            {"name": "Aarav Rao", "email": "aarav@example.com"},
            {"name": "Aarav Rao", "email": "aarav@example.com"},
            PROFILE_LABELS,
        )
        == []
    )


def test_changed_fields_use_human_labels():
    changed = diff_fields(
        {"name": "Aarav Rao", "email": "old@example.com"},
        {"name": "Aarav Shah", "email": "new@example.com"},
        PROFILE_LABELS,
    )
    assert changed == ["Name", "Email address"]


def test_email_case_only_is_not_a_change():
    assert (
        diff_fields(
            {"email": "Aarav@Example.com"},
            {"email": "aarav@example.com"},
            PROFILE_LABELS,
        )
        == []
    )


def test_role_staff_and_member_are_equivalent():
    assert (
        diff_fields({"role": "staff"}, {"role": "member"}, MEMBER_LABELS) == []
    )


def test_role_change_is_detected():
    assert diff_fields({"role": "member"}, {"role": "admin"}, MEMBER_LABELS) == [
        "Role"
    ]


def test_unknown_fields_are_ignored():
    assert (
        diff_fields(
            {"name": "Aarav Rao", "password_hash": "secret"},
            {"name": "Aarav Rao", "password_hash": "different"},
            PROFILE_LABELS,
        )
        == []
    )


def test_org_fields_are_labelled():
    changed = diff_fields(
        {
            "name": "City Hospital",
            "code": "ABC123",
            "state": "Kerala",
            "district": "Kochi",
            "pincode": "682001",
            "hospital_type": "government",
        },
        {
            "name": "City Hospital",
            "code": "ABC123",
            "state": "Kerala",
            "district": "Ernakulam",
            "pincode": "682001",
            "hospital_type": "private",
        },
        ORG_LABELS,
    )
    assert changed == ["District", "Hospital type"]


def test_record_update_skips_empty_changes():
    class FakeConnection:
        def __init__(self):
            self.calls = []

        def execute(self, sql, params):
            self.calls.append((sql, params))

    connection = FakeConnection()
    inserted = record_update(
        connection,
        actor={"id": 7, "name": "Aarav Rao"},
        hospital_id=3,
        section="profile",
        action="update",
        summary="Updated profile details",
        changed_fields=[],
    )
    assert inserted is False
    assert connection.calls == []


def test_record_update_writes_count_and_jsonb_fields():
    class FakeConnection:
        def __init__(self):
            self.calls = []

        def execute(self, sql, params):
            self.calls.append((sql, params))

    connection = FakeConnection()
    inserted = record_update(
        connection,
        actor={"id": 7, "name": "Aarav Rao"},
        hospital_id=3,
        section="security",
        action="update",
        summary="Updated password",
        changed_fields=["Password"],
    )

    assert inserted is True
    assert len(connection.calls) == 1
    sql, params = connection.calls[0]
    assert "insert into update_logs" in sql
    assert params[1] == 7
    assert params[2] == "Aarav Rao"
    assert params[3] == "security"
    assert params[4] == "update"
    assert params[6] == "Updated password"
    assert params[7] == '["Password"]'
    assert params[8] == 1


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
