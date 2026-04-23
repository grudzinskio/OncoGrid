# OncoGrid Databricks Agent Runbook

This guide explains:
- why notebook `.py` files look unusual locally
- how to run the full Databricks pipeline (01 -> 05, with 04b correlation analysis)
- what the current agent does
- what to upgrade next

## Why the notebook `.py` files look weird locally

Files like `notebooks/final_pipeline/05_oncogrid_agent.py` are **Databricks source notebooks**, not normal Python modules.

You will see markers like:
- `# COMMAND ----------`
- `# MAGIC %md`
- `# MAGIC %pip install ...`

That is expected. Databricks uses this format to represent notebook cells in plain text for Git.

What this means:
- You can version-control these files locally in Git.
- You should **run them in Databricks** (Workspace/Repos notebook execution), not as regular local Python scripts.

## Where to open and run notebooks

Recommended:
1. Push this repo to GitHub (or use your existing remote).
2. In Databricks, open **Repos** and clone/sync this repo.
3. Open files under `notebooks/final_pipeline/` directly in Databricks.
4. Attach Serverless (or your target compute) and run cells.

## Prerequisites

Before running final pipeline notebooks, confirm:
1. You have Unity Catalog permissions to create tables, views, functions, and models in:
   - `defibrillating_databricks.cancer_data`
   - `defibrillating_databricks.cancer_models`
2. The upstream data tables from earlier project steps already exist.
3. You can access the model endpoint used by notebook 05:
   - `databricks-meta-llama-3-3-70b-instruct`
   - `databricks-bge-large-en` (embedding endpoint for Vector Search index sync)
4. MLflow Registry URI supports UC in your workspace (`databricks-uc`).

## Run order (important)

Run these in order:
1. `notebooks/final_pipeline/01_sdp_data_prep.py`
2. `notebooks/final_pipeline/02_pycaret_experimentation.ipynb`
3. `notebooks/final_pipeline/03_pycaret_production.ipynb`
4. `notebooks/final_pipeline/04_intelligence_view.py`
5. `notebooks/final_pipeline/04b_correlation_analysis.py`
6. `notebooks/final_pipeline/05_oncogrid_agent.py`

Why order matters:
- Notebook 04 creates `oncogrid_query_view`.
- Notebook 04b creates `correlation_metrics`.
- Notebook 05 depends on that view to build the agent tools.

## What notebook 05 currently does

Current 05 behavior:
1. Creates/updates UC function `query_intelligence_view` for cohort + forecast data retrieval.
2. Creates Delta table `cdc_policy_chunks` if missing.
3. Seeds starter CDC policy rows if `cdc_policy_chunks` is empty.
4. Creates/updates UC function `query_cdc_policy_chunks` as SQL fallback policy retrieval.
5. Creates/updates Databricks Vector Search endpoint and Delta Sync index over `cdc_policy_chunks`.
6. Builds a LangGraph/LangChain ResponsesAgent with **three tools**:
   - data tool (`query_intelligence_view`)
   - vector policy tool (`policy_vector_search`)
   - SQL fallback policy tool (`query_cdc_policy_chunks`)
7. Runs a smoke-test prompt in notebook.
8. Registers the agent model to UC:
   - `defibrillating_databricks.cancer_models.oncogrid_agent`

In short:
- You now have a dual-evidence agent that combines quantitative cancer burden signals with policy guidance.

## What is still starter-level vs production-ready

Already done:
1. Agent orchestration with LangGraph + Databricks tools.
2. Governed UC functions for retrieval.
3. Databricks Vector Search semantic retrieval over policy chunks.
4. UC model registration.

Starter-only right now:
1. Policy corpus is a small seeded table, not a full CDC policy library.
2. Vector index quality depends on richer chunking/metadata than the current starter seed.
3. No formal offline eval suite for answer quality yet.

## Next upgrades (recommended sequence)

