# MediCast Dashboard Data Audit

Read-only inspection of repo `MediCast` + local PostgreSQL `Medicast` DB on 2026-12-04. No code, data, migrations, or seed files were modified. No secrets or `.env` contents are included. **User and hospital identifiers are anonymized** (hospitals `H1..H6`, no user data shown); all medicine names, units, quantities, rates, notes, states, and JSON values are verbatim. Missing items are written `NOT FOUND`. Every claim cites file path + function (line numbers as read).

Key sources: `frontend/src/pages/{DashboardPage,InventoryPage,CalculatorPage}.tsx`, `frontend/src/components/{ReadinessBanner,PriorityList,CoverStatus,SeasonalityChart,IndiaDengueMap}.tsx`, `frontend/src/api/{inventory,analytics,http}.ts`, `frontend/src/lib/{cover,demand,format}.ts`, `backend/src/app/routers/{supply_plan,inventory,analytics,organizations}.py`, `backend/src/app/services/{demand_plan,dengue_data,cholera,supply_catalog}.py`, `backend/src/app/services/helpers/rain.py`, `backend/src/app/{schemas,inventory_repo,db,dependencies,main}.py`, `backend/src/app/data/{dengue_model,cholera_model,rain_latest}.json`, `backend/src/app/migrations/*.sql`, `backend/tests/*.py`, READMEs. Example/forecast numbers were produced by calling the repo's own services/`build_supply_plan` on the local DB + artifacts (read-only).

---

## Part A — Dashboard, as it works today

Page `frontend/src/pages/DashboardPage.tsx` (`DashboardPage`, line 114). One data call in `loadPlan()` (`DashboardPage.tsx:130-160`): `getSupplyPlan({month, days})` → `GET /api/supply-plan?month=YYYY-MM&days=N` (`frontend/src/api/inventory.ts:69-78` `getSupplyPlan`). `month` = last-12-complete-months `YYYY-MM` (`getRecentMonths`, `DashboardPage.tsx:40-56`; default last month, `:121-122`); `days` = horizon. Backend `GET /api/supply-plan` `read_supply_plan` (`backend/src/app/routers/supply_plan.py:14-44`): `days` int 15..365 default 30; `month` regex `^\d{4}-(0[1-9]|1[0-2])$`, default current month; requires auth + `hospital_id` (else 403); `state` read from `hospitals.state`, NOT request. UI horizon options only 15/30/60/90 (`HORIZONS`, `DashboardPage.tsx:33-38`). Header shows `organization.name/.district/.state` (`:328-333`).

### A1. Sections, components, endpoints, fields, loading/empty/error
| Section | Frontend component | API endpoint(s) | Exact fields displayed (typed client `frontend/src/api/inventory.ts`) | Loading / empty / error |
|---|---|---|---|---|
| Readiness banner | `ReadinessBanner` `frontend/src/components/ReadinessBanner.tsx:53`; stats built `DashboardPage.tsx:185-275` | `GET /api/supply-plan` | no own fields; derived from `SupplyPlanMedicine.status` (`needs_rate/no_forecast/good/watch/critical`), `.gap`, `.has_unrated`, `.has_no_forecast`, `.medicine`, `.diseases`, `.unit`; `SupplyPlanDisease.expected_cases`, `.disease`. Stats: Forecast cases / Short items / Runout risk / Setup gaps | No own fetch. Whole page `DashboardSkeleton` (`DashboardPage.tsx:73-112`,`:382`) while `isLoading && !plan`; `aria-busy`. On refresh `isLoading && plan`, old banner stays + "Refreshing…" (`:373-377`). Only rendered if `plan` (`:398`). Page-level error `role="alert"` + Try again retryCount (`:384-396`,`:144-147`); `plan` NOT cleared on error, so a stale banner can show next to error. |
| Restock priorities | `PriorityList` `frontend/src/components/PriorityList.tsx`; items built `DashboardPage.tsx:277-300` | `GET /api/supply-plan` | `SupplyPlanMedicine.medicine`, `.diseases`, `.gap`, `.unit`, `.days_of_cover`, `.status`; `CoverStatus label="days" showDetail={false}`; subtitle `diseases.map(diseaseLabel).join(', ') || 'No disease linked'`; meta `+gap`; filter `(gap ?? 0) > 0`; sort days_of_cover asc (null→∞) then gap desc; top 5 | Empty `PriorityList` box "All planned medicines meet the target." / "No restock action is needed for this horizon." (`:413-418`,`PriorityList.tsx:27-34`); skeleton/page error; row links `/inventory`. |
| Needs setup (setup gaps) | `PriorityList`; `StatusBadge tone="warning"`; built `DashboardPage.tsx:302-326` | `GET /api/supply-plan` | `SupplyPlanMedicine.medicine`, `.diseases`, `.has_unrated`, `.has_no_forecast`; filter `has_unrated \|\| has_no_forecast`; sort `has_unrated` desc then name; top 5; reasons "needs a usage rate"/"forecast unavailable"; badge "Set rate" if `has_unrated` else "No forecast" | Empty "No setup gaps." / "Every medicine has a usage rate and a forecast." (`:425-429`); skeleton/page error. |
| Per-disease demand cards | inline `DashboardPage.tsx:447-468` (`diseaseLabel` `frontend/src/lib/demand.ts:28-30`) | `GET /api/supply-plan` | `SupplyPlanDisease.disease`, `.expected_cases`, `.reason`; `formatNumber(expected_cases,1)`; `expected_cases===null` → `—` + `reason ?? 'Forecast unavailable'`. **`SupplyPlanDisease.status` NOT displayed on Dashboard.** `items[]` NOT shown | Rendered only if `plan.diseases.length > 0` (`:447`); empty → no cards; no card-level loading/error; skeleton/page error. |
| Dengue seasonality | `SeasonalityChart` `frontend/src/components/SeasonalityChart.tsx`; `getDengueSeasonality` `frontend/src/api/analytics.ts:19-22` | `GET /api/analytics/dengue-seasonality?state=<organization.state>` (separate request; dengue always) | `DengueSeasonalityPoint.month`, `.label`, `.predicted_cases` (`schemas.py:95-98`); `disease="dengue"`, `showMonthSelector=false`, `highlightMonth=monthKey` (`DashboardPage.tsx:470-475`); `state=organization?.state`. Builds 12 monthly points; missing month `?? 0`; `formatNumber`; ReferenceLine; "peak in <label>"; "<selected> model-estimated cases"; title `Dengue seasonality · <state\|All states>` | No loading indicator (`points` starts `[]` `:54`,`:123-180`); `months` always 12; error "Could not load seasonality estimate." (`:71-73`,`:170`), independent of page plan; non-dengue branch not reached on Dashboard (`isDengue` always true, `:50`). |
### A2. `GET /api/supply-plan` response shape

Pydantic `SupplyPlanResponse`/`SupplyPlanDisease`/`SupplyPlanMedicine`/`SupplyPlanItem` `backend/src/app/schemas.py:45-86`; built by `build_supply_plan` `backend/src/app/services/demand_plan.py:76-230`. TS mirror `frontend/src/api/inventory.ts:21-63`.

```python
AppliesTo = Literal["all","severe","antibiotic","under5","group_a","group_bc"]   # schemas.py:7

class SupplyPlanItem(BaseModel):              # schemas.py:45
    medicine: str; unit: str
    per_case: float | None = None; applies_to: str; applies_to_share: float
    required: int | None = None; on_hand: int; gap: int | None = None
    days_of_cover: float | None = None; status: str; note: str | None = None

class SupplyPlanDisease(BaseModel):           # schemas.py:59
    disease: str; expected_cases: float | None = None; status: str
    reason: str | None = None; items: list[SupplyPlanItem]

class SupplyPlanMedicine(BaseModel):          # schemas.py:67
    medicine: str; unit: str; on_hand: int
    required: int | None = None; gap: int | None = None
    days_of_cover: float | None = None; status: str; diseases: list[str]
    has_unrated: bool; has_no_forecast: bool

class SupplyPlanResponse(BaseModel):          # schemas.py:80
    year: int; month: int; days: int; state: str | None = None
    diseases: list[SupplyPlanDisease]; medicines: list[SupplyPlanMedicine]
```

