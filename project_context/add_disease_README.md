# Adding a New Disease

How to add a second disease (for example Tuberculosis) to the forecasting pipeline and backend. Read [`dataProcessing_README.md`](dataProcessing_README.md) first; this document assumes you know the three stages (prepare, train, publish).

> **Status of this doc:** the pipeline steps are grounded in the data processing guide, and the backend section has been checked against the current code in `backend/src/app/`. For the current frontend pages, routes, and data sources (including PostgreSQL-backed inventory), see [`pages_README.md`](pages_README.md) and [`README.md`](README.md).

---

## 1. Approach: copy per disease, keep the JSON schema

To keep diffs small, do not build a generic framework yet.

- Copy the two disease-specific notebooks (prepare and train) with a disease suffix.
- Write outputs with a disease suffix.
- Keep `<disease>_model.json` in the **same schema** as `dengue_model.json`, so the prediction logic can be reused. The loader itself is currently a dengue-specific module-level singleton, so it needs a small refactor to hold several models (see section 6).
- The backend chooses a forecast by disease name. Medicines have per-disease demand rates, so a new disease is added to the forecast dispatcher and then rated against existing physical stock items.

Parameterizing the notebooks into one script is a later cleanup, not part of adding a disease.

---

## 2. Check the data first

Do this before writing anything. Dengue lost a lot of rows (raw to 700 usable) because of cleaning and the join, so a thinner disease may not train at all.

In `original/Final_data.csv`, for the new disease:

1. Find the **exact** `Disease` spelling (case matters; the filter is an exact match).
2. Count rows, states, and the date range.
3. Check how many `Cases` values are non-numeric (e.g. `"3/1"`) and get dropped.
4. Count state-months after aggregation. You want enough that the time-based test split gives **at least 30 test rows**.

If the numbers are too small, stop here and decide whether the disease needs more data or a simpler model.

---

## 3. Decide: does weather apply?

The dengue model uses the previous month's rainfall departure because mosquito breeding follows rain. That reasoning does not automatically carry over.

| Situation | What to do |
|---|---|
| Disease plausibly weather-driven | Keep the rainfall lag and adjustment as in dengue |
| Not weather-driven (TB is a likely example) | Seasonal baseline only; skip the rainfall join |

