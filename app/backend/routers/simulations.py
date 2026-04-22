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
QUALIFY ROW_NUMBER() OVER (PARTITION BY state ORDER BY rpl_themes DESC) <= {per_state}
"""

def _build_svi_sql(state_names: set[str], per_state: int = 200) -> str:
    """
    Build a parameterized SVI query.

    per_state caps how many tracts are pulled per state (ordered by vulnerability
    desc) so the backend never loads all ~83k tracts into memory.  The Haversine
    matrix is (N_tracts × N_facilities); keeping N_tracts ≤ per_state × n_states
    prevents the 176 MB allocation that caused crashes at default settings.
    """
    escaped = [s.replace("'", "''") for s in sorted(state_names)]
    placeholders = ", ".join(f"'{s}'" for s in escaped)
    return _SVI_SQL_TEMPLATE.format(placeholders=placeholders, per_state=per_state)


# ---------------------------------------------------------------------------
# Model-derived machine budget — machines_needed per state
#
# Reuses the same formula as the Resource Planner overview:
#   machines_needed = CEIL(incidence_rate / 100_000 × population / 3_000)
# summed across all cancer sites for the All Races / Male and Female aggregate.
#
# This is the pipeline's actual epidemiological need estimate, not a relative
# score.  We scale it to sum to req.total_machines (the user's fleet size) so
# the simulator respects the real cancer burden distribution across states.
# ---------------------------------------------------------------------------
_STATE_BUDGET_SQL_TEMPLATE = """
SELECT
    iv.state,
    COALESCE(
        SUM(CEIL((iv.avg_forecasted_incidence_rate / 100000.0) * sp.population / 3000)),
        0
    ) AS machines_needed
FROM defibrillating_databricks.cancer_data.oncogrid_query_view iv
LEFT JOIN (
    SELECT state, MAX(population) AS population
    FROM defibrillating_databricks.cancer_data.states_incidence_mortality
    WHERE race = 'All Races' AND gender = 'Male and Female'
    GROUP BY state
) sp ON iv.state = sp.state
WHERE iv.race   = 'All Races'
  AND iv.gender = 'Male and Female'
  AND iv.state IN ({placeholders})
