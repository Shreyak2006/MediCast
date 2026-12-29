# Final Report — Derived Values & Calculation Methodology

**Audience:** developers and technical reviewers.
**Purpose:** one authoritative map of every value in MediCast that is *derived* or
*calculated* rather than entered directly — what it is derived from, the exact
formula, and where the result is consumed.

This is a methodology document, not a setup guide. For UI semantics see
`project_context/dashboard_inventory_calculator_readme.md`; for pipeline operation
see `project_context/dataProcessing_README.md`.

---

## 0. Reading guide

Three layers produce numbers:

```
raw CSV / hospital input
        │  offline notebooks + generators (Section 2)
        ▼
model artifacts (dengue_model.json, cholera_model.json, rain_latest.json)
        │  runtime forecast services (Section 3)
        ▼
supply plan: required / gap / cover / status (Section 4–5)
        │  frontend presentation and counts (Section 6)
        ▼
dashboard, inventory, calculator, map, audit log
```

Notation used below:

- `ceil(x)` is `math.ceil` (Python) — always round **up** to a whole unit.
- `floor(x)` is `Math.floor` (TypeScript) — display-only truncation.
- `expm1(x)` = `e^x − 1`; `log1p(x)` = `ln(1 + x)`.
- `clip(x, lo, hi)` = `max(lo, min(hi, x))`.
- `NULL` means unknown, **never** zero. Unknown inputs yield `None` / `null`, and
  the UI shows `—` or a "set rate" badge.

---

## 1. Inputs: what is entered vs. what is derived

| Value | Origin | Editable | Used as input to |
|---|---|---|---|
| Historical dengue cases (`Cases`) | `dataProcessing/original/Final_data.csv` | No | Dengue seasonal baseline |
| Historical daily rainfall (`actual`, `normal`) | `dataProcessing/original/daily-rainfall-data-district-level.csv` | No | Rainfall departure, training |
| Latest daily rainfall | `dataProcessing/original/2026_district_wise_rain_data.csv` | No | Runtime rainfall adjustment |
| Cholera state-month cases (`RawSumCases`) | `dataProcessing/cholera/processed/cholera_state_month.csv` | No | Cholera baseline artifact |
| Organization state | `hospitals.state` (organization form) | Yes | Forecast lookup |
| `per_case` (units/case) | `medicine_demand_rates.per_case` | Yes, Inventory → Usage rate | Outbreak requirement |
| `applies_to_share` (0–1) | `medicine_demand_rates.applies_to_share` | Yes, Inventory → Usage rate | Outbreak requirement |
| `applies_to` (group label) | `medicine_demand_rates.applies_to` | Yes | **Display only** — never affects math |
| `yearly_sales` | `medicines.yearly_sales` | Yes, Inventory → Usage rate | Normal-use baseline |
| `quantity` (on hand) | `medicines.quantity` via stock movements | Yes, Inventory → Add/Remove | Gap and cover |
| `days`, `start_date` | Request query parameters | Yes (UI selectors) | Horizon prorating |

`applies_to` is descriptive: the formula uses only `share × per_case`
(`project_context/dashboard_inventory_calculator_readme.md:245-246`). The UI's
`DEFAULT_SHARES` (`frontend/src/lib/demand.ts:12-19`) only pre-fills the share
field; the stored share is what calculations use.

---

## 2. Offline pipeline: derived artifacts

All of this runs outside the backend. Outputs are copied into
`backend/src/app/data/` and loaded once at import time.

### 2.1 Dengue training table — `prepare_dengue_data.ipynb`

| Derived value | Derived from | Calculation |
|---|---|---|
| Cleaned `state`, `district` | Raw names | trim → lowercase → `&` → `and` → collapse whitespace → `NAME_MAPPING` |
| `cases` | Dengue rows | sum `Cases` per `(normalized state, YYYY-MM)`; invalid dates and non-numeric `Cases` dropped; missing months **not** zero-filled |
| `rain_prev_actual`, `rain_prev_normal` | Daily rainfall | sum `actual` / `normal` per `(state, YYYY-MM)` |
| `rain_prev_departure` | Rainfall sums | `(actual_sum − normal_sum) / normal_sum`; `null` when `normal_sum = 0` |
| Lagged rainfall | Rainfall months | relabel month `M` as `M−1`, then **inner join** dengue month `M` to rainfall month `M−1` |

