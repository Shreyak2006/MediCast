# State and District Coverage

This document answers a practical question: **where can MediCast actually
forecast disease burden, and where can it not?**

The short answer is that MediCast forecasts **state × calendar-month** values
only. District is stored as organization metadata, but no prediction, chart, or
stock target uses it. Coverage therefore has three parts:

1. which states have a usable state-month signal,
2. which states are absent or too thin to trust, and
3. which districts have enough underlying data to support a future
   district-level model (none are predicted today).

The tables in this file are generated from the checked-in artifacts by
`dataProcessing/coverage_report.py`. Do not edit the generated blocks by hand.

## At a glance

<!-- BEGIN GENERATED: headline -->
- **36** states and union territories are in scope.
- **32** are modeled for dengue; **4** are not.
- **4** dengue states are validated (A), **8** are supported but unvalidated (B), and **20** are thin (C).
- Cholera has **2** complete, **15** partial, **8** insufficient, and **11** unsupported states.
- **0** districts are predicted. **227** districts have both historical dengue reports and 2026 rainfall.
- The organization form currently offers **3** states and **9** districts.
<!-- END GENERATED: headline -->

## 1. What the model predicts

The dengue artifact is a seasonal baseline plus a small rainfall adjustment:

```text
predicted_log_cases = seasonal_mean[state, month]
                    + intercept
                    + slope * clip(rain_prev_departure, -1.0, 2.0)

predicted_cases = expm1(predicted_log_cases)
```

The fallback order is:

1. `seasonal_mean[state, month]` when that cell exists,
2. the mean for that calendar month across all states,
3. the overall training mean.

There is no district term, no district lookup, and no district artifact. The
district in the organization form is never sent to the calculation service.

<!-- BEGIN GENERATED: layer-table -->
| Layer | Current coverage |
|---|---|
| Organization form (`frontend/src/data/districts.ts`) | 3 states, 9 districts |
| Dengue model (`dengue_model.json`) | 32 state keys, 197 state-month cells |
| Cholera model (`cholera_model.json`) | 25 states |
| District-level predictions | 0 districts |
<!-- END GENERATED: layer-table -->

## 2. How coverage is counted

All metrics come from `dengue_monthly.csv` and the JSON artifacts, not from
hand-written lists. The script recomputes the training split and the rainfall
regression, and **fails loudly** if the recomputed coefficients no longer match
`dengue_model.json`.

| Term | Definition |
|---|---|
| Training row | A state-month observation with both `cases` and `rain_prev_departure`, for `year <= 2019` |
| Test row | The same, for `year > 2019` |
| Modeled month | A calendar month with at least one training row for that state |
| Supported month | A calendar month with **at least 2 training years** for that state |
| Supported state | At least 12 training rows **and** at least 4 supported months |
| Validated state | At least 5 test rows **and** test log-MAE ≤ 1.5 |
| Thin state | Modeled, but below the supported-state rule |
| Unsupported state | Absent from `seasonal_table` |

The tier rules are:

| Tier | Dengue rule |
|---|---|
| A · Validated | ≥ 5 held-out test rows and test log-MAE ≤ 1.5 |
| B · Supported, unvalidated | ≥ 12 training rows and ≥ 4 months with ≥ 2 years |
| C · Thin / fallback-heavy | Modeled, but below the B rule |
| D · Unsupported | Absent from the model |

Per-state test error is reported when available, but it is only meaningful for
states with several test rows. A state with one test row can show a low error by
luck and should not be promoted on that basis alone.

Cholera does not use a trained regression. It reports the mean of observed
monthly cases from `cholera_model.json`, with two artifact thresholds:

- at least **5 observed state-months** before a state is usable, and
- at least **2 yearly observations** before a calendar-month mean is exposed.

Cholera tiers therefore follow the artifact status directly: complete, partial,
insufficient history, and unsupported.

District readiness is a separate, weaker measure. A district is counted as
"ready" when it appears in **both** the historical dengue rows and the 2026
rainfall file. That is a data-availability signal only; it is not a prediction
and it does not mean a district model exists.

## 3. Dengue states

