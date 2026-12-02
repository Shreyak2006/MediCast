# Dashboard, Calculator, and Inventory — What They Show and Where the Data Comes From

This README documents the three operating pages in MediCast and the disease-first
supply model they share.

| Page | Route | Source file |
|---|---|---|
| Dashboard | `/dashboard` | `frontend/src/pages/DashboardPage.tsx` |
| Calculator | `/calculator` | `frontend/src/pages/CalculatorPage.tsx` |
| Inventory | `/inventory` | `frontend/src/pages/InventoryPage.tsx` |

All three require a logged-in user **and** an organization. The guards live in
`frontend/src/App.tsx` (`RequireAuth` → `AuthLayout` → `RequireOrganization`).

> **Important distinction:** inventory, stock movements, and demand rates are
> stored per hospital in PostgreSQL. Case forecasts come from JSON model
> artifacts copied out of `dataProcessing/`. None of the pages read raw CSV files
> or call a live surveillance feed.

---

## 1. The model in one paragraph

A **case** needs **many medicines**. A physical medicine can also serve more
than one disease: ORS, for example, can be planned for cholera and dengue while
keeping one on-hand quantity. The `medicines` table stores the physical stock
item and its unit. The `medicine_demand_rates` table stores one rate per
medicine per disease, including the share of cases the rate applies to.

```text
diseases 1 ─── n medicine_demand_rates n ─── 1 medicines
```

The planning formula is:

```text
required units = ceil(expected cases × applies_to_share × units per case)
gap            = max(0, required units − on-hand stock)
```

Disease requirements are shown separately. The Inventory restock queue sums the
requirements for a medicine across diseases and compares that total with the one
shared stock quantity.

Missing inputs are never invented:

- `per_case = NULL` → the item is shown as **Set rate** / `needs_rate`;
- an unavailable forecast → the item is shown as **No forecast** / `no_forecast`.

---

## 2. Data source map (quick reference)

| Data shown | Backend endpoint | Backend implementation | Real origin |
|---|---|---|---|
| Medicines, units, active flags, demand rates | `GET /api/inventory` | `routers/inventory.py` → `inventory_repo.py` | PostgreSQL `medicines` + `medicine_demand_rates` |
| Disease-grouped supply plan | `GET /api/supply-plan?month=YYYY-MM&days=30` | `routers/supply_plan.py` → `services/demand_plan.py` | PostgreSQL inventory + rates + dengue/cholera model JSON |
| Add/remove stock | `POST /api/inventory`, `POST /api/inventory/remove` | `routers/inventory.py` → `inventory_repo.py` | PostgreSQL `medicines` + append-only `stock_movements` |
| Create a medicine | `POST /api/medicines` | `routers/inventory.py` → `inventory_repo.py` | PostgreSQL `medicines` |
| Set a per-case rate | `PUT /api/inventory/rates` | `routers/inventory.py` → `inventory_repo.py` | PostgreSQL `medicine_demand_rates` |
| Organization name/state/role | `GET /api/auth/me` | `routers/auth.py` → `auth_state.py` | PostgreSQL `hospitals`, `users`, `sessions` |
| Dengue forecast | inside `GET /api/supply-plan` | `services/dengue_data.py` | `dengue_model.json` + `rain_latest.json` |
| Cholera forecast | inside `GET /api/supply-plan` | `services/cholera.py` | `cholera_model.json` |
| Dengue map by state | `GET /api/analytics/dengue-states?month=YYYY-MM` | `services/dengue_data.py` | `dengue_model.json` + `rain_latest.json` |
| Dengue seasonality line | `GET /api/analytics/dengue-seasonality?state=…` | `services/dengue_data.py` | `dengue_model.json` |

All frontend calls go through `frontend/src/api/http.ts`, which attaches
`Authorization: Bearer <token>` from `localStorage` and prefixes
`VITE_API_BASE_URL` (default `http://localhost:8000`).

`GET /api/inventory` and `GET /api/supply-plan` require any signed-in member of
an organization. `POST /api/medicines`, `POST /api/inventory`,
`POST /api/inventory/remove`, and `PUT /api/inventory/rates` require an admin.

---

## 3. Database schema added by migration 006

`backend/src/app/migrations/006_supply_demand.sql`:

- adds `medicines.is_active` and makes `medicines.unit` required;
- drops the old `medicines.disease_id` column because a medicine can serve many
  diseases;
- creates `medicine_demand_rates` with a unique `(medicine_id, disease_id)`
  pair, `per_case`, `applies_to`, `applies_to_share`, `note`, and `is_active`;
- seeds the canonical medicine catalog and provisional rates for every existing
  hospital;
- marks the old `Dengue medicines` and `Cholera medicines` rows inactive instead
  of deleting them, so any stock or stock-movement history is preserved.

Stock is never moved or deleted by the migration. If a retired aggregate row
still holds stock, Inventory shows a warning asking an admin to transfer that
quantity to a current medicine.

The canonical starting catalog and rates live in
`backend/src/app/services/supply_catalog.py`. They are also repeated in the SQL
migration so existing hospitals receive them without running application code.
New organizations receive the same catalog from
`inventory_repo.ensure_default_inventory()` when the organization is created.

