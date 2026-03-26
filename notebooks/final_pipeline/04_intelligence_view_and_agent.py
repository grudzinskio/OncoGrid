# Databricks Notebook — run as a standard Python notebook (not a pipeline)
#
# 04 — Intelligence View & OncoGrid AI Agent
#
# Purpose:
#   Part A — Build the Intelligence View (Table 3):
#     LEFT JOIN the scored demographic risk profiles (micro-level) onto the
#     5-year state-level incidence forecasts (macro-level), linking granular
#     demographic gap flags to broad cancer burden projections.
#
#   Part B — Deploy the OncoGrid AI Agent:
#     A LangGraph-based ResponsesAgent that queries the Intelligence View via a
#     Unity Catalog SQL function and makes data-driven resource allocation
#     recommendations for hospital planners.
#
# Inputs (must already exist):
#   defibrillating_databricks.cancer_data.demographic_risk_profiles_scored  (Table 2)
#   defibrillating_databricks.cancer_data.state_forecasts                   (macro forecasts)
#
# Outputs:
#   defibrillating_databricks.cancer_data.intelligence_view                 (Table 3)
#   defibrillating_databricks.cancer_data.query_intelligence_view (UC SQL function)
#   defibrillating_databricks.cancer_models.oncogrid_agent        (MLflow registered agent)
#
# Run order:  01 → 02 → 03 → THIS NOTEBOOK
# Compute  :  Databricks Serverless

# Databricks notebook source
# MAGIC %md
# MAGIC # Part A: Build the Intelligence View

# COMMAND ----------

# MAGIC %pip install mlflow --quiet
# MAGIC %pip install databricks-langchain --quiet
# MAGIC %pip install langgraph==0.3.4 --quiet
# MAGIC %pip install databricks-agents --quiet

# COMMAND ----------

import mlflow
from pyspark.sql import functions as F
from pyspark.sql.window import Window
import warnings
warnings.filterwarnings("ignore")

# ── Unity Catalog coordinates ──────────────────────────────────────────────────
CATALOG        = "defibrillating_databricks"
SCHEMA         = "cancer_data"
MODELS_SCHEMA  = "cancer_models"

# Input tables
SCORED_TABLE   = f"{CATALOG}.{SCHEMA}.demographic_risk_profiles_scored"   # Table 2
FORECAST_TABLE = f"{CATALOG}.{SCHEMA}.state_forecasts"                    # Macro forecasts

# Output table
INTEL_VIEW     = f"{CATALOG}.{SCHEMA}.intelligence_view"                  # Table 3

# UC SQL function for the agent tool
UC_FUNCTION    = f"{CATALOG}.{SCHEMA}.query_intelligence_view"

# Agent model registration
AGENT_MODEL    = f"{CATALOG}.{MODELS_SCHEMA}.oncogrid_agent"

print(f"Scored table  : {SCORED_TABLE}")
print(f"Forecast table: {FORECAST_TABLE}")
print(f"Output view   : {INTEL_VIEW}")


# ── ─────────────────────────────────────────────────────────────────────────────
# PART A: INTELLIGENCE VIEW
# ── ─────────────────────────────────────────────────────────────────────────────

# COMMAND ----------

# MAGIC %md
# MAGIC ## A1. Prepare the Macro-Level Forecast Aggregates
# MAGIC
# MAGIC `state_forecasts` contains 5-year per-year forecast rows per (state, cancer_site, gender).
# MAGIC We aggregate to a single row per (state, cancer_site) to match the JOIN granularity:
# MAGIC - `avg_forecasted_incidence_rate` — mean predicted rate across the 5-year horizon
# MAGIC - `max_forecast_year`             — the furthest projected year
# MAGIC - `forecast_model`                — best-performing model type used (Prophet/ARIMA/Linear)

# COMMAND ----------

# Load the macro-level 5-year forecasts produced by train_forecasting_models.ipynb
forecasts_sdf = spark.table(FORECAST_TABLE)

# Keep only the forward-looking forecast rows (not historical actuals)
# Use 'Male and Female' gender to match the aggregate gender used in forecasting
# (per-race series in state_forecasts were not generated; only All Races aggregate was used)
future_forecasts = forecasts_sdf.filter(
    (F.col("is_forecast") == True) &
    (F.col("gender") == "Male and Female")
)

