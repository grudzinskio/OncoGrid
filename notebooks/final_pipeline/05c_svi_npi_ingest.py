# Databricks Notebook — run as a standard Python notebook
#
# 05c — SVI + NPI Government Data Ingest
#
# Purpose:
#   Replace hardcoded facility coordinates and city candidates with real
#   government data from two public sources:
#
#   1. CMS NPI Registry API → screening_facilities (Delta table, overwrite)
#      Fetches real oncology practice locations for taxonomy codes:
#        207RX0202X  Radiation Oncology
#        207RN0300X  Hematology & Oncology
#      Addresses are batch-geocoded via the US Census Geocoder (no API key).
#      State centroid coordinates are used as a fallback when geocoding fails.
#
#   2. CDC Social Vulnerability Index (SVI) 2022 → svi_tracts (Delta table)
#      Downloads the national SVI 2022 census tract Parquet from Source Cooperative
#      (mirrors the official CDC/ATSDR SVI 2022 release; CDC no longer exposes a
#      static direct CSV URL — the download portal is JavaScript-driven).
#      Keeps FIPS, LATITUDE, LONGITUDE, RPL_THEMES (0–1 composite vulnerability
#      score), E_TOTPOP, STATE, ST_ABBR, COUNTY, LOCATION.
#      Tracts where RPL_THEMES = -999 (data suppressed) are dropped.
#
# Downstream:
#   05b_spatial_allocation.py — reads spark.table(screening_facilities) instead
#     of re-seeding the hardcoded 50-point list.
#   simulations.py — queries svi_tracts for tract-level disparity scoring:
#     RPL_THEMES replaces the state-level z_disp_raw average as the disparity
#     signal; tract centroid lat/lon replaces the hardcoded city coordinates.
#
# Run order: 01 → 02 → 03 → 04 → 04b → 05 → THIS → 05b
# Compute  : Databricks Serverless
#
# External APIs (all free, no authentication required):
#   NPI Registry    https://npiregistry.cms.hhs.gov/api/?version=2.1
#   Census Geocoder https://geocoding.geo.census.gov/geocoder/locations/addressbatch
#   SVI 2022 mirror https://data.source.coop/cboettig/social-vulnerability/2022/SVI2022_US_tract.parquet
#     (CDC discontinued static CSV URLs; Source Cooperative mirrors the same data)

# COMMAND ----------

# MAGIC %pip install requests pandas --quiet

# COMMAND ----------

import csv
import io
import time
import logging
import requests
import pandas as pd
from pyspark.sql import functions as F, types as T

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
logger = logging.getLogger(__name__)

CATALOG = "defibrillating_databricks"
SCHEMA  = "cancer_data"
H3_RESOLUTION = 4

FACILITIES_TABLE = f"{CATALOG}.{SCHEMA}.screening_facilities"
SVI_TABLE        = f"{CATALOG}.{SCHEMA}.svi_tracts"

NPI_API_BASE  = "https://npiregistry.cms.hhs.gov/api/"
GEOCODER_URL  = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch"
SVI_PARQUET_URL = "https://data.source.coop/cboettig/social-vulnerability/2022/SVI2022_US_tract.parquet"

# Taxonomy codes to keep (filter applied after fetch since API does substring search)
TARGET_TAXONOMY_CODES = {"207RX0202X", "207RN0300X"}
# Descriptions passed to the API — matched by the API against taxonomy descriptions
TAXONOMY_DESCRIPTIONS = ["Radiation Oncology", "Hematology & Oncology"]

# NPI REST API hard cap: 1 200 results per search term, 200 per page
NPI_PAGE_SIZE   = 200
NPI_MAX_RECORDS = 1200

print(f"Facilities table : {FACILITIES_TABLE}")
print(f"SVI tracts table : {SVI_TABLE}")

# COMMAND ----------

