import math
import logging

import numpy as np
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
    nearest_facility_dist_km,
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

# ---------------------------------------------------------------------------
# CDC Social Vulnerability Index 2022 — tract-level placement query
#
# Called at request time with the set of selected state names. Returns census
# tract centroids (LATITUDE, LONGITUDE) and RPL_THEMES (0–1 composite
# vulnerability percentile rank) for use as the tract-level Z_disp signal.
#
# RPL_THEMES replaces the state-level z_disp_raw average: it measures
# vulnerability at the individual census tract level so machine placement
# can target the most under-resourced communities within each state, not
# just the most burdened states overall.
#
# Populated by notebooks/final_pipeline/05c_svi_npi_ingest.py.
# ---------------------------------------------------------------------------
_SVI_SQL_TEMPLATE = """
SELECT fips, latitude, longitude, rpl_themes, state, county, location
FROM defibrillating_databricks.cancer_data.svi_tracts
WHERE state IN ({placeholders})
  AND rpl_themes >= 0
"""

def _build_svi_sql(state_names: set[str]) -> str:
    """Build a parameterized SVI query for the given set of state names."""
    escaped = [s.replace("'", "''") for s in sorted(state_names)]
    placeholders = ", ".join(f"'{s}'" for s in escaped)
    return _SVI_SQL_TEMPLATE.format(placeholders=placeholders)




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


def _nearest_facility_dist_km(
    tract_lats: np.ndarray,
    tract_lons: np.ndarray,
    fac_lats: np.ndarray,
    fac_lons: np.ndarray,
) -> np.ndarray:
    """
    Vectorized Haversine: for each tract centroid find the distance (km) to
    the nearest facility.  Shapes: tracts (N,), facilities (M,) → result (N,).
    """
    R = 6371.0
    t_lat = np.radians(tract_lats[:, np.newaxis])   # (N, 1)
    t_lon = np.radians(tract_lons[:, np.newaxis])
    f_lat = np.radians(fac_lats[np.newaxis, :])     # (1, M)
    f_lon = np.radians(fac_lons[np.newaxis, :])

    dphi = f_lat - t_lat
    dlam = f_lon - t_lon
    a = np.sin(dphi / 2) ** 2 + np.cos(t_lat) * np.cos(f_lat) * np.sin(dlam / 2) ** 2
    dist = 2 * R * np.arcsin(np.sqrt(np.clip(a, 0, 1)))  # (N, M)
    return dist.min(axis=1)                                # (N,)


@router.post("/allocate", response_model=AllocationResponse)
async def allocate_machines(req: AllocationRequest):
    """
    Spatial allocation What-If simulator — global census tract scoring.

    1. Queries oncogrid_allocation_view for state-level Z_vol (macro forecast
       burden) for up to n_sites states.
    2. Queries svi_tracts for all census tracts in those states (~1,500/state).
    3. Scores every tract globally in one pass:
         Score = W_vol × Z_vol_state
               + W_disp × RPL_THEMES        (CDC SVI 0–1, tract-level)
               + W_dist × Z_dist_tract      (normalized Haversine to nearest facility)
       Distance is computed via vectorized numpy — no Python loops over tracts.
    4. Returns the global top total_machines tracts as AllocatedSite dots,
       each with machines_allocated = 1.  Machines go to wherever the data
       says they're needed most — no per-state quotas or caps.
    """
    try:
        # ── State-level Z_vol signal ────────────────────────────────────────
        df = databricks_client.query(_ALLOCATION_SQL)
        if df.empty:
            raise HTTPException(
                status_code=503,
                detail="oncogrid_allocation_view is empty — run 05b_spatial_allocation.py first.",
            )

        df["z_vol"] = _minmax_normalize(df["z_vol_raw"].fillna(0))
        df["z_disp"] = _minmax_normalize(df["z_disp_raw"].fillna(0))
        df["z_dist"] = 1.0 - _minmax_normalize(df["nearest_facility_dist_km"].fillna(0))
        df["score"]  = (
            req.w_vol  * df["z_vol"]
            + req.w_disp * df["z_disp"]
            + req.w_dist * df["z_dist"]
        )

        # Optionally limit geographic scope to the top n_sites states
        scope = (
            df.sort_values("score", ascending=False).head(req.n_sites)
            if req.n_sites < len(df) else df
        )
        # Build a state → metadata lookup for later annotation
        state_meta: dict[str, dict] = {
            str(row["state"]): row.to_dict()
            for _, row in scope.iterrows()
        }

        # ── Fetch oncology facility coordinates ─────────────────────────────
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
        fac_lats = np.array([f.latitude  for f in facility_list], dtype=np.float64)
        fac_lons = np.array([f.longitude for f in facility_list], dtype=np.float64)

        # ── Query SVI tracts for all selected states ─────────────────────────
        svi_df = databricks_client.query(_build_svi_sql(set(state_meta)))
        if svi_df.empty:
            raise HTTPException(
                status_code=503,
                detail="svi_tracts is empty — run 05c_svi_npi_ingest.py first.",
            )

        svi_df = svi_df.reset_index(drop=True)
        tract_lats = svi_df["latitude"].to_numpy(dtype=np.float64)
        tract_lons = svi_df["longitude"].to_numpy(dtype=np.float64)

        # ── Vectorized nearest-facility distance for every tract ─────────────
        if len(fac_lats) > 0:
            dist_km = _nearest_facility_dist_km(tract_lats, tract_lons, fac_lats, fac_lons)
        else:
            dist_km = np.zeros(len(svi_df))

        svi_df["dist_km"] = dist_km
        dist_min   = float(dist_km.min())
        dist_max   = float(dist_km.max())
        dist_range = (dist_max - dist_min) or 1.0
        svi_df["z_dist_tract"] = (dist_km - dist_min) / dist_range

        # ── Attach state-level Z_vol; score every tract globally ─────────────
        svi_df["z_vol_state"] = svi_df["state"].map(
            lambda s: state_meta[s]["z_vol"] if s in state_meta else 0.0
        )
        svi_df["tract_score"] = (
            req.w_vol  * svi_df["z_vol_state"]
            + req.w_disp * svi_df["rpl_themes"]
            + req.w_dist * svi_df["z_dist_tract"]
        )

        # ── Global sort → top total_machines tracts ──────────────────────────
        top_tracts = (
            svi_df.sort_values("tract_score", ascending=False)
            .head(req.total_machines)
            .reset_index(drop=True)
        )

        sites: list[AllocatedSite] = []
        for _, tr in top_tracts.iterrows():
            state = str(tr["state"])
            meta  = state_meta.get(state, {})
            sites.append(AllocatedSite(
                state=state,
                city=str(tr["location"]),
                longitude=float(tr["longitude"]),
                latitude=float(tr["latitude"]),
                h3_index=str(meta.get("h3_index", "")),
                score=round(float(tr["tract_score"]), 4),
                z_vol=round(float(tr["z_vol_state"]), 4),
                z_disp=round(float(tr["rpl_themes"]), 4),
                z_dist=round(float(tr["z_dist_tract"]), 4),
                z_vol_raw=_safe_float(meta.get("z_vol_raw")),
                z_disp_raw=_safe_float(meta.get("z_disp_raw")),
                nearest_facility_dist_km=round(float(tr["dist_km"]), 1),
                machines_allocated=1,
            ))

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
    """Return all NPI-sourced oncology facility locations for map overlay."""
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
