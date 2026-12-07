# Dashboard, Inventory, and Calculator — Agent Runbook

This document is for agents and developers changing the three operating pages of
MediCast. It explains what each page displays, where every value comes from, the
supply-plan math, permissions, and the edge cases that commonly cause bugs.

For the wider architecture, see [`README.md`](README.md). For model coverage by
state and district, see [`state_district_coverage_README.md`](state_district_coverage_README.md).

---

## 1 Scope and source files

| Page | Route | Page component | Main components |
|---|---|---|---|
| Dashboard | `/dashboard` | `frontend/src/pages/DashboardPage.tsx` | `ReadinessBanner`, `PriorityList`, `SeasonalityChart` |
| Inventory | `/inventory` | `frontend/src/pages/InventoryPage.tsx` | `StockLedger`, `CoverStatus` |
| Calculator | `/calculator` | `frontend/src/pages/CalculatorPage.tsx` | `SupplyPlanTable`, `SeasonalityChart`, `IndiaDengueMap` |

Shared frontend helpers:

| File | Responsibility |
|---|---|
| `frontend/src/api/inventory.ts` | Inventory and supply-plan API calls and types |
| `frontend/src/api/analytics.ts` | Dengue map and seasonality API calls |
| `frontend/src/lib/cover.ts` | Cover levels, labels, and 30-day threshold |
| `frontend/src/lib/demand.ts` | Disease labels, `applies_to` labels, default shares |
| `frontend/src/components/SupplyPlanTable.tsx` | Disease-grouped required/on-hand/gap table |
| `frontend/src/components/ReadinessBanner.tsx` | Dashboard readiness level, summary, and four stats |
| `frontend/src/components/PriorityList.tsx` | Dashboard restock and setup lists |

Backend sources:

| File | Responsibility |
|---|---|
| `backend/src/app/routers/supply_plan.py` | `GET /api/supply-plan` |
| `backend/src/app/services/demand_plan.py` | Builds the plan, formulas, statuses (incl. baseline/outbreak) |
| `backend/src/app/routers/inventory.py` | Inventory read/write endpoints (incl. `/api/inventory/yearly-sales`) |
| `backend/src/app/inventory_repo.py` | Hospital-scoped PostgreSQL queries (incl. `yearly_sales` column) |
| `backend/src/app/routers/analytics.py` | Dengue map and seasonality endpoints |
| `backend/src/app/services/dengue_data.py` | Dengue forecast and seasonality |
| `backend/src/app/services/cholera.py` | Cholera forecast and horizon projection |
| `backend/src/app/services/helpers/rain.py` | Previous-month rainfall lookup |

---

## 2 Access and shared assumptions

All three routes sit inside this guard chain in `frontend/src/App.tsx`:

```text
RequireAuth → AuthLayout → RequireOrganization → page
```

- No logged-in user redirects to `/login`.
- A logged-in user without an organization redirects to `/organization`.
- The organization supplies `state` and `district`; the backend uses `state`
  for forecasts. A missing state falls back to month-level or overall model
  baselines.
- Every API call goes through `frontend/src/api/http.ts`, which attaches the
  bearer token stored in `localStorage` under `medicast.token`.
- Reads and inventory writes are available to every authenticated member of an
  organization. Admins and members have the same inventory permissions.
- **New**: `GET /api/supply-plan` now returns `baseline`, `outbreak`, and
  `has_no_baseline` fields in each medicine summary (see §3.4).

Do not treat the frontend guard as security. The backend re-checks the session
and organization membership for every mutation.

---

## 3 The shared supply model

### 3.1 Records

- `medicines` is a physical stock item per hospital: name, unit, quantity,
  `is_active`, `yearly_sales` (nullable integer, `>= 0`).
- `medicine_demand_rates` stores one provisional rate per medicine per disease:
  - `per_case` — units one case needs; `NULL` means "set locally".
  - `applies_to` — `all`, `severe`, `antibiotic`, `under5`, `group_a`, or
    `group_bc`.
  - `applies_to_share` — fraction of cases the rate applies to (0–1).
- `yearly_sales` stores the hospital's manually entered annual usage of that
  medicine. `NULL` means "not entered"; the supply-plan UI can say "excludes
  normal usage".