Reference: `project_context/dataProcessing_README.md:126-176`. The inner join is
why early dengue months and months without prior-month rainfall disappear.

### 2.2 Dengue model — `train_dengue_model.ipynb`

| Derived value | Formula | Code |
|---|---|---|
| `log_cases` | `log1p(cases)` | `dataProcessing/coverage_report.py:209` (same transform as notebook) |
| Train / test split | `year <= 2019` → train; `year > 2019` → test | `coverage_report.py:218-219` |
| `seasonal_table[state, month]` | mean `log_cases` for that `(state, month_num)` over **training rows only** | `coverage_report.py:223-229` |
| `month_fallback[month]` | mean `log_cases` for that calendar month across all states (training rows) | `coverage_report.py:224-230` |
| `overall_mean` | mean `log_cases` over all training rows | `coverage_report.py:221` |
| Residual | `log_cases − baseline(row)`, where baseline uses seasonal → month fallback → overall fallback | `coverage_report.py:232-246` |
| `slope` | OLS: `Σ(x−x̄)(y−ȳ) / Σ(x−x̄)²`, with `x = clip(departure, −1, 2)`, `y = residual` | `coverage_report.py:240-253` |
| `intercept` | `ȳ − slope × x̄` | `coverage_report.py:253` |
| `test_errors.mae_log` | mean `|log_cases − adjusted_log|` on test rows | `coverage_report.py:258-268` |
| `test_errors.mae_cases` | mean `|cases − expm1(adjusted_log)|` on test rows | `coverage_report.py:263-268` |

Prediction equation exported to the backend:

```
baseline_log  = seasonal_table[(state, month)]
                ?? month_fallback[month]
                ?? overall_mean
adjusted_log  = baseline_log + intercept + slope × clip(rain_prev_departure, −1, 2)
predicted_cases = expm1(adjusted_log)
```

Current artifact: 197 seasonal cells, 32 states, 152 months; MAE(log) 1.2598 /
MAE(cases) 146.43 for seasonal baseline, 1.2573 / 146.25 with rainfall
(`project_context/dataProcessing_README.md:216-238, 403-412`). A stale artifact
is rejected by `coverage_report.py --check` via `assert_matches_model`
(`coverage_report.py:285-306`).

### 2.3 Cholera artifact — `generate_cholera_model.py`

Source: `dataProcessing/cholera/processed/cholera_state_month.csv`, one observed
`(State, Year, Month)` row with target `RawSumCases`.

| Derived value | Formula | Code |
|---|---|---|
| `total_observed_state_months` | count of rows for the state | `generate_cholera_model.py:230` |
| `distinct_calendar_months` | count of distinct `Month` values | `:231` |
| `observations` (per month) | count of rows for `(state, month)` | `:236` |
| `mean_cases` (per month) | arithmetic mean of `RawSumCases`, **only if** `observations >= 2`; otherwise `null` | `:238-243` |
| `year_min`, `year_max` | min / max `Year` for the group | `:247`, `:249` |
| `status` | `0 rows → no_data`; `< 5 rows → insufficient_history`; `>= 5 and 12 months → complete`; `>= 5 and < 12 months → partial` | `:257-264` |
| `coverage_pct` | `round(distinct_calendar_months / 12 × 100, 2)` | `:275-277` |

Generation rules and deterministic validation are documented at the top of
`dataProcessing/cholera/generate_cholera_model.py:1-48`; the generator writes a
comparison file and never overwrites the backend artifact.

### 2.4 Latest rainfall lookup — `prepare_rain_latest.ipynb`

