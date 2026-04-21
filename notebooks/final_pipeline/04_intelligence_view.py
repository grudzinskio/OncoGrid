# Databricks Notebook — run as a standard Python notebook
#
# 04 — Intelligence View
#
# Purpose:
#   Build Table 3 by LEFT JOINing the micro-level scored demographic risk
#   profiles (notebook 03) onto the macro-level 5-year state forecasts
#   (train_forecasting_models.ipynb). Every demographic cohort gets a
#   priority label based on whether it has a risk gap, high forecast volume,
#   or both.
#
#   Also creates a parameterized SQL VIEW on top of the Delta table so the
#   agent and any future app can query it dynamically without coupling to the
#   underlying table structure.
#
# Inputs (must already exist):
#   defibrillating_databricks.cancer_data.demographic_risk_profiles_scored  (Table 2, notebook 03)
#   defibrillating_databricks.cancer_data.state_forecasts                   (macro forecasts)
#
# Outputs:
#   defibrillating_databricks.cancer_data.intelligence_view        (Table 3 — materialized Delta)
#   defibrillating_databricks.cancer_data.oncogrid_query_view      (parameterizable SQL VIEW)
#
# Run order: 01 → 02 → 03 → THIS → 04b → 05
# Compute  : Databricks Serverless
#
# ── ARCHITECTURE NOTE: STATIC vs. DYNAMIC ─────────────────────────────────────
#
# CURRENT STATE (Hackathon / Batch):
#   intelligence_view is a pre-materialized Delta table. It is rebuilt by
#   re-running this notebook whenever the upstream data changes:
#     - New CDC data release     → re-run 01 → 02 → 03 → 04
#     - Model retrain            → re-run 03 → 04
#   This is fast to query and simple to demo.
#
# PATH TO REAL-TIME / APP UPLOADS:
#   If the app allows hospitals to upload their own patient or resource data,
#   two changes are needed:
#
#   1. New Bronze table for hospital uploads
#      (e.g., defibrillating_databricks.cancer_data.hospital_uploads)
#      The SDP pipeline (notebook 01) can ingest these automatically via
#      Auto Loader or a streaming table.
#
#   2. Replace the materialized Delta table with a LIVE JOIN VIEW:
#      Instead of pre-computing intelligence_view, define it as a SQL view
#      that joins scored + forecasts + hospital_uploads at query time.
#      The oncogrid_query_view below is already structured this way —
#      promoting it to the primary query layer is a one-line change.
#
#   The oncogrid_query_view (created below) is designed as that bridge:
#   the agent and the app should query it, not the raw Delta table,
#   so swapping the implementation later requires no agent code changes.
# ──────────────────────────────────────────────────────────────────────────────

# COMMAND ----------

from pyspark.sql import functions as F

# ── Unity Catalog coordinates ──────────────────────────────────────────────────
CATALOG        = "defibrillating_databricks"
SCHEMA         = "cancer_data"

SCORED_TABLE   = f"{CATALOG}.{SCHEMA}.demographic_risk_profiles_scored"
FORECAST_TABLE = f"{CATALOG}.{SCHEMA}.state_forecasts"
INTEL_TABLE    = f"{CATALOG}.{SCHEMA}.intelligence_view"
QUERY_VIEW     = f"{CATALOG}.{SCHEMA}.oncogrid_query_view"

