# OncoGrid AI
## Population Health Management Intelligence System

**Team**: Defibrillating Databricks
**Hackathon**: Persistent Systems Innovation Lab 2025-2026
**Date**: April 2026

---

## What We Built

OncoGrid AI is a dual-AI population health system that answers two questions hospital systems can't currently answer together:

> **"How many cancer cases should we budget for over the next 5 years?"** — the macro question
> **"Which patients are we most likely to miss?"** — the micro question

These have always lived in separate silos. OncoGrid joins them.

The system combines a **macro-level forecasting model** (Auto-ARIMA / Prophet / Log-Linear projecting 5-year state-level incidence rates) with a **micro-level classification model** (PyCaret GBC flagging which specific demographic cohorts — State × Race × Gender × Cancer Site — have dangerously high Mortality-to-Incidence ratios). A LEFT JOIN ties them together into an Intelligence View, and a LangGraph agent reasons over it to produce specific, evidence-backed resource deployment recommendations.

A **full-stack web application** (OncoGrid AI App) surfaces all of this through an interactive map, cohort drill-down, resource planner, and forecast chart — built on FastAPI + React 18 + TypeScript + deck.gl.

---

## The Business Problem

A hospital in Tennessee knows cancer rates are rising broadly. What it does not know:
- Black women in that state face an M/I ratio 40% above the state average
- Lung cancer incidence is forecast to grow 15% over the next 5 years
- That combination — HIGH demographic gap + HIGH forecast volume — is where one additional screening unit saves the most lives

Without OncoGrid, resources go to high-volume areas regardless of who is actually being underserved. Preventable deaths occur.

---

## Financial ROI Simulation (Hackathon Evaluation)

To quantify ecosystem-wide ROI for a **300-machine rollout**, we built a synthetic evaluation notebook that simulates two allocation strategies across **2,000 census tracts**:

- **Baseline (Volume-only)**: \(w_{vol}=1.0,\; w_{disp}=0.0,\; w_{dist}=0.0\)
- **OncoGrid (Balanced)**: \(w_{vol}=0.33,\; w_{disp}=0.33,\; w_{dist}=0.34\)

Notebook: [`notebooks/metrics/oncogrid_financial_roi_simulation.ipynb`](notebooks/metrics/oncogrid_financial_roi_simulation.ipynb)

### Targeting rule + early detection assumption

An “Early Detection” is counted when a machine is placed in a tract that is both:
- **High vulnerability**: `RPL_THEMES > 0.7`
- **High risk**: `high_risk_probability > 0.7`

Assume **15 early detections per machine per year** for machines placed in these targeted tracts.

### Results snapshot (synthetic run, 5 years)

OncoGrid selection outcomes:
- **Targeted machines**: **38 / 300 (12.7%)**
- **Early detections (5y)**: **2,850**
- **Total ecosystem value (5y)**: **$456.0M**
  - Payer savings: **$356.25M** (@ $125k per detection)
  - Hospital VBC revenue: **$28.50M** (@ $10k per detection)
  - Patient wealth preserved: **$71.25M** (@ $25k per detection)

Relative impact (OncoGrid vs Baseline, same assumptions):
- **Early detections uplift**: **+192.3%**
- **Total ecosystem value uplift**: **+192.3%**

“Dollars-optional” normalization:
- **Ecosystem value / machine / year**: **$304k**
- **Ecosystem value / 100k covered population**: **$16.80M**

Persistent Systems revenue scenarios (used only for the ROI denominator):
- **Lean (prompt-aligned)**: $1.5M implementation (Y1) + $300k/year managed services → **ROI multiple: 152.0x**
- **Enterprise (conservative)**: $2.5M implementation (Y1) + $600k/year managed services → **ROI multiple: 82.9x**

> Note: This notebook uses **synthetic tract data** to validate the economic narrative and sensitivity to weighting choices. The uplift metrics are intended to be robust even if absolute cost assumptions change.

---

## Test Strategy (Output Quality + System Reliability)

We added a dedicated testing layer for the **final system output** (API outputs + agent-facing governed data surface), with both deterministic checks and scenario-based evaluation:

- **Output evaluation notebook**: [`notebooks/testing/oncogrid_output_evaluation.ipynb`](notebooks/testing/oncogrid_output_evaluation.ipynb)
  - Uses a small **golden set** of representative `(state, cancer_site)` cases.
  - Validates `oncogrid_query_view` output structure and ranges (`high_risk_probability` in `[0,1]`, required columns present, non-empty result sets).
  - Optionally validates the UC function (`query_intelligence_view`) JSON contract when available.

- **API/data contract notebook**: [`notebooks/testing/oncogrid_api_contract_tests.ipynb`](notebooks/testing/oncogrid_api_contract_tests.ipynb)
  - Enforces schema/invariant checks on:
    - `oncogrid_query_view`
    - `oncogrid_allocation_view`
    - `intelligence_view`
  - Optional FastAPI endpoint contract checks (when backend is running locally).

- **Scenario regression checks (metrics reuse)**:
  - We reuse operational/financial assumptions from:
    - [`notebooks/metrics/oncogrid_financial_roi_simulation.ipynb`](notebooks/metrics/oncogrid_financial_roi_simulation.ipynb)
    - [`notebooks/metrics/oncogrid_operational_impact_simulation.ipynb`](notebooks/metrics/oncogrid_operational_impact_simulation.ipynb)
  - Key baseline-vs-balanced expected deltas used as guardrails:
    - Targeted tracts/machines uplift: **~192.3%**
    - Early detections uplift (5y): **~192.3%**
    - Mean SVI uplift (selected tracts): **~36.6%**

### Acceptance Criteria (Demo-Ready)

- All deterministic contract tests pass with zero schema/value-range violations.
- Golden-set output checks return non-empty, filter-correct results.
- Scenario notebooks still preserve directionality and magnitude of uplift (no regression to volume-only behavior).
- Optional agent function checks (if endpoint/function enabled) return parseable and grounded payloads.

---

## Monitoring (Cost + Performance)

We added an operational monitoring notebook dashboard:

- [`notebooks/monitoring/oncogrid_cost_perf_dashboard.ipynb`](notebooks/monitoring/oncogrid_cost_perf_dashboard.ipynb)

It tracks:

- **Cost / Billing**
  - Daily estimated cost trend from `system.billing.usage`
  - Top cost drivers by SKU (last 30 days)

- **Performance**
  - SQL warehouse query volume + latency trend (`avg` and `p95`)
  - Optional MLflow/trace latency section (enabled only when trace tables are wired)

The notebook is designed as a direct operational dashboard and can also feed Lakeview/SQL alerts.

---

## OncoGrid AI Agent (Decision Support Layer)

The agent is the presentation-ready bridge between the dashboard and a real health-system planning workflow. The map, cohort table, forecast chart, and allocation simulator show the evidence; the agent turns that evidence into a defensible action memo a planner can use in a budget meeting.

**Core user question**

> "We have limited screening capacity. Where should we deploy it first, which patients are most likely to be missed, and what policy-backed actions should come with that deployment?"

### What the Agent Does

The current agent is a **dual-evidence healthcare planning assistant** built with Mosaic AI Agent Framework, LangGraph, Databricks Foundation Model APIs, Unity Catalog functions, and Databricks Vector Search.

It grounds every recommendation in two evidence streams:

1. **OncoGrid quantitative evidence** from `query_intelligence_view`
   - state, cancer site, race, gender
   - `high_risk_probability`
   - forecasted incidence rate
   - `oncogrid_priority`

2. **Policy evidence** from CDC policy retrieval
   - preferred path: `policy_vector_search` over `cdc_policy_chunks_vs_index`
   - fallback path: `query_cdc_policy_chunks`
   - returns policy IDs, titles, URLs, and text snippets for citation

The agent is intentionally not "just a chatbot." It is a governed Databricks model registered as `defibrillating_databricks.cancer_models.oncogrid_agent`, with tool access controlled through Unity Catalog and Vector Search.

### Why It Helps Planners

| Planner pain point | Agent behavior | Why it matters |
|---|---|---|
| Data is spread across maps, cohort tables, forecasts, and policy docs | Pulls model scores, forecast burden, and policy guidance into one answer | Reduces time from analysis to action |
| High-volume regions can hide underserved cohorts | Separates volume-only need from demographic-gap need | Prevents resource plans that optimize only for total case count |
| Recommendations must be defensible to executives and grant reviewers | Includes data values, cohort labels, and policy citations | Builds trust and supports funding decisions |
| Users need next steps, not just risk scores | Produces operational actions: where to deploy, who to target, what to monitor | Makes the model useful inside a real workflow |

### Demo Prompt

> "We have one mobile screening unit to deploy in Tennessee next quarter. For lung cancer, which cohort should we prioritize first, why, and what policy-backed actions should we attach to the rollout?"

### High-Impact Agent Improvements

These are realistic next steps that would make the agent stronger without changing the core architecture:

| Improvement | What to add | Why judges should care |
|---|---|---|
| Full CDC/state policy corpus | Replace starter policy rows with chunked CDC, NCCCP, USPSTF, and state cancer-plan documents | Makes recommendations more authoritative and citation-rich |
| Agent answer evaluation | Build a 20-50 question golden set and score groundedness, citation correctness, and actionability with MLflow GenAI evaluation | Shows reliability beyond a single demo |
| Scenario tool | Add a UC function that calls the allocation simulator weights (`w_vol`, `w_disp`, `w_dist`) and returns top deployment sites | Lets users ask "what if we prioritize equity over volume?" in natural language |
Human|  approval workflow | Store recommended actions, reviewer notes, and final decision in Lakebase or Delta | Turns the agent from Q&A into an auditable decision-support workflow |
| Citation strictness | Require every recommendation line to include at least one data field and one policy source, or explicitly say evidence is insufficient | Reduces hallucination risk and improves stakeholder trust |

---

## Security & Governance (PII Masking Demo)

To showcase governed security controls, we added a masking demo notebook:

- [`notebooks/security/oncogrid_pii_column_masking_demo.ipynb`](notebooks/security/oncogrid_pii_column_masking_demo.ipynb)

It demonstrates:

- **Masking over existing project table**
  - `defibrillating_databricks.cancer_data.screening_facilities.npi` masked through a governed function/view layer.

- **Masking over demo-only synthetic PII**
  - `synthetic_patients_security_demo` table with fields like `full_name`, `dob`, `zip_code`, `insurance_id`.
  - Paired masked view (`synthetic_patients_security_demo_masked`) for restricted consumers.

- **Role-aware behavior**
  - Privileged group members see clear values.
  - Non-privileged users see masked values (`***MASKED***xx` pattern).

This keeps the project aligned with Unity Catalog governance while transparently demonstrating column-level data protection patterns.

## Architecture

```
CDC Cancer Data (1M+ rows, 1999–2016)
        │
        ▼
[ Lakeflow SDP ]  01_sdp_data_prep.py
  @dp.materialized_view · Serverless · Liquid Clustering
  → demographic_risk_profiles_raw (11,254 cohort rows)
        │
        ├─────────────────────────────────────────────┐
        ▼                                             ▼
[ Micro ML ]                              [ Macro ML — notebooks/ml ]
  PyCaret GBC                               Auto-ARIMA / Prophet / Log-Linear
  AUC 0.9781 · Recall 0.8553                train_forecasting_models.ipynb
  → demographic_risk_profiles_scored         → state_forecasts
    2,804 high-risk cohorts (24.9%)           79,257 rows (history + 5-yr forecast)
        │                                             │
        └──────────────── LEFT JOIN ──────────────────┘
                                │
                      [ Intelligence View ]
                      intelligence_view (Delta, 11,254 rows)
                      oncogrid_query_view (SQL VIEW)
                      oncogrid_priority column:
                        HIGH_PRIORITY     559 cohorts — high volume + high risk
                        DEMOGRAPHIC_GAP   2,245 cohorts — high risk, lower volume
                        VOLUME_ONLY       2,231 cohorts — high volume, model not flagged
                        STANDARD          6,219 cohorts — neither signal
                                │
              ┌─────────────────┼──────────────────────┐
              ▼                 ▼                       ▼
  [ Spatial Allocation ]  [ OncoGrid AI App ]  [ OncoGrid AI Agent ]
  05c_svi_npi_ingest      FastAPI + React 18   LangGraph · Llama 3.3 70B
  05b_spatial_allocation  TypeScript + deck.gl UC funcs + Vector Search
  H3 indexing (res 4)     5 views: Map,        → cancer_models.oncogrid_agent
  screening_facilities    Cohorts, Planner,
    (CMS NPI Registry,    Simulator, Forecast
    265 real providers,
    Census-geocoded)
  svi_tracts (CDC SVI 22)
    83,342 census tracts
    RPL_THEMES 0–1
  candidate_allocation_
    sites (Delta, 48 rows)
  oncogrid_allocation_
    view (SQL VIEW)

Government Data Sources:
  CDC WONDER (raw):       cancer_types_grouped_by_area (1M+ rows, 1999–2016)
  CMS NPI Registry API:   https://npiregistry.cms.hhs.gov/api/?version=2.1
  Taxonomy codes:         207RX0202X (Radiation Oncology)
                          207RN0300X (Hematology & Oncology)
  Census Geocoder:        https://geocoding.geo.census.gov/geocoder/ (no API key)
  CDC SVI 2022:           https://svi.cdc.gov/Documents/Data/2022/csv/SVI_2022_US.csv
                          83,342 census tracts, RPL_THEMES 0–1 composite score
```

---

## Full Databricks Pipeline (Lakehouse)

This project follows a **unified lakehouse** pattern: governed data and transformations stay in **Unity Catalog** on **Delta Lake**, with batch ML writing back to Delta and analytics served via SQL and the app.

