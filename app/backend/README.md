# OncoGrid AI — Backend

FastAPI backend for the OncoGrid population health intelligence app.

## Setup (one-time)

### 1. Install dependencies

```bash
uv sync
```

### 2. Configure Databricks authentication

The backend uses two types of Databricks connections:

| Connection | Library | Auth method |
|---|---|---|
| SQL queries (warehouse) | `databricks-sql-connector` | Auto browser OAuth (`auth_type="databricks-oauth"`) |
| Agent endpoint (model serving) | `databricks-sdk` | CLI OAuth profile (`~/.databrickscfg`) |

The SQL connector opens a browser tab automatically on first use — no setup needed.

The SDK (used for the agent chat endpoint) needs a one-time CLI login to cache OAuth tokens:

```bash
databricks auth login --host https://dbc-42cdc781-8591.cloud.databricks.com
```

`databricks-cli` is already included in the project dependencies via `uv sync`.

This opens your browser for a standard Databricks login. After authenticating, tokens are cached in `~/.databrickscfg` and auto-refresh — you won't need to do this again unless the refresh token expires.

> **No PAT required.** This project uses OAuth exclusively. Do not set `DATABRICKS_TOKEN`.

### 3. Set environment variables

Copy the example env file and fill in the values:

```bash
cp .env.example .env
```

Required variables:

| Variable | Value | Notes |
|---|---|---|
| `DATABRICKS_HOST` | `dbc-42cdc781-8591.cloud.databricks.com` | No `https://` prefix needed |
| `DATABRICKS_HTTP_PATH` | *(your SQL warehouse HTTP path)* | Found in SQL Warehouse connection details |
| `ONCOGRID_AGENT_ENDPOINT` | `agents_defibrillating_databricks-cancer_models-oncogrid_agent` | The deployed agent serving endpoint |

### 4. Run the app

```bash
python -m app.backend.main
# or:
uvicorn app.backend.main:app --host localhost --port 8003 --reload
```

The API docs are at [http://localhost:8003/docs](http://localhost:8003/docs).

## API Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check |
| `POST` | `/api/agent/chat` | Chat with the OncoGrid AI agent |
| `GET` | `/api/states/...` | State-level cancer data |
| `GET` | `/api/overview/...` | Overview statistics |
| `GET` | `/api/cohorts/...` | Demographic cohort analysis |
| `GET` | `/api/forecasting/...` | Incidence forecasts |
| `POST` | `/api/simulations/...` | Resource allocation simulations |

## Architecture

```
request → FastAPI router → service layer → Databricks
                                            ├── SQL Warehouse (databricks-sql-connector, OAuth U2U)
                                            └── Model Serving (databricks-sdk, OAuth via CLI profile)
```

## Troubleshooting

**"cannot configure default credentials"**
→ Run `databricks auth login --host https://dbc-42cdc781-8591.cloud.databricks.com`

**"ONCOGRID_AGENT_ENDPOINT is not set"**
→ Add `ONCOGRID_AGENT_ENDPOINT=agents_defibrillating_databricks-cancer_models-oncogrid_agent` to your `.env`

**Agent returns empty response**
→ The model serving endpoint may still be deploying (takes ~15 min after `agents.deploy()`). Check status at the [endpoint page](https://dbc-42cdc781-8591.cloud.databricks.com/ml/endpoints/agents_defibrillating_databricks-cancer_models-oncogrid_agent).
