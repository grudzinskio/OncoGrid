from datetime import datetime

from pydantic import BaseModel


class StateClusterAssignment(BaseModel):
    state: str
    cluster_id: int
    features: dict[str, float]


class ClusterSummary(BaseModel):
    cluster_id: int
    states: list[str]
    avg_mortality_incidence_ratio: float | None
    avg_racial_disparity_index: float | None
    avg_trend_slope: float | None


class ClusterOverviewResponse(BaseModel):
    n_clusters: int
    silhouette_score: float
    trained_at: datetime
    clusters: list[ClusterSummary]


class AllAssignmentsResponse(BaseModel):
    n_clusters: int
    silhouette_score: float
    trained_at: datetime
    assignments: list[StateClusterAssignment]
