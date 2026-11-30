# Plan — profile update history, Settings page, and dark mode

Status: implemented. Migration `004_update_logs.sql` has been applied to the active application database.

This supersedes the earlier note that removed the frontend `changePassword` plumbing. Password editing is now part of a new **Settings** page, so that plumbing is retained and moved.

## Revised decisions

1. **Profile page**: keeps editable personal details and gains **Update history**. The password panel is removed from Profile.
2. **Settings page**: new `/settings` page contains **Password** editing plus an **Appearance** / dark-mode option. The NavBar's existing "Settings" link currently points to `/organization-info`; it will point to `/settings`.
3. **Backend password endpoint stays**: `POST /api/auth/change-password` remains. `PasswordChangeInput`, `changePassword()` in `api/auth.ts`, and `changePassword` in the auth context are retained and consumed by `SettingsPage`.
4. **Password changes are logged**: as `section = 'security'`, `action = 'update'`, `changed_fields = ['Password']`. No password value or hash is stored.
5. **Theme is local-only**: stored in `localStorage` under `medicast-theme`. Theme changes are not written to the logs table in v1.
6. **Settings route guard**: `/settings` sits under `RequireAuth` + `AuthLayout`, but outside `RequireOrganization`, so a user without an organization can still change password/theme.
7. **No percentages**: all history counts remain numeric, consistent with the current design direction.

---

## Part A — Update history logs

### A1. Migration

Add:

- `backend/src/app/migrations/004_update_logs.sql`
- `backend/src/app/migrations/004_update_logs.down.sql`

Additive, transactional migration using the project's hand-run pgAdmin/psql convention.

```sql
create table update_logs (
    id integer generated always as identity primary key,

    hospital_id integer references hospitals (id) on delete cascade,
    actor_user_id integer not null references users (id) on delete restrict,
    actor_name text not null,

    section text not null check (
        section in ('profile', 'organization', 'members', 'join_requests', 'security')
    ),
    action text not null check (
        action in ('update', 'create', 'remove', 'accept', 'reject', 'leave')
    ),

    subject_label text,
    summary text not null,

    changed_fields jsonb not null default '[]'::jsonb,
    changed_field_count integer not null
        check (changed_field_count >= 0),

    created_at timestamptz not null default now()
);

create index update_logs_actor_created_idx
    on update_logs (actor_user_id, created_at desc, id desc);

create index update_logs_hospital_created_idx
    on update_logs (hospital_id, created_at desc, id desc);

create index update_logs_section_idx
    on update_logs (section);
```

`actor_name` is a snapshot so later renames do not rewrite history. `changed_fields` stores human-readable labels such as `["Name", "Email address"]`. The down migration drops only the indexes and table.

### A2. Backend helper

Add `backend/src/app/update_logs.py`:

- `diff_fields(before, after, labels) -> list[str]`
  - returns only changed field labels
  - normalizes DB roles (`staff` ↔ API `member`)
  - normalizes email casing
  - returns `[]` for a no-op save

- `record_update(connection, *, actor, hospital_id, section, action, subject_label, summary, changed_fields)`
  - inserts into `update_logs`
  - sets `actor_name` from the authenticated user at request time
  - sets `changed_field_count = len(changed_fields)`
  - runs inside the existing `get_connection()` transaction so the data change and log commit together

No-op updates do not create log rows.

### A3. Instrument update endpoints

| Endpoint | Section | Action | Count basis |
|---|---|---|---|
| `PUT /api/auth/me` | `profile` | `update` | changed profile fields |
| `PUT /api/organizations/me` | `organization` | `update` | changed org fields |
| `PUT /api/admin/members/{id}` | `members` | `update` | changed member fields |
| `DELETE /api/admin/members/{id}` | `members` | `remove` | 1 |
| `POST /api/admin/join-requests/{id}/accept` | `join_requests` | `accept` | 1 |
| `POST /api/admin/join-requests/{id}/reject` | `join_requests` | `reject` | 1 |
| `POST /api/organizations/me/leave` | `organization` | `leave` | 1 |
| `POST /api/auth/change-password` | `security` | `update` | 1 (`Password`) |

Expand existing `select` statements where needed to read the before-state. Never log password values, hashes, tokens, or secrets.

Example summaries:

- `Updated profile details`
- `Updated organization details`
- `Updated member Priya Nair`
- `Accepted join request for Meera Iyer`
- `Updated password`

