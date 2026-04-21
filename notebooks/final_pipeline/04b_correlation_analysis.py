# Databricks Notebook — run as a standard Python notebook
#
# 04b — Correlation Analysis
#
# Purpose:
#   Compute correlation metrics over the Intelligence View and persist a
#   queryable Delta table for analytics, QA, and agent-facing diagnostics.
#
# Inputs (must already exist):
#   defibrillating_databricks.cancer_data.intelligence_view
#
# Outputs:
#   defibrillating_databricks.cancer_data.correlation_metrics
#
# Run order: 01 → 02 → 03 → 04 → THIS → 05
# Compute  : Databricks Serverless

# COMMAND ----------

from datetime import datetime, timezone

import pandas as pd
from pyspark.sql import functions as F
from pyspark.sql.types import (
    DoubleType,
    StringType,
    StructField,
    StructType,
    TimestampType,
)

# ── Unity Catalog coordinates ──────────────────────────────────────────────────
CATALOG = "defibrillating_databricks"
SCHEMA = "cancer_data"

INTEL_TABLE = f"{CATALOG}.{SCHEMA}.intelligence_view"
OUT_TABLE = f"{CATALOG}.{SCHEMA}.correlation_metrics"

print(f"Input table : {INTEL_TABLE}")
print(f"Output table: {OUT_TABLE}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 1) Load intelligence data and build numeric feature frame
# MAGIC
# MAGIC We only correlate meaningful numeric fields. Binary/ordinal helper
# MAGIC encodings are derived for priority/volume classes.

# COMMAND ----------

intel_sdf = spark.table(INTEL_TABLE)
print(f"Rows in intelligence view: {intel_sdf.count():,}")

feature_sdf = (
    intel_sdf.select(
        "state",
        "cancer_site",
        F.col("is_high_risk_gap").cast("double").alias("is_high_risk_gap"),
        F.col("predicted_high_risk").cast("double").alias("predicted_high_risk"),
        F.col("high_risk_probability").cast("double").alias("high_risk_probability"),
        F.col("incidence_rate").cast("double").alias("incidence_rate"),
        F.col("mortality_rate").cast("double").alias("mortality_rate"),
        F.col("mortality_to_incidence_ratio").cast("double").alias("mortality_to_incidence_ratio"),
        F.col("avg_forecasted_incidence_rate").cast("double").alias("avg_forecasted_incidence_rate"),
        F.col("min_forecasted_incidence_rate").cast("double").alias("min_forecasted_incidence_rate"),
        F.col("max_forecasted_incidence_rate").cast("double").alias("max_forecasted_incidence_rate"),
        F.col("forecast_mae").cast("double").alias("forecast_mae"),
        F.when(F.col("forecast_growth_category") == "HIGH_VOLUME", 2)
         .when(F.col("forecast_growth_category") == "MODERATE_VOLUME", 1)
         .when(F.col("forecast_growth_category") == "LOW_VOLUME", 0)
         .otherwise(None)
         .cast("double")
         .alias("forecast_growth_code"),
        F.when(F.col("oncogrid_priority") == "HIGH_PRIORITY", 3)
         .when(F.col("oncogrid_priority") == "DEMOGRAPHIC_GAP", 2)
         .when(F.col("oncogrid_priority") == "VOLUME_ONLY", 1)
         .when(F.col("oncogrid_priority") == "STANDARD", 0)
         .otherwise(None)
         .cast("double")
         .alias("oncogrid_priority_code"),
    )
)

pdf = feature_sdf.toPandas()

numeric_cols = [
    "is_high_risk_gap",
    "predicted_high_risk",
    "high_risk_probability",
    "incidence_rate",
    "mortality_rate",
    "mortality_to_incidence_ratio",
    "avg_forecasted_incidence_rate",
    "min_forecasted_incidence_rate",
    "max_forecasted_incidence_rate",
    "forecast_mae",
    "forecast_growth_code",
    "oncogrid_priority_code",
]

usable_cols = [c for c in numeric_cols if c in pdf.columns and pdf[c].notna().sum() >= 2]
print(f"Columns included in correlation analysis ({len(usable_cols)}): {usable_cols}")

if len(usable_cols) < 2:
    raise ValueError("Not enough numeric columns with data to compute correlations.")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 2) Compute Pearson and Spearman matrices

# COMMAND ----------

pearson_corr = pdf[usable_cols].corr(method="pearson")
spearman_corr = pdf[usable_cols].corr(method="spearman")

def _flatten_corr(corr_df: pd.DataFrame, method: str) -> pd.DataFrame:
    rows = []
    for feature_x in corr_df.index:
        for feature_y in corr_df.columns:
            rows.append(
                {
                    "method": method,
                    "feature_x": str(feature_x),
                    "feature_y": str(feature_y),
                    "correlation": float(corr_df.loc[feature_x, feature_y]),
                }
            )
    out = pd.DataFrame(rows)
    out["abs_correlation"] = out["correlation"].abs()
    out["computed_at"] = datetime.now(timezone.utc)
    return out

corr_long = pd.concat(
    [
        _flatten_corr(pearson_corr, "pearson"),
        _flatten_corr(spearman_corr, "spearman"),
    ],
    ignore_index=True,
)

print(f"Correlation rows generated: {len(corr_long):,}")
print("Top non-self absolute correlations:")
display(
    corr_long[
        corr_long["feature_x"] != corr_long["feature_y"]
    ].sort_values("abs_correlation", ascending=False).head(20)
)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 3) Save to Unity Catalog Delta table

# COMMAND ----------

schema = StructType(
    [
        StructField("method", StringType(), False),
        StructField("feature_x", StringType(), False),
        StructField("feature_y", StringType(), False),
        StructField("correlation", DoubleType(), True),
        StructField("abs_correlation", DoubleType(), True),
        StructField("computed_at", TimestampType(), False),
    ]
)

out_sdf = spark.createDataFrame(corr_long, schema=schema)

(
    out_sdf.write.format("delta")
    .mode("overwrite")
    .option("overwriteSchema", "true")
    .saveAsTable(OUT_TABLE)
)

print(f"Saved correlation metrics → {OUT_TABLE}")

spark.sql(
    f"""
    SELECT method, feature_x, feature_y, correlation
    FROM {OUT_TABLE}
    WHERE feature_x <> feature_y
    ORDER BY abs(correlation) DESC
    LIMIT 20
    """
).show(truncate=False)

# COMMAND ----------

print("=" * 60)
print("Correlation Analysis — COMPLETE")
print("=" * 60)
print(f"Input table : {INTEL_TABLE}")
print(f"Output table: {OUT_TABLE}")
print("\nNext: Run 05_oncogrid_agent.py")