| Derived value | Formula |
|---|---|
| `actual_sum`, `normal_sum` | sum of daily `Daily Actual` / `Daily Normal` per `(state, YYYY-MM)` |
| `days_present` | count of distinct dates |
| `districts` | count of distinct districts |
| `departure` | `(actual_sum − normal_sum) / normal_sum` |
| `is_complete` | `days_present == days_in_month` |

Schema and caveats: `project_context/dataProcessing_README.md:242-302`. Only rows
with `is_complete: true` are used at runtime.

### 2.5 Coverage report — `coverage_report.py`

This script recomputes model statistics to classify support, and writes
`project_context/state_district_coverage_README.md`,
`dataProcessing/data_used/coverage_report.json`, and `district_coverage.csv`.

| Derived value | Formula / rule | Code |
|---|---|---|
| Dengue tier **A** (Validated) | state is modeled **and** `test_rows >= 5` **and** per-state log-MAE `<= 1.5` | `coverage_report.py:456-463` |
| Tier **B** (Supported) | modeled, not A, and `train_rows >= 12` **and** `supported_months >= 4` | `:464-468` |
| Tier **C** (Thin) | modeled but fails B | `:469-470` |
| Tier **D** (Unsupported) | absent from `seasonal_table` | `:456-457` |
| `supported_months` | count of calendar months with `>= 2` training years | `:437-440` |
| `median_support` | median of per-month training-row counts | `:482-484` |
| `modeled_months` | count of distinct months in training rows | `:441` |
| `possible_cells` | `modeled_states × 12` | `:500` |
| Cholera tier A/B/C/D | artifact status `complete → A`, `partial → B`, any other status (including `insufficient_history`) `→ C`, state not in artifact `→ D`; `supported_months` counts monthly entries with `observations >= 2` | `:509-546` |
| Rain quality | per month `complete_count / total_count`; model states with no runtime rain row; states with fewer runtime districts than raw districts; duplicate spellings | `:351-410` |
| District readiness | `both = dengue_districts ∩ rain_districts` per state; totals are sums of distinct district names | `:561-602` |
| Form option counts | regex parse of `frontend/src/data/districts.ts` arrays | `:605-622` |
| `predicted_districts` | hard-coded `0` — predictions are state-level only | `:599` |

Thresholds live at `coverage_report.py:62-67`. Note `coverage_report.py --check`
currently reports the generated outputs as stale (`WHAT_I_DID.md:284-286`);
that is a known, unrelated issue.

---

## 3. Runtime forecast derivation

### 3.1 Dengue — `backend/src/app/services/dengue_data.py`

```
state_key     = normalize_state(state)        # trim, lower, & → and, collapse spaces, NAME_MAPPING
baseline_log  = seasonal_table[(state_key, month)] or month_fallback[month] or overall_mean
departure     = explicit rain_prev_departure
                or get_rain_prev_departure(state, year, month)   # previous month, is_complete only
clipped       = clip(departure, −1, 2)
predicted_monthly = expm1(baseline_log + intercept + slope × clipped)
predicted_horizon = predicted_monthly × days / days_in_month(year, month)
```

Code: `dengue_data.py:42-52` (fallback chain), `:55-67` (rain adjustment),
`:74-98` (horizon prorating). `get_rain_prev_departure` resolves `month − 1`
(with year rollover) and returns `None` unless the row is complete and has a
departure (`helpers/rain.py:30-48`). `seasonality_for_state` returns the 12
`expm1(baseline_log)` values used by the charts (`dengue_data.py:120-121`).
`baseline_log_cases` also returns a `baseline_source` of `state_month`,
`month_fallback`, or `overall`; `predicted_cases_for_state_month` returns
`adjustment_applied` (true when a departure was supplied). Both are informational
labels, not additional calculation steps.

For the India map, `predicted_dengue_cases(year, month)` applies the same
state-month prediction to every state in the seasonal table, with a fresh
rainfall lookup per state, and returns `{state, predicted_cases,
adjustment_applied}` (`dengue_data.py:101-117`). It is exposed by
`GET /api/analytics/dengue-states`; `GET /api/analytics/dengue-seasonality`
returns the 12 month-indexed baseline values
(`backend/src/app/routers/analytics.py:16-41`).

