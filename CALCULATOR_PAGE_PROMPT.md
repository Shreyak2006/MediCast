# Calculator Page — Context & Prompt for Design/Data Advice

## What I need help with
The **Calculator** page in my app works functionally, but the way it represents data does not make sense / feels confusing. I want advice on:
1. What the page is trying to communicate (information hierarchy)
2. Whether the current data model and UI labels match user mental models
3. How to restructure the data representation so it is clearer, trustworthy, and actionable for a hospital staff user

Please critique the current design and suggest a better layout / data representation (with concrete field/section recommendations).

---

## Product context
- App: **MediCast** (hospital medicine supply planning)
- Users: hospital staff / admins planning medicine stock
- Core idea: estimate expected disease cases for a planning horizon, then calculate how much medicine is required, compare with on-hand stock, and show gaps/cover.

The Calculator page is meant to answer:
> "For disease X over the next N days, how many cases do we expect, and are our medicines stocked enough?"

---

## Current page behavior (as implemented)

### Inputs (top panel: "Scenario inputs")
- **Disease** dropdown: `Dengue` or `Cholera`
- **Planning horizon** dropdown: `15 days`, `1 month (30)`, `2 months (60)`, `3 months (90)`, `6 months (180)`, `1 year (365)`
- **Start date & region** (read-only display): today's date + organization state (or "All states fallback")
- Action: **Calculate plan** button

When inputs change, the previous result is cleared.

### Data fetch
On submit it calls:
- `GET /api/supply-plan?start_date=<today YYYY-MM-DD>&days=<selected days>`

It then picks the selected disease from `plan.diseases` and renders that disease's result.

### Result section ("Forecast result")
If no result yet: empty state ("No forecast calculated yet").
If loading: skeleton cards + skeleton table rows.
If disease has no configured demand rates: "No demand rates are configured for X yet..."

When a result exists, it shows:

#### A. Summary cards (3 cards)
1. **Expected cases**
   - Value: `selectedDisease.expected_cases` (1 decimal) or `-`
   - Badge: disease status (`available` / other)
   - Subtext: horizon + state, or reason if unavailable

2. **Items below target**
   - Value: count of medicines where `gap > 0`
   - Subtext: "Of N medicines in this plan"
   - Styled warning when > 0

3. **Items needing a rate**
   - Value: count of medicines where `status === 'needs_rate'`
   - Subtext: "Set locally in Inventory before they can be estimated"
   - Styled warning when > 0

#### B. Medicine table (per disease)
Table columns:
- **Medicine** (name + unit)
- **Applies to** (group label + share %, e.g. "All cases (100%)", "Severe (20%)")
- **Per case** (number, or a "Set rate" link to Inventory if null)
- **Required** (units needed for the selected horizon)
- **On hand** (current stock)
- **Gap** (`+N` if short, `0` if enough, `-` if unknown)
- **Cover** (status component showing days-of-cover / runout messaging + bar)

Table footer note:
- "Per-case values are provisional planning values..."
- "Required and Gap use the selected horizon; cover health uses a 30-day threshold."

Also shows a pill near disease heading: "X expected cases".

#### C. Dengue-only extras (only when disease = dengue)
- **Seasonality chart** (monthly model-estimated dengue cases for org state; highlights current month; labeled "Model estimate")
- **India dengue map** (state-wise model-estimated cases for current month; highlights org state; top states list; labeled "Model estimate")

#### D. Footer note
- "On-hand quantities come from Inventory. Forecast status: ... Per-case values are provisional until your hospital verifies them."

---

## Data shapes (frontend types)

