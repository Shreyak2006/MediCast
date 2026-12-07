# MediCast — Project README for Claude.ai

> **How to use this file:** upload or paste this document into a Claude.ai
> conversation to give Claude context about the MediCast repository. Claude.ai
> does not read the repository automatically, so this file is written to be
> self-contained. Source paths are included so Claude can refer to specific
> files when proposing changes.

---

## 1. What MediCast is

MediCast is a full-stack disease-demand and hospital supply-planning
application. It forecasts dengue and cholera cases for an Indian state and
month, combines those forecasts with a hospital's per-case medicine usage
rates, and compares the result with on-hand stock to show shortages, days of
cover, and restock priorities.

The product is aimed at hospital administrators who need to plan medicines for
the next 15–365 days.

Core idea:

```text
forecast cases × share of cases treated × units per case = required units
required units − on-hand stock                        = gap
on-hand stock ÷ daily usage                           = days of cover
```

---

## 2. Product surface

| Page | Route | What it does |
|---|---|---|
| Landing | `/` | Marketing/intro page |
| Login / Signup | `/login`, `/signup` | Account creation and session |
| Organization | `/organization` | Create/join a hospital organization with a join code |
| Dashboard | `/dashboard` | Readiness banner, restock priorities, setup gaps, per-disease demand cards, dengue seasonality |
| Inventory | `/inventory` | Hospital stock ledger, add/remove stock, set per-disease usage rates; any organization member can edit |
| Calculator | `/calculator` | Pick one disease, month, and horizon; see expected cases and per-medicine requirements |
| Admin | `/admin` | Accept/reject join requests, manage members |
| Settings / Profile | `/settings`, `/profile` | Account and organization settings |
| Update history | `/logs` | Audit-style update feed |

Access chain: `RequireAuth → AuthLayout → RequireOrganization → page`. Users
without an organization are redirected to `/organization`. The frontend guard
is not security; the backend re-checks roles on every mutation.

---

## 3. Tech stack

**Backend**
- Python 3.14+
- FastAPI + Pydantic v2
- PostgreSQL via `psycopg`
- `uv` for dependency management
- JSON model artifacts loaded once at startup

**Frontend**
- React 19 + TypeScript
- Vite 8
- Tailwind CSS v4
- Recharts for charts
- `@svg-maps/india` for the dengue map
- Oxlint for linting

**Data processing**
- Jupyter notebooks and Python scripts that clean source data, train models,
  and publish JSON artifacts into the backend.

---

## 4. Repository layout

```text
MediCast/
├── backend/
│   ├── src/app/
│   │   ├── main.py              # FastAPI app and router wiring
│   │   ├── config.py            # env loading
│   │   ├── db.py                # PostgreSQL helpers
│   │   ├── inventory_repo.py    # hospital-scoped inventory SQL
│   │   ├── schemas.py           # Pydantic contracts
│   │   ├── routers/             # auth, organizations, admin, inventory,
│   │   │                        # supply_plan, analytics, logs
│   │   ├── services/
│   │   │   ├── demand_plan.py   # supply-plan math and forecast dispatch
│   │   │   ├── dengue_data.py   # dengue model/seasonality/map estimates
│   │   │   ├── cholera.py       # cholera baseline and horizon projection
│   │   │   ├── supply_catalog.py
│   │   │   └── helpers/rain.py
│   │   ├── data/                # dengue_model.json, cholera_model.json,
│   │   │                        # rain_latest.json
│   │   └── migrations/          # ordered SQL migrations 001–006
│   └── tests/                   # plain Python test scripts, no pytest
├── frontend/src/
│   ├── App.tsx                  # routes and guards
│   ├── pages/                   # Dashboard, Inventory, Calculator, auth, admin
│   ├── components/              # panels, tables, charts, map, badges
│   ├── api/                     # typed clients; all calls via api/http.ts
│   ├── lib/                     # cover thresholds, disease labels, formatting
│   ├── context/                 # auth and theme
│   └── data/districts.ts        # organization form options
├── dataProcessing/              # notebooks, raw/processed data, coverage report
└── project_context/             # architecture and runbook docs
```

