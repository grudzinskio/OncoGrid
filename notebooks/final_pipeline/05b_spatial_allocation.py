# Databricks Notebook — run as a standard Python notebook
#
# 05b — Spatial Allocation View
#
# Purpose:
#   Build the geographic layer needed by the What-If intervention simulator.
#   Each US state centroid becomes a candidate allocation site, indexed via H3.
#   ~50 real NCI-designated cancer screening center locations are seeded into
#   a `screening_facilities` table and also H3-indexed.
#
#   The notebook then:
#     1. Computes h3_distance from each state centroid to every facility and
#        takes the minimum (nearest_facility_dist_h3) per state.
#     2. Joins distance data with aggregated oncogrid_query_view signals to
#        produce pre-normalized Z components for the allocation scoring formula:
#
#            Score = (W_vol × Z_vol) + (W_disp × Z_disp) + (W_dist × Z_dist)
#
#        Where:
#            Z_vol  = normalized avg forecasted incidence rate  (macro signal)
#            Z_disp = normalized avg GBC disparity probability  (micro signal)
#            Z_dist = inverted normalized H3 distance           (farther → higher need)
#
#     3. Saves candidate_allocation_sites (Delta table) with raw Z components.
#        The backend applies W weights and normalizes dynamically.
#     4. Creates oncogrid_allocation_view (SQL VIEW) as the clean query contract.
#
# Inputs (must already exist):
#   defibrillating_databricks.cancer_data.oncogrid_query_view   (notebook 04)
#
# Outputs:
#   defibrillating_databricks.cancer_data.screening_facilities      (seeded Delta)
#   defibrillating_databricks.cancer_data.candidate_allocation_sites (Delta)
#   defibrillating_databricks.cancer_data.oncogrid_allocation_view  (SQL VIEW)
#
# Run order: 01 → 02 → 03 → 04 → 04b → 05 → THIS
# Compute  : Databricks Serverless
#
# H3 resolution 4 used throughout:
#   Each hex cell ≈ 1,770 km² — resolves meaningful cross-state distances.
#   h3_longlatash3(longitude, latitude, resolution) — longitude first.
#   h3_distance(cell1, cell2) — returns integer grid steps.

# COMMAND ----------

from pyspark.sql import functions as F, types as T

CATALOG = "defibrillating_databricks"
SCHEMA  = "cancer_data"

QUERY_VIEW          = f"{CATALOG}.{SCHEMA}.oncogrid_query_view"
FACILITIES_TABLE    = f"{CATALOG}.{SCHEMA}.screening_facilities"
CANDIDATES_TABLE    = f"{CATALOG}.{SCHEMA}.candidate_allocation_sites"
ALLOCATION_VIEW     = f"{CATALOG}.{SCHEMA}.oncogrid_allocation_view"

H3_RESOLUTION = 4

