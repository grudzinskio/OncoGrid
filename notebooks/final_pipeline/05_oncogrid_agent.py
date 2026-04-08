# Databricks Notebook - run as a standard Python notebook
#
# 05 - OncoGrid AI Agent (Data + CDC Policy Vector RAG)
#
# Purpose:
#   Build and register the OncoGrid AI agent to Unity Catalog.
#   The agent combines:
#   1) OncoGrid intelligence data (state/cancer cohort risk + forecast volume)
#   2) CDC policy retrieval via Databricks Vector Search (semantic RAG)
#
# Inputs (must already exist):
#   defibrillating_databricks.cancer_data.oncogrid_query_view   (from notebook 04)
#
# Outputs:
#   defibrillating_databricks.cancer_data.query_intelligence_view   (UC SQL function)
#   defibrillating_databricks.cancer_data.query_cdc_policy_chunks   (UC SQL fallback function)
#   defibrillating_databricks.cancer_data.cdc_policy_chunks          (Delta table)
#   defibrillating_databricks.cancer_data.cdc_policy_chunks_vs_index (Vector Search index)
#   defibrillating_databricks.cancer_models.oncogrid_agent          (MLflow registered agent)
#
# Run order: 01 -> 02 -> 03 -> 04 -> THIS
# Compute  : Databricks Serverless

# COMMAND ----------

# MAGIC %pip install databricks-langchain --quiet
# MAGIC %pip install langgraph==0.3.4 --quiet
# MAGIC %pip install databricks-agents --quiet
# MAGIC %pip install databricks-vectorsearch --quiet

# COMMAND ----------

import time
import mlflow
from pyspark.sql import functions as F
from databricks.vector_search.client import VectorSearchClient

# -- Unity Catalog coordinates -------------------------------------------------
CATALOG = "defibrillating_databricks"
SCHEMA = "cancer_data"
MODELS_SCHEMA = "cancer_models"

QUERY_VIEW = f"{CATALOG}.{SCHEMA}.oncogrid_query_view"
LLM_ENDPOINT = "databricks-meta-llama-3-3-70b-instruct"
EMBEDDING_ENDPOINT = "databricks-bge-large-en"

INTEL_TOOL_FUNCTION = f"{CATALOG}.{SCHEMA}.query_intelligence_view"
POLICY_TABLE = f"{CATALOG}.{SCHEMA}.cdc_policy_chunks"
POLICY_SQL_TOOL_FUNCTION = f"{CATALOG}.{SCHEMA}.query_cdc_policy_chunks"

VECTOR_SEARCH_ENDPOINT = f"{SCHEMA}_policy_vs_endpoint"
VECTOR_SEARCH_INDEX = f"{CATALOG}.{SCHEMA}.cdc_policy_chunks_vs_index"

AGENT_MODEL = f"{CATALOG}.{MODELS_SCHEMA}.oncogrid_agent"

print(f"Query view            : {QUERY_VIEW}")
print(f"Policy table          : {POLICY_TABLE}")
print(f"UC intel tool         : {INTEL_TOOL_FUNCTION}")
print(f"UC policy SQL tool    : {POLICY_SQL_TOOL_FUNCTION}")
print(f"VS endpoint           : {VECTOR_SEARCH_ENDPOINT}")
print(f"VS index              : {VECTOR_SEARCH_INDEX}")
print(f"Embedding endpoint    : {EMBEDDING_ENDPOINT}")
print(f"Agent model           : {AGENT_MODEL}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 1) Register OncoGrid intelligence tool (UC SQL function)

# COMMAND ----------

spark.sql(f"""
CREATE OR REPLACE FUNCTION {INTEL_TOOL_FUNCTION}(
    filter_state       STRING COMMENT 'US state name, e.g. Florida. Pass NULL for all states.',
    filter_cancer_site STRING COMMENT 'Cancer site, e.g. Lung and Bronchus. Pass NULL for all sites.'
)
RETURNS STRING
COMMENT 'OncoGrid data tool. Returns up to 50 cohort rows as JSON ordered by high_risk_probability desc.'
RETURN (
    SELECT TO_JSON(
        COLLECT_LIST(
            NAMED_STRUCT(
                'state', state,
                'cancer_site', cancer_site,
                'race', race,
                'gender', gender,
                'predicted_high_risk', predicted_high_risk,
                'high_risk_probability', high_risk_probability,
                'avg_forecasted_incidence_rate', avg_forecasted_incidence_rate,
                'max_forecast_year', max_forecast_year,
                'oncogrid_priority', oncogrid_priority
            )
        )
    )
    FROM (
        SELECT
            state,
            cancer_site,
            race,
            gender,
            predicted_high_risk,
            high_risk_probability,
            avg_forecasted_incidence_rate,
            max_forecast_year,
            oncogrid_priority
        FROM {QUERY_VIEW}
        WHERE
            (filter_state IS NULL OR LOWER(state) = LOWER(filter_state))
            AND
            (filter_cancer_site IS NULL OR LOWER(cancer_site) = LOWER(filter_cancer_site))
        ORDER BY high_risk_probability DESC
        LIMIT 50
    ) ranked
)
""")

print(f"UC intelligence tool created: {INTEL_TOOL_FUNCTION}")

intel_smoke = spark.sql(
    f"SELECT {INTEL_TOOL_FUNCTION}('Florida', NULL) AS result"
).collect()[0]["result"]
print("Intelligence tool smoke test (first 250 chars):")
print(str(intel_smoke)[:250] if intel_smoke else "No results")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 2) Create/seed CDC policy chunks table

