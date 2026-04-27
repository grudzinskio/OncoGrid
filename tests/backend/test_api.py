import sys
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.backend.main import app
from app.backend.routers import agent as agent_router
from app.backend.routers import forecasting as forecasting_router
from app.backend.routers import overview as overview_router
from app.backend.routers import states as states_router


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def test_states_endpoint_returns_sorted_states(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        states_router.databricks_client,
        "query",
        lambda _sql: pd.DataFrame({"state": ["Alabama", "Alaska", "Arizona"]}),
    )

    response = client.get("/api/states")

    assert response.status_code == 200
    assert response.json() == {"states": ["Alabama", "Alaska", "Arizona"]}


def test_overview_single_state_response(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def mock_query(sql: str) -> pd.DataFrame:
        if "COUNT(*) AS hp_count" in sql:
            return pd.DataFrame({"hp_count": [2]})
        if "LIMIT 3" in sql:
            return pd.DataFrame(
                {
                    "cancer_site": ["Lung"],
                    "race": ["Black"],
                    "gender": ["Female"],
                    "oncogrid_priority": ["HIGH_PRIORITY"],
                    "high_risk_probability": [0.91],
                    "mortality_to_incidence_ratio": [0.44],
                }
            )
        return pd.DataFrame(
            {
                "cancer_site": ["Lung", "Breast"],
                "oncogrid_priority": ["HIGH_PRIORITY", "VOLUME_ONLY"],
                "avg_forecasted_incidence_rate": [100.0, 80.0],
                "population": [1_000_000, 1_000_000],
                "projected_patients": [1000, 800],
                "machines_needed": [1, 1],
            }
        )

    monkeypatch.setattr(overview_router.databricks_client, "query", mock_query)

    response = client.get("/api/overview", params={"state": "Texas"})
    data = response.json()

    assert response.status_code == 200
    assert data["state"] == "Texas"
    assert data["total_projected_patients"] == 1800
    assert data["total_machines_needed"] == 2
    assert data["high_priority_count"] == 2
    assert len(data["cancer_sites"]) == 2
    assert data["top_risk_cohorts"][0]["cancer_site"] == "Lung"


def test_overview_all_states_response(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def mock_query(sql: str) -> pd.DataFrame:
        if "predicted_high_risk = 1" in sql:
            return pd.DataFrame({"state": ["Texas", "Texas", "Alabama"], "hp_count": [3, 3, 1]})
        return pd.DataFrame(
            {
                "state": ["Texas", "Texas", "Alabama"],
                "cancer_site": ["Lung", "Breast", "Lung"],
                "oncogrid_priority": ["HIGH_PRIORITY", "VOLUME_ONLY", "STANDARD"],
                "projected_patients": [1000, 800, 300],
                "machines_needed": [2, 1, 1],
            }
        )

    monkeypatch.setattr(overview_router.databricks_client, "query", mock_query)

    response = client.get("/api/overview", params={"state": "all"})

    assert response.status_code == 200
    assert response.json() == {
        "states": [
            {
                "state": "Alabama",
                "worst_priority": "STANDARD",
                "total_machines_needed": 1,
                "high_priority_count": 1,
            },
            {
                "state": "Texas",
                "worst_priority": "HIGH_PRIORITY",
                "total_machines_needed": 3,
                "high_priority_count": 3,
            },
        ]
    }


def test_forecasting_filters_and_series(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    forecasts_df = pd.DataFrame(
        {
            "state": ["Texas", "Texas"],
            "cancer_site": ["All Cancer Sites Combined", "All Cancer Sites Combined"],
            "gender": ["Male and Female", "Male and Female"],
            "year": [2020, 2021],
            "age_adjusted_rate": [100.0, 110.0],
            "rate_lower": [95.0, 103.0],
            "rate_upper": [105.0, 117.0],
            "is_forecast": [False, True],
            "best_model": ["arima", "arima"],
            "mae": [4.2, 4.2],
        }
    )
    cluster_df = pd.DataFrame({"state": ["Texas"], "cluster_id": [2]})

    def mock_get_table(table_name: str) -> pd.DataFrame:
        if table_name == "state_forecasts":
            return forecasts_df
        if table_name == "state_cluster_assignments":
            return cluster_df
        raise AssertionError(f"Unexpected table requested: {table_name}")

    monkeypatch.setattr(forecasting_router.databricks_client, "get_table", mock_get_table)

    filters_resp = client.get("/forecasting/filters")
    series_resp = client.get(
        "/forecasting/series",
        params={
            "state": "Texas",
            "cancer_site": "All Cancer Sites Combined",
            "gender": "Male and Female",
        },
    )

    assert filters_resp.status_code == 200
    assert filters_resp.json() == {
        "states": ["Texas"],
        "cancer_sites": ["All Cancer Sites Combined"],
        "genders": ["Male and Female"],
    }

    assert series_resp.status_code == 200
    series_data = series_resp.json()
    assert series_data["state"] == "Texas"
    assert series_data["cluster_id"] == 2
    assert len(series_data["data_points"]) == 2
    assert series_data["data_points"][1]["is_forecast"] is True


def test_forecasting_compare_returns_multiple_states(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    forecasts_df = pd.DataFrame(
        {
            "state": ["Texas", "Texas", "Alabama", "Alabama"],
            "cancer_site": [
                "All Cancer Sites Combined",
                "All Cancer Sites Combined",
                "All Cancer Sites Combined",
                "All Cancer Sites Combined",
            ],
            "gender": ["Male and Female", "Male and Female", "Male and Female", "Male and Female"],
            "year": [2020, 2021, 2020, 2021],
            "age_adjusted_rate": [100.0, 110.0, 90.0, 95.0],
            "rate_lower": [95.0, 103.0, 86.0, 90.0],
            "rate_upper": [105.0, 117.0, 94.0, 100.0],
            "is_forecast": [False, True, False, True],
            "best_model": ["arima", "arima", "ets", "ets"],
            "mae": [4.2, 4.2, 5.0, 5.0],
        }
    )
    cluster_df = pd.DataFrame({"state": ["Texas", "Alabama"], "cluster_id": [2, 1]})

    def mock_get_table(table_name: str) -> pd.DataFrame:
        if table_name == "state_forecasts":
            return forecasts_df
        if table_name == "state_cluster_assignments":
            return cluster_df
        raise AssertionError(f"Unexpected table requested: {table_name}")

    monkeypatch.setattr(forecasting_router.databricks_client, "get_table", mock_get_table)

    response = client.get(
        "/forecasting/compare",
        params={
            "states": "Texas,Alabama",
            "cancer_site": "All Cancer Sites Combined",
            "gender": "Male and Female",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 2
    returned_states = {item["state"] for item in payload}
    assert returned_states == {"Texas", "Alabama"}


def test_agent_chat_endpoint_accepts_single_message(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(agent_router.settings, "DATABRICKS_HOST", "https://workspace.databricks.com")
    monkeypatch.setattr(agent_router.settings, "ONCOGRID_AGENT_ENDPOINT", "oncogrid-endpoint")
    monkeypatch.setattr(
        agent_router,
        "invoke_agent",
        lambda messages: {
            "content": f"Echo: {messages[0]['content']}",
            "served_model_name": "oncogrid-model-v1",
        },
    )

    response = client.post("/api/agent/chat", json={"message": "Summarize Texas risk."})

    assert response.status_code == 200
    assert response.json() == {
        "content": "Echo: Summarize Texas risk.",
        "served_model_name": "oncogrid-model-v1",
    }


def test_agent_chat_rejects_invalid_role(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(agent_router.settings, "DATABRICKS_HOST", "https://workspace.databricks.com")
    monkeypatch.setattr(agent_router.settings, "ONCOGRID_AGENT_ENDPOINT", "oncogrid-endpoint")

    response = client.post(
        "/api/agent/chat",
        json={"messages": [{"role": "tool", "content": "internal note"}]},
    )

    assert response.status_code == 400
    assert "Invalid message role" in response.json()["detail"]
