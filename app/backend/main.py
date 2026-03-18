from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from app.backend.routers import geo_info, forecasting, simulations

app = FastAPI(
    title="Cancer Data Intelligence API",
    description="Population health management intelligence system — forecasting, simulations, and clustering for cancer data.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(forecasting.router)
app.include_router(simulations.router)
app.include_router(geo_info.router)


@app.get("/")
async def root():
    return RedirectResponse(url="/docs")


@app.get("/health")
async def health():
    return {"status": "ok"}
