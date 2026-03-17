# EDA Findings

Summary of exploratory data analysis across all 5 cancer datasets. Run date: March 2026.

---

## Datasets Overview

| Dataset | Table Name | Rows | Columns | Time Range |
|---------|-----------|------|---------|------------|
| US Cancer Incidence Rates | `us_cancer_incidence_rates` | 4,200 | 7 | 1990-2014 |
| Brain Cancer by Tumor Site | `brain_cancer_by_tumor_site` | 5,880 | 14 | 2004-2016 |
| Cancer Types by Age | `cancer_types_grouped_by_age` | 327,066 | 12 | 1999-2016 |
| Cancer Types by Area | `cancer_types_grouped_by_area` | 1,048,575 | 15 | 1999-2016 |
| Cancer Types by Site | `cancer_types_grouped_by_site` | 50,274 | 14 | 1999-2016 |

**Shared overlap window across all 5 datasets: 2004-2014 (11 years).**

All rates are per 100,000, age-adjusted to the 2000 U.S. standard population.

---

## Key Findings

### 1. Cancer Site Dominates Variance

ANOVA on state-level incidence rates shows cancer site explains **88.0%** of variance. Everything else is minor:

| Factor | Eta-squared | F-statistic |
|--------|------------|-------------|
| Cancer Site | 88.0% | 57,884.5 |
| Race/Ethnicity | 2.6% | 1,077.2 |
| Geography (State) | 0.9% | 36.8 |
| Gender | 0.4% | 403.1 |

**Implication:** Models should be trained per cancer site. Pooling across sites would be dominated by site differences, not the trends we care about.

### 2. Geographic Level Classification (`cancer_by_area`)

The `cancer_by_area` dataset mixes geographic levels in `Census_Division_Name`. We classified all 69 unique values:

| Level | Rows | Examples |
|-------|------|---------|
| State | 788,355 | Alabama, California, etc. (51 including DC) |
| Census Division | 145,238 | New England, Pacific, Mountain, etc. (9) |
| Metro/Other | 114,640 | Atlanta, Detroit, LA, SF, etc. (10 areas) |
| National | 342 | "United States", "United States (comparable to ICD-O-2)" |

**State-level data is the bulk (75%)** and the most useful for modeling. Must filter before any analysis to avoid mixing geographic scales.

### 3. Time Series Are Short and Non-Stationary

- National "All sites" incidence rate (1990-2014): **ADF statistic = 3.03, p = 1.0** — strongly non-stationary, has a clear trend (rising then declining around 2000).
- Most per-site series at the national level are **too short for ADF** (<8 points after filtering by gender + race), because the `us_cancer` table splits into 14 sites x 3 genders x 7 races.
- State-level series from `cancer_by_area` have **18 years max** (1999-2016) per (state, site, gender, race) combination.

**Implication:** Simple models only. ARIMA(low order), Prophet, or log-linear trend extrapolation. No room for complex ML on these series lengths.

### 4. Suppressed/Missing Data

**Brain cancer dataset is heavily suppressed:**
- 54% null on `Age_Adjusted_Mortality_Rate`
- 58% null on confidence intervals
- 93% null on `Data_Collection_Ending_Year`
- Not viable as a standalone modeling target.

**cancer_by_area suppression:**
- `Count_of_People_Diagnosed_With_Cancer` uses `"+"` as a suppression marker (8,084 rows) — means count is >0 but too small to report.

**cancer_by_site suppression:**
- Same column uses `"~"` as suppression marker (6,811 rows).

### 5. Mortality-to-Incidence Ratio Reveals Resource Gaps

States with the highest mortality-to-incidence ratio (avg across all years, All Cancer Sites Combined):

| State | Incidence Rate | Mortality Rate | M/I Ratio |
|-------|---------------|----------------|-----------|
| Tennessee | 454.8 | 199.0 | 0.438 |
| Mississippi | 476.4 | 205.1 | 0.430 |
| Alabama | 456.4 | 195.2 | 0.428 |
| Arkansas | 462.8 | 197.8 | 0.427 |
| Oklahoma | 467.6 | 193.7 | 0.414 |
| Louisiana | 492.4 | 203.3 | 0.413 |
| West Virginia | 491.8 | 202.8 | 0.412 |
| Virginia | 438.7 | 180.5 | 0.412 |
| Nevada | 442.3 | 181.8 | 0.411 |
| Indiana | 474.1 | 193.6 | 0.408 |

Southern and Appalachian states cluster high — a higher ratio means more people diagnosed are dying, suggesting gaps in treatment access or quality. This is directly useful for the SimulationEngine's resource allocation and screening scenarios.

### 6. Racial Disparities Are Significant but Secondary

Race explains 2.6% of variance (still highly significant, F=1,077). The race x geography heatmap shows:
- Black populations consistently have higher incidence rates than other groups across most states.
- American Indian/Alaska Native and Asian/Pacific Islander populations often have much lower reported rates, though this may partly reflect data collection gaps.
- Disparity magnitude varies by state, which means clustering on racial disparity indices could surface meaningful groupings.

---

## What's Modelable

### Strong candidates:
- **State clustering** from `cancer_by_area` — Real structure exists in the incidence vs mortality scatter and race breakdowns. K-Means on state feature vectors (avg rates per cancer type, M/I ratio, racial disparity index, trend slopes) is feasible and valuable.
- **State-level trend extrapolation** — 18 years of data per (state, site) from `cancer_by_area`. Log-linear or ARIMA(low order) for the top 5-8 cancer sites in all 51 states.
- **National-level forecasting** — `us_cancer` has 25 points for "All sites" with "All persons"/"All races", enough for Prophet or ARIMA.

### Marginal:
- **Per-site forecasting at state level with Prophet/ARIMA** — 18 points is technically enough but cross-validation will be noisy. Worth trying for the top ~5 cancer sites in larger states, but don't expect tight prediction intervals.

### Not viable:
- **Brain cancer standalone modeling** — Too much suppression (54% null rates).
- **Complex ML forecasting** (LSTMs, gradient boosting on temporal features) — Not enough temporal depth.
- **Age-based forecasting** from `cancer_by_age` — Has no geography dimension, 19 age groups but descriptive only, no natural forecasting target.

---

## Datasets to Use Going Forward

| Dataset | Use For |
|---------|---------|
| `cancer_by_area` (state-level only) | State clustering, state-level trend forecasting, SimulationEngine base rates |
| `us_cancer` | National-level incidence forecasting |
| `cancer_by_site` | National incidence vs mortality analysis, cancer site comparisons |
| `cancer_by_age` | Descriptive context only (age distributions) |
| `brain_cancer` | Skip — too much suppression |
