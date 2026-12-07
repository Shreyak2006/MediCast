# MediCast Project Context: dataProcessing, Backend, and Frontend

This document explains how the data-processing pipeline works, how the backend works, how the frontend consumes the backend, and exactly which data-processing output the backend uses.

> **Supply planning changed in migration 006.** The current model is one disease
> with many medicines, per-disease rates in `medicine_demand_rates`, an optional
> `medicines.yearly_sales` normal-use baseline, and a disease-grouped
> `GET /api/supply-plan` response. Sections below that describe
> `POST /api/calculate`, `services/index.py`, `UNITS_PER_CASE`, or
> `/api/inventory/cover` are historical. See section 3 for the current contract.

## 1. Repository overview

```text
MediCast/
├── dataProcessing/     # Offline data cleaning, modelling, and model export
├── backend/            # FastAPI application
├── frontend/           # React web UI (section 4)
└── project_context/    # This documentation
```

The implementation record for Profile update history logs, the new Settings page, and dark mode lives in [`PLAN_update_history_settings_theme.md`](PLAN_update_history_settings_theme.md).

For what the Dashboard, Inventory, and Calculator pages display and where each value comes from, see [`pages_README.md`](pages_README.md).

For which states and districts the models actually cover, the tier rules, and how the counts are regenerated, see [`state_district_coverage_README.md`](state_district_coverage_README.md).

The important boundary is:

- `dataProcessing/` produces the trained dengue model and the latest rainfall table.
- Both JSON files are copied into `backend/`.
- The backend loads the copied files at startup and never runs pandas or scikit-learn.

---

## 2. dataProcessing

`dataProcessing/` contains the raw source data, notebooks for cleaning and training, and generated data/model files.

For a deeper, task-oriented guide — how to run each notebook, add new dengue or rainfall data, retrain, and publish artifacts to the backend — see [`dataProcessing_README.md`](dataProcessing_README.md). This section remains the concise reference for what the pipeline produces.

To add a second disease (for example TB) to the pipeline and backend, see [`add_disease_README.md`](add_disease_README.md).

### 2.1 Folder contents

```text
dataProcessing/
├── original/
│   ├── Final_data.csv
│   ├── daily-rainfall-data-district-level.csv
│   └── 2026_district_wise_rain_data.csv
├── processed/
│   └── Final_data_filtered.csv        # legacy notebook output
├── data_used/
│   ├── dengue_monthly.csv             # cleaned monthly training table
│   ├── dengue_model.json              # trained model export
│   └── rain_latest.json               # latest state-month rainfall
├── one.ipynb                          # existing exploratory/legacy notebook
├── prepare_dengue_data.ipynb          # dengue/rain training-data preparation
├── train_dengue_model.ipynb           # model training notebook
└── prepare_rain_latest.ipynb          # latest 2026 rainfall preparation
```

The current pipeline writes its outputs to `data_used/`. The `processed/` folder contains the older `Final_data_filtered.csv` and is not used by the backend.

### 2.2 Raw data

1. `original/Final_data.csv`
   - Dengue and other disease case records.
   - Columns include `state_ut`, `district`, `Disease`, `Cases`, `Deaths`, `day`, `mon`, `year`, latitude/longitude, and environmental fields.
   - The pipeline keeps only rows where `Disease == "Dengue"`.

2. `original/daily-rainfall-data-district-level.csv`
   - Daily district-level rainfall.
   - Columns include `date`, `state_name`, `district_name`, `actual`, `normal`, and `deviation`.
   - The pipeline keeps only `date`, `state_name`, `actual`, and `normal`.

3. `original/2026_district_wise_rain_data.csv`
   - Daily district-level rainfall for 2026.
   - Columns include `State`, `District`, `Date`, `Daily Actual`, and `Daily Normal`, plus weekly, cumulative, and monthly summaries that are ignored.
   - The latest-rainfall notebook keeps only the state, district, date, daily actual, and daily normal columns.

### 2.3 `prepare_dengue_data.ipynb`

This notebook builds `data_used/dengue_monthly.csv`.

Processing steps:

1. Load the dengue file, drop the unnamed index column, and keep only `Disease == "Dengue"`.
2. Convert `Cases` to numeric and drop invalid values such as `3/1`.
3. Normalize state and district names:
   - trim whitespace
   - lowercase
   - replace `&` with `and`
   - apply the shared name mapping
4. Drop exact duplicate rows.
5. Collapse repeated outbreak reports:
   - rows with the same state, district, day, month, and year are treated as one outbreak
   - keep the row with the highest `Cases`
6. Aggregate dengue cases by state and month (`YYYY-MM`).
7. Load rainfall data and drop rows missing `actual` or `normal`.
8. Aggregate rainfall by state and month.
9. Attach the previous month's rainfall (`M - 1`) to each state-month row.
10. Inner-join dengue and rainfall on state and month.
11. Save the final monthly table.

Output:

```text
dataProcessing/data_used/dengue_monthly.csv
```

Current output shape and coverage:

- 700 rows
- 32 state names
- 152 distinct months
- Month range: `2009-07` through `2022-06`

Columns:

| Column | Meaning |
|---|---|
| `state` | Normalized state name |
| `month` | Month in `YYYY-MM` format |
| `cases` | Total reported dengue cases for that state-month |
| `rain_prev_actual` | Previous month's total actual rainfall |
| `rain_prev_normal` | Previous month's total normal rainfall |
| `rain_prev_departure` | Previous month's rainfall departure from normal |

The notebook does not fill missing state-month combinations with zero. Months without a dengue report are absent.

### 2.4 `train_dengue_model.ipynb`

This notebook reads `data_used/dengue_monthly.csv` and produces `data_used/dengue_model.json`.

Model design:

1. Drop rows missing `cases` or `rain_prev_departure`.
2. Add `year`, `month_num`, and `log_cases = log1p(cases)`.
3. Split by time:
   - training: year `<= 2019`
   - testing: year `> 2019`
   - current split: 618 training rows and 82 test rows
4. Build a seasonal baseline using training data only:
   - mean `log_cases` for each `(state, month_num)`
   - fallback to the mean for that month across all states
   - final fallback to the overall training mean
5. Fit a weather adjustment on training residuals:
   - target: `log_cases` minus the baseline prediction
   - feature: `rain_prev_departure` clipped to `[-1, 2]`
   - model: scikit-learn `LinearRegression`
6. Compare the baseline and weather-adjusted predictions on the test set.

