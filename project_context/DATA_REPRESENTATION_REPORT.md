# MediCast Data Representation Report: Inventory, Dashboard, and Calculator

**Report date:** 2026-12-14  
**Scope:** read-only code review of the three operational pages and the shared supply-plan backend. No source code, database rows, or UI behaviour was changed.  
**Method:** inspected the current working-tree files, traced every displayed value back to its API field or derivation, and ran `backend/tests/test_demand_plan.py` (11/11 passed). No live database or API session was used.

---

## Executive summary

All three pages are views of the **same backend supply plan**. Inventory additionally reads and writes the raw stock/rate records; Dashboard and Calculator only read the plan plus dengue model charts.

The data is **mostly represented properly**:

- Required/gap/cover values are computed once in the backend and reused by the UI.
- Missing rates and missing forecasts are withheld as `null`; the UI shows `—`, “Set rate”, or “No forecast” instead of inventing a zero.
- Units are never added together: tablets, litres, sets, courses, and blisters are counted as item rows only.
- Every request is authenticated and scoped to the signed-in user’s hospital.

There are, however, several representation caveats that matter operationally:

1. **Date scope mismatch:** Dashboard and Inventory start the plan on the **1st of the selected/current month**, but labels such as “next 30 days” imply a rolling window from today. Calculator starts from **today**.
2. **Dashboard month picker is wider than documented:** `getRecentMonths(12)` returns 16 options (current month − 12 through current month + 3), so future months are selectable.
3. **Rate dialog pre-fills unrated `per_case` as `1`:** opening an unrated medicine and saving without clearing the field converts “needs rate” into a concrete 1-unit-per-case estimate.
4. **Dashboard can show stale data next to an error:** a failed refresh does not clear the previous plan.
5. **Seasonality chart maps model month numbers onto dated months:** it is a seasonal shape, not dated observations; missing months are plotted as `0`.
6. **Calculator per-disease gaps compare each disease requirement against the full shared stock:** combined cross-disease totals are only in the medicine summary used by Inventory/Dashboard.

**Verdict:** the maths and type-level representation are sound and internally consistent. The main risk is **labelling and scope**, not calculation.

---

## 1. Shared data pipeline

### 1.1 Sources

| Source | Endpoint | Used by |
|---|---|---|
| Raw stock and rates | `GET /api/inventory` | Inventory only |
| Computed plan | `GET /api/supply-plan` | Dashboard, Inventory, Calculator |
| Dengue seasonality | `GET /api/analytics/dengue-seasonality` | Dashboard, Calculator |
| Dengue state map | `GET /api/analytics/dengue-states` | Calculator only |

`GET /api/supply-plan` requires a valid bearer token and a `hospital_id`. The backend reads the hospital’s `state` from PostgreSQL; the UI never sends a state override.

### 1.2 Inputs to the plan

| Input | Stored in | Editable in UI | Meaning |
|---|---|---|---|
| Case forecast | Model JSON / forecasting services | No | Model-estimated cases for the horizon |
| `per_case` | `medicine_demand_rates.per_case` | Yes, Inventory → Usage rate | Units one case consumes; `NULL` = not set locally |
| `applies_to` / `applies_to_share` | `medicine_demand_rates` | Yes, Inventory → Usage rate | Descriptive group plus numeric share of cases |
| `quantity` | `medicines.quantity` | Yes, Inventory → Add/Remove stock | One shared on-hand stock quantity per medicine |
| `yearly_sales` | `medicines.yearly_sales` | Yes, Inventory → Usage rate | Hospital’s normal annual usage; drives baseline |

### 1.3 Per-disease item formula

Implemented in `backend/src/app/services/demand_plan.py`:

```text
required      = ceil(expected_cases × applies_to_share × per_case)
gap           = max(0, required − on_hand)
days_of_cover = on_hand ÷ (required ÷ horizon_days)
```

If `per_case` is `NULL` or the forecast is unavailable, `required`, `gap`, and `days_of_cover` are all `NULL`. The status becomes `needs_rate` or `no_forecast`.

### 1.4 Combined medicine formula

One physical medicine can serve multiple diseases, but it has only one stock quantity. The backend therefore also returns `plan.medicines[]`:

```text
baseline_units = ceil(yearly_sales ÷ 365 × horizon_days)     # if yearly_sales set
outbreak_units = Σ ceil(expected_cases × share × per_case)   # rated/forecastable diseases only
required       = baseline_units + outbreak_units             # or outbreak only if no baseline
gap            = max(0, required − on_hand)
days_of_cover  = on_hand ÷ (required ÷ horizon_days)
```

Rules that protect correctness:

- The baseline is added **once per medicine**, not once per disease.
- If any linked disease is unrated or has no forecast, the combined `required` is withheld as `NULL`; a partial total is never presented as complete.
- Retired medicines (`is_active = false`) are excluded from the plan entirely.
- `applies_to` does **not** change the maths; only `applies_to_share` does.

### 1.5 Status and cover vocabulary

| Status | Trigger | UI treatment |
|---|---|---|
| `needs_rate` | A rate has `per_case = NULL` | Neutral/amber “Set rate”; no numeric estimate |
| `no_forecast` | Forecast unavailable but rate exists | Neutral/amber “No forecast”; no numeric estimate |
| `good` | Required is `0`, or cover ≥ 30 days | Green |
| `watch` | 14 ≤ cover < 30 days | Amber |
| `critical` | Cover < 14 days, or required > 0 with no cover value | Red |

`TARGET_DAYS = 30` is fixed in both backend and frontend. The UI floors displayed cover days with `Math.floor`, so a raw 14.9 days displays as 14 days and remains “watch”.

---

## 2. Dashboard

**Route:** `/dashboard`  
**Main file:** `frontend/src/pages/DashboardPage.tsx`

### 2.1 What it does

1. Reads the signed-in organization for the header text.
2. Builds a list of month options and defaults to the current month.
3. Calls `GET /api/supply-plan?start_date=YYYY-MM-01&days=N`.
4. Reloads when the month or horizon changes.
5. Derives readiness counts and two priority lists from `plan.medicines[]`.
6. Shows per-disease case cards and a dengue seasonality chart.

### 2.2 Controls

| Control | Actual options | Request effect |
|---|---|---|
| Plan start month | Current month − 12 through current month + 3 (16 options) | Sends `start_date=<key>-01` |
| Plan length | 15, 30, 60, 90 days | Sends `days` |

The horizon changes the requirement and gap. The 30-day cover benchmark does **not** change with the horizon.

### 2.3 Sections and fields

| Section | Fields shown | Source / derivation |
|---|---|---|
| Header | Organization name, district, state | Auth context; state is also the backend forecast state |
| Readiness banner | Forecast cases, Short items, Runout risk, Setup gaps | See table below |
| Restock priorities | Up to 5 medicines with `gap > 0` | `plan.medicines[]`, sorted by fewest cover days then largest gap |
| Needs setup | Up to 5 medicines with `has_unrated` or `has_no_forecast` | `plan.medicines[]`, unrated first then name |
| Demand outlook | Per-disease expected cases or reason + status badge | `plan.diseases[]` |
| Seasonality chart | 12 dengue model baselines with selected month highlighted | `GET /api/analytics/dengue-seasonality` |

#### Readiness stats

| Stat | Definition | Representation note |
|---|---|---|
| Forecast cases | Sum of `expected_cases` where non-null | Disease-level; null forecasts are excluded, not counted as zero |
| Short items | Count of medicines with `gap > 0` | Combined medicine-level gap for the selected horizon |
| Runout risk | Count of medicines with `status === 'critical'` | Uses fixed 14-day critical threshold |
| Setup gaps | Count of medicines with `has_unrated` or `has_no_forecast` | Combined medicine-level setup flag |

Readiness precedence is:

```text
no medicines        → setup  ("No stock tracked")
any critical        → risk   ("At risk")
any setup gap       → setup  ("Needs setup")
any short or watch  → watch  ("Watch")
otherwise           → ready  ("Ready")
```

### 2.4 Is Dashboard data represented properly?

**Mostly yes.** Every readiness and priority value comes directly from the same `plan.medicines[]` summary used by Inventory. Missing forecasts are excluded and the note changes to “N of M forecasts available”.