- `stock_movements` is an audit trail written by add/remove operations. The UI
  does not currently expose movement history.
- `diseases` currently contains `dengue` and `cholera`.
- Creating an organization seeds the catalog for that hospital through
  `ensure_default_inventory` in `backend/src/app/inventory_repo.py`. Seeding
  never overwrites existing stock or edited rates.

A medicine can serve multiple diseases. Its single on-hand quantity is shared;
per-disease rates live in separate rows.

### 3.2 Formula (per disease item)

```text
required      = ceil(expected_cases × applies_to_share × per_case)
gap           = max(0, required − on_hand)
days_of_cover = on_hand ÷ (required / horizon_days)
```

`required` is `NULL` when either the rate or the forecast is unavailable.
`gap` is `NULL` in the same cases.

### 3.3 Status values

Per disease item and per medicine summary:

| Status | Meaning |
|---|---|
| `needs_rate` | `per_case` is `NULL`; no estimate is possible |
| `no_forecast` | Rate exists but the disease forecast is unavailable |
| `good` | Required is zero, or cover is at least 30 days |
| `watch` | Cover is at least 14 days but under 30 |
| `critical` | Cover is under 14 days, or required > 0 with no cover value |

The 30-day threshold is fixed in `frontend/src/lib/cover.ts` and
`backend/src/app/services/demand_plan.py`. It does **not** change with the
selected planning horizon.

Disease-level forecast status is different from item status. It can be
`available`, `no_model`, `unknown_state`, `no_data`, `insufficient_history`, or
`month_not_observed`. The Calculator badge shows this raw value; the plan table
shows item status.

### 3.4 Combined medicine totals (updated)

The response contains both `diseases` (per-disease item lists) and `medicines`
(one summary per physical item). Each medicine summary now includes:

| Field | Meaning |
|---|---|
| `baseline` | `ceil(yearly_sales / 365 × horizon_days)` — the hospital's normal usage over the horizon. `null` if `yearly_sales` is not entered. |
| `outbreak` | The disease-driven part of `required` (the `ceil(expected_cases × share × per_case)` portion). `null` if the combined `required` is withheld because any disease using this medicine is unrated or has no forecast. |
| `has_no_baseline` | `true` when `yearly_sales` was NULL, so the UI can say the total excludes normal usage. |
| `required` | Combined total: `baseline + outbreak` when all diseases are rated/forecastable; `outbreak` only when `yearly_sales` is NULL and all diseases are rated/forecastable; `null` when any disease is unrated or has no forecast. |
| `gap` | `max(0, required − on_hand)` |
| `days_of_cover` | `on_hand ÷ (required / horizon_days)` |

**Rules for `required`:**
- If `has_no_baseline` is `true`: `required = outbreak_only`, but existing rules still apply (withhold if any disease is unrated or forecast‑less).
- If all diseases are rated and forecastable and `yearly_sales` is set: `required = baseline + outbreak`.
- If any disease is unrated or has no forecast: `required = null` (partial sum hidden).

Per-disease `gap` compares that disease's required units with the full shared stock.
The medicine summary `gap` compares the combined requirement with the one shared
stock quantity, so the same stock is never counted twice.

---

## 4 Dashboard

**Route:** `/dashboard`
**File:** `frontend/src/pages/DashboardPage.tsx`

### Behavior

- Loads immediately and reloads when the month or horizon changes.
- First load shows a skeleton; later loads keep the previous plan visible and
  show a small "Refreshing…" note.
- A failed request shows a generic error and a **Try again** button; backend
  detail is not surfaced.
- Month options: the last 12 calendar months, including the current month.
  The current month is selected by default so the plan matches Inventory.
- Horizon options: 15, 30, 60, or 90 days only.
- Calls `GET /api/supply-plan?start_date=YYYY-MM-01&days=N`.

### Readiness banner

`ReadinessBanner` summarises the whole plan. Its level is chosen in this order:

| Condition | Level | Title |
|---|---|---|
| No medicines in the plan | `setup` | No stock tracked |
| Any medicine with `status === "critical"` | `risk` | At risk |
| Any medicine with `has_unrated` or `has_no_forecast` | `setup` | Needs setup |
| Any medicine short or on watch | `watch` | Watch |
| None of the above | `ready` | Ready |

