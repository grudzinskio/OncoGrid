import math
import logging

import pandas as pd
from fastapi import APIRouter, HTTPException

from app.backend.models.schemas import (
    AllocationRequest,
    AllocationResponse,
    AllocatedSite,
    FacilityLocation,
)
from app.backend.services.clients.databricks_client import databricks_client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/simulations", tags=["simulations"])

_ALLOCATION_SQL = """
SELECT
    state,
    longitude,
    latitude,
    h3_index,
    nearest_facility_dist_h3,
    z_vol_raw,
    z_disp_raw,
    n_cohorts
FROM defibrillating_databricks.cancer_data.oncogrid_allocation_view
"""

_FACILITIES_SQL = """
SELECT facility_name, state, longitude, latitude
FROM defibrillating_databricks.cancer_data.screening_facilities
ORDER BY state, facility_name
"""


def _safe_float(val) -> float | None:
    try:
        if val is None or (isinstance(val, float) and math.isnan(val)):
            return None
        return float(val)
    except (TypeError, ValueError):
        return None


def _minmax_normalize(series: pd.Series) -> pd.Series:
    """Min-max normalize a pandas Series to [0, 1]. Returns 0.5 if range is zero."""
    lo, hi = series.min(), series.max()
    if hi == lo:
        return pd.Series([0.5] * len(series), index=series.index)
    return (series - lo) / (hi - lo)


def _distribute_machines(scores: pd.Series, total: int) -> list[int]:
    """
    Distribute `total` machines proportionally to scores.
    Rounding remainder (from floor) is awarded to the highest-scoring site
    so the returned integers always sum exactly to `total`.
    """
    if scores.sum() == 0:
        per = total // len(scores)
        result = [per] * len(scores)
        result[0] += total - sum(result)
        return result

    raw = scores / scores.sum() * total
    floored = raw.apply(math.floor).astype(int).tolist()
    remainder = total - sum(floored)
    # Distribute remainder to sites with largest fractional parts
    fractions = (raw - raw.apply(math.floor)).tolist()
    indices_by_fraction = sorted(range(len(fractions)), key=lambda i: -fractions[i])
    for i in range(remainder):
        floored[indices_by_fraction[i]] += 1
    return floored


@router.post("/allocate", response_model=AllocationResponse)
async def allocate_machines(req: AllocationRequest):
    """
    Spatial allocation What-If simulator.

    Queries oncogrid_allocation_view for pre-computed Z components per state,
    normalizes each component across all states (min-max), applies the
    user-supplied W weights to produce a composite score:

        Score = (W_vol × Z_vol) + (W_disp × Z_disp) + (W_dist × Z_dist)

    Where Z_dist is *inverted* (1 − normalized distance) so that states
    farther from existing facilities score higher on this dimension.

    Returns the top n_sites states with per-state machines_allocated counts
    that sum exactly to total_machines.
    """
    try:
        df = databricks_client.query(_ALLOCATION_SQL)
        if df.empty:
            raise HTTPException(
                status_code=503,
                detail="oncogrid_allocation_view is empty — run 05b_spatial_allocation.py first.",
            )

        # Normalize each Z component across all states
        df["z_vol"]  = _minmax_normalize(df["z_vol_raw"].fillna(0))
        df["z_disp"] = _minmax_normalize(df["z_disp_raw"].fillna(0))
        # Distance is inverted: farther from facilities → higher allocation need
        df["z_dist"] = 1.0 - _minmax_normalize(df["nearest_facility_dist_h3"].fillna(0))

        df["score"] = (
            req.w_vol  * df["z_vol"]
            + req.w_disp * df["z_disp"]
            + req.w_dist * df["z_dist"]
        )

        top = (
            df.sort_values("score", ascending=False)
            .head(req.n_sites)
            .reset_index(drop=True)
        )

        machines = _distribute_machines(top["score"], req.total_machines)

        facilities_df = databricks_client.query(_FACILITIES_SQL)
        facility_list = [
            FacilityLocation(
                facility_name=str(r["facility_name"]),
                state=str(r["state"]),
                longitude=float(r["longitude"]),
                latitude=float(r["latitude"]),
            )
            for _, r in facilities_df.iterrows()
        ]

        sites: list[AllocatedSite] = []
        for i, (_, row) in enumerate(top.iterrows()):
            sites.append(
                AllocatedSite(
                    state=str(row["state"]),
                    longitude=float(row["longitude"]),
                    latitude=float(row["latitude"]),
                    h3_index=str(row["h3_index"]),
                    score=round(float(row["score"]), 4),
                    z_vol=round(float(row["z_vol"]), 4),
                    z_disp=round(float(row["z_disp"]), 4),
                    z_dist=round(float(row["z_dist"]), 4),
                    z_vol_raw=_safe_float(row.get("z_vol_raw")),
                    z_disp_raw=_safe_float(row.get("z_disp_raw")),
                    nearest_facility_dist_h3=(
                        int(row["nearest_facility_dist_h3"])
                        if row.get("nearest_facility_dist_h3") is not None
                        else None
                    ),
                    machines_allocated=machines[i],
                )
            )

        return AllocationResponse(
            sites=sites,
            facilities=facility_list,
            weights={"w_vol": req.w_vol, "w_disp": req.w_disp, "w_dist": req.w_dist},
            total_machines=req.total_machines,
            n_requested=req.n_sites,
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Simulation error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/facilities", response_model=list[FacilityLocation])
async def get_facilities():
    """Return all seeded NCI screening facility locations for map overlay."""
    try:
        df = databricks_client.query(_FACILITIES_SQL)
        return [
            FacilityLocation(
                facility_name=str(r["facility_name"]),
                state=str(r["state"]),
                longitude=float(r["longitude"]),
                latitude=float(r["latitude"]),
            )
            for _, r in df.iterrows()
        ]
    except Exception as e:
        logger.error(f"Facilities error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
