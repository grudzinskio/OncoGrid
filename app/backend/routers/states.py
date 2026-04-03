from fastapi import APIRouter, HTTPException

from app.backend.models.schemas import StatesResponse
from app.backend.services.clients.databricks_client import databricks_client

import logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["states"])



@router.get("/states", response_model=StatesResponse)
async def get_states():
    """Return all distinct states present in the OncoGrid query view."""
    try:
        df = databricks_client.query(
            "SELECT DISTINCT state "
            "FROM defibrillating_databricks.cancer_data.oncogrid_query_view "
            "ORDER BY state"
        )
        return StatesResponse(states=df["state"].tolist())
        
    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e))