# Aggregate across the 5-year horizon to one summary row per (state, cancer_site)
# This gives a single "expected future burden" number per state × site combination
macro_agg = (
    future_forecasts
    .groupBy("state", "cancer_site")
    .agg(
        F.round(F.mean("age_adjusted_rate"), 2).alias("avg_forecasted_incidence_rate"),
        F.round(F.min("age_adjusted_rate"),  2).alias("min_forecasted_incidence_rate"),
        F.round(F.max("age_adjusted_rate"),  2).alias("max_forecasted_incidence_rate"),
        F.max("year").alias("max_forecast_year"),
        F.first("best_model").alias("forecast_model"),   # model type: prophet/auto_arima/log_linear
        F.round(F.mean("mae"), 4).alias("forecast_mae"),
    )
)

print(f"Macro forecast aggregates: {macro_agg.count():,} rows")
macro_agg.show(5, truncate=False)

# COMMAND ----------

# MAGIC %md
# MAGIC ## A2. LEFT JOIN — Micro Risk Flags + Macro Forecasts
# MAGIC
# MAGIC **Join keys**: `state` AND `cancer_site`
# MAGIC
# MAGIC LEFT JOIN from the granular scored table ensures every demographic cohort
# MAGIC appears in the output, even when no matching forecast exists for that
# MAGIC cancer site (some rare sites may not have been forecastable).

# COMMAND ----------

# Load Table 2: scored demographic risk profiles
scored_sdf = spark.table(SCORED_TABLE)

print(f"Scored cohorts  : {scored_sdf.count():,} rows")
print(f"Forecast anchors: {macro_agg.count():,} rows")

# LEFT JOIN: every demographic cohort gets the macro forecast for its state/site
intelligence_view = scored_sdf.join(
    macro_agg,
    on=["state", "cancer_site"],
    how="left",
)

# Add a convenience summary column for the agent to use in natural-language answers:
# "forecast_growth_flag" = HIGH/MODERATE/LOW based on the forecasted rate vs. a simple heuristic
# (hospitals want to know both the gap AND the expected volume)
intelligence_view = intelligence_view.withColumn(
    "forecast_growth_category",
    F.when(F.col("avg_forecasted_incidence_rate") >= 400, F.lit("HIGH_VOLUME"))
     .when(F.col("avg_forecasted_incidence_rate") >= 250, F.lit("MODERATE_VOLUME"))
     .when(F.col("avg_forecasted_incidence_rate").isNotNull(), F.lit("LOW_VOLUME"))
     .otherwise(F.lit("NO_FORECAST")),
)

# Add a combined priority label — the agent's primary signal
# HIGH_PRIORITY: both a high-risk demographic gap AND high forecasted volume
# DEMOGRAPHIC_GAP_ONLY: high-risk cohort but low/no forecast
# VOLUME_ONLY: high forecast but no detected demographic gap
intelligence_view = intelligence_view.withColumn(
    "oncogrid_priority",
    F.when(
        (F.col("predicted_high_risk") == 1) &
        (F.col("forecast_growth_category") == "HIGH_VOLUME"),
        F.lit("HIGH_PRIORITY")
    ).when(
        F.col("predicted_high_risk") == 1,
        F.lit("DEMOGRAPHIC_GAP_ONLY")
    ).when(
        F.col("forecast_growth_category") == "HIGH_VOLUME",
        F.lit("VOLUME_ONLY")
    ).otherwise(F.lit("STANDARD"))
)

print(f"\nIntelligence View: {intelligence_view.count():,} rows")
print(f"\nPriority distribution:")
intelligence_view.groupBy("oncogrid_priority").count().orderBy("count", ascending=False).show()

# COMMAND ----------

# MAGIC %md
# MAGIC ## A3. Save Intelligence View to Unity Catalog

# COMMAND ----------

(
    intelligence_view
    .write
    .format("delta")
    .mode("overwrite")
    .option("overwriteSchema", "true")
    .saveAsTable(INTEL_VIEW)
)