Current test errors:

| Method | MAE on log cases | MAE on cases |
|---|---:|---:|
| Seasonal baseline | 1.2598 | 146.43 |
| Baseline + weather adjustment | 1.2573 | 146.25 |

The saved model is plain JSON. It contains:

- `seasonal_table`: list of `{state, month_num, mean_log_cases}` entries
- `month_fallback`: month-level fallback means
- `overall_mean`: overall training mean of `log_cases`
- `slope`: weather regression slope
- `intercept`: weather regression intercept
- `clip_bounds`: `[-1.0, 2.0]`
- `train_end_year`: `2019`
- `test_errors`: MAE values for both methods

No backend code is imported or executed by these notebooks.

### 2.5 `prepare_rain_latest.ipynb`

This notebook builds `data_used/rain_latest.json` from the 2026 district-level rainfall file.

Processing steps:

1. Load the raw 2026 CSV and print all column names.
2. Match the needed columns case-insensitively: state, district, date, daily actual, and daily normal.
3. Ignore weekly, cumulative, and month-to-date columns.
4. Normalize state names with the same helper and mapping used by the dengue preparation notebook.
5. Convert rainfall values to numeric and remove duplicates.
6. Aggregate by state and month:
   - `actual_sum`
   - `normal_sum`
   - `days_present`
   - `districts`
   - `departure`
   - `is_complete`
7. Save the state-month records as JSON.

Current output:

- 152 state-month records
- Month range: `2026-08` through `2026-11`
- Latest month present: `2026-11`
- Completeness is based on `days_present == days_in_month`

Only complete state-months are used for the backend's automatic rainfall lookup.

---

## 3. Backend

The backend is a FastAPI application under `backend/src/app/`. Authentication, organizations, join requests, update history, inventory, and per-case demand rates live in PostgreSQL (sections 3.7–3.9). Case forecasts come from JSON model artifacts copied from `dataProcessing/` (sections 3.2–3.6). Hand-run SQL migrations live under `backend/src/app/migrations/`.

The current planning model is **one disease with many medicines**. A physical
stock item such as ORS keeps one quantity and can have one demand rate per
disease in `medicine_demand_rates`. See section 3.7 for the full contract.

### 3.1 Structure

```text
backend/src/app/
├── main.py                    # FastAPI app setup and router registration
├── config.py                  # DATABASE_URL settings (pydantic-settings, reads .env)
├── db.py                      # psycopg connection helper (dict rows, commit/rollback)
├── security.py                # PBKDF2 password hashing, bearer tokens, join codes
├── dependencies.py            # get_token / get_current_user / get_admin_user guards
├── auth_state.py              # Builds the shared user/org/role/members response
├── schemas.py                 # Pydantic request/response models
├── inventory_repo.py          # PostgreSQL inventory queries, scoped by hospital
├── update_logs.py             # Update-log diff and insert helpers
├── data/
│   ├── dengue_model.json      # Copy of the trained model
│   └── rain_latest.json       # Copy of the latest rainfall table
├── migrations/
│   ├── 001_init.sql / .down.sql
│   ├── 002_hospital_details.sql / .down.sql
│   ├── 003_auth_join_requests.sql / .down.sql
│   ├── 004_update_logs.sql / .down.sql
│   ├── 005_inventory_persistence.sql / .down.sql
│   ├── 006_supply_demand.sql / .down.sql
│   └── 007_yearly_sales_and_remove_reason.sql / .down.sql
├── routers/
│   ├── inventory.py           # Stock list, add/remove, medicine create, rate edit
│   ├── supply_plan.py         # GET /api/supply-plan
│   ├── auth.py                # Signup, login, logout, /me, password change
│   ├── organizations.py       # Create, join, read, edit, leave
│   ├── admin.py               # Join requests and member management
│   ├── logs.py                # GET /api/logs/me
│   └── analytics.py           # Dengue map and seasonality endpoints
└── services/
    ├── supply_catalog.py      # Canonical medicines and provisional rates
    ├── demand_plan.py         # Per-disease supply-plan engine
    ├── dengue_data.py         # Dengue model and horizon forecast
    ├── cholera.py             # Cholera model and horizon forecast
    └── helpers/
        └── rain.py            # Latest rainfall lookup
```

### 3.2 Which dataProcessing outputs are used?

The backend uses three data-processing artifacts:

```text
dataProcessing/data_used/dengue_model.json
        |
        | copied to
        v
backend/src/app/data/dengue_model.json

dataProcessing/data_used/rain_latest.json
        |
        | copied to
        v
backend/src/app/data/rain_latest.json

dataProcessing/cholera/processed/cholera_model.json
        |
        | copied to
        v
backend/src/app/data/cholera_model.json
```

The backend does **not** read the raw CSV files or `dengue_monthly.csv` at runtime. It only reads the copied JSON files.

The copies exist so the backend is self-contained and does not need access to `dataProcessing/` when deployed.

Dengue model fields actively used by the backend:

| Field | Use |
|---|---|
| `seasonal_table` | Look up the state-month baseline |
| `month_fallback` | Fallback when a state-month pair is missing |
| `overall_mean` | Final fallback when the month is also missing |
| `slope` | Weather adjustment |
| `intercept` | Weather adjustment |
| `clip_bounds` | Clamp rainfall departure before adjustment |

The fields `train_end_year` and `test_errors` are stored in the model JSON but are not needed for backend predictions.

Rainfall fields used by the backend:

| Field | Use |
|---|---|
| `state` | State lookup key after name normalization |
| `month` | Month lookup key (`YYYY-MM`) |
| `departure` | Previous-month rainfall departure |
| `is_complete` | Only complete months are allowed as lookup results |

The other rainfall fields (`actual_sum`, `normal_sum`, `days_present`, `districts`) are available in the JSON but are not needed by the current calculation.

The cholera model stores `states`, `thresholds` (`min_total_observed_state_months`, `min_monthly_observations`), and a `target` map keyed by state and month. The backend uses the observed state-month mean and refuses to produce a number when the threshold is not met.

### 3.3 Model and rainfall loading

`backend/src/app/services/dengue_data.py` loads the model once at module import time:

```python
MODEL_PATH = Path(__file__).resolve().parent.parent / "data" / "dengue_model.json"

with MODEL_PATH.open(encoding="utf-8") as model_file:
    _DENGUE_MODEL = json.load(model_file)
```

The model is then converted into in-memory lookup structures:

- `_SEASONAL`: `(state, month_num) -> mean_log_cases`
- `_MONTH_FALLBACK`: `month_num -> mean_log_cases`
- `_OVERALL_MEAN`
- `_SLOPE`
- `_INTERCEPT`
- `_CLIP_MIN`, `_CLIP_MAX`

The backend uses only Python's standard library for this: `json`, `math`, and `pathlib`. It does not use pandas or scikit-learn.

Rainfall is loaded the same way in `backend/src/app/services/helpers/rain.py`:

```python
RAIN_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "rain_latest.json"

with RAIN_PATH.open(encoding="utf-8") as rain_file:
    _RAIN_ROWS = json.load(rain_file)
```

The rows are indexed once as `(state, month) -> row`. The helper `get_rain_prev_departure(state, year, month)`:

1. Normalizes the state with `normalize_state` imported from `dengue_data.py`.
2. Computes the previous month, wrapping January to December of the previous year.
3. Looks up the `(state, previous_month)` row.
4. Returns `departure` only when the row exists, `is_complete` is true, and `departure` is not null; otherwise it returns `None`.

### 3.4 Dengue forecast

`services/dengue_data.py` exposes
`dengue_expected_cases_for_horizon(state, month, days, year)`:

```text
baseline_log   = state-month mean, else month fallback, else overall mean
adjusted_log   = baseline_log + intercept + slope × clipped_rain_departure
monthly_cases  = expm1(adjusted_log)
horizon_cases  = monthly_cases × days / days_in_selected_month
```

Rainfall is optional. `services/helpers/rain.py` looks up the previous month's
`departure` in `rain_latest.json`; the adjustment applies only when that row is
complete. The dengue model always provides a baseline, so it returns a number
rather than `None`.

### 3.5 Cholera forecast

`services/cholera.py` exposes
`cholera_expected_cases_for_horizon(state, month, days, year)`:

```text
monthly_cases = observed state-month mean
horizon_cases = monthly_cases × days / days_in_selected_month
```

A state-month needs at least two yearly observations. Missing observations are
never zero-filled. Unknown states, insufficient history, and missing months
return `None`, a status such as `unknown_state` or `insufficient_history`, and a
human-readable reason. The planner turns that into `no_forecast` instead of a
quantity.

`calculate_cholera()` remains available for month-level diagnostics and returns
the monthly baseline plus `forecast_cases`, `horizon_days`, and the forecast
status. It no longer returns a stock target or shortfall because those depended
on the removed one-medicine-per-case model.

### 3.6 Request and response schemas

`schemas.py` defines the planning contract:

- `InventoryItem` — `medicine`, `unit`, `quantity`, `is_active`, and a list of
  `DemandRate` rows.
- `DemandRate` — `disease`, optional `per_case` (`null` means set locally),
  `applies_to`, `applies_to_share`, and optional `note`.
- `InventoryUpdate` — `medicine`, positive `quantity`, optional `unit`.
- `MedicineCreate` — `medicine`, optional `unit`.
- `DemandRateUpdate` — `medicine`, `disease`, non-negative `per_case`, and
  `applies_to_share` between 0 and 1.
- `SupplyPlanItem` — one medicine row inside a disease group.
- `SupplyPlanDisease` — `disease`, `expected_cases`, forecast `status`,
  `reason`, and its `items`.
- `SupplyPlanMedicine` — combined requirement for one physical stock item,
  including `diseases`, `has_unrated`, and `has_no_forecast`.
- `SupplyPlanResponse` — `year`, `month`, `days`, `state`, `diseases`, and
  `medicines`.

There is no `CalculationRequest` or `CalculationResult`; those belonged to the
removed `/api/calculate` endpoint.

### 3.7 Inventory, demand-rate, and supply-plan endpoints

Inventory is stored in PostgreSQL and scoped to the signed-in user's hospital.
`backend/src/app/inventory_repo.py` owns the queries, `routers/inventory.py`
handles stock and rate writes, and `routers/supply_plan.py` serves the plan.

- `GET /api/inventory` — any signed-in member; returns active and retired
  medicine rows with units, demand rates, and `yearly_sales`.
- `POST /api/medicines` — any signed-in member; creates a medicine with quantity `0`.
- `POST /api/medicines/retire` — any signed-in member; marks a medicine inactive
  without deleting its stock or movement history.
- `POST /api/inventory` — any signed-in member; adds stock, creating the medicine when it
  does not exist. Writes a `stock_movements` row with reason `add`.
- `POST /api/inventory/remove` — any signed-in member; validates the medicine and
  available quantity (404 / 409 otherwise) and writes reason `remove`.
- `PUT /api/inventory/rates` — any signed-in member; upserts one rate for a
  medicine/disease pair. If the payload includes `yearly_sales`, it also saves
  that value in the same request.
- `PUT /api/inventory/yearly-sales` — any signed-in member; sets or clears a
  medicine's optional normal-use baseline.
- `GET /api/supply-plan?month=YYYY-MM&days=30` — any signed-in member; builds the
  disease-grouped plan for the hospital state.

The planning formula is:

```text
baseline units = ceil(yearly_sales ÷ 365 × days)        # when yearly_sales is set
outbreak units = ceil(expected cases × applies_to_share × units per case)
required units = baseline units + outbreak units        # baseline once per medicine
disease gap    = max(0, required units − on-hand stock)
combined gap   = max(0, summed requirement − one on-hand quantity)
```

`per_case = NULL` produces `needs_rate`; an unavailable forecast produces
`no_forecast`. If `yearly_sales` is `NULL`, `baseline` is `null`,
`has_no_baseline` is `true`, and `required` uses the outbreak component only.
If a medicine is used by more than one disease and any of those rates or
forecasts is missing, the combined requirement and gap are withheld (`null`)
instead of reporting a partial total. Disease tables still show each complete
disease row independently. The baseline is counted once per physical medicine,
never once per linked disease.

Medicine names are matched with `lower(btrim(name))`, matching the unique index.
New organizations receive the canonical catalog from
`inventory_repo.ensure_default_inventory()` at quantity `0`. Retired aggregate
rows stay visible in Inventory but are excluded from the plan. The auth,
organization, and admin endpoints are documented in section 3.9.

Status codes: inventory and plan reads return `401` without a valid session,
mutations return `403` when the caller has no organization, unknown medicines
return `404`, and duplicate creation or over-removal returns `409`. Every add or
remove appends a `stock_movements` row in the same transaction.

