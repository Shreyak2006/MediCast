# Dashboard, Calculator, and Inventory — What They Show and Where the Data Comes From

This README documents the three main operating pages in MediCast:

| Page | Route | Source file |
|---|---|---|
| Dashboard | `/dashboard` | `frontend/src/pages/DashboardPage.tsx` |
| Calculator | `/calculator` | `frontend/src/pages/CalculatorPage.tsx` |
| Inventory | `/inventory` | `frontend/src/pages/InventoryPage.tsx` |

All three require a logged-in user **and** an organization. The guards live in
`frontend/src/App.tsx` (`RequireAuth` → `AuthLayout` → `RequireOrganization`).

> **Important distinction:** inventory is stored per hospital in PostgreSQL,
> organization details and auth come from PostgreSQL, and demand predictions come
> from JSON model artifacts copied out of `dataProcessing/`. None of the three
> pages read raw CSV files or call a live surveillance feed.

---

## 1. Data source map (quick reference)

| Data shown | Backend endpoint | Backend implementation | Real origin |
|---|---|---|---|
| Medicine list and on-hand units | `GET /api/inventory` | `routers/inventory.py` → `inventory_repo.py` | PostgreSQL `medicines`, scoped to the user's hospital |
| 30-day cover, target, shortfall, days of cover | `GET /api/inventory/cover` | `routers/inventory.py` → `services/index.py` | Hospital inventory (PostgreSQL) + org state + dengue/cholera model JSON |
| Add/remove stock | `POST /api/inventory`, `POST /api/inventory/remove` | `routers/inventory.py` → `inventory_repo.py` | PostgreSQL `medicines` + append-only `stock_movements` audit rows |
| Set yearly sales | `PATCH /api/inventory` | `routers/inventory.py` → `inventory_repo.py` | PostgreSQL `medicines.yearly_sales` |
| Organization name/state/role | `GET /api/auth/me` (via auth context) | `routers/auth.py` → `auth_state.py` | PostgreSQL `hospitals`, `users`, `sessions` |
| Dengue forecast | `POST /api/calculate` | `calculate()` → `calculate_dengue()` | `backend/src/app/data/dengue_model.json` + `rain_latest.json` |
| Cholera forecast | `POST /api/calculate` | `calculate()` → `calculate_cholera()` | `backend/src/app/data/cholera_model.json` |
| Dengue map by state | `GET /api/analytics/dengue-states?month=YYYY-MM` | `services/dengue_data.py` | `dengue_model.json` + `rain_latest.json` |
| Dengue seasonality line | `GET /api/analytics/dengue-seasonality?state=…` | `services/dengue_data.py` | `dengue_model.json` |
| Supply lines (ORS, IV sets, etc.) | Returned inside `POST /api/calculate` results | `services/supply_profiles.py` | Hard-coded provisional WHO/MSF-style planning values |

All frontend calls go through `frontend/src/api/http.ts`, which attaches
`Authorization: Bearer <token>` from `localStorage` and prefixes
`VITE_API_BASE_URL` (default `http://localhost:8000`).

---

## 2. Shared foundations

### 2.1 Organization context

`AuthProvider` restores `GET /api/auth/me` on startup. The returned
`organization` includes `name` and `state` from the PostgreSQL `hospitals`
table. Pages use that state to request state/month-specific predictions.

If the organization has no state, prediction logic falls back to month-level or
national baselines.

### 2.2 Inventory storage

Inventory lives in the PostgreSQL `medicines` table and is scoped to the
signed-in user's hospital. `backend/src/app/inventory_repo.py` owns the queries
and `backend/src/app/routers/inventory.py` handles HTTP concerns.

- stock persists across backend restarts;
- each hospital sees only its own medicines;
- `GET /api/inventory` and `GET /api/inventory/cover` require a valid bearer
  token;
- `POST /api/medicines`, `POST /api/inventory`, `POST /api/inventory/remove`,
  and `PATCH /api/inventory` require an admin in an organization;
- every quantity change writes an append-only `stock_movements` row with the
  acting user, old/new quantity, change, and reason (`add` or `remove`);
- `medicines.yearly_sales` stores the manually entered annual usage used by the
  cover calculation. It is nullable until an admin sets it;
- new hospitals are seeded with `Dengue medicines` and `Cholera medicines` at
  quantity `0`; no demo stock is inserted.

### 2.3 Shared calculation path