Its four stats are:

| Stat | Definition |
|---|---|
| Forecast cases | Sum of available `expected_cases` across diseases |
| Short items | Medicines in `plan.medicines` with `gap > 0` |
| Runout risk | Medicines with `status === "critical"` |
| Setup gaps | Medicines with `has_unrated` or `has_no_forecast` |

The forecast-cases note names the available diseases, or reports
"N of M forecasts available". These are **medicine-level** counts, not
disease-item counts.

### Restock priorities

- Up to five medicines with `gap > 0`.
- Sorted by `days_of_cover` ascending, then by gap descending.
- Each row links to Inventory, shows the diseases served, the gap quantity and
  unit, and a "days of cover" badge.
- **New**: Each row also shows a text line: `"Normal use {baseline} + outbreak {outbreak}"` if both are non-null, or `"Excludes normal usage"` if `has_no_baseline` is true.

### Needs setup

- Up to five medicines with `has_unrated` or `has_no_forecast`.
- Unrated medicines sort first, then alphabetically.
- Each row links to Inventory and shows why it cannot be estimated: "needs a
  usage rate" and/or "forecast unavailable", with a `Set rate` or
  `No forecast` badge.

### Demand outlook

- Shows one card per disease returned, with expected cases or the reason the
  forecast is unavailable.
- `SeasonalityChart` calls
  `GET /api/analytics/dengue-seasonality?state=<org state>`.
- The chart highlights the month selected in the page header; the chart's own
  month selector is hidden on this page.
- Seasonality is dengue-only.

The Dashboard does not render an India map or the full supply-plan table; use
Inventory's restock queue or the Calculator for those views.

---

## 5 Inventory

**Route:** `/inventory`
**File:** `frontend/src/pages/InventoryPage.tsx`

### Behavior

- Loads once on mount, in parallel:
  - `GET /api/inventory`
  - `GET /api/supply-plan` for the **current** month and 30 days
- Reloads both after every successful add, remove, or rate update.
- Every member sees the full ledger and the Add stock, Remove stock, and Set
  usage rate actions. Admins and members have identical inventory permissions.

### Displayed values

| Element | Definition |
|---|---|
| Medicines | Total inventory rows, including retired items |
| Below target | Count of `plan.medicines` with `gap > 0` |
| Need a rate | Active medicines with no rates, or at least one `per_case = NULL` |
| Stock items | Ledger of medicine, on-hand quantity, unit, served diseases, cover |
| Restock queue | `plan.medicines` with `gap > 0`, with days of cover and suggested quantity |

Search filters both the stock ledger and the restock queue by medicine name and
disease label. The stock and restock panels show their own filtered counts.

Retired items (`is_active = false`) are excluded from the supply plan. If a
retired item still holds stock, an error notice asks the user to transfer it.
Migration 006 marks the old aggregate rows `Dengue medicines` and
`Cholera medicines` as retired.

### Add stock

- Admin only.
- Accepts a tracked medicine or a new name.
- For a new medicine, an editable unit is shown; the default is `units`.
- Quantity must be a positive whole number.
- Adding an existing medicine increments its quantity and writes a
  `stock_movements` row.
- Adding a new medicine creates it and sets the initial quantity.
- The form previews current stock and post-receipt stock, and can prefill the
  suggested gap quantity from the current 30-day plan.

### Remove stock

- Admin only.
- Only tracked medicines can be selected.
- Quantity must be a positive whole number and cannot exceed on-hand stock.
- Writes a `stock_movements` row.

### Set usage rate

- Admin only.
- Only tracked medicines can be selected; the backend returns `404` otherwise.
- Disease must be `dengue` or `cholera`; the backend returns `422` for unknown
  diseases.
- `Units per case` accepts zero or greater; blank saves `per_case = NULL`
  ("set locally").
- `Share of cases (%)` must be between 0 and 100 and is stored as 0–1.
- Choosing an `applies_to` group loads its usual share:

| Group | Default share |
|---|---|
| All cases | 100% |
| Severe | 20% |
| Antibiotic | 60% |
| Under 5 | 20% |
| Group A | 80% |
| Group B/C | 20% |