print(f"Scored table  : {SCORED_TABLE}")
print(f"Forecast table: {FORECAST_TABLE}")
print(f"Output table  : {INTEL_TABLE}")
print(f"Query view    : {QUERY_VIEW}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 1. Prepare Macro-Level Forecast Aggregates
# MAGIC
# MAGIC `state_forecasts` has one row per (state, cancer_site, gender, year).
# MAGIC We collapse to one summary row per (state, cancer_site) — a single
# MAGIC "expected future burden" number that matches the JOIN granularity of
# MAGIC the scored demographic cohorts.

# COMMAND ----------

forecasts_sdf = spark.table(FORECAST_TABLE)

# Forward-looking rows only; Male and Female = the aggregate gender series
# (per-race series were not forecasted — only All Races aggregate was modelled)
future_forecasts = forecasts_sdf.filter(
    (F.col("is_forecast") == True) &
    (F.col("gender") == "Male and Female")
)

macro_agg = (
    future_forecasts
    .groupBy("state", "cancer_site")
    .agg(
        F.round(F.mean("age_adjusted_rate"), 2).alias("avg_forecasted_incidence_rate"),
        F.round(F.min("age_adjusted_rate"),  2).alias("min_forecasted_incidence_rate"),
        F.round(F.max("age_adjusted_rate"),  2).alias("max_forecasted_incidence_rate"),
        F.max("year").alias("max_forecast_year"),
        F.first("best_model").alias("forecast_model"),
        F.round(F.mean("mae"), 4).alias("forecast_mae"),
    )
)

print(f"Macro forecast aggregates: {macro_agg.count():,} rows")
macro_agg.show(5, truncate=False)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 2. LEFT JOIN — Micro Risk Flags + Macro Forecasts
# MAGIC
# MAGIC Join keys: `state` AND `cancer_site`
# MAGIC
# MAGIC LEFT JOIN ensures every demographic cohort appears even if no forecast
# MAGIC exists for that cancer site (rare sites may not have had enough data).
# MAGIC Those cohorts get `NO_FORECAST` in the volume category.

# COMMAND ----------

scored_sdf = spark.table(SCORED_TABLE)

print(f"Scored cohorts  : {scored_sdf.count():,} rows")
print(f"Forecast anchors: {macro_agg.count():,} rows")

intel = scored_sdf.join(macro_agg, on=["state", "cancer_site"], how="left")

# Volume category — gives the agent a plain-language signal about forecast burden
intel = intel.withColumn(
    "forecast_growth_category",
    F.when(F.col("avg_forecasted_incidence_rate") >= 400, "HIGH_VOLUME")
     .when(F.col("avg_forecasted_incidence_rate") >= 250, "MODERATE_VOLUME")
     .when(F.col("avg_forecasted_incidence_rate").isNotNull(), "LOW_VOLUME")
     .otherwise("NO_FORECAST"),
)

# Combined priority label — the agent's primary triage signal
# HIGH_PRIORITY    : risk gap AND high forecasted volume  ← deploy resources here first
# DEMOGRAPHIC_GAP  : risk gap but low/no forecast volume
# VOLUME_ONLY      : high forecast but no detected gap
# STANDARD         : neither signal
intel = intel.withColumn(
    "oncogrid_priority",
    F.when(
        (F.col("predicted_high_risk") == 1) &
        (F.col("forecast_growth_category") == "HIGH_VOLUME"),
        "HIGH_PRIORITY"
    ).when(F.col("predicted_high_risk") == 1, "DEMOGRAPHIC_GAP")
     .when(F.col("forecast_growth_category") == "HIGH_VOLUME", "VOLUME_ONLY")
     .otherwise("STANDARD")
)

print(f"\nIntelligence View shape: {intel.count():,} rows")
print("\nPriority distribution:")
intel.groupBy("oncogrid_priority").count().orderBy("count", ascending=False).show()

# COMMAND ----------

# MAGIC %md
# MAGIC ## 3. Save Intelligence View to Unity Catalog

# COMMAND ----------

(
    intel.write
    .format("delta")
    .mode("overwrite")
    .option("overwriteSchema", "true")
    .saveAsTable(INTEL_TABLE)
)

row_count = spark.table(INTEL_TABLE).count()
print(f"Saved {row_count:,} rows → {INTEL_TABLE}")

print("\nSample HIGH_PRIORITY cohorts:")
(
    spark.table(INTEL_TABLE)
    .filter(F.col("oncogrid_priority") == "HIGH_PRIORITY")
    .select("state", "cancer_site", "race", "gender",
            "predicted_high_risk", "high_risk_probability",
            "avg_forecasted_incidence_rate", "oncogrid_priority")
    .limit(10)
    .show(truncate=False)
)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 4. Create the Query View
# MAGIC
# MAGIC `oncogrid_query_view` is a thin SQL VIEW on top of the Delta table.
# MAGIC The agent (notebook 05) and any future app should query THIS view,
# MAGIC not the raw Delta table. This decouples the query interface from the
# MAGIC storage implementation.
# MAGIC
# MAGIC **Why this matters for future development:**
# MAGIC When hospital upload data is added, this view can be redefined to JOIN
# MAGIC across intelligence_view + hospital_uploads at query time — without
# MAGIC changing a single line in the agent or app code.

# COMMAND ----------

spark.sql(f"""
CREATE OR REPLACE VIEW {QUERY_VIEW}
COMMENT 'Parameterizable query layer over the OncoGrid Intelligence View.
Query this view from the agent and app rather than the raw Delta table.
To add hospital upload data or real-time signals, redefine this view —
no agent or app code changes required.'
AS
SELECT
    state,
    cancer_site,
    race,
    gender,
    is_high_risk_gap,
    predicted_high_risk,
    ROUND(high_risk_probability, 3)     AS high_risk_probability,
    avg_forecasted_incidence_rate,
    min_forecasted_incidence_rate,
    max_forecasted_incidence_rate,
    max_forecast_year,
    forecast_model,
    forecast_mae,
    forecast_growth_category,
    oncogrid_priority
FROM {INTEL_TABLE}
""")

print(f"Query view created: {QUERY_VIEW}")
print("\nVerification — row count through view:")
spark.sql(f"SELECT oncogrid_priority, COUNT(*) AS cohorts FROM {QUERY_VIEW} GROUP BY 1 ORDER BY 2 DESC").show()

# COMMAND ----------

print("=" * 60)
print("Intelligence View — COMPLETE")
print("=" * 60)
print(f"\nDelta table  : {INTEL_TABLE}")
print(f"Query view   : {QUERY_VIEW}")
print(f"\nNext: Run 04b_correlation_analysis.py, then 05_oncogrid_agent.py.")
print("""
To rebuild after new data:
  Re-run 01 (SDP pipeline) → 03 (PyCaret scoring) → this notebook.
  The query view and agent require no changes.
""")
