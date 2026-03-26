# OncoGrid AI
## Population Health Management Intelligence System

**Team**: Defibrillating Databricks
**Hackathon**: Persistent Systems Innovation Lab 2025-2026
**Date**: March 2026

---

## What We Built

OncoGrid AI is a dual-AI population health system that answers two questions hospital systems can't currently answer together:

> **"How many cancer cases should we budget for over the next 5 years?"** — the macro question
> **"Which patients are we most likely to miss?"** — the micro question

These have always lived in separate silos. OncoGrid joins them.

The system combines a **macro-level forecasting model** (Prophet/ARIMA projecting 5-year state-level incidence rates) with a **micro-level classification model** (PyCaret GBC flagging which specific demographic cohorts — State × Race × Gender × Cancer Site — have dangerously high Mortality-to-Incidence ratios). A LEFT JOIN ties them together into an Intelligence View, and a LangGraph agent reasons over it to produce specific, evidence-backed resource deployment recommendations.

A **full-stack web application** (OncoGrid AI App) surfaces all of this through an interactive map, cohort drill-down, resource planner, and forecast chart — built on FastAPI + React 18 + TypeScript + deck.gl.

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
[ Micro ML ]                              [ Macro ML — existing ]
  PyCaret GBC                               Prophet / Auto-ARIMA
  AUC 0.9781 · Recall 0.8553                Log-Linear (per series)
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
                    ┌───────────┴───────────┐
                    ▼                       ▼
          [ OncoGrid AI App ]     [ OncoGrid AI Agent ]
          FastAPI + React 18      LangGraph · Llama 3.3 70B
          TypeScript + deck.gl    UC Function tool
          4 views: Map, Cohorts,  → cancer_models.oncogrid_agent
          Planner, Forecast
```

---

## Pipeline Status

| Step | Notebook | Output | Status |
|---|---|---|---|
| 01 | `01_sdp_data_prep.py` | `demographic_risk_profiles_raw` — 11,254 rows, 25.0% high-risk | ✓ Done |
| 02 | `02_pycaret_experimentation.ipynb` | MLflow leaderboard — GBC won (AUC 0.9781) | ✓ Done |
| 03 | `03_pycaret_production.ipynb` | `demographic_risk_profiles_scored`, `cancer_models.micro_risk_classifier` v1 | ✓ Done — Mar 26 2026, run `880a7bbd` |
| 04 | `04_intelligence_view.py` | `intelligence_view`, `oncogrid_query_view` | ✓ Done |
| 05 | `05_oncogrid_agent.py` | `query_intelligence_view` (UC function), `cancer_models.oncogrid_agent` | To run |
| App | `app/` | OncoGrid AI web app — FastAPI + React + deck.gl | ✓ Done |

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

### Views

**View 1 — Map**
Full-screen deck.gl choropleth over US state boundaries (TopoJSON → GeoJson conversion client-side). States are colored on a green→yellow→red gradient by **GBC model high-risk cohort count** (`predicted_high_risk = 1`), normalized to the actual data range. Clicking a state flies to zoom 5 / pitch 40 and opens the right panel.

**View 2 — Cohort Drill-Down**
Triggered by clicking a cancer site in the right panel. Shows all State × Race × Gender cohorts for that cancer site. Sortable table with risk probability pills (red >75%, orange 50–75%, green <50%) and priority badges. Alert banner appears if any HIGH_PRIORITY cohort exists.

**View 3 — Resource Planner**
State selector + editable "Machines Available" column. Computes gap (Machines Needed − Available) per cancer site in real time. Red text for negative gap (deficit), green for surplus. CSV export.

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

## EDA Findings (from `notebooks/eda/eda_findings.md`)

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
| **Lakeflow SDP** (`pyspark.pipelines`) | `01_sdp_data_prep.py` — modern `@dp.materialized_view` with `@dp.expect_or_drop` data quality rules and Liquid Clustering on `state + cancer_site`. Zero legacy `import dlt`. |
| **Unity Catalog** | Three-level namespaces (`defibrillating_databricks.cancer_data.*`) for every table, view, function, and model. Lineage, access control, and governance across the full pipeline. |
| **Serverless Compute** | All notebooks and the SDP pipeline run serverless — no cluster management, scales automatically, required for the PyCaret pivot. |
| **MLflow Experiment Tracking** | `compare_models()` results logged manually to `/Shared/micro_risk_classification` using `log_experiment=False` + `mlflow.start_run()` (Databricks Serverless `_active_run_stack` workaround). |
| **MLflow Model Registry (UC)** | `mlflow.set_registry_uri("databricks-uc")`. Requires explicit `ModelSignature` — inferred via `infer_signature()` on a prediction batch since PyCaret's `TransformerWrapper` blocks auto-inference. |
| **Foundation Model APIs** | `databricks-meta-llama-3-3-70b-instruct` — pay-per-token, no provisioning. Powers the agent. Swap to Claude or GPT-5 by changing one constant. |
| **Mosaic AI Agent Framework** | `ResponsesAgent` (MLflow 3) + `UCFunctionToolkit` + LangGraph state machine. OpenAI-compatible interface. |
| **UC SQL Functions** | `query_intelligence_view(state, cancer_site)` — wraps the Intelligence View as a callable UC function the agent invokes as a tool. Governed by Unity Catalog. |
| **Delta Lake** | All tables Delta format with `overwriteSchema=true`. Time travel and schema evolution available for future data refreshes. |
| **Liquid Clustering** | `cluster_by=["state", "cancer_site"]` on `demographic_risk_profiles_raw` — co-locates data on the JOIN keys used in notebook 04. |

---

## Unity Catalog Asset Inventory

### Tables — `defibrillating_databricks.cancer_data`

| Table | Rows | Description | Source |
|---|---|---|---|
| `cancer_types_grouped_by_area` | 1,048,575 | Raw CDC source, all geographies | Existing |
| `states_incidence_mortality` | ~788K | State-level filtered, clean column names | Existing |
| `feature_matrix_by_state` | 50 | State ML feature vectors for clustering | Existing |
| `forecast_inputs` | ~200K | Time-series subset for forecasting | Existing |
| `state_forecasts` | ~250K | 5-year Prophet/ARIMA projections | Existing |
| `state_cluster_assignments` | 50 | K-Means cluster labels per state | Existing |
| `demographic_risk_profiles_raw` | 11,254 | Cohort M/I ratios + 25% high-risk flag | `01_sdp_data_prep.py` |
| `demographic_risk_profiles_scored` | 11,254 | GBC risk predictions per cohort | `03_pycaret_production` |
| `intelligence_view` | 11,254 | Micro + Macro joined, priority labels | `04_intelligence_view` |

### Views — `defibrillating_databricks.cancer_data`

| View | Description | Source |
|---|---|---|
| `oncogrid_query_view` | Decoupled query layer over `intelligence_view`. Redefine here to add hospital data without touching agent code. | `04_intelligence_view` |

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

*Last updated: March 26, 2026 — pipeline complete, app live, 2,804 high-risk cohorts scored*