- `Yearly usage` — optional number in the medicine's own unit. Saves as
  `yearly_sales`; blank clears it. Helps text: "Total units used per year, in the
  medicine's own unit."
- Saving upserts the rate for that medicine/disease pair.

---

## 6 Calculator

**Route:** `/calculator`
**File:** `frontend/src/pages/CalculatorPage.tsx`

### Behavior

- Does not load on mount. The user must submit the form.
- Inputs:
  - Disease: `dengue` or `cholera` (default dengue).
  - Month: the last 12 complete calendar months.
  - Horizon: 15, 30, 60, 90, 180, or 365 days.
- Changing any input clears the previous result.
- Calls the same `GET /api/supply-plan` endpoint as the Dashboard.
- After the response, selects only the chosen disease on the client.
- Error messages surface the backend detail when available.

### Displayed values

| Element | Definition |
|---|---|
| Expected cases | Selected disease's forecast over the horizon |
| Items below target | Selected disease items with `gap > 0` |
| Items needing a rate | Selected disease items with `status === "needs_rate"` |
| Forecast table | `SupplyPlanTable` for the single selected disease |
| Seasonality chart | Shown only for dengue; uses the organization's state |
| Dengue map | Shown only for dengue; uses the selected month and org state |

If the plan contains no entry for the selected disease, the page shows "No
demand rates are configured for \<disease\> yet" and points the user to
Inventory.

The result card also explains whether the forecast is available and includes the
organization state in the expected-cases caption.

For dengue, the page also renders:

- `SeasonalityChart` with the selected month highlighted and its internal month
  selector hidden.
- `IndiaDengueMap`, which calls
  `GET /api/analytics/dengue-states?month=YYYY-MM` and highlights the
  organization's state when the model contains it.

Both are model estimates, not a live surveillance feed.

---

## 7 Page differences at a glance

| Aspect | Dashboard | Inventory | Calculator |
|---|---|---|---|
| Loads automatically | Yes | Yes, once on mount | No |
| Month | Current month (selectable) | Current month | Current date |
| Horizon | 15/30/60/90 days | Fixed 30 days | 15/30/60/90/180/365 days |
| Disease scope | All diseases | All medicines | One selected disease |
| Map | No | No | Dengue only |
| Seasonality | Dengue | No | Dengue only |
| Writes | None | Admin only | None |
| Metrics counted by | Unique medicine rows | Unique medicine rows | Disease item rows |

---

## 8 API map

| Endpoint | Used by | Auth | Notes |
|---|---|---|---|
| `GET /api/inventory` | Inventory | Any org member | Hospital-scoped list |
| `POST /api/inventory` | Inventory | Any org member | Add stock; creates medicine if new |
| `POST /api/inventory/remove` | Inventory | Any org member | Rejects removal above stock with `409` |
| `PUT /api/inventory/rates` | Inventory | Any org member | Upserts one medicine/disease rate; may also save `yearly_sales` |
| `PUT /api/inventory/yearly-sales` | Inventory | Any org member | Sets or clears yearly usage |
| `POST /api/medicines` | Not called by these pages | Any org member | Creates an empty medicine; client helper exists |
| `POST /api/medicines/retire` | Inventory | Any org member | Marks a medicine inactive |
| `GET /api/supply-plan` | Dashboard, Inventory, Calculator | Any org member | `days` 15–365, `month` `YYYY-MM`; returns `baseline`, `outbreak`, `has_no_baseline` |
| `GET /api/analytics/dengue-states` | Calculator | Logged-in user | State-level dengue estimates |
| `GET /api/analytics/dengue-seasonality` | Dashboard, Calculator | Logged-in user | 12 monthly dengue values |

All inventory and supply-plan responses are scoped to the caller's
`hospital_id`. A user without an organization gets `403`.

Useful backend errors:

| Status | Meaning |
|---|---|
| `403` | No organization membership |
| `404` | Medicine not found for remove/rate |
| `409` | Duplicate medicine, or not enough stock to remove |
| `422` | Invalid disease, empty medicine name, or invalid payload |

---

## 9 Invariants and gotchas

- **Two kinds of status.** Disease forecast status and item cover status are
  different. Do not display one as the other.
