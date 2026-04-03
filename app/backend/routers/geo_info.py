from fastapi import APIRouter, HTTPException

from app.backend.models.schemas import (
    AllAssignmentsResponse,
    ClusterOverviewResponse,
    ClusterSummary,
    StateClusterAssignment,
)
from app.backend.services.clients.databricks_client import databricks_client

import logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/geo-info", tags=["geo-info"])

METADATA_COLS = {
    "state", "cluster_id", "n_clusters", "silhouette_score", "trained_at",
}


def _row_to_assignment(row: dict) -> StateClusterAssignment:
    features = {k: float(v) for k, v in row.items() if k not in METADATA_COLS and v is not None}
    return StateClusterAssignment(
        state=row["state"],
        cluster_id=int(row["cluster_id"]),
        features=features,
    )


@router.get("/overview", response_model=ClusterOverviewResponse)
async def cluster_overview():
    """Cluster summaries with aggregate stats per cluster."""
    try:
        df = databricks_client.get_table("state_cluster_assignments")

        n_clusters = int(df["n_clusters"].iloc[0])
        sil_score = float(df["silhouette_score"].iloc[0])
        trained_at = df["trained_at"].iloc[0]

        clusters: list[ClusterSummary] = []
        for cid, group in df.groupby("cluster_id"):
            avg_mi = group["mortality_incidence_ratio"].mean() if "mortality_incidence_ratio" in group.columns else None
            avg_rdi = group["racial_disparity_index"].mean() if "racial_disparity_index" in group.columns else None
            avg_slope = group["trend_slope"].mean() if "trend_slope" in group.columns else None
            clusters.append(ClusterSummary(
                cluster_id=int(cid),
                states=sorted(group["state"].tolist()),
                avg_mortality_incidence_ratio=round(float(avg_mi), 4) if avg_mi is not None else None,
                avg_racial_disparity_index=round(float(avg_rdi), 4) if avg_rdi is not None else None,
                avg_trend_slope=round(float(avg_slope), 4) if avg_slope is not None else None,
            ))

        return ClusterOverviewResponse(
            n_clusters=n_clusters,
            silhouette_score=round(sil_score, 4),
            trained_at=trained_at,
            clusters=sorted(clusters, key=lambda c: c.cluster_id),
        )
        
    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e)) from e


@router.get("/assignments", response_model=AllAssignmentsResponse)
async def all_assignments():
    """All state cluster assignments with features."""
    try:
        df = databricks_client.get_table("state_cluster_assignments")

        return AllAssignmentsResponse(
            n_clusters=int(df["n_clusters"].iloc[0]),
            silhouette_score=round(float(df["silhouette_score"].iloc[0]), 4),
            trained_at=df["trained_at"].iloc[0],
            assignments=[_row_to_assignment(row) for _, row in df.iterrows()],
        )

    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e)) from e


@router.get("/assignments/{state}", response_model=StateClusterAssignment)
async def state_assignment(state: str):
    """Single state cluster assignment lookup."""
    try:
        df = databricks_client.get_table("state_cluster_assignments")
        match = df[df["state"].str.lower() == state.lower()]

        if match.empty:
            logger.error(f"State '{state}' not found")
            raise HTTPException(status_code=404, detail=f"State '{state}' not found")

        return _row_to_assignment(match.iloc[0].to_dict())

    except Exception as e:
        logger.error(f"Exception: {e}")
        raise HTTPException(status_code=500, detail=str(e)) from e