row_count = spark.table(INTEL_VIEW).count()
print(f"Intelligence View saved: {row_count:,} rows → {INTEL_VIEW}")
print("\nSample HIGH_PRIORITY cohorts:")
(
    spark.table(INTEL_VIEW)
    .filter(F.col("oncogrid_priority") == "HIGH_PRIORITY")
    .select("state", "cancer_site", "race", "gender",
            "predicted_high_risk", "high_risk_probability",
            "avg_forecasted_incidence_rate", "oncogrid_priority")
    .limit(10)
    .show(truncate=False)
)


# ── ─────────────────────────────────────────────────────────────────────────────
# PART B: ONCOGRID AI AGENT
# ── ─────────────────────────────────────────────────────────────────────────────

# COMMAND ----------

# MAGIC %md
# MAGIC # Part B: OncoGrid AI Agent
# MAGIC
# MAGIC Builds a LangGraph-powered `ResponsesAgent` that:
# MAGIC 1. Accepts natural-language questions from hospital resource planners
# MAGIC 2. Queries the Intelligence View via a Unity Catalog SQL function tool
# MAGIC 3. Returns structured, evidence-backed resource allocation recommendations
# MAGIC
# MAGIC Architecture:
# MAGIC - **LLM**: `databricks-meta-llama-3-3-70b-instruct` (Foundation Model API)
# MAGIC - **Tool**: UC SQL function `query_intelligence_view` wrapping the Intelligence View
# MAGIC - **Framework**: LangGraph state machine with tool-calling loop
# MAGIC - **Interface**: `mlflow.pyfunc.ResponsesAgent` (OpenAI-compatible)

# COMMAND ----------

# MAGIC %md
# MAGIC ## B1. Register the UC SQL Function (Agent Tool)
# MAGIC
# MAGIC This function is the agent's "eyes" into the data — it can call it with
# MAGIC state/site filters and receive structured results to reason over.

# COMMAND ----------

# Create the UC SQL function that the agent will use as a tool.
# Returns JSON-formatted rows from the Intelligence View for the specified
# state and/or cancer site, filtered to the most actionable cohorts.
spark.sql(f"""
CREATE OR REPLACE FUNCTION {UC_FUNCTION}(
    filter_state       STRING  COMMENT 'US state name to filter by, e.g. "Florida". Pass NULL to query all states.',
    filter_cancer_site STRING  COMMENT 'Cancer site to filter by, e.g. "Lung and Bronchus". Pass NULL for all sites.'
)
RETURNS STRING
COMMENT 'Queries the OncoGrid AI Intelligence View. Returns a summary of high-risk demographic cohorts and 5-year forecasted incidence rates for the specified state and/or cancer site. Use this to inform resource allocation recommendations.'
RETURN (
    SELECT TO_JSON(COLLECT_LIST(STRUCT(
        state,
        cancer_site,
        race,
        gender,
        predicted_high_risk,
        ROUND(high_risk_probability, 3)  AS high_risk_probability,
        avg_forecasted_incidence_rate,
        max_forecast_year,
        oncogrid_priority
    )))
    FROM {INTEL_VIEW}
    WHERE
        (filter_state       IS NULL OR LOWER(state)        = LOWER(filter_state))
        AND
        (filter_cancer_site IS NULL OR LOWER(cancer_site)  = LOWER(filter_cancer_site))
    ORDER BY high_risk_probability DESC
    LIMIT 50
)
""")
print(f"UC SQL function created: {UC_FUNCTION}")

# Smoke test the function
test_result = spark.sql(f"SELECT {UC_FUNCTION}('Florida', NULL) AS result").collect()[0]["result"]
print(f"\nSmoke test (Florida, all sites) — first 200 chars:")
print(str(test_result)[:200] if test_result else "No results returned")

# COMMAND ----------

# MAGIC %md
# MAGIC ## B2. Define the OncoGrid AI Agent
# MAGIC
# MAGIC The agent follows the LangGraph `ResponsesAgent` pattern from the
# MAGIC Databricks Model Serving GenAI playbook.

# COMMAND ----------

# agent.py content — written inline here so this notebook is self-contained.
# In a production DAB project this would be a separate agent.py file.

