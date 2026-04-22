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

The system combines a **macro-level forecasting model** (Prophet/ARIMA projecting 5-year state-level incidence rates) with a **micro-level classification model** (PyCaret GBC flagging which specific demographic cohorts — State × Race × Gender × Cancer Site — have dangerously high Mortality-to-Incidence ratios). A LEFT JOIN ties them together into an Intelligence View, and a LangGraph agent reasons over it to produce specific, evidence-backed resource deployment recommendations.

A **full-stack web application** (OncoGrid AI App) surfaces all of this through an interactive map, cohort drill-down, resource planner, and forecast chart — built on FastAPI + React 18 + TypeScript + deck.gl.

See **[Full Databricks pipeline (lakehouse)](#full-databricks-pipeline-lakehouse)** for the platform-level flow (Unity Catalog, Delta, SDP, MLflow, Mosaic AI, SQL warehouse), **[ML notebooks](#ml-notebooks-notebooksml)** under `notebooks/ml/` for forecasting, clustering, and exploratory classification, and **[Capacity planning](#capacity-planning-forecast-rates-patients-machines)** for how Prophet/ARIMA-style **rates** become **patient counts** and **machines needed** (÷ 3,000) in the live app.

---

## The Business Problem

A hospital in Tennessee knows cancer rates are rising broadly. What it does not know:
- Black women in that state face an M/I ratio 40% above the state average
- Lung cancer incidence is forecast to grow 15% over the next 5 years
- That combination — HIGH demographic gap + HIGH forecast volume — is where one additional screening unit saves the most lives

Without OncoGrid, resources go to high-volume areas regardless of who is actually being underserved. Preventable deaths occur.

---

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
  PyCaret GBC                               Prophet / Auto-ARIMA / Log-Linear
  AUC 0.9781 · Recall 0.8553                `train_forecasting_models.ipynb`
  → demographic_risk_profiles_scored         → state_forecasts
    2,804 high-risk cohorts (24.9%)           5-year projections
        │                                             │
        └──────────────── LEFT JOIN ──────────────────┘
                                │
                      [ Intelligence View ]
                      intelligence_view (Table 3)
                      oncogrid_query_view (SQL VIEW)
                      oncogrid_priority column:
                        HIGH_PRIORITY     — high volume + high model risk
                        DEMOGRAPHIC_GAP   — high model risk, lower volume
                        VOLUME_ONLY       — high volume, model not flagged
                        STANDARD          — neither signal
                                │
              ┌─────────────────┼──────────────────────┐
              ▼                 ▼                       ▼
  [ Spatial Allocation ]  [ OncoGrid AI App ]  [ OncoGrid AI Agent ]
  05c_svi_npi_ingest      FastAPI + React 18   LangGraph · Llama 3.3 70B
  05b_spatial_allocation  TypeScript + deck.gl UC Function tool
  H3 indexing (res 4)     5 views: Map,        → cancer_models.oncogrid_agent
  screening_facilities    Cohorts, Planner,
    (NPI registry, geocd) Simulator, Forecast
  svi_tracts (CDC SVI 22)
  candidate_allocation_
    sites (Delta)
  oncogrid_allocation_
    view (SQL VIEW)

Data Sources (government):
  CMS NPI Registry API    https://npiregistry.cms.hhs.gov/api/?version=2.1
  Taxonomy codes:         207RX0202X (Radiation Oncology)
                          207RN0300X (Hematology & Oncology)
  Census Geocoder:        https://geocoding.geo.census.gov/geocoder/ (no key)
  CDC SVI 2022:           https://svi.cdc.gov/Documents/Data/2022/csv/SVI_2022_US.csv
                          ~74 k census tracts, RPL_THEMES 0–1 composite score
```

---

## Full Databricks pipeline (lakehouse)

This project follows a **unified lakehouse** pattern: governed data and transformations stay in **Unity Catalog** on **Delta Lake**, with batch ML writing back to Delta and analytics served via SQL and the app—conceptually the same “ingest → lakehouse storage and transform → SQL / AI consumption” flow as Databricks reference architectures (often labeled **lakehouse** or **“zero-ETL”** relative to legacy separate warehouse tiers).

- **Lakehouse / Unity Catalog**: One metastore for raw CDC tables, curated facts, forecast outputs, scored cohorts, and the intelligence table.
- **Ingest / land**: `cancer_types_grouped_by_area` (1M+ rows) as a UC-managed Delta table.
- **Curate (Spark on Delta)**: [`notebooks/delta_tables/create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) materializes `states_incidence_mortality`, `feature_matrix_by_state`, and `forecast_inputs`.
- **Transform in place**: **Lakeflow Spark Declarative Pipelines (SDP)** refresh `demographic_risk_profiles_raw` (`01_sdp_data_prep.py`). PySpark in [`04_intelligence_view.py`](notebooks/final_pipeline/04_intelligence_view.py) joins scored cohorts to macro forecast aggregates.
- **MLflow**: Experiments include **`/Shared/cancer-forecasting`** (time series), **`/Shared/cancer-clustering`**, **`/Shared/micro_risk_classification`** (production PyCaret); **MLflow Model Registry (Unity Catalog)** holds `micro_risk_classifier`, `state_clustering`, `oncogrid_agent`.
- **Mosaic AI**: **Mosaic AI Agent Framework** — `ResponsesAgent` (MLflow 3) with **UC function** tools and **Databricks Foundation Model APIs** (`databricks-meta-llama-3-3-70b-instruct`) for `cancer_models.oncogrid_agent`, orchestrated with LangGraph.
- **Serverless compute**: SDP and notebooks run on **serverless** (no persistent cluster management).
- **Consumption**: **Databricks SQL** warehouse (JDBC/OAuth from FastAPI), Delta tables and SQL views, plus the agent for natural-language Q&A over governed data.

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
  spatial05c --> spatial05b
  spatial05b --> allocView
  agent05 --> consumers
  allocView --> consumers