**One REAL, complete example.** Generated by `build_supply_plan(inventory=inventory_repo.list_inventory(conn, H6), state="Karnataka", year=2026, month=10, days=30)` against the local DB (hospital `H6`, id anonymized; state `Karnataka`; no abbreviation; compact one-line-per-item formatting; values unmodified; note the `per_case=null` dengue rows → `needs_rate`). H6 has `per_case` edit `Antibiotic course` cholera = 2.00 (see B2) and stock: Paracetamol 201, Ringer's lactate 24, Zinc 3, Antibiotic course 7.

```json
{
  "year": 2026, "month": 10, "days": 30, "state": "Karnataka",
  "diseases": [
    {
      "disease": "dengue", "expected_cases": 35.75254960335124, "status": "available", "reason": null,
      "items": [
        {"medicine":"IV cannula","unit":"units","per_case":null,"applies_to":"group_bc","applies_to_share":0.2,"required":null,"on_hand":0,"gap":null,"days_of_cover":null,"status":"needs_rate","note":"Set locally: depends on clinical response. Verify against hospital protocol / national guidelines."},
        {"medicine":"IV infusion set","unit":"sets","per_case":null,"applies_to":"group_bc","applies_to_share":0.2,"required":null,"on_hand":0,"gap":null,"days_of_cover":null,"status":"needs_rate","note":"Set locally: depends on clinical response. Verify against hospital protocol / national guidelines."},
        {"medicine":"IV isotonic crystalloid (Ringer's lactate or normal saline)","unit":"litres","per_case":null,"applies_to":"group_bc","applies_to_share":0.2,"required":null,"on_hand":0,"gap":null,"days_of_cover":null,"status":"needs_rate","note":"Set locally: depends on weight and clinical response. Verify against hospital protocol / national guidelines."},
        {"medicine":"ORS","unit":"litres","per_case":null,"applies_to":"all","applies_to_share":1.0,"required":null,"on_hand":0,"gap":null,"days_of_cover":null,"status":"needs_rate","note":"Set locally. ORS is not sourced for dengue in this provisional profile; verify against hospital protocol / national guidelines."},
        {"medicine":"Paracetamol 500 mg tablets","unit":"tablets","per_case":12.0,"applies_to":"all","applies_to_share":1.0,"required":430,"on_hand":201,"gap":229,"days_of_cover":14.023255813953488,"status":"watch","note":"Provisional planning value. Assumption: about 3 doses/day for about 4 days; adult dose, 6-8 h apart. Never stock aspirin or NSAIDs for dengue. Verify against hospital protocol / national guidelines."}
      ]
    },
    {
      "disease": "cholera", "expected_cases": 101.85483870967742, "status": "available", "reason": null,
      "items": [
        {"medicine":"Antibiotic course","unit":"courses","per_case":2.0,"applies_to":"antibiotic","applies_to_share":0.6,"required":123,"on_hand":7,"gap":116,"days_of_cover":1.707317073170732,"status":"critical","note":"Provisional planning value. Doxycycline 300 mg adult single dose, or azithromycin 1 g / 20 mg/kg for children and pregnancy. Verify against hospital protocol / national guidelines."},
        {"medicine":"IV cannula","unit":"units","per_case":3.0,"applies_to":"severe","applies_to_share":0.2,"required":62,"on_hand":0,"gap":62,"days_of_cover":0.0,"status":"critical","note":"Provisional planning value; verify against hospital protocol / national guidelines."},
        {"medicine":"IV infusion set","unit":"sets","per_case":5.0,"applies_to":"severe","applies_to_share":0.2,"required":102,"on_hand":0,"gap":102,"days_of_cover":0.0,"status":"critical","note":"Provisional planning value; 1 set per 2 L RL. Verify against hospital protocol / national guidelines."},
        {"medicine":"ORS","unit":"litres","per_case":10.0,"applies_to":"all","applies_to_share":1.0,"required":1019,"on_hand":0,"gap":1019,"days_of_cover":0.0,"status":"critical","note":"Provisional planning value. Assumes 1 L sachets; verify against hospital protocol / national guidelines."},
        {"medicine":"Ringer's lactate","unit":"litres","per_case":10.0,"applies_to":"severe","applies_to_share":0.2,"required":204,"on_hand":24,"gap":180,"days_of_cover":3.5294117647058822,"status":"critical","note":"Provisional planning value; verify against hospital protocol / national guidelines."},
        {"medicine":"Zinc blister (10 tablets)","unit":"blisters","per_case":1.0,"applies_to":"under5","applies_to_share":0.2,"required":21,"on_hand":3,"gap":18,"days_of_cover":4.285714285714286,"status":"critical","note":"Provisional planning value; verify against hospital protocol / national guidelines."}
      ]
    }
  ],
  "medicines": [
    {"medicine":"Antibiotic course","unit":"courses","on_hand":7,"required":123,"gap":116,"days_of_cover":1.707317073170732,"status":"critical","diseases":["cholera"],"has_unrated":false,"has_no_forecast":false},
    {"medicine":"IV cannula","unit":"units","on_hand":0,"required":null,"gap":null,"days_of_cover":null,"status":"needs_rate","diseases":["dengue","cholera"],"has_unrated":true,"has_no_forecast":false},
    {"medicine":"IV infusion set","unit":"sets","on_hand":0,"required":null,"gap":null,"days_of_cover":null,"status":"needs_rate","diseases":["dengue","cholera"],"has_unrated":true,"has_no_forecast":false},
    {"medicine":"IV isotonic crystalloid (Ringer's lactate or normal saline)","unit":"litres","on_hand":0,"required":null,"gap":null,"days_of_cover":null,"status":"needs_rate","diseases":["dengue"],"has_unrated":true,"has_no_forecast":false},
    {"medicine":"ORS","unit":"litres","on_hand":0,"required":null,"gap":null,"days_of_cover":null,"status":"needs_rate","diseases":["dengue","cholera"],"has_unrated":true,"has_no_forecast":false},
    {"medicine":"Paracetamol 500 mg tablets","unit":"tablets","on_hand":201,"required":430,"gap":229,"days_of_cover":14.023255813953488,"status":"watch","diseases":["dengue"],"has_unrated":false,"has_no_forecast":false},
    {"medicine":"Ringer's lactate","unit":"litres","on_hand":24,"required":204,"gap":180,"days_of_cover":3.5294117647058822,"status":"critical","diseases":["cholera"],"has_unrated":false,"has_no_forecast":false},
    {"medicine":"Zinc blister (10 tablets)","unit":"blisters","on_hand":3,"required":21,"gap":18,"days_of_cover":4.285714285714286,"status":"critical","diseases":["cholera"],"has_unrated":false,"has_no_forecast":false}
  ]
}
```

### A3. Every status value, exact rule, colour/label