### 3.8 Database migrations

The project's PostgreSQL database (`Medicast`) already exists and is managed in pgAdmin. `backend/src/app/migrations/` contains plain SQL migrations that are run by hand from pgAdmin's Query Tool. The backend connects to this database with `psycopg` and reads/writes these tables for authentication, organizations, join requests, update history, and inventory (plus the `sessions` and `join_requests` tables added by migration `003`, `update_logs` added by `004`, inventory persistence added by `005`, demand rates added by `006`, and the `yearly_sales` / `remove`-reason reconciliation added by `007`).

```text
backend/src/app/migrations/
├── 001_init.sql                     # Initial schema: tables, indexes, seeds, updated_at triggers
├── 001_init.down.sql                # Reverses 001_init.sql
├── 002_hospital_details.sql         # Adds pincode and hospital_type to hospitals
├── 002_hospital_details.down.sql    # Reverses 002_hospital_details.sql
├── 003_auth_join_requests.sql       # Nullable hospital_id, sessions, join_requests
├── 003_auth_join_requests.down.sql  # Reverses 003_auth_join_requests.sql
├── 004_update_logs.sql              # Update history table and indexes
├── 004_update_logs.down.sql         # Reverses 004_update_logs.sql
├── 005_inventory_persistence.sql    # yearly_sales, remove reason, cholera, default medicine rows
├── 005_inventory_persistence.down.sql # Reverses the 005 schema changes
├── 006_supply_demand.sql             # units, is_active, medicine_demand_rates, catalog seed
├── 006_supply_demand.down.sql        # Reverses the 006 schema changes
├── 007_yearly_sales_and_remove_reason.sql # Reconciles yearly_sales and remove reason
└── 007_yearly_sales_and_remove_reason.down.sql # Reverses the 007 reconciliation
```

`001_init.sql` creates, in order:

| Table | Purpose |
|---|---|
| `hospitals` | Hospitals with `state`, optional `district`, and a unique `join_code` |
| `diseases` | Disease reference table, seeded with `dengue` and `tb` (`cholera` added by `005`) |
| `users` | Hospital staff with roles (`admin`/`staff`) and unique lowercased emails |
| `medicines` | Per-hospital medicine stock lines; names unique per hospital ignoring case and outer spaces |
| `stock_movements` | Append-only stock audit log (`old_quantity`, `new_quantity`, `change`, `reason`) |

Details:

- All foreign keys use `on delete restrict`.
- Case-insensitive uniqueness uses indexes on `lower(...)`; medicine names per hospital use `lower(btrim(name))`.
- All timestamps are `timestamptz` with `now()` defaults.
- `stock_movements` has no `updated_at` column because rows are append-only; its `change` column is constrained to equal `new_quantity - old_quantity`.
- A single `set_updated_at()` plpgsql function with `before update` triggers keeps `updated_at` current on `hospitals`, `users`, and `medicines`.
- Only `dengue` and `tb` are seeded; no hospitals, users, or medicines are inserted.

`001_init.down.sql` drops the three triggers, the function, and the five tables in reverse dependency order (`stock_movements`, `medicines`, `users`, `diseases`, `hospitals`). It drops nothing else.

`002_hospital_details.sql` adds two columns to `hospitals` for the details collected by the frontend's create-organization form:

| Column | Constraint |
|---|---|
| `pincode` | `not null`, checked against `^[1-9][0-9]{5}$` |
| `hospital_type` | `not null`, checked against `government`, `private`, `clinic` |

`002_hospital_details.down.sql` drops those two columns (and their check constraints) and nothing else.

`003_auth_join_requests.sql` supports the backend-backed auth and join-request flows:

| Change | Purpose |
|---|---|
| `users.hospital_id` becomes nullable | An account is created at signup, before the user creates or joins an organization |
| `sessions` table (`token`, `user_id`, `created_at`) | Stores the opaque bearer tokens issued at login/signup so logout can invalidate them |
| `join_requests` table (`hospital_id`, `user_id`, `status`, `created_at`, `resolved_at`) | Records join requests until an admin approves or rejects them |

`join_requests.status` is constrained to `pending`, `approved`, or `rejected`, and a partial unique index allows only one pending request per `(hospital_id, user_id)` pair. Foreign keys from the new tables cascade on delete.

`003_auth_join_requests.down.sql` drops the two new tables and their indexes, then restores `NOT NULL` on `users.hospital_id`. That last step fails if any user still has no hospital, so those users must be assigned or removed first.

`004_update_logs.sql` adds an append-only `update_logs` table for profile, organization, member, join-request, and password changes. Each row stores the actor snapshot (`actor_user_id`, `actor_name`), a human-readable `section`, `action`, `subject_label`, `summary`, `changed_fields` JSON, and `changed_field_count`. The table has indexes for actor/history reads, hospital-wide reads, and section filtering. `004_update_logs.down.sql` drops only those indexes and the table. Password values and hashes are never written to this table.

`005_inventory_persistence.sql` makes inventory durable and hospital-scoped. It adds `medicines.yearly_sales` (nullable, constrained to `>= 0`), expands `stock_movements.reason` to include `remove`, inserts the `cholera` disease row, and creates the two tracked medicine rows for every existing hospital at quantity `0`. `005_inventory_persistence.down.sql` drops `yearly_sales` and restores the original reason constraint, but intentionally leaves the seeded disease and medicine rows because they may already hold real stock and movements.

`006_supply_demand.sql` replaces the one-medicine-per-case model:

- makes `medicines.unit` required and adds `medicines.is_active`;
- drops `medicines.disease_id`;
- creates `medicine_demand_rates`, unique on `(medicine_id, disease_id)`, with
  `per_case`, `applies_to`, `applies_to_share`, `note`, and `is_active`;
- seeds the canonical catalog and provisional rates for every existing hospital;
- marks the old `Dengue medicines` and `Cholera medicines` rows inactive instead
  of deleting them, preserving any stock or movement history for manual
  transfer.

`006_supply_demand.down.sql` drops `medicine_demand_rates` and restores
`medicines.disease_id` and the nullable `unit`, but intentionally leaves the
catalog medicine rows and their stock in place.

Each file wraps everything in a single transaction (`begin`/`commit`). Files `001`–`006` use plain statements without `if not exists`/`if exists`, so running them twice fails loudly instead of silently skipping. `007_yearly_sales_and_remove_reason.sql` is deliberately idempotent (`if not exists` / `drop constraint if exists`) because it reconciles databases that applied `006` without `005`; it is safe to run more than once.

