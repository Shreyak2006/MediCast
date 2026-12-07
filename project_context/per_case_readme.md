# How “per case” is set and used

This document explains the `per_case` value: where it is entered, how it is
stored, and how the Calculator turns it into a required quantity.

**Short version**

- `per_case` = units of one medicine that one case of a disease consumes.
- It is **only entered in Inventory** (member → “Set usage rate”).
- The **Calculator never edits it**; it only reads and displays it.
- `NULL` means “not set locally” → the Calculator shows **Set rate** and
  **Needs rate**, never an invented number.
- `0` is a real value (no units needed) and is different from `NULL`.

---

## 1. What `per_case` means

`per_case` answers: *for one case of this disease, how many units of this
medicine are needed?*

It is stored **per medicine per disease**, because the same stock item can be
used differently by different diseases. For example, ORS is 10 litres per case
for cholera but unset for dengue.

| Value | Meaning |
|---|---|
| a number ≥ 0 | Units consumed per case |
| `0` | The medicine is not used per case (required becomes 0) |
| `NULL` | No local value yet — treated as “set locally”, never estimated |

The unit comes from the medicine record (`tablets`, `litres`, `sets`,
`courses`, …), not from `per_case` itself.

---

## 2. Where it lives

**Database table:** `medicine_demand_rates` (migration
`backend/src/app/migrations/006_supply_demand.sql`).

```sql
per_case numeric(12, 2)
    check (per_case is null or per_case >= 0),
```

- One row per `(medicine_id, disease_id)` — enforced by
  `medicine_demand_rates_medicine_disease_unique_idx`.
- `NULL` is allowed by design.
- Negative values are rejected by the database **and** the API.
- Rows are scoped to a hospital through `medicine_id → medicines.hospital_id`.

**API models:** `backend/src/app/schemas.py`

```python
class DemandRateUpdate(BaseModel):
    medicine: str
    disease: str
    per_case: float | None = Field(ge=0)
    applies_to: AppliesTo = "all"
    applies_to_share: float = Field(ge=0, le=1)
```

---

## 3. Setting it in Inventory (write path)

### Where

`frontend/src/pages/InventoryPage.tsx`

- Page: **Inventory** (`/inventory`)
- Admin-only button: **Set usage rate** (`InventoryPage.tsx:420`)
- The same dialog is reused for add/remove stock; `mode === 'rate'` switches it
  to the rate form (`isSettingRate`, `InventoryPage.tsx:128`).

### Steps

1. Sign in as an organization member (admins and members can edit).
2. Open **Inventory**.
3. Click **Set usage rate**.
4. Choose the **medicine** and **disease**. Picking a medicine/disease loads
   the existing rate if one exists (`populateRateFields`,
   `InventoryPage.tsx:159-170`).
5. Enter **Units per case**:
   - blank → saves `NULL` (“set locally”);
   - `0` or greater → saved as a number.
6. Set **Share of cases (%)** (0–100, stored as 0–1).
7. Optionally set **Applies to** and **Yearly usage**.
8. Save.

### Frontend validation (`InventoryPage.tsx:185-234`)

| Input | Rule | Error |
|---|---|---|
| Units per case | blank, or finite number ≥ 0 | “Units per case must be zero or greater, or blank to set locally.” |
| Share of cases | finite number 0–100 | “Share of cases must be between 0 and 100.” |
| Medicine | must be an existing tracked medicine | “Choose a tracked medicine to set a rate.” |

Blank is converted to `null` before sending; a number is sent as-is
(`InventoryPage.tsx:191-200`). The share is divided by 100
(`applies_to_share: share / 100`, `InventoryPage.tsx:217`).

### API and upsert

`PUT /api/inventory/rates` →
`update_demand_rate` (`backend/src/app/routers/inventory.py:92-116`) →
`inventory_repo.set_demand_rate` (`backend/src/app/inventory_repo.py:235-274`).

The repository performs an upsert:

```sql
insert into medicine_demand_rates
    (medicine_id, disease_id, per_case, applies_to, applies_to_share)
values (%s, %s, %s, %s, %s)
on conflict (medicine_id, disease_id) do update
set per_case = excluded.per_case,
    applies_to = excluded.applies_to,
    applies_to_share = excluded.applies_to_share,
    is_active = true
```

So saving a rate:

- creates the row if this medicine/disease pair had none;
- overwrites `per_case` when the row exists (including writing `NULL`);
- reactivates an inactive row;
- never changes stock quantity.

### Seeded values

The migration seeds provisional values for every hospital. `per_case = NULL`
rows are intentional and appear as “Set rate” until a member edits them.

| Medicine | Disease | `per_case` | `applies_to` | Share |
|---|---|---|---|---|
| Paracetamol 500 mg tablets | dengue | 12 | all | 100% |
| ORS | cholera | 10 | all | 100% |
| ORS | dengue | `NULL` | all | 100% |
| Ringer’s lactate | cholera | 10 | severe | 20% |
| IV isotonic crystalloid | dengue | `NULL` | group_bc | 20% |
| IV infusion set | cholera | 5 | severe | 20% |
| IV infusion set | dengue | `NULL` | group_bc | 20% |
| IV cannula | cholera | 3 | severe | 20% |
| IV cannula | dengue | `NULL` | group_bc | 20% |
| Antibiotic course | cholera | 1 | antibiotic | 60% |
| Zinc blister (10 tablets) | cholera | 1 | under5 | 20% |

