"""Tests for the per-disease supply-plan engine.

Runs without pytest: `python backend/tests/test_demand_plan.py`.

Forecasts are patched so the tests do not depend on the seasonal model values.
"""

import sys
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

_REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(_REPO_ROOT / "backend" / "src"))

from app.services import demand_plan  # noqa: E402


def _rate(disease, per_case, share=1.0, applies_to="all", note=None):
    return {
        "disease": disease,
        "per_case": per_case,
        "applies_to": applies_to,
        "applies_to_share": share,
        "note": note,
    }


def _item(medicine, quantity, rates, unit="units", is_active=True):
    return {
        "medicine": medicine,
        "unit": unit,
        "quantity": quantity,
        "is_active": is_active,
        "rates": rates,
    }


@contextmanager
def _forecasts(mapping):
    def fake_forecast(disease, **_kwargs):
        return mapping.get(
            disease,
            (None, "no_model", f"No forecast model is available for {disease}"),
        )

    with patch.object(demand_plan, "_forecast", side_effect=fake_forecast) as forecast:
        yield forecast


def _plan(inventory):
    return demand_plan.build_supply_plan(
        inventory=inventory,
        state="Karnataka",
        year=2026,
        month=6,
        days=30,
    )


def _medicine(plan, name):
    return next(item for item in plan["medicines"] if item["medicine"] == name)


def _disease(plan, name):
    return next(item for item in plan["diseases"] if item["disease"] == name)


def test_one_disease_uses_many_medicines():
    inventory = [
        _item("Paracetamol", 0, [_rate("dengue", 12)], unit="tablets"),
        _item("ORS", 60, [_rate("dengue", 2)], unit="litres"),
        _item("IV cannula", 10, [_rate("dengue", 1)], unit="units"),
    ]
    with _forecasts({"dengue": (10.0, "available", None)}):
        plan = _plan(inventory)

    dengue = _disease(plan, "dengue")
    assert dengue["expected_cases"] == 10
    assert [item["medicine"] for item in dengue["items"]] == [
        "Paracetamol",
        "ORS",
        "IV cannula",
    ]
    assert [item["required"] for item in dengue["items"]] == [120, 20, 10]

    paracetamol = _medicine(plan, "Paracetamol")
    assert paracetamol["required"] == 120
    assert paracetamol["gap"] == 120
    assert paracetamol["days_of_cover"] == 0
    assert paracetamol["status"] == "critical"


def test_shared_medicine_keeps_one_stock_and_sums_disease_requirements():
    inventory = [
        _item(
            "ORS",
            50,
            [_rate("cholera", 10), _rate("dengue", 2)],
            unit="litres",
        ),
    ]
    with _forecasts(
        {
            "dengue": (10.0, "available", None),
            "cholera": (5.0, "available", None),
        }
    ):
        plan = _plan(inventory)

    assert [disease["disease"] for disease in plan["diseases"]] == [
        "dengue",
        "cholera",
    ]
    assert _disease(plan, "dengue")["items"][0]["required"] == 20
    assert _disease(plan, "cholera")["items"][0]["required"] == 50

    ors = _medicine(plan, "ORS")
    assert ors["on_hand"] == 50
    assert ors["required"] == 70
    assert ors["gap"] == 20
    assert ors["diseases"] == ["dengue", "cholera"]
    assert ors["status"] == "watch"


def test_incomplete_combined_requirement_is_not_presented_as_complete():
    inventory = [
        _item(
            "ORS",
            50,
            [_rate("cholera", 10), _rate("dengue", None)],
            unit="litres",
        ),
    ]
    with _forecasts(
        {
            "dengue": (10.0, "available", None),
            "cholera": (5.0, "available", None),
        }
    ):
        plan = _plan(inventory)

    cholera = _disease(plan, "cholera")["items"][0]
    dengue = _disease(plan, "dengue")["items"][0]
    assert cholera["required"] == 50
    assert cholera["status"] == "good"
    assert dengue["per_case"] is None
    assert dengue["required"] is None
    assert dengue["status"] == "needs_rate"

    ors = _medicine(plan, "ORS")
    assert ors["has_unrated"] is True
    assert ors["required"] is None
    assert ors["gap"] is None
    assert ors["days_of_cover"] is None
    assert ors["status"] == "needs_rate"


def test_unavailable_forecast_does_not_invent_a_quantity():
    inventory = [_item("ORS", 5, [_rate("tb", 3)], unit="litres")]
    with _forecasts({"tb": (None, "no_model", "No forecast model is available for tb")}):
        plan = _plan(inventory)

    tb = _disease(plan, "tb")
    assert tb["expected_cases"] is None
    assert tb["status"] == "no_model"
    assert tb["reason"] == "No forecast model is available for tb"
    assert tb["items"][0]["required"] is None
    assert tb["items"][0]["status"] == "no_forecast"

    ors = _medicine(plan, "ORS")
    assert ors["required"] is None
    assert ors["gap"] is None
    assert ors["has_no_forecast"] is True
    assert ors["status"] == "no_forecast"


def test_rate_share_applies_to_the_case_forecast():
    inventory = [
        _item(
            "Ringer's lactate",
            0,
            [_rate("cholera", 4, share=0.25, applies_to="severe")],
            unit="litres",
        )
    ]
    with _forecasts({"cholera": (10.0, "available", None)}):
        plan = _plan(inventory)

    item = _disease(plan, "cholera")["items"][0]
    assert item["applies_to"] == "severe"
    assert item["applies_to_share"] == 0.25
    assert item["required"] == 10
    assert item["status"] == "critical"


def test_retired_and_unrated_items_are_not_planned():
    inventory = [
        _item("Retired item", 10, [_rate("dengue", 1)], is_active=False),
        _item("No rate item", 10, []),
    ]
    with _forecasts({"dengue": (10.0, "available", None)}):
        plan = _plan(inventory)

    assert plan["diseases"] == []
    assert plan["medicines"] == []


def test_empty_inventory_returns_an_empty_plan():
    with _forecasts({}):
        plan = _plan([])

    assert plan["diseases"] == []
    assert plan["medicines"] == []
    assert plan["state"] == "Karnataka"
    assert plan["days"] == 30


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