### 3.2 Cholera — `backend/src/app/services/cholera.py`

Status is decided before any number is emitted:

```
state not in artifact          → unknown_state,   predicted = None
total_observed_state_months=0  → no_data,          predicted = None
total < 5                      → insufficient_history, predicted = None
monthly entry has ≥2 observations and non-null mean_cases
                               → available,       predicted = mean_cases
otherwise                      → month_not_observed, predicted = None
```

If `days` is supplied and a prediction exists:

```
forecast_cases = predicted × days / days_in_month(month, year)
```

`calculate_cholera` returns `status`, `predicted_cases` (monthly),
`forecast_cases` (horizon), `observations`, `coverage_pct`, and
`fallback_reason` (`:186-275`). `cholera_expected_cases_for_horizon` returns
`None` unless status is `available`, so no partial estimate is ever shown
(`:278-293`).

### 3.3 Horizon splitting and forecast aggregation — `demand_plan.py`

`month_segments(start, days)` splits `[start, start+days)` into
`(year, month, segment_days)` covering whole calendar months; the last segment
may be partial (`:28-45`). For each segment the matching model is called and its
horizon cases added:

```
expected_cases = Σ segment_cases
```

Segment statuses are combined by severity order
`available < month_not_observed < insufficient_history < no_data < no_model`
(`:48-54, 95-100`). **If any segment is not `available`, the whole forecast is
withheld** (`None`) — a partial sum is never presented as a complete forecast
(`:105-110`). Dengue segments always report `available`; cholera can be
unavailable. Unknown diseases return `no_model`.

---

## 4. Supply plan: per disease–medicine row

`build_supply_plan` (`demand_plan.py:136-317`) is the single source of truth for
all three UI pages.

| Output field | Derived from | Calculation | Code |
|---|---|---|---|
| `required` | `expected_cases`, `applies_to_share`, `per_case` | `ceil(expected_cases × share × per_case)` when both inputs exist; else `null` | `:187-192` |
| `gap` | `required`, `on_hand` | `max(0, required − on_hand)`; `null` if `required` is `null` | `:195` |
| `days_of_cover` | `required`, `on_hand`, `days` | `daily_use = required / days`; `on_hand / daily_use`; `null` if `required <= 0` or `days <= 0` | `:127-133, 194` |
| `status` | `per_case`, forecast, cover | priority: `per_case = NULL → needs_rate`; forecast unavailable → `no_forecast`; else cover thresholds | `:197-202` |
| `on_hand` | `medicines.quantity` | `int(quantity or 0)` | `:153` |

**Cover status thresholds (backend):** `required <= 0 → good`; `days_of_cover
>= 30 → good`; `>= 14 → watch`; otherwise `critical`; `days_of_cover = null`
with positive required → `critical` (`_cover_status`, `:113-124`).

---

## 5. Supply plan: medicine-level aggregation

Per medicine (across all its diseases), `demand_plan.py:246-308` computes:

| Output field | Derivation | Calculation |
|---|---|---|
| `outbreak` | sum of per-disease `required` | `Σ ceil(cases × share × per_case)` over rated, forecastable rows; rounding happens **per disease before summing** (`:228, 251`) |
| `baseline` | `yearly_sales` | `ceil(yearly_sales / 365 × days)`; `null` when `yearly_sales` is `NULL` (`:253-259`) |
| `has_no_baseline` | `yearly_sales is NULL` | boolean (`:256, 259`) |
| `has_unrated` | any rate with `per_case = NULL`, or no rates at all | boolean (`:172-174, 222-223`) |
| `has_no_forecast` | any linked disease forecast unavailable | boolean (`:224-225`) |
| `has_rated` | at least one rated, forecastable disease | boolean (`:227`) |
| `required` | baseline + outbreak, with withholding rules | see decision table below (`:261-272`) |
| `gap` | combined `required` vs shared stock | `max(0, required − on_hand)`; `null` if `required` is `null` (`:274-279`) |
| `days_of_cover` | combined requirement | `on_hand / (required / days)` (`:280`) |
| `status` | flags then cover | `has_unrated → needs_rate`; else `has_no_forecast → no_forecast`; else cover thresholds (`:282-287`) |
| `diseases` | linked diseases | sorted dengue first, then cholera, then name (`:298-301`) |

