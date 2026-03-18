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


# Forecasting models

class ForecastPoint(BaseModel):
    year: int
    age_adjusted_rate: float
    rate_lower: float | None
    rate_upper: float | None
    is_forecast: bool


class ForecastSeries(BaseModel):
    state: str
    cancer_site: str
    gender: str
    best_model: str
    mae: float
    cluster_id: int | None
    data_points: list[ForecastPoint]


class ForecastFilters(BaseModel):
    states: list[str]
    cancer_sites: list[str]
    genders: list[str]