GROUP BY iv.state
"""

def _build_budget_sql(state_names: set[str]) -> str:
    escaped = [s.replace("'", "''") for s in sorted(state_names)]
    placeholders = ", ".join(f"'{s}'" for s in escaped)
    return _STATE_BUDGET_SQL_TEMPLATE.format(placeholders=placeholders)




def _greedy_spatial_select(
    df: pd.DataFrame,
    n: int,
    min_dist_km: float = 25.0,
) -> pd.DataFrame:
    """
    Greedy max-coverage selection.

    Iterates over df (assumed pre-sorted by score descending) and keeps a tract
    only if it is at least min_dist_km from every already-selected tract.
    This prevents adjacent census tracts from consuming the entire machine
    budget in a single dense metro area (e.g. Bronx tracts stacked on top of
    each other).

    Returns a DataFrame of up to n rows.  Falls back to returning the top-n
    without deduplication if fewer than n rows survive the distance filter.
    """
    R = 6371.0
    lats = np.radians(df["latitude"].to_numpy(dtype=np.float64))
    lons = np.radians(df["longitude"].to_numpy(dtype=np.float64))

    sel_idx: list[int] = []
    sel_lats = np.empty(n, dtype=np.float64)
    sel_lons = np.empty(n, dtype=np.float64)
    k = 0

    for i in range(len(df)):
        if k >= n:
            break
        if k > 0:
            dphi = lats[i] - sel_lats[:k]
            dlam = lons[i] - sel_lons[:k]
            a = (
                np.sin(dphi / 2) ** 2
                + np.cos(lats[i]) * np.cos(sel_lats[:k]) * np.sin(dlam / 2) ** 2
            )
            if (2 * R * np.arcsin(np.sqrt(np.clip(a, 0, 1)))).min() < min_dist_km:
                continue
        sel_idx.append(i)
        sel_lats[k] = lats[i]
        sel_lons[k] = lons[i]
        k += 1

    result = df.iloc[sel_idx].reset_index(drop=True)
    if len(result) < n:
        # Not enough spread-out candidates — fill remainder from unselected rows
        already = set(sel_idx)
        extra = df.iloc[[i for i in range(len(df)) if i not in already]].head(n - len(result))
        result = pd.concat([result, extra], ignore_index=True)
    return result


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
    Spatial allocation What-If simulator — model budget + weighted tract placement.

    State budget (how many machines each state gets):
      Uses the pipeline's own machines_needed formula from oncogrid_query_view —
        CEIL(avg_forecasted_incidence_rate / 100k × population / 3000)
      summed across all cancer sites per state, then scaled to total_machines
      via largest-remainder (Hamilton) rounding.  This is the same figure shown
      in the Resource Planner table — the real epidemiological machine demand.

    Within-state tract placement (where in each state machines go):
      Scores every CDC SVI census tract inside the state:
        Tract score = W_vol×Z_vol_state + W_disp×RPL_THEMES + W_dist×Z_dist_tract
      Then greedily selects the top N tracts ensuring ≥25 km between sites so
      the budget isn't consumed by adjacent census tracts in a single metro.

    The weight sliders (w_vol, w_disp, w_dist) control within-state tract
    placement; the state machine counts come directly from the cancer model.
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
        # per_state caps SQL rows to avoid an oversized Haversine matrix.
        # We pull generously (3× machines, min 200) so spatial dedup still has
        # enough candidates to place all machines without crowding.
        n_states  = max(1, len(state_meta))
        per_state = max(200, (req.total_machines * 3) // n_states)
        svi_df = databricks_client.query(_build_svi_sql(set(state_meta), per_state=per_state))
        if svi_df.empty:
            raise HTTPException(
                status_code=503,
                detail="svi_tracts is empty — run 05c_svi_npi_ingest.py first.",
            )

        # Drop tracts with missing coordinates before the distance matrix is built.
        # Some states (e.g. Connecticut) have rows in svi_tracts where latitude /
        # longitude is NULL; a single NaN propagates through the Haversine and
        # makes dist_min = NaN, which then zeros out z_dist_tract for every tract.
        svi_df = svi_df.dropna(subset=["latitude", "longitude"]).reset_index(drop=True)
        tract_lats = svi_df["latitude"].to_numpy(dtype=np.float64)
        tract_lons = svi_df["longitude"].to_numpy(dtype=np.float64)

        # ── Vectorized nearest-facility distance for every tract ─────────────
        if len(fac_lats) > 0:
            dist_km = _nearest_facility_dist_km(tract_lats, tract_lons, fac_lats, fac_lons)
        else:
            dist_km = np.zeros(len(svi_df))

        svi_df["dist_km"] = dist_km
        # Use nanmin/nanmax so any residual NaN rows don't corrupt the normalization
        # range for the clean tracts.
        dist_min   = float(np.nanmin(dist_km)) if len(dist_km) else 0.0
        dist_max   = float(np.nanmax(dist_km)) if len(dist_km) else 1.0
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

        # ── Model-derived machine budget per state ────────────────────────────
        # Query the same machines_needed formula used in the Resource Planner:
        #   CEIL(incidence_rate / 100k × population / 3000) summed per state.
        # Scale those raw needs proportionally so the fleet totals total_machines,
        # using largest-remainder rounding so the sum is exact.
        budget_df  = databricks_client.query(_build_budget_sql(set(state_meta)))
        budget_map: dict[str, int] = {
            str(r["state"]): max(1, int(r["machines_needed"] or 1))
            for _, r in budget_df.iterrows()
        }
        # Ensure every scoped state has a non-zero budget even if data is missing
        for s in state_meta:
            budget_map.setdefault(s, 1)

        total_raw = sum(budget_map.values()) or 1
        raw_alloc  = {s: budget_map[s] / total_raw * req.total_machines for s in budget_map}
        floor_alloc: dict[str, int] = {s: int(v) for s, v in raw_alloc.items()}
        remainder = req.total_machines - sum(floor_alloc.values())
        for s in sorted(budget_map, key=lambda s: raw_alloc[s] - floor_alloc[s], reverse=True)[:remainder]:
            floor_alloc[s] += 1

        # Drop any tracts where scoring produced NaN (missing state mapping, etc.)
        svi_df = svi_df.dropna(subset=["tract_score", "latitude", "longitude"])

        # ── Per-state tract selection with spatial dedup ──────────────────────
        # For each state, pick the top floor_alloc[state] tracts by tract_score,
        # ensuring no two selected tracts are within 25 km of each other.
        selected_parts: list[pd.DataFrame] = []
        for state_name, n_machines in floor_alloc.items():
            if n_machines == 0:
                continue
            state_tracts = (
                svi_df[svi_df["state"] == state_name]
                .sort_values("tract_score", ascending=False)
                .reset_index(drop=True)
            )
            if state_tracts.empty:
                continue
            selected_parts.append(
                _greedy_spatial_select(state_tracts, n=n_machines, min_dist_km=25.0)
            )

        top_tracts = (
            pd.concat(selected_parts, ignore_index=True)
            .sort_values("tract_score", ascending=False)
            .reset_index(drop=True)
            if selected_parts else pd.DataFrame(columns=svi_df.columns)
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
                score=round(_safe_float(tr["tract_score"]) or 0.0, 4),
                z_vol=round(_safe_float(tr["z_vol_state"]) or 0.0, 4),
                z_disp=round(_safe_float(tr["rpl_themes"]) or 0.0, 4),
                z_dist=round(_safe_float(tr["z_dist_tract"]) or 0.0, 4),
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