1. Replace seeded policy rows with real policy corpus
- Ingest CDC/state policy docs into `cdc_policy_chunks` with better chunking and metadata.
- Keep fields like `policy_id`, `title`, `url`, `updated_at`, `cancer_site_scope`, `state_scope`.

2. Expand and harden vector retrieval
- Ingest larger CDC/state policy corpus.
- Improve chunking + metadata filters (state/site/date/program type).
- Tune retrieval quality and fallback behavior.

3. Add stronger citation behavior in prompt
- Require explicit policy IDs and URLs per recommendation line item.
- Force "insufficient evidence" behavior when policy retrieval is empty.

4. Add eval + regression tests
- Build a set of expected planning questions.
- Score groundedness, citation correctness, and actionability over model/prompt changes.

5. Deploy serving endpoint
- Deploy the UC registered model for application/API use:
  - `from databricks import agents`
  - `agents.deploy("defibrillating_databricks.cancer_models.oncogrid_agent", version="1")`
- Or use the Databricks UI **Serving** or CLI `databricks serving-endpoints create` with `served_entities[0].entity_name` = `defibrillating_databricks.cancer_models.oncogrid_agent` and the desired `entity_version`.
- Wait until the endpoint state is **READY**, then note the **endpoint name** (for example `oncogrid-agent`).

## Connect the local web app (FastAPI + React)

After the serving endpoint exists:

1. **Grants (workspace)**  
   The identity whose token you use to call Model Serving must be able to **query** the endpoint, and the endpoint’s compute must be able to run the agent (UC function **EXECUTE**, table **SELECT**, Vector Search, and calls to `databricks-meta-llama-3-3-70b-instruct` / `databricks-bge-large-en` as configured in notebook 05).

2. **Environment variables (project root `.env`)**  
   - `DATABRICKS_HOST` — workspace host (no `https://` is fine; the SDK normalizes it).  
   - `DATABRICKS_HTTP_PATH` — SQL warehouse path for map/planner/forecast data (`databricks-sql-connector` + **OAuth** in the browser on first use).  
   - `ONCOGRID_AGENT_ENDPOINT` — **name** of the Model Serving endpoint that serves `oncogrid_agent`.  
   - `DATABRICKS_TOKEN` — **Personal access token** for REST calls (recommended for local dev). The agent route uses the Databricks **Python SDK** `WorkspaceClient` to `POST` to `/serving-endpoints/{name}/invocations`. This is **not** the same flow as SQL OAuth.

3. **Smoke-test the agent** (optional)  
   - `databricks serving-endpoints query --name <ONCOGRID_AGENT_ENDPOINT> --json @payload.json` (with a JSON body that matches the model’s expected `input` shape; see the endpoint’s **OpenAPI** tab in the UI if needed).  
   - Or call `POST http://localhost:8003/api/agent/chat` with `{"message": "…"}` after starting the backend.

4. **Run the app**  
   - Backend: `uv run app/backend/main.py`  
   - Frontend: `cd app/frontend && npm run dev`  
   - Open the **Agent** item in the left nav to use the chat UI.

If `POST /api/agent/chat` returns 502, verify the endpoint name, that the endpoint is **READY**, that `DATABRICKS_TOKEN` is valid, and that the first invocation shape matches your deployment (the backend tries nested `input` first, then a flat list, for compatibility).

## Fast troubleshooting

If notebook 05 fails:
1. If `oncogrid_query_view` missing, rerun notebook 04.
2. If UC create fails, check schema/catalog permissions.
3. If model registration fails, verify `mlflow.set_registry_uri("databricks-uc")` support and permissions.
4. If endpoint resource fails, confirm access to `databricks-meta-llama-3-3-70b-instruct`.
5. If tool call fails, confirm both UC functions exist and are executable by your principal.

## Local development note

You can edit notebook `.py` files locally in VS Code, commit them, and push.
You should execute them in Databricks notebooks, not local Python.