Decision table for combined `required`:

| Condition | Result |
|---|---|
| `yearly_sales` is `NULL` and no unrated/forecast-less disease and at least one rated disease | `outbreak` only (normal usage excluded) |
| `yearly_sales` is `NULL` and anything is incomplete | `null` (withheld) |
| `yearly_sales` present and anything is incomplete, or no rated disease | `null` (withheld) |
| `yearly_sales` present and everything is complete | `baseline + outbreak` |

Returned plan also includes `year`, `month`, `days`, `state`, per-disease
`expected_cases` / `status` / `reason` (`:230-244, 310-317`). Diseases are sorted
dengue → cholera → name (`:231-234`); medicines sorted case-insensitively by
name (`:247`). Inactive (retired) medicines are excluded from the plan
(`:149-151`).

---

## 6. Frontend derivation and presentation

### 6.1 Cover badges — `frontend/src/lib/cover.ts`, `CoverStatus.tsx`

| Derived value | Calculation | Code |
|---|---|---|
| Displayed days | `max(0, floor(days_of_cover))` | `cover.ts:89-95, 118-123` |
| Badge level | uses backend `status` (`good` / `watch` / `critical`); anything else → `unknown` | `cover.ts:27-30` |
| Preview level (add/remove stock) | recomputed from days: `>= 30 good`, `>= 14 watch`, else `critical`, `null/non-finite → unknown` | `cover.ts:18-25` |
| `surplusUnits` | `max(0, on_hand − required)`; `null` if required unknown | `cover.ts:97-98, 126-127` |
| Unknown reason | `needs_rate → "Set a per-case rate"`; `no_forecast → "Forecast unavailable"` | `cover.ts:32-36, 129-145` |
| Badge bar width | `max(4, min(100, round(days / 30 × 100)))` | `CoverStatus.tsx:54` |

`TARGET_DAYS = 30` is duplicated in backend and frontend
(`demand_plan.py:23`, `cover.ts:18`); both must stay in sync.

### 6.2 Dashboard — `frontend/src/pages/DashboardPage.tsx`

| Derived value | Calculation | Code |
|---|---|---|
| Forecast cases (banner) | `Σ expected_cases` over diseases whose forecast is available; displayed with 1 decimal; disease-level, not medicine-level | `:170-175, 246-252` |
| Short items | count of medicines with `gap > 0` | `:176, 253-261` |
| Runout risk | count with `status === 'critical'` | `:177, 262-270` |
| Setup gaps | count with `has_unrated || has_no_forecast` | `:179-181, 271-279` |
| Readiness banner | priority: no medicines → setup; any critical → risk; any setup gap → setup; any short or watch → watch; else ready | `:192-210` |
| Restock priorities | top 5 short medicines, sorted by fewest `days_of_cover` (`null = +∞`), tie-break largest gap | `:282-289` |
| Needs setup | top 5 setup medicines, unrated first, then name ascending | `:315-321` |
| Restock subtitle | `Normal use {baseline} + outbreak {outbreak}`; or `Excludes normal usage` when `has_no_baseline` | `:291-296` |
| Forecast availability note | `"N of M forecasts available"` when only some diseases have forecasts | `:183-190` |
| Month selector options | 16 options: current month − 12 through current month + 3, key `YYYY-MM`; default is the current month; plan start is `${monthKey}-01` | `:40-56, 122-145` |
| Horizon options | 15 / 30 / 60 / 90 days (Inventory fixes 30; Calculator also offers 180 / 365) | `:33-38`, `CalculatorPage.tsx:16-21` |

### 6.3 Inventory — `frontend/src/pages/InventoryPage.tsx`

