# What Dashboard, Inventory, and Calculator represent

This guide explains every number, badge, and list on the three main pages, and
how they connect. It is a map of the UI to the underlying data — not a setup
guide.

**One sentence:** all three pages are views of the same `supply plan`, built from
three inputs — a **case forecast**, **demand rates per medicine**, and **on-hand
stock**.

---

## 0. The shared pipeline

Every page calls the same endpoint (`GET /api/supply-plan`) except Inventory,
which calls it in parallel with the inventory list.

```
forecast cases for the horizon
        ×  share of cases (applies_to_share)
        ×  units per case (per_case)
        =  required units per medicine per disease
```

Then, per medicine (across diseases):

```
required  =  normal-use baseline  +  outbreak requirement
gap       =  max(0, required − on_hand)
cover days =  on_hand ÷ (required ÷ horizon days)
```

### The three inputs

| Input | Where it lives | Editable? |
|---|---|---|
| **Forecast** | Model (`dengue_data.py`, `cholera.py`) | No — model estimate |
| **Demand rate** (`per_case`, share, group) | Inventory → “Set usage rate” | Yes, any member |
| **Stock** (`quantity`) | Inventory → Add/Remove stock | Yes, any member |

### Key terms

- **Horizon** — the number of days the plan covers, starting from a date.
- **Expected cases** — model-estimated cases for that horizon.
- **`per_case`** — units of one medicine one case consumes.
- **Share** — fraction of cases the rate applies to (0–100%).
- **Required** — units needed over the horizon, rounded up.
- **On hand** — current stock quantity.
- **Gap** — units short of the requirement (`0` when covered).
- **Cover days** — how long current stock lasts at the planned daily use.
- **Baseline / normal use** — hospital’s own yearly usage projected onto the
  horizon (`yearly_sales ÷ 365 × days`).
- **Outbreak** — the disease-driven requirement from the formula above.

### Status vocabulary

| Status | Meaning | UI tone |
|---|---|---|
| `needs_rate` | One or more rates have no `per_case` | “Set rate”, muted |
| `no_forecast` | The model has no usable forecast | “No forecast”, muted |
| `good` | ≥ 30 days of cover | Green |
| `watch` | 14–29 days of cover | Amber |
| `critical` | < 14 days of cover | Red |

`TARGET_DAYS = 30`: “target” means 30 days of cover.

---

## 1. Dashboard — the operational summary

**Route:** `/dashboard`
**Purpose:** answer “are we ready for the next few weeks, and what needs
attention first?”

Data is reloaded whenever the **Month** or **Horizon** selector changes.

### Controls

| Control | Options | Meaning |
|---|---|---|
| **Month** | Last 12 months (current month included) | Start month of the plan (uses the 1st of that month); defaults to the current month to match Inventory |
| **Horizon** | 15 / 30 / 60 / 90 days | Length of the plan from that start date |

The month selector drives **both** the supply plan and the seasonality chart.
The plan starts on the first day of the selected month.

### Supply readiness banner

The headline card. Its level is decided in this order:

| Condition | Level | Title |
|---|---|---|
| No medicines tracked | Setup | “No stock tracked” |
| Any medicine is `critical` | Risk | “At risk” |
| Any medicine `needs_rate` or `no_forecast` | Setup | “Needs setup” |
| Any medicine is short or `watch` | Watch | “Watch” |
| None of the above | Ready | “Ready” |

The summary sentence is built from the same counts (e.g. “2 medicines could
run out within 14 days. 1 medicine needs a usage rate…”).

#### The four banner stats

| Stat | What it counts | Notes |
|---|---|---|
| **Forecast cases** | Sum of **available** disease forecasts for the horizon | If only some diseases have forecasts, note says “1 of 2 forecasts available” |
| **Short items** | Medicines with `gap > 0` | Note: “Next N days” |
| **Runout risk** | Medicines with status `critical` | “Under 14 days of cover” |
| **Setup gaps** | Medicines with `has_unrated` or `has_no_forecast` | “Rate or forecast missing” |

Important: **Forecast cases is disease-level**, while the other three are
**medicine-level**. A disease count is not comparable one-to-one with a medicine
count.

### Restock priorities

The top 5 medicines with a **gap > 0**, sorted by:

1. fewest cover days first;
2. then largest gap.

Each row shows:

- **Medicine** name (links to Inventory);
- **Subtitle** — diseases served, plus either
  `Normal use X + outbreak Y` or `Excludes normal usage` when the hospital has no
  `yearly_sales`;
