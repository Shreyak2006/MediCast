"""Canonical medicine catalog and provisional per-disease demand rates.

One physical medicine can serve more than one disease. Each entry below is a
stock item (one row in ``medicines``) with one or more demand rates, one per
disease. Rates are starting values only: hospitals can edit them in the app.

The values are provisional planning values. Verify them against hospital
protocol and national guidelines before operational use.
"""

CATALOG = (
    {
        "name": "Paracetamol 500 mg tablets",
        "unit": "tablets",
        "rates": (
            {
                "disease": "dengue",
                "per_case": 12,
                "applies_to": "all",
                "applies_to_share": 1.0,
                "note": (
                    "Provisional planning value. Assumption: about 3 doses/day "
                    "for about 4 days; adult dose, 6-8 h apart. Never stock "
                    "aspirin or NSAIDs for dengue. Verify against hospital "
                    "protocol / national guidelines."
                ),
            },
        ),
    },
    {
        "name": "ORS",
        "unit": "litres",
        "rates": (
            {
                "disease": "cholera",
                "per_case": 10,
                "applies_to": "all",
                "applies_to_share": 1.0,
                "note": (
                    "Provisional planning value. Assumes 1 L sachets; verify "
                    "against hospital protocol / national guidelines."
                ),
            },
            {
                "disease": "dengue",
                "per_case": None,
                "applies_to": "all",
                "applies_to_share": 1.0,
                "note": (
                    "Set locally. ORS is not sourced for dengue in this "
                    "provisional profile; verify against hospital protocol / "
                    "national guidelines."
                ),
            },
        ),
    },
    {
        "name": "Ringer's lactate",
        "unit": "litres",
        "rates": (
            {
                "disease": "cholera",
                "per_case": 10,
                "applies_to": "severe",
                "applies_to_share": 0.20,
                "note": (
                    "Provisional planning value; verify against hospital "
                    "protocol / national guidelines."
                ),
            },
        ),
    },
    {
        "name": "IV isotonic crystalloid (Ringer's lactate or normal saline)",
        "unit": "litres",
        "rates": (
            {
                "disease": "dengue",
                "per_case": None,
                "applies_to": "group_bc",
                "applies_to_share": 0.20,
                "note": (
                    "Set locally: depends on weight and clinical response. "
                    "Verify against hospital protocol / national guidelines."
                ),
            },
        ),
    },
    {
        "name": "IV infusion set",
        "unit": "sets",
        "rates": (
            {
                "disease": "cholera",
                "per_case": 5,
                "applies_to": "severe",
                "applies_to_share": 0.20,
                "note": (
                    "Provisional planning value; 1 set per 2 L RL. Verify "
                    "against hospital protocol / national guidelines."
                ),
            },
            {
                "disease": "dengue",
                "per_case": None,
                "applies_to": "group_bc",
                "applies_to_share": 0.20,
                "note": (
                    "Set locally: depends on clinical response. Verify against "
                    "hospital protocol / national guidelines."
                ),
            },
        ),
    },
    {
        "name": "IV cannula",
        "unit": "units",
        "rates": (
            {
                "disease": "cholera",
                "per_case": 3,
                "applies_to": "severe",
                "applies_to_share": 0.20,
                "note": (
                    "Provisional planning value; verify against hospital "
                    "protocol / national guidelines."
                ),
            },
            {
                "disease": "dengue",
                "per_case": None,
                "applies_to": "group_bc",
                "applies_to_share": 0.20,
                "note": (
                    "Set locally: depends on clinical response. Verify against "
                    "hospital protocol / national guidelines."
                ),
            },
        ),
    },
    {
        "name": "Antibiotic course",
        "unit": "courses",
        "rates": (
            {
                "disease": "cholera",
                "per_case": 1,
                "applies_to": "antibiotic",
                "applies_to_share": 0.60,
                "note": (
                    "Provisional planning value. Doxycycline 300 mg adult single "
                    "dose, or azithromycin 1 g / 20 mg/kg for children and "
                    "pregnancy. Verify against hospital protocol / national "
                    "guidelines."
                ),
            },
        ),
    },
    {
        "name": "Zinc blister (10 tablets)",
        "unit": "blisters",
        "rates": (
            {
                "disease": "cholera",
                "per_case": 1,
                "applies_to": "under5",
                "applies_to_share": 0.20,
                "note": (
                    "Provisional planning value; verify against hospital "
                    "protocol / national guidelines."
                ),
            },
        ),
    },
)

APPLIES_TO_VALUES = ("all", "severe", "antibiotic", "under5", "group_a", "group_bc")