| Derived value | Calculation | Code |
|---|---|---|
| Medicines metric | all medicine records, including retired | `:566-570` |
| Below target | count of plan medicines with `gap > 0` (current month, 30-day horizon) | `:499, 510, 572-575` |
| Need a rate | count of **active** medicines with no rates or any `per_case === null` | `:504-509, 578-581` |
| Retired with stock | `!is_active && quantity > 0` — warning only; retired stock is not in the plan | `:511-513` |
| Stock preview | `quantity + amount` (add) or `quantity − amount` (remove) | `:476-481` |
| After-stock cover | `preview / (targetUnits / 30)`, or `30` when `targetUnits <= 0` | `:483-494` |
| Saved share | `sharePercent / 100` stored; UI displays `round(share × 100)%` | `:247`, `demand.ts:45` |
| Saved yearly usage | `round(Number(input))`, blank → `null` | `:248` |

Quantity validation: positive whole number, and remove amount `<= on_hand`
(`:471-475`).

### 6.4 Calculator — `frontend/src/pages/CalculatorPage.tsx`

| Derived value | Calculation | Code |
|---|---|---|
| Display status | `required === 0 → enough`; `needs_rate` / `no_forecast` / `required === null → cant_calculate`; else `gap > 0 → short`, otherwise `enough` | `:25-35` |
| Items below target | count of rows with `gap > 0` | `:98, 241-244` |
| Items needing a rate | count with display status `cant_calculate` | `:99, 248-250` |
| Calculable count | `items.length − cantCount` | `:100` |
| Start date | `new Date().toLocaleDateString('en-CA')` (today, not editable) | `:52-69` |

The row-level `required`, `on_hand`, `gap` and `cover` come straight from the
backend plan; the Calculator performs no independent arithmetic on them.

### 6.5 Supply-plan table drill-down — `frontend/src/components/SupplyPlanTable.tsx`

This component does not recompute `required` or `gap`; it derives explanatory
and visual values from the backend row.

| Derived value | Calculation | Code |
|---|---|---|
| Display status | `required === 0 → enough`; `needs_rate` / `no_forecast` / `required === null → cant_calculate`; else `gap > 0 → short`, otherwise `enough` | `SupplyPlanTable.tsx:15-25` |
| `stockLastsDays` | `required === 0 → horizonDays`; else `min(floor(days_of_cover), horizonDays)`, clamped at 0; `null` if cover unknown | `:27-31` |
| Stock bar width | `clamp(0, 100, days / horizonDays × 100)` | `:64-68` |
| Bar colour | `gap > 0` and `days < 14 → danger`; `gap > 0 → warning`; else accent | `:69-70` |
| Runout date | `startDate + floor(days_of_cover)` calendar days, formatted `Mon D, YYYY`; shown only when there is a gap | `:33-38, 71-86` |
| Applies-to label | `round(share × 100)%` + group name; returns `All cases` when `share >= 1` | `:40-53` |
| Calc-panel share percent | `round(share × 100)`; panel shows `cases × pct% × per_case = required (rounded up)`, then `− on_hand = gap` | `:92-137` |

### 6.6 Charts and formatting

| Derived value | Calculation | Code |
|---|---|---|
| Seasonality X-axis | 12 recent months ending at the **last full month** (not the current partial month) | `SeasonalityChart.tsx:28-38` |
| Seasonality Y value | model baseline for calendar month `index + 1` mapped onto that rolling axis; missing → `0` | `SeasonalityChart.tsx:67-68` |
| Seasonal peak | label of the maximum plotted value (shown only when `> 0`) | `SeasonalityChart.tsx:190` |
| Dengue map max | `max(predicted_cases across states, 1)` | `IndiaDengueMap.tsx:73` |
| Map colour | `cases / max`: `>=0.75`, `>=0.5`, `>=0.3`, `>=0.12`, else lowest of 5 bands | `IndiaDengueMap.tsx:13-27` |
| Top-5 states | sort descending by cases, `slice(0, 5)`; bar width `max(8, round(cases/max × 100))` | `IndiaDengueMap.tsx:74, 176` |
| All number displays | `toLocaleString` with fixed min/max fraction digits (default 0; cases use 1) | `lib/format.ts:1-6` |
| Date/time display | `Intl.DateTimeFormat` (year, short month, day, 2-digit hour/minute); invalid input returned unchanged | `lib/format.ts:8-18` |
| Search normalization | NFKD → strip combining diacritics → lowercase → trim | `lib/search.ts:1-8` |
| Search matching | split query into tokens; every token must appear in the joined searchable fields | `lib/search.ts:15-26` |

