# Databricks Notebook — run as a standard Python notebook
#
# 05 — OncoGrid AI Agent
#
# Purpose:
#   Build and register the OncoGrid AI agent to Unity Catalog.
#   The agent queries the oncogrid_query_view (created by notebook 04) via a
#   Unity Catalog SQL function and returns structured, evidence-backed resource
#   allocation recommendations for hospital planners.
#
# Inputs (must already exist):
#   defibrillating_databricks.cancer_data.oncogrid_query_view   (notebook 04)
#
# Outputs:
#   defibrillating_databricks.cancer_data.query_intelligence_view  (UC SQL function / agent tool)
#   defibrillating_databricks.cancer_models.oncogrid_agent         (MLflow registered agent)
#
# Run order: 01 → 02 → 03 → 04 → THIS
# Compute  : Databricks Serverless

# COMMAND ----------

# MAGIC %pip install databricks-langchain --quiet
# MAGIC %pip install langgraph==0.3.4 --quiet
# MAGIC %pip install databricks-agents --quiet

# COMMAND ----------

import mlflow

# ── Unity Catalog coordinates ──────────────────────────────────────────────────
CATALOG       = "defibrillating_databricks"
SCHEMA        = "cancer_data"
MODELS_SCHEMA = "cancer_models"

QUERY_VIEW    = f"{CATALOG}.{SCHEMA}.oncogrid_query_view"
UC_FUNCTION   = f"{CATALOG}.{SCHEMA}.query_intelligence_view"
AGENT_MODEL   = f"{CATALOG}.{MODELS_SCHEMA}.oncogrid_agent"

