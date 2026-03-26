# OncoGrid AI
## Population Health Management Intelligence System
### Hackathon Presentation Outline — 3-Minute Pitch

---

## Slide 1 — The Problem (30 seconds)

### Every Year, Hospital Systems Face Two Questions They Cannot Answer Together:

> **"How many cancer cases should we budget for over the next 5 years?"**
> and
> **"Which patients are we most likely to miss?"**

Today, these questions live in separate silos:

| Macro Lens | Micro Lens |
|---|---|
| Broad state-level forecasting | Granular demographic targeting |
| Tells you *how much* | Tells you *who* |
| Informs budget allocation | Informs screening deployment |
| Built by data scientists | Rarely reaches clinical planners |

**The gap**: A hospital in Tennessee knows cancer rates are rising. It does not know that Black women in that state face a mortality-to-incidence ratio 40% higher than the state average — and that Lung cancer incidence is forecast to increase 15% over the next 5 years.

**The cost**: Screening resources go to the wrong places. Preventable deaths occur.

---

## Slide 2 — The Solution: "Macro-Budgeting × Micro-Targeting" (45 seconds)

### OncoGrid AI is a Dual-AI Population Health System

```
┌─────────────────────────────────────────────────────────────────────┐
│                        MACRO LEVEL                                  │
│  Prophet + ARIMA Forecasting  ──►  5-Year State-Level Projections  │
│  "Florida will see 420 cases per 100K by 2021"                      │
│                         ↕  LEFT JOIN                                │
│                        MICRO LEVEL                                  │
│  PyCaret Classification  ──►  Demographic Risk Gap Flags            │
│  "Hispanic females in Florida: HIGH RISK GAP (0.84 probability)"   │
└─────────────────────────────────────────────────────────────────────┘
                              ↓
                  INTELLIGENCE VIEW (Table 3)
                              ↓
                      OncoGrid AI Agent
          "Deploy 6 mobile screening units to Miami-Dade
           targeting Hispanic female populations for
           cervical and breast cancer — HIGH PRIORITY"
```

**One query. Two AI models. Actionable recommendation.**

---

## Slide 3 — The Architecture (45 seconds)

### Built 100% on Databricks Enterprise Stack

```
Data Source: CDC Cancer Statistics (cancer_types_grouped_by_area — 1M+ rows)
        │
        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  LAYER 1: DATA ENGINEERING                                           │
│  Lakeflow Spark Declarative Pipelines (SDP)                         │
│  • Modern pyspark.pipelines API (@dp.materialized_view)             │
│  • 01_sdp_data_prep.py — pivots, ratios, top-25% flagging           │
│  • Serverless compute, Unity Catalog managed                         │
│  • Liquid Clustering on state + cancer_site                         │
└──────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  LAYER 2: ML — MACRO LEVEL (COMPLETED)                              │
│  • Prophet / Auto-ARIMA / Log-Linear forecasting                    │
│  • Trained per (state, cancer_site, gender) series                  │
│  • 5-year incidence projections with confidence intervals           │
│  • Output: defibrillating_databricks.cancer_data.state_forecasts    │
│                                                                      │
│  ML — MICRO LEVEL (NEW)                                             │
│  • PyCaret classification — compare_models() benchmarks 15+ algos  │
│  • Target: is_high_risk_gap (top 25% Mortality/Incidence ratio)     │
│  • Features: State × Race × Gender × Cancer Site                    │
│  • Output: demographic_risk_profiles_scored                         │
└──────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  LAYER 3: INTELLIGENCE VIEW                                          │
│  • LEFT JOIN micro (scored cohorts) ← macro (state forecasts)      │
│  • Join keys: state + cancer_site                                   │
│  • Priority labels: HIGH_PRIORITY / DEMOGRAPHIC_GAP_ONLY / etc.    │
│  • Output: defibrillating_databricks.cancer_data.intelligence_view  │
└──────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  LAYER 4: GENAI AGENT (Mosaic AI Agent Framework)                   │
│  • LangGraph ResponsesAgent                                         │
│  • LLM: databricks-meta-llama-3-3-70b-instruct (Foundation Model)  │
│  • Tool: query_intelligence_view (Unity Catalog SQL function)       │
│  • Registered: cancer_models.oncogrid_agent                         │
│  • Deployable via Model Serving or Agent Bricks (Supervisor Agent) │
└──────────────────────────────────────────────────────────────────────┘
```

**Every layer is governed by Unity Catalog. Every model is tracked in MLflow.**

---

## Slide 4 — The Technical Pivot: Why PyCaret? (15 seconds)

### The Serverless AutoML Problem

Databricks AutoML requires **Classic compute**. Our pipeline runs on **Serverless**.

| Requirement | AutoML | PyCaret |
|---|---|---|
| Serverless compatible | No | **Yes** |
| Multi-model benchmarking | Yes | **Yes** |
| MLflow auto-logging | Yes | Yes (manual workaround) |
| Unity Catalog registration | Yes | **Yes** |
| Works with granular 4D data | Partial | **Yes** |

**PyCaret's `compare_models()` benchmarks 15+ classifiers in a single call** — the same capability as AutoML, running cleanly on Serverless with a one-line install (`%pip install pycaret`).