How to run:

1. In pgAdmin, connect to the server and click the `Medicast` database in the tree to select it.
2. Right-click the database and open **Query Tool**.
3. Open `backend/src/app/migrations/001_init.sql` with the Query Tool's file-open button (or paste its contents) and execute (F5).
4. Verify with `select * from diseases;` — it should return the two seeded rows.
5. Open and execute `002_hospital_details.sql` to add the new hospital columns.
6. Open and execute `003_auth_join_requests.sql` to add the auth and join-request schema.
7. Open and execute `004_update_logs.sql` to add the update-history table.
8. Open and execute `005_inventory_persistence.sql` to add yearly sales, the removal reason, and the default tracked medicine rows.
9. Open and execute `006_supply_demand.sql` to add units, active flags, demand rates, and the canonical catalog.
10. Open and execute `007_yearly_sales_and_remove_reason.sql` to reconcile `yearly_sales` and the `remove` stock-movement reason on databases that skipped 005.
11. To undo, run the `.down.sql` files in reverse order: `007`, then `006`, then `005`, then `004`, then `003`, then `002`, then `001`.

The same files can also be applied from the command line, for example `psql -d Medicast -f backend/src/app/migrations/007_yearly_sales_and_remove_reason.sql`. The active application database has migrations 001–007 applied.

The backend reads the connection string from the `DATABASE_URL` environment variable (or `backend/.env`; see `backend/.env.example`). It defaults to `postgresql://postgres:postgres@localhost:5432/Medicast` for local development. dbmate is not used: these files do not follow dbmate's `<version>_<name>.up.sql` naming and dbmate would add its own `schema_migrations` tracking table. pgAdmin/psql remain the intended workflow.

### 3.9 Authentication, organizations, join requests, and update history

**Configuration and helpers**

- `config.py` reads `DATABASE_URL` with pydantic-settings (environment variable or `backend/.env`).
- `db.py` opens one `psycopg` connection per request using dict rows, committing on success and rolling back on error.
- `security.py` hashes passwords with PBKDF2-HMAC-SHA256 (200,000 iterations, random salt), generates opaque tokens with `secrets.token_urlsafe(32)`, and generates `ORG-XXXXX` join codes.
- `dependencies.py` reads the `Authorization: Bearer <token>` header, resolves the session against the `sessions` table, and exposes `get_current_user` and `get_admin_user` guards.
- `auth_state.py` builds the shared response: current user, organization, role, members, and any pending join code. The database stores roles as `admin`/`staff`; the API maps `staff` to `member` for the frontend.

**Endpoints**