**Forecast statuses** (`SupplyPlanDisease.status`, produced by `demand_plan._forecast` `demand_plan.py:25-50`, `cholera.calculate_cholera` `cholera.py:186-275`, `cholera_expected_cases_for_horizon` `cholera.py:278-293`; `no_model` for other diseases; **not rendered on Dashboard**; `formatPlanStatus` `frontend/src/lib/demand.ts:39-46` + `statusTone` `frontend/src/pages/CalculatorPage.tsx:72` for Calculator):
| Value | Exact rule / producer | Dashboard label/colour | formatPlanStatus / Calculator |
|---|---|---|---|
| `available` | Dengue ALWAYS (`demand_plan.py:40`). Cholera iff artifact state matches AND `total_observed_state_months >= 5` AND selected month has `observations >= 2` AND `mean_cases` not null (`cholera.py:219-241`; threshold `_MIN_TOTAL_OBSERVED`, artifact `thresholds.min_total_observed_state_months=5`,`min_monthly_observations=2`). | not shown; `expected_cases` number; card subtitle "expected cases" | `formatPlanStatus` → raw `available`; Calculator `statusTone`→positive green (`ui.tsx:159-182`) |
| `no_model` | disease != `dengue` AND != `cholera` (`demand_plan.py:50`); reason `No forecast model is available for <disease>`. Possible on Dashboard if a rate is saved on e.g. `tb`. | not shown; if `expected_cases===null`, `—` + `reason ?? 'Forecast unavailable'` | `formatPlanStatus`→"No forecast"; Calculator warning/amber |
| `unknown_state` | Cholera state null/empty or not in artifact (`cholera.py:196-210`); reason "state not found in Cholera baseline"/"state is required". | not shown; `—`+reason | raw; warning |
| `no_data` | Cholera artifact `total_observed_state_months == 0` (`cholera.py:219-221`). (Validator permits it `cholera.py:101-106`; **no current artifact state has it.**) | not shown; `—`+reason | raw; warning |
| `insufficient_history` | Cholera `0 < total_observed_state_months < 5` (`cholera.py:222-228`). | not shown; `—`+reason | raw; warning |
| `month_not_observed` | Cholera has history but selected month `observations < 2` OR `mean_cases` null (`cholera.py:243-258`); distinct reasons. | not shown; `—`+reason | raw; warning |
**Item cover statuses** (`SupplyPlanItem.status`, `SupplyPlanMedicine.status`; `demand_plan.py:117-122`,`:197-203`,`_cover_status` `:53-64`,`_days_of_cover` `:67-73`,`TARGET_DAYS=30` `:20`). Frontend `CoverLevel good/watch/critical/unknown` `frontend/src/lib/cover.ts:4`; `statusLevel` keeps good/watch/critical, everything else unknown `:27-30`; `CoverStatus` colours `frontend/src/components/CoverStatus.tsx:11-16`. `days_of_cover` shown floored `max(0,floor)`, `null`→"No cover data" `cover.ts:118-123`,`CoverStatus.tsx:26-31`. `formatPlanStatus` mapping `frontend/src/lib/demand.ts:39-46`. TARGET_DAYS=30 `frontend/src/lib/cover.ts:18`.
| Value | Exact rule | Frontend colour/label (Dashboard) | formatPlanStatus |
|---|---|---|---|
| `needs_rate` | per-item `per_case is None` (`demand_plan.py:117-118`); medicine if any rate null `has_unrated` `:155-156`,`:198-199`. Precedence over `no_forecast`. `required/gap/days_of_cover=null`. | unknown neutral `bg-paper text-ink ring-line`; pill "Set a per-case rate"; combined `getCoverInfoFromPlanMedicine` reason "Set a per-case rate" `cover.ts:129-146`; Needs-setup badge "Set rate"; reason "needs a usage rate" `DashboardPage.tsx:310-324`. `formatNumber`→0 only in `+gap` meta when shown; not shown since gap null & filter `gap>0`. | "Needs rate" |
| `no_forecast` | `per_case` set but `expected_cases is None` (`demand_plan.py:119-120`,`:157-158`,`:200-201`); `has_no_forecast`. `required/gap/days_of_cover=null`. | unknown neutral; pill "Forecast unavailable"; Needs-setup badge "No forecast"; reason "forecast unavailable". | "No forecast" |
| `good` | `required <= 0` → good; else `days_of_cover >= 30`. `required=0`→`days_of_cover=null`→good (`demand_plan.py:56-61`). | green `bg-success-bg text-success-ink ring-success-line`; `CoverStatus` title `days===null?"No demand in this horizon":"Good for 30+ days"` `cover.ts:51-62`; pill `Nd cover`. | "Covered" |
| `watch` | `14 <= days_of_cover < 30` (`demand_plan.py:62-63`). | amber `bg-warn-bg text-signal-low ring-signal-low/30`; "Plan restock in N days". | "Watch" |
| `critical` | `required > 0` AND (`days_of_cover is None` OR `days_of_cover < 14`) (`demand_plan.py:58-64`). | red `bg-danger-bg text-danger-ink ring-danger-line`; "Possible runout in N days". | "Critical" |
**Readiness banner** `ReadinessLevel ready/watch/setup/risk` `ReadinessBanner.tsx:1,17-45` + `DashboardPage.tsx:185-203`: no medicines→`setup`("No stock tracked"); any `critical`→`risk`("At risk"); else any `has_unrated`/`has_no_forecast`→`setup`("Needs setup"); else any `gap>0` or `watch`→`watch`("Watch"); else `ready`("Ready"). `setup` outranks `watch`. Colours ready=success green, watch=`signal-low`, setup=accent, risk=danger red. `StatusBadge` tones neutral/positive/warning/danger `ui.tsx:159-182`. NOT FOUND: any `formatPlanStatus` colour on Dashboard (it renders raw labels only on Calculator).

### A4. Numbers summed or combined

- **Forecast cases** `DashboardPage.tsx:163-168,243-247`: sum `disease.expected_cases` over `plan.diseases` where non-null; excluded (not zero) when null; `formatNumber(...,1)`. `availableDiseases` filter `expected_cases!==null`. **"N of M forecasts available"** `:176-183`. **No unit summing**: counts are medicine/item rows; tablets/litres/sets/courses/blisters never added.
- **Short items** `:169,249-256`: count `medicines` with `(gap ?? 0) > 0`. Note combined `gap=null` (unrated/no-forecast) excluded.
- **Runout risk** `:170,258-265`: count `medicines.status==='critical'`.
- **Setup gaps** `:172-174,267-274`: count `medicines` `has_unrated \|\| has_no_forecast`.
- **Restock** `:277-300`: filter `gap>0`, sort `days_of_cover` asc(null→∞) then `gap` desc, slice 5, `+gap`. **Setup** `:302-326` sort `has_unrated` desc then `localeCompare`, slice 5.
- **Backend combined per medicine** `demand_plan.py:140-161,179-221`: `required` = Σ per disease `ceil(expected_cases × share × per_case)`; `on_hand` ONE shared quantity; `gap=max(0, combined_required − on_hand)`; **`required=null` if any disease on the medicine is unrated/no-forecast or none rated** (never partial); per-disease `gap`s NOT summed (avoid double-count); `days_of_cover=on_hand/(required/days)`. Diseases sorted `_DISEASE_ORDER dengue=0,cholera=1` then name `:22,163-167`; medicines sorted lowercase name `:180`. Per-item `required=ceil(...)` `:110-112`,`gap=max(0,required-on_hand)` `:115`.
- Inactive medicines skipped `demand_plan.py:88-90`; inactive rate rows filtered `inventory_repo._RATES_SELECT r.is_active` `:17-30`. Retired-with-stock NOT counted on Dashboard; Inventory shows warning (not Part A).

---

## Part B — Medicines and rates

### B1. Schemas (local DB, `\d` verified; migrations `backend/src/app/migrations/`)