Seasonality and map values are labelled "model estimate, not a surveillance
feed" in the UI.

### 6.7 Audit log totals — `backend/src/app/routers/logs.py`, `update_logs.py`

| Derived value | Calculation | Code |
|---|---|---|
| Changed fields | for each label, compare `before`/`after` after normalizing: strings trimmed, `email` lowercased, `role` mapped `staff → member`; unknown fields ignored | `update_logs.py:13-42` |
| `changed_field_count` | `len(changed_fields)`; empty change set → no log row | `update_logs.py:45-59, 76-77` |
| Per-section `updates` | `count(*)` grouped by section | `logs.py:26-37` |
| Per-section `fields_changed` | `coalesce(sum(changed_field_count), 0)` | `logs.py:30` |
| `total_updates` / `total_fields_changed` | sum of the per-section counts | `logs.py:62-65` |
| `last_updated_at` | `created_at` of the newest entry (entries ordered `created_at desc, id desc`, limit 50) | `logs.py:14-24, 65` |

---

## 7. Constants and thresholds (single-reference table)

| Constant | Value | Where defined | Meaning |
|---|---|---|---|
| `TARGET_DAYS` | 30 | `demand_plan.py:23`, `cover.ts:18` | Stock target and `good` threshold |
| Watch threshold | 14 days | `demand_plan.py:122-124`, `cover.ts:23` | Amber band is 14–29 days |
| Baseline year length | 365 | `demand_plan.py:255` | Fixed denominator for normal-use projection |
| Rain clipping bounds | `[-1, 2]` | `dengue_model.json` → `dengue_data.py:25, 65` | Bounds rainfall departure adjustment |
| Dengue train cut-off | 2019 | training notebook, `coverage_report.py:62` | Time-based train/test split |
| Cholera min state-months | 5 | `generate_cholera_model.py:78`, `cholera.py:183` | Minimum history to attempt a forecast |
| Cholera min monthly obs | 2 | `generate_cholera_model.py:79`, `cholera.py:237` | Minimum observations for `mean_cases` |
| Cholera coverage step | `distinct_months / 12 × 100`, 2 dp | `generate_cholera_model.py:275-277` | Artifact `coverage_pct` |
| Coverage tier A | `test_rows >= 5` and log-MAE `<= 1.5` | `coverage_report.py:64-65` | Validated dengue state |
| Coverage tier B | `train_rows >= 12` and `supported_months >= 4` | `coverage_report.py:66-67` | Supported dengue state |
| Horizon API bounds | `15..365` days | `routers/supply_plan.py:16` | Plan horizon validation |
| Stock movement reasons | `add`, `remove`, `set`, `correction` | migration `007` | Allowed ledger reasons |

---

## 8. Worked examples

### 8.1 Per-disease row

Input: 1,000 expected dengue cases; `share = 0.20`; `per_case = 2`; `on_hand = 100`; horizon 30 days.

```
required      = ceil(1000 × 0.2 × 2) = 400
gap           = max(0, 400 − 100)   = 300
daily_use     = 400 / 30            = 13.33 units/day
days_of_cover = 100 / 13.33         = 7.5 days
status        = critical            (7.5 < 14)
display days  = floor(7.5)          = 7d
```

### 8.2 Medicine-level with normal-use baseline

Input: `yearly_sales = 1200`; two diseases with `required` 120 and 20
(each already ceiled); `on_hand = 250`; horizon 30 days.