Seeded rates are starting values only. They are provisionally derived from
hospital/WHO-style planning assumptions and must be verified locally. Items such
as IV fluids for dengue are intentionally seeded with `per_case = NULL` because
the volume depends on weight and clinical response.

---

## 4. Dashboard page

File: `frontend/src/pages/DashboardPage.tsx`  
Purpose: show the medicine supply plan for the selected disease month and
planning horizon.

### 4.1 What the page shows

| UI element | What it displays | Where it comes from |
|---|---|---|
| **Organization** card | Organization name | `useAuth()` → `GET /api/auth/me` |
| **Expected cases** | Sum of available disease forecasts for the horizon | `GET /api/supply-plan` |
| **Items below target** | Count of disease-item rows with `gap > 0` | `GET /api/supply-plan` |
| **Items needing a rate** | Count of rows with `status = needs_rate` | `GET /api/supply-plan` |
| **Supply plan** | One table per disease: medicine, applies-to group, per-case rate, required units, on hand, gap, cover status | `GET /api/supply-plan` |
| **Dengue signal across India** map | Predicted dengue cases by state for the selected month | `GET /api/analytics/dengue-states` |
| **Dengue seasonality** chart | 12 monthly predicted-case baselines | `GET /api/analytics/dengue-seasonality` |
| **Month** selector | Last 12 complete months, default latest | Generated in the component from the browser clock |
| **Planning horizon** selector | 15, 30, 60, or 90 days | Sent to `GET /api/supply-plan` |

The month selector controls both the supply plan and the India map. The
seasonality chart keeps its own highlight month.

### 4.2 How the data loads

1. `GET /api/supply-plan?month=YYYY-MM&days=N` returns:
   - `diseases`: forecast cases plus one item row per medicine rate;
   - `medicines`: combined requirements for each physical stock item;
   - `state`, `year`, `month`, and `days`.
2. `IndiaDengueMap` and `SeasonalityChart` load their analytics independently.
3. If the supply-plan request fails, the page shows an error notice and no
   partial ledger.

The Dashboard intentionally does **not** show a generic stock ledger or a total
of mixed units. Tablets, litres, sets, courses, and blisters cannot be added
together.

### 4.3 Cover status

Cover health uses a 30-day operational threshold:

| Days of cover | Status |
|---|---|
| 30 or more | Covered |
| 14–29 | Watch |
| Less than 14 | Critical |
| No rate / no forecast | Unknown |

The `required` and `gap` columns always refer to the selected planning horizon.
When a longer horizon is selected, the cover badge still describes the 30-day
operational risk while the gap shows how much is needed for the full horizon.

### 4.4 Dengue map and seasonality source

- `GET /api/analytics/dengue-states` loops over every state present in
  `dengue_model.json`, applies the matching state-month baseline, and adds the
  previous month's rainfall adjustment when `rain_latest.json` has a complete
  row.
- `GET /api/analytics/dengue-seasonality` returns the 12 monthly baseline
  values for the organization state (or fallback state rules). It does **not**
  apply rainfall.
- The map outlines come from `@svg-maps/india` and are attributed to MapSVG,
  CC BY 4.0, in the UI.

---

## 5. Inventory page

File: `frontend/src/pages/InventoryPage.tsx`
Purpose: record stock and maintain the per-case rates used by the supply plan.

### 5.1 Stock position

The page shows three counts, not a total of mixed units:

| Metric | Meaning |
|---|---|
| **Medicines** | Number of physical stock rows, including retired rows |
| **Below target** | Medicines with a combined gap in the current 30-day plan |
| **Need a rate** | Active medicines with no rate, or with an unrated disease rate |

### 5.2 Stock items

`StockLedger` lists:

- medicine name;
- on-hand quantity and its unit;
- the disease or diseases the medicine serves;
- a combined cover estimate when one can be calculated;
- **Retired** for inactive rows;
- add/remove actions for admins.

Admin actions open one dialog with three modes:

| Mode | Effect | API |
|---|---|---|
| Add stock | Increments an existing item or creates a medicine when the name is new | `POST /api/inventory` |
| Remove stock | Decrements stock and rejects removals above the available quantity | `POST /api/inventory/remove` |
| Usage rate | Saves units per case and the share of cases for one disease | `PUT /api/inventory/rates` |

Every quantity change writes a `stock_movements` row with the acting user,
old/new quantity, change, and reason. There are no batch, expiry, supplier, or
dispensing records.

### 5.3 Rate editor

The usage-rate mode asks for:

| Field | Meaning |
|---|---|
| Disease | Dengue or cholera |
| Units per case | Units of this medicine one case needs; blank means “set locally” |
| Applies to | All, severe, antibiotic, under-5, group A, or group B/C |
| Share of cases (%) | Share of forecast cases the rate applies to |

Choosing an `applies_to` group loads its usual share, but the share remains
editable. One medicine can have one rate per disease. Saving a rate updates the
existing row for that medicine/disease pair.