# Standard US state abbreviation → full name lookup
STATE_ABBR_TO_NAME: dict[str, str] = {
    "AL": "Alabama",            "AK": "Alaska",          "AZ": "Arizona",
    "AR": "Arkansas",           "CA": "California",      "CO": "Colorado",
    "CT": "Connecticut",        "DE": "Delaware",         "DC": "District of Columbia",
    "FL": "Florida",            "GA": "Georgia",          "HI": "Hawaii",
    "ID": "Idaho",              "IL": "Illinois",         "IN": "Indiana",
    "IA": "Iowa",               "KS": "Kansas",           "KY": "Kentucky",
    "LA": "Louisiana",          "ME": "Maine",            "MD": "Maryland",
    "MA": "Massachusetts",      "MI": "Michigan",         "MN": "Minnesota",
    "MS": "Mississippi",        "MO": "Missouri",         "MT": "Montana",
    "NE": "Nebraska",           "NV": "Nevada",           "NH": "New Hampshire",
    "NJ": "New Jersey",         "NM": "New Mexico",       "NY": "New York",
    "NC": "North Carolina",     "ND": "North Dakota",     "OH": "Ohio",
    "OK": "Oklahoma",           "OR": "Oregon",           "PA": "Pennsylvania",
    "RI": "Rhode Island",       "SC": "South Carolina",   "SD": "South Dakota",
    "TN": "Tennessee",          "TX": "Texas",            "UT": "Utah",
    "VT": "Vermont",            "VA": "Virginia",         "WA": "Washington",
    "WV": "West Virginia",      "WI": "Wisconsin",        "WY": "Wyoming",
}

# State centroid coordinates (longitude, latitude) — used as geocoding fallback
STATE_CENTROIDS: dict[str, tuple[float, float]] = {
    "Alabama": (-86.7911, 32.8067),           "Alaska": (-152.4044, 61.3707),
    "Arizona": (-111.4312, 33.7298),           "Arkansas": (-92.3731, 34.9697),
    "California": (-119.6816, 36.1162),        "Colorado": (-105.3111, 39.0598),
    "Connecticut": (-72.7554, 41.5978),        "Delaware": (-75.5071, 39.3185),
    "District of Columbia": (-77.0269, 38.9074), "Florida": (-81.6868, 27.7663),
    "Georgia": (-83.6431, 33.0406),            "Hawaii": (-157.4983, 21.0943),
    "Idaho": (-114.4788, 44.2405),             "Illinois": (-88.9861, 40.3495),
    "Indiana": (-86.2583, 39.8494),            "Iowa": (-93.2105, 42.0115),
    "Kansas": (-96.7265, 38.5266),             "Kentucky": (-84.6701, 37.6681),
    "Louisiana": (-91.8678, 31.1700),          "Maine": (-69.3819, 44.6939),
    "Maryland": (-76.8021, 39.0639),           "Massachusetts": (-71.5301, 42.2302),
    "Michigan": (-84.5361, 43.3266),           "Minnesota": (-93.9002, 45.6945),
    "Mississippi": (-89.6787, 32.7416),        "Missouri": (-92.2884, 38.4561),
    "Montana": (-110.4544, 46.9219),           "Nebraska": (-98.2681, 41.1254),
    "Nevada": (-117.0554, 38.3135),            "New Hampshire": (-71.5639, 43.4525),
    "New Jersey": (-74.5210, 40.2989),         "New Mexico": (-106.2485, 34.8405),
    "New York": (-74.9481, 42.1657),           "North Carolina": (-79.8064, 35.6301),
    "North Dakota": (-99.7840, 47.5289),       "Ohio": (-82.7649, 40.3888),
    "Oklahoma": (-96.9289, 35.5653),           "Oregon": (-122.0709, 44.5720),
    "Pennsylvania": (-77.2098, 40.5908),       "Rhode Island": (-71.5118, 41.6809),
    "South Carolina": (-80.9450, 33.8569),     "South Dakota": (-99.4388, 44.2998),
    "Tennessee": (-86.6923, 35.7478),          "Texas": (-97.5635, 31.0545),
    "Utah": (-111.8624, 40.1500),              "Vermont": (-72.7107, 44.0459),
    "Virginia": (-78.1700, 37.7693),           "Washington": (-121.4905, 47.4009),
    "West Virginia": (-80.9545, 38.4912),      "Wisconsin": (-89.6165, 44.2685),
    "Wyoming": (-107.3025, 42.7560),
}