```
outbreak      = 120 + 20                     = 140
baseline      = ceil(1200 / 365 × 30)        = ceil(98.63) = 99
required      = 99 + 140                     = 239
gap           = max(0, 239 − 250)            = 0
days_of_cover = 250 / (239 / 30)             = 31.38 days → good
```

If `yearly_sales` were `NULL`, the baseline would be omitted and `required`
would be `140` (outbreak only). If either disease were unrated or had no
forecast, `required` would be `null` and the UI would show a setup gap.

---

## 9. Invariants and caveats (important when explaining to others)

1. **Missing data is never invented.** `NULL per_case` → `needs_rate`; unavailable
   forecast → `no_forecast`; any partial forecast segment withholds the whole
   horizon number. Cholera `NULL` means "month not observed", not zero cases.
2. **Units are never summed across medicines.** Tablets, litres and sets cannot
   be added; dashboard/inventory medicine metrics are counts of medicines, not
   summed units.
3. **Forecast cases are disease-level**; short items / runout risk / setup gaps
   are medicine-level. Do not compare them one-to-one.
4. **Rounding happens at specific points.** `ceil` on outbreak rows and baseline;
   `floor` only for displayed cover days; `round` for saved yearly usage and
   coverage percentages. No rounding is applied to `days_of_cover` in the API.
5. **The plan uses one shared stock quantity** per medicine against combined
   normal-use + outbreak demand; retired medicines are excluded entirely.
6. **Rainfall adjustment is silent fallback.** A missing, incomplete, or
   null-departure previous-month row means no adjustment, not an error.
7. **Per-case values are provisional planning assumptions**, not clinical
   prescriptions; the forecast is a model estimate, not a surveillance feed.
8. **`applies_to` group labels do not change the math** — only `share` does.
9. **`TARGET_DAYS` is duplicated across backend and frontend**; changing one
   without the other produces inconsistent badges.
10. **Coverage report staleness is known** and unrelated to the backend plan.

---

## 10. Source map

| Concern | File |
|---|---|
| Per-disease and per-medicine plan math | `backend/src/app/services/demand_plan.py` |
| Dengue runtime forecast | `backend/src/app/services/dengue_data.py` |
| Cholera runtime forecast + statuses | `backend/src/app/services/cholera.py` |
| Previous-month rainfall lookup | `backend/src/app/services/helpers/rain.py` |
| Plan endpoint / horizon resolution | `backend/src/app/routers/supply_plan.py` |
| Dengue data prep, training, latest rain | `dataProcessing/prepare_dengue_data.ipynb`, `train_dengue_model.ipynb`, `prepare_rain_latest.ipynb` |
| Cholera artifact generation | `dataProcessing/cholera/generate_cholera_model.py` |
| Coverage classification | `dataProcessing/coverage_report.py` |
| Audit diff and totals | `backend/src/app/update_logs.py`, `backend/src/app/routers/logs.py` |
| Analytics endpoints (map + seasonality data) | `backend/src/app/routers/analytics.py` |
| Badge/cover logic | `frontend/src/lib/cover.ts`, `frontend/src/components/CoverStatus.tsx` |
| Dashboard counts and sorting | `frontend/src/pages/DashboardPage.tsx` |
| Inventory counts and previews | `frontend/src/pages/InventoryPage.tsx` |
| Calculator counts | `frontend/src/pages/CalculatorPage.tsx` |
| Calculator drill-down table + calculation panel | `frontend/src/components/SupplyPlanTable.tsx` |
| Map and seasonality derivation | `frontend/src/components/IndiaDengueMap.tsx`, `SeasonalityChart.tsx` |
| Share labels/defaults | `frontend/src/lib/demand.ts` |
| Number/date and search transforms | `frontend/src/lib/format.ts`, `frontend/src/lib/search.ts` |
| UI semantics by page | `project_context/dashboard_inventory_calculator_readme.md` |
| Pipeline operation | `project_context/dataProcessing_README.md` |
| Coverage interpretation | `project_context/state_district_coverage_README.md` |