- **`+N`** — the gap (units short);
- **Cover badge** — days of cover (e.g. “12d cover”).

Empty state: “All planned medicines meet the target.”

### Needs setup

The top 5 medicines that cannot be estimated, sorted with unrated-rate items
first. Each row shows the medicine, diseases, and a **Set rate** or **No
forecast** badge.

Why a medicine appears here:

- `has_unrated` — the medicine has no linked rate, or at least one linked
  disease rate has `per_case = NULL`;
- `has_no_forecast` — at least one linked disease forecast is unavailable.

Empty state: “No setup gaps.”

### Demand outlook

Two pieces:

1. **Per-disease expected cases** for the selected month/horizon.
   - Shows a number (1 decimal) or `—` with the model’s reason.
   - Dengue is normally available; cholera can be `no_forecast`.
2. **Dengue seasonality chart**
   - 12 monthly model baselines for the hospital’s state (or all states).
   - Labelled “Model estimate” and explicitly **not a surveillance feed**.
   - Highlights the selected month with a dashed line and shows its predicted
     cases.
   - The line is a seasonal shape, not a live case count.

> Caveat: the chart plots the model’s 12 calendar-month baselines across a
> rolling 12-month axis. Read it as “which months are seasonally high,” not as
> exact values for specific dated months.

---

## 2. Inventory — stock and rates

**Route:** `/inventory`
**Purpose:** record what is physically in stock and the rates that convert
cases into units.

Admins see Add/Remove/Set usage rate buttons. Members see a **Read only** badge
and no edit actions.

Data shown: inventory list + a supply plan for the **current month** and a
**30-day** horizon (`TARGET_DAYS`).

### Stock position (three metrics)

| Metric | Meaning |
|---|---|
| **Medicines** | All medicine records for the hospital, including retired ones |
| **Below target** | Medicines with `gap > 0` in the current 30-day plan |
| **Need a rate** | Active medicines with no linked rate, or any linked rate with `per_case = NULL` |

The panel subtitle is deliberate: these are **counts, not summed units** —
tablets, litres, and sets cannot be added together.

### Stock items table

| Column | Meaning |
|---|---|
| **Medicine** | Name; clickable for members to add stock. **Retired** badge if inactive |
| **On hand** | Current `quantity` + unit |
| **Serves** | Diseases linked through demand rates; “No demand rate” if none |
| **Cover estimate** | Cover badge from the 30-day plan (see legend below) |
| **Actions** | Remove / Add stock icon buttons (any member) |

The list includes retired medicines so leftover stock is never invisible.

If a retired medicine still holds stock, a red notice appears asking you to
transfer that quantity to a current medicine — retired stock is **not** counted
in the demand plan.

Search filters by medicine name and disease name.

### Restock queue

Medicines from the current 30-day plan with **gap > 0**. Each row shows:

- medicine name;
- cover text: “No cover left”, “N days cover”, or “Cover unavailable”;
- **`+N unit`** — units needed to reach the 30-day target;
- an Add button prefilled with the gap (any member).

Empty state: “All rated medicines meet the 30-day target.”

### The edit dialog (any member)

One dialog with three modes: **Add stock**, **Remove stock**, **Usage rate**.

#### Add / Remove stock
- Records a stock movement; add increases `quantity`, remove decreases it.
- Quantity must be a positive whole number.
- Remove cannot exceed on-hand stock.
- Shows a **Current stock → After receipt/issue** preview.
- Shows a **Cover outlook** before/after based on the 30-day plan.
- “Use suggested N” fills the exact amount needed to reach target.

#### Usage rate
Sets the demand rate for one medicine + disease pair:

| Field | Meaning |
|---|---|
| **Disease** | Which disease the rate belongs to |
| **Units per case** | `per_case`; blank = “set locally” (`NULL`) |
| **Share of cases (%)** | Fraction of cases the rate covers; stored 0–1 |
| **Yearly usage** | `yearly_sales`; drives the normal-use baseline |
| **Applies to** | Label + shortcut that pre-fills the usual share |

The “Current rates” box lists every rate for the selected medicine, e.g.
`Dengue: 12.00 tablets per case · All cases (100%)`.

Important: the **Applies to** group is descriptive. The quantity uses
`share × per_case`; the group name itself never changes the math.

---

## 3. Calculator — a what-if for one disease

**Route:** `/calculator`
**Purpose:** answer “for this disease and horizon, how much do we need and
where are the gaps?”

### Controls

| Control | Options | Meaning |
|---|---|---|
| **Disease** | Dengue / Cholera | Which disease’s rows to show |
| **Planning horizon** | 15 / 30 / 60 / 90 / 180 / 365 days | Length of the plan |