Caveats:

- **Month picker scope:** the code returns 16 months, including 3 future months. Future plans are model estimates, but the UI does not mark them as future.
- **“Next N days” wording:** the plan starts on the 1st of the selected month, so a 30-day horizon from the 14th of a month includes already-elapsed days.
- **Forecast cases sum:** adding dengue and cholera case estimates produces a model total across diseases, not a count of unique patients. The note names the diseases, which helps.
- **Stale plan on error:** if a refresh fails while an old plan is loaded, the old banner and lists remain visible next to the error.
- **Seasonality year mapping:** the backend returns 12 month-of-year values; the chart places them on a rolling 12-month axis. Read the line as seasonal shape, not exact values for those dated months. Missing model months become `0`.

---

## 3. Inventory

**Route:** `/inventory`  
**Main file:** `frontend/src/pages/InventoryPage.tsx`

### 3.1 What it does

1. Loads `GET /api/inventory` and `GET /api/supply-plan` in parallel.
2. Uses the **current month’s 1st day** and a fixed **30-day** horizon for the plan.
3. Shows all medicine records, including retired ones.
4. Provides Add stock, Remove stock, Usage rate, Add new medicine, and Retire medicine actions.
5. After every write, reloads both inventory and the plan quietly.

All authenticated members with an organization can perform these writes; there is no admin-only check on this page or on the inventory/rate endpoints.

### 3.2 Page sections

| Section | Fields shown | Source / derivation |
|---|---|---|
| Stock position | Medicines, Below target, Need a rate | `GET /api/inventory` + 30-day plan |
| Stock items | Medicine, Retired badge, on hand + unit, diseases served, cover estimate | Inventory row + `coverByName` from `plan.medicines[]` |
| Restock queue | Medicine, cover text, `+gap unit`, prefilled Add button | `plan.medicines[]` where `gap > 0` |
| Add/Remove dialog | Quantity preview, current/after cover, suggested needed units | Plan summary targetUnits/gap |
| Usage rate dialog | Disease, applies to, units per case, share %, yearly usage, current rates | `PUT /api/inventory/rates` |

### 3.3 Metrics

| Metric | Exact definition | Caveat |
|---|---|---|
| Medicines | All medicine rows for the hospital | Includes retired records; the note does not say so |
| Below target | Medicines with combined `gap > 0` | “For the next 30 days” actually means current month start + 30 days |
| Need a rate | Active medicines with no rates or any `per_case === null` | Retired medicines are excluded from this count |

### 3.4 Writing stock

- Quantity must be a positive whole number.
- Remove cannot exceed on-hand quantity; backend also rejects over-removal with HTTP 409.
- Add can create a new medicine when the typed name is not tracked.
- Every add/remove writes a `stock_movements` audit row server-side.
- The cover preview uses the plan’s combined `required` as `targetUnits` and assumes daily use of `targetUnits / 30`.

### 3.5 Writing rates

The dialog saves one medicine/disease rate:

- Blank **Units per case** is intended to mean `NULL` / “set locally”.
- Share is entered as 0–100 and stored as 0–1.
- `applies_to` changes the default share in the form but is otherwise descriptive.
- Yearly usage is saved in the same request; clearing the field sends `null`.
- Retiring a medicine marks it inactive; stock and history are kept, but the medicine is excluded from the plan.

### 3.6 Is Inventory data represented properly?

**Mostly yes, with one material risk.**

Correctly represented:

- On-hand quantities are shown per medicine with their own unit.
- Retired medicines remain visible, and retired stock is flagged with a warning when `quantity > 0`.
- Cover comes from the same combined plan summary used by Dashboard.
- Add/Remove previews recalculate cover from the plan’s target rather than inventing a new demand model.
- Units are not summed.

Caveats and risks:

- **Rate dialog default:** `populateRateFields()` sets blank/`NULL` `per_case` to `DEMO_PER_CASE = '1'`. A user who opens an unrated medicine and presses Save will store `per_case = 1`, turning an explicit “needs rate” gap into a concrete estimate. This conflicts with the stated “missing inputs are never replaced with invented numbers” rule.
- **Plan date scope:** the page calls the plan with `start_date=<current month>-01`, not today. The “next 30 days” copy should be read as “current-month 30-day plan”.
- **Applies-to wording:** the group label (“Severe”, “Under 5”, etc.) has no clinical filtering behind it. The form hint and table tooltip explain that share % drives the quantity, but the label alone can be misleading.
- **Permission expectation:** older docs describe a read-only member role; the current code and API tests allow any member to edit inventory and rates.

---

## 4. Calculator

**Route:** `/calculator`  
**Main file:** `frontend/src/pages/CalculatorPage.tsx`

### 4.1 What it does

1. Collects a disease (Dengue or Cholera) and a horizon (15/30/60/90/180/365 days).
2. Starts from the client’s current date (`toLocaleDateString('en-CA')`), displayed as the start date.
3. Calls `GET /api/supply-plan?start_date=today&days=N` only when **Calculate plan** is pressed.
4. Filters `plan.diseases[]` to the selected disease.
5. Renders summary cards and the disease’s medicine rows.
6. For dengue, adds the seasonality chart and India state map.

Changing disease or horizon clears the previous result; the user must calculate again.

### 4.2 Result fields

| Card / column | Source | Meaning |
|---|---|---|
| Expected cases | `selectedDisease.expected_cases` | Model estimate for the horizon, or `—` + reason |
| Items below target | Count of disease items with `gap > 0` | Per-disease gaps |
| Items needing a rate | Count of disease items with `status === 'needs_rate'` | `per_case` is `NULL` |
| Applies to | `applies_to` + `applies_to_share` | Label plus share %, e.g. “Severe (20%)” |
| Per case | `per_case` | “Set rate” link when `NULL` |
| Required | `required` | `ceil(cases × share × per_case)` |
| On hand | `on_hand` | Shared stock from Inventory |
| Gap | `gap` | `max(0, required − on_hand)` |
| Cover | Item status + `days_of_cover` | Fixed 30-day benchmark |

### 4.3 Is Calculator data represented properly?

**Yes for what it claims to show, with scope caveats.**

Correctly represented:

- The request uses today’s date, so the horizon is a rolling window from the calculation date.
- Forecast status is shown on the expected-cases card; unavailable forecasts show `—` and the backend reason.
- Unrated rows show “Set rate” links and `—` for required/gap instead of zero.
- The table explicitly notes that required/gap use the selected horizon while cover health uses the 30-day threshold.
- Dengue chart and map are labelled “Model estimate”, not live surveillance.

Caveats:

- **Per-disease vs combined scope:** a medicine serving two diseases appears in each disease table with the full stock compared against each disease requirement separately. Dashboard and Inventory instead use the combined medicine summary. These numbers can differ by design.
- **No month selector:** despite older documentation, the current page always starts from today and offers no historical month choice.
- **Raw statuses:** the status badge uses the raw backend status string for values such as `insufficient_history`; the footnote maps only common statuses to friendly labels.
- **Per-case values are provisional:** the footer says so; they are planning assumptions until the hospital verifies them.

---

## 5. Cross-page consistency

| Page | Scope | Start date | Horizon | Stock comparison | Uses combined medicine totals? |
|---|---|---|---|---|---|
| Dashboard | All diseases, all medicines | Selected month, 1st day | 15/30/60/90 | Combined per medicine | Yes |
| Inventory | All medicines | Current month, 1st day | Fixed 30 days | Combined per medicine | Yes |
| Calculator | One disease | Today | 15/30/60/90/180/365 | Per disease item | No |

The pages agree only when they use the same start date, horizon, and scope. For example, changing Dashboard to 60 days or a future month will legitimately produce different gaps from Inventory’s fixed 30-day current-month plan.

---

## 6. Data representation verdict