<!-- BEGIN GENERATED: dengue-tiers -->
| Tier | Rule | Count | States |
|---|---|---:|---|
| A · Validated | ≥5 held-out rows and log-MAE ≤ 1.5 | 4 | Karnataka, Kerala, Maharashtra, Tamil Nadu |
| B · Supported, unvalidated | ≥12 training rows and ≥4 months with ≥2 years | 8 | Andhra Pradesh, Assam, Bihar, Jharkhand, Madhya Pradesh, Rajasthan, Telangana, West Bengal |
| C · Thin / fallback-heavy | modeled, but below the B rule | 20 | Arunachal Pradesh, Chandigarh, Chhattisgarh, Dadra and Nagar Haveli and Daman and Diu, Delhi, Goa, Gujarat, Haryana, Himachal Pradesh, Jammu and Kashmir, Manipur, Meghalaya, Mizoram, Nagaland, Odisha, Puducherry, Punjab, Sikkim, Uttar Pradesh, Uttarakhand |
| D · Unsupported | absent from the model | 4 | Andaman and Nicobar Islands, Ladakh, Lakshadweep, Tripura |
<!-- END GENERATED: dengue-tiers -->

### Per-state metrics

<!-- BEGIN GENERATED: dengue-states-table -->
| State | Tier | Train rows | Modeled months | Months ≥2 yrs | Test rows | Test log-MAE | 2026 rain complete |
|---|---|---:|---:|---:|---:|---:|---:|
| Karnataka | A | 74 | 12 | 12 | 10 | 1.11 | 1/4 |
| Kerala | A | 45 | 11 | 8 | 13 | 0.59 | 1/4 |
| Maharashtra | A | 91 | 12 | 12 | 19 | 1.49 | 1/4 |
| Tamil Nadu | A | 84 | 12 | 12 | 11 | 0.76 | 1/4 |
| Andhra Pradesh | B | 15 | 7 | 5 | 0 | — | 1/4 |
| Assam | B | 20 | 7 | 6 | 2 | 2.46 | 1/4 |
| Bihar | B | 19 | 6 | 6 | 0 | — | 1/4 |
| Jharkhand | B | 18 | 7 | 5 | 1 | 2.54 | 1/4 |
| Madhya Pradesh | B | 25 | 10 | 7 | 2 | 0.67 | 1/4 |
| Rajasthan | B | 17 | 7 | 4 | 0 | — | 1/4 |
| Telangana | B | 27 | 10 | 5 | 4 | 1.65 | 1/4 |
| West Bengal | B | 39 | 10 | 6 | 3 | 0.88 | 1/4 |
| Arunachal Pradesh | C | 9 | 5 | 4 | 0 | — | 1/4 |
| Chandigarh | C | 9 | 3 | 3 | 2 | 0.79 | 1/4 |
| Chhattisgarh | C | 18 | 7 | 3 | 0 | — | 1/4 |
| Dadra and Nagar Haveli and Daman and Diu | C | 4 | 2 | 2 | 0 | — | 1/4 |
| Delhi | C | 6 | 5 | 1 | 0 | — | 0/0 |
| Goa | C | 8 | 7 | 1 | 0 | — | 1/4 |
| Gujarat | C | 11 | 9 | 2 | 1 | 2.61 | 1/4 |
| Haryana | C | 4 | 2 | 2 | 1 | 1.13 | 1/4 |
| Himachal Pradesh | C | 6 | 5 | 1 | 1 | 2.28 | 1/4 |
| Jammu and Kashmir | C | 3 | 2 | 1 | 0 | — | 1/4 |
| Manipur | C | 9 | 6 | 1 | 0 | — | 1/4 |
| Meghalaya | C | 2 | 2 | 0 | 1 | 2.76 | 1/4 |
| Mizoram | C | 5 | 4 | 1 | 1 | 0.83 | 1/4 |
| Nagaland | C | 6 | 4 | 1 | 0 | — | 1/4 |
| Odisha | C | 2 | 2 | 0 | 0 | — | 1/4 |
| Puducherry | C | 13 | 7 | 2 | 2 | 0.87 | 1/4 |
| Punjab | C | 1 | 1 | 0 | 0 | — | 1/4 |
| Sikkim | C | 4 | 4 | 0 | 0 | — | 1/4 |
| Uttar Pradesh | C | 14 | 5 | 3 | 7 | 2.09 | 1/4 |
| Uttarakhand | C | 10 | 4 | 3 | 1 | 2.03 | 1/4 |
| Andaman and Nicobar Islands | D | 0 | 0 | 0 | 0 | — | — |
| Ladakh | D | 0 | 0 | 0 | 0 | — | — |
| Lakshadweep | D | 0 | 0 | 0 | 0 | — | — |
| Tripura | D | 0 | 0 | 0 | 0 | — | — |
<!-- END GENERATED: dengue-states-table -->

Reading the table:

- **Modeled months** counts calendar months with any training history. The
  maximum is 12.
- **Months ≥2 yrs** counts months whose mean is based on at least two years.
  A state with 12 modeled months but only 2 supported months still falls back to
  the national seasonal average for most of the year.
- **Test log-MAE** is shown only when the state has held-out rows. The model's
  overall held-out error is reported in `coverage_report.json`.
