import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
import uvicorn

# Allow running this file directly with `python app/backend/main.py`.
ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.backend.routers import agent, cohorts, forecasting, geo_info, overview, simulations, states

app = FastAPI(
    title="OncoGrid AI — Population Health Intelligence API",
    description="Cancer resource planning intelligence: state forecasts, demographic risk profiles, and cohort analysis.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"],
)

app.include_router(states.router)
app.include_router(overview.router)
app.include_router(cohorts.router)
app.include_router(forecasting.router)
app.include_router(simulations.router)
app.include_router(geo_info.router)
app.include_router(agent.router)


@app.get("/")
async def root():
    return RedirectResponse(url="/docs")


@app.get("/health")
async def health():
    return {"status": "ok"}

if __name__ == "__main__":
    uvicorn.run("app.backend.main:app", host="localhost", port=8003, reload=True, log_level="debug")