Dashboard cover, Inventory cover, and Calculator all use the same dispatcher:
`backend/src/app/services/index.py` → `calculate()`.

That dispatcher chooses:

| Medicine | Service | Model artifact |
|---|---|---|
| `Dengue medicines` | `calculate_dengue()` | `dengue_model.json` + `rain_latest.json` |
| `Cholera medicines` | `calculate_cholera()` | `cholera_model.json` |
| Anything else | Returns `{"status": "received"}` | No model |

---

## 3. Dashboard page

File: `frontend/src/pages/DashboardPage.tsx`  
Purpose: operational overview — current stock, 30-day cover gaps, and
model-based demand signals.

### 3.1 What the page shows

| UI element | What it displays | Where it comes from |
|---|---|---|
| **Organization** card | Organization name | `useAuth()` → `GET /api/auth/me` → PostgreSQL `hospitals.name` |
| **Tracked medicines** | Number of inventory rows | `items.length` from `GET /api/inventory` |
| **Units on hand** | Sum of all medicine quantities | `sum(item.quantity)` from `GET /api/inventory` |
| **30-day gap** | Sum of per-medicine shortfalls | `sum(cover.shortfall)` from `GET /api/inventory/cover` |
| **Stock ledger** | Medicine, on-hand units, cover badge | Inventory list + cover endpoint joined by medicine name |
| **On hand vs target stock** chart | One bar pair per medicine | `current_stock` and `target_stock` from `GET /api/inventory/cover` |
| **Dengue signal across India** map | Predicted dengue cases by state for the selected month | `GET /api/analytics/dengue-states?month=YYYY-MM` |
| **Top states** list | Five highest predicted states | Same map response, sorted client-side |
| **Dengue seasonality** chart | 12 monthly predicted-case baselines | `GET /api/analytics/dengue-seasonality?state=…` |
| **Month** selector | Last 12 complete months, default latest | Generated in the component from the browser clock |

### 3.2 How the data loads

1. `GET /api/inventory` loads the stock ledger.
2. `GET /api/inventory/cover` loads the 30-day cover estimates. If this request
   fails, the page still renders stock data and shows a cover-unavailable note.
3. Child charts independently load analytics:
   - `MonthlyUseChart` receives the already-loaded cover items;
   - `IndiaDengueMap` calls `GET /api/analytics/dengue-states`;
   - `SeasonalityChart` calls `GET /api/analytics/dengue-seasonality`.

### 3.3 The 30-day gap card

`GET /api/inventory/cover` calculates every medicine with `days=30`,
`month=current calendar month`, and the organization's state. The Dashboard
then sums `shortfall` fields.

The note under the number changes based on state:

| Condition | Display |
|---|---|
| Cover request failed | Value `—`, note `Cover estimate unavailable` |
| Some rows lack a model estimate | `N of M need yearly sales to estimate` |
| Total shortfall > 0 | `Units needed for target cover` |
| Everything covered | `All items meet 30-day cover` |

### 3.4 Month selector behaviour

The Dashboard month selector only controls the **India map** (`month.key` is
passed to `IndiaDengueMap`). It does **not** change:

- the stock ledger;
- the on-hand vs target chart;
- the cover endpoint (which always uses the current calendar month).

The seasonality chart has its own independent month selector that only moves
the highlight line.

### 3.5 Dengue map and seasonality source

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

## 4. Calculator page

File: `frontend/src/pages/CalculatorPage.tsx`  
Purpose: estimate target stock / forecast cases for a chosen medicine over a
planning horizon.

### 4.1 Inputs

| Input | Behaviour | Source of default |
|---|---|---|
| Medicine | Dropdown built from inventory | `GET /api/inventory` |
| Current stock | Whole number, ≥ 0 | Selected item's `quantity` |
| Average sold per year | Positive whole number | Selected item's `yearly_sales` (blank when `null`) |
| Planning horizon | Presets: 15 days, 1 month, 3 months, 6 months, 1 year; custom 15–365 days | Default `30` |

Changing the medicine re-fills current stock and yearly sales from the already
loaded inventory list. It does not refetch inventory.

### 4.2 Submit request

On submit, the page sends:

```json
{
  "medicine": "Dengue medicines",
  "current_stock": 30,
  "yearly_sales": 3650,
  "days": 30,
  "state": "<organization state, when present>"
}
```

to `POST /api/calculate`.

The frontend does **not** send `month` or `rain_prev_departure`. The backend:

