"""Provisional planning values. Verify against hospital protocol / national guidelines before operational use. Severity shares vary by outbreak and facility."""

import math

SEVERITY_SHARES = {
    "cholera": {"all": 1.0, "severe": 0.20, "antibiotic": 0.60, "under5": 0.20},
    "dengue": {"all": 1.0, "group_a": 0.80, "group_bc": 0.20},
}

SUPPLY_ITEMS = {
    "cholera": [
        {
            "key": "ors",
            "label": "ORS",
            "unit": "litres",
            "per_case": 10,
            "applies_to": "all",
            "note": "Provisional planning value. Assumes 1 L sachets; verify against hospital protocol / national guidelines.",
        },
        {
            "key": "ringers_lactate",
            "label": "Ringer's lactate",
            "unit": "litres",
            "per_case": 10,
            "applies_to": "severe",
            "note": "Provisional planning value; verify against hospital protocol / national guidelines.",
        },
        {
            "key": "iv_infusion_set",
            "label": "IV infusion set",
            "unit": "sets",
            "per_case": 5,
            "applies_to": "severe",
            "note": "Provisional planning value; 1 set per 2 L RL. Verify against hospital protocol / national guidelines.",
        },
        {
            "key": "iv_cannula_catheter",
            "label": "IV cannula/catheter",
            "unit": "units",
            "per_case": 3,
            "applies_to": "severe",
            "note": "Provisional planning value; verify against hospital protocol / national guidelines.",
        },
        {
            "key": "antibiotic_course",
            "label": "Antibiotic course (one single-dose or short course per patient)",
            "unit": "courses",
            "per_case": 1,
            "applies_to": "antibiotic",
            "note": "Provisional planning value. Doxycycline 300 mg adult single dose, or azithromycin 1 g / 20 mg/kg for children and pregnancy. Verify against hospital protocol / national guidelines.",
        },
        {
            "key": "zinc_blister",
            "label": "Zinc blister (10 tablets)",
            "unit": "blisters",
            "per_case": 1,
            "applies_to": "under5",
            "note": "Provisional planning value; verify against hospital protocol / national guidelines.",
        },
    ],
    "dengue": [
        {
            "key": "paracetamol_500mg",
            "label": "Paracetamol 500 mg tablets",
            "unit": "tablets",
            "per_case": 12,
            "applies_to": "all",
            "note": "Provisional planning value. Assumption: about 3 doses/day for about 4 days; adult dose, 6-8 h apart. Never stock aspirin or NSAIDs for dengue. Verify against hospital protocol / national guidelines.",
        },
        {
            "key": "ors",
            "label": "ORS",
            "unit": "litres",
            "per_case": None,
            "applies_to": "all",
            "note": "Set locally. ORS is not sourced for dengue in this provisional profile; verify against hospital protocol / national guidelines.",
        },
        {
            "key": "iv_isotonic_crystalloid",
            "label": "IV isotonic crystalloid (Ringer's lactate or normal saline)",
            "unit": "litres",
            "per_case": None,
            "applies_to": "group_bc",
            "note": "Set locally: depends on weight and clinical response. Verify against hospital protocol / national guidelines.",
        },
        {
            "key": "iv_infusion_set",
            "label": "IV infusion set",
            "unit": "sets",
            "per_case": None,
            "applies_to": "group_bc",
            "note": "Set locally: depends on clinical response. Verify against hospital protocol / national guidelines.",
        },
        {
            "key": "iv_cannula",
            "label": "IV cannula",
            "unit": "units",
            "per_case": None,
            "applies_to": "group_bc",
            "note": "Set locally: depends on clinical response. Verify against hospital protocol / national guidelines.",
        },
    ],
}


def supply_breakdown(disease: str, expected_cases: float | None) -> list[dict] | None:
    """Return per-item supply quantities for a disease and expected case count.

    Provisional planning values only. Returns None when expected cases are unavailable.
    Items with per_case=None return quantity=None and a reason/note.
    """
    if expected_cases is None:
        return None

    shares = SEVERITY_SHARES.get(disease)
    items = SUPPLY_ITEMS.get(disease)
    if shares is None or items is None:
        return None

    lines: list[dict] = []
    for item in items:
        share = float(shares.get(item["applies_to"], 0.0))
        per_case = item.get("per_case")
        quantity = None
        if per_case is not None:
            quantity = math.ceil(float(expected_cases) * share * float(per_case))
        lines.append(
            {
                "key": item["key"],
                "label": item["label"],
                "unit": item["unit"],
                "quantity": quantity,
                "applies_to": item["applies_to"],
                "applies_to_share": share,
                "per_case": per_case,
                "provisional": True,
                "note": item.get("note"),
            }
        )
    return lines