print(f"Query view  : {QUERY_VIEW}")
print(f"UC function : {UC_FUNCTION}")
print(f"Agent model : {AGENT_MODEL}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 1. Register the UC SQL Function (Agent Tool)
# MAGIC
# MAGIC This is the agent's only connection to the data. It wraps `oncogrid_query_view`
# MAGIC as a callable Unity Catalog function so the LangGraph agent can invoke it
# MAGIC with state and cancer site filters and get back structured JSON results.
# MAGIC
# MAGIC Because it queries the VIEW (not the raw table), upgrading the data layer
# MAGIC in notebook 04 automatically improves agent responses with no code changes here.

# COMMAND ----------

spark.sql(f"""
CREATE OR REPLACE FUNCTION {UC_FUNCTION}(
    filter_state       STRING  COMMENT 'US state name, e.g. "Florida". Pass NULL for all states.',
    filter_cancer_site STRING  COMMENT 'Cancer site, e.g. "Lung and Bronchus". Pass NULL for all sites.'
)
RETURNS STRING
COMMENT 'OncoGrid AI data tool. Returns JSON of high-risk demographic cohorts with 5-year
forecasted incidence rates for the given state/site. Returns top 50 rows ordered by
risk probability. Used by the OncoGrid AI agent to justify resource allocation recommendations.'
RETURN (
    SELECT TO_JSON(COLLECT_LIST(STRUCT(
        state,
        cancer_site,
        race,
        gender,
        predicted_high_risk,
        high_risk_probability,
        avg_forecasted_incidence_rate,
        max_forecast_year,
        oncogrid_priority
    )))
    FROM {QUERY_VIEW}
    WHERE
        (filter_state       IS NULL OR LOWER(state)       = LOWER(filter_state))
        AND
        (filter_cancer_site IS NULL OR LOWER(cancer_site) = LOWER(filter_cancer_site))
    ORDER BY high_risk_probability DESC
    LIMIT 50
)
""")
print(f"UC function created: {UC_FUNCTION}")

# Smoke test
result = spark.sql(f"SELECT {UC_FUNCTION}('Florida', NULL) AS result").collect()[0]["result"]
print(f"\nSmoke test (Florida, all sites) — first 300 chars:")
print(str(result)[:300] if result else "No results")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 2. Define the Agent
# MAGIC
# MAGIC LangGraph `ResponsesAgent` with a single UC Function tool.
# MAGIC The system prompt instructs it to always cross-reference two signals:
# MAGIC the demographic gap (micro) and the forecasted volume (macro).

# COMMAND ----------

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
from typing import Annotated, Generator, Sequence, TypedDict

LLM_ENDPOINT = "databricks-meta-llama-3-3-70b-instruct"
UC_TOOL_NAME = "defibrillating_databricks.cancer_data.query_intelligence_view"

SYSTEM_PROMPT = """You are OncoGrid AI, a healthcare resource planner specializing in
cancer screening program optimization. You have access to the OncoGrid Intelligence View,
which combines granular demographic cancer risk gap analysis with 5-year forecasted
incidence growth rates.

Use the query_intelligence_view tool to retrieve data, then give actionable,
evidence-backed recommendations for where hospitals should deploy screening resources.

Always cross-reference TWO signals:
1. DEMOGRAPHIC GAP (micro): Which cohorts (state x race x gender x cancer site) have
   a HIGH Mortality-to-Incidence ratio — people are being diagnosed but dying at high
   rates, indicating inadequate treatment access or late detection.
2. FORECASTED VOLUME (macro): What is the 5-year projected incidence rate for that
   state and cancer site — indicating future patient burden.

Format every recommendation with:
- Priority level (HIGH_PRIORITY / DEMOGRAPHIC_GAP / VOLUME_ONLY)
- Specific state and demographic cohort
- Supporting numbers (risk probability, forecasted rate)
- Concrete action (e.g. "Deploy 6 mobile screening units to Florida zip codes with
  high Hispanic female populations — HIGH RISK GAP at 0.82 probability, state-wide
  incidence forecast of 412 per 100,000 by 2021.")"""


class AgentState(TypedDict):
    messages: Annotated[Sequence, add_messages]


class OncoGridAgent(ResponsesAgent):
    def __init__(self):
        self.llm = ChatDatabricks(
            endpoint=LLM_ENDPOINT,
            temperature=0.1,
            max_tokens=2000,
        )
        uc_toolkit = UCFunctionToolkit(function_names=[UC_TOOL_NAME])
        self.tools = uc_toolkit.tools
        self.llm_with_tools = self.llm.bind_tools(self.tools)

    def _build_graph(self):
        def should_continue(state):
            last = state["messages"][-1]
            return "tools" if (isinstance(last, AIMessage) and last.tool_calls) else "end"

        def call_model(state):
            messages = [{"role": "system", "content": SYSTEM_PROMPT}] + list(state["messages"])
            return {"messages": [self.llm_with_tools.invoke(messages)]}

        graph = StateGraph(AgentState)
        graph.add_node("agent", RunnableLambda(call_model))
        graph.add_node("tools", ToolNode(self.tools))
        graph.add_conditional_edges("agent", should_continue, {"tools": "tools", "end": END})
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

    def predict_stream(self, request: ResponsesAgentRequest):
        messages = to_chat_completions_input([m.model_dump() for m in request.input])
        graph = self._build_graph()
        for event in graph.stream({"messages": messages}, stream_mode=["updates"]):
            if event[0] == "updates":
                for node_data in event[1].values():
                    if node_data.get("messages"):
                        yield from output_to_responses_items_stream(node_data["messages"])


mlflow.langchain.autolog()
AGENT = OncoGridAgent()
mlflow.models.set_model(AGENT)
'''

AGENT_FILE = "/tmp/oncogrid_agent.py"
with open(AGENT_FILE, "w") as f:
    f.write(AGENT_CODE)
print(f"Agent code written to {AGENT_FILE}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 3. Test the Agent Locally
# MAGIC
# MAGIC Run a sample query before registering to catch any issues early.

# COMMAND ----------

exec(compile(open(AGENT_FILE).read(), AGENT_FILE, "exec"), globals())

from mlflow.types.responses import ResponsesAgentRequest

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
    print(item.text if hasattr(item, "text") else item)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 4. Register Agent to Unity Catalog

# COMMAND ----------

from mlflow.models.resources import DatabricksServingEndpoint, DatabricksUCFunction

mlflow.set_registry_uri("databricks-uc")

with mlflow.start_run(run_name="oncogrid_agent_v1") as run:
    model_info = mlflow.pyfunc.log_model(
        name             = "agent",
        python_model     = AGENT_FILE,
        resources        = [
            DatabricksServingEndpoint(endpoint_name=LLM_ENDPOINT),
            DatabricksUCFunction(function_name=UC_TOOL_NAME),
        ],
        pip_requirements = [
            "mlflow>=2.16.0",
            "databricks-langchain",
            "langgraph==0.3.4",
            "databricks-agents",
        ],
        input_example = {
            "input": [{"role": "user", "content": "Which states have the highest cancer screening resource gaps?"}]
        },
        registered_model_name = AGENT_MODEL,
    )
    run_id = run.info.run_id

print(f"\nAgent registered : {AGENT_MODEL}")
print(f"MLflow run ID    : {run_id}")
print(f"Model URI        : {model_info.model_uri}")

# COMMAND ----------

print("=" * 60)
print("OncoGrid AI Agent — COMPLETE")
print("=" * 60)
print(f"""
UC Function : {UC_FUNCTION}
UC Agent    : {AGENT_MODEL}

To deploy as a Model Serving endpoint:
  from databricks import agents
  agents.deploy("{AGENT_MODEL}", version="1")
  # ~15 minutes to provision

To add to an Agent Brick (Mosaic AI UI):
  Mosaic AI → Agent Bricks → New Supervisor Agent
  → Add endpoint: oncogrid_agent
""")