Do not add a weather term just because the pipeline has one. If the test MAE does not improve (dengue's barely did), prefer the simpler model.

**Skipping rainfall helps data volume too:** the inner join with lagged rainfall drops any row whose previous month is missing from the historical rainfall file. The rainfall file starts `2009-04`, so the join cannot keep anything before `2009-05`. Without the join, those rows survive.

---

## 4. Data pipeline steps

Run everything from inside `dataProcessing/`.

### 4.1 Prepare notebook

Copy `prepare_dengue_data.ipynb` to `prepare_<disease>_data.ipynb`, then change:

- The disease filter: `Disease == "Dengue"` to the exact new spelling.
- The output path: `data_used/<disease>_monthly.csv`.
- If weather does **not** apply: remove the rainfall cleaning, aggregation, one-month shift, and the inner join. Output only `state`, `month`, `cases`.
- If weather applies: leave the rainfall steps as they are.

Keep the name cleaning (`clean_name`, `NAME_MAPPING`) identical, since names are the join key.

### 4.2 Train notebook

Copy `train_dengue_model.ipynb` to `train_<disease>_model.ipynb`, then change:

- The input file to `data_used/<disease>_monthly.csv`.
- The output file to `data_used/<disease>_model.json`.
- Re-check `TRAIN_END_YEAR`. The time-based split must stay time-based, and the test set must have 30 or more rows. The disease's date range may differ from dengue's.

If weather does **not** apply, more changes are needed than just paths:

- Remove `rain_prev_departure` from the `dropna(subset=[...])` call and from the feature code, otherwise the notebook fails on a missing column.
- Skip the residual regression (and its plot) and write `"slope": 0.0` and `"intercept": 0.0`.
- Keep `clip_bounds` in the file so the JSON schema stays valid; the rainfall term becomes a no-op.

### 4.3 Latest rainfall

`rain_latest.json` is disease-independent. Do not duplicate it. Only refresh it if the weather data changed.

---

## 5. Publish

```bash
cp dataProcessing/data_used/<disease>_model.json backend/src/app/data/<disease>_model.json
```

Then restart the backend. Models are loaded once at import time.

---

## 6. Backend changes

MediCast now plans **one disease with many medicines**. Adding a disease means
teaching the forecast layer about it, then letting each hospital attach
per-case rates to physical stock items. There are no `Dengue medicines` or
`Cholera medicines` aggregate rows to add.

Files to read first:

- `backend/src/app/services/demand_plan.py` — dispatches forecasts by disease
  and builds the plan.
- `backend/src/app/services/dengue_data.py` — model loading and the
  `dengue_expected_cases_for_horizon()` contract.
- `backend/src/app/services/cholera.py` — the state-month mean forecast and its
  unavailable statuses/reasons.
- `backend/src/app/services/supply_catalog.py` — canonical medicines and
  provisional per-disease rates.
- `backend/src/app/schemas.py` — `SupplyPlanResponse`, `DemandRate`, and the
  inventory/rate models.
- `backend/src/app/migrations/006_supply_demand.sql` — the schema to copy when a
  new disease needs rates seeded.

What you will need to do:

1. **Add the disease row.** Insert its lowercase name into `diseases` (matching
   the names already used by the model artifacts and rates).
2. **Add a horizon forecast helper.** It should accept `state`, `month`, `days`,
   and `year`, and return expected cases. Follow
   `dengue_expected_cases_for_horizon()` / `cholera_expected_cases_for_horizon()`.
3. **Dispatch it in `_forecast()`.** Add a branch that returns
   `(cases, "available", None)`. If the model cannot produce a number, return
   `(None, <status>, <reason>)`; the planner turns that into `no_forecast`.
4. **Seed demand rates.** Add the new disease's provisional rates to
   `supply_catalog.py` and to a migration that follows `006_supply_demand.sql`.
   A rate is per physical medicine, not per disease category. Use
   `per_case = NULL` when the quantity must be set locally.
5. **Update the UI labels.** Add the disease to `frontend/src/lib/demand.ts` so
   the Calculator and Inventory rate editor show a readable name.

The formula used by the plan is:

```text
required units = ceil(expected cases × applies_to_share × units per case)
gap            = max(0, required units − on-hand stock)
```

`per_case = NULL` produces `needs_rate`. An unavailable forecast produces
`no_forecast`. Neither case invents a quantity. If one medicine is shared with
another disease and either rate or forecast is missing, the combined
requirement is withheld instead of reporting a partial total.

A medicine row belongs to a physical stock item and can have one rate per
disease. Do not add a disease-specific stock row and do not reintroduce
`yearly_sales` or `UNITS_PER_CASE`.

If you add a new state spelling, update `NAME_MAPPING` in **all three** places: both preparation notebooks and `backend/src/app/services/dengue_data.py`.

---

## 7. Validation checklist

Pipeline:

- [ ] Disease spelling filter returns a non-trivial number of rows
- [ ] Row counts after each cleaning step look reasonable
- [ ] Any "Only in..." name mismatch lists are empty or understood
- [ ] Train and test rows are both non-zero, and test has 30 or more rows
- [ ] Both MAE values print (baseline, and adjusted if weather applies)
- [ ] `python3 -m json.tool dataProcessing/data_used/<disease>_model.json > /dev/null` passes

Backend:

- [ ] Disease row inserted and the model JSON copied; backend restarted
- [ ] `GET /api/supply-plan` returns a group for the new disease
- [ ] A missing forecast returns `no_forecast` with a reason, not a quantity
- [ ] A medicine with `per_case = NULL` returns `needs_rate`
- [ ] A shared medicine sums requirements across diseases but keeps one stock quantity
- [ ] A dengue request still returns the same result as before the change
- [ ] A state with no seasonal row falls back (`baseline_source` shows it) instead of crashing

---

## 8. Common pitfalls

| Symptom | Likely cause |
|---|---|
| Zero rows after filtering | `Disease` spelling or case does not match exactly |
| Far fewer rows than expected | Name mismatch between sources, or (with weather) missing previous-month rainfall |
| Test set under 30 rows | `TRAIN_END_YEAR` too high, or the disease has little recent data |
| New disease never appears in the plan | No `diseases` row or no demand rate for that disease |
| Plan says **No forecast** | `_forecast()` has no branch, or the model returns an unavailable status |
| Plan says **Set rate** | `per_case` is `NULL`; an admin must set it in Inventory → Usage rate |
| Predictions unchanged after retraining | JSON not copied, or backend not restarted |
| Weather has no effect | State-month not complete in `rain_latest.json`, or weather is intentionally off for this disease |

---

## 9. Out of scope

- A shared parameterized pipeline script
- A model registry or database
- Per-district models
- Any disease-specific feature beyond rainfall