1. uses the current calendar month when `month` is omitted;
2. automatically looks up the previous month's rainfall for non-cholera
   medicines when a state is present;
3. calls the shared `calculate()` dispatcher.

`POST /api/calculate` currently has no auth dependency.

### 4.3 Result modes

| Medicine | Lead figure | Other values shown |
|---|---|---|
| `Dengue medicines` | **Target stock** | Status badge, coverage meter, daily average, seasonal factor, expected daily use, cover period, baseline source, rainfall adjustment / capped note, supplies table, seasonality chart |
| `Cholera medicines` | **Forecast cases** for the horizon | Monthly baseline cases, planning horizon, observed months, coverage score, optional target stock and shortfall, baseline source, supplies table, no seasonality chart |
| Other medicines | Plain message | `Request received. No calculation details were returned.` |

The result panel scrolls into view after a successful response.

### 4.4 Dengue calculation

Implementation: `backend/src/app/services/dengue_data.py` → `calculate_dengue()`.

```text
baseline_log   = state-month mean, else month fallback, else overall mean
adjusted_log   = baseline_log + intercept + slope × clipped_rain_departure
seasonal_value = expm1(adjusted_log)                  # only when rain is available
annual_mean    = mean of expm1(baseline_log) for months 1..12
seasonal_factor = clamp(seasonal_value / annual_mean, 0.25, 4.0)

daily_average      = yearly_sales / 365
expected_daily_use = daily_average × seasonal_factor
target_stock       = ceil(expected_daily_use × days)
shortfall          = max(0, target_stock − current_stock)
```

`baseline_source` tells the UI which baseline was used:

| Backend value | UI label |
|---|---|
| `state_month` | `state and month pattern` |
| `month_fallback` | `month pattern` |
| `overall` | `overall pattern` |
| `cholera_state_month_mean` | `Cholera state-month mean` |
| anything else | `annual average` |

Rainfall adjustment only applies when `rain_latest.json` has a **complete**
previous-month record for the normalized state. Otherwise it silently runs
without the adjustment. Rainfall departures are clipped to `[-1, 2]`.

### 4.5 Cholera calculation

Implementation: `backend/src/app/services/cholera.py` → `calculate_cholera()`.

- Uses per-state monthly mean reported cases from `cholera_model.json`.
- Ignores `yearly_sales` and rainfall entirely.
- Statuses: `available`, `month_not_observed`, `no_data`,
  `insufficient_history`, `unknown_state`.
- Requires at least 5 observed state-months per state and at least 2 yearly
  observations for the selected calendar month.
- Projects the monthly baseline across the horizon:

```text
forecast_cases = predicted_cases × days / days_in_selected_month
target_stock   = ceil(forecast_cases × UNITS_PER_CASE["Cholera medicines"])
shortfall      = max(0, target_stock − current_stock)
```

`UNITS_PER_CASE` is currently `10` and is explicitly marked as a
**placeholder** pending clinical review. If the baseline is unavailable, the
UI shows `fallback_reason` instead of a forecast.

### 4.6 Supplies table

Both dengue and cholera results include a `supplies` array when expected cases
are available. It comes from `backend/src/app/services/supply_profiles.py`.

Each line has:

- item label, unit, quantity, note;
- `applies_to` share (`all`, `severe`, `antibiotic`, `under5`, `group_a`,
  `group_bc`);
- `provisional: true`.

Dengue expected cases are the same state-month/rain prediction projected across
the horizon (`predicted_monthly × days / days_in_month`). Cholera uses its
horizon `forecast_cases`.

These are provisional planning values, not orders or dispensing records.

### 4.7 Seasonality chart

`SeasonalityChart` is rendered below the result for every medicine, but it only
has data for dengue:

- `GET /api/analytics/dengue-seasonality?state=<org state>`;
- the chart shows 12 monthly model baselines and highlights the selected month;
- for other medicines it displays "No seasonality model chart is available…".

---

## 5. Inventory page

File: `frontend/src/pages/InventoryPage.tsx`  
Purpose: day-to-day stock management — current units, cover, and restock needs.

### 5.1 What the page shows