# COMMAND ----------

# MAGIC %md
# MAGIC ## 1. Fetch NPI Providers — CMS NPI Registry API
# MAGIC
# MAGIC Paginates the NPPES NPI Registry API (v2.1) for two oncology taxonomy
# MAGIC descriptions, deduplicates by NPI number, and filters to exact taxonomy
# MAGIC codes 207RX0202X and 207RN0300X.
# MAGIC
# MAGIC API cap: 1,200 results per search term (200 per page × 6 pages).

# COMMAND ----------

def _fetch_npi_page(taxonomy_desc: str, skip: int) -> list[dict]:
    """Fetch one page of NPI results for a given taxonomy description."""
    params = {
        "version": "2.1",
        "taxonomy_description": taxonomy_desc,
        "limit": NPI_PAGE_SIZE,
        "skip": skip,
    }
    try:
        resp = requests.get(NPI_API_BASE, params=params, timeout=30)
        resp.raise_for_status()
        return resp.json().get("results", [])
    except Exception as exc:
        logger.warning(f"NPI fetch failed (desc={taxonomy_desc}, skip={skip}): {exc}")
        return []


def _extract_npi_record(result: dict) -> dict | None:
    """
    Parse one NPI API result object.
    Returns a clean record dict or None if the record should be skipped
    (wrong taxonomy code, non-US state, or missing address).
    """
    # Confirm the provider has one of our target taxonomy codes
    taxonomy_code = None
    for t in result.get("taxonomies", []):
        if t.get("code") in TARGET_TAXONOMY_CODES:
            taxonomy_code = t["code"]
            break
    if taxonomy_code is None:
        return None

    # Prefer the practice location address over the mailing address
    addresses = result.get("addresses", [])
    loc_addr = next(
        (a for a in addresses if a.get("address_purpose") == "LOCATION"),
        addresses[0] if addresses else None,
    )
    if loc_addr is None:
        return None

    state_abbr = (loc_addr.get("state") or "").strip().upper()
    state_name = STATE_ABBR_TO_NAME.get(state_abbr)
    if not state_name:
        return None  # territories (PR, GU, VI, …) — skip

    basic      = result.get("basic", {})
    enum_type  = result.get("enumeration_type", "")   # top-level field, not in basic
    if "NPI-2" in enum_type:
        name = (basic.get("organization_name") or "").strip()
    else:
        # Individual provider — try multiple name field combinations
        last  = (basic.get("last_name")  or "").strip()
        first = (basic.get("first_name") or "").strip()
        cred  = (basic.get("credential") or "").strip()
        if last:
            parts = [p for p in [first, last] if p]
            name  = "Dr. " + " ".join(parts)
            if cred:
                name += f", {cred}"
        else:
            # Authorized-official fields (sometimes populated when basic is empty)
            ao_last  = (basic.get("authorized_official_last_name")  or "").strip()
            ao_first = (basic.get("authorized_official_first_name") or "").strip()
            if ao_last:
                name = "Dr. " + " ".join(p for p in [ao_first, ao_last] if p)
            else:
                name = ""
    if not name:
        name = f"Oncology Provider {result.get('number', 'unknown')}"

    return {
        "npi":           str(result.get("number", "")),
        "facility_name": name,
        "state":         state_name,
        "state_abbr":    state_abbr,
        "address_1":     (loc_addr.get("address_1") or "").strip(),
        "city":          (loc_addr.get("city")      or "").strip(),
        "postal_code":   (loc_addr.get("postal_code") or "")[:5].strip(),
        "taxonomy_code": taxonomy_code,
    }