Important docs already in the repo:
- `project_context/README.md` — architecture
- `project_context/pages_README.md` — Dashboard/Inventory/Calculator runbook
- `project_context/state_district_coverage_README.md` — model coverage
- `project_context/add_disease_README.md` — adding a disease end to end
- `project_context/dataProcessing_README.md` — data pipeline

---

## 5. Data model

PostgreSQL tables:

| Table | Purpose |
|---|---|
| `hospitals` | Organization/hospital with state, district, join code |
| `diseases` | Disease names (`dengue`, `cholera`) |
| `users` | Accounts, hashed passwords, role (`admin` / `member`) |
| `sessions` | Opaque bearer-token sessions |
| `medicines` | Physical stock item per hospital: name, unit, quantity, `is_active` |
| `stock_movements` | Audit trail for stock changes |
| `medicine_demand_rates` | One rate per medicine per disease: `per_case`, `applies_to`, `applies_to_share` |
| `join_requests` | Pending organization join requests |
| `update_logs` | User-facing update history |

Key modeling decisions:
- A medicine is a **physical stock item**, not a disease-specific row.
- A medicine can serve multiple diseases and has one shared on-hand quantity.
- Per-disease usage lives in `medicine_demand_rates`.
- `per_case = NULL` means "set locally"; it is not treated as zero.
- `applies_to` is one of `all`, `severe`, `antibiotic`, `under5`, `group_a`,
  `group_bc`; `applies_to_share` is the fraction of cases it applies to.
- Retired medicines (`is_active = false`) are excluded from planning.

---

## 6. Forecast models

### Dengue

- Source: `backend/src/app/data/dengue_model.json`
- 32 modeled states, 197 state-month cells.
- Method: seasonal baseline per state/month plus a small lagged-rainfall
  adjustment.

```text
predicted_log_cases = seasonal_mean[state, month]
                    + intercept
                    + slope × clip(rain_prev_departure, -1.0, 2.0)

predicted_cases = expm1(predicted_log_cases)
```

- Fallback order: `state_month` → `month_fallback` (all-India month mean) →
  `overall` mean.
- Training stops in 2019; held-out test data is 2020–2022; newest observation is
  June 2022.
- Published test MAE is about 146 cases, which is large relative to typical
  monthly case counts. A single point estimate overstates certainty.
- Rainfall adjustment barely improved test error, so it is a small correction.
- Coverage tiers: 4 validated (A), 8 supported (B), 20 thin (C), 4 unsupported.

### Cholera

- Source: `backend/src/app/data/cholera_model.json`
- 25 modeled states.
- Method: **mean of observed monthly reported cases per state/month**, not a
  trained forecast.
- A state needs at least 5 observed state-months.
- A calendar-month mean is exposed only with at least 2 yearly observations.
- States can be `complete`, `partial`, `insufficient_history`, or
  `month_not_observed`.
- 2 complete, 15 partial, 8 insufficient, 11 unsupported states.

### Geography

- Dengue predictions are state-level only.
- Cholera has no map/geography endpoint.
- **Zero districts are predicted.** District data describes availability only.
- The organization's district is never used for forecasting.

### Rainfall

- `rain_latest.json` contains state-month actual, normal, departure, and a
  completeness flag.
- It is disease-independent and used for dengue only.

---

## 7. Supply-plan math

For each disease item:

```text
required      = ceil(expected_cases × applies_to_share × per_case)
gap           = max(0, required − on_hand)
days_of_cover = on_hand ÷ (required / horizon_days)
```

Statuses:
- `needs_rate` — `per_case` is null
- `no_forecast` — rate exists but the disease forecast is unavailable
- `good` — required is zero, or at least 30 days of cover
- `watch` — 14 to under 30 days of cover
- `critical` — under 14 days of cover, or required > 0 with no cover

The **30-day cover threshold is fixed**. Changing the planning horizon changes
`required`, not the good/watch/critical cutoffs.

