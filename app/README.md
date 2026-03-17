# Running the App

## Prerequisites

- Python 3.12 with [uv](https://docs.astral.sh/uv/) installed
- Node.js (v18+)
- A `.env` file in the project root with `DATABRICKS_HOST` and `DATABRICKS_HTTP_PATH`

## Backend

From the project root:

```bash
uv sync
uv run uvicorn app.backend.main:app --reload
```

The API will be available at http://localhost:8000 (Swagger UI at http://localhost:8000/docs).

## Frontend

In a separate terminal:

```bash
cd app/frontend
npm install
npm run dev
```

The frontend will be available at http://localhost:5173.

## Notes

- Both the backend and frontend must be running at the same time.
- The backend uses Databricks OAuth (browser-based login) — a browser window will open on first connection.