def fetch_all_npi_providers() -> list[dict]:
    """
    Paginate the NPI API for both taxonomy descriptions and return a
    deduplicated list of provider records (keyed by NPI number).
    """
    seen_npis: set[str]  = set()
    records:   list[dict] = []

    for desc in TAXONOMY_DESCRIPTIONS:
        logger.info(f"Fetching: {desc}")
        for skip in range(0, NPI_MAX_RECORDS, NPI_PAGE_SIZE):
            page = _fetch_npi_page(desc, skip)
            if not page:
                logger.info(f"  No more results at skip={skip}")
                break
            added = 0
            for result in page:
                rec = _extract_npi_record(result)
                if rec and rec["npi"] not in seen_npis:
                    seen_npis.add(rec["npi"])
                    records.append(rec)
                    added += 1
            logger.info(f"  skip={skip:4d}: page={len(page)}, new={added}, total={len(records)}")
            time.sleep(0.3)  # respect API rate limits

    logger.info(f"Total unique oncology providers: {len(records)}")
    return records

# COMMAND ----------

print("Fetching NPI providers from CMS registry...")
npi_records = fetch_all_npi_providers()
print(f"\nTotal unique providers fetched: {len(npi_records):,}")

# Distribution by taxonomy code and state
npi_df_check = pd.DataFrame(npi_records)
if not npi_df_check.empty:
    print("\nBy taxonomy code:")
    print(npi_df_check["taxonomy_code"].value_counts().to_string())
    print(f"\nStates covered: {npi_df_check['state'].nunique()}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 2. Geocode NPI Addresses — US Census Geocoder Batch API
# MAGIC
# MAGIC The NPI registry stores addresses but no coordinates. The Census Geocoder
# MAGIC batch endpoint accepts up to 10 000 addresses per request and is free with
# MAGIC no API key. Records that fail geocoding (match = "No_Match") fall back to
# MAGIC their state's geographic centroid so every provider gets a coordinate.

# COMMAND ----------

def _geocode_batch_chunk(chunk_records: list[dict]) -> dict[str, tuple[float, float]]:
    """
    Send one batch of up to 9 000 addresses to the Census Geocoder.
    Returns a dict mapping NPI → (longitude, latitude) for matched records.
    """
    header = "Unique_ID,Street_Address,City,State,ZIP"
    lines  = []
    for r in chunk_records:
        addr = r["address_1"].replace(",", " ")
        city = r["city"].replace(",", " ")
        lines.append(f'{r["npi"]},{addr},{city},{r["state_abbr"]},{r["postal_code"]}')

    csv_payload = header + "\n" + "\n".join(lines)
    result: dict[str, tuple[float, float]] = {}

    try:
        resp = requests.post(
            GEOCODER_URL,
            data={"benchmark": "Public_AR_Current"},
            files={"addressFile": ("addresses.csv", csv_payload.encode("utf-8"), "text/csv")},
            timeout=300,
        )
        resp.raise_for_status()

        # Response columns (RFC-4180 CSV — must use csv.reader; address fields
        # contain commas that break naive line.split(",") column indexing):
        # Unique_ID, Input_Address, Match, Match_Type, Out_Address, Coordinates,
        # Tiger_Line_ID, Tiger_Side
        reader = csv.reader(io.StringIO(resp.text))
        for row in reader:
            if len(row) < 6:
                continue
            npi_id = row[0].strip()
            match  = row[2].strip()   # "Match", "Tie", or "No_Match"
            coords = row[5].strip()   # "lon,lat" when matched
            if match in ("Match", "Tie") and coords:
                try:
                    lon_s, lat_s = coords.split(",")
                    result[npi_id] = (float(lon_s), float(lat_s))
                except ValueError:
                    pass
    except Exception as exc:
        logger.warning(f"Census Geocoder chunk failed: {exc}")

    return result


def geocode_all_providers(records: list[dict]) -> dict[str, tuple[float, float]]:
    """Geocode all provider records in chunks ≤ 9 000."""
    CHUNK = 9_000
    coords: dict[str, tuple[float, float]] = {}
    for start in range(0, len(records), CHUNK):
        chunk = records[start : start + CHUNK]
        logger.info(f"Geocoding records {start}–{start + len(chunk) - 1}...")
        chunk_result = _geocode_batch_chunk(chunk)
        coords.update(chunk_result)
        logger.info(f"  Matched so far: {len(coords)}")
        if start + CHUNK < len(records):
            time.sleep(2)  # pause between large batches
    return coords

# COMMAND ----------

print("Geocoding provider addresses via Census Geocoder...")
coords_map = geocode_all_providers(npi_records)

geocoded = len(coords_map)
fallback  = len(npi_records) - geocoded
match_pct = geocoded / len(npi_records) * 100 if npi_records else 0
print(f"\nGeocoding results:")
print(f"  Matched (geocoded)     : {geocoded:,} ({match_pct:.1f}%)")
print(f"  Fallback (state centroid): {fallback:,} ({100 - match_pct:.1f}%)")

# COMMAND ----------

# MAGIC %md
# MAGIC ## 3. Build & Save `screening_facilities` Delta Table

# COMMAND ----------

facility_rows = []
for r in npi_records:
    if r["npi"] in coords_map:
        lon, lat = coords_map[r["npi"]]
    else:
        centroid = STATE_CENTROIDS.get(r["state"])
        if centroid is None:
            continue
        lon, lat = centroid

    facility_rows.append({
        "facility_name": r["facility_name"],
        "state":         r["state"],
        "longitude":     float(lon),
        "latitude":      float(lat),
        "npi":           r["npi"],
        "taxonomy_code": r["taxonomy_code"],
    })

facilities_pd = pd.DataFrame(facility_rows)
print(f"Facility records to write: {len(facilities_pd):,}")
print(facilities_pd.groupby("taxonomy_code").size().rename("count").to_frame().to_string())

# COMMAND ----------

facilities_schema = T.StructType([
    T.StructField("facility_name", T.StringType(), False),
    T.StructField("state",         T.StringType(), False),
    T.StructField("longitude",     T.DoubleType(), False),
    T.StructField("latitude",      T.DoubleType(), False),
    T.StructField("npi",           T.StringType(), True),
    T.StructField("taxonomy_code", T.StringType(), True),
])

facilities_sdf = (
    spark.createDataFrame(facilities_pd, schema=facilities_schema)
    .withColumn("h3_index",    F.expr(f"h3_longlatash3(longitude, latitude, {H3_RESOLUTION})"))
    .withColumn("facility_id", F.monotonically_increasing_id())
)

(
    facilities_sdf.write
    .format("delta")
    .mode("overwrite")
    .option("overwriteSchema", "true")
    .saveAsTable(FACILITIES_TABLE)
)

row_count = spark.table(FACILITIES_TABLE).count()
print(f"\nSaved {row_count:,} rows → {FACILITIES_TABLE}")
spark.table(FACILITIES_TABLE).show(10, truncate=False)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 4. Download CDC SVI 2022 → `svi_tracts`
# MAGIC
# MAGIC The CDC Social Vulnerability Index 2022 national dataset contains one row per
# MAGIC US census tract (~74 k tracts). RPL_THEMES is the composite percentile rank
# MAGIC across all 16 vulnerability indicators (0 = least vulnerable, 1 = most
# MAGIC vulnerable). Values of -999 indicate suppressed data and are excluded.
# MAGIC
# MAGIC Source: Source Cooperative mirror of CDC/ATSDR SVI 2022
# MAGIC   https://source.coop/cboettig/social-vulnerability/2022/SVI2022_US_tract.parquet
# MAGIC (CDC discontinued static direct CSV URLs; data is identical to the official release)

# COMMAND ----------

print(f"Downloading SVI 2022 census tract data (Parquet)...")
print(f"URL: {SVI_PARQUET_URL}")

try:
    resp = requests.get(SVI_PARQUET_URL, timeout=300, stream=True)
    resp.raise_for_status()
    svi_raw = pd.read_parquet(io.BytesIO(resp.content))
    print(f"Downloaded {len(svi_raw):,} rows, {len(svi_raw.columns)} columns")
except Exception as exc:
    raise RuntimeError(
        f"Failed to download SVI Parquet.\n"
        f"URL: {SVI_PARQUET_URL}\n"
        f"Error: {exc}\n\n"
        f"Alternative: download manually from\n"
        f"https://svi.cdc.gov/dataDownloads/data-download.html\n"
        f"(select 2022, Census Tracts, United States, CSV) and upload to DBFS."
    )

# COMMAND ----------

# Column names in the parquet may be uppercase (matching CDC CSV) or lowercase.
# Normalise to uppercase for consistent lookup, then lowercase at the end.
svi_raw.columns = [c.upper() for c in svi_raw.columns]

# Handle coordinate column name variants across CDC SVI export formats.
# The CSV export uses LATITUDE/LONGITUDE; some Parquet builds use INTPTLAT/INTPTLON.
_COORD_ALIASES = {"LATITUDE": ["INTPTLAT", "LAT", "Y"], "LONGITUDE": ["INTPTLON", "LON", "LONG", "X"]}
for canonical, alternatives in _COORD_ALIASES.items():
    if canonical not in svi_raw.columns:
        for alt in alternatives:
            if alt in svi_raw.columns:
                svi_raw = svi_raw.rename(columns={alt: canonical})
                print(f"  Mapped column {alt!r} → {canonical!r}")
                break

# If lat/lon are still missing, derive from Census Bureau tract centroid file.
# This file has the same 11-digit FIPS codes as SVI and is the authoritative source.
if "LATITUDE" not in svi_raw.columns or "LONGITUDE" not in svi_raw.columns:
    print("LATITUDE/LONGITUDE not found in SVI Parquet — joining Census tract centroids…")
    CENTROID_URL = (
        "https://www2.census.gov/geo/docs/reference/cenpop2020/tract/CenPop2020_Mean_TR.txt"
    )
    try:
        cen_resp = requests.get(CENTROID_URL, timeout=60)
        cen_resp.raise_for_status()
        import io as _io
        cen_df = pd.read_csv(_io.StringIO(cen_resp.text))
        cen_df.columns = [c.upper() for c in cen_df.columns]
        # Build 11-digit FIPS: STATEFP(2) + COUNTYFP(3) + TRACTCE(6)
        cen_df["FIPS"] = (
            cen_df["STATEFP"].astype(str).str.zfill(2)
            + cen_df["COUNTYFP"].astype(str).str.zfill(3)
            + cen_df["TRACTCE"].astype(str).str.zfill(6)
        )
        cen_df = cen_df[["FIPS", "LATITUDE", "LONGITUDE"]].rename(
            columns={"LATITUDE": "LATITUDE", "LONGITUDE": "LONGITUDE"}
        )
        # SVI FIPS may be stored as numeric; normalise to 11-char string
        svi_raw["FIPS"] = svi_raw["FIPS"].astype(str).str.zfill(11)
        svi_raw = svi_raw.merge(cen_df, on="FIPS", how="left")
        matched = svi_raw["LATITUDE"].notna().sum()
        print(f"  Centroid join: {matched:,} / {len(svi_raw):,} tracts matched")
    except Exception as cen_exc:
        raise RuntimeError(
            f"Could not fetch Census tract centroids: {cen_exc}\n"
            f"URL: {CENTROID_URL}"
        ) from cen_exc

SVI_KEEP_COLS = [
    "FIPS", "LATITUDE", "LONGITUDE", "RPL_THEMES",
    "E_TOTPOP", "STATE", "ST_ABBR", "COUNTY", "LOCATION",
]

missing = [c for c in SVI_KEEP_COLS if c not in svi_raw.columns]
if missing:
    print(f"All available columns: {sorted(svi_raw.columns.tolist())}")
    raise ValueError(f"SVI data is missing expected columns: {missing}")

svi_pd = svi_raw[SVI_KEEP_COLS].copy()

# Filter suppressed tracts (RPL_THEMES = -999 means no data available)
svi_pd["RPL_THEMES"] = pd.to_numeric(svi_pd["RPL_THEMES"], errors="coerce")
before = len(svi_pd)
svi_pd = svi_pd[svi_pd["RPL_THEMES"] != -999.0].reset_index(drop=True)
suppressed = before - len(svi_pd)
print(f"\nSVI filtering:")
print(f"  Total tracts      : {before:,}")
print(f"  Suppressed (−999) : {suppressed:,}")
print(f"  Retained          : {len(svi_pd):,}")

# Lowercase column names for Unity Catalog consistency; rename verbose column
svi_pd.columns = [c.lower() for c in svi_pd.columns]
svi_pd = svi_pd.rename(columns={"e_totpop": "total_pop"})

# Ensure numeric types
for col in ("latitude", "longitude", "rpl_themes", "total_pop"):
    svi_pd[col] = pd.to_numeric(svi_pd[col], errors="coerce")

print(f"\nState coverage: {svi_pd['st_abbr'].nunique()} states/territories")
print(f"RPL_THEMES range: {svi_pd['rpl_themes'].min():.4f} – {svi_pd['rpl_themes'].max():.4f}")
print(f"Mean RPL_THEMES : {svi_pd['rpl_themes'].mean():.4f}")

# COMMAND ----------

svi_schema = T.StructType([
    T.StructField("fips",        T.StringType(),  True),
    T.StructField("latitude",    T.DoubleType(),  True),
    T.StructField("longitude",   T.DoubleType(),  True),
    T.StructField("rpl_themes",  T.DoubleType(),  True),
    T.StructField("total_pop",   T.LongType(),    True),
    T.StructField("state",       T.StringType(),  True),
    T.StructField("st_abbr",     T.StringType(),  True),
    T.StructField("county",      T.StringType(),  True),
    T.StructField("location",    T.StringType(),  True),
])

svi_sdf = spark.createDataFrame(svi_pd, schema=svi_schema)

(
    svi_sdf.write
    .format("delta")
    .mode("overwrite")
    .option("overwriteSchema", "true")
    .saveAsTable(SVI_TABLE)
)

row_count = spark.table(SVI_TABLE).count()
print(f"\nSaved {row_count:,} rows → {SVI_TABLE}")

print("\nTop 10 most vulnerable tracts (highest RPL_THEMES):")
(
    spark.table(SVI_TABLE)
    .orderBy("rpl_themes", ascending=False)
    .select("fips", "location", "state", "rpl_themes", "total_pop")
    .show(10, truncate=False)
)

# COMMAND ----------

print("=" * 60)
print("SVI + NPI Government Data Ingest — COMPLETE")
print("=" * 60)
print(f"\nscreening_facilities : {spark.table(FACILITIES_TABLE).count():,} NPI oncology providers")
print(f"svi_tracts           : {spark.table(SVI_TABLE).count():,} census tracts")
print(f"""
Next steps:
  Run 05b_spatial_allocation.py — it now reads spark.table('{FACILITIES_TABLE}')
  instead of seeding the hardcoded 50-point NCI list. All H3 indexing and
  distance calculations remain unchanged.

  The FastAPI simulator (simulations.py) queries svi_tracts at request time,
  using RPL_THEMES as the tract-level Z_disp signal and tract centroid lat/lon
  as the dot placement coordinates (replacing the embedded city dict).

To refresh:
  Re-run this notebook when new NPI data or a new SVI vintage is available.
  Then re-run 05b_spatial_allocation.py to rebuild candidate_allocation_sites
  and oncogrid_allocation_view with updated facility distances.
""")