AGENT_CODE = '''
import mlflow
from mlflow.pyfunc import ResponsesAgent
from mlflow.types.responses import (
    ResponsesAgentRequest,
    ResponsesAgentResponse,
    ResponsesAgentStreamEvent,
    output_to_responses_items_stream,
    to_chat_completions_input,
)
from databricks_langchain import ChatDatabricks, UCFunctionToolkit
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda
from langgraph.graph import END, StateGraph
from langgraph.graph.message import add_messages
from langgraph.prebuilt.tool_node import ToolNode
from typing import Annotated, Any, Generator, Sequence, TypedDict

# ── Configuration ──────────────────────────────────────────────────────────────
LLM_ENDPOINT  = "databricks-meta-llama-3-3-70b-instruct"
UC_TOOL_NAME  = "defibrillating_databricks.cancer_data.query_intelligence_view"

SYSTEM_PROMPT = """You are OncoGrid AI, a healthcare resource planner specializing in
cancer screening program optimization. You have access to the OncoGrid Intelligence View,
which combines granular demographic cancer risk gap analysis with 5-year forecasted
incidence growth rates.

Use the query_intelligence_view tool to retrieve data, then synthesize actionable,
evidence-backed recommendations for where hospitals should deploy screening resources.

When making recommendations, always cross-reference TWO signals:
1. DEMOGRAPHIC GAP (micro-level): Which specific demographic cohorts
   (state × race × gender × cancer site) have a HIGH Mortality-to-Incidence ratio,
   indicating people are being diagnosed but dying at high rates — a sign of
   inadequate treatment access or late detection.
2. FORECASTED VOLUME (macro-level): What is the 5-year projected incidence rate
   for that state and cancer site, indicating future burden.

Format recommendations as:
- Priority level (HIGH_PRIORITY / DEMOGRAPHIC_GAP_ONLY / VOLUME_ONLY)
- Specific state and demographic cohort
- Supporting data (M/I gap probability, forecasted rate)
- Actionable recommendation (e.g., "Deploy 6 targeted mobile screening units to
  Florida zip codes with high Hispanic female populations because they face a HIGH
  RISK GAP with 0.82 probability, while the state overall faces a 15% incidence
  increase to 412 per 100,000 by 2021.")

Always be specific about both the WHO (demographic cohort) and the WHY (data justification)."""


# ── State definition ───────────────────────────────────────────────────────────
class AgentState(TypedDict):
    messages: Annotated[Sequence, add_messages]


# ── Agent class ────────────────────────────────────────────────────────────────
class OncoGridAgent(ResponsesAgent):
    """
    OncoGrid AI — Population Health Intelligence Agent.

    Equipped with a Unity Catalog SQL function tool that queries the
    Intelligence View (micro-level demographic risk flags joined with
    macro-level 5-year incidence forecasts).
    """

    def __init__(self):
        # Foundation Model API — pay-per-token, no provisioning required
        self.llm = ChatDatabricks(
            endpoint=LLM_ENDPOINT,
            temperature=0.1,   # low temperature for factual medical recommendations
            max_tokens=2000,
        )

        # UC Function toolkit — exposes the SQL function as a LangChain tool
        # The agent can call query_intelligence_view(state, cancer_site) during inference
        uc_toolkit = UCFunctionToolkit(
            function_names=[UC_TOOL_NAME],
        )
        self.tools = uc_toolkit.tools
        self.llm_with_tools = self.llm.bind_tools(self.tools)

    def _build_graph(self):
        """Build the LangGraph tool-calling loop."""

        def should_continue(state):
            last = state["messages"][-1]
            if isinstance(last, AIMessage) and last.tool_calls:
                return "tools"
            return "end"

        def call_model(state):
            messages = [{"role": "system", "content": SYSTEM_PROMPT}] + list(state["messages"])
            response = self.llm_with_tools.invoke(messages)
            return {"messages": [response]}

        graph = StateGraph(AgentState)
        graph.add_node("agent", RunnableLambda(call_model))
        graph.add_node("tools", ToolNode(self.tools))
        graph.add_conditional_edges(
            "agent",
            should_continue,
            {"tools": "tools", "end": END},
        )
        graph.add_edge("tools", "agent")
        graph.set_entry_point("agent")
        return graph.compile()

    def predict(self, request: ResponsesAgentRequest) -> ResponsesAgentResponse:
        outputs = [
            event.item
            for event in self.predict_stream(request)
            if event.type == "response.output_item.done"
        ]
        return ResponsesAgentResponse(output=outputs)

    def predict_stream(
        self, request: ResponsesAgentRequest
    ) -> Generator[ResponsesAgentStreamEvent, None, None]:
        messages = to_chat_completions_input([m.model_dump() for m in request.input])
        graph = self._build_graph()

        for event in graph.stream({"messages": messages}, stream_mode=["updates"]):
            if event[0] == "updates":
                for node_data in event[1].values():
                    if node_data.get("messages"):
                        yield from output_to_responses_items_stream(node_data["messages"])


# ── MLflow export ──────────────────────────────────────────────────────────────
mlflow.langchain.autolog()
AGENT = OncoGridAgent()
mlflow.models.set_model(AGENT)
'''