**Start date is always today** and is not editable. Clicking **Calculate** sends
the request; nothing updates until you do.

### Result cards

| Card | Meaning |
|---|---|
| **Expected cases** | The selected disease’s forecast for the horizon (or `—` + reason) |
| **Items below target** | Rows in this disease’s plan with `gap > 0` |
| **Items needing a rate** | Rows with `status = needs_rate` (i.e. `per_case` is `NULL`) |

The expected-cases card also shows the forecast status badge
(`available`, `month_not_observed`, etc.) and the hospital’s state.

### Medicine table

One table for the selected disease:

| Column | Meaning |
|---|---|
| **Medicine** | Name + unit |
| **Applies to** | Group label + share, e.g. “Group B/C (20%)”. Info icon explains it |
| **Per case** | Units per case; **Set rate** badge (links to Inventory) when `NULL` |
| **Required** | `ceil(expected cases × share × per_case)`; `—` if a rate or forecast is missing |
| **On hand** | Current stock |
| **Gap** | `max(0, required − on_hand)`; `—` if required is unknown |
| **Cover** | Badge computed from days of cover |

The footnote reminds you that per-case values are provisional until the hospital
verifies them.

### Dengue extras

For dengue only, the Calculator also shows:

1. **Seasonality chart** — the same 12-month model baseline, highlighting the
   current month.
2. **India map** — model-estimated dengue cases by state for the current month,
   with a top-5 list and a low→high colour scale.

Both are labelled **model estimate, not a surveillance feed**.

Rows whose `per_case` is `NULL` are why **Required** and **Gap** often read `—`:
the seeded dengue IV fluids, infusion sets, and cannulas ship unset on purpose
and show **Set rate** until a member enters a local value.

---

## 4. How the three pages connect

Example: dengue, 1,000 expected cases, IV cannula rate = 2 units/case, share 20%,
on hand = 100.

| Page | Shows |
|---|---|
| **Inventory** | On hand **100 units**; Serves **Dengue**; cover from the 30-day plan |
| **Calculator** | Per case **2.00**; Required **400**; Gap **300**; Cover **critical** (8 days) |
| **Dashboard** | Medicine counted in **Short items** and **Runout risk**; restock row **+300 units** and a cover badge |

The numbers agree because all three read the same supply-plan response. The
differences are scope:

| Page | Scope | Horizon |
|---|---|---|
| Dashboard | All diseases, medicines aggregated | Current month by default; user-selectable month + horizon |
| Inventory | Stock list + all medicines aggregated | Current month, fixed 30 days |
| Calculator | One disease, per-disease rows | Today + user-selected horizon |

### Cover badge legend

| Badge | Days of cover | Meaning |
|---|---|---|
| Green | ≥ 30 | Meets target |
| Amber | 14–29 | Plan restock soon |
| Red | < 14 | Possible runout |
| Gray | unknown | Set a per-case rate, or forecast unavailable |

---

## 5. What the pages do *not* represent

- **Not a live surveillance feed.** Case numbers are model estimates from
  historical data, not real-time reports.
- **Not a prescription or clinical recommendation.** Per-case values are
  provisional planning values.
- **Not a financial view.** No prices, costs, or orders.
- **Not summed across units.** Medicine counts never add tablets to litres.
- **Not a guarantee.** Unrated or forecast-less medicines are deliberately left
  blank (`—`) rather than estimated.
- **Not editable in the Calculator.** Rates and stock are edited only in
  Inventory.

---

## 6. Source map

| Concern | File |
|---|---|
| Shared plan request/types | `frontend/src/api/inventory.ts` |
| Forecast + required/gap/cover formulas | `backend/src/app/services/demand_plan.py` |
| Dengue model | `backend/src/app/services/dengue_data.py` |
| Cholera model | `backend/src/app/services/cholera.py` |
| Cover badge logic | `frontend/src/lib/cover.ts`, `components/CoverStatus.tsx` |
| Dashboard | `frontend/src/pages/DashboardPage.tsx` |
| Inventory | `frontend/src/pages/InventoryPage.tsx`, `components/StockLedger.tsx` |
| Calculator | `frontend/src/pages/CalculatorPage.tsx` |
| Medicine table | `frontend/src/components/SupplyPlanTable.tsx` |
| Seasonality chart | `frontend/src/components/SeasonalityChart.tsx` |
| India map | `frontend/src/components/IndiaDengueMap.tsx` |
| Rate labels/default shares/help | `frontend/src/lib/demand.ts` |
