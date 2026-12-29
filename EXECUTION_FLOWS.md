# MediCast — Execution Flows (Flowchart Reference)

This document describes **how each part of MediCast executes at runtime and offline**, in a step-by-step form that can be turned directly into flowcharts. Every flow has numbered steps, explicit `Yes/No` decision branches, and the exact file, function, endpoint, table, or JSON artifact involved.

Most sections also include a [Mermaid](https://mermaid.js.org/) `flowchart` block, so you can paste them straight into a Mermaid renderer (GitHub, Mermaid Live, Draw.io, Figma plugins, etc.) or use the numbered steps to build your own diagrams.

## How to read a flow

| Symbol | Meaning |
|---|---|
| `Start` / `End` | Flow entry / exit |
| `[Step]` | Action or function call |
| `{Decision?}` | Branch point (`Yes` / `No`, or named branches) |
| `API: METHOD /path` | HTTP boundary (frontend → backend) |
| `DB: table` | PostgreSQL read/write |
| `File: path` | JSON artifact or source file read/written |
| `→` | Next step |

Core rules referenced throughout:
- `per_case = NULL` → `needs_rate`, **never** zero.
- Forecast unavailable → `no_forecast`, **never** zero.
- If any month segment of a horizon lacks a forecast, the whole horizon forecast is withheld (no partial total).
- Cover thresholds are fixed: `good >= 30` days, `watch 14–29`, `critical < 14`.
- Units are never summed across different unit types (tablets, litres, sets, courses, blisters).

---

## 0. High-level system execution map

```mermaid
flowchart TD
  Start(["User opens MediCast"]) --> FE["Frontend (React 19 + Vite)<br/>frontend/src"]
  FE -->|"apiRequest: Bearer token"| BE["FastAPI app<br/>backend/src/app/main.py"]
  BE --> DEP["Auth dependency chain<br/>get_token → get_current_user → get_admin_user"]
  DEP -->|"authorized"| R["Routers<br/>auth / organizations / admin / inventory / supply_plan / analytics / logs"]
  R --> DB[("PostgreSQL<br/>users, sessions, hospitals, join_requests,<br/>medicines, medicine_demand_rates,<br/>stock_movements, update_logs")]
  R --> SVC["Services<br/>demand_plan, dengue_data, cholera,<br/>helpers/rain, supply_catalog"]
  SVC --> ART[("backend/src/app/data/<br/>dengue_model.json<br/>cholera_model.json<br/>rain_latest.json")]
  ART -->|"manual copy + backend restart"| OFF["Offline pipeline<br/>dataProcessing/"]
  OFF --> RAW[("Raw CSVs<br/>dataProcessing/original/")]
  FE -->|"render"| UI["Dashboard / Inventory / Calculator /<br/>Organization / Admin / Profile / Settings"]
```

**Execution order of the whole system:**

1. `Start` → Offline pipeline generates JSON model artifacts → artifacts are copied into `backend/src/app/data/`.
2. PostgreSQL migrations `001`–`007` create the schema.
3. Backend starts (`uv run fastapi dev` or `uvicorn app.main:app`), loads `dengue_model.json`, `cholera_model.json`, `rain_latest.json` **once at import time**, registers CORS and 7 routers.
4. Frontend starts (`npm run dev`), restores session via `GET /api/auth/me`, applies route guards.
5. User works in pages; every request goes through `frontend/src/api/http.ts:apiRequest` → FastAPI dependency chain → router → service/repo → DB or JSON artifact.

---

## 1. App startup & request authorization flow

### 1.1 Backend startup

`Start` → `backend/src/app/config.py` → `backend/src/app/db.py` → `backend/src/app/main.py` → `End`

1. `[File: backend/src/app/config.py]` `Settings()` loads `database_url` with precedence: environment variables > `.env.local` (root) > `.env` (root) > `backend/.env` > `Path(".env")`. Default: `postgresql://postgres:postgres@localhost:5432/Medicast`.
2. `[Start server]` `uvicorn app.main:app` imports `app.main`, which registers `CORSMiddleware` (`allow_origins=["*"]`, all methods/headers) and includes routers in order: `inventory`, `supply_plan`, `analytics`, `auth`, `organizations`, `admin`, `logs`.
3. `[Import-time artifact load]`
   - `services/dengue_data.py` opens `backend/src/app/data/dengue_model.json` and builds `_SEASONAL`, `_MONTH_FALLBACK`, `_OVERALL_MEAN`, `_SLOPE`, `_INTERCEPT`, `_CLIP_MIN/_CLIP_MAX`.
   - `services/cholera.py` calls `_load_model()` → `_validate_model()` on `cholera_model.json` → builds `_STATES` and `_MIN_TOTAL_OBSERVED`. **Malformed artifact raises `ValueError` at startup (fails loudly).**
   - `services/helpers/rain.py` opens `rain_latest.json` → builds `_RAIN_BY_STATE_MONTH`.
4. `[Per-request DB connection]` `db.py:get_connection()` opens a psycopg `Connection[DictRow]` → `yield` → on success `commit()`, on exception `rollback()`, always `close()`.
5. `End` — server listening on `http://localhost:8000` (`/docs` for OpenAPI).

### 1.2 Frontend startup & route guards

`Start` → `frontend/src/main.tsx` → `AuthProvider` → `App.tsx` → `End`

1. `[File: frontend/src/main.tsx]` `createRoot(...).render(<StrictMode><AuthProvider><BrowserRouter><App /></BrowserRouter></AuthProvider></StrictMode>)`.
2. `[File: frontend/src/context/AuthProvider.tsx]` `restoreSession()` runs on mount:
   - `{getToken() exists?}` → `No`: `isLoading = false`, state stays `EMPTY_STATE`.
   - `Yes`: `GET /api/auth/me` → `{success?}` → `Yes`: `setState(restored)`; `No`: `setToken(null)`, `setState(EMPTY_STATE)` → `finally: isLoading = false`.
3. `[File: frontend/src/App.tsx]` `ScrollToTop()` scrolls to `(0,0)` on every pathname change.
4. `[Guard: RequireAuth]` `{isLoading?}` → `Yes`: show `LoadingScreen`; `No` → `{user exists?}` → `No`: `<Navigate to="/login" replace />`; `Yes`: render `AuthLayout` (`WorkspaceShell` / `NavBar` + `<Outlet />`).
5. `[Guard: RequireOrganization]` `{organization exists?}` → `No`: `<Navigate to="/organization" replace />`; `Yes`: continue. Applies to `/dashboard`, `/inventory`, `/calculator`, `/profile`, `/organization-info`, `/admin`.
6. `[Guard: AdminOnly]` `{role === 'admin'?}` → `No`: `<Navigate to="/dashboard" replace />`; `Yes`: render `/admin`.
7. Public routes: `/` (`LandingPage`), `/login`, `/signup`; unknown `*` → `/`.

### 1.3 Every API request (frontend → backend authorization)

```mermaid
flowchart TD
  Start(["Component calls api module"]) --> HTTP["api/http.ts:apiRequest(path, init)"]
  HTTP --> TOK{"getToken() in<br/>localStorage 'medicast.token'?"}
  TOK -->|Yes| HDR["Set Authorization: Bearer &lt;token&gt;"]
  TOK -->|No| BODY
  HDR --> BODY{"init.body present and<br/>no Content-Type?"}
  BODY -->|Yes| JSON["Set Content-Type: application/json"]
  BODY -->|No| FETCH
  JSON --> FETCH["fetch(API_BASE_URL + path)<br/>default http://localhost:8000"]
  FETCH --> OK{"response.ok?"}
  OK -->|No| ERR["Parse body.detail → throw ApiError(message, status)"]
  OK -->|Yes| S204{"status === 204?"}
  S204 -->|Yes| VOID(["return undefined"])
  S204 -->|No| PARSE["return response.json()"]
```

Backend dependency chain (`backend/src/app/dependencies.py`):

1. `[get_token(Authorization header)]` → `{starts with "Bearer " and token non-empty?}` → `No`: `401 "Authentication required"`; `Yes`: return token string.
2. `[get_current_user]` → `DB: SELECT u.id, u.name, u.email, u.role, u.hospital_id, u.is_active FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = %s` → `{row found AND is_active?}` → `No`: `401 "Invalid or expired session"`; `Yes`: return user dict.
3. `[get_admin_user]` (admin routes only) → `{hospital_id is not None AND role == "admin"?}` → `No`: `403 "Admin access required"`; `Yes`: return admin dict.
4. `[Router-level org check]` `_hospital_id(user)` in `routers/inventory.py` and `hospital_id is None` check in `routers/supply_plan.py` → `{member of an organization?}` → `No`: `403 "An organization is required"`; `Yes`: scope all queries by `hospital_id`.
5. `End` — handler executes.

---

## 2. Authentication & session flows

### 2.1 Signup

`Start` → `SignupPage.handleSubmit` → `POST /api/auth/signup` → `End`

1. `[frontend/src/pages/SignupPage.tsx]` Validate: name non-empty, valid email pattern, password >= 8 chars → `{any error?}` → `Yes`: show field errors, stop; `No`: continue.
2. `[AuthProvider.signup → api/auth.ts:signup]` `POST /api/auth/signup` with `{name, email, password}`.
3. `[backend/src/app/security.py]` `hash_password(password)`: PBKDF2-HMAC-SHA256, 200,000 iterations, 16-byte random salt → `"pbkdf2_sha256$200000$<salt>$<derived>"`.
4. `[routers/auth.py:signup]` `DB: INSERT INTO users (hospital_id, name, email, password_hash, role) VALUES (null, ..., 'staff') RETURNING id`.
   - `{UniqueViolation?}` → `Yes`: `409 "An account with this email already exists"`.
5. `[_create_session]` `generate_token()` (`secrets.token_urlsafe(32)`) → `DB: INSERT INTO sessions (token, user_id)`.
6. `[auth_state.py:build_auth_state]` Read `users`, `hospitals` (none yet), `members` (empty), `join_requests` (pending none) → return `AuthState` with `organization = null`, `role = null`, `pending_join_code = null`.
7. `[frontend]` `setToken(response.token)` in `localStorage`, `AuthProvider.setState(nextState)`, `navigate('/organization')` (since `organization` is null).
8. `End` — 201 Created with `{token, ...AuthState}`.

### 2.2 Login

`Start` → `LoginPage.handleSubmit` → `POST /api/auth/login` → `End`

1. `[LoginPage.tsx]` Validate email pattern and password >= 8 chars → `{invalid?}` → `Yes`: field errors, stop.
2. `[api/auth.ts:login]` `POST /api/auth/login` with `{email, password}`.
3. `[routers/auth.py:login]` `DB: SELECT id, name, email, password_hash, is_active FROM users WHERE lower(email) = %s`.
4. `{user exists AND is_active AND verify_password(password, password_hash)?}` → `No`: `401 "Invalid email or password"`; `Yes`: continue.
5. `[_create_session → build_auth_state]` Insert session token; read user, organization, members, latest pending join request.
6. `[LoginPage.tsx]` `setToken`, `setState`, then `{nextState.organization?}` → `Yes`: `navigate('/dashboard')`; `No`: `navigate('/organization')`.
7. `End`.

### 2.3 Session restore, logout, profile update, password change

| Flow | Steps |
|---|---|
| **Session restore** | `Start` → `AuthProvider.restoreSession()` → `{token in localStorage?}` → `No`: `isLoading=false`, `End`; `Yes`: `GET /api/auth/me` → `{ok?}` → `Yes`: `setState(AuthState)`; `No`: `setToken(null)`, clear state → `isLoading=false` → `End` |
| **Logout** | `Start` → `NavBar.handleLogout()` → `AuthProvider.logout()` → `POST /api/auth/logout` (backend `DB: DELETE FROM sessions WHERE token = %s`) → `finally: setToken(null), setState(EMPTY_STATE)` → `window.location.replace('/')` → `End` |
| **Profile name update** | `Start` → `ProfilePage.handleProfileSubmit` → `PUT /api/auth/me` `{name}` → `DB: SELECT name` → `diff_fields({"name"}, ...)` → `DB: UPDATE users SET name` → `record_update(section="profile")` if changed → `build_auth_state` → `AuthProvider.setState` → `ProfilePage.refreshLogs()` (`GET /api/logs/me`) → `End` |
| **Password change** | `Start` → `SettingsPage.handlePasswordSubmit` (current required, new >= 8, confirm matches) → `POST /api/auth/change-password` → `DB: SELECT password_hash` → `{verify_password(current)?}` → `No`: `400 "Current password is incorrect"`; `Yes`: `DB: UPDATE users SET password_hash = hash_password(new)` → `record_update(section="security", changed_fields=["Password"])` → `End` |

---

## 3. Organization & membership flows

### 3.1 Create organization (become admin + seed inventory)

```mermaid
flowchart TD
  Start(["OrganizationPage: handleCreate"]) --> V["Validate name, state, district,<br/>6-digit pincode, hospital type"]
  V -->|invalid| ERR["Show field errors"] --> End1(["End"])
  V -->|valid| POST["POST /api/organizations"]
  POST --> CHK{"users.hospital_id is null?"}
  CHK -->|No| C409["409 already belongs to an org"] --> End1
  CHK -->|Yes| CODE["Generate unique join_code ORG-XXXXX<br/>(up to 10 attempts)"]
  CODE -->|"all 10 taken"| E500["500 could not generate code"] --> End1
  CODE -->|found| INS["DB: INSERT hospitals<br/>DB: UPDATE users SET hospital_id, role='admin'"]
  INS --> SEED["inventory_repo.ensure_default_inventory:<br/>seed diseases, CATALOG medicines, demand rates"]
  SEED --> REJ["DB: reject this user's pending join_requests"]
  REJ --> ME["api/organizations.ts: GET /api/auth/me"]
  ME --> UI["AuthProvider.setState → show created join code"] --> End2(["End"])
```

1. `[frontend/src/pages/OrganizationPage.tsx:handleCreate]` Validate name, `state`, `district`, `PINCODE_PATTERN = /^[1-9][0-9]{5}$/`, `hospital_type` in `government|private|clinic`. Districts list comes from `frontend/src/data/districts.ts` filtered by selected state.
2. `[AuthProvider.createOrganization → api/organizations.ts]` `POST /api/organizations` → then `GET /api/auth/me` (`getMe()`).
3. `[routers/organizations.py:create_organization]` `{already in org?}` → `409`; generate `ORG-` + 5 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, retry up to 10 times if taken.
4. `DB: INSERT INTO hospitals (name, state, district, pincode, hospital_type, join_code) RETURNING ...`.
5. `DB: UPDATE users SET hospital_id = <new id>, role = 'admin' WHERE id = <user id>`.
6. `[inventory_repo.py:ensure_default_inventory]` → Section 4.5 (seed `diseases`, `medicines`, `medicine_demand_rates` from `services/supply_catalog.py:CATALOG`).
7. `DB: UPDATE join_requests SET status='rejected', resolved_at=now() WHERE user_id=%s AND status='pending'`.
8. `[organizationApi]` calls `getMe()` → `AuthProvider.setState` → `OrganizationPage.setCreatedCode(code)` → copy-code UI.
9. `End` — 201 Created; user's state now has `organization`, `role = "admin"`, `members`.

### 3.2 Request to join an organization → admin accept/reject

```mermaid
flowchart TD
  Start(["Staff enters join code"]) --> POST["POST /api/organizations/join"]
  POST --> C1{"already in an org?"}
  C1 -->|Yes| E409["409"] --> EndX(["End"])
  C1 -->|No| C2{"join_code matches hospital?"}
  C2 -->|No| E404["404 Organization not found"] --> EndX
  C2 -->|Yes| C3{"pending request for<br/>this user + hospital?"}
  C3 -->|Yes| E409b["409 duplicate pending request"] --> EndX
  C3 -->|No| INS["DB: INSERT join_requests (pending)"]
  INS --> STATE["build_auth_state → pending_join_code"]
  STATE --> WAIT["OrganizationPage: 'request sent' view<br/>Check status → refresh() → GET /api/auth/me"]
  WAIT --> ADMIN{"Admin accepts or rejects?"}
  ADMIN -->|Accept| A1["POST /api/admin/join-requests/{id}/accept<br/>user.hospital_id = org, role='staff'<br/>request.status='approved'<br/>record_update(join_requests, accept)"]
  ADMIN -->|Reject| R1["POST /api/admin/join-requests/{id}/reject<br/>request.status='rejected'<br/>record_update(join_requests, reject)"]
  A1 --> A2["AdminPage: refresh() → GET /api/auth/me"]
  R1 --> R2["Staff Check status → pending_join_code becomes null"]
  A2 --> EndOK(["Staff now has org access → /dashboard"])
  R2 --> EndOK2(["Staff can request another org"])
```

1. `[OrganizationPage.handleJoin]` → `POST /api/organizations/join` `{code}` (uppercased in `JoinRequestCreate`).
2. `[routers/organizations.py:request_to_join]` Checks: no current org (`409`), hospital found by `join_code` (`404`), no existing pending request for `(user_id, hospital_id)` (`409`) → `DB: INSERT INTO join_requests` → returns `build_auth_state` (now includes `pending_join_code`).
3. `[OrganizationPage.handleCheckStatus]` `refresh()` → `GET /api/auth/me` → `{organization?}` → `Yes`: `navigate('/dashboard')`; `{pendingJoinCode?}` → `Yes`: "still pending approval"; `No`: "no longer pending", reset form.
4. `[AdminPage.handleRequest]` `GET /api/admin/join-requests` lists pending requests for `admin.hospital_id`.
   - **Accept**: `POST /api/admin/join-requests/{id}/accept` → `_get_pending_request` (`404` / `409` if not pending) → `DB: UPDATE users SET hospital_id=<admin org>, role='staff'` → `DB: UPDATE join_requests SET status='approved', resolved_at=now()` → `record_update(section="join_requests", action="accept")` → `AuthProvider.refresh()` → remove request from UI list.
   - **Reject**: `POST /api/admin/join-requests/{id}/reject` → `_get_pending_request` → `DB: UPDATE join_requests SET status='rejected'` → `record_update(..., action="reject")` → remove from UI list.

### 3.3 Organization info edit, member management, leave/remove

| Flow | Endpoint chain & decisions |
|---|---|
| **Admin edits org details** | `OrganizationInfoPage.handleSubmit` (requires name/state/district, 6-digit pincode, hospital type) → `PUT /api/organizations/me` (`get_admin_user`, else 403) → `diff_fields` → `DB: UPDATE hospitals` → `record_update(section="organization")` if changed → `getMe()` → `AuthProvider.setState` |
| **Admin edits member** | `AdminPage.handleUpdateMember` → `PUT /api/admin/members/{member_id}` → `{editing self and new role != admin?}` → `400`; `{member in same hospital?}` → `No`: `404`; `diff_fields` → `DB: UPDATE users` (`UniqueViolation` → `409`) → `record_update(section="members", action="update")` → `AuthProvider.refresh()` |
| **Admin removes member** | `AdminPage.confirmRemoveMember` → `DELETE /api/admin/members/{member_id}` → `{removing self?}` → `400`; `{member in org?}` → `No`: `404`; `DB: UPDATE users SET hospital_id=null, role='staff'` → `record_update(section="members", action="remove")` → `refresh()` |
| **Non-admin leaves org** | `OrganizationInfoPage.handleLeave` → `POST /api/organizations/me/leave` → `{role == "admin"?}` → `Yes`: `400 "Admins cannot leave"`; `No`: `DB: UPDATE users SET hospital_id=null, role='staff'` → `record_update(section="organization", action="leave")` → `build_auth_state` → `navigate('/organization')` |
| **Copy join code** | `OrganizationPage.copyCreatedCode` / `OrganizationInfoPage.copyCode` → `navigator.clipboard.writeText(code)` → `{clipboard allowed?}` → `Yes`: `copied=true` for 2.5s; `No`: ignore |

---

## 4. Inventory & demand-rate execution flow

All `/api/inventory`, `/api/medicines*` endpoints require `get_current_user` + `_hospital_id(user)` (403 without organization). Every query is scoped to `hospital_id`. One `get_connection()` per request means data writes and `stock_movements` audit rows are in the **same transaction**.

### 4.1 Load inventory + supply plan

1. `Start` → `InventoryPage.useEffect` → `loadData()`.
2. `Promise.all([getInventory(), getSupplyPlan({ start_date: `${YYYY-MM}-01`, days: 30 })])` — note: **current month start**, 30 days.
3. `[inventory_repo.py:list_inventory]` `DB: SELECT id, name, unit, quantity, is_active, yearly_sales FROM medicines WHERE hospital_id=%s ORDER BY is_active DESC, lower(btrim(name)), id`.
4. For each medicine row, `[_rates]` `DB: SELECT ... FROM medicine_demand_rates r JOIN diseases d ON d.id=r.disease_id WHERE r.medicine_id=%s AND r.is_active ORDER BY d.name, r.id`.
5. `[getSupplyPlan]` → Section 6 (`build_supply_plan`).
6. `{Promise.all succeeded?}` → `No`: `setMedicinesError("Could not load inventory...")`; `Yes`: `setMedicines(items)`, `setPlan(nextPlan)`, keep selected medicine if still present else first active medicine.
7. `End` — `StockLedger` renders stock rows, cover meter, and restock queue using `lib/cover.ts`.

### 4.2 Add or remove stock

```mermaid
flowchart TD
  Start(["InventoryPage: openModal('add' | 'remove')"]) --> VAL["Validate: positive whole number;<br/>for remove: amount &lt;= selected.quantity"]
  VAL -->|invalid| ERR["Show error"] --> EndX(["End"])
  VAL -->|valid| C{"mode?"}
  C -->|add| ADD["POST /api/inventory {medicine, quantity, unit?}"]
  C -->|remove| REM["POST /api/inventory/remove {medicine, quantity}"]
  ADD --> UPSERT["inventory_repo.add_stock:<br/>INSERT medicines ... ON CONFLICT (hospital_id, lower(btrim(name)))<br/>DO UPDATE SET quantity = quantity + excluded.quantity"]
  UPSERT --> MOV1["_record_movement(reason='add')"]
  REM --> LOCK["inventory_repo.remove_stock:<br/>SELECT ... FOR UPDATE"]
  LOCK --> CHK{"row found /<br/>quantity &lt;= old_quantity?"}
  CHK -->|No| STATUS["404 Medicine not found<br/>or 409 InsufficientStock"] --> EndX
  CHK -->|Yes| UPD["UPDATE medicines SET quantity = old - qty"]
  UPD --> MOV2["_record_movement(reason='remove')"]
  MOV1 --> AUDIT["DB: INSERT stock_movements<br/>(old_quantity, new_quantity, change, reason, user_id)"]
  MOV2 --> AUDIT
  AUDIT --> RELOAD["InventoryPage.loadData(quiet: true)"]
  RELOAD --> CLOSE["Show confirmation, clear quantity, close modal"] --> EndOK(["End"])
```

Key functions in `backend/src/app/inventory_repo.py`:
- `add_stock` — **UPSERT** (`on conflict (hospital_id, lower(btrim(name)))`) so concurrent receipts cannot overwrite each other; `_record_movement(..., "add")`.
- `remove_stock` — `SELECT ... FOR UPDATE`, checks `MedicineNotFound` (404) and `InsufficientStock` (409), decrements, `_record_movement(..., "remove")`.
- `_record_movement` — `DB: INSERT INTO stock_movements (medicine_id, user_id, old_quantity, new_quantity, change, reason)`.

### 4.3 Create or retire a medicine

| Flow | Steps |
|---|---|
| **Create** | `InventoryPage.addNewMedicine()` → `POST /api/medicines` `{medicine, unit?}` → `_normalize_medicine_name` (422 if blank) → `inventory_repo.create_medicine` (savepoint `with connection.transaction()`; `UniqueViolation` → `DuplicateMedicine` → `409`) → `DB: INSERT medicines (quantity=0)` → `_item` loads active rates → `loadData({quiet:true})` → select new medicine |
| **Retire** | `InventoryPage.retireSelectedMedicine()` → `POST /api/medicines/retire` `{medicine}` → `inventory_repo.retire_medicine` → `SELECT ... FOR UPDATE` (`MedicineNotFound` → `404`) → `DB: UPDATE medicines SET is_active=false` (stock and movement history preserved) → `loadData({quiet:true})` → select fallback active medicine. Retired items are skipped by `build_supply_plan`. |

### 4.4 Set per-case demand rate + yearly normal usage

1. `Start` → `InventoryPage.handleSubmit` in `mode='rate'` → validate:
   - `per_case`: blank → `null` (`needs_rate`), otherwise finite number >= 0.
   - `sharePercent`: 0–100 → `applies_to_share = share / 100`.
   - `yearly_sales`: blank → `null` (clear), otherwise finite integer >= 0.
2. `[api/inventory.ts:updateDemandRate]` `PUT /api/inventory/rates` `{medicine, disease, per_case, applies_to, applies_to_share, yearly_sales}`.
3. `[routers/inventory.py:update_demand_rate]` normalize medicine, lowercase disease (422 if blank) → `[inventory_repo.set_demand_rate]`:
   - `DB: SELECT medicine WHERE hospital_id=%s AND lower(btrim(name))=...` → `{found?}` → `No`: `MedicineNotFound` → `404`.
   - `DB: SELECT id FROM diseases WHERE lower(name)=%s` → `{found?}` → `No`: `DiseaseNotFound` → `422`.
   - `DB: INSERT INTO medicine_demand_rates ... ON CONFLICT (medicine_id, disease_id) DO UPDATE SET per_case, applies_to, applies_to_share, is_active=true`.
4. `{"yearly_sales" in update.model_fields_set?}` → `Yes`: `[inventory_repo.set_yearly_sales]` `DB: UPDATE medicines SET yearly_sales = %s` (updates same transaction); `No`: skip.
5. `[InventoryPage]` `loadData({quiet:true})` → confirmation message → close modal.
6. `End`. *Note:* `PUT /api/inventory/yearly-sales` exists in the backend as a standalone path; the current UI saves yearly sales through the rate dialog above.

### 4.5 Default catalog seeding (`ensure_default_inventory`)

Called automatically inside `POST /api/organizations` (and safe to re-run; never overwrites existing values):

1. `Start` → for disease in `("dengue", "cholera")`: `DB: INSERT INTO diseases (name) SELECT ... WHERE NOT EXISTS (...)`.
2. For every `entry` in `backend/src/app/services/supply_catalog.py:CATALOG` (8 canonical medicines): `DB: INSERT INTO medicines (hospital_id, name, unit, quantity=0) ... WHERE NOT EXISTS (...)`.
3. For every `rate` in `entry["rates"]`: `DB: INSERT INTO medicine_demand_rates ... SELECT ... FROM diseases d WHERE lower(d.name)=... ON CONFLICT (medicine_id, disease_id) DO NOTHING`.
4. `End` — new hospital has stock ledger at 0 with provisional `per_case`, `applies_to`, `applies_to_share`, `note` (some `per_case = NULL` intentionally → `needs_rate`).

---

## 5. Forecast services (runtime)

These services are pure Python + JSON artifacts (no pandas/sklearn at runtime). Source artifacts come from Section 9.

### 5.1 Rainfall lookup — `services/helpers/rain.py:get_rain_prev_departure(state, year, month)`

```mermaid
flowchart TD
  Start(["get_rain_prev_departure(state, year, month)"]) --> PM{"month == 1?"}
  PM -->|Yes| DEC["prev_year = year - 1<br/>prev_month = 12"]
  PM -->|No| SUB["prev_year = year<br/>prev_month = month - 1"]
  DEC --> KEY
  SUB --> KEY["month_key = 'YYYY-MM'<br/>state_key = normalize_state(state)"]
  KEY --> LOOK["_RAIN_BY_STATE_MONTH.get((state_key, month_key))"]
  LOOK --> FOUND{"entry exists?"}
  FOUND -->|No| NONE(["return None — no rainfall adjustment"])
  FOUND -->|Yes| COMP{"is_complete AND departure is not None?"}
  COMP -->|No| NONE
  COMP -->|Yes| DEP(["return float(departure)"])
```

`normalize_state` lowercases, trims, replaces `&` with `and`, collapses whitespace, and applies `NAME_MAPPING` (e.g. `pudukkottai → pudukottai`, `andaman and nicobar → andaman and nicobar islands`, and Dadra & Nagar Haveli / Daman & Diu merged into one key).

### 5.2 Dengue forecast — `services/dengue_data.py`

**Monthly baseline (`baseline_log_cases(state, month)`):**
1. `state_key = normalize_state(state)` → `{ (state_key, month) in _SEASONAL from dengue_model.json? }` → `Yes`: return `(mean_log_cases, "state_month")`.
2. `No` → `{ month in _MONTH_FALLBACK? }` → `Yes`: return `(month_fallback[month], "month_fallback")`.
3. `No`: return `(_OVERALL_MEAN, "overall")`.

**Monthly prediction (`predicted_cases_for_state_month`):**
1. `baseline_log, _ = baseline_log_cases(state, month)`.
2. `{rain_prev_departure provided?}` → `No`: `requested_log = baseline_log`, `adjustment_applied = False`; `Yes`: `clipped = max(-1.0, min(2.0, departure))` (bounds from `clip_bounds`), `requested_log = baseline_log + intercept + slope * clipped`, `adjustment_applied = True`.
3. `return (math.expm1(requested_log), adjustment_applied)`.

**Horizon projection (`dengue_expected_cases_for_horizon`):**
1. `{rain_prev_departure is None AND state is not None?}` → `Yes`: look up `get_rain_prev_departure(state, year, month)`.
2. `predicted_monthly = predicted_cases_for_state_month(...)`.
3. `days_in_month = calendar.monthrange(year, month)[1]`.
4. `return predicted_monthly * days / days_in_month` — **always available** (never `None`).

**Analytics helpers:**
- `predicted_dengue_cases(year, month)`: for each state in `model_states()` → `get_rain_prev_departure` → `predicted_cases_for_state_month` → `{state, predicted_cases, adjustment_applied}`.
- `seasonality_for_state(state)`: for `month = 1..12` → `expm1(baseline_log_cases(state, month)[0])` → 12 floats.

### 5.3 Cholera baseline — `services/cholera.py`

`Start` → `calculate_cholera(state, month, days, year)` → status decision chain → `End`

1. `[Import time]` `_load_model()` → `_validate_model()` checks `thresholds`, `states` list (non-empty, unique normalized names, supported statuses, valid counts/coverage/monthly_stats) → `_STATES`, `_MIN_TOTAL_OBSERVED` (= 5 in current artifact).
2. `state_key = _normalize_state(state)` (lowercase, trim, `& → and`, collapse whitespace) → `{info = _STATES.get(state_key)?}` → `No`: `status = "unknown_state"`, `predicted_cases = None`, `fallback_reason` = "state is required" or "state not found in Cholera baseline" → `End`.
3. `{total_observed_state_months == 0?}` → `Yes`: `status = "no_data"`, `predicted = None`.
4. `{total < _MIN_TOTAL_OBSERVED?}` → `Yes`: `status = "insufficient_history"`, `predicted = None`.
5. `No`: find `entry` in `monthly_stats` with `month == selected month`.
   - `{entry exists AND observations >= 2 AND mean_cases is not None?}` → `Yes`: `status = "available"`, `predicted = float(mean_cases)`.
   - `No`: `status = "month_not_observed"`, `predicted = None`, `fallback_reason` distinguishes 0 observations / 1 yearly observation / no reported totals despite >= 2 observations.
6. `{days is not None AND predicted is not None?}` → `Yes`: `forecast_cases = predicted * days / calendar.monthrange(year, month)[1]`; `No`: no `forecast_cases`.
7. `[cholera_expected_cases_for_horizon]` returns `(forecast_cases, "available", None)` only when `status == "available"`; otherwise `(None, status, fallback_reason)`.
8. `End` — no ML model, historical state-month mean only, no imputation of missing months.

### 5.4 Analytics endpoints

| Endpoint | Auth | Flow |
|---|---|---|
| `GET /api/analytics/dengue-states?month=YYYY-MM` | `get_current_user` (no org check) | `_parse_month` (default current year/month) → `dengue_data.predicted_dengue_cases(year, month)` → list of `{state, predicted_cases, adjustment_applied}` |
| `GET /api/analytics/dengue-seasonality?state=...` | `get_current_user` (no org check) | `dengue_data.seasonality_for_state(state)` → 12 `DengueSeasonalityPoint(month, label, predicted_cases)` |

---

## 6. Supply-plan computation flow (core backend)

Entry point: `GET /api/supply-plan?start_date=YYYY-MM-DD&days=30` (also `month=YYYY-MM` deprecated, or no date → today). `days` constrained `15..365`. Requires `get_current_user` + `hospital_id`.

```mermaid
flowchart TD
  Start(["GET /api/supply-plan"]) --> G1{"hospital_id present?"}
  G1 -->|No| E403["403 An organization is required"] --> EndX(["End"])
  G1 -->|Yes| LOAD["DB: SELECT state FROM hospitals<br/>inventory_repo.list_inventory"]
  LOAD --> DATE{"start_date / month / neither?"}
  DATE -->|start_date| D1["resolved_start = date.fromisoformat(start_date)"]
  DATE -->|month| D2["resolved_start = first day of month (deprecated)"]
  DATE -->|neither| D3["resolved_start = date.today()"]
  D1 --> BUILD
  D2 --> BUILD
  D3 --> BUILD["demand_plan.build_supply_plan(inventory, state, start_date, days)"]
  BUILD --> SEG["month_segments(start, days)<br/>split into (year, month, seg_days)"]
  SEG --> FC["for each disease: _forecast()<br/>sum available segment cases;<br/>worst status wins; if any segment unavailable → None"]
  FC --> LOOP["for each active medicine and each demand rate:<br/>required=ceil(expected_cases * share * per_case)<br/>gap=max(0, required - on_hand)<br/>days_of_cover=on_hand / (required/days)"]
  LOOP --> ST["status: needs_rate / no_forecast /<br/>good / watch / critical"]
  ST --> TOT["medicine totals:<br/>baseline=ceil(yearly_sales/365*days) if set<br/>required=baseline + outbreak (withhold if incomplete)<br/>gap, days_of_cover, status"]
  TOT --> RESP(["Return {year, month, days, state, diseases[], medicines[]}"])
```

### 6.1 Step-by-step `backend/src/app/services/demand_plan.py:build_supply_plan`

1. `Start` — inputs: `inventory` (from `inventory_repo`), `state` (from `hospitals.state`), `start_date`, `days`.
2. `[month_segments(start, days)]` split `[start, start + days)` into `(year, month, days_in_segment)` calendar-month chunks (last may be partial).
3. `[_forecast(disease, state, start_date, days)]` cached once per disease:
   - For each segment: `dengue` → `dengue_expected_cases_for_horizon(...)` (always `available`); `cholera` → `cholera_expected_cases_for_horizon(...)`; anything else → `(None, "no_model", reason)`.
   - Severity ranking: `available(0) < month_not_observed(1) < insufficient_history(2) < no_data(3) < no_model(4)`; any other status (e.g. `unknown_state`) defaults to severity `99`, so it wins as the worst. Track worst status and first reason.
   - `{worst_status != "available"?}` → `Yes`: return `(None, worst_status, reason)` — **withhold whole horizon, no partial sum**; `No`: return `(sum(segment_cases), "available", None)`.
4. For each `item` in `inventory`: `{item.is_active?}` → `No`: skip (retired medicine excluded from plan).
5. Read `on_hand = item.quantity`, `unit`, `yearly_sales`, `rates`; create `medicine_totals[item["medicine"]]` accumulator. `{rates empty?}` → `Yes`: `has_unrated = True` (visible setup gap).
6. For each `rate` in `rates`:
   - Look up cached `forecasts[disease]` (compute if first time).
   - `{per_case is not None AND expected_cases is not None?}` → `Yes`: `required = math.ceil(expected_cases * applies_to_share * per_case)`; `No`: `required = None`.
   - `days_of_cover = on_hand / (required / days)` if `required > 0` else `None`.
   - `gap = max(0, required - on_hand)` if `required is not None` else `None`.
   - Status decision (see table below) → append row to `disease_items[disease]`; update `total["has_unrated"]`, `total["has_no_forecast"]`, `total["has_rated"]`, and `total["required"] += required` for rated rows.
7. Build `diseases[]` sorted by `{"dengue":0, "cholera":1}` then name: `{disease, expected_cases, status, reason, items}`.
8. For each medicine (sorted case-insensitively by name):
   - `incomplete = has_unrated OR has_no_forecast`; `outbreak_required = total["required"]`.
   - `{yearly_sales is not None?}` → `Yes`: `baseline = ceil(yearly_sales / 365 * days)`, `has_no_baseline = False`; `No`: `baseline = None`, `has_no_baseline = True`.
   - Combined `required`:
     - `has_no_baseline` → `outbreak_required` if `not incomplete AND has_rated` else `None`.
     - baseline present → `baseline + outbreak_required` if `not incomplete AND has_rated` else `None`.
   - `gap = max(0, required - on_hand)` if `required is not None` else `None`; `days_of_cover` from `required`.
   - Status: `has_unrated → needs_rate`; else `has_no_forecast → no_forecast`; else `_cover_status(days_of_cover, required)`.
   - Append `{medicine, unit, on_hand, required, gap, days_of_cover, status, diseases, has_unrated, has_no_forecast, baseline, outbreak, has_no_baseline}`.
9. Return `{year, month, days, state, diseases, medicines}` → `End`.

### 6.2 Status decision table (flowchart branch rules)

| Condition | `status` | `required` / `gap` |
|---|---|---|
| `per_case is None` (or no rates at all) | `needs_rate` | `null` |
| `expected_cases is None` | `no_forecast` | `null` |
| `required <= 0` | `good` | `0` / `0` |
| `days_of_cover >= 30` | `good` | computed |
| `14 <= days_of_cover < 30` | `watch` | computed |
| `days_of_cover < 14` or `None` | `critical` | computed |
| Medicine combined total with any unrated or no-forecast disease | `needs_rate` / `no_forecast` | `null` (withheld) |

---

## 7. Frontend page execution flows

### 7.1 Dashboard — `frontend/src/pages/DashboardPage.tsx`

```mermaid
flowchart TD
  Start(["User opens /dashboard"]) --> INIT["monthKey = current YYYY-MM<br/>horizonDays = '30'<br/>months = recent 12 + 4"]
  INIT --> FETCH["useEffect: getSupplyPlan({start_date: monthKey + '-01', days})"]
  FETCH --> OK{"request ok?"}
  OK -->|No| ERR["Show error + 'Try again'<br/>(retryCount++ triggers effect)"] --> EndX(["End"])
  OK -->|Yes| DER["Derive from plan.medicines:<br/>expectedCases, short, critical, watch, setup"]
  DER --> LVL{"readiness precedence"}
  LVL -->|"medicines.length == 0"| S1["setup: 'No stock tracked'"]
  LVL -->|"critical > 0"| S2["risk: 'At risk'"]
  LVL -->|"setup > 0"| S3["setup: 'Needs setup'"]
  LVL -->|"short > 0 or watch > 0"| S4["watch: 'Watch'"]
  LVL -->|else| S5["ready: 'Ready'"]
  S1 --> RENDER
  S2 --> RENDER
  S3 --> RENDER
  S4 --> RENDER
  S5 --> RENDER["Render ReadinessBanner (4 stats),<br/>Restock priorities (short, top 5),<br/>Needs setup (top 5), disease cards"]
  RENDER --> SEAS["SeasonalityChart(state=org.state, disease='dengue', highlightMonth=monthKey)"]
  SEAS --> API2["GET /api/analytics/dengue-seasonality?state=..."]
  API2 --> EndOK(["End"])
```

1. On mount / when `monthKey`, `horizonDays`, or `retryCount` changes: `setIsLoading(true)`, `setError('')`, `getSupplyPlan({ start_date: `${monthKey}-01`, days: Number(horizonDays) })`.
2. Derived values from `plan.medicines`: `expectedCases` = sum of available `plan.diseases[].expected_cases`; `shortMedicines` = `(gap ?? 0) > 0`; `criticalMedicines` = `status == 'critical'`; `watchMedicines` = `status == 'watch'`; `setupMedicines` = `has_unrated || has_no_forecast`.
3. Readiness level precedence (first match wins): no medicines → `setup` ("No stock tracked"); any critical → `risk` ("At risk"); any setup gap → `setup` ("Needs setup"); any short/watch → `watch` ("Watch"); otherwise `ready` ("Ready").
4. `restockItems`: `shortMedicines` sorted by `days_of_cover` ascending, then `gap` descending; top 5; subtitle adds `"Normal use X + outbreak Y"` or `"Excludes normal usage"` when `has_no_baseline`.
5. `setupItems`: `setupMedicines` sorted by `has_unrated` descending then name; top 5; badge `"Set rate"` or `"No forecast"`.
6. Render `ReadinessBanner` with 4 stats (Forecast cases, Short items, Runout risk, Setup gaps), two `PriorityList` panels, disease outlook cards, and `SeasonalityChart` (dengue only, `state = organization?.state`).
7. Selecting a different month/horizon in `PageHeader` updates state → effect re-fetches → `End`.

### 7.2 Inventory page — `frontend/src/pages/InventoryPage.tsx`

1. `Start` → mount → `loadData()` (`Promise.all([getInventory(), getSupplyPlan({start_date: `${currentMonthKey()}-01`, days: 30})])`) → Section 4.1.
2. Render `StockLedger` with medicine selector, search filter (`lib/search.ts`), `CoverageMeter`, `CoverStatus` (`lib/cover.ts`), restock queue, and action buttons: **Add stock**, **Remove stock**, **Set rate**, plus medicine management (add new / retire).
3. `{Action selected?}`
   - `Add` / `Remove` → `openModal(medicine, mode)` → `handleSubmit` → Section 4.2 → `loadData({quiet:true})`.
   - `Set rate` → `openModal(medicine, 'rate')` → `populateRateFields` (loads existing `per_case`, `applies_to`, `applies_to_share`, `yearly_sales`) → `changeRateDisease` re-populates → `handleSubmit` → Section 4.4 → `loadData({quiet:true})`.
   - `Add new medicine` → `addNewMedicine()` → `POST /api/medicines` → `loadData({quiet:true})` → select new item.
   - `Retire` → confirmation dialog → `retireSelectedMedicine()` → `POST /api/medicines/retire` → `loadData({quiet:true})` → select fallback item.
4. Every successful mutation shows a confirmation toast; failures show `ApiError.message` in the modal.
5. `End`.

### 7.3 Calculator page — `frontend/src/pages/CalculatorPage.tsx`

```mermaid
flowchart TD
  Start(["User opens /calculator"]) --> FORM["Form: disease (dengue|cholera), days (15/30/60/90/180/365)<br/>startDate = today (en-CA)"]
  FORM --> CHANGE{"disease or days changed?"}
  CHANGE -->|Yes| CLEAR["setPlan(null), setError('')"] --> FORM
  CHANGE -->|"Show plan clicked"| SUB["handleSubmit: getSupplyPlan({start_date: today, days})"]
  SUB --> ERR{"API error?"}
  ERR -->|Yes| E["setPlan(null), show error Notice"] --> EndX(["End"])
  ERR -->|No| P["setPlan(data); scroll result section into view + focus heading"]
  P --> B1{"selectedDisease exists?"}
  B1 -->|No| M1["'No demand rates configured for disease'"] --> EndX
  B1 -->|Yes| B2{"forecast status == 'available'?"}
  B2 -->|No| M2["Show disease.reason / no forecast"] --> EndX
  B2 -->|Yes| B3{"items.length > 0?"}
  B3 -->|No| M1
  B3 -->|Yes| RES["Headline: shortCount of calculableCount<br/>Metrics: expected cases, short count, can't calculate<br/>SupplyPlanTable(items, expectedCases, horizonDays, startDate)"]
  RES --> B4{"cantCount > 0?"}
  B4 -->|Yes| SETUP["'Set up needed' list with links to /inventory"] --> EndOK(["End"])
  B4 -->|No| EndOK
```

Notes:
- `startDate = new Date().toLocaleDateString('en-CA')` → `YYYY-MM-DD` (today), **not** first of month (unlike Dashboard/Inventory).
- `getDisplayStatus(item)`: `required === 0` → `enough`; `needs_rate` / `no_forecast` / `required === null` → `cant_calculate`; `(gap ?? 0) > 0` → `short`; else `enough`.
- `SupplyPlanTable` renders rows for the selected disease with a `CalcPanel` showing the formula inputs/result, cover bar, and `runout_date = startDate + stockLastsDays`.
- Changing disease or horizon clears the displayed plan; user must press **Show plan** again.

### 7.4 Admin page — `frontend/src/pages/AdminPage.tsx`

1. `Start` → guarded by `RequireAuth` + `RequireOrganization` + `AdminOnly` (`role === 'admin'`).
2. `useEffect` → `fetchPendingRequests()` → `GET /api/admin/join-requests` → `setPendingRequests` (error → "Unable to load join requests").
3. Search filtering via `lib/search.ts:filterBySearch` on both pending requests and members.
4. `{User action?}`
   - **Accept request** → `handleRequest(request, 'accept')` → `POST /api/admin/join-requests/{id}/accept` → `AuthProvider.refresh()` (`GET /api/auth/me`) → remove from local list → success message.
   - **Reject request** → `POST /api/admin/join-requests/{id}/reject` → remove from local list → success message.
   - **Edit member** → `startEditing` → `handleUpdateMember` (name & email required) → `AuthProvider.updateMember()` → `PUT /api/admin/members/{id}` + `refresh()` → close editor.
   - **Remove member** → `confirmRemoveMember` → `AuthProvider.removeMember()` → `DELETE /api/admin/members/{id}` + `refresh()` → close dialog.
5. `End`.

### 7.5 Profile, Settings, Organization Info, Analytics components

| Part | Execution flow |
|---|---|
| **ProfilePage** (`/profile`) | `useEffect` → `getMyUpdateLogs()` (`GET /api/logs/me`) → render profile rows + update history with search → `{Edit name}` → `handleProfileSubmit` (name required) → `updateProfile` (`PUT /api/auth/me`) → `refreshLogs()` → `End` |
| **SettingsPage** (`/settings`) | `{Edit password}` → `handlePasswordSubmit` (current required, `new_password.length >= 8`, `new === confirm`) → `changePassword` (`POST /api/auth/change-password`) → clear fields, success status → `End` |
| **OrganizationInfoPage** (`/organization-info`) | Render org details/members from `useAuth()`, copy join code → `{Admin edits details}` → `handleSubmit` (required fields + pincode pattern) → `updateOrganization` (`PUT /api/organizations/me` + `getMe()`) → `{Non-admin leaves}` → `handleLeave` → `leaveOrganization` (`POST /api/organizations/me/leave`) → `navigate('/organization')` → `End` |
| **SeasonalityChart** (used on Dashboard) | `{disease === 'dengue'?}` → `No`: placeholder panel; `Yes`: `getDengueSeasonality(state)` (`GET /api/analytics/dengue-seasonality`) → map month 1..12 to recent 12 months → compute peak, highlight `highlightMonth` → render Recharts chart → `End` |
| **IndiaDengueMap** (component available, **not currently mounted on any page**) | `useEffect(month.key)` → `getDengueStateCases(month.key)` (`GET /api/analytics/dengue-states`) → `canonicalState` alias mapping → compute `max`, top-5, `activeState` (org state if present else top state) → color `@svg-maps/india` paths → `End` |
| **LandingPage** (`/`) | Static content + links to `/signup` and `/login`; no API calls |

---

## 8. Update log / audit execution flow

Every mutating auth/organization/admin endpoint records an audit entry atomically inside the same DB transaction (`get_connection()` commit on success, rollback on error).

```mermaid
flowchart TD
  Start(["Any mutating endpoint"]) --> DIFF["update_logs.diff_fields(before, after, labels)<br/>_normalize: trim, email lowercase, role staff→member"]
  DIFF --> CHG{"changed_fields empty?"}
  CHG -->|Yes| SKIP["record_update returns False<br/>no update_logs row"] --> EndX(["End"])
  CHG -->|No| REC["record_update(connection, actor, hospital_id, section, action, subject_label, summary, changed_fields)"]
  REC --> INS["DB: INSERT update_logs<br/>(changed_fields::jsonb, changed_field_count)"]
  INS --> READ["GET /api/logs/me (get_current_user)"]
  READ --> Q1["DB: SELECT last 50 entries WHERE actor_user_id=%s<br/>ORDER BY created_at DESC, id DESC"]
  READ --> Q2["DB: GROUP BY section, count(*), sum(changed_field_count)"]
  Q1 --> UI["ProfilePage: totals, by_section counts,<br/>searchable entries list"]
  Q2 --> UI
  UI --> EndOK(["End"])
```

Sections recorded: `profile`, `security`, `organization`, `join_requests`, `members`. Stock add/remove writes go to `stock_movements` instead (Section 4.2).

---

## 9. Offline data-processing execution flows

All pipeline work happens **offline**; the backend only reads the final JSON files from `backend/src/app/data/`.

### 9.1 End-to-end offline pipeline

```mermaid
flowchart TD
  R1[("original/Final_data.csv<br/>+ historical rainfall CSV")] --> N1["prepare_dengue_data.ipynb<br/>clean → dedupe → monthly sum → prev-month rain join"]
  N1 --> M1[("data_used/dengue_monthly.csv")]
  M1 --> N2["train_dengue_model.ipynb<br/>time split ≤2019 / >2019 → seasonal baseline → rain residual regression → MAE"]
  N2 --> M2[("data_used/dengue_model.json")]
  R2[("original/2026_district_wise_rain_data.csv")] --> N3["prepare_rain_latest.ipynb<br/>clean → dedupe → state-month totals → is_complete"]
  N3 --> M3[("data_used/rain_latest.json")]
  R3[("cholera/processed/cholera_state_month.csv")] --> P1["cholera/generate_cholera_model.py<br/>load → build → write comparison → validate"]
  P1 --> M4[("cholera/generated_cholera_model.json")]
  M2 --> COPY["Manual copy into backend/src/app/data/<br/>+ restart backend"]
  M3 --> COPY
  M4 -.->|"reference comparison only"| ART[("backend/src/app/data/cholera_model.json")]
  COPY --> ART2[("backend/src/app/data/<br/>dengue_model.json, rain_latest.json")]
```

**Run location:** notebooks use relative paths — launch Jupyter **from inside `dataProcessing/`** (`cd dataProcessing && jupyter lab`). Recommended order: `prepare_dengue_data.ipynb` → `train_dengue_model.ipynb` → `prepare_rain_latest.ipynb`. After generating, copy artifacts and **restart the backend** (they are loaded once at import time).

### 9.2 `prepare_dengue_data.ipynb` → `data_used/dengue_monthly.csv`

1. Load `original/Final_data.csv`; drop `Unnamed*` columns; filter `Disease == "Dengue"`.
2. `clean_name(state/district)`: strip, lowercase, `& → and`, collapse spaces, apply `NAME_MAPPING`.
3. `pd.to_numeric(Cases, errors='coerce')` → drop NaN → clean state/district → drop exact duplicates.
4. Fix repeated outbreak reports: sort by `Cases` descending, `drop_duplicates(subset=[state, district, day, mon, year], keep='first')`.
5. Build date from `(year, mon, day)` → drop invalid → `month = YYYY-MM` → sum `Cases` by `(state, month)` → `monthly_cases` (missing state-months stay missing, not zero).
6. Load rainfall (`date`, `state_name`, `actual`, `normal`), clean names, numeric coercion, drop rows missing `actual`/`normal`.
7. Build `rain_monthly`: sum `actual_sum`, `normal_sum` by `(state, month)`; `departure = (actual_sum - normal_sum) / normal_sum` (NaN when `normal_sum == 0`).
8. Compute `prev_month` (`M-1`), rename to `rain_prev_*`, **inner join** `monthly_cases` with `rain_prev` on `(state, month)`.
9. Print coverage/name mismatches → save `["state", "month", "cases", "rain_prev_actual", "rain_prev_normal", "rain_prev_departure"]` to `data_used/dengue_monthly.csv`.

### 9.3 `train_dengue_model.ipynb` → `data_used/dengue_model.json`

1. Read `processed/dengue_monthly.csv` with fallback to `data_used/dengue_monthly.csv`; drop rows missing `cases` or `rain_prev_departure`; derive `year`, `month_num`, `log_cases = log1p(cases)`.
2. Time split: `train = year <= 2019`, `test = year > 2019` (warn if `len(test) < 30`).
3. From **training rows only**: `overall_mean`, `seasonal_table` = mean `log_cases` per `(state, month_num)`, `month_fallback` = mean `log_cases` per `month_num`; baseline prediction falls back `state_month → month → overall`. Compute baseline MAE on test set.
4. Clip rainfall departure to `[-1.0, 2.0]`; fit `LinearRegression` on training residuals `(log_cases - baseline_pred)` → `slope`, `intercept`; `adjusted_pred = baseline_pred + intercept + slope * clipped`.
5. Compare baseline vs weather-adjusted MAE on test (`mae_log_cases`, `mae_cases`) and print which is better.
6. Write JSON with `seasonal_table`, `month_fallback`, `overall_mean`, `slope`, `intercept`, `clip_bounds`, `train_end_year`, `test_errors`.
7. Copy to `backend/src/app/data/dengue_model.json` and restart backend.

### 9.4 `prepare_rain_latest.ipynb` → `data_used/rain_latest.json`

1. Load `original/2026_district_wise_rain_data.csv`; find `date`, `state`, `district`, `daily actual`, `daily normal` columns case-insensitively (raise `KeyError` if missing).
2. `clean_name(state)` with `NAME_MAPPING` (includes `andaman and nicobar → andaman and nicobar islands`).
3. Numeric coercion → drop rows missing `actual`/`normal` → `drop_duplicates(subset=[state, district, date], keep='last')`.
4. `month = YYYY-MM`; group by `(state, month)` → `actual_sum`, `normal_sum`, `days_present = nunique(date)`, `districts = nunique(district)`; `departure = (actual_sum - normal_sum) / normal_sum`.
5. `days_in_month` from `PeriodIndex(freq='M')`; `is_complete = (days_present == days_in_month)`.
6. Print incomplete state-months and latest complete month per state; compare state names with `dengue_monthly.csv` (name check only, no changes).
7. Write list of `{state, month, actual_sum, normal_sum, departure, days_present, districts, is_complete}` (NaN → `null`) to `data_used/rain_latest.json`.
8. Copy to `backend/src/app/data/rain_latest.json` and restart backend.

### 9.5 `dataProcessing/cholera/generate_cholera_model.py`

1. `Start` → parse `--generated-at` (default current UTC ISO-8601) → `{OUTPUT_PATH == ARTIFACT_PATH?}` → `Yes`: refuse to write, exit 1.
2. `[load_source()]` read `cholera/processed/cholera_state_month.csv`; require columns `State, Year, Month, RawSumCases`; validate no blank states / missing values / non-finite or fractional Year & Month; normalize.
3. `[build_model(frame, generated_at)]` build thresholds (`min_total_observed_state_months = 5`, `min_monthly_observations = 2`), `states[]` with `monthly_stats`, `mean_cases`, `coverage_pct`, `status` in `complete|partial|insufficient_history|no_data`.
4. Write `dataProcessing/cholera/generated_cholera_model.json` (**comparison artifact, does not modify backend artifact**).
5. `[load_existing()]` read `backend/src/app/data/cholera_model.json` → `[validate(generated, existing)]` (also imports backend `_validate_model` via `_load_backend_validator`) compare metadata, status, coverage, distinct months, year bounds, means within `1e-9` tolerance.
6. `{problems?}` → `Yes`: print `FAIL N check(s) failed`, exit 1; `No`: print `PASS all checks passed`, exit 0 → `End`.

### 9.6 `dataProcessing/coverage_report.py`

1. `Start` → parse `--check` flag → `[build_report()]`:
   - `[load_dengue_rows]` → `[fit_dengue]` → `[assert_matches_model]` (re-fits dengue model and asserts it matches `dengue_model.json`).
   - `[load_rain]` + `[build_runtime_rain]` → `[analyse_rain]`.
   - `[analyse_dengue]`, `[analyse_cholera]`, `[analyse_districts]`, `[count_form_options]`.
   - Render headline, layer table, rain quality, dengue/cholera tiers & states, districts; `[replace_generated_block]` updates generated blocks in `project_context/state_district_coverage_README.md`.
2. Expected outputs: `project_context/state_district_coverage_README.md`, `dataProcessing/data_used/coverage_report.json`, `dataProcessing/data_used/district_coverage.csv`.
3. `{--check?}` → `Yes`: compare each expected content with file on disk → `{missing or out of date?}` → `Yes`: print stale list + regeneration command, exit 1; `No`: "Coverage report is up to date.", exit 0.
4. `No` (`--check` absent): write all three files, print paths, exit 0 → `End`.

---

## 10. Verification & test execution flows

| Flow | Commands | What it proves |
|---|---|---|
| **Backend logic tests** | `python backend/tests/test_demand_plan.py`<br/>`python backend/tests/test_cholera_baseline.py`<br/>`python backend/tests/test_update_log_diff.py` | Supply-plan math/status/null handling; cholera baseline/status; update-log diff (no DB needed) |
| **Backend DB tests** | `python backend/tests/test_inventory_repo.py`<br/>`python backend/tests/test_inventory_api.py` | Inventory persistence, movements, API behavior (**requires PostgreSQL**) |
| **Artifact/coverage consistency** | `python dataProcessing/coverage_report.py --check`<br/>if stale: `python dataProcessing/coverage_report.py` | Generated coverage files match current data/artifacts |
| **API spot-check** | Start backend → `GET /api/supply-plan?month=2026-05&days=30`, `/api/inventory`, `/api/analytics/dengue-states?month=2026-05`, `/api/analytics/dengue-seasonality?state=Karnataka` | `required = ceil(expected_cases * share * per_case)`, `gap = max(0, required - on_hand)`, `days_of_cover = on_hand / (required / days)`, missing rate/forecast → null required/gap, withheld combined totals |
| **DB state inspection** | `psql -d Medicast` → `medicines`, `medicine_demand_rates`, `stock_movements`, `hospitals` | UI/API reflect persisted hospital data |
| **Artifact inspection** | Inspect `backend/src/app/data/{dengue_model,cholera_model,rain_latest}.json` | Runtime forecast inputs are current and valid |
| **Frontend build** | `cd frontend && npm run lint && npm run build` | UI compiles against current API/types |

---

## Appendix A. Endpoint-to-code map (flowchart edges)

| Method & Path | Frontend caller | Auth | Backend handler | Data touched |
|---|---|---|---|---|
| `POST /api/auth/signup` | `api/auth.ts:signup` | public | `routers/auth.py:signup` | `users`, `sessions` |
| `POST /api/auth/login` | `api/auth.ts:login` | public | `routers/auth.py:login` | `users`, `sessions` |
| `POST /api/auth/logout` | `api/auth.ts:logout` | token | `routers/auth.py:logout` | `sessions` |
| `GET /api/auth/me` | `api/auth.ts:getMe` | user | `routers/auth.py:read_me` | `users`, `hospitals`, `join_requests` |
| `PUT /api/auth/me` | `api/auth.ts:updateProfile` | user | `routers/auth.py:update_me` | `users`, `update_logs` |
| `POST /api/auth/change-password` | `api/auth.ts:changePassword` | user | `routers/auth.py:change_password` | `users`, `update_logs` |
| `POST /api/organizations` | `api/organizations.ts:createOrganization` | user | `routers/organizations.py:create_organization` | `hospitals`, `users`, `medicines`, `medicine_demand_rates`, `diseases`, `join_requests` |
| `POST /api/organizations/join` | `api/organizations.ts:joinOrganization` | user | `routers/organizations.py:request_to_join` | `hospitals`, `join_requests` |
| `GET /api/organizations/me` | — (AuthState used instead) | user | `routers/organizations.py:read_organization` | `hospitals` |
| `PUT /api/organizations/me` | `api/organizations.ts:updateOrganization` | admin | `routers/organizations.py:update_organization` | `hospitals`, `update_logs` |
| `GET /api/organizations/me/members` | — (AuthState.members) | user | `routers/organizations.py:read_members` | `users` |
| `POST /api/organizations/me/leave` | `api/organizations.ts:leaveOrganization` | user | `routers/organizations.py:leave_organization` | `users`, `update_logs` |
| `GET /api/admin/join-requests` | `api/admin.ts:fetchPendingRequests` | admin | `routers/admin.py:list_join_requests` | `join_requests`, `users` |
| `POST /api/admin/join-requests/{id}/accept` | `api/admin.ts:acceptRequest` | admin | `routers/admin.py:accept_join_request` | `users`, `join_requests`, `update_logs` |
| `POST /api/admin/join-requests/{id}/reject` | `api/admin.ts:rejectRequest` | admin | `routers/admin.py:reject_join_request` | `join_requests`, `update_logs` |
| `PUT /api/admin/members/{id}` | `api/admin.ts:updateMember` | admin | `routers/admin.py:update_member` | `users`, `update_logs` |
| `DELETE /api/admin/members/{id}` | `api/organizations.ts:removeMember` | admin | `routers/admin.py:remove_member` | `users`, `update_logs` |
| `GET /api/inventory` | `api/inventory.ts:getInventory` | org member | `routers/inventory.py:read_inventory` → `inventory_repo.list_inventory` | `medicines`, `medicine_demand_rates`, `diseases` |
| `POST /api/medicines` | `api/inventory.ts:addMedicine` | org member | `routers/inventory.py:add_medicine` → `create_medicine` | `medicines` |
| `POST /api/medicines/retire` | `api/inventory.ts:retireMedicine` | org member | `routers/inventory.py:retire_medicine` | `medicines` |
| `POST /api/inventory` | `api/inventory.ts:addInventory` | org member | `routers/inventory.py:add_inventory` → `add_stock` | `medicines`, `stock_movements` |
| `POST /api/inventory/remove` | `api/inventory.ts:removeInventory` | org member | `routers/inventory.py:remove_inventory` → `remove_stock` | `medicines`, `stock_movements` |
| `PUT /api/inventory/rates` | `api/inventory.ts:updateDemandRate` | org member | `routers/inventory.py:update_demand_rate` → `set_demand_rate` (+ `set_yearly_sales`) | `medicine_demand_rates`, `diseases`, `medicines` |
| `PUT /api/inventory/yearly-sales` | — (standalone backend endpoint) | org member | `routers/inventory.py:set_yearly_sales` | `medicines` |
| `GET /api/supply-plan` | `api/inventory.ts:getSupplyPlan` (Dashboard, Inventory, Calculator) | org member | `routers/supply_plan.py:read_supply_plan` → `demand_plan.build_supply_plan` | `hospitals`, `medicines`, `medicine_demand_rates`, `dengue_model.json`, `cholera_model.json`, `rain_latest.json` |
| `GET /api/analytics/dengue-states` | `api/analytics.ts:getDengueStateCases` (IndiaDengueMap) | user | `routers/analytics.py:dengue_states` → `dengue_data.predicted_dengue_cases` | `dengue_model.json`, `rain_latest.json` |
| `GET /api/analytics/dengue-seasonality` | `api/analytics.ts:getDengueSeasonality` (SeasonalityChart) | user | `routers/analytics.py:dengue_seasonality` → `dengue_data.seasonality_for_state` | `dengue_model.json` |
| `GET /api/logs/me` | `api/logs.ts:getMyUpdateLogs` (ProfilePage) | user | `routers/logs.py:read_my_update_logs` | `update_logs` |
| `GET /` | — | public | `main.py:read_root` | — |

## Appendix B. Key source files by part

| Part | Backend | Frontend | Offline |
|---|---|---|---|
| Bootstrap & config | `main.py`, `config.py`, `db.py`, `dependencies.py`, `schemas.py` | `main.tsx`, `App.tsx`, `config.ts`, `api/http.ts`, `context/AuthProvider.tsx`, `components/NavBar.tsx` | — |
| Auth / org / admin / logs | `routers/auth.py`, `routers/organizations.py`, `routers/admin.py`, `routers/logs.py`, `auth_state.py`, `security.py`, `update_logs.py` | `pages/LoginPage.tsx`, `SignupPage.tsx`, `OrganizationPage.tsx`, `OrganizationInfoPage.tsx`, `AdminPage.tsx`, `ProfilePage.tsx`, `SettingsPage.tsx`, `api/*.ts` | — |
| Inventory & rates | `routers/inventory.py`, `inventory_repo.py`, `services/supply_catalog.py`, `migrations/001..007_*.sql` | `pages/InventoryPage.tsx`, `components/StockLedger.tsx`, `CoverageMeter.tsx`, `CoverStatus.tsx`, `lib/cover.ts`, `lib/demand.ts` | — |
| Forecasts & plan | `routers/supply_plan.py`, `routers/analytics.py`, `services/demand_plan.py`, `services/dengue_data.py`, `services/cholera.py`, `services/helpers/rain.py`, `data/*.json` | `pages/DashboardPage.tsx`, `CalculatorPage.tsx`, `components/SupplyPlanTable.tsx`, `ReadinessBanner.tsx`, `PriorityList.tsx`, `SeasonalityChart.tsx`, `IndiaDengueMap.tsx` | `dataProcessing/*.ipynb`, `cholera/generate_cholera_model.py`, `coverage_report.py` |