- **2026 rain complete** counts complete state-months that the backend can
  actually reach at request time. Incomplete months are ignored by the
  automatic rainfall lookup.

### Rainfall lookup quality

The model and the rainfall file do not always agree on state names. This table
shows the mismatches that affect automatic rainfall adjustment today.

<!-- BEGIN GENERATED: rain-quality -->
| Check | Result |
|---|---|
| Complete raw state-months by month | 2026-08: 0/38; 2026-09: 38/38; 2026-10: 0/38; 2026-11: 0/38 |
| Model states with no runtime rainfall row | Delhi |
| Model states with fewer runtime districts than available | Chhattisgarh (1 of 31) |
| Duplicate rainfall spellings | Chhattisgarh (chhatisgarh / chhattisgarh), Tamil Nadu (tamil nadu / tamilnadu) |
<!-- END GENERATED: rain-quality -->

## 4. Cholera states

<!-- BEGIN GENERATED: cholera-tiers -->
| Tier | Count | States |
|---|---:|---|
| A · Complete | 2 | Assam, Karnataka |
| B · Partial | 15 | Chandigarh, Chhattisgarh, Dadra and Nagar Haveli and Daman and Diu, Delhi, Gujarat, Haryana, Kerala, Madhya Pradesh, Maharashtra, Odisha, Punjab, Rajasthan, Tamil Nadu, Telangana, West Bengal |
| C · Insufficient history | 8 | Andhra Pradesh, Bihar, Goa, Himachal Pradesh, Jammu and Kashmir, Puducherry, Uttar Pradesh, Uttarakhand |
| D · Unsupported | 11 | Andaman and Nicobar Islands, Arunachal Pradesh, Jharkhand, Ladakh, Lakshadweep, Manipur, Meghalaya, Mizoram, Nagaland, Sikkim, Tripura |
<!-- END GENERATED: cholera-tiers -->

### Per-state status

<!-- BEGIN GENERATED: cholera-states-table -->
| State | Tier | Artifact status | Observed state-months | Months with ≥2 yrs |
|---|---|---|---:|---:|
| Assam | A | complete | 29 | 8 |
| Karnataka | A | complete | 62 | 12 |
| Chandigarh | B | partial | 8 | 2 |
| Chhattisgarh | B | partial | 10 | 3 |
| Dadra and Nagar Haveli and Daman and Diu | B | partial | 5 | 1 |
| Delhi | B | partial | 6 | 2 |
| Gujarat | B | partial | 40 | 7 |
| Haryana | B | partial | 16 | 5 |
| Kerala | B | partial | 12 | 3 |
| Madhya Pradesh | B | partial | 14 | 4 |
| Maharashtra | B | partial | 36 | 9 |
| Odisha | B | partial | 14 | 3 |
| Punjab | B | partial | 36 | 6 |
| Rajasthan | B | partial | 11 | 3 |
| Tamil Nadu | B | partial | 18 | 5 |
| Telangana | B | partial | 7 | 1 |
| West Bengal | B | partial | 49 | 8 |
| Andhra Pradesh | C | insufficient | 2 | 0 |
| Bihar | C | insufficient | 2 | 0 |
| Goa | C | insufficient | 1 | 0 |
| Himachal Pradesh | C | insufficient | 1 | 0 |
| Jammu and Kashmir | C | insufficient | 3 | 1 |
| Puducherry | C | insufficient | 3 | 0 |
| Uttar Pradesh | C | insufficient | 4 | 0 |
| Uttarakhand | C | insufficient | 2 | 0 |
| Andaman and Nicobar Islands | D | not modeled | 0 | 0 |
| Arunachal Pradesh | D | not modeled | 0 | 0 |
| Jharkhand | D | not modeled | 0 | 0 |
| Ladakh | D | not modeled | 0 | 0 |
| Lakshadweep | D | not modeled | 0 | 0 |
| Manipur | D | not modeled | 0 | 0 |
| Meghalaya | D | not modeled | 0 | 0 |
| Mizoram | D | not modeled | 0 | 0 |
| Nagaland | D | not modeled | 0 | 0 |
| Sikkim | D | not modeled | 0 | 0 |
| Tripura | D | not modeled | 0 | 0 |
<!-- END GENERATED: cholera-states-table -->

A `partial` state can still return a forecast for months with at least two
yearly observations. An `insufficient_history` state returns no case forecast
at all, regardless of the requested month.

## 5. District readiness

No district is predicted. The table below shows how much district-level source
data exists per state, which is the starting point if a district model is ever
added.