**`medicines`** (`001_init.sql:49-62`,`005...sql:20-22`,`006...sql:18-29`):
| Column | Type | Notes |
|---|---|---|
| `id` | integer identity | PK |
| `hospital_id` | integer | NOT NULL FK→`hospitals(id)` ON DELETE RESTRICT |
| `name` | text | NOT NULL; UNIQUE `medicines_hospital_name_lower_unique_idx` on `(hospital_id, lower(btrim(name)))` |
| `unit` | text | NOT NULL DEFAULT `'units'`; app `_normalize_unit` strips→`units`; `unit or 'units'` `inventory_repo.py:23-24,71-74,93` |
| `quantity` | integer | NOT NULL DEFAULT 0; CHECK `>=0`; **app has no way to set negative; remove checks `InsufficientStock`** `inventory_repo.py:184-217` |
| `reorder_level` | integer | NULL; CHECK `>=0`; **NOT read by any code** |
| `yearly_sales` | integer | NULL; CHECK `>=0`; **NOT read by any code**; `005` comment says "used by cover calculation" but code does NOT use it (Part D) |
| `is_active` | boolean | NOT NULL DEFAULT true; honored by `demand_plan.py:88-90`; returned by API; **no API to toggle; legacy inactive rows exist** |
| `created_at`,`updated_at` | timestamptz | NOT NULL DEFAULT now(); `medicines_set_updated_at` trigger `set_updated_at()` `001:79-105` |
**`medicine_demand_rates`** (`006_supply_demand.sql:39-67`):
| Column | Type | Notes |
|---|---|---|
| `id` | integer identity | PK |
| `medicine_id` | integer | NOT NULL FK→`medicines(id)` ON DELETE CASCADE |
| `disease_id` | integer | NOT NULL FK→`diseases(id)` ON DELETE RESTRICT; UNIQUE `(medicine_id,disease_id)` `medicine_demand_rates_medicine_disease_unique_idx` |
| `per_case` | numeric(12,2) | NULL; CHECK `per_case IS NULL OR per_case >= 0`; NULL="set locally"→`needs_rate`, never zero `demand_plan.py:117-118`; DB rounds to 2dp; Pydantic `ge=0`, `float|None`, NOT `int` |
| `applies_to` | text | NOT NULL DEFAULT `'all'`; CHECK in `all,severe,antibiotic,under5,group_a,group_bc`; **label only; NOT used in `required`** `demand_plan.py:112` |
| `applies_to_share` | numeric(5,4) | NOT NULL DEFAULT 1.0; CHECK `0..1`; **the only multiplier** `demand_plan.py:108,112`; 4dp; Pydantic `ge=0,le=1`, required in `DemandRateUpdate`, default 1.0 in `DemandRate` |
| `note` | text | NULL; passed through as `SupplyPlanItem.note`; **not editable via `PUT /api/inventory/rates`** `inventory_repo.py:240-258` |
| `is_active` | boolean | NOT NULL DEFAULT true; filtered `inventory_repo.py:28-29`; **rate upsert re-sets `is_active=true`** `:248-249`; no API to deactivate |
| `created_at`,`updated_at` | timestamptz | NOT NULL DEFAULT now(); trigger `medicine_demand_rates_set_updated_at` `006:63-67` |
**`stock_movements`** (`001_init.sql:65-76`,`005...sql:24-28`):
| Column | Type | Notes |
|---|---|---|
| `id` | bigint identity | PK |
| `medicine_id` | integer | NOT NULL FK→`medicines(id)` ON DELETE RESTRICT; index `(medicine_id, created_at DESC)` |
| `user_id` | integer | NOT NULL FK→`users(id)` ON DELETE RESTRICT (identity not dumped) |
| `old_quantity` | integer | NOT NULL CHECK `>=0` |
| `new_quantity` | integer | NOT NULL CHECK `>=0` |
| `change` | integer | NOT NULL; CHECK `change = new_quantity - old_quantity`; `new-old` `_record_movement` `inventory_repo.py:320-342` |
| `reason` | text | NOT NULL; CHECK in `add,remove,set,correction`; **only `add`/`remove` ever written** `inventory_repo.py:179,215`; `set`/`correction` never produced by current code |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |
`diseases` `001_init.sql:24-32`,`005:31-35`,`006:35-37`: `id`,`name`; `lower(name)` unique; seeded `dengue`,`tb` then `cholera`; `ensure_default_inventory` seeds only `dengue`,`cholera` `inventory_repo.py:262-317`; **local DB has 3 rows incl. `tb`**; rate UI offers only `dengue`,`cholera` (`frontend/src/lib/demand.ts:26`,`InventoryPage.tsx`) but `PUT /api/inventory/rates` accepts ANY existing disease `inventory_repo.py:233-238`. Forecast `no_model` for non-dengue/cholera `demand_plan.py:50`.

### B2. Current contents (local DB; hospitals `H1..H6`, ids anonymized; no user data)

Totals (read-only query): **6 hospitals; 60 `medicines` rows (8 active + 2 inactive legacy per hospital); 66 `medicine_demand_rates` rows; 7 `stock_movements`; 3 `diseases`.** `PUT /api/inventory/rates` does NOT write `stock_movements`. Only **`H6`** has any `quantity > 0`: Paracetamol 500 mg tablets 201, Ringer's lactate 24, Zinc blister 3, Antibiotic course 7; inactive `Dengue medicines` 19 + `Cholera medicines` 117 (not in supply plan `demand_plan.py:88-90`); all other hospitals quantity 0. **Only rate difference vs seed:** `H6` `Antibiotic course` cholera `per_case=2.00` (catalog=1.00; verified diff query). Legacy inactive `Dengue medicines`/`Cholera medicines` (`006_supply_demand.sql:145-147`,`005...sql:37-57`) have NO rate rows; pre-migration-006 leftovers. `H1..H6` rate rows otherwise identical to `supply_catalog.py`/`006`. `is_active` on rates all true in this DB.