# COMMAND ----------

spark.sql(f"""
CREATE TABLE IF NOT EXISTS {POLICY_TABLE} (
    policy_id STRING,
    source STRING,
    title STRING,
    state_scope STRING,
    cancer_site_scope STRING,
    chunk_text STRING,
    url STRING,
    updated_at DATE
)
USING DELTA
""")

existing_count = spark.table(POLICY_TABLE).count()
print(f"Existing policy chunks: {existing_count}")

if existing_count == 0:
    seed_rows = [
        {
            "policy_id": "CDC-NCCCP-001",
            "source": "CDC",
            "title": "NCCCP Evidence-Based Interventions",
            "state_scope": None,
            "cancer_site_scope": None,
            "chunk_text": (
                "State cancer control programs should use evidence-based interventions that improve "
                "screening uptake, reduce late-stage diagnosis, and prioritize underserved populations."
            ),
            "url": "https://www.cdc.gov/cancer/ncccp/",
            "updated_at": "2025-01-01",
        },
        {
            "policy_id": "CDC-SCREEN-COLORECTAL-001",
            "source": "CDC",
            "title": "Colorectal Cancer Screening Program Design",
            "state_scope": None,
            "cancer_site_scope": "Colon and Rectum",
            "chunk_text": (
                "Programs should expand colorectal screening access by reducing structural barriers, "
                "improving patient navigation, and targeting populations with lower screening adherence."
            ),
            "url": "https://www.cdc.gov/cancer/crccp/",
            "updated_at": "2025-01-01",
        },
        {
            "policy_id": "CDC-SCREEN-BREAST-001",
            "source": "CDC",
            "title": "National Breast and Cervical Early Detection Program",
            "state_scope": None,
            "cancer_site_scope": "Breast",
            "chunk_text": (
                "Programs should prioritize outreach, screening, and timely diagnostic follow-up for "
                "women with low income, limited insurance, or limited access to preventive care."
            ),
            "url": "https://www.cdc.gov/cancer/nbccedp/",
            "updated_at": "2025-01-01",
        },
        {
            "policy_id": "CDC-EQUITY-001",
            "source": "CDC",
            "title": "Cancer Equity and Access",
            "state_scope": None,
            "cancer_site_scope": None,
            "chunk_text": (
                "When mortality-to-incidence disparities are high, programs should prioritize communities "
                "with screening access barriers and culturally tailored education and navigation."
            ),
            "url": "https://www.cdc.gov/cancer/health-equity/",
            "updated_at": "2025-01-01",
        },
        {
            "policy_id": "CDC-LUNG-001",
            "source": "CDC",
            "title": "Lung Cancer Prevention and Screening Focus",
            "state_scope": None,
            "cancer_site_scope": "Lung and Bronchus",
            "chunk_text": (
                "For lung cancer burden reduction, programs should combine tobacco cessation services "
                "with risk-aligned screening outreach and referral workflows."
            ),
            "url": "https://www.cdc.gov/cancer/lung/",
            "updated_at": "2025-01-01",
        },
    ]

    seed_df = spark.createDataFrame(seed_rows).withColumn("updated_at", F.to_date("updated_at"))
    seed_df.write.mode("append").saveAsTable(POLICY_TABLE)
    print(f"Seeded {len(seed_rows)} policy rows into {POLICY_TABLE}")

spark.table(POLICY_TABLE).show(truncate=False)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 3) Register SQL fallback policy retrieval tool (UC function)
# MAGIC
# MAGIC This remains as a fallback when Vector Search is unavailable.

# COMMAND ----------

