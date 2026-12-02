# Calculator Page — Agent Research README

This document explains how the **Calculator** page works end-to-end in MediCast: what the frontend collects, which backend endpoints/services are called, how the calculation is produced, and where to look when debugging or extending it.

Scope: `frontend/src/pages/CalculatorPage.tsx` and the backend calculation path. It does **not** cover auth, org admin, inventory CRUD UI, or dataProcessing notebook training details except where the Calculator consumes their artifacts.

---

## 1. What the Calculator does

Route: `/calculate` (protected by `RequireAuth` + `RequireOrganization` in `frontend/src/App.tsx`).

The page estimates a **target stock** for a selected medicine over a planning horizon (15–365 days). It has two result modes:

| Medicine | Backend model | Key output |
|---|---:|---|
| `Dengue medicines` | Seasonal baseline from `dengue_model.json` + optional previous-month rainfall adjustment from `rain_latest.json` | `target_stock`, `shortfall`, `daily_average`, `seasonal_factor`, `expected_daily_use` |
| `Cholera medicines` | State-month historical mean from `cholera_model.json` | `predicted_cases` / `forecast_cases`, optional `target_stock`, `shortfall` |
| Other medicines | No model implemented | `{ "status": "received" }` (UI shows “No calculation details were returned”) |

The Calculator uses the **same backend calculation** as Inventory/Dashboard cover: `services.index.calculate()`.

---

## 2. Frontend data flow

### 2.1 Files

- `frontend/src/pages/CalculatorPage.tsx` — form, validation, result rendering.
- `frontend/src/api/inventory.ts` — `getInventory()` and `sendCalculation()`; shared `CalculationInput`/`CalculationResponse` types.
- `frontend/src/api/http.ts` — base URL, bearer token attachment, JSON/error handling.
- `frontend/src/config.ts` — `API_BASE_URL = VITE_API_BASE_URL ?? http://localhost:8000`.
- `frontend/src/context/useAuth.ts` / `AuthProvider` — provides `organization.state`.
- `frontend/src/components/CoverageMeter.tsx` — Dengue coverage visualization.
- `frontend/src/components/SeasonalityChart.tsx` + `frontend/src/api/analytics.ts` — dengue seasonality chart (separate analytics endpoint, not `/api/calculate`).

### 2.2 Initial load

On mount, CalculatorPage calls:

```ts
getInventory() // GET /api/inventory
```

From the returned items it:

1. Populates the medicine dropdown.
2. Auto-selects the first medicine.
3. Auto-fills **Current stock** from `item.quantity`.
4. Auto-fills **Average sold per year** from `item.yearly_sales` when present.

When the user changes medicine, the page re-fills stock/yearly sales from the already-loaded inventory list and clears errors/results. It does not refetch inventory on selection.

### 2.3 Submit

On submit, the page validates:

- `current_stock`: whole number, `>= 0`.
- `yearly_sales`: whole number, `> 0`.
- `days`: whole number, `15..365`.

It then calls:

```ts
sendCalculation({
  medicine,
  current_stock: Number(stockValue),
  yearly_sales: Number(salesValue),
  days: horizon,
  state: organization?.state,
})
```

HTTP request:

```http
POST /api/calculate
Authorization: Bearer <token>   # attached by api/http.ts when present
Content-Type: application/json
```

Example body:

```json
{
  "medicine": "Dengue medicines",
  "current_stock": 30,
  "yearly_sales": 365,
  "days": 30,
  "state": "Kerala"
}
```

Notes:

- The frontend does **not** send `month` or `rain_prev_departure`.
- `state` comes from the logged-in user's organization; if absent, backend falls back to generic baselines.

### 2.4 Result rendering

`CalculationResponse` is defined in `frontend/src/api/inventory.ts` and mirrors backend `CalculationResult`.