The seed uses `on conflict do nothing`, so a hospital’s existing local edits are
**not** overwritten when migrations run.

---

## 4. Reading it in the Calculator (read path)

### Where

`frontend/src/pages/CalculatorPage.tsx` and
`frontend/src/components/SupplyPlanTable.tsx`

The Calculator has **no per-case input**. It requests a supply plan:

```
GET /api/supply-plan?start_date=YYYY-MM-DD&days=N
```

(`CalculatorPage.tsx:60-77`). The backend loads inventory including rates and
calls `build_supply_plan`
(`backend/src/app/services/demand_plan.py:135-311`).

### The formula

For each rate row:

```python
required = ceil(expected_cases × applies_to_share × per_case)
```

(`demand_plan.py:170-172`).

Only `per_case` and `applies_to_share` affect the number. The `applies_to` label
(e.g. “Group B/C”) is descriptive and is **not** used in the math.

### Status rules

| Condition | `required` | Status | Table shows |
|---|---|---|---|
| `per_case` is `NULL` | `null` | `needs_rate` | “Set rate” badge; Required `—` |
| forecast unavailable | `null` | `no_forecast` | reason text; Required `—` |
| `per_case` set and forecast available | calculated | `good` / `watch` / `critical` | number |

(`demand_plan.py:166-182`.)

### How it appears in the results table

`SupplyPlanTable.tsx` renders:

- **Per case** — `formatNumber(item.per_case, 2)` or a **Set rate** badge when
  `null` (`SupplyPlanTable.tsx:95-105`);
- **Required** — the calculated integer, or `—`;
- **On hand**, **Gap**, **Cover** — derived from `required`.

The Calculator summary card **Items needing a rate** counts rows with
`status === 'needs_rate'` (`CalculatorPage.tsx:97, 284-292`). The footnote
reminds users that per-case values are provisional until the hospital verifies
them (`CalculatorPage.tsx:314-318`).

---

## 5. Worked examples

Assume a 30-day horizon with a forecast of **1,000 expected cases**.

**Paracetamol (dengue)** — `per_case = 12`, share = 1.0:

```
required = ceil(1000 × 1.0 × 12) = 12,000 tablets
```

**Ringer’s lactate (cholera)** — `per_case = 10`, share = 0.20:

```
required = ceil(1000 × 0.20 × 10) = 2,000 litres
```

**IV cannula (dengue)** — `per_case = NULL`:

```
required = null  →  status = needs_rate  →  table shows “Set rate” / “—”
```

**Paracetamol with `per_case = 0`** (explicitly set):

```
required = ceil(1000 × 1.0 × 0) = 0  →  status = good
```

That is why `NULL` and `0` must not be treated as the same thing.

---

## 6. Edge cases and gotchas

1. **`NULL` vs `0`.** `NULL` means “not decided”; `0` means “none needed”.
   Only `NULL` produces `needs_rate`.
2. **Per-case is per disease.** Changing the disease in the dialog loads that
   disease’s rate; the same medicine can hold different values.
3. **Share is separate.** The quantity is
   `expected_cases × share × per_case`. The “Applies to” group only pre-fills
   the share in the UI; it does not change the formula.
4. **Forecast must be complete.** If any month segment in the horizon lacks a
   forecast, `expected_cases` is `null` and the row becomes `no_forecast` even
   when `per_case` is set (`demand_plan.py:104-109`).
5. **Rounding.** `required` is always rounded **up** to a whole unit.
6. **Stock is separate.** `per_case` never changes on-hand quantity; it only
   feeds the plan. Stock is edited through Add/Remove stock.
7. **Yearly usage is separate.** `yearly_sales` drives the baseline component
   of the combined medicine plan; it does not replace `per_case`.
8. **Permissions.** Any authenticated organization member can write rates;
   non-members cannot view or change values.

---

## 7. Source map

| Concern | File |
|---|---|
| Rate table + seed values | `backend/src/app/migrations/006_supply_demand.sql` |
| Request validation | `backend/src/app/schemas.py` (`DemandRateUpdate`) |
| Rate write endpoint | `backend/src/app/routers/inventory.py` |
| Upsert + rate read | `backend/src/app/inventory_repo.py` |
| Supply plan formula/status | `backend/src/app/services/demand_plan.py` |
| Plan endpoint | `backend/src/app/routers/supply_plan.py` |
| Inventory UI / rate dialog | `frontend/src/pages/InventoryPage.tsx` |
| Calculator UI | `frontend/src/pages/CalculatorPage.tsx` |
| Results table | `frontend/src/components/SupplyPlanTable.tsx` |
| API client types | `frontend/src/api/inventory.ts` |