The MLflow integration conflict (PyCaret tries to copy Databricks' `ThreadLocalVariable` run stack) is handled with a known workaround: `log_experiment=False` + manual `mlflow.start_run()`.

---

## Slide 5 — The Data Story (15 seconds)

### What the EDA Revealed

From `notebooks/eda/eda_findings.md`:

| Insight | Implication |
|---|---|
| Cancer site explains **88%** of variance | Forecasts must be per-site, not pooled |
| Race explains **2.6%** of variance (highly significant) | Demographic gaps are real and targetable |
| Southern/Appalachian states cluster at top M/I ratios | Tennessee (0.438), Mississippi (0.430), Alabama (0.428) |
| Series length: 18 years max per (state, site) | Simple models only — Prophet/ARIMA justified |
| 1M+ rows mixing geographies | Must filter to state rows before any analysis |

The micro-level classification model directly operationalises EDA finding #5 (M/I ratio gaps) at demographic granularity — turning an analytical observation into a deployable prediction.

---

## Slide 6 — Demo: One Agent Query (15 seconds)

### Input

> *"Where should hospitals in the Southern US deploy additional cancer screening resources? Focus on states with both high-risk demographic gaps and strong projected incidence growth."*

### OncoGrid AI Response (illustrative)

> **HIGH PRIORITY — Florida | Lung & Bronchus | Hispanic Female**
> - Risk gap probability: 0.84 (top 12% of all demographic cohorts)
> - 5-year forecasted incidence: 412/100K (HIGH_VOLUME)
> - Recommendation: Deploy 6 targeted mobile screening units to Miami-Dade and Broward counties with bilingual outreach programs. The combination of high projected volume AND a documented demographic gap makes this the highest-leverage deployment in the Southern US.
>
> **HIGH PRIORITY — Mississippi | Colon & Rectum | Black Male**
> - Risk gap probability: 0.91 (top 8% nationally)
> - 5-year forecasted incidence: 387/100K (HIGH_VOLUME)
> - Recommendation: Establish 3 fixed screening partnerships with rural health clinics. Mississippi's overall M/I ratio (0.430) indicates systemic treatment access barriers that require sustained, not episodic, intervention.

---

## Slide 7 — Business Value (15 seconds)

### What OncoGrid AI Delivers

| Stakeholder | Value |
|---|---|
| **Hospital CFO** | Defensible 5-year budget based on forecast models, not guesses |
| **Clinical Director** | Ranked list of highest-leverage demographic cohorts for screening deployment |
| **Health Equity Team** | Quantified racial and geographic disparity gaps with probability scores |
| **Resource Planner** | Natural-language queries → specific, data-backed deployment recommendations |

**The dual-AI approach is the differentiator.** A forecast alone tells you a market is growing. A risk classifier alone tells you who is vulnerable. Together, they tell you exactly where one additional screening unit saves the most lives.

---

## Pipeline Execution Order

```
Step 1  ─  Run 01_sdp_data_prep.py     (as a Lakeflow SDP Pipeline in Databricks UI)
            Creates: demographic_risk_profiles_raw

Step 2  ─  Run 02_pycaret_experimentation.ipynb   (standard Databricks notebook)
            Reviews: MLflow leaderboard at /Shared/micro_risk_classification
            Notes: winning model ID (e.g., 'lightgbm')

Step 3  ─  Run 03_pycaret_production.ipynb        (standard Databricks notebook)
            Set PRODUCTION_MODEL_ID to the winner from Step 2
            Creates: demographic_risk_profiles_scored
            Registers: cancer_models.micro_risk_classifier

Step 4  ─  Run 04_intelligence_view_and_agent.py  (standard Databricks notebook)
            Creates: intelligence_view (Table 3)
            Creates: cancer_data.query_intelligence_view (UC SQL function)
            Registers: cancer_models.oncogrid_agent
```

---

## Unity Catalog Table Inventory

| Table | Schema | Description | Created By |
|---|---|---|---|
| `cancer_types_grouped_by_area` | `cancer_data` | Raw CDC source — 1M+ rows | Existing |
| `states_incidence_mortality` | `cancer_data` | State-filtered, clean column names | Existing |
| `feature_matrix_by_state` | `cancer_data` | State-level ML features (clustering) | Existing |
| `forecast_inputs` | `cancer_data` | Time-series subset for forecasting | Existing |
| `state_forecasts` | `cancer_data` | 5-year Prophet/ARIMA forecasts | Existing |
| `state_cluster_assignments` | `cancer_data` | K-Means cluster labels per state | Existing |
| `demographic_risk_profiles_raw` | `cancer_data` | Granular cohort M/I ratios + flags | **New (01)** |
| `demographic_risk_profiles_scored` | `cancer_data` | Cohorts with ML risk predictions | **New (03)** |
| `intelligence_view` | `cancer_data` | Micro + Macro joined (Table 3) | **New (04)** |
| `micro_risk_classifier` | `cancer_models` | Registered PyCaret classification model | **New (03)** |
| `oncogrid_agent` | `cancer_models` | Registered LangGraph ResponsesAgent | **New (04)** |

---

## Databricks Features Used

| Feature | How Used |
|---|---|
| **Lakeflow SDP** (`pyspark.pipelines`) | Data prep pipeline with `@dp.materialized_view`, `@dp.expect_or_drop`, Liquid Clustering |
| **Unity Catalog** | Three-level namespaces, table governance, model registry, SQL function registry |
| **Serverless Compute** | All notebooks and the SDP pipeline run serverless — no cluster management |
| **MLflow** | Experiment tracking for all classification runs; model versioning; agent registration |
| **Foundation Model APIs** | `databricks-meta-llama-3-3-70b-instruct` powers the OncoGrid AI agent reasoning |
| **Mosaic AI Agent Framework** | `ResponsesAgent` + `UCFunctionToolkit` + LangGraph state machine |
| **Delta Lake** | All output tables are Delta format with `overwriteSchema` support |
| **PyCaret** | Multi-model classification benchmarking on Serverless (AutoML substitute) |

---

*OncoGrid AI — defibrillating-databricks hackathon project, March 2026*