- **Dengue**: expects `target_stock`, `daily_average`, `seasonal_factor`, `expected_daily_use`, `baseline_source`, `adjustment_applied`, `capped`, `shortfall`. Displays target, CoverageMeter, derivations, and rainfall/baseline notes.
- **Cholera**: expects `predicted_cases`/`forecast_cases`, `observations`, `coverage_pct`, optional `target_stock`/`shortfall`, `fallback_reason`. Displays forecast cases and notes.
- **Unknown/fallback**: if response has no calculation details, UI shows a generic “No calculation details were returned”.

The seasonality chart below the form is **not** from `/api/calculate`; it calls:

```ts
GET /api/analytics/dengue-seasonality?state=<org-state>
```

via `SeasonalityChart.tsx` / `api/analytics.ts`.

---

## 3. Backend data flow

### 3.1 Endpoint

`backend/src/app/routers/calculate.py`

```py
@router.post("/calculate", response_model=CalculationResult, response_model_exclude_none=True)
def calculate_request(payload: CalculationRequest):
    today = date.today()
    month = payload.month if payload.month is not None else today.month

    rain_prev_departure = payload.rain_prev_departure
    if (
        rain_prev_departure is None
        and payload.state
        and payload.medicine != "Cholera medicines"
    ):
        rain_prev_departure = get_rain_prev_departure(payload.state, today.year, month)

    return calculate(...)
```

Important behavior:

- Default month is `date.today().month`.
- Rainfall auto-lookup is performed only for non-cholera medicines when `state` is present and caller did not pass `rain_prev_departure`.
- Endpoint currently has **no auth dependency**; it is a plain calculation API.

### 3.2 Request/response schemas

`backend/src/app/schemas.py`

`CalculationRequest`:

- `medicine: str` (non-empty)
- `current_stock: int >= 0`
- `yearly_sales: int > 0`
- `days: int` 15..365
- `state: str | None`
- `month: int | None` 1..12
- `rain_prev_departure: float | None`

`CalculationResult` includes dengue and cholera fields; `response_model_exclude_none=True` omits unused fields.

### 3.3 Dispatcher

`backend/src/app/services/index.py`

```py
if medicine == "Dengue medicines": return calculate_dengue(...)
if medicine == "Cholera medicines": return calculate_cholera(...)
return {"status": "received"}
```

This dispatcher is the single calculation entry used by both `/api/calculate` and `/api/inventory/cover`.

---

## 4. Dengue calculation

File: `backend/src/app/services/dengue_data.py`

### 4.1 Data sources

- `backend/src/app/data/dengue_model.json` — loaded at module import.
  - `seasonal_table`: `(state, month_num) -> mean_log_cases`
  - `month_fallback`: `month_num -> mean_log_cases`
  - `overall_mean`
  - `slope`, `intercept`, `clip_bounds` for rainfall adjustment
- `backend/src/app/data/rain_latest.json` — accessed through `services/helpers/rain.py`.

### 4.2 Algorithm

1. **Normalize state** (`normalize_state`): trim/lowercase, `&` -> `and`, collapse whitespace, apply name mapping. Implemented in `helpers/rain.py` and reused by dengue/rain logic.
2. **Baseline log cases** for selected state/month:
   - `state_month` if exact `(state, month)` exists.
   - `month_fallback` if month exists.
   - `overall` fallback otherwise.
3. **Rain adjustment** if `rain_prev_departure` is provided:
   - clip departure to `clip_bounds` (currently `[-1.0, 2.0]`)
   - `requested_log = baseline_log + intercept + slope * clipped_departure`
   - `adjustment_applied = true`
4. **Seasonal factor**:
   - `annual_mean = mean(expm1(baseline_log for months 1..12))` for the same state fallback rules
   - `raw_seasonal_factor = requested_value / annual_mean`
   - cap to `[0.25, 4.0]`; set `capped` flag
5. **Stock**:
   - `daily_average = yearly_sales / 365`
   - `expected_daily_use = daily_average * seasonal_factor`
   - `target_stock = ceil(expected_daily_use * days)`
   - `shortfall = max(0, target_stock - current_stock)`
   - `status = "Order needed" | "Stock sufficient"`

