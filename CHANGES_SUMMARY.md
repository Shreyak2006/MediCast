# Changes: Baseline Medicine Usage in Supply-Plan Calculation

**Scope:** Add each hospital's own average medicine usage as a factor in the supply-plan calculation, with baseline and outbreak components shown separately and then combined.

**Design:** Change from `required = ceil(expected_cases * applies_to_share * per_case)` to two components:
- `baseline_units = ceil(medicines.yearly_sales / 365 * days)` — the hospital's normal usage over the horizon
- `outbreak_units` — the existing disease-driven requirement (unchanged logic)
- `required = baseline_units + outbreak_units`

---

## Rules Preserved (from repo README §9)

| Rule | Status |
|------|--------|
| If `yearly_sales` is NULL, do NOT treat as 0. Set `baseline_units = null`, compute `required` from the outbreak part only, set `has_no_baseline = true` on the medicine summary so the UI can say the total excludes normal usage. | ✅ |
| Existing rules still apply: `null` `per_case` → `needs_rate`; missing forecast → `no_forecast`; combined `required` withheld if any disease is unrated or forecast-less; never sum across units. | ✅ |
| Baseline is per physical medicine, added **once** in the combined summary, not once per disease. Do not double-count across diseases. | ✅ |
| Keep the 30-day cover threshold and good/watch/critical rules unchanged. | ✅ |
| `days_of_cover = on_hand / (required / days)` still uses the new `required`. | ✅ |

---

## Files Changed

### Backend (4 files)

1. **`backend/src/app/inventory_repo.py`**
   - Added `yearly_sales` to the `list_inventory` SQL query
   - New `_item_with_yearly_sales` helper returns `yearly_sales` (int or None) per medicine

2. **`backend/src/app/schemas.py`**
   - Added to `SupplyPlanMedicine`:
     - `baseline: int | None = None`
     - `outbreak: int | None = None`
     - `has_no_baseline: bool = False`

3. **`backend/src/app/services/demand_plan.py`**
   - Core calculation in `build_supply_plan`:
     - Reads `yearly_sales` from each medicine item
     - Computes `baseline_units = math.ceil(yearly_sales / 365 * days)` when not NULL
     - When `yearly_sales` is NULL: `baseline_units = None`, `has_no_baseline = True`, `required` from outbreak part only (existing rules still apply)
     - When `yearly_sales` is set: `required = baseline_units + outbreak_units`, only when all diseases are rated/forecastable
     - Baseline counted **once** per medicine, not per disease
   - Output fields: `baseline`, `outbreak`, `has_no_baseline`

4. **`backend/tests/test_demand_plan.py`**
   - Three new tests (all pass):
     - `test_medicine_with_yearly_sales_baseline_present` — baseline=99, outbreak=120, required=219
     - `test_medicine_with_yearly_sales_null` — baseline=None, has_no_baseline=True, required=120 from outbreak only
     - `test_shared_medicine_baseline_counted_once` — baseline=30 added once for ORS serving dengue+cholera, required=100

### Frontend (1 file)

5. **`frontend/src/api/inventory.ts`**
   - Mirrored the three new fields in `SupplyPlanMedicine` type: `baseline`, `outbreak`, `has_no_baseline`

---

## Behavior Summary

| Scenario | baseline | outbreak | required | has_no_baseline |
|----------|----------|----------|----------|-----------------|
| `yearly_sales` set (e.g., 1200) | `ceil(1200/365 * 30) = 99` | disease-driven `required` | `99 + outbreak` | `False` |
| `yearly_sales` NULL | `null` | disease-driven `required` | `outbreak_only` | `True` |
| Shared medicine (e.g., ORS dengue+cholera) | `ceil(365/365 * 30) = 30`, added **once** | cholera `required` + dengue `required` | `30 + (cholera + dengue)` | `False` |

---

## Test Results

```
TOTAL: 31; FAILED: 0
  10 tests in test_demand_plan.py (7 original + 3 new)
  21 tests in test_cholera_baseline.py (unchanged)
```