# OncoGrid AI — Population Health Intelligence System

## Prerequisites

- Python 3.12 with [uv](https://docs.astral.sh/uv/) installed
- Node.js v18+
- A `.env` file in the **project root** containing:

```
DATABRICKS_HOST=<your-workspace>.azuredatabricks.net
DATABRICKS_HTTP_PATH=/sql/1.0/warehouses/<warehouse-id>
```

## Backend

From the project root:

```bash
uv sync
uv run uvicorn app.backend.main:app --reload
```

API available at http://localhost:8000 — Swagger UI at http://localhost:8000/docs.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/states` | All distinct states in the OncoGrid view |
| GET | `/api/overview?state={state}` | Per-state cancer site overview + KPIs (`state=all` for map summary) |
| GET | `/api/cohorts?state={state}&cancer_site={site}` | Demographic risk cohorts |
| GET | `/forecasting/filters` | Available filter values for forecast dropdowns |
| GET | `/forecasting/series` | Historical + forecast series with confidence intervals |
| GET | `/forecasting/compare` | Side-by-side comparison for multiple states |

## Frontend

In a separate terminal:

```bash
cd app/frontend
npm install
npm run dev
```

Frontend available at http://localhost:5173.

### New dependencies installed

- `deck.gl` + `@deck.gl/react` + `@deck.gl/layers` — WebGL map layers
- `react-map-gl` + `maplibre-gl` — MapLibre base map (no API key required)
- `topojson-client` — converts US Atlas TopoJSON to GeoJSON for deck.gl
- `recharts` — bar and line charts
- `tailwindcss` — utility-first styling

## Notes

- Both backend and frontend must run simultaneously.
- The backend uses **Databricks OAuth** — a browser window opens on first connection.
- The Vite dev server proxies `/api` and `/forecasting` to `http://localhost:8000`, so no CORS config is needed during development.
- All cancer data queries target `defibrillating_databricks.cancer_data.oncogrid_query_view`.