Complete dump (left-join; `(no rate row)`; `-` = not applicable; `NULL` per_case). **`per_case` NULL flag** last column.
| hospital | medicine | unit | quantity | disease | per_case | applies_to | applies_to_share | per_case NULL? |
|---|---|---|---|---|---|---|---|---|
| H1 | Antibiotic course | courses | 0 | cholera | 1.00 | antibiotic | 0.6000 | no |
| H1 | Cholera medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H1 | Dengue medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H1 | IV cannula | units | 0 | cholera | 3.00 | severe | 0.2000 | no |
| H1 | IV cannula | units | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H1 | IV infusion set | sets | 0 | cholera | 5.00 | severe | 0.2000 | no |
| H1 | IV infusion set | sets | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H1 | IV isotonic crystalloid (Ringer's lactate or normal saline) | litres | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H1 | ORS | litres | 0 | cholera | 10.00 | all | 1.0000 | no |
| H1 | ORS | litres | 0 | dengue | NULL | all | 1.0000 | yes |
| H1 | Paracetamol 500 mg tablets | tablets | 0 | dengue | 12.00 | all | 1.0000 | no |
| H1 | Ringer's lactate | litres | 0 | cholera | 10.00 | severe | 0.2000 | no |
| H1 | Zinc blister (10 tablets) | blisters | 0 | cholera | 1.00 | under5 | 0.2000 | no |
| H2 | Antibiotic course | courses | 0 | cholera | 1.00 | antibiotic | 0.6000 | no |
| H2 | Cholera medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H2 | Dengue medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H2 | IV cannula | units | 0 | cholera | 3.00 | severe | 0.2000 | no |
| H2 | IV cannula | units | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H2 | IV infusion set | sets | 0 | cholera | 5.00 | severe | 0.2000 | no |
| H2 | IV infusion set | sets | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H2 | IV isotonic crystalloid (Ringer's lactate or normal saline) | litres | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H2 | ORS | litres | 0 | cholera | 10.00 | all | 1.0000 | no |
| H2 | ORS | litres | 0 | dengue | NULL | all | 1.0000 | yes |
| H2 | Paracetamol 500 mg tablets | tablets | 0 | dengue | 12.00 | all | 1.0000 | no |
| H2 | Ringer's lactate | litres | 0 | cholera | 10.00 | severe | 0.2000 | no |
| H2 | Zinc blister (10 tablets) | blisters | 0 | cholera | 1.00 | under5 | 0.2000 | no |
| H3 | Antibiotic course | courses | 0 | cholera | 1.00 | antibiotic | 0.6000 | no |
| H3 | Cholera medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H3 | Dengue medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H3 | IV cannula | units | 0 | cholera | 3.00 | severe | 0.2000 | no |
| H3 | IV cannula | units | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H3 | IV infusion set | sets | 0 | cholera | 5.00 | severe | 0.2000 | no |
| H3 | IV infusion set | sets | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H3 | IV isotonic crystalloid (Ringer's lactate or normal saline) | litres | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H3 | ORS | litres | 0 | cholera | 10.00 | all | 1.0000 | no |
| H3 | ORS | litres | 0 | dengue | NULL | all | 1.0000 | yes |
| H3 | Paracetamol 500 mg tablets | tablets | 0 | dengue | 12.00 | all | 1.0000 | no |
| H3 | Ringer's lactate | litres | 0 | cholera | 10.00 | severe | 0.2000 | no |
| H3 | Zinc blister (10 tablets) | blisters | 0 | cholera | 1.00 | under5 | 0.2000 | no |
| H4 | Antibiotic course | courses | 0 | cholera | 1.00 | antibiotic | 0.6000 | no |
| H4 | Cholera medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H4 | Dengue medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H4 | IV cannula | units | 0 | cholera | 3.00 | severe | 0.2000 | no |
| H4 | IV cannula | units | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H4 | IV infusion set | sets | 0 | cholera | 5.00 | severe | 0.2000 | no |
| H4 | IV infusion set | sets | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H4 | IV isotonic crystalloid (Ringer's lactate or normal saline) | litres | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H4 | ORS | litres | 0 | cholera | 10.00 | all | 1.0000 | no |
| H4 | ORS | litres | 0 | dengue | NULL | all | 1.0000 | yes |
| H4 | Paracetamol 500 mg tablets | tablets | 0 | dengue | 12.00 | all | 1.0000 | no |
| H4 | Ringer's lactate | litres | 0 | cholera | 10.00 | severe | 0.2000 | no |
| H4 | Zinc blister (10 tablets) | blisters | 0 | cholera | 1.00 | under5 | 0.2000 | no |
| H5 | Antibiotic course | courses | 0 | cholera | 1.00 | antibiotic | 0.6000 | no |
| H5 | Cholera medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H5 | Dengue medicines | units | 0 | (no rate row) | NULL | - | - | - |
| H5 | IV cannula | units | 0 | cholera | 3.00 | severe | 0.2000 | no |
| H5 | IV cannula | units | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H5 | IV infusion set | sets | 0 | cholera | 5.00 | severe | 0.2000 | no |
| H5 | IV infusion set | sets | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H5 | IV isotonic crystalloid (Ringer's lactate or normal saline) | litres | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H5 | ORS | litres | 0 | cholera | 10.00 | all | 1.0000 | no |
| H5 | ORS | litres | 0 | dengue | NULL | all | 1.0000 | yes |
| H5 | Paracetamol 500 mg tablets | tablets | 0 | dengue | 12.00 | all | 1.0000 | no |
| H5 | Ringer's lactate | litres | 0 | cholera | 10.00 | severe | 0.2000 | no |
| H5 | Zinc blister (10 tablets) | blisters | 0 | cholera | 1.00 | under5 | 0.2000 | no |
| H6 | Antibiotic course | courses | 7 | cholera | 2.00 | antibiotic | 0.6000 | no |
| H6 | Cholera medicines | units | 117 | (no rate row) | NULL | - | - | - |
| H6 | Dengue medicines | units | 19 | (no rate row) | NULL | - | - | - |
| H6 | IV cannula | units | 0 | cholera | 3.00 | severe | 0.2000 | no |
| H6 | IV cannula | units | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H6 | IV infusion set | sets | 0 | cholera | 5.00 | severe | 0.2000 | no |
| H6 | IV infusion set | sets | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H6 | IV isotonic crystalloid (Ringer's lactate or normal saline) | litres | 0 | dengue | NULL | group_bc | 0.2000 | yes |
| H6 | ORS | litres | 0 | cholera | 10.00 | all | 1.0000 | no |
| H6 | ORS | litres | 0 | dengue | NULL | all | 1.0000 | yes |
| H6 | Paracetamol 500 mg tablets | tablets | 201 | dengue | 12.00 | all | 1.0000 | no |
| H6 | Ringer's lactate | litres | 24 | cholera | 10.00 | severe | 0.2000 | no |
| H6 | Zinc blister (10 tablets) | blisters | 3 | cholera | 1.00 | under5 | 0.2000 | no |
### B3. Predefined medicines + defaults (`backend/src/app/services/supply_catalog.py` `CATALOG`, + seed migration `006_supply_demand.sql`; `005` legacy)

Module docstring `supply_catalog.py:1-9`: "Canonical medicine catalog and provisional per-disease demand rates... Rates are starting values only... **provisional planning values. Verify... before operational use.**" Seeded by `ensure_default_inventory` `inventory_repo.py:262-317`, called `organizations.py:67` on org creation; also `006_supply_demand.sql:69-143`. `on conflict do nothing`; never overwrites stock/edited rates `inventory_repo.py:280-317`. `APPLIES_TO_VALUES` `supply_catalog.py:177`. `APPLIES_TO_LABELS`/`DEFAULT_SHARES` are frontend-only `frontend/src/lib/demand.ts:3-19`. **No external source/national guideline document is cited**; source column = in-repo note/comment; `NULL` rows say "Set locally"; **all values labelled provisional**; nothing says "placeholder" specifically. Same list hardcoded in SQL `006:69-143`.
| Medicine | Unit | Disease | per_case | applies_to | share | Source/note (verbatim summary) |
|---|---|---|---|---|---|---|
| Paracetamol 500 mg tablets | tablets | dengue | 12 | all | 1.0 | `supply_catalog.py:13-28`,`006:97-99`. "Assumption: about 3 doses/day for about 4 days; adult dose, 6-8 h apart. Never stock aspirin or NSAIDs for dengue." provisional |
| ORS | litres | cholera | 10 | all | 1.0 | `:30-43`,`006:101-103`. "Assumes 1 L sachets." provisional |
| ORS | litres | dengue | NULL | all | 1.0 | `:44-55`,`006:105-107`. "Set locally. ORS is not sourced for dengue..." provisional |
| Ringer's lactate | litres | cholera | 10 | severe | 0.20 | `:57-71`,`006:109-110`. provisional; **no clinical source** |
| IV isotonic crystalloid (Ringer's lactate or normal saline) | litres | dengue | NULL | group_bc | 0.20 | `:73-87`,`006:113-114`. "Set locally: depends on weight and clinical response." |
| IV infusion set | sets | cholera | 5 | severe | 0.20 | `:89-102`,`006:117-118`. "1 set per 2 L RL." provisional |
| IV infusion set | sets | dengue | NULL | group_bc | 0.20 | `:103-113`,`006:121-123`. "Set locally..." |
| IV cannula | units | cholera | 3 | severe | 0.20 | `:115-128`,`006:125-126`. provisional; **no clinical source** |
| IV cannula | units | dengue | NULL | group_bc | 0.20 | `:129-139`,`006:129-131`. "Set locally..." |
| Antibiotic course | courses | cholera | 1 | antibiotic | 0.60 | `:141-157`,`006:133-134`. "Doxycycline 300 mg adult single dose, or azithromycin 1 g / 20 mg/kg for children and pregnancy." provisional |
| Zinc blister (10 tablets) | blisters | cholera | 1 | under5 | 0.20 | `:159-173`,`006:137-138`. provisional; **no clinical source** |
8 medicines, 11 rate rows. Legacy `005` seeds `Dengue medicines`/`Cholera medicines` qty0 inactive then `006:145-147` deactivates. Frontend `DEFAULT_SHARES` (UI auto-fill only, NOT applied server-side; `InventoryPage.tsx:741-754`): all=100, severe=20, antibiotic=60, under5=20, group_a=**80**, group_bc=20 (`frontend/src/lib/demand.ts:12-19`); `DEFAULT_SHARES` group_a=0.8 has **no matching seed**; no source given; backend `DemandRateUpdate` default share=1.0 `schemas.py:42`. UI hint "Severe only is usually 20%." `InventoryPage.tsx:713`. Pydantic `DemandRate` defaults `applies_to='all'`,`applies_to_share=1.0`,`per_case=None`,`note=None` `schemas.py:10-15`. `group_a` is allowed/labelled but **no seed uses it**.

### B4. Allowed `applies_to` values & meaning

Allowed: `all`, `severe`, `antibiotic`, `under5`, `group_a`, `group_bc` (`schemas.py:7` `AppliesTo`,`DemandRateUpdate`; DB CHECK `006:46-48`; `supply_catalog.py:177` `APPLIES_TO_VALUES`; TS `frontend/src/api/inventory.ts:3`). Frontend labels `frontend/src/lib/demand.ts:3-10` `APPLIES_TO_LABELS`: all="All cases", severe="Severe", antibiotic="Antibiotic", under5="Under 5", group_a="Group A", group_bc="Group B/C"; `formatAppliesTo` appends `(N%)` `frontend/src/lib/demand.ts:32-37`. `DEFAULT_SHARES` above.

**Intended meaning in code: NOT FOUND.** `applies_to` is NOT read by `build_supply_plan` (`demand_plan.py:95-138`, only `applies_to_share`,`per_case`,`disease`,`note`,`medicine`,`unit`,`quantity`,`is_active` used); it is passed through to `SupplyPlanItem.applies_to` `:129`. `required = ceil(expected_cases × applies_to_share × per_case)` `:112`. **No classifier anywhere** deciding severe/under5/antibiotic/group_a/group_bc (grep-confirmed: only schema list, seeds, labels, shares). Those are just labels; the numeric effect comes solely from `applies_to_share`. NOT FOUND: any clinical definition of "severe", "under 5", "antibiotic", "Group A", "Group B/C", or mapping `group_a`↔`group_bc`; the dengue `group_bc` seeds imply a dengue severity grouping but no code implements it.

### B5. How a user sets a rate (UI → PUT /api/inventory/rates)

Code path (all references exact):
1. **Admin only.** `get_admin_user` `backend/src/app/dependencies.py`: `role=='admin'` AND `hospital_id` not null else **403**; auth bearer `get_current_user`. Frontend hides form for non-admin `InventoryPage.tsx:102-104`,`:295`,`:409-424`,`:573`; read-only notice `:431-435`. DB roles admin/staff `001:40`,`003`; API maps staff→member `organizations`/`project_context`. UI `role==='admin'` `InventoryPage.tsx:103`.
2. **Open dialog.** Inventory → "Set usage rate" `openModal(...,'rate')` / `switchMode('rate')` `InventoryPage.tsx:417-419`,`:319-329`,`:582-595`,`:619-628`. Medicine = existing tracked only (`:183-187` "Choose a tracked medicine"; `selected` match exact name `:174-175`,`:648-654`; datalist `:659-664`). `rateDisease` default `'dengue'` `:115`, else first existing rate disease `:301-308`; Disease select `DISEASES=['dengue','cholera']` `:673-684`,`lib/demand.ts:26`. **Prefill** `populateRateFields` `:157-168` from existing rate (`per_case` null→blank; `applies_to`; share→`Math.round(share*100)`); default blank/all/100.
3. **Fields.** Units per case `#rate-per-case` number min=0 step=any; blank="set locally" `:687-708`. Share of cases (%) `#rate-share` number min=0 max=100 step=any default 100 `:710-730`. Applies to select `APPLIES_TO_LABELS`; on change `sharePercent=Math.round(DEFAULT_SHARES[next]*100)` `:733-754`. Shows current rates `:757-774`.
4. **Client validation** `handleSubmit` `InventoryPage.tsx:170-231` (rate branch `:183-231`): name required `:178-181`; medicine must exist `:183-187`; `per_case`: blank→`null`, else `Number` finite & `>=0` else error "Units per case must be zero or greater, or blank to set locally." `:189-198`; share `Number` finite & `0..100` else "Share of cases must be between 0 and 100." `:200-204`; `applies_to_share = share / 100` `:210-216`. HTML `min`/`max` hints. NOTE: frontend does NOT enforce integer for `per_case`, does NOT cap share decimals, does NOT trim `applies_to`.
5. **Typed client** `updateDemandRate` `frontend/src/api/inventory.ts:101-112` PUT `/api/inventory/rates` JSON `{medicine,disease,per_case,applies_to,applies_to_share}`; `apiRequest` attaches Bearer `localStorage medicast.token`, `Content-Type`, surfaces backend `detail` as `ApiError.message`, throws on non-2xx `frontend/src/api/http.ts`. On success `loadData({quiet:true})` re-fetch `GET /api/inventory`+`GET /api/supply-plan` `:209-221`,`:128-155`, toast `Saved the <disease> rate for <name>.`, close; error shown `Notice type="error"` `:222-231`,`:834`. Submit "Save usage rate"/"Saving…" `:907-923`.
6. **Server validation** `PUT /api/inventory/rates` `update_demand_rate` `backend/src/app/routers/inventory.py:91-115` + `DemandRateUpdate` `schemas.py:37-42`: Pydantic **422** on missing medicine/disease, `per_case<0`, `applies_to` not in enum, `applies_to_share` outside `0..1`, wrong types (extra fields ignored); medicine `_normalize_medicine_name` strip; **422 blank medicine**; disease `.strip().lower()`, **422 blank disease**; **422 unknown disease** (`DiseaseNotFound`, disease looked up `lower(name)=lower(%s)`, any `diseases` row incl `tb`); **404 `Medicine not found`** (`MedicineNotFound`, match `lower(btrim(name))`, scoped `hospital_id`); **403 admin**; **401 auth**. `applies_to` default `'all'`, share required. DB CHECKs re-enforce `006:43-51`. (`numeric(12,2)`/`numeric(5,4)` precision.)
7. **Repository** `set_demand_rate` `inventory_repo.py:220-259`: `INSERT ... ON CONFLICT (medicine_id,disease_id) DO UPDATE SET per_case=...,applies_to=...,applies_to_share=...,is_active=true`; does NOT touch `note`, `created_at`, stock; **does NOT write `stock_movements`**; returns updated `InventoryItem` `_item` + rates `_RATES_SELECT`. No rate-history. `PUT` sets rate for ONE disease per call.
8. NOT FOUND: bulk rate edit; per-hospital disease config; clinical validation of share vs `applies_to`; `applies_to` source verification; any `note` editing.

---

## Part C — What the forecast actually provides

Per call `GET /api/supply-plan` (per disease inside `diseases[]`; `_forecast` `demand_plan.py:25-50`); artifacts `backend/src/app/data/dengue_model.json`, `cholera_model.json`, `rain_latest.json`. `state` = `hospitals.state`; `month/year`; `days`. NOTE: horizon `expected_cases` here = `monthly × days/days_in_month`, NOT a clinical confidence interval.

### C1. Exactly what is returned per call
| Field | Dengue (`dengue_expected_cases_for_horizon`, `dengue_data.py:74-98`) | Cholera (`calculate_cholera`→`cholera_expected_cases_for_horizon`, `cholera.py:186-293`) |
|---|---|---|
| `expected_cases` | horizon-scaled `float`, **always non-null**; monthly `expm1(...) × days/days_in_month`. | `forecast_cases = monthly_mean × days/days_in_month` iff `status=='available'`, else `null`. `monthly predicted_cases` NOT exposed on supply-plan. |
| `status` | **always `"available"`** (`demand_plan.py:40`); no other value; `no_model` only for non-dengue disease. | `available`,`unknown_state`,`no_data`,`insufficient_history`,`month_not_observed` (`cholera.py:196-258`); artifact statuses `complete/partial/no_data/insufficient_history` NOT passed through; `no_model` NOT used for cholera. |
| Fallback level used | computed `baseline_log_cases`→`state_month`/`month_fallback`/`overall` `dengue_data.py:46-52`; **discarded** by `_forecast`; **NOT in response**. `adjustment_applied` (rainfall) computed `predicted_cases_for_state_month` `:55-67`; **NOT in response**; `rain_prev_departure` used internally `get_rain_prev_departure` `helpers/rain.py`, clipped `[clip_min,clip_max]`, `requested_log=baseline+intercept+slope*clipped`, `expm1`. **Overall tier effectively unreachable**: `_MONTH_FALLBACK` has keys 1..12 + router validates month 1..12; unknown states→`month_fallback`. `rain` adjustment applied only if rain entry `is_complete` & `departure` not null for previous month `helpers/rain.py`. | `baseline_source` always `"cholera_state_month_mean"` `cholera.py:36,263`; **NOT in `SupplyPlanDisease`**; no fallback-to-other-month; `month_not_observed` IS the fallback-failure signal. `observations`,`coverage_pct`,`fallback_reason`,`horizon_days`,`forecast_cases`,`predicted_cases`,`state`,`month` returned by `calculate_cholera` but **`cholera_expected_cases_for_horizon` keeps only `(cases,status,reason)`**. |
| `reason` | always `null`. | `fallback_reason` when unavailable else `null`. |
| Any range / error / confidence info | **NOT FOUND.** No interval, MAE, variance, sample size, model vintage in `SupplyPlanDisease`. Model file stores `clip_bounds`,`slope`,`intercept`,`overall_mean`,`month_fallback`,`seasonal_table`; `clip` bounds only clip rainfall. | **NOT FOUND** on supply-plan; `calculate_cholera` exposes `observations`/`coverage_pct`, dropped; `fallback_reason` only. |
### C2. Three REAL example forecasts (called repo services on local artifacts; 2026; NOT from supply-plan response; fallback internals shown for clarity)
| # | Disease | State / month / days | What `_forecast` returns (examples are horizon totals; `status`,`reason`) | Fallback / no-forecast |
|---|---|---|---|---|
| 1 | Dengue | `Karnataka` 2026-10 `days=30` | `expected_cases=35.75254960335124`, `status='available'`, `reason=null`. monthly `36.94430125679628`, `baseline_log=3.6299254168682054`, `days_in_month=31`, rain `departure=-0.5316803349530412` applied=true, clip `[-1.0,2.0]`, `slope=-0.015194972358994713`,`intercept=-0.001884956807114697`. | `state_month` (`('karnataka',10)` in `seasonal_table`); NOT returned. |
| 2 | Dengue | `Ladakh` 2026-10 `days=30` | `expected_cases=42.04391427023452`, `status='available'`, `reason=null`. monthly `43.44537807924233`, `baseline_log=3.7812849162186573`, `days_in_month=31`, rain `-0.9780219780219781` applied=true. | **fallback `month_fallback`** (no `ladakh` seasonal row; still `available`); NOT returned. (Unknown states also→`month_fallback`.) |
| 3 | Cholera | `Andhra Pradesh` 2026-11 `days=30` | `expected_cases=null`, `status='insufficient_history'`, `reason='state Andhra Pradesh has insufficient history (2 observed state-months)'`. (`calculate_cholera`: `observations=2`,`coverage_pct=16.67`,`total_observed_state_months=2 < min_total_observed_state_months=5`.) | **no forecast**. Real `available` contrasts (same artifact): `Karnataka` 2026-10 monthly `105.25`, `days=30`→`101.85483870967742`,`observations=4`,`coverage_pct=100.0`; `Assam` Nov monthly `10.5`,`days=30`→`10.5`,`observations=2`; `Assam` Dec→`month_not_observed`,`null`,"Only 1 yearly observation available for month 12 of state Assam"; unknown state→`unknown_state`. |
### C3. Horizon scaling (monthly → 15/30/60/90/180/365 days)

Both scale `predicted_monthly × days / days_in_selected_month`; `days` API `ge=15,le=365` `supply_plan.py:16`. **Dashboard offers only 15/30/60/90** `DashboardPage.tsx:33-38`; **Calculator offers 15/30/60/90/180/365** `CalculatorPage.tsx` `HORIZONS`. `days_in_month=calendar.monthrange(selected_year,month)[1]`; `_days_in_month(month,year)`. Linear, no saturation; integer rounding happens LATER on `required`, not on `expected_cases`. `days_of_cover` ~invariant to `days` but NOT strictly because `required=ceil(...)` per horizon (verified: ORS example `1.4706→1.4720→1.4725→1.4726`).

Pasted code — Dengue `backend/src/app/services/dengue_data.py:74-98`:

```python
def dengue_expected_cases_for_horizon(
    *, state: str | None, month: int, days: int,
    rain_prev_departure: float | None = None, year: int | None = None,
) -> float:
    selected_year = date.today().year if year is None else year
    departure = rain_prev_departure
    if departure is None and state:
        departure = get_rain_prev_departure(state, selected_year, month)
    predicted_monthly, _ = predicted_cases_for_state_month(
        state, month, rain_prev_departure=departure,
    )
    days_in_month = calendar.monthrange(selected_year, month)[1]
    return predicted_monthly * days / days_in_month
```
(baseline+adjustment `predicted_cases_for_state_month` `dengue_data.py:55-67`: `math.expm1(baseline_log + intercept + slope*clipped_departure)`.)

Pasted code — Cholera `backend/src/app/services/cholera.py:270-275` + `:278-293`:

```python
    if days is not None:
        result["horizon_days"] = days
        if predicted is not None:
            result["forecast_cases"] = predicted * days / _days_in_month(month, year)
# cholera_expected_cases_for_horizon:
    result = calculate_cholera(state=state, month=month, days=days, year=year)
    if result["status"] != "available" or result.get("forecast_cases") is None:
        return None, result["status"], result.get("fallback_reason")
    return float(result["forecast_cases"]), result["status"], None
```

**REAL scaling table** (computed; `Karnataka` 2026-10, `days_in_month=31`):
| Monthly | 15 | 30 | 60 | 90 | 180 | 365 |
|---|---|---|---|---|---|---|
| Dengue `36.94430125679628` | 17.87627480167562 | 35.75254960335124 | 71.50509920670248 | 107.25764881005371 | 214.51529762010742 | 434.9893535074401 |
| Cholera `105.25` | 50.92741935483871 | 101.85483870967742 | 203.70967741935485 | 305.56451612903226 | 611.1290322580645 | 1239.233870967742 |
factor = `days/31`; cholera `105.25*days/31`. Scaling then `required=ceil(expected_cases×share×per_case)` `demand_plan.py:112`; `gap=max(0,required−on_hand)`; `days_of_cover=on_hand/(required/days)`. NOT FOUND: any horizon value besides linear scaling; 30/365/15/60/90/180 do not select different models.

---

## Part D — Gaps (facts only)
**Fields the Dashboard cannot show because the backend does not return them** (`SupplyPlanResponse` `schemas.py:80-86`; `SupplyPlanMedicine` `:67-77`; `SupplyPlanItem` `:45-56`; `demand_plan.py:124-138`,`:205-220`):
- Dengue fallback tier `state_month/month_fallback/overall`; computed `dengue_data.py:46-52`, discarded `demand_plan.py:40`. NOT FOUND.
- Dengue rainfall adjustment `adjustment_applied` per disease on supply-plan; only `GET /api/analytics/dengue-states` returns it (`schemas.py:89-92`). `rain_prev_departure`,`clip`,`slope`,`intercept` NOT returned. NOT FOUND.
- Cholera `observations`,`coverage_pct`,`baseline_source`,`predicted_cases`(monthly),`horizon_days`; `calculate_cholera` produces them, `cholera_expected_cases_for_horizon` drops them. NOT FOUND on supply-plan. (`reason` IS returned when no forecast.)
- `applies_to`, `applies_to_share`, `per_case`, `note` per medicine in `SupplyPlanMedicine`; only inside `SupplyPlanDisease.items[]`. `unit` present. `is_active` not returned (inactive filtered `demand_plan.py:88-90`). NOT FOUND.
- `SupplyPlanDisease.status` on Dashboard (rendered only on Calculator); `SupplyPlanDisease.reason` shown when `expected_cases===null`. 
- Forecast uncertainty/range/confidence/MAE/sample-size/model-vintage. NOT FOUND.
- Aggregate per-disease status counts; district-level forecasts; population/bed-normalized rates; cholera seasonality/map endpoint. NOT FOUND. (`SupplyPlanMedicine.diseases`,`has_*`,`required`,`gap`,`days_of_cover`,`on_hand`,`unit`,`status`,`medicine` are returned; readiness aggregates computed client-side `DashboardPage.tsx:163-275`.)
**Dashboard numbers that depend on an unset rate (`per_case=NULL`,`has_unrated`) or missing forecast (`has_no_forecast`/`no_forecast`/`no_model`/cholera-unavailable)** (`demand_plan.py:110-122`,`:155-161`,`:182-203`):
- Combined `required`,`gap`,`days_of_cover` for that medicine → `null` if ANY disease on it is unrated OR forecast-less OR none rated `:182-188`. `gap=null`≠`gap=0`.
- **"Short items"** `gap>0` excludes `gap=null`; a medicine with a real shortfall on one disease but `needs_rate`/`no_forecast` on another is NOT counted `:169`,`demand_plan.py:191-195`.
- **"Runout risk"** counts only `status==='critical'`; `needs_rate`/`no_forecast` medicines are NOT counted `:170`,`demand_plan.py:198-203`.
- **"Forecast cases"** sums only non-null `expected_cases`; missing disease forecast understates total `:163-168`. Empty `availableDiseases`→`—`. **"N of M"** adjusts.
- **"Setup gaps"** counts `has_unrated || has_no_forecast` `:172-174`,`:155-158`. Readiness `setup` outranks `watch`, and `needs_rate` outranks `no_forecast`, and `risk`(`critical`) outranks `setup` `:194-203`,`:117-122`. `critical` is computed only when `per_case` set AND forecast present.
- `days_of_cover=null` when `required=null`/`<=0`, `days<=0`, `daily_use<=0` `:67-73`; `required=0`→`good`; `days=null`→"No cover data". **Inactive medicine rows & inactive rate rows silently excluded** `:88-90`,`inventory_repo.py:28-29`; inactive retired stock NOT counted.
**Hardcoded disease-specific logic (file:line)** (grep-verified):
- `backend/src/app/services/demand_plan.py:22` `_DISEASE_ORDER={"dengue":0,"cholera":1}`; `:33` `if disease=="dengue"`; `:42` `if disease=="cholera"`; `:50` fallback `no_model`; `:163-167`,`:214-217` ordering.
- `backend/src/app/services/dengue_data.py:9` `dengue_model.json`; `:74` `dengue_expected_cases_for_horizon`; rain `helpers/rain.py`. `backend/src/app/services/cholera.py:31` `cholera_model.json`; `:36` `_BASELINE_SOURCE="cholera_state_month_mean"`.
- `backend/src/app/inventory_repo.py:268` `for disease in ("dengue","cholera")` seed; `:233-238` any `diseases` row accepted; `frontend` NOT.
- `backend/src/app/services/supply_catalog.py:11-175` catalog with `"disease":"dengue"/"cholera"` literals; `:177`.
- `frontend/src/lib/demand.ts:21-26` `DISEASE_LABELS` dengue/cholera; `DISEASES=['dengue','cholera']`; `diseaseLabel` fallback raw `:28-30`. 
- `frontend/src/pages/DashboardPage.tsx:472` `disease="dengue"`. `frontend/src/components/SeasonalityChart.tsx:49` `'Dengue medicines'→dengue`; `:50` `isDengue`; `:96` dengue-only message; `medicine==='Dengue medicines'`.
- `frontend/src/pages/InventoryPage.tsx:115` rate disease default `'dengue'`; `:301-308` `?? 'dengue'`; `DISEASES`. `frontend/src/components/IndiaDengueMap.tsx` dengue-only (not on Dashboard).
- `frontend/src/pages/CalculatorPage.tsx:47` `DISEASES`; `:79` default `'dengue'`; `:349` `disease==='dengue'`; `:353` `disease="dengue"`. `SeasonalityChart.tsx` `isDengue`. `add_disease_README.md` documents manual additions incl `_forecast`,`demand.ts`,`NAME_MAPPING`. 
- `applies_to` values hardcoded in multiple places (`schemas.py:7`, DB CHECK `006`, `supply_catalog.py:177`, `frontend/src/lib/demand.ts`, `frontend/src/api/inventory.ts:3`); not classified.
**README / docs claims that do NOT match code/DB** (checked `README.md`, `frontend/README.md`, empty `backend/README.md`, `README_FOR_CLAUDE_AI.md`, `project_context/README.md`, `project_context/pages_README.md`, `project_context/add_disease_README.md`, `project_context/dataProcessing_README.md`; verified against code/DB):
- `project_context/pages_README.md:84` "`diseases` currently contains `dengue` and `cholera`." — local DB has 3 rows incl. `tb`; migration `001_init.sql:31-32` seeds `dengue`,`tb`. (Code seeds only dengue+cholera; DB state differs.)
- `project_context/pages_README.md:121-124` lists disease statuses generally incl `no_model`,`unknown_state`,`no_data`,`insufficient_history`,`month_not_observed`. — For **dengue via `/api/supply-plan`, status is always `available`**; those arise only for cholera (and `no_model` for other diseases).
- `project_context/pages_README.md:268` "Disease must be `dengue` or `cholera`; backend returns 422 for unknown diseases." — backend accepts ANY existing `diseases` row (`inventory_repo.py:233-238`, e.g. `tb`); 422 only when disease not in table. **UI half true** (only 2 offered `lib/demand.ts:26`).
- `project_context/add_disease_README.md:99-102` "There are no `Dengue medicines` or `Cholera medicines` aggregate rows to add." — intent re "adding" true, but `005`+`006` CREATE then DEACTIVATE these rows; local DB HAS 2 inactive rows per hospital (incl. stock on H6); `SeasonalityChart.tsx:49` references `'Dengue medicines'`.
- `project_context/add_disease_README.md:150` says don't reintroduce `yearly_sales`,`UNITS_PER_CASE`; `005` comment says `medicines.yearly_sales` "stores the manually entered annual usage used by the cover calculation"; project_context/README says `UNITS_PER_CASE`,`/api/inventory/cover`,`POST /api/calculate`,`services/index.py`,`yearly_sales` historical. — `yearly_sales` COLUMN exists + `UNITS_PER_CASE`/`/api/inventory/cover` NOT in code; **no code reads `yearly_sales`**; no `POST /api/calculate`. NOT mismatch with behavior, but `005` comment mismatches code.
- `project_context/add_disease_README.md:152` "update `NAME_MAPPING` in all three places: both preparation notebooks and `backend/src/app/services/dengue_data.py`." — `NAME_MAPPING` is in `backend/src/app/services/helpers/rain.py:14`, NOT `dengue_data.py` (imports it `:7`,`:42-43`); notebooks are `dataProcessing/prepare_dengue_data.ipynb` + `dataProcessing/prepare_rain_latest.ipynb`; mirror `dataProcessing/coverage_report.py`. 
- `project_context/add_disease_README.md:15` says loader "currently a dengue-specific module-level singleton" — accurate; `add_disease` checklist line 175 `baseline_source` fallback `baseline_source` NOT in supply-plan response (Part C; `dengue` `status='available'` always) — checklist aspiration not current API output.
- `README_FOR_CLAUDE_AI.md` §7 `days_of_cover=on_hand÷(required/horizon_days)`, `30-day threshold fixed`, `ceil`, `gap`, combined-null — **matches code**; `needs_rate`,`no_forecast`,`good`,`watch`,`critical` mapping matches; `applies_to` list matches; `per_case NULL` not zero; `per_case` provisional disclaimer `:275`. No mismatch found. (`reorder_level`/`yearly_sales` exist in schema but unused.)
- `project_context/pages_README.md` §3 formula `required=ceil(...)`,`gap`,`days_of_cover`, NULLs, 30-day `good`,14 `watch`, `critical` — **matches**; `UNITS_PER_CASE`,`/api/inventory/cover`,`POST /api/calculate`,`services/index.py` marked historical `project_context/README.md:9`.
- Root `README.md` checked: Python 3.14+ (`backend/.python-version=3.14`), uv, `uv sync`, `.env`, migrations `001`-`006`, `fastapi dev`,`uvicorn`, `fastapi[standard]`, `uv_build`,module `app`, Vite8/React19/Tailwindv4, `VITE_API_BASE_URL`, `medicast.token`, PostgreSQL, JSON artifacts copied from `dataProcessing`, `ensure_default_inventory`, staff→member, `DATABASE_URL` + config `.env.local`/`.env`/`backend/.env` order — **all match**. docs say DB name `Medicast`; local DB is `Medicast`. NOT FOUND other mismatch. (`README.md` `npm run build`, `tsconfig` etc. fine.)
---
## Questions I could not answer from the repo
- Which `per_case` values are clinically correct for any medicine; repo marks ALL seeded rates **provisional** and says verify vs hospital protocol/national guidelines; no external source cited.
- Whether `applies_to_share` defaults (esp. `severe=0.2`,`under5=0.2`,`antibiotic=0.6`,`group_bc=0.2`,`group_a=0.8`; `all=1`) are clinically validated; UI auto-fill only.
- Meaning of `applies_to` `severe`,`under5`,`antibiotic`,`group_a`,`group_bc`; no classifier; no clinical definitions. (`group_a`/`group_bc` dengue meaning NOT FOUND; `group_a` unused in seeds.)
- Whether `medicines.yearly_sales`, `reorder_level`, `is_active=false` transitions, `stock_movements` `set`/`correction`, `medicine_demand_rates.is_active=false`, `note`, `applies_to_share` historical rows have intended semantics; schema allows, code doesn't use/write.
- Whether `H6` `Antibiotic course` cholera `per_case=2.00` vs catalog `1.00` was an intentional local edit; **no rate-change audit** (`stock_movements` not written on `PUT /api/inventory/rates`).
- Whether `tb` in `diseases`, inactive `Dengue medicines`/`Cholera medicines` rows, and stock on inactive rows are intentional; local DB has them; no cleanup path in code.
- Whether dengue `overall` fallback or cholera `no_data` can occur in production; code has them, current artifacts don't trigger (`_MONTH_FALLBACK` 1-12; no `no_data` artifact state).
- Whether `days_of_cover` "invariant to horizon" is intended; strictly false due to `ceil`.
- Whether `no_model`/`tb` should appear on Dashboard; currently a `tb` rate produces a `no_model` disease card; UI labels fall back to raw string.
- Any forecast uncertainty/range/confidence, population-normalized rates, district forecasts, cholera seasonality; NOT FOUND.