| Method | Path | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/signup` | Public | Create a user with a hashed password and a session; returns token + auth state |
| `POST` | `/api/auth/login` | Public | Verify password and issue a session |
| `POST` | `/api/auth/logout` | Token | Delete the session row |
| `GET` | `/api/auth/me` | Token | Restore the current auth state |
| `PUT` | `/api/auth/me` | Token | Update your own name and email |
| `POST` | `/api/auth/change-password` | Token | Verify the current password and set a new one |
| `POST` | `/api/organizations` | Token, no org | Create a hospital from the form, make the creator admin, return the join code |
| `POST` | `/api/organizations/join` | Token, no org | Verify a code and create a pending join request |
| `GET` | `/api/organizations/me` | Token | Current organization or `null` |
| `PUT` | `/api/organizations/me` | Admin | Edit all organization fields, including the join code |
| `GET` | `/api/organizations/me/members` | Token | Members of the current hospital |
| `POST` | `/api/organizations/me/leave` | Token, member | Clear hospital membership (admins cannot leave) |
| `GET` | `/api/admin/join-requests` | Admin | Pending requests for the admin's hospital |
| `POST` | `/api/admin/join-requests/{id}/accept` | Admin | Add the requester as a staff member and mark the request approved |
| `POST` | `/api/admin/join-requests/{id}/reject` | Admin | Mark the request rejected |
| `PUT` | `/api/admin/members/{id}` | Admin | Edit a member's name, email, and role (cannot demote self) |
| `DELETE` | `/api/admin/members/{id}` | Admin | Remove a member (cannot remove self) |
| `GET` | `/api/logs/me` | Token | Your update history: totals, per-section counts, and latest 50 entries |

**Status codes and rules**

- `401` for a missing/invalid token or bad credentials; `403` for non-admin access to admin routes.
- `404` for an unknown organization code or join request; `409` for a duplicate email, already belonging to an organization, a duplicate pending request, or an already-resolved request.
- Signup creates a user with a `null` `hospital_id`; creating an organization sets it and the `admin` role; accepting a join request sets it and the `staff` role; leaving or being removed clears it and resets the role to `staff`.
- Password changes require the current password; new passwords must be at least 8 characters.
- Admins cannot change their own role to `member`; other members' roles and details can be edited.
- Password hashes are never returned by the API. The only credential returned is the opaque session token on signup/login, which the frontend sends on every subsequent request.

**Update history rules**

- `PUT /api/auth/me`, `PUT /api/organizations/me`, and `PUT /api/admin/members/{id}` diff their before/after values and write a log row only when a tracked field actually changed. Casing-only email changes and `staff`/`member` role label differences are treated as no-ops.
- Member removal, leaving an organization, accepting a join request, rejecting a join request, and changing a password each write one row with a numeric count of `1`.
- Password changes log `section = 'security'`, `action = 'update'`, and `changed_fields = ['Password']`. No password, hash, or token is recorded.
- Log rows are written inside the same request transaction as the data change, so a failed update cannot leave a misleading history entry.
- `GET /api/logs/me` is scoped to the current actor and never exposes other users' history.

---

## 4. Frontend

The frontend is a React + Vite + TypeScript application under `frontend/src/`. It renders stock data, per-disease supply plans, and analytics served by the backend. It contains no model or rainfall logic of its own; the supply plan and India map call the backend endpoints.

**Connection mode (section 4.8):** the frontend is connected to the backend. Auth, organizations, members, admin actions, inventory, demand rates, and supply plans all call the FastAPI API; only the session token is kept in `localStorage`. Inventory and rates are persisted per hospital in PostgreSQL, and the India map and seasonality are computed by the backend from its model artifacts rather than static frontend fixtures.

**Visual system:** a "clinical ledger" direction — warm paper background, deep pine ink, a single teal accent, IBM Plex Sans for interface text and IBM Plex Mono for dates, codes, and measurements. Surfaces use hairline rules and small radii instead of glassy cards. Shared primitives (`PageHeader`, `Panel`, `Field`, `Button`, `IconButton`, `Input`, `Select`, `Notice`, `StatusBadge`, `SearchInput`) live in `components/ui.tsx`; theme tokens live in `tailwind.config.ts` and `index.css`. Data is shown as counts and units rather than percentages. Organization, Profile, Settings, and Inventory are display-first, with compact icons revealing edit forms. A class-based dark palette keeps the same clinical identity rather than inverting it.

### 4.1 Structure

```text
frontend/src/
├── config.ts                # API base URL
├── api/
│   ├── http.ts              # Shared fetch client with bearer token and error mapping
│   ├── types.ts             # Backend shapes -> frontend auth types
│   ├── auth.ts              # Signup, login, session restore, profile/password edits, logout
│   ├── organizations.ts     # Create, edit, join request, leave, remove member
│   ├── admin.ts             # Pending requests, accept/reject, edit member
│   ├── logs.ts              # GET /api/logs/me
│   └── inventory.ts         # Inventory + calculation API calls
├── lib/
│   ├── cover.ts             # Cover labels/thresholds and plan helpers
│   ├── demand.ts            # Disease and applies-to labels
│   ├── format.ts            # Shared number and date formatting
│   └── search.ts            # Accent-insensitive token search helpers
├── components/
│   ├── ui.tsx               # Shared design primitives (headers, panels, fields, buttons)
│   ├── NavBar.tsx           # Shared nav bar and profile dropdown
│   ├── StockLedger.tsx      # Current-stock table with units, rates, and member actions
│   ├── SupplyPlanTable.tsx  # Disease-grouped supply-plan table
│   ├── CoverStatus.tsx      # Cover badge with units needed/surplus
│   ├── CoverageMeter.tsx    # Legacy coverage bar kept for compatibility
│   ├── IndiaDengueMap.tsx   # India choropleth of backend dengue predictions
│   └── SeasonalityChart.tsx # 12-month line chart on the calculator
├── context/
│   ├── auth.ts              # Auth context, user/organization/member types
│   ├── AuthProvider.tsx     # Server-backed auth state; token in localStorage
│   ├── ThemeProvider.tsx    # System/light/dark preference and class application
│   ├── useTheme.ts          # Theme context hook and types
│   └── useAuth.ts           # Context hook
├── data/
│   └── districts.ts         # Static state -> districts map (sample data)
├── types/svg-maps-india.d.ts # Local type shim for @svg-maps/india
├── pages/
│   ├── LandingPage.tsx      # Public hero page
│   ├── LoginPage.tsx        # Login form
│   ├── SignupPage.tsx       # Signup form
│   ├── OrganizationPage.tsx # Create or join an organization
│   ├── OrganizationInfoPage.tsx # Display-first organization record with compact edit mode
│   ├── DashboardPage.tsx    # Disease-grouped supply plan + backend dengue map
│   ├── InventoryPage.tsx    # Stock, units, per-case rate editor, and restock queue
│   ├── CalculatorPage.tsx   # One disease’s plan + backend seasonality chart
│   ├── ProfilePage.tsx      # Display-first account info, edit icon, and update history
│   ├── SettingsPage.tsx     # Password form and appearance preference
│   └── AdminPage.tsx        # Member list, join-request dialog, search, and row actions
├── App.tsx                  # Routes, guards, and authenticated layout
└── main.tsx                 # ThemeProvider + AuthProvider + router entry point
```

### 4.2 API client

HTTP calls are grouped by feature under `frontend/src/api/`. Every helper calls the backend:

| Function | Endpoint | Use |
|---|---|---|
| `getInventory()` | `GET /api/inventory` | Medicine list, units, and demand rates |
| `getSupplyPlan()` | `GET /api/supply-plan` | Disease-grouped plan for a month/horizon |
| `addMedicine()` | `POST /api/medicines` | Register a new medicine |
| `addInventory()` | `POST /api/inventory` | Add stock for a medicine |
| `removeInventory()` | `POST /api/inventory/remove` | Remove stock for a medicine |
| `updateDemandRate()` | `PUT /api/inventory/rates` | Save units per case, applies-to share, and optional `yearly_sales` |
| `retireMedicine()` | `POST /api/medicines/retire` | Mark a medicine inactive |
| `signup()` / `login()` | `POST /api/auth/signup` / `/login` | Create a session |
| `getMe()` | `GET /api/auth/me` | Restore the current session |
| `updateProfile()` | `PUT /api/auth/me` | Save your name and email |
| `changePassword()` | `POST /api/auth/change-password` | Change your password |
| `logout()` | `POST /api/auth/logout` | End the session |
| `createOrganization()` | `POST /api/organizations` | Create a hospital |
| `updateOrganization()` | `PUT /api/organizations/me` | Save organization details |
| `joinOrganization()` | `POST /api/organizations/join` | Request to join |
| `leaveOrganization()` | `POST /api/organizations/me/leave` | Leave a hospital |
| `updateMember()` | `PUT /api/admin/members/{id}` | Edit a member |
| `removeMember()` | `DELETE /api/admin/members/{id}` | Remove a member |
| `fetchPendingRequests()` | `GET /api/admin/join-requests` | Admin pending list |
| `acceptRequest()` / `rejectRequest()` | `POST /api/admin/join-requests/{id}/accept` / `/reject` | Resolve a request |
| `getMyUpdateLogs()` | `GET /api/logs/me` | Load the signed-in user's update history |

All calls share `api/http.ts`, which attaches the bearer token and surfaces backend error messages. The backend base URL comes from the `VITE_API_BASE_URL` environment variable and defaults to `http://localhost:8000`.

The `SupplyPlan`, `SupplyPlanDisease`, `SupplyPlanMedicine`, `SupplyPlanItem`, `InventoryItem`, and `DemandRate` types in `api/inventory.ts` mirror the backend models.

### 4.3 Calculator flow

`CalculatorPage` works as follows:

1. The form collects a disease (`dengue` or `cholera`), a month from the last 12 complete months, and a planning horizon (15, 30, 60, 90, 180, or 365 days).
2. On submit it calls `getSupplyPlan({ month, days })` and stores the whole response.
3. It selects the chosen disease from `plan.diseases` and renders the same `SupplyPlanTable` used on the Dashboard.
4. The result panel shows expected cases (or the forecast reason), items below target, items needing a rate, and the disease’s medicine rows.
5. A `SeasonalityChart` below the result shows the 12-month dengue pattern from `GET /api/analytics/dengue-seasonality`. It is shown for dengue only and does not change the plan request.
6. Changing the disease, month, or horizon clears the previous result until the next submit.

### 4.4 Planning inputs

The UI sends only `month` and `days`. The backend reads the organization state from PostgreSQL and chooses the forecast. There is no medicine-name selector, no current-stock input, and no yearly-sales input. On-hand stock comes from Inventory, and per-case values come from the rate editor. If the forecast is unavailable, the plan row shows **No forecast** rather than a quantity.

### 4.5 CORS

The backend enables `CORSMiddleware` in `main.py` with `allow_origins=["*"]`, so the Vite dev server (default `http://localhost:5173`) can call the API directly without a proxy.

### 4.6 Authentication and organization flow

Authentication and organization management are backed by the API and PostgreSQL. An opaque bearer token is stored in `localStorage` under `medicast.token`; `AuthProvider` restores the session with `GET /api/auth/me` on startup. Passwords are hashed with PBKDF2, sessions live in the `sessions` table, and join requests live in `join_requests` until an admin approves or rejects them.

Routes and access rules:

| Route | Access | Purpose |
|---|---|---|
| `/` | Public | Landing page with Login and Sign Up buttons |
| `/login` | Public | Email and password form |
| `/signup` | Public | Name, email, and password form |
| `/organization` | Logged in, no organization | Choose Create Organization or Join Organization; redirects to `/dashboard` if one already exists |
| `/dashboard` | Logged in + organization | Disease-grouped supply plan + backend dengue map |
| `/inventory` | Logged in + organization | Members can view, add/remove stock, and edit per-case rates |
| `/calculator` | Logged in + organization | One disease’s supply plan + backend seasonality chart |
| `/profile` | Logged in + organization | Display-first account details, edit icon for name/email, and update history |
| `/settings` | Logged in | Password form and System/Light/Dark appearance control; no organization required |
| `/organization-info` | Logged in + organization | Display-first organization record; admins edit via icon, members can leave |
| `/admin` | Logged in + organization + admin role | Join requests and member editing/removal |

Guards live in `App.tsx`:

- `RequireAuth` redirects unauthenticated users to `/login`.
- `AuthLayout` renders the shared NavBar and page container for every authenticated route, including `/organization` and `/settings`.
- `RequireOrganization` redirects logged-in users without an organization to `/organization` for all organization-dependent pages. `/settings` deliberately sits outside this guard so password and appearance changes work before joining an organization.
- `AdminOnly` redirects non-admins from `/admin` to `/dashboard`.

Dashboard, Inventory, and Calculator share the disease-first supply model: Dashboard and Calculator read `GET /api/supply-plan`, while Inventory reads and writes stock plus per-case rates. `AuthLayout` wraps all of them with the shared NavBar and page container.

Client-side validation:

- Login requires a non-empty email and password.
- Signup requires a non-empty name, a non-empty email, and a password.
- Email must match a basic `name@domain.tld` pattern.
- Password must be at least 8 characters, including on the change-password form.
- Organization edits require a name, code, state, district, a 6-digit pincode, and a hospital type.
- Member edits require a name and email; an admin's own role selector is disabled.
- The backend re-validates every field and returns readable errors for invalid credentials, duplicate emails, unknown codes, and duplicate requests.

Auth state shape (returned by `GET /api/auth/me` and the signup/login responses):

```ts
{
  user: { id: string; name: string; email: string } | null
  organization: {
    id: string
    name: string
    code: string
    state?: string
    district?: string
    pincode?: string
    hospital_type?: 'government' | 'private' | 'clinic'
  } | null
  role: 'admin' | 'member' | null
  members: Array<{ id: string; name: string; email: string; role: 'admin' | 'member' }>
  pendingJoinCode: string | null
}
```

Only the token is persisted in `localStorage`; everything else is fetched from the server on startup and after changes. The database stores roles as `admin`/`staff`; the API maps `staff` to `member` for the UI.

Flow details:

1. Login and signup call `POST /api/auth/login` or `POST /api/auth/signup` and store the returned token. If the returned auth state already has an organization, the user goes straight to `/dashboard`; otherwise they continue to `/organization` to create or join one. Navigating directly to `/organization` with an existing organization also redirects to `/dashboard`.
2. Create Organization posts the name, state, district, pincode, and hospital type to `POST /api/organizations`. The server generates a unique code such as `ORG-4X7K2`, creates the hospital row, makes the creator an admin, and returns the code before the user continues to `/dashboard`.
3. Join Organization posts the code to `POST /api/organizations/join`. The server verifies the code and creates a pending `join_requests` row. The "Request sent" screen offers a **Check approval status** action that re-fetches the session; access is granted only after an admin accepts.
4. The admin page is a member list by default. A user-plus icon in the header opens the pending join requests from `GET /api/admin/join-requests` as a top-anchored dialog over a blurred backdrop; a numeric badge shows the pending count. Accepting updates the user's hospital and role; rejecting marks the request resolved. Members are edited or removed with small row icons using `PUT /api/admin/members/{id}` and `DELETE /api/admin/members/{id}`, with a browser confirm and the current admin's own remove icon disabled.
5. Logout calls `POST /api/auth/logout` to delete the server-side session, clears the token, and navigates to `/`.
6. The NavBar shows links to Dashboard, Inventory, Calculate, and Organization when the user has one, highlights the active link, and opens a profile dropdown with Profile, Settings, and Logout. The dropdown closes on an outside click or Escape.
7. `/profile` shows account details first; a small edit icon reveals the name/email form (`PUT /api/auth/me`). Below it, **Update history** calls `GET /api/logs/me` and shows numeric totals, per-section counts, and a searchable timeline of the user's changes. The timeline refreshes automatically after a successful profile save.
8. `/settings` holds the password form and the appearance preference. Password editing uses `POST /api/auth/change-password`, validates that the new password is at least 8 characters and matches its confirmation, and records a `security` update without logging the password. Appearance offers System, Light, and Dark native radios; the choice is saved only in `localStorage` as `medicast-theme` and applied to the root element before first paint.
9. `/organization-info` shows the organization record and member list; admins edit every organization field via `PUT /api/organizations/me`. Members see a Leave Organization button that posts to `/api/organizations/me/leave` and redirects to `/organization`; admins do not see this button.