| # | Area | Verdict | Finding |
|---|---|---|---|
| 1 | Shared source of truth | **Pass** | All three pages consume the backend plan; no independent client-side forecasting. |
| 2 | Missing data | **Pass** | `NULL` is preserved and rendered as `—`, “Set rate”, or “No forecast”. |
| 3 | Units | **Pass** | Counts are item counts; unlike units are never summed. |
| 4 | Hospital scoping | **Pass** | Inventory and plan reads/writes are scoped by `hospital_id` from the session. |
| 5 | Retired stock | **Pass with caveat** | Visible and warned in Inventory, excluded from plan; “Medicines” count includes retired rows. |
| 6 | Stock audit | **Pass** | Add/remove writes `stock_movements`; rate edits do not, which is consistent with current design. |
| 7 | Date labels | **Caveat** | “Next 30 days” starts on the 1st of the month on Dashboard/Inventory; Calculator starts today. |
| 8 | Dashboard month options | **Caveat** | 16 options are generated, including 3 future months. |
| 9 | Rate dialog prefill | **Risk** | Unrated `per_case` defaults to `1`, which can invent a rate on save. |
| 10 | Dashboard error state | **Caveat** | Old plan remains visible with an error after a failed refresh. |
| 11 | Seasonality chart | **Caveat** | Month-of-year model values are plotted on dated months; missing values become `0`. |
| 12 | Calculator gap scope | **Caveat** | Per-disease gaps are not the same as combined medicine gaps. |
| 13 | Applies-to semantics | **Caveat** | Group is descriptive; only share % affects maths, though UI hints explain this. |
| 14 | Model/provisional labelling | **Pass** | Forecasts and per-case values are labelled as estimates/provisional. |

---

## 7. Recommended fixes

Priority order:

1. **Fix rateDialog prefill:** when an existing rate has `per_case === null`, keep the field blank. Only use a demo default for a genuinely new rate if product explicitly wants one.
2. **Align date labels with request scope:** either start plans from today everywhere, or relabel “next 30 days” as “current-month 30-day plan”.
3. **Clarify month picker:** show only the last 12 months, or mark future months as “Future — model estimate”.
4. **Clear or mark stale Dashboard data on refresh failure:** avoid showing an old plan next to a new error.
5. **Improve seasonality copy:** state that values are month-of-year model baselines, not observed cases for those calendar dates; distinguish zero from unavailable.
6. **Add a Calculator scope note:** explain that per-disease gaps use the full shared stock independently and link to Inventory/Dashboard for combined totals.
7. **Update older documentation:** some existing docs still say Dashboard has a month picker on Calculator, the month list is only 12 entries, members are read-only, or the Dashboard shows the India map. The current code contradicts those statements.

---

## 8. Validation performed

- `python backend/tests/test_demand_plan.py` → **11 passed, 0 failed**.
  - Covers shared medicine totals, unrated/no-forecast withholding, share multiplication, retired exclusion, baseline counting once, and null handling.
- No live database was queried and no application files were modified.

---

## 9. Source map

| Concern | File(s) |
|---|---|
| Dashboard page | `frontend/src/pages/DashboardPage.tsx` |
| Inventory page | `frontend/src/pages/InventoryPage.tsx` |
| Calculator page | `frontend/src/pages/CalculatorPage.tsx` |
| API client and types | `frontend/src/api/inventory.ts`, `frontend/src/api/analytics.ts`, `frontend/src/api/http.ts` |
| Cover logic | `frontend/src/lib/cover.ts`, `frontend/src/components/CoverStatus.tsx` |
| Labels/status formatting | `frontend/src/lib/demand.ts`, `frontend/src/lib/format.ts` |
| Shared UI components | `frontend/src/components/StockLedger.tsx`, `SupplyPlanTable.tsx`, `PriorityList.tsx`, `ReadinessBanner.tsx`, `SeasonalityChart.tsx`, `IndiaDengueMap.tsx` |
| Supply-plan endpoint | `backend/src/app/routers/supply_plan.py` |
| Planning engine | `backend/src/app/services/demand_plan.py` |
| Inventory endpoints | `backend/src/app/routers/inventory.py` |
| Database queries | `backend/src/app/inventory_repo.py` |
| Auth/session guard | `backend/src/app/dependencies.py` |
| API schemas | `backend/src/app/schemas.py` |
| Forecast services | `backend/src/app/services/dengue_data.py`, `backend/src/app/services/cholera.py` |
| Demand-plan tests | `backend/tests/test_demand_plan.py` |