The rate is deliberately per medicine and per disease, not per
“Dengue medicines” or “Cholera medicines” category.

### 5.4 Restock queue

The queue lists medicines whose combined 30-day requirement exceeds on-hand
stock. The suggested addition is the combined gap. A quick-fill button opens the
Add stock dialog with that quantity prefilled.

The combined gap is calculated as `max(0, summed requirement − one on-hand
quantity)`, so shared items such as ORS are not double-counted. If any disease
using the medicine lacks a rate or forecast, the combined requirement and gap
are withheld rather than presenting a misleading partial total.

---

## 6. Calculator page

File: `frontend/src/pages/CalculatorPage.tsx`
Purpose: inspect one disease’s supply plan for a chosen month and horizon.

### 6.1 Inputs

| Input | Behaviour |
|---|---|
| Disease | Dengue or cholera |
| Month | Last 12 complete months |
| Planning horizon | 15, 30, 60, 90, 180, or 365 days |

There is no medicine-name category selector and no yearly-sales input. The
calculator calls the same `GET /api/supply-plan` endpoint as the Dashboard and
shows the selected disease’s table from that response.

### 6.2 Result

The result panel shows:

- expected cases and forecast status;
- number of items below target;
- number of items needing a rate;
- the same per-disease supply-plan table used on the Dashboard;
- the dengue seasonality chart for dengue.

On-hand quantities come from Inventory. Per-case values come from the rate
editor. Forecast status and case projections come from the model artifacts.

---

## 7. Forecast details

### 7.1 Dengue

`backend/src/app/services/dengue_data.py` exposes
`dengue_expected_cases_for_horizon()`.

```text
baseline_log   = state-month mean, else month fallback, else overall mean
adjusted_log   = baseline_log + intercept + slope × clipped_rain_departure
monthly_cases  = expm1(adjusted_log)
horizon_cases  = monthly_cases × days / days_in_selected_month
```

Rainfall is optional. When `rain_latest.json` has no complete previous-month
entry, the baseline is used without an adjustment.

### 7.2 Cholera

`backend/src/app/services/cholera.py` exposes
`cholera_expected_cases_for_horizon()`.

```text
monthly_cases = state-month observed mean
horizon_cases = monthly_cases × days / days_in_selected_month
```

A state-month is available only when it has at least two yearly observations.
Missing observations are never filled with zero. Unknown states, insufficient
history, and missing months return `None` plus a reason, which becomes a
`no_forecast` row in the supply plan.

### 7.3 Planning example

For a disease with 20 expected cases, ORS at 10 litres per case for all cases:

```text
required = ceil(20 × 1.0 × 10) = 200 litres
```

If the hospital has 50 litres on hand, the disease row shows a gap of 150
litres. If another disease also uses ORS, its requirement is shown in that
disease’s table and added once to the combined Inventory requirement.

---

## 8. Retired aggregate rows

Migration 006 marks these old rows inactive rather than deleting them:

- `Dengue medicines`
- `Cholera medicines`

They are excluded from the supply plan. If either row still holds stock,
Inventory shows a warning. The intended correction is:

1. add that quantity to the appropriate current medicine (for example
   Paracetamol or ORS);
2. remove the quantity from the retired row.

This preserves the audit trail instead of silently discarding stock history.

---

## 9. Related files

```text
backend/src/app/migrations/006_supply_demand.sql        # schema + seed data
backend/src/app/services/supply_catalog.py             # canonical catalog/rates
backend/src/app/services/demand_plan.py                # per-disease plan engine
backend/src/app/routers/supply_plan.py                 # GET /api/supply-plan
backend/src/app/inventory_repo.py                      # stock + rate persistence
backend/src/app/routers/inventory.py                   # inventory/rate endpoints
backend/src/app/schemas.py                             # request/response models
frontend/src/api/inventory.ts                          # API client and types
frontend/src/components/SupplyPlanTable.tsx            # disease-grouped table
frontend/src/components/StockLedger.tsx                # inventory table
frontend/src/lib/cover.ts                              # cover labels/thresholds
frontend/src/lib/demand.ts                             # disease/applies-to labels
```

Tests:

```bash
python backend/tests/test_demand_plan.py
python backend/tests/test_inventory_repo.py
python backend/tests/test_inventory_api.py
python backend/tests/test_cholera_baseline.py
```

---

## 10. Common issues

| Symptom | Check |
|---|---|
| Every item says **Set rate** | The hospital has not set local per-case rates. Use Inventory → Usage rate. |
| A disease says **No forecast** | Check the organization state and selected month against the model artifact coverage. |
| ORS shows a requirement in one disease and “Set rate” in another | Expected: ORS has one stock quantity but separate rates per disease. Set the missing disease rate locally, or leave it unplanned. |
| Inventory says an item is **Retired** but holds stock | Transfer the stock to a current medicine, then remove it from the retired row. |
| Combined Inventory gap differs from one disease table | Disease tables show that disease alone; Inventory combines all diseases using the same stock item. |
| Rates changed on one page but not another | Both Dashboard and Calculator read the same supply-plan endpoint and database records. Refresh the page after editing rates. |