### 4.3 Rain lookup

`backend/src/app/services/helpers/rain.py`

- Loads `rain_latest.json` into `_RAIN_BY_STATE_MONTH[(state, month_key)]`.
- For requested `(year, month)`, it looks up **previous month**.
- Returns `departure` only when row exists, `is_complete` is true, and departure is not null.
- Returns `None` when unavailable; dengue calc then runs without adjustment.

This means Calculator’s automatic rainfall adjustment depends on the latest rainfall artifact having a complete previous month for the requested state.

---

## 5. Cholera calculation

File: `backend/src/app/services/cholera.py`

- Loads `backend/src/app/data/cholera_model.json` at import and validates artifact shape.
- Uses per-state monthly mean case baselines; does **not** use rainfall or yearly sales.
- Statuses include `available`, `month_not_observed`, `no_data`, `insufficient_history`, `unknown_state`.
- For available prediction, monthly baseline is projected across horizon:

```py
forecast_cases = predicted * days / days_in_month(month)
target_stock = ceil(forecast_cases * UNITS_PER_CASE[medicine])
shortfall = max(0, target_stock - current_stock)
```

`UNITS_PER_CASE["Cholera medicines"]` is currently a placeholder constant (10) and should be treated as provisional.

---

## 6. Inventory cover uses the same calculation

`backend/src/app/routers/inventory.py` `GET /api/inventory/cover`:

- Requires authenticated user (`Depends(get_current_user)`).
- Reads org state from `hospitals` table.
- For each medicine in the hospital's PostgreSQL inventory (`inventory_repo.list_inventory`), calls `services.index.calculate(... days=30, state=org_state, month=today.month, rain_prev_departure=...)`.
- Dengue with missing `yearly_sales` returns `unknown` with reason `Add yearly sales to estimate`.
- Cholera daily use is derived as `forecast_cases_or_predicted_cases * UNITS_PER_CASE / 30`.

Dashboard, Inventory, and Calculator should agree because they share this calculation path.

---

## 7. Debug checklist

1. **Calculator shows wrong stock after selection**: check `getInventory()` response; Calculator uses loaded inventory item `quantity` and `yearly_sales`.
2. **No rainfall adjustment**: verify `organization.state`, `rain_latest.json` has complete previous month for normalized state, and medicine is not Cholera.
3. **Dengue result unexpected**: inspect `baseline_source`, `adjustment_applied`, `capped`, and `seasonal_factor` in `/api/calculate` response.
4. **Cholera unavailable**: inspect `status`, `observations`, `coverage_pct`, `fallback_reason`.
5. **Cover differs from Calculator**: confirm same `state`, `month=today.month`, `days=30`, `current_stock`, and `yearly_sales`; cover endpoint uses org state from DB, Calculator uses `organization.state` from auth context.
6. **422 errors**: check request constraints in `CalculationRequest` and frontend validation.

---

## 8. Quick file map

```text
frontend/src/pages/CalculatorPage.tsx      # Calculator UI + submit
frontend/src/api/inventory.ts              # getInventory, sendCalculation, types
frontend/src/api/http.ts                   # auth header + API base + errors
frontend/src/components/SeasonalityChart.tsx
frontend/src/api/analytics.ts              # dengue-seasonality chart data

backend/src/app/routers/calculate.py       # POST /api/calculate
backend/src/app/schemas.py                 # CalculationRequest/Result
backend/src/app/services/index.py          # dispatch to dengue/cholera
backend/src/app/services/dengue_data.py    # dengue model math
backend/src/app/services/cholera.py        # cholera baseline math
backend/src/app/services/helpers/rain.py   # previous-month rain departure lookup
backend/src/app/data/dengue_model.json     # trained dengue artifact
backend/src/app/data/rain_latest.json      # latest rainfall artifact
backend/src/app/data/cholera_model.json    # cholera baseline artifact
backend/src/app/routers/inventory.py       # /api/inventory/cover uses same calc
```
