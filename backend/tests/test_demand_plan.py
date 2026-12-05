"""Tests for the per-disease supply-plan engine.

Runs without pytest: `python backend/tests/test_demand_plan.py`.

Forecasts are patched so the tests do not depend on the seasonal model values.
"""

import sys
from contextlib import contextmanager
from datetime import date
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
        start_date=date(2026, 6, 1),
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


def test_retired_items_are_excluded_and_unrated_items_need_a_rate():
    inventory = [
        _item("Retired item", 10, [_rate("dengue", 1)], is_active=False),
        _item("No rate item", 10, []),
    ]
    with _forecasts({"dengue": (10.0, "available", None)}):
        plan = _plan(inventory)

    assert plan["diseases"] == []
    assert [item["medicine"] for item in plan["medicines"]] == ["No rate item"]
    unrated = plan["medicines"][0]
    assert unrated["has_unrated"] is True
    assert unrated["diseases"] == []
    assert unrated["required"] is None
    assert unrated["gap"] is None
    assert unrated["status"] == "needs_rate"


def test_empty_inventory_returns_an_empty_plan():
    with _forecasts({}):
        plan = _plan([])

    assert plan["diseases"] == []
    assert plan["medicines"] == []
    assert plan["state"] == "Karnataka"
    assert plan["days"] == 30


def _item_with_yearly_sales(medicine, yearly_sales, rates, unit="units", is_active=True):
    return {
        "medicine": medicine,
        "unit": unit,
        "quantity": 0,
        "is_active": is_active,
        "rates": rates,
        "yearly_sales": yearly_sales,
    }


def _plan_with_yearly_sales(inventory):
    return demand_plan.build_supply_plan(
        inventory=inventory,
        state="Karnataka",
        start_date=date(2026, 6, 1),
        days=30,
    )


def test_medicine_with_yearly_sales_baseline_present():
    """baseline_units is computed and added to the combined required."""
    inventory = [
        _item_with_yearly_sales("Paracetamol", 1200, [_rate("dengue", 12)], unit="tablets"),
    ]
    with _forecasts({"dengue": (10.0, "available", None)}):
        plan = _plan_with_yearly_sales(inventory)

    paracetamol = _medicine(plan, "Paracetamol")
    # baseline = ceil(1200 / 365 * 30) = ceil(98.63) = 99
    assert paracetamol["baseline"] == 99
    # outbreak = ceil(10 * 1.0 * 12) = 120
    assert paracetamol["outbreak"] == 120
    # required = 99 + 120 = 219
    assert paracetamol["required"] == 219
    assert paracetamol["has_no_baseline"] is False


def test_medicine_with_yearly_sales_null():
    """baseline_units is null, has_no_baseline true, required from outbreak only."""
    inventory = [
        _item_with_yearly_sales("Paracetamol", None, [_rate("dengue", 12)], unit="tablets"),
    ]
    with _forecasts({"dengue": (10.0, "available", None)}):
        plan = _plan_with_yearly_sales(inventory)

    paracetamol = _medicine(plan, "Paracetamol")
    assert paracetamol["baseline"] is None
    assert paracetamol["outbreak"] == 120
    # required = outbreak only = 120 (has_no_baseline=True)
    assert paracetamol["required"] == 120
    assert paracetamol["has_no_baseline"] is True


def test_shared_medicine_baseline_counted_once():
    """baseline is added once per medicine, not once per disease."""
    inventory = [
        _item_with_yearly_sales("ORS", 365, [
            _rate("cholera", 10),
            _rate("dengue", 2),
        ], unit="litres"),
    ]
    with _forecasts(
        {
            "dengue": (10.0, "available", None),
            "cholera": (5.0, "available", None),
        }
    ):
        plan = _plan_with_yearly_sales(inventory)

    ors = _medicine(plan, "ORS")
    # baseline = ceil(365 / 365 * 30) = 30, added once
    assert ors["baseline"] == 30
    # outbreak = ceil(10 * 1.0 * 10) + ceil(5 * 1.0 * 2) = 50 + 20 = 70? Wait
    # cholera: ceil(5.0 * 1.0 * 10) = 50, dengue: ceil(10.0 * 1.0 * 2) = 20
    # outbreak = 50 + 20 = 70
    assert ors["outbreak"] == 70
    # required = 30 + 70 = 100 (baseline counted once)
    assert ors["required"] == 100
    assert ors["has_no_baseline"] is False


def test_outbreak_null_when_required_withheld_due_to_unrated():
    """outbreak is null when combined required is withheld, baseline stays."""
    # Paracetamol with yearly_sales=1200, but one disease has per_case=None (unrated)
    # This makes has_unrated=True, which causes required to be withheld (None),
    # even though baseline is known.
    inventory = [
        _item_with_yearly_sales("Paracetamol", 1200, [
            _rate("dengue", None),  # unrated per_case
        ], unit="tablets"),
    ]
    with _forecasts({"dengue": (10.0, "available", None)}):
        plan = _plan_with_yearly_sales(inventory)

    paracetamol = _medicine(plan, "Paracetamol")
    # baseline is known from yearly_sales, so it stays
    assert paracetamol["baseline"] == 99  # ceil(1200/365*30) = 99
    # outbreak is null because required is withheld due to unrated disease
    assert paracetamol["outbreak"] is None
    # required is null because of the unrated disease
    assert paracetamol["required"] is None
    # has_no_baseline is False because yearly_sales is set
    assert paracetamol["has_no_baseline"] is False
    # has_unrated is True because per_case is None
    assert paracetamol["has_unrated"] is True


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