- **Lakehouse / Unity Catalog**: One metastore for raw CDC tables, curated facts, forecast outputs, scored cohorts, and the intelligence table.
- **Ingest / land**: `cancer_types_grouped_by_area` (1,048,575 rows) as a UC-managed Delta table.
- **Curate (Spark on Delta)**: [`notebooks/delta_tables/create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) materializes `states_incidence_mortality`, `feature_matrix_by_state`, and `forecast_inputs`.
- **Transform in place**: **Lakeflow Spark Declarative Pipelines (SDP)** refresh `demographic_risk_profiles_raw` (`01_sdp_data_prep.py`). PySpark in [`04_intelligence_view.py`](notebooks/final_pipeline/04_intelligence_view.py) joins scored cohorts to macro forecast aggregates.
- **MLflow**: Experiments include **`/Shared/cancer-forecasting`** (time series), **`/Shared/cancer-clustering`**, **`/Shared/micro_risk_classification`** (production PyCaret); **MLflow Model Registry (Unity Catalog)** holds `micro_risk_classifier`, `state_clustering`, `oncogrid_agent`.
- **Mosaic AI**: **Mosaic AI Agent Framework** — `ResponsesAgent` (MLflow 3) with **UC function** tools, **Databricks Vector Search** policy retrieval, and **Databricks Foundation Model APIs** (`databricks-meta-llama-3-3-70b-instruct`) for `cancer_models.oncogrid_agent`, orchestrated with LangGraph.
- **Serverless compute**: SDP and notebooks run on **serverless** (no persistent cluster management).
- **Consumption**: **Databricks SQL** warehouse (DBAPI2/OAuth from FastAPI), Delta tables and SQL views, plus the agent for natural-language Q&A over governed data.

```mermaid
flowchart TB
  rawUc[cancer_types_grouped_by_area]
  curateNb[create_delta_tables.ipynb]
  curated[curated_Delta_tables]
  forecastNb[train_forecasting_models.ipynb]
  forecastsOut[state_forecasts]
  clusterNb[train_clustering_models.ipynb]
  exploreNb[train_classification_model.ipynb]
  sdp01[01_sdp_data_prep_MV]
  pycaret0203[02_03_PyCaret]
  scored[demographic_risk_profiles_scored]
  intel04[04_intelligence_view]
  corr04b[04b_correlation_analysis]
  views[oncogrid_query_view]
  spatial05c[05c_svi_npi_ingest]
  spatial05b[05b_spatial_allocation]
  allocView[oncogrid_allocation_view]
  policyChunks[cdc_policy_chunks_Vector_Search]
  agent05[05_oncogrid_agent]
  consumers[SQL_Warehouse_FastAPI]

  rawUc --> curateNb
  curateNb --> curated
  curated --> forecastNb
  forecastNb --> forecastsOut
  curated --> clusterNb
  curated --> exploreNb
  rawUc --> sdp01
  sdp01 --> pycaret0203
  pycaret0203 --> scored
  forecastsOut --> intel04
  scored --> intel04
  intel04 --> corr04b
  corr04b --> views
  views --> spatial05c
  views --> consumers
  views --> agent05
  policyChunks --> agent05
  spatial05c --> spatial05b
  spatial05b --> allocView
  agent05 --> consumers
  allocView --> consumers
```

---

## Pipeline Steps — End to End

### Step 0 · Raw Data Ingest

**Source**: CDC WONDER cancer incidence and mortality data (1999–2016), loaded as `cancer_types_grouped_by_area` (1,048,575 rows). The table mixes geographic scales (states, census divisions, metro areas, national aggregates) in one column (`Census_Division_Name`) — all downstream steps filter to US state rows only.

**Key data quality issues discovered in EDA**:
- `"+"` suppression marker for small counts — filtered during SDP prep
- Brain cancer has 54% null mortality rates — excluded from modelling
- 18 years max per time series — rules out LSTM/deep learning

---

### Step 01 · SDP — `demographic_risk_profiles_raw`

**Notebook**: [`notebooks/final_pipeline/01_sdp_data_prep.py`](notebooks/final_pipeline/01_sdp_data_prep.py)  
**Compute**: Lakeflow Spark Declarative Pipeline, Serverless  
**Output**: `demographic_risk_profiles_raw` — 11,254 rows

The SDP materialized view (`@dp.materialized_view`) transforms the raw CDC table into per-cohort risk profiles at the grain of **State × Cancer Site × Race × Gender**. Key steps:

1. **Filter** to US state rows (`Census_Division_Name IN (50 states)`)
2. **Pivot** `Cancer_Event_Type` from long to wide — one row per cohort with separate `incidence_rate` and `mortality_rate` columns (averaged across years)
3. **Compute M/I ratio**:

\[
\text{mortality\_to\_incidence\_ratio} = \frac{\text{mortality\_rate}}{\text{incidence\_rate}}
\]

4. **Rank** all cohorts globally using `percent_rank()` over M/I ratio (ascending, nulls last)
5. **Flag top 25%** (`percent_rank ≥ 0.75`) as `is_high_risk_gap = 1`

The 25% threshold uses a window function and adapts automatically when new data arrives — no hardcoded number.

Data quality decorators `@dp.expect_or_drop` silently drop rows with null `incidence_rate` or `mortality_rate`. Liquid Clustering on `[state, cancer_site]` aligns with JOIN keys in Step 04.

---

### Step 02–03 · PyCaret GBC — `demographic_risk_profiles_scored`

**Notebooks**: [`02_pycaret_experimentation.ipynb`](notebooks/final_pipeline/02_pycaret_experimentation.ipynb), [`03_pycaret_production.ipynb`](notebooks/final_pipeline/03_pycaret_production.ipynb)  
**Compute**: Serverless  
**Output**: `demographic_risk_profiles_scored` — 11,254 rows

PyCaret `compare_models()` benchmarks 13+ classifiers. **GradientBoostingClassifier** won:

| Metric | Value |
|---|---|
| AUC | 0.9781 |
| Recall | 0.8553 |
| F1 | 0.8691 |
| Cohorts flagged `predicted_high_risk = 1` | **2,804 (24.9%)** |

**Features**: `state`, `cancer_site`, `race`, `gender` (all categorical — PyCaret handles OHE internally)  
**Target**: `is_high_risk_gap` — top 25% of M/I ratio from Step 01

Key MLflow workaround: PyCaret's internal logger calls `.copy()` on Databricks' `ThreadLocalVariable` `_active_run_stack`, crashing on Serverless. Fix: `log_experiment=False` + manual `mlflow.start_run()` wrapping batch prediction.

The model writes `high_risk_probability` (continuous) and `predicted_high_risk` (binary) per cohort. **Inference is batch, not real-time** — scores are pre-computed once and read at query time with zero latency.

---

### Forecasting Track · `state_forecasts`

**Notebook**: [`notebooks/ml/train_forecasting_models.ipynb`](notebooks/ml/train_forecasting_models.ipynb)  
**Input**: `forecast_inputs` — one time series per `(state, cancer_site, gender)`  
**Output**: `state_forecasts` — **79,257 rows** (history + 5-year forecast)

Three models compete per series under expanding-window cross-validation; the lowest-MAE model wins:

| Model | Forecast rows |
|---|---|
| Auto-ARIMA (pmdarima) | 6,690 |
| Prophet | 6,055 |
| Log-Linear (sklearn) | 3,955 |

Output columns: `age_adjusted_rate` (per 100,000), `rate_lower`, `rate_upper` (95% CI), `is_forecast` (bool), `best_model`, `mae`, `year`.

**Why not per-race forecasts**: Only the `All Races` + `Male and Female` aggregate has enough observations (max 18 years) for stable time-series models. Per-race series are too short.

---

### Step 04 · Intelligence View — LEFT JOIN

**Notebook**: [`notebooks/final_pipeline/04_intelligence_view.py`](notebooks/final_pipeline/04_intelligence_view.py)  
**Output**: `intelligence_view` (Delta, 11,254 rows) + `oncogrid_query_view` (SQL VIEW)

Macro aggregation from `state_forecasts`:

```python
future_forecasts.filter(is_forecast == True AND gender == "Male and Female")
  .groupBy("state", "cancer_site")
  .agg(
    mean("age_adjusted_rate") → avg_forecasted_incidence_rate,
    min("age_adjusted_rate")  → min_forecasted_incidence_rate,
    max("age_adjusted_rate")  → max_forecasted_incidence_rate,
    max("year")               → max_forecast_year,
    first("best_model")       → forecast_model,
    mean("mae")               → forecast_mae,
  )
```

Then LEFT JOIN onto `demographic_risk_profiles_scored` on `[state, cancer_site]`. Every demographic cohort appears even if no forecast anchor exists (those get `NO_FORECAST`).

**Priority labeling**:

```
HIGH_PRIORITY   = predicted_high_risk == 1  AND  avg_forecasted_incidence_rate >= 400
DEMOGRAPHIC_GAP = predicted_high_risk == 1  (lower volume)
VOLUME_ONLY     = avg_forecasted_incidence_rate >= 400  (no GBC flag)
STANDARD        = neither
```

**Live priority distribution** (current data):

| Priority | Cohorts |
|---|---|
| STANDARD | 6,219 |
| DEMOGRAPHIC_GAP | 2,245 |
| VOLUME_ONLY | 2,231 |
| HIGH_PRIORITY | 559 |

`oncogrid_query_view` is a thin SQL VIEW on top of the Delta table. The agent and app query this view — swapping in hospital upload data later requires only redefining the VIEW, not changing agent or app code.

---

### Step 05c · Government Data Ingest — `screening_facilities` + `svi_tracts`

**Notebook**: [`notebooks/final_pipeline/05c_svi_npi_ingest.py`](notebooks/final_pipeline/05c_svi_npi_ingest.py)

Two real government data sources ingested to Unity Catalog:

**`screening_facilities`** (265 rows)
- Source: [CMS NPI Registry API v2.1](https://npiregistry.cms.hhs.gov/api/?version=2.1)
- Taxonomy codes: `207RX0202X` (Radiation Oncology), `207RN0300X` (Hematology & Oncology)
- Coordinates: batch-geocoded via [US Census Geocoder](https://geocoding.geo.census.gov/geocoder/) (no API key required); state centroid fallback for unmatched addresses
- Columns: `facility_name`, `state`, `longitude`, `latitude`, `npi`, `taxonomy_code`, `h3_index` (H3 res 4), `facility_id`

**`svi_tracts`** (83,342 rows)
- Source: [CDC ATSDR Social Vulnerability Index 2022](https://svi.cdc.gov/Documents/Data/2022/csv/SVI_2022_US.csv)
- Every US census tract with `RPL_THEMES ≥ 0` (composite vulnerability percentile rank, 0 = least vulnerable, 1 = most)
- `RPL_THEMES = −999` (suppressed / population < 50) excluded
- Columns: `fips`, `latitude`, `longitude`, `rpl_themes`, `total_pop`, `state`, `st_abbr`, `county`, `location`
- **Data quality note**: Connecticut has 873 rows with `latitude = NULL` — these are filtered in `simulations.py` before the Haversine matrix is built

---

### Step 05b · Spatial Allocation — `oncogrid_allocation_view`

**Notebook**: [`notebooks/final_pipeline/05b_spatial_allocation.py`](notebooks/final_pipeline/05b_spatial_allocation.py)  
**Output**: `candidate_allocation_sites` (Delta, 48 rows) + `oncogrid_allocation_view` (SQL VIEW)

For each of the 48 states present in `oncogrid_query_view`:

1. H3-index the state centroid at resolution 4 (each hex ≈ 1,770 km²)
2. Compute Haversine great-circle distance to every facility in `screening_facilities`; take the minimum → `nearest_facility_dist_km`
3. Aggregate signals from `oncogrid_query_view` (All Races / Male and Female filter):

\[
Z_{\text{vol,raw}} = \text{AVG}(\text{avg\_forecasted\_incidence\_rate}) \text{ per state}
\]

\[
Z_{\text{disp,raw}} = \text{AVG}(\text{high\_risk\_probability}) \text{ per state}
\]

Raw Z values are stored un-normalized; the backend normalizes at request time so weight changes don't require rerunning the pipeline.

**Why Haversine instead of H3 grid distance**: `h3_distance()` is undefined across H3 pentagon boundaries, which occur for Alaska and Hawaii. Haversine great-circle km works for all states.

---

## Allocation Simulator — Full Math

The `POST /simulations/allocate` endpoint implements a **two-level spatial optimization**:

### Level 1 — State Machine Budget (how many machines each state gets)

Uses the **same epidemiological formula** as the Resource Planner:

\[
\text{machines\_needed}_{s} = \sum_{\text{cancer sites}} \left\lceil \frac{\text{avg\_forecasted\_incidence\_rate}}{100{,}000} \times \text{population}_{s} \div 3{,}000 \right\rceil
\]

Summed across all cancer sites for `race = 'All Races'`, `gender = 'Male and Female'` (the aggregate forecasted series).

Machine counts are then scaled to the user's total fleet using **Hamilton (largest-remainder) rounding** so the column sums exactly to `total_machines`:

\[
\text{floor\_alloc}_{s} = \left\lfloor \frac{\text{machines\_needed}_{s}}{\sum_j \text{machines\_needed}_{j}} \times M \right\rfloor
\]

Remaining machines (up to `M - Σ floor_alloc`) are assigned one each to the states with the largest fractional remainders.

### Level 2 — Within-State Tract Placement (where in each state machines go)

For each selected state, the top `per_state = max(200, 3×total_machines ÷ n_states)` census tracts are queried from `svi_tracts` ordered by `RPL_THEMES DESC`. Tracts with `NULL` lat/lon (873 in Connecticut) are dropped.

**Vectorized Haversine** (NumPy, no loops):

\[
d_{ij} = 2R \arcsin\!\left(\sqrt{\sin^2\!\tfrac{\phi_j - \phi_i}{2} + \cos\phi_i \cos\phi_j \sin^2\!\tfrac{\lambda_j - \lambda_i}{2}}\right)
\]

where \(R = 6{,}371\) km, \((\phi_i, \lambda_i)\) = tract centroid, \((\phi_j, \lambda_j)\) = facility. Result matrix is shape `(N_tracts, 265)`; `min(axis=1)` gives the nearest-facility distance for each tract.

**Normalization** (min-max, using `nanmin`/`nanmax` for robustness):

\[
Z_{\text{dist,tract}} = \frac{d_{\text{nearest}} - d_{\min}}{d_{\max} - d_{\min}}
\]

**Tract scoring formula**:

\[
\text{tract\_score} = W_{\text{vol}} \cdot Z_{\text{vol,state}} + W_{\text{disp}} \cdot \text{RPL\_THEMES} + W_{\text{dist}} \cdot Z_{\text{dist,tract}}
\]

| Component | Source | Signal |
|---|---|---|
| \(Z_{\text{vol,state}}\) | Min-max normalized `z_vol_raw` from `oncogrid_allocation_view` | Macro forecast cancer burden of the state |
| `RPL_THEMES` | CDC SVI 2022 tract-level composite (0–1, higher = more vulnerable) | Social vulnerability of the specific census tract — **replaces** the state-level GBC average as the within-state disparity signal |
| \(Z_{\text{dist,tract}}\) | Haversine km to nearest NPI oncology facility, normalized | Geographic isolation from existing care |
| \(W_{\text{vol}}, W_{\text{disp}}, W_{\text{dist}}\) | User-supplied sliders (0–1 each; independent, not forced to sum to 1) | Planner priorities |

**Greedy spatial deduplication** (25 km minimum separation):

Tracts are sorted by `tract_score` descending. Each candidate is accepted only if it is ≥ 25 km from every already-selected tract (Haversine). This prevents a single dense metro (e.g., multiple adjacent Bronx tracts) from consuming the entire state budget. If fewer than `n_machines` spread-out candidates survive, the algorithm fills from the remaining unselected tracts (no state is ever under-allocated).

Default run: 48 states, 300 machines → **296 sites** returned (some states receive 1–2 machines; Connecticut tracts with NULL coords are excluded from placement).

---

## Capacity Planning — Forecast Rates to Patients to Machines

This is **already implemented** in the live app, not a roadmap item.

### Step-by-step math (Resource Planner + State Budget):

**1. Rate from view** (`04_intelligence_view.py`):

`future state_forecasts rows` → `groupBy(state, cancer_site)` → `mean(age_adjusted_rate)` → `avg_forecasted_incidence_rate`

**2. Population** (`overview.py`): `MAX(population)` from `states_incidence_mortality` where `race = 'All Races'` AND `gender = 'Male and Female'`

**3. Projected patients**:

\[
\text{projected\_patients} = \text{ROUND}\!\left(\frac{\text{avg\_forecasted\_incidence\_rate}}{100{,}000} \times \text{population}\right)
\]

**4. Machines needed** (3,000 is hard-coded in SQL, not a configurable constant today):

\[
\text{machines\_needed} = \left\lceil \frac{\text{avg\_forecasted\_incidence\_rate}}{100{,}000} \times \frac{\text{population}}{3{,}000} \right\rceil
\]

Note: the ceiling applies to the continuous product `(rate/100k × pop/3000)`, not `CEIL(ROUND(rate/100k × pop) / 3000)` — they can differ by at most one machine at boundaries.

Only `race = 'All Races'` / `gender = 'Male and Female'` rows feed these KPIs (aligned with the macro forecast grain). PyCaret scores do not enter this formula; they drive `predicted_high_risk` / `oncogrid_priority` separately.

---

## ML Notebooks (`notebooks/ml/`)

### Forecasting — `train_forecasting_models.ipynb`

- **Input**: `forecast_inputs` — one series per `(state, cancer_site, gender)`, max 18 years (1999–2016)
- **Models**: Auto-ARIMA (pmdarima), Prophet (yearly/weekly seasonality disabled), Log-Linear regression (sklearn). All three train on every valid series; best by lowest MAE under expanding-window CV wins. Log-linear is the fallback if ARIMA/Prophet error out.
- **Output**: `state_forecasts` — 79,257 rows, 5-year horizon. Columns include `is_forecast`, `best_model`, `mae`, `age_adjusted_rate`, `rate_lower`, `rate_upper`.
- **MLflow**: Experiment `/Shared/cancer-forecasting`

### Clustering — `train_clustering_models.ipynb`

K-Means on `feature_matrix_by_state` (50 rows) with `StandardScaler`, elbow + silhouette method, PCA visualization. Output: `state_cluster_assignments`. MLflow: `/Shared/cancer-clustering`.

### State-level Classification (exploratory) — `train_classification_model.ipynb`

PyCaret `compare_models()` at state grain (50-row feature matrix). Target: top 25% of state-level M/I resource-gap proxy. **Not** the production cohort model — this is an exploratory validation that the pattern holds at the state level too.

---

## Pipeline Status

| Step | Notebook | Output | Status |
|---|---|---|---|
| EDA | [`notebooks/EDA/EDA.ipynb`](notebooks/EDA/EDA.ipynb) | Hypothesis-driven feature and modelling choices | ✓ Reference |
| Delta curation | [`notebooks/delta_tables/create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) | `states_incidence_mortality`, `feature_matrix_by_state`, `forecast_inputs` | ✓ Done |
| Forecasting | [`notebooks/ml/train_forecasting_models.ipynb`](notebooks/ml/train_forecasting_models.ipynb) | `state_forecasts` (79,257 rows) | ✓ Done |
| Clustering | [`notebooks/ml/train_clustering_models.ipynb`](notebooks/ml/train_clustering_models.ipynb) | `state_cluster_assignments`, MLflow metrics | ✓ Done |
| State classifier (explore) | [`notebooks/ml/train_classification_model.ipynb`](notebooks/ml/train_classification_model.ipynb) | `/Shared/automl_cancer_resource_gap` leaderboard | ✓ Exploratory |
| 01 | [`notebooks/final_pipeline/01_sdp_data_prep.py`](notebooks/final_pipeline/01_sdp_data_prep.py) | `demographic_risk_profiles_raw` — 11,254 rows | ✓ Done |
| 02 | [`notebooks/final_pipeline/02_pycaret_experimentation.ipynb`](notebooks/final_pipeline/02_pycaret_experimentation.ipynb) | MLflow leaderboard — GBC won (AUC 0.9781) | ✓ Done |
| 03 | [`notebooks/final_pipeline/03_pycaret_production.ipynb`](notebooks/final_pipeline/03_pycaret_production.ipynb) | `demographic_risk_profiles_scored`, `cancer_models.micro_risk_classifier` v1 | ✓ Done — Mar 26 2026 |
| 04 | [`notebooks/final_pipeline/04_intelligence_view.py`](notebooks/final_pipeline/04_intelligence_view.py) | `intelligence_view` (11,254 rows), `oncogrid_query_view` | ✓ Done |
| 04b | [`notebooks/final_pipeline/04b_correlation_analysis.py`](notebooks/final_pipeline/04b_correlation_analysis.py) | `correlation_metrics` (Pearson + Spearman) | ✓ Done |
| 05 | [`notebooks/final_pipeline/05_oncogrid_agent.ipynb`](notebooks/final_pipeline/05_oncogrid_agent.ipynb) | `query_intelligence_view`, `query_cdc_policy_chunks`, `cdc_policy_chunks`, `cdc_policy_chunks_vs_index`, `cancer_models.oncogrid_agent` | ✓ Built; serving deployment optional |
| 05c | [`notebooks/final_pipeline/05c_svi_npi_ingest.py`](notebooks/final_pipeline/05c_svi_npi_ingest.py) | `screening_facilities` (265 NPI providers), `svi_tracts` (83,342 tracts) | ✓ Done |
| 05b | [`notebooks/final_pipeline/05b_spatial_allocation.py`](notebooks/final_pipeline/05b_spatial_allocation.py) | `candidate_allocation_sites` (48 states), `oncogrid_allocation_view` | ✓ Done |
| App | [`app/`](app/) | OncoGrid AI web app — FastAPI + React + deck.gl | ✓ Done |