### A4. Read endpoint and schemas

In `backend/src/app/schemas.py`:

```python
class UpdateLogEntry(BaseModel):
    id: str
    section: str
    action: str
    actor_name: str
    subject_label: str | None = None
    summary: str
    changed_fields: list[str]
    changed_field_count: int
    created_at: str


class SectionCount(BaseModel):
    section: str
    updates: int
    fields_changed: int


class UpdateLogResponse(BaseModel):
    total_updates: int
    total_fields_changed: int
    last_updated_at: str | None = None
    by_section: list[SectionCount]
    entries: list[UpdateLogEntry]
```

Add `backend/src/app/routers/logs.py`:

- `GET /api/logs/me`
- authenticated with `get_current_user`
- filters `actor_user_id = current user`
- returns summary plus latest 50 entries, newest first

Register the router in `backend/src/app/main.py`.

### A5. Frontend history UI

- Add `frontend/src/api/logs.ts` with `getMyUpdateLogs()`.
- Add backend log types and snake_case → camelCase mapping in `frontend/src/api/types.ts`.
- Add `formatDateTime()` to `frontend/src/lib/format.ts`.
- In `frontend/src/pages/ProfilePage.tsx`:
  - remove the password panel and all password state/handlers
  - add an **Update history** panel in its place
  - summary strip: Updates recorded, Fields changed, Last update
  - compact `by_section` counts
  - timeline rows with section badge, summary, changed fields, numeric count, formatted timestamp
  - loading, error, and empty states
  - refresh icon in the panel header
  - reload logs after a successful profile save

Design stays clinical-ledger: white/surface panel, hairline rules, `record-label`, `tabular-data`, small radii, no percentages.

---

## Part B — Settings page and dark mode

### B1. Settings page and routing

Create `frontend/src/pages/SettingsPage.tsx`.

Update `frontend/src/App.tsx`:

```tsx
<Route element={<RequireAuth />}>
  <Route element={<AuthLayout />}>
    <Route path="organization" element={<OrganizationPage />} />
    <Route path="settings" element={<SettingsPage />} />

    <Route element={<RequireOrganization />}>
      {/* dashboard, inventory, calculator, profile, organization-info, admin */}
    </Route>
  </Route>
</Route>
```

Update `frontend/src/components/NavBar.tsx`:

- change the profile-menu "Settings" link from `/organization-info` to `/settings`
- keep "Profile" pointing to `/profile`
- optionally mark Settings active when on `/settings` or `/profile`, but do not add a new top-nav tab

### B2. Settings page content

Page header:

- kicker: `Preferences`
- title: `Settings`
- description: `Password and display preferences for this account.`

Panel 1 — **Password**:

- display-first, matching the new Profile pattern
- hidden state: `Password is hidden` + small pencil icon to edit
- form fields: Current password, New password, Confirm new password
- validation: current required, new at least 8 characters, new === confirm
- uses existing `changePassword()` from `useAuth()`
- on success: close edit mode, clear fields, show success `Notice`
- on error: show error `Notice`, stay in edit mode
- no password values in logs beyond the `security` entry from Part A

Panel 2 — **Appearance**:

- three options: `System`, `Light`, `Dark`
- segmented control or small radio cards with monitor/sun/moon icons
- default: `System`
- persisted choice written to `localStorage` key `medicast-theme`
- `aria-pressed` or native radio semantics; clear focus states

### B3. Theme infrastructure

Add:

- `frontend/src/context/ThemeProvider.tsx`
- `frontend/src/context/useTheme.ts`

ThemeProvider responsibilities:

- state: `'system' | 'light' | 'dark'`
- resolve `system` using `window.matchMedia('(prefers-color-scheme: dark)')`
- apply/remove the `dark` class on `document.documentElement`
- persist choice to `medicast-theme`
- listen for OS preference changes while `system` is selected
- expose `theme`, `resolvedTheme`, and `setTheme`

Wrap at the root in `frontend/src/main.tsx`:

```tsx
<ThemeProvider>
  <AuthProvider>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </AuthProvider>
</ThemeProvider>
```

This makes dark mode work on landing/login/signup as well as authenticated pages.

Add a no-flash inline script to `frontend/index.html` before the module script:

