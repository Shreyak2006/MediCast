# Calculator Page — Agent Research README

This document explains how the **Calculator** page works end-to-end in MediCast
after the disease-first supply-plan change. It covers the frontend form, the
backend endpoint, the forecast services, and where to look when debugging.

For the shared Dashboard/Inventory/Calculator data model, see
[`pages_README.md`](pages_README.md). This document focuses on the Calculator.

---

## 1. What the Calculator does

Route: `/calculator` (protected by `RequireAuth` + `RequireOrganization` in
`frontend/src/App.tsx`).

The page estimates medicine requirements for **one disease** over a chosen
month and planning horizon. It is not a medicine-category selector and does not
use yearly sales.

| Input | Values |
|---|---|
| Disease | `dengue` or `cholera` |
| Month | Last 12 complete months |
| Planning horizon | 15, 30, 60, 90, 180, or 365 days |

On submit it calls:

```http
GET /api/supply-plan?month=YYYY-MM&days=30
Authorization: Bearer <token>
```

The backend returns every disease in the same response; the page selects the
chosen disease. This guarantees the Calculator shows the same numbers as the
Dashboard.

---

## 2. Frontend files

- `frontend/src/pages/CalculatorPage.tsx` — form, submit, result rendering.
- `frontend/src/api/inventory.ts` — `getSupplyPlan()` and plan types.
- `frontend/src/api/http.ts` — base URL, bearer token attachment, and error
  handling.
- `frontend/src/context/useAuth.ts` — organization state/name.
- `frontend/src/components/SupplyPlanTable.tsx` — disease-grouped item table.
- `frontend/src/components/SeasonalityChart.tsx` — dengue seasonality chart,
  loaded from the analytics endpoint.

The page does not load `/api/inventory`; on-hand quantities arrive inside the
supply-plan response.

---

## 3. Submit flow

```ts
const data = await getSupplyPlan({
  month: monthKey, // "YYYY-MM"
  days: Number(days),
})
setPlan(data)
```

The result section is scrolled into view and its heading receives focus after a
successful response.

The page derives the selected disease with:

```ts
const selectedDisease = plan?.diseases.find(
  (entry) => entry.disease === disease,
)
```

If no rows exist for that disease, the page says no demand rates are configured
for it and points the user to Inventory.

---

## 4. Result content

| Region | Content |
|---|---|
| Expected cases | `expected_cases` for the selected disease, or the model reason |
| Items below target | Count of disease rows with `gap > 0` |
| Items needing a rate | Count of rows with `status = "needs_rate"` |
| Supply-plan table | Medicine, applies-to group, units per case, required, on hand, gap, cover status |
| Dengue seasonality | Only shown for dengue |

The table’s `required` and `gap` values use the selected horizon. Cover health
uses the standard 30-day threshold.

---

## 5. Backend path

```text
GET /api/supply-plan
  routers/supply_plan.py
    inventory_repo.list_inventory()
    services/demand_plan.build_supply_plan()
      services/dengue_data.dengue_expected_cases_for_horizon()
      services/cholera.cholera_expected_cases_for_horizon()
```

The endpoint requires a signed-in user with a hospital. It reads the hospital
state and selected month, then builds the plan.

### 5.1 Demand formula

```text
required units = ceil(expected cases × applies_to_share × units per case)
gap            = max(0, required units − on-hand stock)
```

`per_case = NULL` produces `needs_rate`. An unavailable forecast produces
`no_forecast`. Neither case invents a quantity.

### 5.2 Dengue forecast

`dengue_expected_cases_for_horizon()`:

```text
baseline_log   = state-month mean, else month fallback, else overall mean
adjusted_log   = baseline_log + intercept + slope × clipped_rain_departure
monthly_cases  = expm1(adjusted_log)
horizon_cases  = monthly_cases × days / days_in_selected_month
```

Rainfall adjustment is used only when `rain_latest.json` has a complete
previous-month record.

### 5.3 Cholera forecast

`cholera_expected_cases_for_horizon()`:

```text
monthly_cases = observed state-month mean
horizon_cases = monthly_cases × days / days_in_selected_month
```

A state-month needs at least two yearly observations. Missing observations are
never zero-filled. Unavailable forecasts return `None` plus a reason.

---

## 6. Common issues

| Symptom | Check |
|---|---|
| Expected cases shows `—` | The selected state/month is unavailable in the cholera model, or the state is unknown. |
| Every item says **Set rate** | No rate exists for that medicine/disease pair. Use Inventory → Usage rate. |
| Calculator total differs from Dashboard | Confirm the same month and horizon are selected; both call the same endpoint. |
| Item required is `—` but another disease has a number | The missing disease rate or forecast prevents that row from being estimated. |
| Rates changed but Calculator is stale | Re-run Calculate after saving the rate in Inventory. |

---

## 7. Files map

```text
frontend/src/pages/CalculatorPage.tsx          # page
frontend/src/api/inventory.ts                  # getSupplyPlan + types
frontend/src/components/SupplyPlanTable.tsx    # result table
frontend/src/lib/demand.ts                     # disease/applies-to labels
backend/src/app/routers/supply_plan.py         # endpoint
backend/src/app/services/demand_plan.py        # plan engine
backend/src/app/services/dengue_data.py        # dengue horizon forecast
backend/src/app/services/cholera.py            # cholera horizon forecast
```