---

## Model Results

**GradientBoostingClassifier** — winner of PyCaret `compare_models()` across 13 classifiers

| Metric | Value |
|---|---|
| AUC | 0.9781 |
| Recall | 0.8553 |
| F1 | 0.8691 |
| Cohorts scored | 11,254 |
| Flagged `predicted_high_risk = 1` | 2,804 (24.9%) |

Features: `state`, `cancer_site`, `race`, `gender` (all categorical — PyCaret handles encoding automatically)  
Target: `is_high_risk_gap` — top 25% of M/I ratio across all valid demographic cohorts

---

## OncoGrid AI App (`app/`)

A full-stack operational intelligence dashboard that surfaces both model layers to health planners. Runs locally against the live Databricks SQL warehouse via OAuth. The backend is a single-instance FastAPI server using a persistent DBAPI2 connection to the SQL warehouse (`databricks-sql-connector`).

### Stack
- **Backend**: FastAPI (Python 3.12), `databricks-sql-connector` with OAuth, `uv` for dependency management. Port 8003.
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS, deck.gl 9.2 + MapLibre GL (no API key), Recharts. Port 5176.
- **Proxy**: Vite dev server proxies `/api` and `/forecasting` to `http://localhost:8003`. The `/simulations` endpoints use a hardcoded `BASE = 'http://localhost:8003'` with CORS `allow_origins=["*"]`.

