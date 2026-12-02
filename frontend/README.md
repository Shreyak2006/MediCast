# MediCast Frontend

React + TypeScript + Vite, styled with Tailwind CSS v4. The app talks to the FastAPI backend for all account, organization, inventory, demand-rate, and supply-plan data.

## Run the frontend

Start the backend first (see the [root README](../README.md)), then:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Sign up, create or join an organization with the generated code, then use the Dashboard, Inventory, and Calculator pages.

| Script            | Description                         |
| ----------------- | ----------------------------------- |
| `npm run dev`     | Start the Vite dev server           |
| `npm run build`   | Type-check and build for production |
| `npm run preview` | Preview the production build        |
| `npm run lint`    | Run Oxlint                          |

If the backend is not at the default `http://localhost:8000`, copy `.env.example` to `.env` and set `VITE_API_BASE_URL`. Restart Vite after changing `.env`.

## Connected APIs

| Area | Endpoints |
| --- | --- |
| Session | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` |
| Organizations | `POST /api/organizations`, `POST /api/organizations/join`, `GET /api/organizations/me`, `POST /api/organizations/me/leave`, `GET /api/organizations/me/members` |
| Admin | `GET /api/admin/join-requests`, `POST /api/admin/join-requests/{id}/accept`, `POST /api/admin/join-requests/{id}/reject`, `DELETE /api/admin/members/{id}` |
| Inventory | `GET /api/inventory`, `POST /api/medicines`, `POST /api/inventory`, `POST /api/inventory/remove`, `PUT /api/inventory/rates` |
| Supply plan | `GET /api/supply-plan` |

Every call goes through `src/api/http.ts`, which attaches the opaque bearer token and surfaces the backend's error message. Only the token is stored in `localStorage` under `medicast.token`; everything else is fetched from the server. To sign out of a stale session, clear that key and reload.

The Dashboard and Calculator both read the disease-grouped supply plan. The organization's state is read on the backend, so dengue forecasts use the state-month baseline and the automatic rainfall lookup.

## Backend-provided data

The India dengue map, supply-plan cover estimates, and Calculator seasonality chart are computed by the backend from its model artifacts and served through the analytics, inventory, and supply-plan endpoints. The frontend contains no model logic of its own.

Inventory and per-case demand rates are stored per hospital in PostgreSQL and survive backend restarts. Adding/removing stock and saving rates call the API; there is no browser-local stock state. Stock changes and rate edits require an admin role, which the backend enforces.

For the disease-first planning model and the Dashboard, Inventory, and Calculator data flows, see [`project_context/pages_README.md`](../project_context/pages_README.md).

## Tailwind

Tailwind CSS v4 is enabled through the `@tailwindcss/vite` plugin. Theme customization (colors, fonts, etc.) lives in `tailwind.config.ts`, which is loaded from `src/index.css` with the `@config` directive.
