# Databricks Lakeflow Spark Declarative Pipeline
# Notebook type: Pipeline (attach to a Serverless SDP pipeline in the Databricks UI or via DAB)
#
# Purpose:
#   Transforms granular CDC cancer data into a per-demographic-cohort risk profile.
#   Reads from the raw Unity Catalog table, pivots incidence vs. mortality rates,
#   computes the Mortality-to-Incidence (M/I) ratio per cohort, then flags the
#   top 25% as high-risk gaps (is_high_risk_gap = 1).
#
# Output:
#   defibrillating_databricks.cancer_data.demographic_risk_profiles_raw
#   (published as a Unity Catalog Materialized View)
#
# Dependencies (already exist — DO NOT recreate):
#   defibrillating_databricks.cancer_data.cancer_types_grouped_by_area  (raw CDC source)
#
# Execution:
#   Run inside a Databricks Lakeflow SDP pipeline configured with:
#     catalog  = defibrillating_databricks
#     schema   = cancer_data
#   The pipeline handles all cluster provisioning (serverless by default).

# ── Modern SDP import ──────────────────────────────────────────────────────────
# pyspark.pipelines is the 2026-standard Lakeflow Python API.
# Do NOT use `import dlt` — that is the legacy Delta Live Tables interface.
from pyspark import pipelines as dp
from pyspark.sql import functions as F
from pyspark.sql.window import Window

# ── Unity Catalog coordinates ──────────────────────────────────────────────────
CATALOG = "defibrillating_databricks"
SCHEMA  = "cancer_data"

# Fully-qualified source table (external to this pipeline — must use full path)
SOURCE_TABLE = f"{CATALOG}.{SCHEMA}.cancer_types_grouped_by_area"

# ── US State filter list ───────────────────────────────────────────────────────
# Mirrors the list in notebooks/delta_tables/create_delta_tables.ipynb.
# The raw census table mixes states, census divisions, metro areas, and national
# aggregates in a single Census_Division_Name column; we keep state rows only.
US_STATES = [
    "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado",
    "Connecticut", "Delaware", "Florida", "Georgia",
    "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky",
    "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota",
    "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire",
    "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota",
    "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island",
    "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont",
    "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming",
]

