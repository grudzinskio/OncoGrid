from fastapi import APIRouter, HTTPException, Query

from app.backend.models.schemas import (
    ForecastFilters,
    ForecastPoint,
    ForecastSeries,
)
from app.backend.services.clients.databricks_client import databricks_client

import logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/forecasting", tags=["forecasting"])


def _build_series(group_df, cluster_id: int | None) -> ForecastSeries:
    """Convert a filtered DataFrame group into a ForecastSeries."""
    row0 = group_df.iloc[0]
    points = [
        ForecastPoint(
            year=int(r["year"]),
            age_adjusted_rate=float(r["age_adjusted_rate"]),
            rate_lower=float(r["rate_lower"]) if r["rate_lower"] is not None and str(r["rate_lower"]) != "nan" else None,
            rate_upper=float(r["rate_upper"]) if r["rate_upper"] is not None and str(r["rate_upper"]) != "nan" else None,
            is_forecast=bool(r["is_forecast"]),
        )
        for _, r in group_df.sort_values("year").iterrows()
    ]
    return ForecastSeries(
        state=str(row0["state"]),
        cancer_site=str(row0["cancer_site"]),
        gender=str(row0["gender"]),
        best_model=str(row0["best_model"]),
        mae=float(row0["mae"]),
        cluster_id=cluster_id,
        data_points=points,
    )


def _get_cluster_id(state: str) -> int | None:
    """Look up cluster_id for a state from state_cluster_assignments."""
    try:
        df = databricks_client.get_table("state_cluster_assignments")
        match = df[df["state"].str.lower() == state.lower()]
        if not match.empty:
            return int(match.iloc[0]["cluster_id"])
    except Exception as e:
        logger.error(f"Exception: {e}")
        pass
    return None


@router.get("/filters", response_model=ForecastFilters)
async def forecast_filters():
    """Available filter values for forecast dropdowns."""
    try:
        df = databricks_client.get_table("state_forecasts")
        return ForecastFilters(
            states=sorted(df["state"].unique().tolist()),
            cancer_sites=sorted(df["cancer_site"].unique().tolist()),
            genders=sorted(df["gender"].unique().tolist()),
        )
    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e)) from e


@router.get("/series", response_model=ForecastSeries)
async def forecast_series(
    state: str = Query(..., description="US state name"),
    cancer_site: str = Query("All Cancer Sites Combined", description="Cancer site"),
    gender: str = Query("Male and Female", description="Gender filter"),
):
    """Single forecast series with historical + forecast + confidence intervals."""
    try:
        df = databricks_client.get_table("state_forecasts")

        mask = (
            (df["state"].str.lower() == state.lower())
            & (df["cancer_site"] == cancer_site)
            & (df["gender"] == gender)
        )
        filtered = df[mask]

        if filtered.empty:
            logger.error(f"No forecast found for state='{state}', cancer_site='{cancer_site}', gender='{gender}'")
            raise HTTPException(status_code=404, detail="No forecast found for the given parameters")

        cluster_id = _get_cluster_id(state)
        return _build_series(filtered, cluster_id)

    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e)) from e


@router.get("/compare", response_model=list[ForecastSeries])
async def forecast_compare(
    states: str = Query(..., description="Comma-separated state names (max 5)"),
    cancer_site: str = Query("All Cancer Sites Combined", description="Cancer site"),
    gender: str = Query("Male and Female", description="Gender filter"),
):
    """Side-by-side forecast comparison for multiple states."""
    try:
        state_list = [s.strip() for s in states.split(",")]
        if len(state_list) > 5:
            raise HTTPException(status_code=400, detail="Maximum 5 states for comparison")

        df = databricks_client.get_table("state_forecasts")

        results = []
        for state_name in state_list:
            mask = (
                (df["state"].str.lower() == state_name.lower())
                & (df["cancer_site"] == cancer_site)
                & (df["gender"] == gender)
            )
            filtered = df[mask]
            if filtered.empty:
                continue
            cluster_id = _get_cluster_id(state_name)
            results.append(_build_series(filtered, cluster_id))

        if not results:
            logger.error(f"No forecasts found for the given states: {state_list}")
            raise HTTPException(status_code=404, detail="No forecasts found for the given states")

        return results

    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e)) from e