| UI element | What it displays | Where it comes from |
|---|---|---|
| **Stock position** strip | Medicine count, total on-hand units, total units to restock | `GET /api/inventory` + `GET /api/inventory/cover` |
| **Stock ledger** | Medicine, on-hand units, cover estimate, admin row actions | Inventory + cover joined by name |
| **Search** | Client-side filter of ledger and restock queue | Component state; no API call |
| **Restock queue** | Medicines with `shortfall > 0`, units needed, days of cover | Derived from cover items |
| **Cover badge** | Good / watch / critical / unknown | `frontend/src/lib/cover.ts` from backend `days_of_cover` |
| **Cover outlook** in the dialog | Current vs after-change cover | Frontend recomputation from the target units |
| **Admin controls** | Add stock / Remove stock buttons and row icons | `role === 'admin'` from auth context |

### 5.2 Stock position metrics

```text
Medicines       = number of inventory rows
Units on hand   = sum of quantities
Units to restock = sum of shortfall for rows where shortfall > 0
```

`Units to restock` is highlighted when greater than zero. The 30-day target is
the same backend cover calculation used by Dashboard and Calculator.

### 5.3 Cover badge thresholds

`frontend/src/lib/cover.ts` converts `days_of_cover` into:

| Days of cover | Level | Badge |
|---|---|---|
| ≥ 30 | `good` | "Good for next 30 days" |
| 14–29 | `watch` | "Plan restock in N days" |
| < 14 | `critical` | "Possible runout in N days" |
| `null` / missing | `unknown` | Backend reason, usually "Add yearly sales to estimate" |

The backend cover endpoint returns `days_of_cover = current_stock /
expected_daily_use` when daily use is known.

### 5.4 Add / remove stock flow

The dialog supports add, remove, and set-yearly-sales modes. The medicine field
accepts an existing name from a datalist or a new name.

| Action | Request | Backend effect |
|---|---|---|
| Add stock | `POST /api/inventory` with `{ medicine, quantity, yearly_sales? }` | Existing medicine: adds units. New medicine: creates a row with quantity and optional yearly sales. Writes an `add` stock movement |
| Remove stock | `POST /api/inventory/remove` with `{ medicine, quantity }` | Validates the medicine exists and enough stock is available; otherwise `404` / `409`. Writes a `remove` stock movement |
| Set yearly sales | `PATCH /api/inventory` with `{ medicine, yearly_sales }` | Updates `medicines.yearly_sales`; returns `404` for an unknown medicine |

After a mutation the page reloads **both** inventory and cover, then shows a
confirmation notice.

The dialog also previews:

- current stock vs after receipt / after issue;
- current vs after cover status;
- a "Use suggested N units" shortcut when cover reports a shortfall.

### 5.5 Permissions and storage

- Non-admins see a read-only badge, a notice, and no mutation controls.
- The backend enforces the same rules: reads require a valid session, and
  mutations require an admin in an organization.
- Inventory is persisted in PostgreSQL and survives backend restarts.
- Each hospital's inventory is isolated by `medicines.hospital_id`.
- An admin can set or change `yearly_sales` for an existing medicine with the
  **Set yearly sales** action. A medicine without an estimate stays `unknown`
  for cover.

---

## 6. End-to-end origin of the models

### 6.1 Dengue

```text
dataProcessing/original/Final_data.csv
dataProcessing/original/daily-rainfall-data-district-level.csv
        │
        ▼
prepare_dengue_data.ipynb
        │
        ▼
dataProcessing/data_used/dengue_monthly.csv
        │
        ▼
train_dengue_model.ipynb
        │
        ▼
dataProcessing/data_used/dengue_model.json
        │  manual copy
        ▼
backend/src/app/data/dengue_model.json
        │  loaded once at import
        ▼
services/dengue_data.py  →  /api/calculate, /api/inventory/cover, /api/analytics/*
```

The model is a lookup table of mean `log1p(cases)` per `(state, calendar month)`
plus a linear rainfall adjustment fitted on training data before 2020. It is
not a live feed.

### 6.2 Latest rainfall

```text
dataProcessing/original/2026_district_wise_rain_data.csv
        │
        ▼
prepare_rain_latest.ipynb
        │
        ▼
dataProcessing/data_used/rain_latest.json
        │  manual copy
        ▼
backend/src/app/data/rain_latest.json
        │  loaded once at import
        ▼
services/helpers/rain.py
```

Lookup uses the **previous** calendar month. Only rows with
`is_complete: true` produce a departure; incomplete months are silently skipped.

### 6.3 Cholera