# ── Materialized View definition ───────────────────────────────────────────────
# @dp.materialized_view  — persisted, refreshed on each pipeline run.
# The pipeline's configured default catalog/schema (cancer_data) means the
# unqualified table name "demographic_risk_profiles_raw" is sufficient;
# the full UC path becomes defibrillating_databricks.cancer_data.demographic_risk_profiles_raw.
#
# Data-quality expectations:
#   @dp.expect_or_drop  — rows that fail are silently removed before materialisation,
#                         keeping the output clean without failing the entire pipeline.
#   Both rate columns must be non-null for a cohort to be meaningful.
@dp.materialized_view(
    name="demographic_risk_profiles_raw",
    comment=(
        "Granular cancer risk profiles aggregated by State, Race, Gender, and Cancer Site. "
        "Includes Mortality-to-Incidence ratio and a binary high-risk flag (top 25% M/I ratio). "
        "Source: CDC cancer_types_grouped_by_area (state-level rows only). "
        "Produced by 01_sdp_data_prep.py (Lakeflow SDP pipeline)."
    ),
    cluster_by=["state", "cancer_site"],  # Liquid Clustering — optimises join with state_forecasts
)
@dp.expect_or_drop("valid_incidence_rate", "incidence_rate IS NOT NULL")
@dp.expect_or_drop("valid_mortality_rate",  "mortality_rate  IS NOT NULL")
def demographic_risk_profiles_raw():
    """
    Build per-cohort (State × Race × Gender × Cancer Site) risk profiles.

    Steps
    -----
    1.  Read the raw area table (fully-qualified path for an external source).
    2.  Filter to US state rows only — removes census divisions, metro areas, US totals.
    3.  Select and rename the columns we need, aligning to the clean naming convention
        used across all existing tables (state, cancer_site, race, gender, …).
    4.  Pivot Cancer_Event_Type from long to wide: one row per cohort with
        separate incidence_rate and mortality_rate columns.
        NOTE: PySpark .pivot() works fine in Python SDP pipelines; the PIVOT
        limitation only applies to *SQL* SDP pipelines.
    5.  Compute mortality_to_incidence_ratio, guarding against division-by-zero.
    6.  Assign a percentile rank across all cohorts based on the M/I ratio.
    7.  Flag the top 25% (percent_rank >= 0.75) as is_high_risk_gap = 1.
    8.  Drop the intermediate percentile_rank column before returning.
    """

    # ── Step 1: Read external source ──────────────────────────────────────────
    # spark.read.table is the correct SDP pattern for batch reads from UC tables
    # that are external to this pipeline (i.e., not defined by a decorator here).
    raw = spark.read.table(SOURCE_TABLE)

    # ── Step 2: Filter to US state rows only ──────────────────────────────────
    states_only = raw.filter(F.col("Census_Division_Name").isin(US_STATES))

    # ── Step 3: Select & rename columns ───────────────────────────────────────
    # Keep only the columns needed for the micro-level model.
    # Age_Adjusted_Mortality_Rate is the rate column for both incidence and
    # mortality events (the event type is encoded in Cancer_Event_Type).
    cleaned = states_only.select(
        F.col("Census_Division_Name").alias("state"),
        F.col("Cancer_Organ_Site").alias("cancer_site"),
        F.col("Cancer_Frequency_Based_on_Race_And_Ethnicity").alias("race"),
        F.col("Gender").alias("gender"),
        F.col("Cancer_Event_Type").alias("event_type"),
        F.col("Age_Adjusted_Mortality_Rate").cast("double").alias("age_adjusted_rate"),
    ).dropna(subset=["age_adjusted_rate"])   # remove suppressed / null rate rows

    # ── Step 4: Pivot to wide format ──────────────────────────────────────────
    # Each cohort (state × cancer_site × race × gender) gets one row with
    # separate columns for incidence_rate and mortality_rate.
    # We average across years — the same aggregation strategy used in
    # feature_matrix_by_state (create_delta_tables.ipynb).
    pivoted = (
        cleaned
        .groupBy("state", "cancer_site", "race", "gender")
        .pivot("event_type", ["Incidence", "Mortality"])
        .agg(F.mean("age_adjusted_rate"))
        .withColumnRenamed("Incidence", "incidence_rate")
        .withColumnRenamed("Mortality", "mortality_rate")
    )

    # ── Step 5: Mortality-to-Incidence ratio ──────────────────────────────────
    # A higher M/I ratio means more diagnosed people are dying, indicating gaps
    # in treatment access or quality (EDA finding #5 from eda_findings.md).
    # Guard against division-by-zero with F.when.
    with_ratio = pivoted.withColumn(
        "mortality_to_incidence_ratio",
        F.when(
            F.col("incidence_rate") > 0,
            F.col("mortality_rate") / F.col("incidence_rate"),
        ).otherwise(F.lit(None).cast("double")),
    )

    # ── Step 6: Percentile rank across all cohorts ────────────────────────────
    # percent_rank() in a global window gives a value in [0, 1] for each row.
    # We use this to find the top-25% tail without hard-coding an absolute
    # threshold — the threshold adapts if the underlying data changes.
    # nulls last: cohorts with no computable ratio rank at the bottom.
    ratio_window = Window.orderBy(
        F.col("mortality_to_incidence_ratio").asc_nulls_last()
    )

    with_percentile = with_ratio.withColumn(
        "percentile_rank",
        F.percent_rank().over(ratio_window),
    )

    # ── Step 7: Binary high-risk flag ─────────────────────────────────────────
    # is_high_risk_gap = 1 if the cohort is in the top 25% of M/I ratios.
    # This is the classification TARGET for notebooks 02 and 03.
    with_flag = with_percentile.withColumn(
        "is_high_risk_gap",
        F.when(F.col("percentile_rank") >= 0.75, 1).otherwise(0).cast("int"),
    )

    # ── Step 8: Drop helper column ────────────────────────────────────────────
    # percentile_rank is an intermediate computation artefact; dropping it keeps
    # the schema clean and prevents accidental leakage in downstream notebooks.
    result = with_flag.drop("percentile_rank")

    return result