### API Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/states` | All distinct states in `oncogrid_query_view` |
| `GET /api/overview?state={state}` | Per-cancer-site rows + KPI totals (machines, patients, priority counts). `state=all` returns map summary across all 48 states. |
| `GET /api/cohorts?state={state}&cancer_site={site}` | All demographic cohort rows for a state + cancer site, with GBC scores |
| `GET /forecasting/filters` | Filter values for forecast dropdowns |
| `GET /forecasting/series` | Historical + forecast time series with confidence intervals from `state_forecasts` |
| `GET /forecasting/compare` | Side-by-side forecast comparison for multiple states |
| `GET /geo-info/overview` | K-Means cluster summaries from `state_cluster_assignments` |
| `GET /geo-info/assignments` | All state → cluster assignments + feature vectors |
| `GET /geo-info/assignments/{state}` | Single-state cluster assignment |
| `POST /simulations/allocate` | What-If spatial optimizer. Accepts `{w_vol, w_disp, w_dist, n_sites, total_machines}`. Returns up to `total_machines` `AllocatedSite` objects (CDC SVI census tract centroids) + 265 `FacilityLocation` objects. Full math: see [Allocation Simulator](#allocation-simulator--full-math). |
| `GET /simulations/facilities` | All 265 NPI-sourced oncology facility locations |
| `POST /api/agent/chat` | Sends chat messages to the served OncoGrid Mosaic AI agent endpoint and returns an evidence-backed planning response |
| `GET /health` | Liveness check |

### Views

**View 1 — Map**

Full-screen deck.gl choropleth over US state boundaries (TopoJSON from `us-atlas@3` → GeoJSON conversion client-side via `topojson-client`). States colored on a green→yellow→red gradient by **GBC model `predicted_high_risk = 1` cohort count**, normalized to the actual data range (`hpRange`). Three metric modes: Risk (high-risk cohort count), Machines (machines needed), Priority (worst `oncogrid_priority` per state). Clicking a state flies to zoom 5 / pitch 40 and opens the right panel.

The map loads with a pre-run allocation (`w_vol=0.33, w_disp=0.33, w_dist=0.34, n_sites=48, total_machines=300`) executed on mount from `App.tsx`.

Three stacked deck.gl layers:
- **`GeoJsonLayer` id `states`**: State choropleth, pickable, `onHover` shows state tooltip
- **`ScatterplotLayer` id `facilities`**: 265 blue dots at NPI oncology provider coordinates; always visible
- **`HeatmapLayer` id `allocation-heatmap`**: GPU density heatmap, color ramp transparent → yellow (#facc15) → amber (#f97316) → red (#ef4444) → dark red (#991b1b). Weight = `tract_score`. Gated on `showHeatmap && allocatedSites.length > 0 && webglReady`.
- **`ScatterplotLayer` id `allocated-machines`**: White-ring dots at census tract centroids (fill alpha 8/255, white outline). Fully pickable — hover shows city, state, machines allocated, scores, and nearest-facility km. Gated on `allocatedSites.length > 0 && webglReady` (**independent of heatmap toggle** so dots remain when heatmap is hidden).

`webglReady` is set via `useEffect(() => setWebglReady(true), [])` after the first render — required because `onWebGLInitialized` (deck.gl v8 API) does not exist in v9.

**View 2 — Cohort Drill-Down**

Triggered by clicking a cancer site in the right panel. All State × Race × Gender cohorts for that cancer site, sorted by `high_risk_probability`. Risk probability pills (red >75%, orange 50–75%, green <50%) and priority badges. Alert banner for any HIGH_PRIORITY cohort.

**View 3 — Resource Planner**

State selector + editable "Machines Available" column. Machines needed computed from macro forecast (see [Capacity planning](#capacity-planning--forecast-rates-to-patients-to-machines)). Gap = Machines Needed − Available (red for deficit, green for surplus). CSV export.

Below the gap table, the **What-If Intervention Simulator** panel:
- Three weight sliders: Volume (`w_vol`), Disparity (`w_disp`), Distance (`w_dist`) — 0–100% each, independent
- Fleet size (`total_machines`, default 300) and state scope (`n_sites`, default 48)
- Run Simulation → `POST /simulations/allocate`
- Results table: state rank, composite score, Z components, Haversine km to nearest NCI facility, `machines_allocated` integer per state

**View 4 — Forecast**

State + Cancer Site + Gender dropdowns from `/forecasting/filters`. Recharts `ComposedChart` with historical (solid blue) and forecast (dashed red) lines plus shaded 95% CI. Model badge (Prophet / Auto-ARIMA / Log-Linear) and MAE displayed.

### Key Design Decisions

**Why `predicted_high_risk = 1` for the map count, not `oncogrid_priority = 'HIGH_PRIORITY'`**

`HIGH_PRIORITY` requires both signals simultaneously. Most of the 2,804 GBC-flagged cohorts appear as `DEMOGRAPHIC_GAP` (lower raw volume). Using `oncogrid_priority` would show ~12 cohorts per state; using `predicted_high_risk = 1` correctly shows ~58 per state, matching the model's 24.9% positive rate.

**The four `oncogrid_priority` values**

| Value | Macro HIGH_VOLUME? | Micro GBC flagged? | Clinical meaning |
|---|---|---|---|
| `HIGH_PRIORITY` (559) | Yes (rate ≥ 400) | Yes | Needs resources AND is underserving a demographic group |
| `DEMOGRAPHIC_GAP` (2,245) | No | Yes | Hidden disparity — vulnerable group, lower raw volume |
| `VOLUME_ONLY` (2,231) | Yes | No | High case load, demographics not disproportionately harmed |
| `STANDARD` (6,219) | No | No | Baseline — neither signal present |

**Two signals shown simultaneously**

Map color = GBC disparity signal. Resource Planner = macro volume planning. A planner can say: *"Texas needs 400 machines (volume), AND specifically Black women with breast cancer are the most underserved group there (disparity)."* Neither model alone produces that insight.

**RPL_THEMES replaces state-level z_disp_raw for within-state placement**

The old city-based allocation used the state-level average GBC probability as the disparity signal for every city in that state. The CDC SVI `RPL_THEMES` at census-tract level is a more accurate within-state disparity signal — a tract with high social vulnerability (income, housing, vehicle access, broadband) is more likely to face barriers to cancer screening regardless of the state average.

---

## EDA Findings

Key findings from [`notebooks/EDA/EDA_findings.md`](notebooks/EDA/EDA_findings.md) that drove every modelling decision:

- **Cancer site explains 88% of variance** (ANOVA, F=57,884). All models must be per-site, not pooled.
- **Race explains 2.6%** (F=1,077) — small fraction but highly statistically significant. Demographic gaps are real and targetable.
- **18 years max** per `(state, site, gender, race)` time series. Rules out LSTM/deep learning; justifies Prophet/ARIMA/Log-Linear.
- **Southern/Appalachian states** have the highest M/I ratios nationally: Tennessee (0.438), Mississippi (0.430), Alabama (0.428), Arkansas (0.427). These are OncoGrid's primary HIGH_PRIORITY targets.
- **Data suppression**: Brain cancer dataset unusable (54% null mortality rates). `cancer_types_grouped_by_area` uses `"+"` as a suppression marker for small counts — filtered during SDP prep.
- **1M+ rows mixing geographic scales**: The area dataset mixes states, census divisions, metro areas, and national totals in one column. Must filter to state rows before any modelling.

---

## Databricks Features Used

| Feature | How Used |
|---|---|
| **Databricks Lakehouse** | **Delta Lake** + **Unity Catalog** + Spark/SDP on one platform: curated tables, ML outputs, and SQL consumption share one governed copy of data. |
| **Lakeflow SDP** (`pyspark.pipelines`) | `01_sdp_data_prep.py` — `@dp.materialized_view` with `@dp.expect_or_drop` and Liquid Clustering on `state + cancer_site`. No legacy `import dlt`. |
| **Unity Catalog** | Namespaces `defibrillating_databricks.cancer_data.*` and `cancer_models.*` for tables, views, functions, and models; lineage and access control end to end. |
| **Serverless Compute** | Notebooks and SDP on **serverless** — required for PyCaret-heavy workloads without classic clusters. |
| **MLflow Experiment Tracking** | **`/Shared/cancer-forecasting`**, **`/Shared/cancer-clustering`**, **`/Shared/micro_risk_classification`** (PyCaret with `log_experiment=False` + manual `mlflow.start_run()` for Serverless `_active_run_stack` workaround). |
| **MLflow Model Registry (UC)** | `mlflow.set_registry_uri("databricks-uc")`; explicit **`ModelSignature`** via `infer_signature()` on a 100-row prediction batch (PyCaret's `TransformerWrapper` blocks auto-inference). |
| **Foundation Model APIs** | **`databricks-meta-llama-3-3-70b-instruct`** for the agent; swap endpoint/model via configuration. |
| **Mosaic AI Agent Framework** | **`ResponsesAgent`** + **`UCFunctionToolkit`** + LangGraph — UC **function** tools over **`oncogrid_query_view`**, Vector Search over CDC policy chunks, and SQL fallback retrieval. |
| **UC SQL Functions** | **`query_intelligence_view(state, cancer_site)`** — agent-callable JSON payload from the Intelligence View. |
| **Databricks SQL** | **SQL warehouse** from FastAPI via **`databricks-sql-connector`** + DBAPI2 + OAuth against Delta-backed views. |
| **Delta Lake** | Managed tables for curation outputs, `state_forecasts`, scored cohorts, `intelligence_view`; `overwrite` / `overwriteSchema=true` on notebook rebuilds. |
| **Liquid Clustering** | `cluster_by=["state", "cancer_site"]` on `demographic_risk_profiles_raw` — aligns with JOIN keys in `04_intelligence_view.py`. |
| **H3 Spatial Indexing** | Resolution 4 (≈1,770 km² per hex) for state centroids in `candidate_allocation_sites`; stored as `h3_index BIGINT`. Haversine replaces `h3_distance()` for cross-state distances due to pentagon-boundary issues. |

---

## Unity Catalog Asset Inventory

### Tables — `defibrillating_databricks.cancer_data`

| Table | Rows | Description | Source |
|---|---|---|---|
| `cancer_types_grouped_by_area` | 1,048,575 | Raw CDC source, all geographies | Existing |
| `states_incidence_mortality` | ~788K | State-level filtered, clean column names | [`create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) |
| `feature_matrix_by_state` | 50 | State ML feature vectors for clustering | [`create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) |
| `forecast_inputs` | ~200K | Time-series subset for forecasting | [`create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) |
| `state_forecasts` | 79,257 | 5-year forecasts + history; MAE, CI bounds, `best_model` | [`train_forecasting_models.ipynb`](notebooks/ml/train_forecasting_models.ipynb) |
| `state_cluster_assignments` | 50 | K-Means cluster labels per state | [`train_clustering_models.ipynb`](notebooks/ml/train_clustering_models.ipynb) |
| `demographic_risk_profiles_raw` | 11,254 | Cohort M/I ratios + top-25% high-risk flag | `01_sdp_data_prep.py` |
| `demographic_risk_profiles_scored` | 11,254 | GBC `high_risk_probability` + `predicted_high_risk` per cohort | `03_pycaret_production` |
| `intelligence_view` | 11,254 | Micro + Macro LEFT JOINed, `oncogrid_priority` labels | `04_intelligence_view` |
| `screening_facilities` | 265 | Real oncology practice locations — CMS NPI Registry (taxonomy 207RX0202X, 207RN0300X), batch-geocoded via US Census Geocoder. Columns: `facility_name`, `state`, `longitude`, `latitude`, `npi`, `taxonomy_code`, `h3_index` (res 4), `facility_id`. | `05c_svi_npi_ingest` |
| `svi_tracts` | 83,342 | CDC SVI 2022 national census tracts. Columns: `fips`, `latitude`, `longitude`, `rpl_themes` (0–1 composite vulnerability), `total_pop`, `state`, `st_abbr`, `county`, `location`. 873 Connecticut rows have NULL lat/lon (filtered at runtime). | `05c_svi_npi_ingest` |
| `candidate_allocation_sites` | 48 | State centroid coordinates + H3 index + `nearest_facility_dist_km` (Haversine km to nearest NPI facility) + raw Z components (`z_vol_raw`, `z_disp_raw`). | `05b_spatial_allocation` |
| `cdc_policy_chunks` | Starter corpus | CDC policy chunks for agent retrieval. Seeded with cancer control, screening, equity, breast, colorectal, and lung policy guidance; designed to be replaced with a full policy corpus. | `05_oncogrid_agent` |

### Views — `defibrillating_databricks.cancer_data`

| View | Description | Source |
|---|---|---|
| `oncogrid_query_view` | Decoupled query layer over `intelligence_view`. Redefine here to add hospital data without touching agent code. | `04_intelligence_view` |
| `oncogrid_allocation_view` | Spatial allocation query layer. 48 rows: `longitude`, `latitude`, `h3_index` (H3 res 4), `nearest_facility_dist_km`, `z_vol_raw`, `z_disp_raw`. Backend normalizes at request time. | `05b_spatial_allocation` |

### Functions — `defibrillating_databricks.cancer_data`

| Function | Description | Source |
|---|---|---|
| `query_intelligence_view(state, cancer_site)` | Agent tool — returns JSON of risk cohorts for given filters, ordered by risk probability | `05_oncogrid_agent` |
| `query_cdc_policy_chunks(state, cancer_site, keyword, top_k)` | Agent fallback tool — returns policy chunks as JSON when Vector Search is unavailable or empty | `05_oncogrid_agent` |

### Models — `defibrillating_databricks.cancer_models`

| Model | Version | Description | Source |
|---|---|---|---|
| `micro_risk_classifier` | v1 | GBC pipeline, AUC 0.9781, sklearn flavor + UC signature | `03_pycaret_production` |
| `state_clustering` | v1 | K-Means on state feature vectors | `train_clustering_models.ipynb` |
| `oncogrid_agent` | v1 | LangGraph ResponsesAgent with UC function tools, CDC policy Vector Search, SQL fallback retrieval, and Databricks Foundation Model API | `05_oncogrid_agent` |

---

## Technical Decisions

| Decision | What We Did | Why |
|---|---|---|
| **Lakeflow API choice** | Modern `pyspark.pipelines` (`@dp.materialized_view`) | Legacy `import dlt` is deprecated. Modern API supports Liquid Clustering, explicit UC paths, and `@dp.expect_or_drop`. |
| **25% threshold method** | `percent_rank()` window function inside SDP | Adapts automatically when data changes. Hardcoding a number from `approxQuantile()` would drift as new data arrives. |
| **Classification framework** | PyCaret instead of Databricks AutoML | AutoML requires Classic compute. Serverless is our constraint. PyCaret runs serverless, benchmarks 15+ models in one call, integrates with MLflow. |
| **MLflow logging pattern** | `log_experiment=False` + manual `mlflow.start_run()` | PyCaret's internal logger calls `.copy()` on Databricks' `ThreadLocalVariable` `_active_run_stack` — this crashes on Serverless. Manual logging bypasses it. |
| **Model signature for UC registration** | `infer_signature()` on a 100-row prediction batch | UC requires both input and output type specs. Auto-inference fails because PyCaret's `TransformerWrapper` doesn't expose `.predict()` to MLflow. |
| **Intelligence View split** | `intelligence_view` (Delta) + `oncogrid_query_view` (SQL VIEW) | Delta for fast queries. The VIEW decouples the query interface from storage — adding hospital upload data only requires redefining the VIEW. |
| **Agent tools as governed retrieval** | `query_intelligence_view` and `query_cdc_policy_chunks` in Unity Catalog, plus Vector Search over `cdc_policy_chunks` | Keeps the agent grounded in governed data and policy evidence instead of free-form model memory. |
| **04/05 notebook split** | `04_intelligence_view.py` separate from `05_oncogrid_agent.ipynb` | Different lifecycles. Failure isolation — a broken agent doesn't wipe the Intelligence View. |
| **Haversine over H3 distance** | Haversine great-circle km for all distance calculations | `h3_distance()` is undefined across H3 pentagon boundaries, which occur for Alaska and Hawaii. |
| **SVI RPL_THEMES for within-state disparity** | Census tract-level CDC SVI replaces state-level GBC average | Measures vulnerability at the individual tract level — targets the most underserved communities within each state, not just the most burdened states overall. |
| **webglReady via useEffect** | `useEffect(() => setWebglReady(true), [])` instead of `onWebGLInitialized` | `onWebGLInitialized` is a deck.gl v8 API that doesn't exist in v9.2 — silently ignored, keeping `webglReady` stuck at `false` forever. `useEffect` fires after first render when the luma.gl v9 device is ready. |
| **Hamilton rounding for machine allocation** | Largest-remainder (Hamilton) method | Ensures `sum(machines_allocated) == total_machines` exactly. Simple floor can under-allocate by up to `n_states − 1` machines. |

---

## What We Could Add Next

### Near-Term (Days)

| Feature | How | Databricks Tool |
|---|---|---|
| Scheduled pipeline refresh | Trigger 01 → 03 → 04 when new CDC data drops | **Databricks Jobs** (notebook task DAG with cron schedule) |
| Hospital data uploads | New streaming bronze table ingesting hospital CSV/API uploads | **Lakeflow SDP** (Auto Loader streaming table) |
| Live Intelligence View | Redefine `oncogrid_query_view` as a live JOIN query | One SQL rewrite in `04_intelligence_view.py` |
| Agent serving endpoint | `agents.deploy("cancer_models.oncogrid_agent", version="1")` | **Databricks Model Serving** (~15 min to provision) |
| Agent demo hardening | Capture one polished prompt/response pair and endpoint screenshot for slide 13 | **Mosaic AI Model Serving** + app chat UI |
| Dashboard | AI/BI Lakeview dashboard on `oncogrid_query_view` | **Databricks AI/BI Dashboards** |

### Medium-Term (Weeks)

| Feature | How | Databricks Tool |
|---|---|---|
| Agent Brick (no-code UI) | Wrap agent endpoint in a Supervisor Agent with a Genie Space | **Mosaic AI Agent Bricks** |
| Natural-language SQL exploration | Genie Space pointed at `oncogrid_query_view` | **Databricks Genie** |
| Answer quality evaluation | Score agent on a curated Q&A dataset | **MLflow `mlflow.genai.evaluate()`** |
| Full policy RAG corpus | Replace starter policy chunks with CDC, USPSTF, NCCCP, and state cancer-plan documents | **Databricks Vector Search** + governed Delta table |
| Scenario-planning tool | Add an agent tool that calls the allocation simulator and summarizes top sites under different weight settings | **UC SQL Function** or **Model Serving** tool |
| Conversation memory | Persist multi-turn chat history | **Databricks Lakebase** (managed PostgreSQL) |
| CI/CD packaging | Declaratively package job DAGs, notebook paths, UC permissions for dev/staging/prod | **Databricks Asset Bundles** (`databricks.yml`) |

### Team Backlog (2026 Ideas)

| Theme | What to build | Notes |
|---|---|---|
| **Cohort explainability (UI)** | In Cohort Drill-Down, add a tooltip/column for "why flagged" — human-readable rationale | Options: SHAP on GBC, PyCaret `interpret_model`, or template text from top categorical splits |
| **Financial reasoning** | Model estimated cost of deploying screening capacity vs. downstream cost of late-stage care | Add governed assumptions table in UC; requires clear disclaimers (planning only, not clinical advice) |
| **Social & economic context** | Ingest Census/ACS fields (median income, vehicle access, broadband) at county grain | Moves narrative from *"higher mortality"* toward *"barriers to nearest screening sites"* |

---

## Why PyCaret Over Databricks AutoML

**AutoML doesn't run on Serverless compute.** Our entire pipeline is Serverless. PyCaret fills that gap:

- `compare_models()` benchmarks 15+ classifiers in one call — same depth as AutoML
- Integrates with MLflow natively (with one known workaround for Databricks Serverless)
- Installs cleanly via `%pip install pycaret`
- Registers to Unity Catalog the same way as any sklearn model
- Won by `GradientBoostingClassifier` with AUC 0.9781 on the first run

The technical pivot is a feature, not a limitation — it demonstrates that the Serverless constraint can be worked around cleanly while keeping every other Databricks best practice intact.

---

*Last updated: April 30, 2026 — Added the agent decision-support narrative, current Mosaic AI + UC function + Vector Search architecture, `/api/agent/chat` endpoint, policy retrieval assets, and high-impact agent improvement backlog.*