Combined medicine totals:
- Sum requirements across diseases using the same medicine.
- Compare the combined requirement with the one shared stock quantity.
- If any disease using that medicine lacks a rate or forecast, the combined
  `required` is `null` — never show a partial total as complete.

---

## 8. Current API

| Method | Endpoint | Notes |
|---|---|---|
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | Session |
| GET/PUT | `/api/auth/me` | Current auth state / profile |
| POST | `/api/auth/change-password` | Password change |
| POST | `/api/organizations` | Create organization |
| POST | `/api/organizations/join` | Join by code |
| GET/PUT | `/api/organizations/me` | Read/update organization |
| GET | `/api/organizations/me/members` | Members |
| POST | `/api/organizations/me/leave` | Leave organization |
| GET | `/api/admin/join-requests` | Admin |
| POST | `/api/admin/join-requests/{id}/accept`, `/reject` | Admin |
| PUT/DELETE | `/api/admin/members/{id}` | Admin |
| GET | `/api/inventory` | Hospital-scoped stock |
| POST | `/api/medicines` | Create empty medicine |
| POST | `/api/inventory` | Add stock |
| POST | `/api/inventory/remove` | Remove stock |
| PUT | `/api/inventory/rates` | Upsert one medicine/disease rate |
| GET | `/api/supply-plan?month=YYYY-MM&days=N` | Main planning response |
| GET | `/api/analytics/dengue-states?month=YYYY-MM` | State map estimates |
| GET | `/api/analytics/dengue-seasonality?state=...` | 12-month dengue curve |
| GET | `/api/logs/me` | Update history |

All inventory and supply-plan responses are scoped to the caller's hospital.
Members can read; writes require `admin` server-side. A user without an
organization gets `403`.

---

## 9. Non-negotiable rules

These rules prevent user-visible bugs and misleading clinical claims:

1. **Never invent missing data.** Null rate → `needs_rate`; missing forecast →
   `no_forecast`. Do not substitute zero.
2. **Never show a partial combined total.** Withhold the combined requirement if
   any disease using the medicine is unrated or forecast-less.
3. **Never sum across units.** Tablets, litres, sets, courses, and blisters are
   not additive. Counts of items are fine.
4. **Do not confuse the two status families.** Forecast status (`available`,
   `no_model`, `unknown_state`, `no_data`, `insufficient_history`,
   `month_not_observed`) is not item cover status (`good`, `watch`, `critical`,
   `needs_rate`, `no_forecast`).
5. **Do not present cholera as a trained forecast.** It is a historical seasonal
   average.
6. **Do not present district-level numbers as predictions.** None exist.
7. **Do not present provisional per-case rates as clinical guidance.** They are
   planning assumptions and must be verified against hospital protocol.
8. **Keep model logic on the backend.** The frontend must not compute forecasts.
9. **Keep admin checks server-side.** Hiding buttons is not authorization.
10. **Keep model artifacts out of the request path.** Forecasts are loaded once
    at startup; no pandas/scikit-learn in API requests.

---

## 10. Known limitations and improvement opportunities

### Trust and transparency

- Expected cases are shown as single numbers with no uncertainty range, even
  though dengue test error is large.
- The dengue fallback level (state-month vs month fallback vs overall) is not
  surfaced in the API.
- Model vintage is not displayed: dengue training stops in 2019, observations
  end in June 2022.
- Cholera is labeled as a forecast even though it is a historical monthly mean.
- The Dashboard sums expected cases across diseases, mixing different
  reliability levels.

### Per-disease presentation

- Dashboard demand cards show only a number or failure reason; no per-disease
  supply readiness, trend, or confidence.
- Seasonality and the India map are dengue-only.
- Cholera monthly means exist in the artifact but have no endpoint or chart.
- Inventory is medicine-centric; there is no "view by disease" filter.
- Disease handling is hardcoded in several places (`_DISEASE_ORDER`,
  `_forecast`, `DISEASES`, `disease === 'dengue'` branches).

### Data and visualization

- Dengue map uses a linear color scale and colors thin/fallback states without
  confidence marking.
- No historical observed-vs-forecast trend is shown, despite historical CSVs
  existing.
