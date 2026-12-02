# MediCast

A full-stack application with a FastAPI backend and a React + Vite + TypeScript + Tailwind CSS frontend.

## Prerequisites

### Backend
- Python 3.14+ (see `backend/.python-version`)
- [uv](https://docs.astral.sh/uv/) - Python package/project manager

### Frontend
- [Node.js](https://nodejs.org/) (recommended: latest LTS)
- npm (comes with Node.js)

## Getting Started (Fresh Clone)

```bash
git clone https://github.com/THEJAS-BK/MediCast.git
cd MediCast
```

### Backend Setup

```bash
cd backend

# Create/sync the virtual environment and install dependencies
uv sync

# Configure the database connection (edit the file if your credentials differ)
cp .env.example .env

# Apply the PostgreSQL migrations, in order, if not already applied
psql -d Medicast -f src/app/migrations/001_init.sql
psql -d Medicast -f src/app/migrations/002_hospital_details.sql
psql -d Medicast -f src/app/migrations/003_auth_join_requests.sql
psql -d Medicast -f src/app/migrations/004_update_logs.sql
psql -d Medicast -f src/app/migrations/005_inventory_persistence.sql
psql -d Medicast -f src/app/migrations/006_supply_demand.sql

# Run the development server
uv run fastapi dev
# Or with uvicorn directly
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

The backend will be available at `http://localhost:8000` by default. FastAPI docs are available at `http://localhost:8000/docs`.

The app entrypoint is defined in `pyproject.toml` as `app.main:app` (under `[tool.fastapi]`).

### Neon development database

This repository is linked to the shared Neon project `soft-art-86345950`, branch `production`, in organization `org-patient-dream-55077860`. The `neon.ts` policy declares the Postgres service.

If the global CLI install is not permitted on your machine, use `npx neon@latest` in place of `neon` below.

```bash
# One-time local sign-in
npx neon@latest login

# Link this checkout and pull the branch env vars into .env.local
npx neon@latest link --org-id org-patient-dream-55077860 \
  --project-id soft-art-86345950 --branch production -y
npx neon@latest env pull
```

`neon env pull` writes `DATABASE_URL` (pooled, used by the running app) and `DATABASE_URL_UNPOOLED` (direct, for migrations) to the root `.env.local`. That file is git-ignored — never commit it. `backend/src/app/config.py` loads it automatically, so no `backend/.env` is needed.

If you already have a pooled connection string, you can skip the login/link/env pull steps:

```bash
cp .env.example .env.local
# Edit .env.local and replace the placeholder with the connection string.
```

Do not add quotes around the value. Do not commit `.env.local`.

The `production` branch has migrations `001_init.sql` through `006_supply_demand.sql` applied. If you create a fresh Neon branch, apply every migration in order with `DATABASE_URL_UNPOOLED`, not the pooled URL.

From the repository root, build the frontend with:

```bash
npm run build
```

### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Run the development server
npm run dev
```

The frontend dev server will typically start at `http://localhost:5173` (Vite's default).

The frontend is **connected to the backend**: auth, organizations, admin actions, inventory, per-case rates, and supply plans all call the FastAPI endpoints. Start the backend first, then copy `frontend/.env.example` to `frontend/.env` if the API is not at the default `http://localhost:8000`. Inventory and rates are persisted per hospital in PostgreSQL; the supply plan, India map, and seasonality charts are served by the backend's model artifacts. See [`frontend/README.md`](frontend/README.md) for details.

## Project Structure

```
MediCast/
├── backend/          # FastAPI backend (managed with uv)
│   ├── src/app/      # Application source code
│   ├── pyproject.toml
│   └── uv.lock
└── frontend/         # React + Vite frontend
    ├── src/          # Application source code
    └── package.json
```

## Notes

- Backend uses FastAPI with standard extras (`fastapi[standard]`). `uv sync` will install all dependencies from `pyproject.toml`/`uv.lock`.
- Frontend uses Vite 8, React 19, TypeScript, Tailwind CSS v4 with `@tailwindcss/vite`.
- The backend is configured with build system `uv_build` and module name `app`.
- Authentication, organizations, join requests, update history, inventory, and per-disease demand rates are stored in PostgreSQL (see `backend/.env.example` for `DATABASE_URL`); case forecasts still use the JSON model artifacts copied from `dataProcessing/`.
- `frontend/.env.example` contains `VITE_API_BASE_URL=http://localhost:8000`; override it in `frontend/.env` if the backend runs elsewhere. All frontend API calls go through `src/api/http.ts`, which attaches the bearer token and surfaces backend error messages. The backend reads the organization's state from PostgreSQL for state-month baselines and automatic rainfall lookup.
- See `project_context/README.md` for architecture and backend/frontend behavior. For the Calculator data flow, see `project_context/calculator_README.md`. For what the Dashboard, Calculator, and Inventory pages display and where each value comes from, see `project_context/pages_README.md`. For an agent or teammate setting up a fresh checkout, follow `project_context/agent_setup_README.md`. For which states and districts the models actually cover, and how those counts are generated, see [`project_context/state_district_coverage_README.md`](project_context/state_district_coverage_README.md).