```text
dataProcessing/cholera/original/Final_data.csv
        │
        ▼
dataProcessing/cholera/processed/cholera_state_month.csv
        │
        ▼
dataProcessing/cholera/generate_cholera_model.py
        │
        ▼
backend/src/app/data/cholera_model.json
        │  loaded and validated at import
        ▼
services/cholera.py  →  /api/calculate, /api/inventory/cover
```

Source dataset: EpiClim — Weekly District-Wise All-India Multi-Epidemics
Climate-Health Dataset (Zenodo, CC BY 4.0). See
`dataProcessing/cholera/README.md`.

---

## 7. Endpoint reference used by these pages

| Endpoint | Auth | Used by | Purpose |
|---|---|---|---|
| `GET /api/inventory` | Yes | Dashboard, Inventory, Calculator | Hospital medicine list and quantities |
| `GET /api/inventory/cover` | Yes | Dashboard, Inventory | 30-day target, shortfall, days of cover |
| `POST /api/inventory` | Admin | Inventory | Add stock / create medicine; writes a movement |
| `POST /api/inventory/remove` | Admin | Inventory | Remove stock; writes a movement |
| `PATCH /api/inventory` | Admin | Inventory | Set yearly sales for an existing medicine |
| `POST /api/medicines` | Admin | Not used by these pages | Create a medicine with zero stock |
| `POST /api/calculate` | No | Calculator | Forecast / target stock |
| `GET /api/analytics/dengue-states` | Yes | Dashboard map | Predicted cases by state/month |
| `GET /api/analytics/dengue-seasonality` | Yes | Dashboard, Calculator | 12-month dengue baseline |
| `GET /api/auth/me` | Yes | All three (context) | User, organization, state, role |

---

## 8. File map

```text
frontend/src/pages/DashboardPage.tsx          # Dashboard layout and metrics
frontend/src/pages/CalculatorPage.tsx         # Forecast form and result rendering
frontend/src/pages/InventoryPage.tsx          # Stock ledger, restock queue, stock dialog

frontend/src/api/inventory.ts                 # Inventory + calculation API helpers
frontend/src/api/analytics.ts                 # Dengue map + seasonality helpers
frontend/src/api/http.ts                      # Base URL, bearer token, error handling
frontend/src/lib/cover.ts                     # Cover thresholds and labels
frontend/src/components/StockLedger.tsx       # Shared ledger table
frontend/src/components/CoverStatus.tsx       # Cover badge
frontend/src/components/CoverageMeter.tsx     # Calculator current-vs-target bar
frontend/src/components/MonthlyUseChart.tsx   # On-hand vs target bar chart
frontend/src/components/IndiaDengueMap.tsx    # Dengue choropleth
frontend/src/components/SeasonalityChart.tsx  # Dengue 12-month line chart

backend/src/app/routers/inventory.py          # Inventory + cover endpoints
backend/src/app/routers/calculate.py          # POST /api/calculate
backend/src/app/routers/analytics.py          # Dengue map + seasonality endpoints
backend/src/app/services/index.py             # Calculation dispatcher
backend/src/app/services/dengue_data.py       # Dengue model logic
backend/src/app/services/cholera.py           # Cholera baseline logic
backend/src/app/services/supply_profiles.py   # Provisional supply quantities
backend/src/app/services/helpers/rain.py      # Previous-month rainfall lookup
backend/src/app/inventory_repo.py             # PostgreSQL inventory queries
backend/src/app/data/dengue_model.json        # Dengue model artifact
backend/src/app/data/rain_latest.json         # Latest rainfall artifact
backend/src/app/data/cholera_model.json       # Cholera baseline artifact
```

---

## 9. Known documentation and behaviour notes

- Older project notes describe the Dashboard map, charts, and cover estimates as
  "frontend-only demo data". The current code calls the live analytics and
  cover endpoints instead; this README reflects the current implementation.
- The `frontend/src/data/demoAnalytics.ts` file referenced by older docs does
  not exist in the current tree.
- `MonthlyUseChart` is a legacy component name: it now renders **On hand vs
  target stock**, not monthly medicine usage.
- Dashboard, Inventory, and Calculator can disagree only if their inputs differ.
  Cover uses `days=30`, the current calendar month, and the organization state
  from the database. Calculator uses the submitted `days`, the current calendar
  month, and the organization state from the auth context.
- Dengue cover for an item with no `yearly_sales` is intentionally `unknown`;
  the UI does not guess usage.
- Cholera unit-per-case conversion and all supply quantities are provisional and
  should be verified against hospital protocol before operational use.