### 4.7 Analytics and inventory permissions

Analytics and plan values come from the backend, not frontend fixtures:

- **Dashboard** shows a month selector, a planning-horizon selector, the
  disease-grouped supply plan from `GET /api/supply-plan`, and an India
  choropleth from `GET /api/analytics/dengue-states` with a top-five list and
  the organization's state outlined in amber. Map outlines come from
  `@svg-maps/india` and carry CC BY 4.0 attribution in the UI.
- **Inventory** lists each physical medicine with its unit, on-hand quantity,
  active/retired state, and disease rates. It shows a restock queue for the
  current 30-day plan and warns when a retired aggregate row still holds stock.
- **Calculator** shows one disease's plan and, for dengue, a 12-month
  seasonality line from `GET /api/analytics/dengue-seasonality`.
- Charts use `recharts`. There is no generic stock ledger on the Dashboard and
  no total that adds tablets, litres, sets, courses, and blisters together.

Inventory mutation is available to signed-in organization members:

- Any member can use **Add stock**, **Remove stock**, **Set usage rate**, and
  **Retire**. Adding stock under a new name creates that medicine through
  `POST /api/inventory`; `POST /api/medicines` can also register an item at
  zero stock. Removals use `POST /api/inventory/remove`, per-disease rates and
  optional yearly usage use `PUT /api/inventory/rates` (or
  `PUT /api/inventory/yearly-sales` directly), and retirement uses
  `POST /api/medicines/retire`. All writes go to PostgreSQL, and stock changes
  append a `stock_movements` audit row.
- Admin-only restrictions still apply to organization/member administration routes.

### 4.8 Connected mode

The frontend has no standalone/demo mode. `frontend/src/config.ts` only defines
the API base URL (`VITE_API_BASE_URL`, default `http://localhost:8000`). All
helpers in `src/api/` call the backend, `AuthProvider` restores the session from
`GET /api/auth/me` using the token in `localStorage`, and route guards in
`App.tsx` apply in both development and production. Start the backend and
PostgreSQL before using the app.

Two values are persisted in `localStorage`: the opaque session token
(`medicast.token`) and the local theme preference (`medicast-theme`). Auth state,
membership, inventory, update history, and join requests are always read from
the server. Theme is the only preference kept purely in the browser; it is never
sent to the API or written to the update log. Inventory lives in the PostgreSQL
`medicines` table, scoped to the signed-in user's hospital, and survives backend
restarts.

The only remaining sample data under `frontend/src/data/` is:

| Data | Where to edit | Notes |
| --- | --- | --- |
| States → districts sample list | `src/data/districts.ts` | Static form options sent to the backend as text. |

### 4.9 Search and filtering

Search is client-side and uses the shared helpers in `src/lib/search.ts` and the `SearchInput` primitive in `src/components/ui.tsx`. Values are normalized with Unicode decomposition, accent removal, lowercase, and trimming. A query matches when every whitespace-separated token appears in at least one of the item's searchable fields, so `nair admin` finds a member named Priya Nair with the Admin role regardless of column order.

Search is available in:

- **Inventory** — filters both the stock items and the restock queue by medicine name; the table header shows visible versus total medicines.
- **Admin** — filters the member list by name, email, and role, and filters the join-request dialog by requester name and email.
- **Profile → Update history** — filters timeline entries by summary, section, action, subject, actor, and changed-field labels.

All three views show an explicit empty state when a query matches nothing, and `SearchInput` includes a clear button with an accessible label. No backend endpoints or database indexes were added for search; the data sets are small and already loaded by their pages.

---

## 5. End-to-end data flow

```text
Raw dengue CSV ----------------------+
                                     |
                                     v
                          prepare_dengue_data.ipynb
                                     |
                                     v
                       data_used/dengue_monthly.csv
                                     |
Raw daily rainfall CSV -------------+
                                     |
                                     v
                          train_dengue_model.ipynb
                                     |
                                     v
                         data_used/dengue_model.json
                                     |
                                     | manual copy
                                     v
                    backend/src/app/data/dengue_model.json
                                     |
                                     | loaded once at import
                                     v
                  backend/src/app/services/dengue_data.py
                                     |
                                     v
                     GET /api/supply-plan
          (DashboardPage and CalculatorPage)
                                     |
                                     v
             disease-grouped plan from demand_plan.py
                                     |
                                     v
              SupplyPlanTable result panel


Raw 2026 rainfall CSV
        |
        v
prepare_rain_latest.ipynb
        |
        v
data_used/rain_latest.json
        |
        | manual copy
        v
backend/src/app/data/rain_latest.json
        |
        | loaded once at import
        v
backend/src/app/services/helpers/rain.py
        |
        v
GET /api/supply-plan
        |
        v
Plan rendered in DashboardPage / CalculatorPage
```

The auth/organization flow uses PostgreSQL instead of the JSON artifacts:

```text
LoginPage / SignupPage
        |
        v
POST /api/auth/login or /signup
        |
        v
sessions + users tables (PBKDF2 password hash, opaque bearer token)
        |
        v
AuthProvider stores token, fetches GET /api/auth/me
        |
        +--> POST /api/organizations ---------> hospitals + users (creator = admin)
        |
        +--> POST /api/organizations/join ---> join_requests (pending)
        |                                          |
        |                                          v
        |                              GET /api/admin/join-requests
        |                                          |
        |                                          v
        |                         POST .../accept or .../reject
        |                                          |
        v                                          v
ProfilePage / OrganizationInfoPage / AdminPage / SettingsPage  (server-backed state)
         |
         +--> GET /api/logs/me ----------------> update_logs (actor history)
```

In short:

- `dataProcessing/` is the offline data and training pipeline.
- The interfaces between data processing and the backend are the dengue model JSON and the latest rainfall JSON.
- The backend performs lightweight lookups and arithmetic, with no data science libraries or runtime access to the raw data.
- The rainfall lookup fills `rain_prev_departure` automatically when a state is provided.
- The frontend is a thin client: it reads inventory and supply plans, edits stock and rates, and renders the returned metrics, with no model or rainfall logic of its own.
- `backend/src/app/migrations/` contains hand-run SQL migrations that prepare the PostgreSQL `Medicast` database (pgAdmin); the backend connects to it for auth, organization, join-request, update-history, and inventory data.