```

### Orchestration pattern

Operationally, the flow matches a **multi-task job** style workflow (**curate → train / score → join → register / deploy**): refresh curated Delta tables, re-run SDP and PyCaret scoring as needed, rebuild the intelligence layer, then refresh UC-registered models and the agent. Most steps use **CPU serverless**; **MLflow** records experiments and **UC** model versions. This parallels Databricks MLOps diagrams (*load → train → register*), implemented with Prophet, pmdarima, sklearn, and PyCaret rather than deep learning stacks.

### From model outputs to operational numbers

How numeric **forecast outputs** become **machines needed** is documented in **[Capacity planning (forecast rates, patients, machines)](#capacity-planning-forecast-rates-patients-machines)** (this is **already shipped** in the API and Resource Planner, not an item under *What We Could Add Next*).

---

## ML notebooks (notebooks/ml/)

### Forecasting and time series — `train_forecasting_models.ipynb`

- **Input**: **`forecast_inputs`** — built in [`create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb); one series per `(state, cancer_site, gender)` (temporal modelling uses the **All Races** aggregate; per-race rows are not separately forecast here, consistent with the join logic in `04_intelligence_view.py`).
- **Models**: **Auto-ARIMA** (pmdarima), **Prophet** (yearly/weekly seasonality disabled in the notebook), and **log-linear** regression (`sklearn.linear_model.LinearRegression`). Each valid series trains all candidates; **the best model is selected by lowest MAE** under expanding-window CV, with **log-linear fallback** if ARIMA or Prophet error out.
- **Output**: **`state_forecasts`** Delta table — historical and future rows with `is_forecast`, `best_model`, `mae`, `age_adjusted_rate`, and **`rate_lower` / `rate_upper`**. Horizon: **5 years**.
- **MLflow**: Experiment **`/Shared/cancer-forecasting`**.
- **Downstream**: Future rows feed **`04_intelligence_view.py`**, which aggregates to the macro grain and LEFT JOINs to **`demographic_risk_profiles_scored`** (cohorts without a matching macro anchor get **`NO_FORECAST`** / null macro fields as in the notebook).

### Clustering and exploratory classification

| Notebook | Role | Primary outputs / experiments |
|----------|------|-------------------------------|
| [`train_clustering_models.ipynb`](notebooks/ml/train_clustering_models.ipynb) | **K-Means** on **`feature_matrix_by_state`** with `StandardScaler`, elbow + silhouette, PCA visualization; MLflow logging | Experiment **`/Shared/cancer-clustering`**; table **`state_cluster_assignments`** (see UC inventory) |
| [`train_classification_model.ipynb`](notebooks/ml/train_classification_model.ipynb) | **State-level** PyCaret `compare_models()` — target is top **25%** of state-level M/I resource-gap proxy | Experiment **`/Shared/automl_cancer_resource_gap`**; **not** the production OncoGrid cohort model |

**Production vs exploratory classification**: Shipped **micro-risk** scoring comes from **`02_pycaret_experimentation.ipynb`** / **`03_pycaret_production.ipynb`** on **`demographic_risk_profiles_*`** (cohort grain from SDP). **`train_classification_model.ipynb`** uses the **50-row state feature matrix** — same PyCaret workflow, different grain.

---

## Pipeline Status