spark.sql(f"""
CREATE OR REPLACE FUNCTION {POLICY_SQL_TOOL_FUNCTION}(
    filter_state       STRING COMMENT 'US state, optional.',
    filter_cancer_site STRING COMMENT 'Cancer site, optional.',
    keyword            STRING COMMENT 'Keyword to match title/text, optional.',
    top_k              INT COMMENT 'Max number of policy chunks to return. Default 5 when NULL.'
)
RETURNS STRING
COMMENT 'CDC policy fallback retrieval tool. Returns policy chunks as JSON.'
RETURN (
    SELECT TO_JSON(
        COLLECT_LIST(
            NAMED_STRUCT(
                'policy_id', policy_id,
                'source', source,
                'title', title,
                'state_scope', state_scope,
                'cancer_site_scope', cancer_site_scope,
                'chunk_text', chunk_text,
                'url', url,
                'updated_at', CAST(updated_at AS STRING)
            )
        )
    )
    FROM (
        SELECT
            policy_id,
            source,
            title,
            state_scope,
            cancer_site_scope,
            chunk_text,
            url,
            updated_at
        FROM {POLICY_TABLE}
        WHERE
            (filter_state IS NULL OR state_scope IS NULL OR LOWER(state_scope) = LOWER(filter_state))
            AND
            (filter_cancer_site IS NULL OR cancer_site_scope IS NULL OR LOWER(cancer_site_scope) = LOWER(filter_cancer_site))
            AND
            (
                keyword IS NULL
                OR LOWER(title) LIKE CONCAT('%', LOWER(keyword), '%')
                OR LOWER(chunk_text) LIKE CONCAT('%', LOWER(keyword), '%')
            )
        ORDER BY updated_at DESC, policy_id
        LIMIT COALESCE(top_k, 5)
    ) ranked
)
""")

print(f"UC policy SQL fallback tool created: {POLICY_SQL_TOOL_FUNCTION}")

policy_smoke = spark.sql(
    f"SELECT {POLICY_SQL_TOOL_FUNCTION}('Florida', 'Lung and Bronchus', 'screening', 3) AS result"
).collect()[0]["result"]
print("Policy SQL fallback smoke test (first 250 chars):")
print(str(policy_smoke)[:250] if policy_smoke else "No results")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 4) Create/refresh Databricks Vector Search assets
# MAGIC
# MAGIC This creates a Delta Sync index over `cdc_policy_chunks` using
# MAGIC `databricks-bge-large-en` for embeddings.

# COMMAND ----------

vsc = VectorSearchClient(disable_notice=True)


def _endpoint_state(payload):
    if not isinstance(payload, dict):
        return ""
    if isinstance(payload.get("endpoint_status"), dict):
        return str(payload["endpoint_status"].get("state", ""))
    if isinstance(payload.get("status"), dict):
        return str(payload["status"].get("state", ""))
    return str(payload.get("state", ""))


try:
    ep = vsc.get_endpoint(VECTOR_SEARCH_ENDPOINT)
    print(f"Vector Search endpoint exists: {VECTOR_SEARCH_ENDPOINT}")
except Exception:
    print(f"Creating Vector Search endpoint: {VECTOR_SEARCH_ENDPOINT}")
    vsc.create_endpoint(name=VECTOR_SEARCH_ENDPOINT, endpoint_type="STANDARD")

# Wait briefly for endpoint to come online
for _ in range(30):
    try:
        ep = vsc.get_endpoint(VECTOR_SEARCH_ENDPOINT)
        state = _endpoint_state(ep).upper()
        print(f"Endpoint state: {state}")
        if state == "ONLINE":
            break
    except Exception as ex:
        print(f"Endpoint status check retry: {ex}")
    time.sleep(10)


def create_delta_sync_index_with_fallbacks(client):
    attempts = [
        {
            "endpoint_name": VECTOR_SEARCH_ENDPOINT,
            "index_name": VECTOR_SEARCH_INDEX,
            "source_table_name": POLICY_TABLE,
            "pipeline_type": "TRIGGERED",
            "primary_key": "policy_id",
            "embedding_source_column": "chunk_text",
            "embedding_model_endpoint_name": EMBEDDING_ENDPOINT,
        },
        {
            "endpoint_name": VECTOR_SEARCH_ENDPOINT,
            "index_name": VECTOR_SEARCH_INDEX,
            "source_table_name": POLICY_TABLE,
            "pipeline_type": "TRIGGERED",
            "primary_key": "policy_id",
            "embedding_source_column_name": "chunk_text",
            "embedding_model_endpoint_name": EMBEDDING_ENDPOINT,
        },
    ]

    last_error = None
    for kwargs in attempts:
        try:
            client.create_delta_sync_index(**kwargs)
            return
        except TypeError as te:
            last_error = te

    if last_error is not None:
        raise last_error


