import math

from fastapi import APIRouter, HTTPException, Query

from app.backend.models.schemas import CohortRow, CohortsResponse
from app.backend.services.clients.databricks_client import databricks_client

import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["cohorts"])

_COHORTS_SQL = """
SELECT
    state,
    cancer_site,
    race,
    gender,
    predicted_high_risk,
    high_risk_probability,
    avg_forecasted_incidence_rate,
    oncogrid_priority
FROM defibrillating_databricks.cancer_data.oncogrid_query_view
WHERE state = '{state}'
  AND cancer_site = '{cancer_site}'
ORDER BY high_risk_probability DESC
"""


def _safe_float(val) -> float | None:
    try:
        if val is None or (isinstance(val, float) and math.isnan(val)):
            return None
        return float(val)
    except (TypeError, ValueError):
        return None


def _safe_bool(val) -> bool | None:
    if val is None:
        return None
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    if isinstance(val, str):
        return val.lower() in ("true", "1", "yes")
    return None


@router.get("/cohorts", response_model=CohortsResponse)
async def get_cohorts(
    state: str = Query(..., description="US state name"),
    cancer_site: str = Query(..., description="Cancer site name"),
):
    """Return demographic cohort risk profiles for a given state and cancer site."""
    try:
        clean_state = state.replace("'", "")
        clean_site = cancer_site.replace("'", "")
        sql = _COHORTS_SQL.format(state=clean_state, cancer_site=clean_site)
        df = databricks_client.query(sql)

        if df.empty:
            raise HTTPException(
                status_code=404,
                detail=f"No cohort data for state='{state}', cancer_site='{cancer_site}'",
            )

        cohorts: list[CohortRow] = []
        for _, r in df.iterrows():
            cohorts.append(
                CohortRow(
                    state=str(r["state"]),
                    cancer_site=str(r["cancer_site"]),
                    race=str(r["race"]),
                    gender=str(r["gender"]),
                    predicted_high_risk=_safe_bool(r.get("predicted_high_risk")),
                    high_risk_probability=_safe_float(r.get("high_risk_probability")),
                    avg_forecasted_incidence_rate=_safe_float(r.get("avg_forecasted_incidence_rate")),
                    oncogrid_priority=str(r["oncogrid_priority"]),
                )
            )

        return CohortsResponse(state=state, cancer_site=cancer_site, cohorts=cohorts)

    except HTTPException as e:
        logger.error(f"HTTPException: {e}")
        raise
    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e)) from e
