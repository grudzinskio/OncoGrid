# OncoGrid AI — Population Health Intelligence System

## Prerequisites

- Python 3.12 with [uv](https://docs.astral.sh/uv/) installed
- Node.js v18+
- A `.env` file in the **project root** containing at least:

```
DATABRICKS_HOST=<your-workspace>.azuredatabricks.net
DATABRICKS_HTTP_PATH=/sql/1.0/warehouses/<warehouse-id>
```

For the **OncoGrid AI agent** (FastAPI `POST /api/agent/chat` and the **Agent** screen in the UI), add:

```
ONCOGRID_AGENT_ENDPOINT=<model-serving-endpoint-name>
```

The backend calls this **Model Serving** endpoint via the Databricks SDK. That uses the same `DATABRICKS_HOST` plus a **personal access token (PAT)** (or other SDK-supported auth). Set `DATABRICKS_TOKEN` in `.env` for local development, or rely on a profile in `~/.databrickscfg`. This is **separate** from the SQL warehouse path: `databricks-sql-connector` uses **OAuth (browser)** for the warehouse, while the agent route uses the **token-driven REST** client to `POST /serving-endpoints/{name}/invocations`.

See [DATABRICKS_AGENT_RUNBOOK.md](../DATABRICKS_AGENT_RUNBOOK.md) for running notebook 05, deploying `defibrillating_databricks.cancer_models.oncogrid_agent`, and permissions.

## Backend

From the project root:

```bash
uv sync
uv run app/backend/main.py
```

API available at http://localhost:8003 — Swagger UI at http://localhost:8003/docs.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/states` | All distinct states in the OncoGrid view |
| GET | `/api/overview?state={state}` | Per-state cancer site overview + KPIs (`state=all` for map summary) |
| GET | `/api/cohorts?state={state}&cancer_site={site}` | Demographic risk cohorts |
| GET | `/forecasting/filters` | Available filter values for forecast dropdowns |
| GET | `/forecasting/series` | Historical + forecast series with confidence intervals |
| GET | `/forecasting/compare` | Side-by-side comparison for multiple states |
| POST | `/api/agent/chat` | Natural-language Q&A via the served UC agent (Llama 3.3, UC tools, Vector Search RAG) |

## Frontend

In a separate terminal:

```bash
cd app/frontend
npm install
npm run dev
```

Frontend available at http://localhost:5176.

### New dependencies installed

- `deck.gl` + `@deck.gl/react` + `@deck.gl/layers` — WebGL map layers
- `react-map-gl` + `maplibre-gl` — MapLibre base map (no API key required)
- `topojson-client` — converts US Atlas TopoJSON to GeoJSON for deck.gl
- `recharts` — bar and line charts
- `tailwindcss` — utility-first styling

## Notes

- Both backend and frontend must run simultaneously.
- The backend uses **Databricks OAuth** — a browser window opens on first connection.
- The Vite dev server proxies `/api`, `/forecasting`, and `/simulations` to `http://localhost:8003`, so no CORS config is needed during development.
- All cancer data queries target `defibrillating_databricks.cancer_data.oncogrid_query_view`.
