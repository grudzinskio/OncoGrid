# OncoGrid AI — Backend

FastAPI backend for the OncoGrid population health intelligence app.

## Setup

### 1. Install dependencies

```bash
uv sync
```

### 2. Install the Databricks CLI

**Windows (PowerShell):**
```powershell
winget install Databricks.DatabricksCLI
```

**macOS:**
```bash
brew install databricks/tap/databricks
```

**Linux / WSL:**
```bash
curl -fsSL https://raw.githubusercontent.com/databricks/setup-cli/main/install.sh | sh
```

### 3. Authenticate with Databricks

```bash
databricks auth login --host https://dbc-42cdc781-8591.cloud.databricks.com
```

This opens your browser for OAuth login. Tokens are cached in `~/.databrickscfg` and auto-refresh.

| Connection | Library | Auth |
|---|---|---|
| SQL queries | `databricks-sql-connector` | Auto browser OAuth (no setup needed) |
| Agent chat | `databricks-sdk` | `~/.databrickscfg` (from step above) |

No PAT required — this project uses OAuth exclusively.

### 4. Environment variables

```bash
cp .env.example .env
```

Fill in `DATABRICKS_HTTP_PATH` (found in SQL Warehouse → Connection Details). Everything else is pre-filled.

### 5. Run

```bash
uvicorn app.backend.main:app --host localhost --port 8003 --reload
```

API docs: [http://localhost:8003/docs](http://localhost:8003/docs)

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
→ Add `ONCOGRID_AGENT_ENDPOINT=agents_defibrillating_databricks-cancer_models-oncogrid_agent` to `.env`

**Agent returns empty response**
→ Endpoint may still be deploying (\~15 min after `agents.deploy()`). Check the [endpoint page](https://dbc-42cdc781-8591.cloud.databricks.com/ml/endpoints/agents_defibrillating_databricks-cancer_models-oncogrid_agent).