- Deaths are sparse in raw data (about 21% of dengue records, 36% of cholera
  records), so case-fatality rates need explicit completeness warnings.
- No population/bed normalization, so raw counts favor large states.
- The organization form offers only 3 states and 9 districts, while models cover
  32 dengue states.

### Suggested direction

A per-disease detail view with:
- expected cases + likely range + confidence badge
- forecast provenance ("state seasonal baseline + rainfall", observations,
  model vintage)
- seasonality sparkline and 12-month curve
- historical observed trend
- supply readiness counts (below target, needs rate, no forecast)
- top gaps and a link to Inventory filtered by disease
- map for dengue; coverage table instead of a case map for cholera
- a generic disease registry so adding a disease does not require new UI branches

---

## 11. Local development

### Backend

```bash
cd backend
uv sync
uv run fastapi dev
# http://localhost:8000, docs at /docs
```

Migrations must be applied in order from `backend/src/app/migrations/`:

```bash
psql -d Medicast -f src/app/migrations/001_init.sql
psql -d Medicast -f src/app/migrations/002_hospital_details.sql
psql -d Medicast -f src/app/migrations/003_auth_join_requests.sql
psql -d Medicast -f src/app/migrations/004_update_logs.sql
psql -d Medicast -f src/app/migrations/005_inventory_persistence.sql
psql -d Medicast -f src/app/migrations/006_supply_demand.sql
psql -d Medicast -f src/app/migrations/007_yearly_sales_and_remove_reason.sql
```

`DATABASE_URL` is loaded from root `.env.local`, root `.env`, and
`backend/.env` (later files override earlier ones). Never commit secrets.

### Frontend

```bash
cd frontend
npm install
npm run dev
npm run build
npm run lint
```

Set `VITE_API_BASE_URL` in `frontend/.env` if the API is not at
`http://localhost:8000`.

### Tests

Tests are plain Python scripts:

```bash
python backend/tests/test_demand_plan.py
python backend/tests/test_cholera_baseline.py
python backend/tests/test_update_log_diff.py
python backend/tests/test_inventory_repo.py   # needs PostgreSQL
python backend/tests/test_inventory_api.py    # needs PostgreSQL
```

Coverage docs:

```bash
python dataProcessing/coverage_report.py
python dataProcessing/coverage_report.py --check
```

---

## 12. How Claude.ai should help with this project

When responding to requests about MediCast:

1. **Ask which layer is involved** — backend math/API, database, frontend UI, or
   data pipeline — if the request is ambiguous.
2. **Reference real paths** from this document and provide complete diffs with
   file names, not vague snippets.
3. **Preserve the non-negotiable rules** in section 9. In particular, do not
   replace missing values with zero or present partial totals.
4. **Do not invent clinical rates or guidelines.** If a rate is needed, say it
   must be verified against hospital protocol or national guidance.
5. **Distinguish forecast from historical average**, and dengue from cholera,
   in every user-facing label.
6. **Mention migration and artifact steps** when a change needs a schema or
   model JSON update.
7. **Prefer extending existing abstractions** (`demand_plan.py`, API schemas,
   `lib/demand.ts`, shared components) over duplicating disease-specific logic.
8. **Keep accessibility and empty/error states** in mind for UI work.
9. **Never include secrets**, `.env` contents, or real patient data in examples.
10. **Call out uncertainty.** If a proposed visualization implies more precision
    than the underlying model supports, say so.

---

## 13. Glossary

| Term | Meaning |
|---|---|
| State-month | One calendar month of observations for one state |
| Expected cases | Model estimate for the selected month projected over the horizon |
| Horizon | Planning window in days (15, 30, 60, 90, 180, or 365) |
| Per-case | Units of a medicine one treated case is assumed to need |
| Applies-to share | Fraction of cases the per-case rate applies to |
| Days of cover | On-hand stock divided by daily required usage |
| Needs rate | No local per-case value has been set |
| No forecast | The disease model cannot produce a value for this state/month |
| Tier A/B/C/D | Dengue confidence tiers: validated, supported, thin, unsupported |