```html
<script>
  (function () {
    try {
      var stored = localStorage.getItem('medicast-theme')
      var dark = stored
        ? stored === 'dark'
        : window.matchMedia('(prefers-color-scheme: dark)').matches
      document.documentElement.classList.toggle('dark', dark)
    } catch (_) {}
  })()
</script>
```

### B4. Token-based dark palette

In `frontend/tailwind.config.ts`:

- set `darkMode: 'class'`
- convert semantic colors to CSS-variable-backed values using `rgb(var(--token) / <alpha-value>)`
- tokens to convert: `paper`, `canvas`, `surface`, `line`, `ink`, `muted`, `accent`, `accent-dark`, `accent-soft`, `signal.ok`, `signal.low`, `danger`, plus new `success-bg`, `success-ink`, `warn-bg`, `warn-ink`, `danger-bg`, `danger-ink`
- leave the unused `brand` scale alone unless an audit finds usage
- update `boxShadow.panel` to use a variable-derived shadow color

In `frontend/src/index.css`:

- define `:root` light RGB variables
- define `.dark` dark RGB variables
- set `color-scheme: light` on `:root` and `color-scheme: dark` on `.dark`
- base `html`/`body` use `var(--canvas)` and `var(--ink)`
- update component classes to semantic tokens:
  - `bg-white` → `bg-surface`
  - `bg-emerald-50` → `bg-success-bg`
  - `text-emerald-*` → `text-success-ink`
  - `bg-red-50` → `bg-danger-bg`
  - `text-red-*` → `text-danger-ink`
  - `bg-amber-50` → `bg-warn-bg`
  - keep `text-white` on accent buttons
- mechanical sweep across `ui.tsx`, `NavBar.tsx`, `StockLedger.tsx`, `CoverStatus.tsx`, `SeasonalityChart.tsx`, `CoverageMeter.tsx`, and all pages

Dark values should remain the same clinical-ledger identity, not a generic inversion: deep pine background, muted teal ink, lighter hairlines, restrained accent, no neon colors.

Audit theme-aware visuals:

- `SeasonalityChart`, `MonthlyUseChart`, `IndiaDengueMap`, `CoverageMeter`
- replace hard-coded stroke/fill hex values with CSS variables or values derived from `useTheme().resolvedTheme`
- verify chart text and grid lines stay legible in both modes

### B5. Cleanup revision

Do **not** remove:

- `PasswordChangeInput` from `frontend/src/context/auth.ts`
- `changePassword` from `AuthProvider.tsx`
- `changePassword()` from `frontend/src/api/auth.ts`
- `POST /api/auth/change-password`

Remove only the password UI and imports from `ProfilePage.tsx`.

---

## Implementation order

1. Add `004_update_logs.sql` / `.down.sql`.
2. Add `update_logs.py` helper and schemas.
3. Instrument backend update/password endpoints and add `GET /api/logs/me`.
4. Add frontend logs API/types/date helper and rebuild Profile with Update history.
5. Add ThemeProvider, no-flash script, dark tokens, and token sweep.
6. Create SettingsPage with Password + Appearance panels.
7. Add `/settings` route and update NavBar link.
8. Add tests, update `project_context/README.md`, run verification.

---

## Verification

Backend:

- `cd backend && uv run python tests/test_update_log_diff.py`
- `cd backend && uv run python tests/test_cholera_baseline.py` (regression)
- optional manual DB check after migration: confirm a profile update and a password update each create one log row with the expected section/action/count

Frontend:

- `cd frontend && npm run lint`
- `cd frontend && npm run build`

Manual theme QA:

- no flash of light theme on hard reload in dark mode
- `System` follows OS changes live
- persisted choice survives reload/logout/login
- landing, login, signup, dashboard, inventory, calculator, profile, settings, admin all readable
- tables, inputs, badges, notices, charts, and map legible in both modes
- focus rings and disabled states visible in both modes

Manual settings QA:

- password form validates and calls `POST /api/auth/change-password`
- successful password save creates a `security` log entry without exposing the password
- Settings is reachable without an organization
- old `/organization-info` menu link no longer labels itself Settings

---

## Out of scope for v1

- Inventory logging (in-memory, unauthenticated endpoints).
- Theme changes in update history (local-only preference).
- Org-wide admin audit page.
- Removing the backend password endpoint.
- Changes to Cholera/Dengue logic or stock-target behavior.
- Adding credentials to tracked files.