<!-- BEGIN GENERATED: district-counts -->
| State | Historical dengue districts | 2026 rain districts | Districts with both |
|---|---:|---:|---:|
| Andaman and Nicobar Islands | 0 | 3 | 0 |
| Andhra Pradesh | 8 | 26 | 5 |
| Arunachal Pradesh | 5 | 16 | 4 |
| Assam | 14 | 33 | 11 |
| Bihar | 15 | 38 | 14 |
| Chandigarh | 1 | 1 | 1 |
| Chhattisgarh | 7 | 32 | 6 |
| Dadra and Nagar Haveli and Daman and Diu | 3 | 3 | 1 |
| Delhi | 3 | 10 | 3 |
| Goa | 2 | 2 | 2 |
| Gujarat | 8 | 33 | 6 |
| Haryana | 4 | 22 | 4 |
| Himachal Pradesh | 2 | 12 | 1 |
| Jammu and Kashmir | 3 | 20 | 1 |
| Jharkhand | 10 | 24 | 9 |
| Karnataka | 36 | 31 | 20 |
| Kerala | 15 | 14 | 8 |
| Ladakh | 0 | 2 | 0 |
| Lakshadweep | 4 | 1 | 1 |
| Madhya Pradesh | 18 | 52 | 16 |
| Maharashtra | 34 | 36 | 25 |
| Manipur | 5 | 9 | 3 |
| Meghalaya | 2 | 11 | 2 |
| Mizoram | 4 | 8 | 2 |
| Nagaland | 3 | 11 | 3 |
| Odisha | 2 | 30 | 0 |
| Puducherry | 4 | 4 | 2 |
| Punjab | 1 | 22 | 0 |
| Rajasthan | 16 | 33 | 12 |
| Sikkim | 3 | 2 | 0 |
| Tamil Nadu | 44 | 38 | 26 |
| Telangana | 13 | 33 | 11 |
| Tripura | 0 | 8 | 0 |
| Uttar Pradesh | 22 | 75 | 16 |
| Uttarakhand | 7 | 13 | 5 |
| West Bengal | 17 | 20 | 7 |
| **Total** | **335** | **728** | **227** |
<!-- END GENERATED: district-counts -->

The full district list, with flags for historical dengue reports, 2026 rainfall,
and both, is written to:

```text
dataProcessing/data_used/district_coverage.csv
```

District names are normalized with a small alias table (`Pudukkottai` →
`Pudukottai`, `Bangalore` → `Bengaluru`, `Mysore` → `Mysuru`, and similar
renames). The "both" count is still a floor: spellings that are not in the alias
table remain split across two names.

## 6. Known limitations

These are properties of the data, not bugs in this report.

- **State-only model.** District is never a feature. All district numbers in
  this document are readiness indicators, not predictions.
- **Training stops in 2022.** The newest dengue observation in
  `dengue_monthly.csv` is June 2022.
- **Lagged-rainfall inner join drops rows.** A dengue month is kept only when
  the previous month has rainfall. This removes some state-months and drops
  Lakshadweep entirely.
- **Sparse state-month table.** The model covers fewer than half of the possible
  state-month cells; the exact counts are in `coverage_report.json`. Missing
  cells fall back to the month-level or overall mean.
- **Latest rainfall is mostly incomplete.** Most 2026 state-months are
  incomplete. A current-month calculation looks up the previous month; when that
  month is incomplete, no automatic rainfall adjustment is applied. The
  per-month counts are in the rainfall table above.
- **Rainfall name mismatches.** `rain_latest.json` stores `nct of delhi` while
  the model uses `delhi`, so Delhi never receives automatic rainfall. The file
  also contains duplicate spellings (`chhatisgarh`/`chhattisgarh`,
  `tamilnadu`/`tamil nadu`), and Chhattisgarh's backend lookup reaches only the
  one-district spelling.
- **The organization form is much smaller than the model.** It offers far fewer
  states than the model covers, so most modeled states cannot be selected when
  creating or editing an organization.
- **Per-state error is noisy.** Only a few states have enough held-out rows to
  support a per-state error estimate.

## 7. Regenerating this document

From the repository root:

```bash
# Rewrite the generated blocks, JSON, and CSV
python dataProcessing/coverage_report.py

# Verify the checked-in files match the current data (CI mode)
python dataProcessing/coverage_report.py --check
```

The script uses only the Python standard library. It writes:

| File | Contents |
|---|---|
| `project_context/state_district_coverage_README.md` | This document, generated blocks only |
| `dataProcessing/data_used/coverage_report.json` | Machine-readable report with every metric |
| `dataProcessing/data_used/district_coverage.csv` | Full district list and flags |

If the model is retrained or the raw data changes, rerun the script and commit
the regenerated files together with the artifact update.