```ts
type SupplyPlan = {
  year: number
  month: number
  days: number
  state: string | null
  diseases: SupplyPlanDisease[]
  medicines: SupplyPlanMedicine[] // aggregated across diseases (NOT shown on Calculator page)
}

type SupplyPlanDisease = {
  disease: string
  expected_cases: number | null
  status: string            // e.g. "available" / "no_model" / etc.
  reason?: string | null
  items: SupplyPlanItem[]
}

type SupplyPlanItem = {
  medicine: string
  unit: string
  per_case: number | null         // medicine units needed per case
  applies_to: AppliesTo           // 'all' | 'severe' | 'antibiotic' | 'under5' | 'group_a' | 'group_bc'
  applies_to_share: number        // e.g. 0.2 means 20% of cases
  required: number | null         // required for selected horizon
  on_hand: number
  gap: number | null              // required - on_hand (positive = shortfall)
  days_of_cover: number | null
  status: string                  // 'needs_rate' | 'no_forecast' | 'good' | 'watch' | 'critical' | ...
  note?: string | null
}
```

Important detail: the API returns both `diseases[]` (per-disease items) and `medicines[]` (aggregated across diseases). The Calculator page currently ignores `medicines[]` and shows only the selected disease from `diseases[]`.

---

## How "cover" is interpreted in UI
- Cover level is based on `days_of_cover` / item status:
  - `good`: >= 30 days
  - `watch`: 14-29 days
  - `critical`: < 14 days
  - `unknown`: needs rate / no forecast
- The table shows "Required" and "Gap" for the **selected horizon** (e.g. 90 days), but cover health uses a **30-day threshold**.
- The UI note explicitly says: "Required and Gap use the selected horizon; cover health uses a 30-day threshold." (this is a known source of confusion)

---

## Why it feels confusing (my concerns — please validate/reframe)
These are the issues I suspect; I want your expert take:

1. **Mixed time horizons / mixed meanings**
   - User picks a horizon (e.g. 6 months) so they expect "required for 6 months".
   - But "Cover" is judged against a fixed 30-day target. A medicine can show a big gap for 6 months but still be "Good for 30+ days", or other confusing combinations.
   - "Items below target" counts items where `gap > 0` for the selected horizon — but the label "below target" sounds like the 30-day cover target. It's ambiguous.

2. **"Expected cases" is disconnected from the medicine math**
   - We show expected cases prominently, but users can't see the formula/link: `expected_cases * applies_to_share * per_case = required`.
   - "Applies to (share %)" is shown, but the calculation is not transparent, so numbers feel arbitrary.

3. **Too many statuses/labels for similar concepts**
   - Disease-level status badge (`available`, etc.)
   - Item-level status (`needs_rate`, `good/watch/critical/no_forecast`)
   - "Gap" vs "below target" vs "cover" vs "needs rate"
   - These overlap but are not clearly defined for the user.

4. **The table mixes planning output with configuration warnings**
   - "Per case" sometimes is a number, sometimes a "Set rate" CTA link.
   - Rows with missing rates still occupy the same table structure, making the result feel incomplete/broken.

5. **Dengue-only model charts may distract / feel unrelated**
   - Seasonality chart + India map are model estimates ("not a live surveillance feed") shown below the operational stock plan.
   - They use "current month" context while the calculator uses a user-selected horizon starting today. That temporal mismatch may confuse users.

6. **The page is named "Calculator" but behaves like a "disease supply plan report"**
   - Naming/mental model mismatch may be part of the representation problem.

7. **Units/meaning are easy to misread**
   - "Required" and "On hand" are in medicine units, "Expected cases" is cases, "Cover" is days — all in one view without strong visual grouping.

---

## What I want from you (Claude)
Please produce:
1. **A critique** of the current data representation (what's confusing and why).
2. **A recommended information architecture** for this page (sections, hierarchy, what to show first).
3. **A clearer data representation** for the results (table/cards layout), including:
   - which metrics to keep/remove/rename
   - how to handle the horizon vs 30-day cover mismatch
   - how to make the calculation transparent (without clutter)
   - how to present "missing rate" / "no forecast" states
4. **Suggested labels/copy** for key fields (plain language for hospital staff).
5. (Optional) A small wireframe-style layout in text/markdown.

Constraints:
- Keep it practical for a React + Tailwind web app.
- Users are hospital staff (not data scientists).
- Data source is a model-based forecast + locally configured per-case medicine rates + inventory on hand.
- The page should support quick decision-making: "what will run short, and how much should we order?"
- Avoid making it look like a surveillance dashboard; it's an operational planning tool.
