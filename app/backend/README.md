# OncoGrid AI — Backend

FastAPI backend for the OncoGrid population health intelligence app.

## Setup (one-time)

### 1. Install Python dependencies

```bash
uv sync
```

### 2. Install the Databricks CLI

The **new** Databricks CLI is a standalone binary (not a pip package). Install it once:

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

Verify it installed correctly:
```bash
databricks --version
# Should show something like: Databricks CLI v0.200+
```

> **Note:** If you have the old legacy CLI (`databricks-cli` pip package, v0.18), uninstall it first:  
> `pip uninstall databricks-cli` or `uv remove databricks-cli && uv sync`

### 3. Authenticate with Databricks

```bash
databricks auth login --host https://dbc-42cdc781-8591.cloud.databricks.com
```

This opens your browser for a standard OAuth login. Tokens are cached in `~/.databrickscfg` and auto-refresh — you only need to do this once.

The backend uses two Databricks connections:

| Connection | Library | Auth |
|---|---|---|
| SQL queries | `databricks-sql-connector` | Auto browser OAuth (no setup needed) |
| Agent chat | `databricks-sdk` | Reads from `~/.databrickscfg` (set up above) |

> **No PAT required.** This project uses OAuth exclusively. Do not set `DATABRICKS_TOKEN`.

### 4. Set environment variables

```bash
cp .env.example .env
```

Then fill in `DATABRICKS_HTTP_PATH` (found in your SQL Warehouse → Connection Details).

The other values are pre-filled:

| Variable | Default | Notes |
|---|---|---|
| `DATABRICKS_HOST` | `dbc-42cdc781-8591.cloud.databricks.com` | Already set |
| `ONCOGRID_AGENT_ENDPOINT` | `agents_defibrillating_databricks-cancer_models-oncogrid_agent` | Already set |
| `DATABRICKS_HTTP_PATH` | *(empty — you fill this in)* | SQL Warehouse connection details |

### 5. Run the app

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

**"No such command 'auth'"**  
→ You have the old legacy CLI. Uninstall it (`pip uninstall databricks-cli`) and install the new one (see step 2).

**"ONCOGRID_AGENT_ENDPOINT is not set"**  
→ Add `ONCOGRID_AGENT_ENDPOINT=agents_defibrillating_databricks-cancer_models-oncogrid_agent` to your `.env`

**Agent returns empty response**  
→ The endpoint may still be deploying (~15 min after `agents.deploy()`). Check the [endpoint page](https://dbc-42cdc781-8591.cloud.databricks.com/ml/endpoints/agents_defibrillating_databricks-cancer_models-oncogrid_agent).
