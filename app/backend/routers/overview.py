import math

from fastapi import APIRouter, HTTPException, Query

from app.backend.models.schemas import (
    AllStatesOverviewResponse,
    OverviewResponse,
    OverviewRow,
    PRIORITY_ORDER,
    StateSummary,
)
from app.backend.services.clients.databricks_client import databricks_client

import logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["overview"])

# Per-cancer-site rows for a single state (aggregate race/gender for volume KPIs).
_DETAIL_SQL = """
SELECT
    iv.cancer_site,
    iv.oncogrid_priority,
    iv.avg_forecasted_incidence_rate,
    sp.population,
    ROUND((iv.avg_forecasted_incidence_rate / 100000.0) * sp.population)       AS projected_patients,
    CEIL((iv.avg_forecasted_incidence_rate / 100000.0) * sp.population / 3000) AS machines_needed
FROM defibrillating_databricks.cancer_data.oncogrid_query_view iv
LEFT JOIN (
    SELECT state, MAX(population) AS population
    FROM defibrillating_databricks.cancer_data.states_incidence_mortality
    WHERE race = 'All Races' AND gender = 'Male and Female'
    GROUP BY state
) sp ON iv.state = sp.state
WHERE iv.state = '{state}'
  AND iv.race   = 'All Races'
  AND iv.gender = 'Male and Female'
GROUP BY iv.cancer_site, iv.oncogrid_priority, iv.avg_forecasted_incidence_rate, sp.population
ORDER BY machines_needed DESC NULLS LAST
"""

# Count of GBC-flagged high-risk demographic cohorts for a single state.
# Uses predicted_high_risk directly from the scored table (via the view) —
# not oncogrid_priority which requires BOTH high volume AND high model score.
# This reflects the true ~25% model positive rate.
_HIGH_PRIORITY_COUNT_SQL = """
SELECT COUNT(*) AS hp_count
FROM defibrillating_databricks.cancer_data.oncogrid_query_view
WHERE state = '{state}'
  AND predicted_high_risk = 1
  AND race  != 'All Races'
  AND gender != 'Male and Female'
"""

# All states — aggregate rows only (for map coloring + tooltip KPIs).
_ALL_STATES_SQL = """
SELECT
    iv.state,
    iv.cancer_site,
    iv.oncogrid_priority,
    ROUND((iv.avg_forecasted_incidence_rate / 100000.0) * sp.population)       AS projected_patients,
    CEIL((iv.avg_forecasted_incidence_rate / 100000.0) * sp.population / 3000) AS machines_needed
FROM defibrillating_databricks.cancer_data.oncogrid_query_view iv
LEFT JOIN (
    SELECT state, MAX(population) AS population
    FROM defibrillating_databricks.cancer_data.states_incidence_mortality
    WHERE race = 'All Races' AND gender = 'Male and Female'
    GROUP BY state
) sp ON iv.state = sp.state
WHERE iv.race   = 'All Races'
  AND iv.gender = 'Male and Female'
"""

# GBC-flagged high-risk cohort counts per state (predicted_high_risk = 1).
_ALL_STATES_HP_SQL = """
SELECT state, COUNT(*) AS hp_count
FROM defibrillating_databricks.cancer_data.oncogrid_query_view
WHERE predicted_high_risk = 1
  AND race  != 'All Races'
  AND gender != 'Male and Female'
GROUP BY state
"""


def _safe_int(val) -> int | None:
    try:
        if val is None or (isinstance(val, float) and math.isnan(val)):
            return None
        return int(val)
    except (TypeError, ValueError):
        return None


def _safe_float(val) -> float | None:
    try:
        if val is None or (isinstance(val, float) and math.isnan(val)):
            return None
        return float(val)
    except (TypeError, ValueError):
        return None


@router.get("/overview")
async def get_overview(state: str = Query("all", description="State name or 'all' for map summary")):
    """
    Single-state: returns OverviewResponse with per-cancer-site rows and KPI totals.
    high_priority_count reflects actual GBC-flagged demographic cohorts (not aggregate rows).
    state=all: returns AllStatesOverviewResponse with one StateSummary per state.
    """
    try:
        if state.lower() == "all":
            return await _all_states_overview()
        return await _single_state_overview(state)
    except HTTPException as e:
        logger.error(f"HTTPException: {e}")
        raise
    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e))


async def _single_state_overview(state: str) -> OverviewResponse:
    clean = state.replace("'", "")

    df = databricks_client.query(_DETAIL_SQL.format(state=clean))
    if df.empty:
        raise HTTPException(status_code=404, detail=f"No data found for state '{state}'")

    # Real HIGH_PRIORITY count: specific demographic cohorts flagged by GBC model
    hp_df = databricks_client.query(_HIGH_PRIORITY_COUNT_SQL.format(state=clean))
    high_priority = int(hp_df.iloc[0]["hp_count"]) if not hp_df.empty else 0

    rows: list[OverviewRow] = []
    for _, r in df.iterrows():
        rows.append(
            OverviewRow(
                cancer_site=str(r["cancer_site"]),
                oncogrid_priority=str(r["oncogrid_priority"]),
                avg_forecasted_incidence_rate=_safe_float(r.get("avg_forecasted_incidence_rate")),
                population=_safe_int(r.get("population")),
                projected_patients=_safe_int(r.get("projected_patients")),
                machines_needed=_safe_int(r.get("machines_needed")),
            )
        )

    total_patients = sum(r.projected_patients or 0 for r in rows)
    total_machines = sum(r.machines_needed or 0 for r in rows)

    return OverviewResponse(
        state=state,
        cancer_sites=rows,
        total_projected_patients=total_patients,
        total_machines_needed=total_machines,
        high_priority_count=high_priority,
    )


async def _all_states_overview() -> AllStatesOverviewResponse:
    df = databricks_client.query(_ALL_STATES_SQL)
    hp_df = databricks_client.query(_ALL_STATES_HP_SQL)

    if df.empty:
        return AllStatesOverviewResponse(states=[])

    # Build per-state HIGH_PRIORITY counts from demographic cohort query
    hp_map: dict[str, int] = {}
    if not hp_df.empty:
        for _, r in hp_df.iterrows():
            hp_map[str(r["state"])] = int(r["hp_count"])

    summaries: list[StateSummary] = []
    for state_name, group in df.groupby("state"):
        worst = min(
            group["oncogrid_priority"].tolist(),
            key=lambda p: PRIORITY_ORDER.get(str(p), 99),
        )
        total_machines = int(
            group["machines_needed"].apply(lambda v: _safe_int(v) or 0).sum()
        )
        hp_count = hp_map.get(str(state_name), 0)
        summaries.append(
            StateSummary(
                state=str(state_name),
                worst_priority=str(worst),
                total_machines_needed=total_machines,
                high_priority_count=hp_count,
            )
        )

    summaries.sort(key=lambda s: s.state)
    return AllStatesOverviewResponse(states=summaries)