try:
    vs_index = vsc.get_index(endpoint_name=VECTOR_SEARCH_ENDPOINT, index_name=VECTOR_SEARCH_INDEX)
    print(f"Vector Search index exists: {VECTOR_SEARCH_INDEX}")
except Exception:
    print(f"Creating Vector Search index: {VECTOR_SEARCH_INDEX}")
    create_delta_sync_index_with_fallbacks(vsc)
    vs_index = vsc.get_index(endpoint_name=VECTOR_SEARCH_ENDPOINT, index_name=VECTOR_SEARCH_INDEX)

# Trigger sync to ensure newest chunks are indexed
try:
    vs_index.sync()
    print("Vector Search index sync triggered.")
except Exception as ex:
    print(f"Index sync warning: {ex}")

# Smoke test semantic retrieval
try:
    vs_smoke = vs_index.similarity_search(
        query_text="lung cancer screening high risk populations",
        columns=["policy_id", "title", "cancer_site_scope", "url", "chunk_text"],
        num_results=3,
    )
    print("Vector Search smoke test response keys:", list(vs_smoke.keys()))
except Exception as ex:
    print(f"Vector Search smoke test warning: {ex}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 5) Define a LangGraph + LangChain agent (Vector RAG + fallback)

# COMMAND ----------

AGENT_CODE = '''
import json
import mlflow
from typing import Annotated, Optional, Sequence, TypedDict
from databricks.vector_search.client import VectorSearchClient
from databricks_langchain import ChatDatabricks, UCFunctionToolkit
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda
from langchain_core.tools import tool
from langgraph.graph import END, StateGraph
from langgraph.graph.message import add_messages
from langgraph.prebuilt.tool_node import ToolNode
from mlflow.pyfunc import ResponsesAgent
from mlflow.types.responses import (
    ResponsesAgentRequest,
    ResponsesAgentResponse,
    output_to_responses_items_stream,
    to_chat_completions_input,
)

LLM_ENDPOINT = "databricks-meta-llama-3-3-70b-instruct"
INTEL_TOOL = "defibrillating_databricks.cancer_data.query_intelligence_view"
POLICY_SQL_FALLBACK_TOOL = "defibrillating_databricks.cancer_data.query_cdc_policy_chunks"

VECTOR_SEARCH_ENDPOINT = "cancer_data_policy_vs_endpoint"
VECTOR_SEARCH_INDEX = "defibrillating_databricks.cancer_data.cdc_policy_chunks_vs_index"


@tool("policy_vector_search")
def policy_vector_search(
    query_text: str,
    top_k: int = 5,
    state: Optional[str] = None,
    cancer_site: Optional[str] = None,
) -> str:
    """Semantic policy retrieval using Databricks Vector Search over CDC policy chunks.

    Args:
      query_text: Natural-language policy retrieval query.
      top_k: Number of policy chunks to return.
      state: Optional state filter.
      cancer_site: Optional cancer site filter.
    """

    if top_k is None or top_k < 1:
        top_k = 5

    filters = {}
    if state:
        filters["state_scope"] = state
    if cancer_site:
        filters["cancer_site_scope"] = cancer_site

    try:
        client = VectorSearchClient(disable_notice=True)
        index = client.get_index(endpoint_name=VECTOR_SEARCH_ENDPOINT, index_name=VECTOR_SEARCH_INDEX)

        response = index.similarity_search(
            query_text=query_text,
            columns=[
                "policy_id",
                "title",
                "source",
                "state_scope",
                "cancer_site_scope",
                "url",
                "updated_at",
                "chunk_text",
            ],
            num_results=int(top_k),
            filters=filters if filters else None,
        )

        manifest = response.get("manifest", {}) if isinstance(response, dict) else {}
        result = response.get("result", {}) if isinstance(response, dict) else {}
        rows = result.get("data_array", []) if isinstance(result, dict) else []

        columns = []
        if isinstance(manifest, dict) and isinstance(manifest.get("columns"), list):
            columns = [c.get("name") for c in manifest["columns"]]

        records = []
        for row in rows:
            if columns and len(columns) == len(row):
                records.append({columns[i]: row[i] for i in range(len(columns))})
            else:
                records.append({"row": row})

        return json.dumps(records)

    except Exception as ex:
        return json.dumps(
            {
                "error": str(ex),
                "hint": "Vector Search retrieval failed. Use query_cdc_policy_chunks fallback tool.",
            }
        )


SYSTEM_PROMPT = """You are OncoGrid AI, a healthcare resource-planning assistant.

You MUST ground recommendations in two evidence streams:
1) Quantitative data evidence from query_intelligence_view
2) Policy evidence from policy_vector_search (preferred) or query_cdc_policy_chunks (fallback)

Required workflow:
- Infer state and cancer site from user request when possible.
- Call query_intelligence_view to get risk and forecast signals.
- Call policy_vector_search with a policy-focused query.
- If vector tool errors or returns empty evidence, call query_cdc_policy_chunks as fallback.
- Return concrete recommendations that connect policy evidence to data evidence.

Output format:
1) Executive summary (2-4 bullets)
2) Recommended actions (numbered)
3) Evidence table with columns:
   - state
   - cancer_site
   - cohort (race + gender)
   - high_risk_probability
   - forecast_rate_per_100k
   - oncogrid_priority
   - policy_id
   - policy_title
   - policy_url
4) Limitations + assumptions

Rules:
- If a tool returns no records, say so explicitly.
- Never invent policy IDs, URLs, or quantitative values.
- Keep actions operational and specific to where resources should be deployed first.
"""


class AgentState(TypedDict):
    messages: Annotated[Sequence, add_messages]


class OncoGridAgent(ResponsesAgent):
    def __init__(self):
        self.llm = ChatDatabricks(endpoint=LLM_ENDPOINT, temperature=0.1, max_tokens=2200)

        uc_toolkit = UCFunctionToolkit(function_names=[INTEL_TOOL, POLICY_SQL_FALLBACK_TOOL])
        self.tools = uc_toolkit.tools + [policy_vector_search]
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
with open(AGENT_FILE, "w", encoding="utf-8") as f:
    f.write(AGENT_CODE)

print(f"Agent code written to {AGENT_FILE}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 6) Local notebook test before registry

# COMMAND ----------

exec(compile(open(AGENT_FILE).read(), AGENT_FILE, "exec"), globals())

from mlflow.types.responses import ResponsesAgentRequest

test_request = ResponsesAgentRequest(
    input=[
        {
            "role": "user",
            "content": (
                "Create policy-backed recommendations for Florida lung cancer screening. "
                "Focus on high-risk demographic gaps and projected burden."
            ),
        }
    ]
)

print("Testing OncoGrid AI agent...")
print("-" * 80)
response = AGENT.predict(test_request)
for item in response.output:
    print(item.text if hasattr(item, "text") else item)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 7) Register agent to Unity Catalog

# COMMAND ----------

from mlflow.models.resources import DatabricksServingEndpoint, DatabricksUCFunction

mlflow.set_registry_uri("databricks-uc")

with mlflow.start_run(run_name="oncogrid_agent_v3_vector_rag") as run:
    model_info = mlflow.pyfunc.log_model(
        name="agent",
        python_model=AGENT_FILE,
        resources=[
            DatabricksServingEndpoint(endpoint_name=LLM_ENDPOINT),
            DatabricksServingEndpoint(endpoint_name=EMBEDDING_ENDPOINT),
            DatabricksUCFunction(function_name=INTEL_TOOL_FUNCTION),
            DatabricksUCFunction(function_name=POLICY_SQL_TOOL_FUNCTION),
        ],
        pip_requirements=[
            "mlflow>=2.16.0",
            "databricks-langchain",
            "langgraph==0.3.4",
            "databricks-agents",
            "databricks-vectorsearch",
        ],
        input_example={
            "input": [
                {
                    "role": "user",
                    "content": "Which states need immediate lung cancer screening policy interventions?",
                }
            ]
        },
        registered_model_name=AGENT_MODEL,
    )
    run_id = run.info.run_id

print("\n" + "=" * 80)
print("OncoGrid AI Agent registration complete")
print("=" * 80)
print(f"UC intelligence tool  : {INTEL_TOOL_FUNCTION}")
print(f"UC SQL fallback tool  : {POLICY_SQL_TOOL_FUNCTION}")
print(f"Policy table          : {POLICY_TABLE}")
print(f"VS endpoint           : {VECTOR_SEARCH_ENDPOINT}")
print(f"VS index              : {VECTOR_SEARCH_INDEX}")
print(f"UC agent model        : {AGENT_MODEL}")
print(f"MLflow run ID         : {run_id}")
print(f"Model URI             : {model_info.model_uri}")
print("\nTo deploy:")
print("  from databricks import agents")
print(f"  agents.deploy('{AGENT_MODEL}', version='1')")
