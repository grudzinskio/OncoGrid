from datetime import datetime

from pydantic import BaseModel


# ---------------------------------------------------------------------------
# Cluster / geo-info (used by geo_info.py router)
# ---------------------------------------------------------------------------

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


# ---------------------------------------------------------------------------
# Forecasting (keep as-is)
# ---------------------------------------------------------------------------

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


# ---------------------------------------------------------------------------
# States
# ---------------------------------------------------------------------------

class StatesResponse(BaseModel):
    states: list[str]


# ---------------------------------------------------------------------------
# Overview — single state
# ---------------------------------------------------------------------------

class OverviewRow(BaseModel):
    cancer_site: str
    oncogrid_priority: str
    avg_forecasted_incidence_rate: float | None
    population: int | None
    projected_patients: int | None
    machines_needed: int | None


class TopRiskCohort(BaseModel):
    cancer_site: str
    race: str
    gender: str
    oncogrid_priority: str
    high_risk_probability: float | None
    mortality_to_incidence_ratio: float | None


class OverviewResponse(BaseModel):
    state: str
    cancer_sites: list[OverviewRow]
    total_projected_patients: int
    total_machines_needed: int
    high_priority_count: int
    top_risk_cohorts: list[TopRiskCohort]


# ---------------------------------------------------------------------------
# Overview — all states (for map coloring)
# ---------------------------------------------------------------------------

PRIORITY_ORDER = {
    "HIGH_PRIORITY": 0,
    "DEMOGRAPHIC_GAP": 1,
    "VOLUME_ONLY": 2,
    "STANDARD": 3,
}


class StateSummary(BaseModel):
    state: str
    worst_priority: str
    total_machines_needed: int
    high_priority_count: int


class AllStatesOverviewResponse(BaseModel):
    states: list[StateSummary]


# ---------------------------------------------------------------------------
# Cohorts
# ---------------------------------------------------------------------------

class CohortRow(BaseModel):
    state: str
    cancer_site: str
    race: str
    gender: str
    is_high_risk_gap: bool | None
    predicted_high_risk: bool | None
    high_risk_probability: float | None
    avg_forecasted_incidence_rate: float | None
    forecast_growth_category: str | None
    oncogrid_priority: str
    incidence_rate: float | None
    mortality_rate: float | None
    mortality_to_incidence_ratio: float | None


class CohortsResponse(BaseModel):
    state: str
    cancer_site: str
    cohorts: list[CohortRow]


# ---------------------------------------------------------------------------
# Simulations — What-If spatial allocation
# ---------------------------------------------------------------------------

class AllocationRequest(BaseModel):
    w_vol: float = 0.33
    w_disp: float = 0.33
    w_dist: float = 0.34
    n_sites: int = 48
    total_machines: int = 300
    cancer_site: str | None = None


class AllocatedSite(BaseModel):
    state: str
    city: str | None = None
    longitude: float
    latitude: float
    h3_index: str
    score: float
    z_vol: float
    z_disp: float
    z_dist: float
    z_vol_raw: float | None
    z_disp_raw: float | None
    nearest_facility_dist_km: float | None
    machines_allocated: int


class FacilityLocation(BaseModel):
    facility_name: str
    state: str
    longitude: float
    latitude: float


class AllocationResponse(BaseModel):
    sites: list[AllocatedSite]
    facilities: list[FacilityLocation]
    weights: dict[str, float]
    total_machines: int
    n_requested: int


# ---------------------------------------------------------------------------
# Agent (OncoGrid AI + Model Serving)
# ---------------------------------------------------------------------------


class ChatMessageIn(BaseModel):
    role: str
    content: str


class AgentChatRequest(BaseModel):
    """Either `message` (single user turn) or `messages` (full thread)."""

    message: str | None = None
    messages: list[ChatMessageIn] | None = None
    context: dict | None = None
    test_mode: bool = False


class AgentChatResponse(BaseModel):
    content: str
    served_model_name: str | None = None