# Write the agent code to a temp file for MLflow logging
AGENT_FILE = "/tmp/oncogrid_agent.py"
with open(AGENT_FILE, "w") as f:
    f.write(AGENT_CODE)

print(f"Agent code written to {AGENT_FILE}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## B3. Test the Agent Locally
# MAGIC
# MAGIC Validate the agent responds correctly before logging to MLflow.

# COMMAND ----------

# Execute the agent module to instantiate AGENT
exec(compile(open(AGENT_FILE).read(), AGENT_FILE, "exec"), globals())

from mlflow.types.responses import ResponsesAgentRequest

# Test query — the kind of question a hospital planner would ask
test_request = ResponsesAgentRequest(
    input=[{
        "role": "user",
        "content": (
            "Where should hospitals in the Southern US deploy additional cancer "
            "screening resources? Focus on states with both high-risk demographic "
            "gaps and strong projected incidence growth."
        )
    }]
)

print("Testing OncoGrid AI agent...")
print("-" * 60)
response = AGENT.predict(test_request)
for item in response.output:
    if hasattr(item, "text"):
        print(item.text)
    else:
        print(item)

# COMMAND ----------

# MAGIC %md
# MAGIC ## B4. Log and Register Agent to Unity Catalog

# COMMAND ----------

from mlflow.models.resources import DatabricksServingEndpoint, DatabricksUCFunction

mlflow.set_registry_uri("databricks-uc")

with mlflow.start_run(run_name="oncogrid_agent_v1") as run:
    model_info = mlflow.pyfunc.log_model(
        name            = "agent",
        python_model    = AGENT_FILE,
        # Declare the external resources the agent needs at serving time
        # (enables automatic credential pass-through in Model Serving)
        resources       = [
            DatabricksServingEndpoint(endpoint_name="databricks-meta-llama-3-3-70b-instruct"),
            DatabricksUCFunction(function_name=UC_TOOL_NAME),
        ],
        pip_requirements = [
            "mlflow>=2.16.0",
            "databricks-langchain",
            "langgraph==0.3.4",
            "databricks-agents",
        ],
        input_example = {
            "input": [{
                "role": "user",
                "content": "Which states have the highest cancer screening resource gaps?"
            }]
        },
        registered_model_name = AGENT_MODEL,
    )
    run_id = run.info.run_id

print(f"\nAgent registered to UC: {AGENT_MODEL}")
print(f"MLflow run ID         : {run_id}")
print(f"Model URI             : {model_info.model_uri}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## B5. Summary & Next Steps

# COMMAND ----------

try:
    host = dbutils.notebook.entry_point.getDbutils().notebook().getContext().browserHostName().get()
    model_url = f"https://{host}/explore/data/models/{AGENT_MODEL.replace('.', '/')}"
except Exception:
    model_url = AGENT_MODEL

print("=" * 70)
print("Intelligence View & OncoGrid AI Agent — COMPLETE")
print("=" * 70)
print(f"\n[Table 3] Intelligence View  : {INTEL_VIEW}")
print(f"[UC Function] Agent Tool     : {UC_FUNCTION}")
print(f"[UC Model] OncoGrid AI Agent : {AGENT_MODEL}")
print("""
To deploy as a Model Serving endpoint:
  from databricks import agents
  agents.deploy("{model}", version="1")
  # Endpoint will be ready in ~15 minutes

To serve as an Agent Brick (Databricks UI):
  Mosaic AI → Agent Bricks → New Supervisor Agent
  → Add endpoint: oncogrid_agent
""".format(model=AGENT_MODEL))