| Step | Notebook | Output | Status |
|---|---|---|---|
| EDA | [`notebooks/EDA/EDA.ipynb`](notebooks/EDA/EDA.ipynb), [`EDA_findings.md`](notebooks/EDA/EDA_findings.md) | Hypothesis-driven feature and modelling choices | ✓ Reference |
| Delta curation | [`notebooks/delta_tables/create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) | `states_incidence_mortality`, `feature_matrix_by_state`, `forecast_inputs` | ✓ Done |
| Forecasting | [`notebooks/ml/train_forecasting_models.ipynb`](notebooks/ml/train_forecasting_models.ipynb) | `state_forecasts` | ✓ Done |
| Clustering | [`notebooks/ml/train_clustering_models.ipynb`](notebooks/ml/train_clustering_models.ipynb) | `state_cluster_assignments`, MLflow metrics | ✓ Done |
| State classifier (explore) | [`notebooks/ml/train_classification_model.ipynb`](notebooks/ml/train_classification_model.ipynb) | `/Shared/automl_cancer_resource_gap` leaderboard | ✓ Exploratory |
| 01 | [`notebooks/final_pipeline/01_sdp_data_prep.py`](notebooks/final_pipeline/01_sdp_data_prep.py) | `demographic_risk_profiles_raw` — 11,254 rows, 25.0% high-risk | ✓ Done |
| 02 | [`notebooks/final_pipeline/02_pycaret_experimentation.ipynb`](notebooks/final_pipeline/02_pycaret_experimentation.ipynb) | MLflow leaderboard — GBC won (AUC 0.9781) | ✓ Done |
| 03 | [`notebooks/final_pipeline/03_pycaret_production.ipynb`](notebooks/final_pipeline/03_pycaret_production.ipynb) | `demographic_risk_profiles_scored`, `cancer_models.micro_risk_classifier` v1 | ✓ Done — Mar 26 2026, run `880a7bbd` |
| 04 | [`notebooks/final_pipeline/04_intelligence_view.py`](notebooks/final_pipeline/04_intelligence_view.py) | `intelligence_view`, `oncogrid_query_view` | ✓ Done |
| 04b | [`notebooks/final_pipeline/04b_correlation_analysis.py`](notebooks/final_pipeline/04b_correlation_analysis.py) | `correlation_metrics` (Pearson + Spearman over intelligence features) | ✓ Added |
| 05 | [`notebooks/final_pipeline/05_oncogrid_agent.py`](notebooks/final_pipeline/05_oncogrid_agent.py) | `query_intelligence_view` (UC function), `cancer_models.oncogrid_agent` | To run |
| 05b | [`notebooks/final_pipeline/05b_spatial_allocation.py`](notebooks/final_pipeline/05b_spatial_allocation.py) | `screening_facilities` (50 NCI facilities), `candidate_allocation_sites` (48 states), `oncogrid_allocation_view` — Haversine spatial layer for What-If simulator | ✓ Done |
| App | [`app/`](app/) | OncoGrid AI web app — FastAPI + React + deck.gl | ✓ Done |

### Repository map (stages)

| Stage | Location |
|-------|----------|
| Exploratory analysis | `notebooks/EDA/` |
| Bronze → curated Delta | `notebooks/delta_tables/` |
| Parallel ML tracks | `notebooks/ml/` |
| Production lakehouse + agent | `notebooks/final_pipeline/` |
| Operational UI | `app/` |

---

## Model Results

**GradientBoostingClassifier** — winner of PyCaret `compare_models()` across 13 classifiers

| Metric | Value |
|---|---|
| AUC | 0.9781 |
| Recall | 0.8553 |
| F1 | 0.8691 |
| Cohorts scored | 11,254 |
| Flagged HIGH RISK | 2,804 (24.9%) |

Features: `state`, `cancer_site`, `race`, `gender` (all categorical — PyCaret handles encoding automatically)
Target: `is_high_risk_gap` — top 25% of M/I ratio across all valid demographic cohorts

---

## OncoGrid AI App (`app/`)

A full-stack operational intelligence dashboard that surfaces both model layers to health planners. Runs locally against the live Databricks SQL warehouse via OAuth.

### Stack
- **Backend**: FastAPI (Python 3.12), `databricks-sql-connector` with OAuth, `uv` for dependency management
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS, deck.gl + MapLibre GL (no API key), Recharts

### API Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/states` | All distinct states in the view |
| `GET /api/overview?state={state}` | Per-cancer-site rows + KPI totals for one state; `state=all` returns map summary |
| `GET /api/cohorts?state={state}&cancer_site={site}` | All demographic cohort rows for a state + cancer site |
| `GET /forecasting/filters` | Filter values for forecast dropdowns |
| `GET /forecasting/series` | Historical + forecast time series with confidence intervals |
| `GET /forecasting/compare` | Side-by-side forecast series for multiple states (query params per [`forecasting.py`](app/backend/routers/forecasting.py)) |
| `GET /geo-info/overview` | K-Means cluster summaries from `state_cluster_assignments` |
| `GET /geo-info/assignments` | All state → cluster assignments + feature vectors |
| `GET /geo-info/assignments/{state}` | Single-state cluster assignment |
| `POST /simulations/allocate` | What-If spatial optimizer: accepts `{w_vol, w_disp, w_dist, n_sites, total_machines}`, queries `oncogrid_allocation_view`, normalizes Z components, distributes machines across top-N states, then for each state ranks ~530 embedded real US cities by city-level Haversine distance to nearest NCI facility — returns one `AllocatedSite` per machine placement at actual city coordinates (e.g. Laredo TX, Bethel AK) so all placements sum exactly to `total_machines` |
| `GET /simulations/facilities` | All seeded NCI screening facility locations for map overlay |
| `GET /health` | Liveness check |

### Frontend TODO (backend vs UI)

Inventory of what the React app ([`app/frontend/src`](app/frontend/src)) **does** call vs what exists only on the API. Use this as a backlog for UI work or for pruning unused endpoints.

| Capability | Backend | Frontend |
|---|---|---|
| State list | `GET /api/states` | Used — Planner, shared state lists |
| Map + right-rail KPIs | `GET /api/overview?state=all`, per-state overview on click | Used — [`USMap.tsx`](app/frontend/src/components/USMap.tsx), [`StatePanel.tsx`](app/frontend/src/components/StatePanel.tsx) |
| Cohort drill-down table | `GET /api/cohorts` | Used — [`CohortDrillDown.tsx`](app/frontend/src/components/CohortDrillDown.tsx) (opened from map flow; **Cohorts** nav jumps without a site still shows the empty hint) |
| Resource planner | `GET /api/overview?state=` | Used — [`ResourcePlanner.tsx`](app/frontend/src/components/ResourcePlanner.tsx) |
| Forecast chart | `GET /forecasting/filters`, `GET /forecasting/series` | Used — [`ForecastView.tsx`](app/frontend/src/components/ForecastView.tsx) |
| **Multi-state forecast compare** | `GET /forecasting/compare` | **Not used** — no `fetch` in frontend; add a compare mode or remove/document-only |
| **K-Means / geo clustering** | `GET /geo-info/overview`, `assignments`, `assignments/{state}` | **Not used** — trained in [`train_clustering_models.ipynb`](notebooks/ml/train_clustering_models.ipynb) but **no map tint, legend, or panel** consumes cluster IDs |
| **Simulations API** | `POST /simulations/allocate`, `GET /simulations/facilities` ([`simulations.py`](app/backend/routers/simulations.py)) | **Active** — What-If simulator panel in [`ResourcePlanner.tsx`](app/frontend/src/components/ResourcePlanner.tsx); results rendered as a `HeatmapLayer` (yellow→red density) + transparent picker `ScatterplotLayer` for hover/click on [`USMap.tsx`](app/frontend/src/components/USMap.tsx); independent "Hide colors" and "Allocation Heatmap" toggles |
| Configurable throughput (e.g. patients/machine) | — | **Not exposed** — `3000` is fixed in SQL ([`overview.py`](app/backend/routers/overview.py)); UI cannot edit |

**Nice-to-have front-end improvements** (not separate APIs): deep-link **Planner**/**Forecast** with pre-selected state from map; surface **population** / **forecasted rate** on StatePanel KPIs beyond what’s in the table; optional **OpenAPI `/docs`** link in dev builds.

**Planned UI (product backlog):** **[Cohort explainability](#team-backlog-2026-ideas)** — tooltips or a column in [`CohortDrillDown.tsx`](app/frontend/src/components/CohortDrillDown.tsx) that explains *why* the classifier flagged a cohort (e.g. feature contributions, not only the risk score). Depends on backend fields or a small interpretability pass (SHAP / PyCaret interpret).

### Views

**View 1 — Map**
Full-screen deck.gl choropleth over US state boundaries (TopoJSON → GeoJson conversion client-side). States are colored on a green→yellow→red gradient by **GBC model high-risk cohort count** (`predicted_high_risk = 1`), normalized to the actual data range. Clicking a state flies to zoom 5 / pitch 40 and opens the right panel.

The map has two fully independent overlay toggles in the legend panel:

- **"Hide colors / Show colors"** — toggles the choropleth fill. When hidden, state borders remain visible but fills drop to near-transparent so the heatmap reads cleanly on the basemap.
- **"Hide heatmap / Show heatmap"** — toggles the allocation overlay (on by default). Pre-runs on page load with balanced weights (0.33 / 0.33 / 0.34) and 300 machines across all 48 states.

The allocation overlay itself is two stacked deck.gl layers:
- **`HeatmapLayer` id `allocation-heatmap`** — smooth GPU density heatmap; color ramp transparent → yellow (#facc15) → amber (#f97316) → red-500 (#ef4444) → red-800 (#991b1b). Weight = allocation score per city. Cities far from NCI centers in high-burden/high-disparity states glow brightest. Not pickable.
- **`ScatterplotLayer` id `allocated-machines`** — nearly-transparent white ring at each exact city location (fill alpha 8/255, white outline). Fully pickable: hovering shows a tooltip with city name, state, allocation score, Z components, and Haversine km to nearest NCI facility; clicking opens the state right-panel and flies the map to zoom 5.
- **`ScatterplotLayer` id `facilities`** — blue dots at each of the ~50 NCI-designated cancer center coordinates from `screening_facilities`.

A gradient legend bar and NCI facility key appear in the legend when the heatmap is active.

**View 2 — Cohort Drill-Down**
Triggered by clicking a cancer site in the right panel. Shows all State × Race × Gender cohorts for that cancer site. Sortable table with risk probability pills (red >75%, orange 50–75%, green <50%) and priority badges. Alert banner appears if any HIGH_PRIORITY cohort exists.

**View 3 — Resource Planner**
State selector + editable "Machines Available" column. **Machines needed** comes from the macro forecast: incidence **rate** → × state **population** → ÷ **3,000** people per machine (planning assumption). Computes gap (Machines Needed − Available) per cancer site in real time. Red text for negative gap (deficit), green for surplus. CSV export. Details: **[Capacity planning](#capacity-planning-forecast-rates-patients-machines)**.

Below the gap table, the **What-If Intervention Simulator** panel lets planners adjust three weight sliders and allocate a machine fleet across states:
- **Volume weight (W_vol)** — slider 0–100%; drives how much the macro forecast burden (`avg_forecasted_incidence_rate`) influences site selection.
- **Disparity weight (W_disp)** — slider 0–100%; drives how much the GBC micro disparity score (`avg(high_risk_probability)` per state) influences site selection.
- **Distance weight (W_dist)** — slider 0–100%; drives how much geographic isolation from existing NCI facilities (H3 grid distance) influences site selection.
- **Top N States** and **Total Machines to Allocate** number inputs.
- **Run Simulation** calls `POST /simulations/allocate`; the results table shows each state's rank, composite score, per-component Z values, Haversine km to nearest NCI facility, and **`machines_allocated`**: the exact integer count assigned to that state, derived by distributing `total_machines` proportionally to scores with remainder correction so the column always sums to the entered total.
- The backend then expands each state allocation into individual city-level dots: ~530 real US cities (USGS/Census coordinates) embedded in `simulations.py` are ranked within each state by city-level Haversine distance to the nearest NCI facility (farther = more underserved), and the top `machines_allocated` cities are returned as individual `AllocatedSite` objects at their actual geographic coordinates. Default run uses 48 states and 300 machines (~6+ dots per state, up to 25 per high-need state).
- On success, `onSimulationResult` fires upward to `App.tsx`, which updates `allocatedSites` and `facilityLocations` state and passes them to `USMap.tsx` to render the heatmap overlay.

**View 4 — Forecast**
State + Cancer Site + Gender dropdowns populated from `/forecasting/filters`. Recharts ComposedChart showing historical (solid blue) and forecast (dashed red) series with shaded 95% confidence interval. Model badge (Prophet / Auto-ARIMA / Log-Linear) and MAE shown below the chart.

### Key Design Decisions

**Why `predicted_high_risk = 1` for the map count, not `oncogrid_priority = 'HIGH_PRIORITY'`**

`oncogrid_priority = 'HIGH_PRIORITY'` requires a cohort to clear two bars simultaneously: high forecasted incidence volume (macro layer) AND high GBC risk score (micro layer). Most of the 2,804 model-flagged cohorts only clear the GBC bar — they appear as `DEMOGRAPHIC_GAP` in the view. Using `oncogrid_priority` would show ~8 cohorts per state; using `predicted_high_risk = 1` correctly shows ~56 per state, matching the model's 24.9% positive rate.

**The four `oncogrid_priority` values**

| Value | Macro high volume? | Micro GBC flagged? | Clinical meaning |
|---|---|---|---|
| `HIGH_PRIORITY` | Yes | Yes | Needs resources AND is underserving a demographic group |
| `DEMOGRAPHIC_GAP` | No | Yes | Hidden disparity — vulnerable group, lower raw volume |
| `VOLUME_ONLY` | Yes | No | High case load, demographics not disproportionately harmed |
| `STANDARD` | No | No | Baseline — neither signal present |

**Batch inference, not real-time**
The model runs once during notebook 03 and writes all predictions to `demographic_risk_profiles_scored`. The app reads this pre-scored Delta table at query time — no model endpoint call, no inference latency. Scores refresh when notebook 03 is re-run on new CDC data.

**Two signals shown simultaneously**

The map color scale is the GBC model signal — the real disparity data. A state being dark red means its demographic cohorts are disproportionately dying relative to how many people are getting diagnosed. That is the racial and gender equity signal.

The Resource Planner (machines needed) comes from the macro layer — pure volume planning regardless of which groups are most affected.

The system is designed to show both simultaneously so a health planner can say: *"Texas needs 400 machines (volume), AND specifically Black women with breast cancer are the most underserved group there (disparity)."* That is the core insight OncoGrid delivers that neither model produces alone.

---

## Capacity planning (forecast rates, patients, machines)

This section describes **today’s implementation**—not a roadmap item. Traditional time-series models (Prophet / Auto-ARIMA / log-linear in [`train_forecasting_models.ipynb`](notebooks/ml/train_forecasting_models.ipynb)) write **age-adjusted incidence rates** (per **100,000**) into **`state_forecasts`**. The FastAPI overview SQL turns those into headcount and “machines” like this (values are **illustrative planning math**, not clinical truth):

1. **Rate on the view**: [`04_intelligence_view.py`](notebooks/final_pipeline/04_intelligence_view.py) takes **future** `state_forecasts` rows with **`gender = 'Male and Female'`**, then **`groupBy("state", "cancer_site")`** and `mean(age_adjusted_rate)` → **`avg_forecasted_incidence_rate`** (one macro number per state × cancer site; joined onto all cohort rows).
2. **Population**: [`app/backend/routers/overview.py`](app/backend/routers/overview.py) joins **`states_incidence_mortality`** and uses **`MAX(population)` per state** where **`race = 'All Races'`** and **`gender = 'Male and Female'`** (same aggregate slice as the overview rows).
3. **Projected patients** (SQL):  
   `ROUND((avg_forecasted_incidence_rate / 100000.0) * population)`.
4. **Machines needed** (SQL): **`3000` is hard-coded** in the query — one unit per 3,000 people, **not** a configurable constant today:  
   `CEIL((avg_forecasted_incidence_rate / 100000.0) * population / 3000)`  
   So machines use the **same continuous product** as patients before dividing, not `CEIL(ROUND(...) / 3000)` (they can differ by at most one machine at boundaries).

**Filters in overview SQL**: Only **`oncogrid_query_view`** rows with **`race = 'All Races'`** and **`gender = 'Male and Female'`** feed these KPIs (aligned with the macro forecast grain). **PyCaret** scores do **not** enter this formula; they drive **`predicted_high_risk`** / **`oncogrid_priority`** elsewhere.

---

## EDA Findings (from [`notebooks/EDA/EDA_findings.md`](notebooks/EDA/EDA_findings.md))

Key findings that drove every modelling decision:

- **Cancer site explains 88% of variance** (ANOVA, F=57,884). All models must be per-site, not pooled.
- **Race explains 2.6%** (F=1,077) — small fraction but highly statistically significant. Demographic gaps are real and targetable.
- **18 years max** per (state, site, gender, race) time series. Rules out LSTM/deep learning; justifies Prophet/ARIMA/Log-Linear.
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
| **MLflow Experiment Tracking** | **`/Shared/cancer-forecasting`** (Prophet / ARIMA / log-linear), **`/Shared/cancer-clustering`**, **`/Shared/micro_risk_classification`** (PyCaret with `log_experiment=False` + manual `mlflow.start_run()` for Serverless `_active_run_stack`). |
| **MLflow Model Registry (UC)** | `mlflow.set_registry_uri("databricks-uc")`; explicit **`ModelSignature`** via `infer_signature()` when PyCaret blocks auto-inference. |
| **Foundation Model APIs** | **`databricks-meta-llama-3-3-70b-instruct`** for the agent; swap endpoint/model via configuration. |
| **Mosaic AI Agent Framework** | **`ResponsesAgent`** + **`UCFunctionToolkit`** + LangGraph — UC **function** tools over **`oncogrid_query_view`**, not only free-text SQL. |
| **UC SQL Functions** | **`query_intelligence_view(state, cancer_site)`** — agent-callable JSON payload from the Intelligence View. |
| **Databricks SQL** | **SQL warehouse** from FastAPI via **`databricks-sql-connector`** + OAuth against Delta-backed views. |
| **Delta Lake** | Managed tables for curation outputs, **`state_forecasts`**, scored cohorts, **`intelligence_view`**; **`overwrite` / `overwriteSchema=true`** on notebook rebuilds; **time travel** and **schema evolution** for refresh/audit scenarios. |
| **Liquid Clustering** | `cluster_by=["state", "cancer_site"]` on **`demographic_risk_profiles_raw`** — aligns with JOIN keys in **`04_intelligence_view.py`**. |

### Delta Lake in this project

Delta is the **handoff format** between stages:

- **Curated layer**: [`create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) promotes **`cancer_types_grouped_by_area`** into **`states_incidence_mortality`**, **`feature_matrix_by_state`**, and **`forecast_inputs`**.
- **Macro ML output**: [`train_forecasting_models.ipynb`](notebooks/ml/train_forecasting_models.ipynb) writes history plus a five-year horizon to **`state_forecasts`** as Delta.
- **SDP + micro ML**: **`demographic_risk_profiles_raw`** is a Lakeflow **materialized view** with Liquid Clustering; **`demographic_risk_profiles_scored`** and **`intelligence_view`** are Delta tables queried by the app and agent.
- **Decoupled serving**: **`oncogrid_query_view`** is a **SQL VIEW** on top of the Delta **`intelligence_view`** so the query contract can evolve (e.g. hospital extensions) without retraining (see Technical Decisions).

---

## Unity Catalog Asset Inventory

### Tables — `defibrillating_databricks.cancer_data`

| Table | Rows | Description | Source |
|---|---|---|---|
| `cancer_types_grouped_by_area` | 1,048,575 | Raw CDC source, all geographies | Existing |
| `states_incidence_mortality` | ~788K | State-level filtered, clean column names | [`create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) |
| `feature_matrix_by_state` | 50 | State ML feature vectors for clustering | [`create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) |
| `forecast_inputs` | ~200K | Time-series subset for forecasting | [`create_delta_tables.ipynb`](notebooks/delta_tables/create_delta_tables.ipynb) |
| `state_forecasts` | ~250K | 5-year forecasts + history; MAE, intervals, `best_model` | [`train_forecasting_models.ipynb`](notebooks/ml/train_forecasting_models.ipynb) |
| `state_cluster_assignments` | 50 | K-Means cluster labels per state | [`train_clustering_models.ipynb`](notebooks/ml/train_clustering_models.ipynb) |
| `demographic_risk_profiles_raw` | 11,254 | Cohort M/I ratios + 25% high-risk flag | `01_sdp_data_prep.py` |
| `demographic_risk_profiles_scored` | 11,254 | GBC risk predictions per cohort | `03_pycaret_production` |
| `intelligence_view` | 11,254 | Micro + Macro joined, priority labels | `04_intelligence_view` |
| `screening_facilities` | ~500–1,200 | Real oncology practice locations from the CMS NPI Registry (taxonomy codes 207RX0202X Radiation Oncology, 207RN0300X Hematology & Oncology). Columns: `facility_name`, `state` (full name), `longitude`, `latitude`, `npi`, `taxonomy_code`, `h3_index` (res 4), `facility_id`. Addresses batch-geocoded via the US Census Geocoder; state centroid fallback for unmatched records. Replaces the previous 50-point hardcoded NCI list. | `05c_svi_npi_ingest` |
| `svi_tracts` | ~74,000 | CDC Social Vulnerability Index 2022 national census tract data. Columns: `fips`, `latitude`, `longitude`, `rpl_themes` (0–1 composite vulnerability percentile rank, higher = more vulnerable), `total_pop`, `state` (full name), `st_abbr`, `county`, `location`. Tracts with `RPL_THEMES = −999` (suppressed data) excluded. Used by `simulations.py` as the tract-level Z_disp signal and map dot-placement coordinates. Source: CDC ATSDR https://svi.cdc.gov | `05c_svi_npi_ingest` |
| `candidate_allocation_sites` | 48 | State centroid coordinates + H3 index + `nearest_facility_dist_km` (Haversine great-circle km to nearest NPI oncology facility from `screening_facilities`) + raw Z components (`z_vol_raw`, `z_disp_raw`). 48 states — those present in `oncogrid_query_view` (inner join). | `05b_spatial_allocation` |

### Views — `defibrillating_databricks.cancer_data`

| View | Description | Source |
|---|---|---|
| `oncogrid_query_view` | Decoupled query layer over `intelligence_view`. Redefine here to add hospital data without touching agent code. | `04_intelligence_view` |
| `oncogrid_allocation_view` | Spatial allocation query layer for the What-If simulator. 48 rows (states with model data): `longitude`, `latitude`, `h3_index` (H3 resolution 4), `nearest_facility_dist_km` (Haversine km — used instead of `h3_distance` which is undefined across H3 pentagon boundaries for Alaska/Hawaii), `z_vol_raw`, `z_disp_raw`. Backend normalizes and applies W weights dynamically at request time. | `05b_spatial_allocation` |

### Functions — `defibrillating_databricks.cancer_data`

| Function | Description | Source |
|---|---|---|
| `query_intelligence_view(state, cancer_site)` | Agent tool — returns JSON of risk cohorts for given filters, ordered by risk probability | `05_oncogrid_agent` |

### Models — `defibrillating_databricks.cancer_models`

| Model | Version | Description | Source |
|---|---|---|---|
| `micro_risk_classifier` | v1 | GBC pipeline, AUC 0.9781, sklearn flavor + UC signature | `03_pycaret_production` |
| `state_clustering` | v1 | K-Means on state feature vectors | Existing |
| `oncogrid_agent` | v1 | LangGraph ResponsesAgent with UC function tool | `05_oncogrid_agent` |

---

## Technical Decisions

| Decision | What We Did | Why |
|---|---|---|
| **Lakeflow API choice** | Modern `pyspark.pipelines` (`@dp.materialized_view`) | Legacy `import dlt` is deprecated. Modern API supports Liquid Clustering, explicit UC paths, and `@dp.expect_or_drop`. |
| **25% threshold method** | `percent_rank()` window function inside SDP | Adapts automatically when data changes. Hardcoding a number from `approxQuantile()` would drift as new data arrives. |
| **Classification framework** | PyCaret instead of Databricks AutoML | AutoML requires Classic compute. Serverless is our constraint. PyCaret runs serverless, benchmarks 15+ models in one call, integrates with MLflow. |
| **MLflow logging pattern** | `log_experiment=False` + manual `mlflow.start_run()` | PyCaret's internal logger calls `.copy()` on Databricks' `ThreadLocalVariable` `_active_run_stack` — this crashes on Serverless. Manual logging bypasses it. |
| **Model signature for UC registration** | `infer_signature()` on a 100-row prediction batch | UC requires both input and output type specs. Auto-inference fails because PyCaret's `TransformerWrapper` doesn't expose `.predict()` to MLflow. Explicit inference on real predictions works. |
| **Intelligence View split** | `intelligence_view` (Delta) + `oncogrid_query_view` (SQL VIEW) | Delta for fast queries. The VIEW decouples the query interface from storage — adding hospital upload data only requires redefining the VIEW, not touching the agent. |
| **Agent tool as UC function** | `CREATE OR REPLACE FUNCTION` in Unity Catalog | Governed by UC, version-controlled, callable by any notebook or app with EXECUTE permission. Cleaner than a Python tool with hardcoded SQL. |
| **04/05 notebook split** | `04_intelligence_view.py` separate from `05_oncogrid_agent.py` | Different lifecycles. The data layer rebuilds on new CDC data. The agent rebuilds on prompt or model changes. Failure isolation — a broken agent doesn't wipe the Intelligence View. |

---

## What We Could Add Next

Items below are **future** enhancements. **Forecast → patients → machines** (Prophet/ARIMA rates × population ÷ 3,000) is **already implemented** — see **[Capacity planning](#capacity-planning-forecast-rates-patients-machines)**.

### Near-Term (Days)

| Feature | How | Databricks Tool |
|---|---|---|
| Scheduled pipeline refresh | Trigger 01 → 03 → 04 when new CDC data drops | **Databricks Jobs** (notebook task DAG with cron schedule) |
| Hospital data uploads | New streaming bronze table ingesting hospital CSV/API uploads | **Lakeflow SDP** (Auto Loader streaming table) |
| Live Intelligence View | Redefine `oncogrid_query_view` as a live JOIN query | One SQL rewrite in `04_intelligence_view.py` |
| Agent serving endpoint | `agents.deploy("cancer_models.oncogrid_agent", version="1")` | **Databricks Model Serving** (~15 min to provision) |
| Dashboard | AI/BI Lakeview dashboard on `oncogrid_query_view` | **Databricks AI/BI Dashboards** |

### Medium-Term (Weeks)

| Feature | How | Databricks Tool |
|---|---|---|
| Agent Brick (no-code UI) | Wrap agent endpoint in a Supervisor Agent with a Genie Space | **Mosaic AI Agent Bricks** |
| Natural-language SQL exploration | Genie Space pointed at `oncogrid_query_view` for non-technical users | **Databricks Genie** |
| Answer quality evaluation | Score agent on a curated Q&A dataset, track quality over time | **MLflow `mlflow.genai.evaluate()`** |
| Document RAG | Index CDC policy docs; add retrieval step to the agent | **Databricks Vector Search** + Knowledge Assistant |
| Conversation memory | Persist multi-turn chat history | **Databricks Lakebase** (managed PostgreSQL) |
| **Databricks Asset Bundles (DABs)** | Declaratively package **data prep**, **ML training**, and **inference refresh** (job DAGs, notebook paths, UC permissions) for **dev / staging / prod** | **Databricks Asset Bundles** (`databricks.yml` + bundle deploy); aligns notebooks under `notebooks/` with CI/CD |

### Shipped: What-If Intervention Simulator

The spatial allocation simulator is now active across the full stack. It connects the macro forecast volume signal, the micro GBC disparity signal, and a new geographic distance signal into one interactive optimization loop that complements the static Resource Planner.

**Allocation scoring formula:**

```
Score = (W_vol × Z_vol) + (W_disp × Z_disp) + (W_dist × Z_dist)
```

| Term | Source | Meaning |
|---|---|---|
| `W_vol`, `W_disp`, `W_dist` | User-supplied sliders (0–100% each) | Dynamic weights; independent, not forced to sum to 1 |
| `Z_vol` | Min-max normalized `AVG(avg_forecasted_incidence_rate)` per state | Macro forecast burden signal |
| `Z_disp` | Min-max normalized `AVG(high_risk_probability)` per state (specific demographic cohorts only) | GBC micro disparity signal |
| `Z_dist` | `1 - normalized(nearest_facility_dist_km)` — Haversine km, inverted so states *farther* from existing NCI centers score higher | Geographic isolation signal |

**Implementation:**
- [`notebooks/final_pipeline/05c_svi_npi_ingest.py`](notebooks/final_pipeline/05c_svi_npi_ingest.py) populates two Unity Catalog tables from government sources: `screening_facilities` (~500–1,200 real oncology providers from the **CMS NPI Registry API**, batch-geocoded via the US Census Geocoder) and `svi_tracts` (~74,000 census tracts from the **CDC SVI 2022** national CSV, each with `RPL_THEMES` 0–1 composite vulnerability score and centroid lat/lon). Run before `05b`.
- [`notebooks/final_pipeline/05b_spatial_allocation.py`](notebooks/final_pipeline/05b_spatial_allocation.py) reads `screening_facilities` (instead of seeding a hardcoded 50-point list) and builds `candidate_allocation_sites` (48 states) + `oncogrid_allocation_view`. H3-indexed at resolution 4. Haversine great-circle km replaces `h3_distance` to avoid undefined-distance errors for Alaska/Hawaii. Nearest-facility distances now reflect the full NPI oncology provider footprint.
- [`app/backend/routers/simulations.py`](app/backend/routers/simulations.py) — `POST /simulations/allocate` (1) queries `oncogrid_allocation_view` for state-level Z scores, (2) applies W weights to select top-N states and distribute machines proportionally (floor + remainder correction), (3) queries `svi_tracts` for all census tracts in the selected states, computes Haversine distance to the nearest NPI oncology facility, and scores each tract as `W_vol×Z_vol_state + W_disp×RPL_THEMES + W_dist×Z_dist_tract` — **RPL_THEMES replaces the state-level average as the disparity signal**, and tract centroid lat/lon replaces the hardcoded city coordinates. Returns the top `machines_allocated` tracts per state as individual `AllocatedSite` dots. Census tracts with high social vulnerability (high RPL_THEMES) and far from existing facilities rank highest, targeting the most underserved communities within each state.
- [`app/frontend/src/components/ResourcePlanner.tsx`](app/frontend/src/components/ResourcePlanner.tsx) — What-If simulator panel with three weight sliders, fleet size input (default 300 machines / 48 states), Run Simulation button, and results table showing rank, score, Z components, Haversine km, and **exact `machines_allocated`** count per state. Pre-runs on mount so the map is pre-populated on load.
- [`app/frontend/src/components/USMap.tsx`](app/frontend/src/components/USMap.tsx) — allocation overlay uses a **`HeatmapLayer`** (smooth yellow→amber→red density, weight = allocation score per city) + a nearly-transparent **`ScatterplotLayer`** for hover/click picking at exact city locations. Blue **`ScatterplotLayer`** for NCI facility dots. Two independent legend toggles: Hide Colors (choropleth) and Hide Heatmap (allocation); both on by default.
### Team backlog (2026 ideas)

Broader product, data, and economics ideas—complement the Databricks-focused tables above.

| Theme | What to build | Notes |
|---|---|---|
| **Social & economic context** | Ingest **CDC Social Vulnerability Index (SVI)** and/or **Census / ACS** fields (e.g. median income, **vehicle access**, **broadband**) at **state or county** grain and join to cohort or geography keys. | Moves narratives from *“Black women in Tennessee have higher mortality”* toward *“This cohort overlaps high SVI / low vehicle access—barriers to the nearest screening sites.”* May require **facility location data** (e.g. HRSA, NCI, or hospital feeds) to phrase *“3 nearest screening centers”* literally. |
| **Cohort explainability (UI)** | In **Cohort Drill-Down**, add a **tooltip, expandable row, or column** for “why flagged”—human-readable rationale tied to the model. | Options: **SHAP** / permutation importance on the trained GBC, PyCaret **`interpret_model`**, or template text from top categorical splits (`state`, `cancer_site`, `race`, `gender`). Expose via **`/api/cohorts`** enrichment or precomputed columns in the view. |
| **Financial reasoning** | Model **estimated cost of deploying screening capacity** (capital + operating per unit or per site-year) **vs.** **downstream cost of late-stage care** (order-of-magnitude literature or payer-specific tables). | Add a **governed assumptions table** in UC (ranges + citations) and optional **API or planner column** (e.g. “avoided late-stage spend proxy”). Requires **clear disclaimers**: planning / education only, **not** clinical or financial advice. |
| **Hospital value & “how we make money”** | Articulate **value capture**: fewer advanced diagnoses, better capacity planning, grant reporting, **shared savings / ACO**-style quality metrics, or **payer contracts**. | Primarily **GTM / product strategy** and customer discovery; the app can later surface **KPIs** (e.g. NPV of avoided cases) once cost modules exist. |

---

## Why PyCaret Over Databricks AutoML

This is the most common question we get. The short answer: **AutoML doesn't run on Serverless compute**. Our entire pipeline is Serverless. PyCaret fills that gap:

- `compare_models()` benchmarks 15+ classifiers in one call — same depth as AutoML
- Integrates with MLflow natively (with one known workaround for Databricks Serverless)
- Installs cleanly via `%pip install pycaret`
- Registers to Unity Catalog the same way as any sklearn model
- Won by `GradientBoostingClassifier` with AUC 0.9781 on the first run

The technical pivot is a feature, not a limitation — it demonstrates that the Serverless constraint can be worked around cleanly while keeping every other Databricks best practice intact.

---

*Last updated: April 21, 2026 — Real government data sources integrated: `05c_svi_npi_ingest.py` added (CMS NPI Registry API → `screening_facilities` with ~500–1,200 real oncology provider coordinates geocoded via US Census Geocoder; CDC SVI 2022 CSV → `svi_tracts` with ~74,000 census tracts and RPL_THEMES vulnerability scores); `05b_spatial_allocation.py` updated to read `screening_facilities` from Delta instead of seeding a hardcoded 50-point NCI list; `simulations.py` `POST /simulations/allocate` updated to query `svi_tracts` at request time — RPL_THEMES replaces the state-level z_disp_raw average as the tract-level Z_disp signal, tract centroid lat/lon replaces the ~530 hardcoded city coordinates; `project.md` UC inventory and architecture updated with new data sources*