- **Missing data is never invented.** A null rate yields `needs_rate`; an
  unavailable forecast yields `no_forecast`. No zero is substituted.
- **Cover health is always 30 days.** A 365-day Calculator horizon changes the
  required quantity but not the good/watch/critical threshold.
- **Shared stock.** One medicine quantity can serve several diseases. Per-disease
  gaps may each compare against the full quantity; use the summary row for the
  combined view.
- **Partial totals are hidden.** If any disease using a medicine lacks a rate or
  forecast, the combined `required` is null. **New**: `baseline` is still shown
  when known, and `has_no_baseline` indicates the total excludes normal usage.
- **Cover is always 30 days.** A 365-day Calculator horizon changes the required
  quantity but not the good/watch/critical threshold.
- **Rates are provisional.** The seeded values are planning assumptions, not
  clinical guidance. Do not present them as verified protocol.
- **Forecasts are artifacts.** Dengue and cholera values come from JSON files
  under `backend/src/app/data/`, loaded at startup. No pandas or scikit-learn
  runs in the request path.
- **Rates are provisional.** The seeded values are planning assumptions, not
  clinical guidance. Do not present them as verified protocol.
- **Map coverage is partial.** The Calculator's dengue map only includes states
  present in the model's seasonal table. Missing states render as zero/low.
- **Empty plan is valid.** A hospital with no rates gets an empty disease list,
  not an error; its active medicines are still listed as setup gaps.
- **Date handling.** Month keys are `YYYY-MM`; the backend validates the pattern
  and the frontend offers the current month plus the previous 11 on the
  Dashboard.

---

## 10 Debug map

| Symptom | Check first |
|---|---|
| "No demand rates are configured" | Inventory rates for that disease; `medicine_demand_rates` rows |
| Expected cases show "—" or "Forecast unavailable" | Organization state, selected month, cholera model coverage, dengue seasonal table |
| Items show "Set rate" | `per_case` is null for that medicine/disease |
| Wrong on-hand quantity | `GET /api/inventory` for the hospital; stock movement history |
| Calculator dengue map empty or all low | `/api/analytics/dengue-states`; state names in `dengue_model.json` |
| Seasonality missing | It is dengue-only; check `/api/analytics/dengue-seasonality` |
| Cannot edit inventory | Check `hospital_id` in `/api/auth/me`; the user must belong to an organization |
| Member sees no buttons | Out of date; members can edit inventory in current builds |
| Combined required is "—" | One disease using that medicine is unrated or has no forecast |
| Restock queue says all rated items meet target but something is unrated | Restock only lists `gap > 0`; unrated items have null gap |
| "Excludes normal usage" shown | `yearly_sales` is NULL for that medicine; baseline is not entered |

---

## 11 Run and verify locally

```bash
# Backend
cd backend
uv sync
uv run fastapi dev

# Frontend (separate terminal)
cd frontend
npm install
npm run dev

# Open http://localhost:5173, sign in, create or join an organization, then open
# the three routes. The root npm run build delegates to the frontend build.
```

To change behavior:

| Change | Start here |
|---|---|
| Plan formula or statuses | `backend/src/app/services/demand_plan.py` |
| Forecast values | `backend/src/app/services/dengue_data.py`, `cholera.py` |
| Inventory persistence | `backend/src/app/inventory_repo.py` |
| API contracts | `backend/src/app/schemas.py`, `backend/src/app/routers/` |
| Page layout or metrics | the three page components |
| Cover labels and threshold | `frontend/src/lib/cover.ts` |
| Disease and share labels | `frontend/src/lib/demand.ts` |

---

## 12 What changed in this release

- **baseline/outbreak fields** added to medicine summaries in `GET /api/supply-plan`
- **`yearly_sales`** column now read/writable via PUT `/api/inventory/yearly-sales` (any organization member)
- **Dashboard medicine rows** show `"Normal use X + outbreak Y"` or `"Excludes normal usage"`
- **New test**: `test_outbreak_null_when_required_withheld_due_to_unrated`
- **Formula**: `required = baseline + outbreak` when all diseases rated/forecastable; `required = outbreak` when `yearly_sales` NULL and all diseases rated/forecastable; `required = null` when any disease unrated/forecast-less