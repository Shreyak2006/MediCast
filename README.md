# MediCast

MediCast is a hospital supply-planning application for disease-driven medicine readiness in India. It combines disease case forecasts, hospital stock, and per-case medicine usage rates to estimate what a hospital will need, what it already has, and where it is at risk of running short.

The system is built for planning and operational visibility. It is **not** a clinical decision system and it does not replace hospital protocols, surveillance reports, or procurement review.

For a complete, file-by-file inventory of every derived value and how it is calculated, see [FINAL_REPORT.md](FINAL_REPORT.md).

## What the project does

MediCast answers four practical questions:

1. **How many cases should we plan for?**  
   For a selected state, month/start date, and planning horizon, MediCast estimates dengue and cholera case burden.

2. **How much stock does that imply?**  
   It converts expected cases into medicine requirements using hospital-specific (or provisional seeded) per-case rates.

3. **Are we ready?**  
   It compares required units with on-hand stock to show gaps, days of cover, and restock priorities.

4. **Can we trust the number?**  
   It keeps forecast provenance, missing-data states, and verification commands visible in code/docs so users can inspect how each value was produced.

## Core formula

For each medicine/disease rate:

```text
required units = ceil(expected_cases × applies_to_share × units_per_case)
gap            = max(0, required_units - on_hand_units)
days_of_cover  = on_hand_units / (required_units / horizon_days)
```

For a medicine used by multiple diseases, MediCast combines disease requirements against the **same shared stock quantity**:

```text
baseline units = ceil(yearly_sales / 365 × horizon_days)      # only when yearly_sales is set
outbreak units = sum of disease requirements that are known
required total = baseline + outbreak                           # baseline counted once per medicine
combined gap   = max(0, required_total - on_hand_units)
```

Important rules:

- `per_case = NULL` means **rate not set** (`needs_rate`). It is not treated as zero.
- Missing/unavailable forecast means **no forecast** (`no_forecast`). It is not treated as zero.
- If any disease contribution to a combined medicine total is missing, the combined `required/gap` is withheld as `null` (no partial total shown as complete).
- Units are never added across different unit types (tablets, litres, sets, courses, blisters). The UI shows item counts/rows, not a fake grand total.
- The cover health threshold is fixed at **30 days** (`good` >= 30, `watch` 14-29, `critical` < 14). Changing the planning horizon changes required quantity, not the threshold.

## Tech stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, `@svg-maps/india`
- **Backend:** FastAPI, Pydantic v2, psycopg (PostgreSQL), Python 3.14+
- **Data pipeline:** Jupyter notebooks / Python scripts (offline), producing JSON artifacts used by the backend
- **Storage:** PostgreSQL for users, organizations, sessions, inventory, rates, movements, logs; JSON model artifacts for forecasts

## Project structure

```text
MediCast/
├── backend/                  # FastAPI app, SQL migrations, tests, model artifacts
│   ├── src/app/
│   │   ├── routers/          # auth, organizations, admin, inventory, supply_plan, analytics, logs
│   │   ├── services/         # demand_plan, dengue_data, cholera, supply_catalog, rain lookup
│   │   ├── data/             # dengue_model.json, cholera_model.json, rain_latest.json
│   │   ├── migrations/       # 001-007 SQL migrations
│   │   ├── schemas.py        # API contracts
│   │   ├── inventory_repo.py # hospital-scoped inventory/rate queries
│   │   └── db.py             # PostgreSQL connection
│   └── tests/                # plain Python test scripts
├── frontend/                 # React web app
│   └── src/
│       ├── pages/            # Dashboard, Inventory, Calculator, auth/admin/settings pages
│       ├── components/       # tables, charts, map, badges, UI primitives
│       ├── api/              # typed API clients (all requests go through api/http.ts)
│       ├── lib/              # cover/status/format/search helpers
│       └── context/          # auth state
├── dataProcessing/           # raw data, notebooks, generated artifacts, coverage report
│   ├── original/             # raw CSV inputs
│   ├── data_used/            # generated dengue/cholera/rain/model/coverage artifacts
│   └── *.ipynb / *.py        # preparation, training, coverage scripts
└── project_context/          # architecture/runbook/data-quality docs
```

