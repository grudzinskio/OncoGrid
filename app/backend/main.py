from fastapi import FastAPI

from app.backend.routers import clusters, forecasts, simulations

app = FastAPI(
    title="Cancer Data Intelligence API",
    description="Population health management intelligence system — forecasts, simulations, and clustering for cancer data.",
    version="0.1.0",
)

app.include_router(forecasts.router)
app.include_router(simulations.router)
app.include_router(clusters.router)


@app.get("/health")
async def health():
    return {"status": "ok"}