print(f"Query view        : {QUERY_VIEW}")
print(f"Facilities table  : {FACILITIES_TABLE}")
print(f"Candidates table  : {CANDIDATES_TABLE}")
print(f"Allocation view   : {ALLOCATION_VIEW}")
print(f"H3 resolution     : {H3_RESOLUTION}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 1. Seed NCI-Designated Cancer Center Locations → `screening_facilities`
# MAGIC
# MAGIC Real geographic coordinates for ~50 NCI-designated comprehensive and
# MAGIC clinical cancer centers across the US. These represent the existing
# MAGIC screening infrastructure that the allocation model must account for
# MAGIC (Z_dist signal: states farther from existing centers score higher need).

# COMMAND ----------

facilities_data = [
    # (facility_name, state, longitude, latitude)
    ("MD Anderson Cancer Center",                    "Texas",          -95.3976,  29.7070),
    ("Baylor College of Medicine Cancer Center",     "Texas",          -95.3969,  29.7105),
    ("Mays Cancer Center UT Health San Antonio",     "Texas",          -98.5862,  29.5063),
    ("Harold C Simmons Cancer Center UT Southwestern","Texas",         -96.8398,  32.8123),
    ("Memorial Sloan Kettering Cancer Center",       "New York",       -73.9568,  40.7642),
    ("Roswell Park Comprehensive Cancer Center",     "New York",       -78.8761,  42.8894),
    ("Dana-Farber Cancer Institute",                 "Massachusetts",  -71.1073,  42.3374),
    ("Mass General Hospital Cancer Center",          "Massachusetts",  -71.0688,  42.3632),
    ("Yale Cancer Center",                           "Connecticut",    -72.9368,  41.3035),
    ("Johns Hopkins Kimmel Cancer Center",           "Maryland",       -76.5929,  39.2955),
    ("Georgetown Lombardi Comprehensive Cancer Ctr", "District of Columbia",-77.0714, 38.9070),
    ("Fred Hutchinson Cancer Center",                "Washington",     -122.3329, 47.6265),
    ("OHSU Knight Cancer Institute",                 "Oregon",         -122.6862, 45.4995),
    ("UCSF Helen Diller Cancer Center",              "California",     -122.4581, 37.7631),
    ("Stanford Cancer Institute",                    "California",     -122.1731, 37.4329),
    ("UCLA Jonsson Comprehensive Cancer Center",     "California",     -118.4452, 34.0689),
    ("UC San Diego Moores Cancer Center",            "California",     -117.2318, 32.8766),
    ("City of Hope Comprehensive Cancer Center",     "California",     -117.9644, 34.1393),
    ("University of Colorado Cancer Center",         "Colorado",       -104.8378, 39.7446),
    ("Mayo Clinic Comprehensive Cancer Center",      "Minnesota",      -92.4667,  44.0224),
    ("University of Minnesota Masonic Cancer Center","Minnesota",      -93.2249,  44.9736),
    ("Vanderbilt-Ingram Cancer Center",              "Tennessee",      -86.8015,  36.1420),
    ("UAB Comprehensive Cancer Center",              "Alabama",        -86.8006,  33.5059),
    ("Winship Cancer Institute Emory University",    "Georgia",        -84.3247,  33.7940),
    ("Hollings Cancer Center MUSC",                  "South Carolina", -79.9518,  32.7887),
    ("Massey Cancer Center VCU",                     "Virginia",       -77.4296,  37.5454),
    ("UVA Cancer Center",                            "Virginia",       -78.5083,  38.0336),
    ("Duke Cancer Institute",                        "North Carolina", -78.9382,  35.9949),
    ("UNC Lineberger Comprehensive Cancer Center",   "North Carolina", -79.0547,  35.9061),
    ("Wake Forest Baptist Comprehensive Cancer Ctr", "North Carolina", -80.2502,  36.0985),
    ("Sidney Kimmel Cancer Center Jefferson",        "Pennsylvania",   -75.1751,  39.9452),
    ("Penn Medicine Abramson Cancer Center",         "Pennsylvania",   -75.1943,  39.9484),
    ("UPMC Hillman Cancer Center",                   "Pennsylvania",   -79.9613,  40.4412),
    ("Case Comprehensive Cancer Center",             "Ohio",           -81.6091,  41.5057),
    ("Ohio State Comprehensive Cancer Center James", "Ohio",           -83.0218,  40.0064),
    ("Northwestern Lurie Comprehensive Cancer Ctr",  "Illinois",       -87.6217,  41.8964),
    ("UChicago Medicine Comprehensive Cancer Ctr",   "Illinois",       -87.6006,  41.7872),
    ("IU Melvin and Bren Simon Cancer Center",       "Indiana",        -86.1697,  39.7799),
    ("University of Michigan Rogel Cancer Center",   "Michigan",       -83.7430,  42.2808),
    ("University of Wisconsin Carbone Cancer Center","Wisconsin",      -89.4301,  43.0766),
    ("Siteman Cancer Center Washington University",  "Missouri",       -90.2627,  38.6362),
    ("University of Iowa Holden Cancer Center",      "Iowa",           -91.5364,  41.6611),
    ("University of Kansas Cancer Center",           "Kansas",         -94.6343,  39.0482),
    ("Moffitt Cancer Center",                        "Florida",        -82.5065,  27.9947),
    ("University of Arizona Cancer Center",          "Arizona",        -110.9476, 32.2399),
    ("UNM Comprehensive Cancer Center",              "New Mexico",     -106.6569, 35.0650),
    ("Huntsman Cancer Institute University of Utah", "Utah",           -111.8424, 40.7684),
    ("University of Arkansas Cancer Center",         "Arkansas",       -92.3323,  34.7465),
    ("LSU Health New Orleans Cancer Center",         "Louisiana",      -90.0886,  29.9511),
    ("University of Mississippi Medical Cancer Ctr", "Mississippi",    -90.1773,  32.3337),
]

schema = T.StructType([
    T.StructField("facility_name", T.StringType(),  False),
    T.StructField("state",         T.StringType(),  False),
    T.StructField("longitude",     T.DoubleType(),  False),
    T.StructField("latitude",      T.DoubleType(),  False),
])

facilities_sdf = (
    spark.createDataFrame(facilities_data, schema)
    .withColumn("h3_index", F.expr(f"h3_longlatash3(longitude, latitude, {H3_RESOLUTION})"))
    .withColumn("facility_id", F.monotonically_increasing_id())
)

print(f"Seeding {facilities_sdf.count()} screening facilities")
facilities_sdf.show(5, truncate=False)

(
    facilities_sdf.write
    .format("delta")
    .mode("overwrite")
    .option("overwriteSchema", "true")
    .saveAsTable(FACILITIES_TABLE)
)
print(f"Saved → {FACILITIES_TABLE}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 2. Build State Centroid Candidate Sites
# MAGIC
# MAGIC One candidate allocation site per state (geographic centroid).
# MAGIC H3-indexed at the same resolution as facilities so h3_distance is comparable.

# COMMAND ----------

state_centroids = [
    # (state, longitude, latitude)
    ("Alabama",              -86.7911, 32.8067),
    ("Alaska",              -152.4044, 61.3707),
    ("Arizona",             -111.4312, 33.7298),
    ("Arkansas",             -92.3731, 34.9697),
    ("California",          -119.6816, 36.1162),
    ("Colorado",            -105.3111, 39.0598),
    ("Connecticut",          -72.7554, 41.5978),
    ("Delaware",             -75.5071, 39.3185),
    ("District of Columbia", -77.0269, 38.9074),
    ("Florida",              -81.6868, 27.7663),
    ("Georgia",              -83.6431, 33.0406),
    ("Hawaii",              -157.4983, 21.0943),
    ("Idaho",               -114.4788, 44.2405),
    ("Illinois",             -88.9861, 40.3495),
    ("Indiana",              -86.2583, 39.8494),
    ("Iowa",                 -93.2105, 42.0115),
    ("Kansas",               -96.7265, 38.5266),
    ("Kentucky",             -84.6701, 37.6681),
    ("Louisiana",            -91.8678, 31.1700),
    ("Maine",                -69.3819, 44.6939),
    ("Maryland",             -76.8021, 39.0639),
    ("Massachusetts",        -71.5301, 42.2302),
    ("Michigan",             -84.5361, 43.3266),
    ("Minnesota",            -93.9002, 45.6945),
    ("Mississippi",          -89.6787, 32.7416),
    ("Missouri",             -92.2884, 38.4561),
    ("Montana",             -110.4544, 46.9219),
    ("Nebraska",             -98.2681, 41.1254),
    ("Nevada",              -117.0554, 38.3135),
    ("New Hampshire",        -71.5639, 43.4525),
    ("New Jersey",           -74.5210, 40.2989),
    ("New Mexico",          -106.2485, 34.8405),
    ("New York",             -74.9481, 42.1657),
    ("North Carolina",       -79.8064, 35.6301),
    ("North Dakota",         -99.7840, 47.5289),
    ("Ohio",                 -82.7649, 40.3888),
    ("Oklahoma",             -96.9289, 35.5653),
    ("Oregon",              -122.0709, 44.5720),
    ("Pennsylvania",         -77.2098, 40.5908),
    ("Rhode Island",         -71.5118, 41.6809),
    ("South Carolina",       -80.9450, 33.8569),
    ("South Dakota",         -99.4388, 44.2998),
    ("Tennessee",            -86.6923, 35.7478),
    ("Texas",                -97.5635, 31.0545),
    ("Utah",                -111.8624, 40.1500),
    ("Vermont",              -72.7107, 44.0459),
    ("Virginia",             -78.1700, 37.7693),
    ("Washington",          -121.4905, 47.4009),
    ("West Virginia",        -80.9545, 38.4912),
    ("Wisconsin",            -89.6165, 44.2685),
    ("Wyoming",             -107.3025, 42.7560),
]

centroid_schema = T.StructType([
    T.StructField("state",     T.StringType(), False),
    T.StructField("longitude", T.DoubleType(), False),
    T.StructField("latitude",  T.DoubleType(), False),
])

centroids_sdf = (
    spark.createDataFrame(state_centroids, centroid_schema)
    .withColumn("h3_index", F.expr(f"h3_longlatash3(longitude, latitude, {H3_RESOLUTION})"))
)

print(f"State centroids: {centroids_sdf.count()} rows")
centroids_sdf.show(5, truncate=False)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 3. Compute Nearest Facility Distance per State (Haversine, km)
# MAGIC
# MAGIC Cross-join state centroids × screening facilities, compute Haversine
# MAGIC great-circle distance in km for every pair, then collapse to the minimum
# MAGIC per state. The cross-join is small (51 × 50 = 2,550 pairs) so it is safe.
# MAGIC
# MAGIC Haversine is used instead of h3_distance because h3_distance is undefined
# MAGIC when two cells span an icosahedral pentagon boundary (hits Alaska / Hawaii
# MAGIC vs contiguous-US facilities). Haversine is always defined and more
# MAGIC interpretable ("km from nearest center" vs "H3 grid steps").

# COMMAND ----------

centroids_sdf.createOrReplaceTempView("state_centroids_tmp")
facilities_sdf.createOrReplaceTempView("screening_facilities_tmp")

distances_sdf = spark.sql("""
SELECT
    c.state,
    c.longitude,
    c.latitude,
    c.h3_index,
    ROUND(MIN(
        2 * 6371 * ASIN(SQRT(
            POW(SIN(RADIANS((f.latitude  - c.latitude)  / 2)), 2) +
            COS(RADIANS(c.latitude)) * COS(RADIANS(f.latitude)) *
            POW(SIN(RADIANS((f.longitude - c.longitude) / 2)), 2)
        ))
    ), 1) AS nearest_facility_dist_km
FROM state_centroids_tmp c
CROSS JOIN screening_facilities_tmp f
GROUP BY c.state, c.longitude, c.latitude, c.h3_index
""")

print(f"State-facility distance rows: {distances_sdf.count()}")
distances_sdf.orderBy("nearest_facility_dist_km", ascending=False).show(10, truncate=False)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 4. Aggregate Z Components from oncogrid_query_view
# MAGIC
# MAGIC Pull two raw signals per state (un-normalized — the backend normalizes
# MAGIC dynamically when it applies user-supplied W weights):
# MAGIC
# MAGIC   Z_vol_raw  = AVG(avg_forecasted_incidence_rate)  [All Races, Male and Female]
# MAGIC                → represents the macro volume burden forecast
# MAGIC   Z_disp_raw = AVG(high_risk_probability)          [specific demographic cohorts]
# MAGIC                → average GBC micro disparity score across all cohorts

# COMMAND ----------

intel_agg_sdf = spark.sql(f"""
SELECT
    state,
    AVG(avg_forecasted_incidence_rate)                     AS z_vol_raw,
    AVG(CASE
        WHEN race != 'All Races' AND gender != 'Male and Female'
        THEN high_risk_probability
        END)                                               AS z_disp_raw,
    COUNT(CASE
        WHEN race != 'All Races' AND gender != 'Male and Female'
        THEN 1 END)                                        AS n_cohorts
FROM {QUERY_VIEW}
GROUP BY state
""")

print(f"Intel aggregates: {intel_agg_sdf.count()} states")
intel_agg_sdf.show(10, truncate=False)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 5. Join Distance + Intel Signals → candidate_allocation_sites

# COMMAND ----------

candidates_sdf = distances_sdf.join(intel_agg_sdf, on="state", how="inner")

print(f"Candidate allocation sites: {candidates_sdf.count()} rows")
print("\nSample — sorted by nearest_facility_dist_km DESC (most underserved by distance):")
candidates_sdf.orderBy("nearest_facility_dist_km", ascending=False).show(10, truncate=False)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 6. Save candidate_allocation_sites Delta Table

# COMMAND ----------

(
    candidates_sdf.write
    .format("delta")
    .mode("overwrite")
    .option("overwriteSchema", "true")
    .saveAsTable(CANDIDATES_TABLE)
)

row_count = spark.table(CANDIDATES_TABLE).count()
print(f"Saved {row_count} rows → {CANDIDATES_TABLE}")

print("\nTop 10 states by distance-from-facility in km (highest Z_dist need):")
(
    spark.table(CANDIDATES_TABLE)
    .orderBy("nearest_facility_dist_km", ascending=False)
    .select("state", "nearest_facility_dist_km", "z_vol_raw", "z_disp_raw")
    .show(10, truncate=False)
)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 7. Create oncogrid_allocation_view
# MAGIC
# MAGIC Clean SQL VIEW over candidate_allocation_sites.  The backend reads this view
# MAGIC to retrieve raw Z components, normalizes them in pandas (min-max across the
# MAGIC full result set), applies user-supplied W weights, and returns ranked sites.
# MAGIC
# MAGIC Columns intentionally kept raw so weights remain fully dynamic server-side.

# COMMAND ----------

spark.sql(f"""
CREATE OR REPLACE VIEW {ALLOCATION_VIEW}
COMMENT 'Spatial allocation query layer for the OncoGrid What-If simulator.
Each row is a US state candidate allocation site indexed at H3 resolution 4.

Raw Z components (un-normalized) for the scoring formula:
  Score = (W_vol × Z_vol) + (W_disp × Z_disp) + (W_dist × Z_dist)

nearest_facility_dist_km: Haversine great-circle distance (km) from state
centroid to the nearest NCI screening facility. Used to compute Z_dist.
Haversine is used instead of h3_distance to avoid undefined-distance errors
for Alaska/Hawaii vs contiguous-US cells (H3 pentagon boundary issue).

Normalization and W weight application happen in the FastAPI backend
(simulations.py) at request time, keeping weights fully dynamic.

Do NOT bake weights into this view — it would break the interactive slider UX.
Rebuild by re-running 05b_spatial_allocation.py after 04 or 03 is refreshed.'
AS
SELECT
    state,
    longitude,
    latitude,
    h3_index,
    ROUND(nearest_facility_dist_km, 1)              AS nearest_facility_dist_km,
    ROUND(z_vol_raw,  4)                            AS z_vol_raw,
    ROUND(z_disp_raw, 4)                            AS z_disp_raw,
    n_cohorts
FROM {CANDIDATES_TABLE}
""")

print(f"Allocation view created: {ALLOCATION_VIEW}")
spark.sql(f"SELECT * FROM {ALLOCATION_VIEW} ORDER BY z_vol_raw DESC LIMIT 10").show(truncate=False)

# COMMAND ----------

print("=" * 60)
print("Spatial Allocation Layer — COMPLETE")
print("=" * 60)
print(f"\nDelta table  : {CANDIDATES_TABLE}")
print(f"Facilities   : {FACILITIES_TABLE}")
print(f"Query view   : {ALLOCATION_VIEW}")
print("""
Downstream:
  FastAPI POST /simulations/allocate queries oncogrid_allocation_view,
  normalizes Z columns in pandas, applies W weights, and returns
  ranked AllocatedSite objects with per-state machines_allocated counts.

To rebuild after new CDC data or model retraining:
  Re-run 03 → 04 → this notebook.
  The simulations endpoint requires no code changes.
""")