## Setup

### Prerequisites

- Python 3.14+ and [uv](https://docs.astral.sh/uv/)
- Node.js (LTS) and npm
- PostgreSQL (local database named `Medicast` by default)

### 1. Clone

```bash
git clone https://github.com/THEJAS-BK/MediCast.git
cd MediCast
```

### 2. Backend

```bash
cd backend
uv sync
cp .env.example .env   # then edit DATABASE_URL if needed
```

Apply migrations in order to a fresh database:

```bash
psql -d Medicast -f src/app/migrations/001_init.sql
psql -d Medicast -f src/app/migrations/002_hospital_details.sql
psql -d Medicast -f src/app/migrations/003_auth_join_requests.sql
psql -d Medicast -f src/app/migrations/004_update_logs.sql
psql -d Medicast -f src/app/migrations/005_inventory_persistence.sql
psql -d Medicast -f src/app/migrations/006_supply_demand.sql
psql -d Medicast -f src/app/migrations/007_yearly_sales_and_remove_reason.sql
```

Run the API:

```bash
uv run fastapi dev
# or: uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Backend: `http://localhost:8000`  
API docs: `http://localhost:8000/docs`

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env   # optional; default API is http://localhost:8000
npm run dev
```

Frontend: `http://localhost:5173`

### Environment notes

- `DATABASE_URL` is read from environment / `.env` files (`backend/src/app/config.py` loads root `.env.local`, root `.env`, and `backend/.env`; later overrides earlier).
- `VITE_API_BASE_URL` points the frontend to the backend.
- Do not commit `.env`/`.env.local` or real credentials.

## How to use the app (user flow)

1. **Sign up / log in** (`/signup`, `/login`).
2. **Create or join an organization** (`/organization`). The organization stores state/district/type/pincode and a join code.
3. **Open Dashboard** (`/dashboard`) to see readiness, priorities, and disease outlook.
4. **Open Inventory** (`/inventory`) to add stock, set per-case rates, and set yearly normal usage.
5. **Open Calculator** (`/calculator`) to inspect one disease for a chosen month and horizon.
6. **Admin/Settings/Profile/Logs** for member management, account settings, and update history.

Access is guarded: authenticated routes require a session; operational pages require organization membership.

## Where data is shown (by page)

| Page | What is shown | Main data source |
|---|---|---|
| **Dashboard** (`/dashboard`) | Readiness banner (forecast cases, short items, runout risk, setup gaps), restock priorities, needs-setup items, per-disease expected cases, dengue seasonality chart | `GET /api/supply-plan`, `GET /api/analytics/dengue-seasonality` |
| **Inventory** (`/inventory`) | Medicine stock ledger, units, active/retired state, disease rates, yearly usage, cover, restock queue, add/remove/rate forms | `GET /api/inventory`, `GET /api/supply-plan`, `POST/PUT` inventory endpoints |
| **Calculator** (`/calculator`) | One disease's expected cases, items below target, items needing rate, supply-plan table, dengue seasonality chart, India dengue map (dengue only) | `GET /api/supply-plan`, `GET /api/analytics/dengue-seasonality`, `GET /api/analytics/dengue-states` |
| **Organization/Profile/Admin/Logs** | Org details, members, join requests, account/profile, update history | auth/organizations/admin/logs endpoints |
| **API docs** (`/docs`) | Live request/response schemas and manual API testing | FastAPI OpenAPI |

## How data is derived

### 1) Inventory and rates (source of truth: PostgreSQL)

Stored per hospital in PostgreSQL:

- `medicines`: physical stock item (`name`, `unit`, `quantity`, `is_active`, `yearly_sales`).
- `medicine_demand_rates`: per medicine + disease (`per_case`, `applies_to`, `applies_to_share`, `note`).
- `stock_movements`: audit trail for add/remove/set/correction.
- `hospitals`, `users`, `sessions`, `join_requests`, `update_logs`: org/auth/admin/history.

How it is shown:
- Inventory page reads `GET /api/inventory` and displays the stored rows.
- Add/remove stock writes through API and appends a stock movement.
- Rate updates upsert `medicine_demand_rates`; yearly usage can be saved with rate or via yearly-sales endpoint.

Why:
- Stock and local usage assumptions are hospital-specific and must persist.
- Audit/history requires server-side storage, not browser-only state.

### 2) Supply plan (source of truth: backend computation)

Endpoint: `GET /api/supply-plan?month=YYYY-MM&days=N` (also supports `start_date`).

Inputs used by backend:
- Hospital state (from organization record in DB).
- Inventory + rates + yearly usage (from DB).
- Selected horizon (`days`, 15-365).
- Forecast model artifacts (`dengue_model.json`, `cholera_model.json`, `rain_latest.json`).

Computation (`backend/src/app/services/demand_plan.py`):
- Forecast expected cases for each disease over the horizon.
- For each rate row compute required units / gap / days of cover.
- Build disease-grouped items and medicine-level combined summaries.
- Return statuses (`good/watch/critical/needs_rate/no_forecast`) and reasons.

Why:
- Planning logic must be consistent across Dashboard, Inventory, and Calculator.
- Frontend should not duplicate model/math logic.

### 3) Dengue forecast (model artifact)

Artifact: `backend/src/app/data/dengue_model.json` (generated from `dataProcessing/`).

Method:
- Seasonal baseline = mean `log(cases + 1)` for state/month from training data.
- Fallback order: `state_month` -> month fallback -> overall mean.
- Rainfall adjustment (small): linear adjustment using previous-month rainfall departure, clipped to `[-1.0, 2.0]`.
- Final monthly cases: `expm1(adjusted_log_cases)`.
- Horizon projection: `monthly_cases * days / days_in_selected_month`.

Data shown:
- Calculator/Dashboard expected dengue cases (from supply plan).
- Dengue seasonality chart (`/api/analytics/dengue-seasonality`) shows the 12 monthly baseline-derived values for a state.
- India dengue map (`/api/analytics/dengue-states`) shows state-level predicted cases for the selected month.

Why:
- Dengue has seasonal patterns and state differences; a state-month baseline is simple, inspectable, and lightweight for runtime.
- Rainfall is included as a limited adjustment because it can affect mosquito conditions, but it is not treated as a full causal model.

Important limits:
- **State-level only**. No district-level prediction.
- Model is based on historical data (training cutoff in artifact metadata; test error is present in artifact). It is an estimate, not live surveillance.
- Missing/incomplete rainfall means rainfall adjustment may not be applied.

### 4) Cholera forecast (historical baseline, not a trained ML forecast)

Artifact: `backend/src/app/data/cholera_model.json`.

Method:
- Uses observed monthly mean cases for a state/month from historical records.
- Requires enough history (artifact thresholds; e.g. minimum observed state-months and minimum monthly observations for month-level mean).
- Horizon projection: `monthly_cases * days / days_in_selected_month`.
- If state/month history is insufficient or unavailable, API returns no forecast (`unknown_state` / `insufficient_history` / `month_not_observed` / `no_data`) with a reason.

Data shown:
- Cholera expected cases and status in supply plan / calculator.
- No cholera map.

Why:
- The project uses an explicit historical baseline where data is sparse rather than pretending a complex predictive model exists.

Important limits:
- This is a **historical average baseline**, not a causal or outbreak-prediction model.
- Coverage is partial; many states/months can be unavailable.

### 5) Rainfall lookup (supporting input for dengue)

Artifact: `backend/src/app/data/rain_latest.json`.

Method (`backend/src/app/services/helpers/rain.py`):
- Normalize state name.
- Look up the **previous month** (`month-1`) rainfall record.
- Use `departure` only when the row exists and `is_complete` is true.

Why:
- Dengue model uses lagged rainfall departure; using previous month avoids relying on future/same-month incomplete data.

### 6) Analytics endpoints

- `GET /api/analytics/dengue-states?month=YYYY-MM`  
  Returns state-level dengue predictions for map coloring (model estimate).
- `GET /api/analytics/dengue-seasonality?state=...`  
  Returns 12 monthly dengue baseline values for a state (or fallback).

Why:
- Gives visual context (seasonal shape and geographic spread) alongside operational stock planning.

## Data correctness: how to verify

Use these checks to confirm the data is correct for the current code/artifacts.

### A. Verify backend logic with automated tests

From `backend/` (or repo root with appropriate paths):

```bash
python backend/tests/test_demand_plan.py
python backend/tests/test_cholera_baseline.py
python backend/tests/test_update_log_diff.py
python backend/tests/test_inventory_repo.py      # requires PostgreSQL
python backend/tests/test_inventory_api.py       # requires PostgreSQL
```

What this proves:
- supply-plan math/status handling
- null/missing-data behavior
- cholera baseline/status behavior
- inventory persistence and API behavior
- update-log diff behavior

### B. Verify artifact/data-pipeline consistency

From repo root:

```bash
python dataProcessing/coverage_report.py --check
```

This checks that the generated coverage report files match the current data/artifacts. If it reports stale files, regenerate:

```bash
python dataProcessing/coverage_report.py
```

Generated/checked files:
- `dataProcessing/data_used/coverage_report.json`
- `dataProcessing/data_used/district_coverage.csv`
- `project_context/state_district_coverage_README.md` (generated blocks)

### C. Verify API outputs directly

Start backend and inspect:

- `GET /api/supply-plan?month=2026-05&days=30`
- `GET /api/inventory`
- `GET /api/analytics/dengue-states?month=2026-05`
- `GET /api/analytics/dengue-seasonality?state=Karnataka`

Check manually:
- `required` equals `ceil(expected_cases * applies_to_share * per_case)` for a known row.
- `gap` equals `max(0, required - on_hand)`.
- `days_of_cover` equals `on_hand / (required / days)`.
- Missing rate -> `status=needs_rate` and null required/gap.
- Missing forecast -> `status=no_forecast` and null required/gap.
- Combined medicine total is null when any contributing disease is unrated/no-forecast.

### D. Verify against stored DB state

Inspect PostgreSQL tables (pgAdmin/psql):

- `medicines` for `quantity`, `unit`, `yearly_sales`, `is_active`
- `medicine_demand_rates` for `per_case`, `applies_to_share`
- `stock_movements` for add/remove audit trail
- `hospitals` for state/district used by planning

This confirms the UI/API is reflecting persisted hospital data.

### E. Verify model artifacts

Inspect JSON artifacts:

- `backend/src/app/data/dengue_model.json` (seasonal table, coefficients, clip bounds, test errors, training metadata)
- `backend/src/app/data/cholera_model.json` (state/month means, thresholds, status metadata)
- `backend/src/app/data/rain_latest.json` (state/month rainfall rows, completeness, departure)

Why this matters:
- These files are the runtime forecast inputs. If they are wrong/stale, forecasts will be wrong/stale.

### F. Verify frontend build

```bash
cd frontend
npm run lint
npm run build
```

This confirms the UI compiles against the current API/types.

## Known limitations (important)

- **Not clinical guidance.** Per-case rates are planning assumptions and must be validated locally.
- **Dengue is state-level only.** District is not used for prediction.
- **Cholera is not an ML forecast.** It is a historical monthly mean baseline.
- **Forecast uncertainty is real.** Dengue test error can be large; outputs should be used as planning signals, not exact demand.
- **No live surveillance feed.** Map/seasonality/forecasts come from model artifacts, not real-time case reporting.
- **Coverage is incomplete.** Some states/months have no forecast or thin history (see coverage report).
- **Rainfall adjustment is conditional.** It applies only when a complete previous-month rainfall row is available.
- **Partial combined totals are intentionally hidden.** This prevents false precision.

## Useful docs

- `EXECUTION_FLOWS.md` - step-by-step execution flows (with Mermaid flowcharts) for every part of the app and offline pipeline
- `project_context/README.md` - architecture and full backend/frontend context
- `project_context/pages_README.md` - Dashboard/Inventory/Calculator behavior
- `project_context/state_district_coverage_README.md` - model coverage (generated)
- `project_context/dataProcessing_README.md` - data pipeline details
- `project_context/DATA_REPRESENTATION_REPORT.md` - representation audit notes
- `README_FOR_CLAUDE_AI.md` - compact project handoff/context

## License / attribution notes

- India map outlines use `@svg-maps/india` (attribution shown in UI where map is rendered).
- Validate all external/public-health assumptions before operational use.
