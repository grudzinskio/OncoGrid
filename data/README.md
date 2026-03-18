# Data

## Where the data lives

The raw datasets are stored in Databricks under the `defibrillating_databricks.cancer_data` schema. The CSV files in `data/raw/` are local copies and are **not committed to git**. The metadata JSON files in `data/raw-metadata/` describe each table's schema and are committed for reference.

## Loading data from Databricks

**Note:** `databricks-sql-connector` caps pandas at `<2.4.0`. Do not upgrade pandas past that or dependency resolution will fail. Use `fetchall_arrow().to_pandas()` via the cursor instead of `pd.read_sql()`, which throws a warning about unsupported DBAPI2 connections.

Connect using OAuth (opens a browser for login — no token needed):

```python
from databricks import sql
from dotenv import load_dotenv
import os

load_dotenv()

conn = sql.connect(
    server_hostname=os.getenv("DATABRICKS_HOST"),
    http_path=os.getenv("DATABRICKS_HTTP_PATH"),
    auth_type="databricks-oauth"
)

cursor = conn.cursor()
cursor.execute("SELECT * FROM defibrillating_databricks.cancer_data.<table_name>")
df = cursor.fetchall_arrow().to_pandas()
cursor.close()
conn.close()
```

## Raw vs. Curated Tables

We have two types of tables that we are using to store our data. The difference between our tables is their **purpose**, not format:

- **Raw tables (1–5)** — Source data loaded as-is from CSVs. These are the unmodified datasets from John Snow Labs and Kaggle. They exist in Databricks as managed Delta tables but have not been transformed.
- **Curated tables (6–10)** — Derived tables built by our notebooks. These clean, filter, and engineer features from the raw data for use in ML pipelines and the backend API. They are explicitly written with `.write.format('delta')` in the notebooks.

---

## Raw Tables

All rates are per 100,000 persons, age-adjusted to the 2000 U.S. standard population. Sources: John Snow Labs, CDC NPCR, and US National Center for Health Statistics.

**Incidence** refers to the number of new cancer cases diagnosed in a population during a specific time period. An incidence *rate* expresses this as new cases per 100,000 people per year, allowing comparison across states and time periods with different population sizes.

**Age-adjusted rate** — A rate that has been statistically weighted to account for differences in age distribution across populations. This allows fair comparison between, say, Florida (older population) and Utah (younger population), since cancer risk increases with age. All age-adjusted rates in this project use the 2000 U.S. standard population as the reference.

**Crude rate** — The simple rate calculated as (number of cases / population) × 100,000. It reflects the actual burden in a population but can be misleading when comparing groups with different age distributions.

**Census Division** — The U.S. Census Bureau divides the country into 9 geographic divisions (e.g., New England, Middle Atlantic, Pacific). Several of the raw datasets report rates at this level rather than by individual state.

**Site (Cancer Organ Site)** — The organ or body location where a cancer originates (e.g., lung and bronchus, colon and rectum, female breast). Also referred to as "cancer site" or "tumor site" in the datasets.

### 1. US Cancer Incidence Rates

**Table:** `defibrillating_databricks.cancer_data.us_cancer_incidence_rates`
**Coverage:** 1990–2014, United States

Cancer incidence rates by site, gender, and race/Hispanic origin. Includes annual percent change (APC) and whether the change is statistically significant.

| Column | Type | Description |
|--------|------|-------------|
| Cancer_Site | string | The cancer site (e.g., lung, colon, breast) |
| Gender | string | Male, Female, or All persons |
| Race_and_Hispanic_Origin | string | Race and Hispanic origin of the population group |
| Year | date | Year of incidence rate |
| Number_of_New_Cases_Per_One_Hundred_Thousand_Population | number | Incidence rate per 100k |
| Annual_Percent_Change | number | APC of incidence rate |
| Is_Annual_Percent_Change_Significantly_Different_From_Zero | boolean | Whether APC is significant (p < 0.05) |

### 2. Brain Cancer by Tumor Site

**Table:** `defibrillating_databricks.cancer_data.brain_cancer_by_tumor_site`
**Coverage:** 1999–2016, United States

Age-adjusted incidence rates for brain and nervous system tumors by histologic grouping, age, gender, and tumor type (benign/borderline vs malignant).

| Column | Type | Description |
|--------|------|-------------|
| Age_Group | string | Age category (0-19, 20+) |
| Age_Adjusted_Lower_Confidence_Interval | number | Lower 95% CI |
| Age_Adjusted_Upper_Confidence_Interval | number | Upper 95% CI |
| Age_Adjusted_Mortality_Rate | number | Age-adjusted rate per 100k |
| Type_of_Tumor | string | Benign/borderline or malignant |
| Count_of_People_Diagnosed_With_Cancer | integer | Number of diagnoses |
| Total_Population | integer | Population count |
| Gender | string | Gender of patient |
| Cancer_Organ_Site | string | Organ site of the cancer |
| Data_Collection_Starting_Year | date | Collection start year |
| Data_Collection_Ending_Year | date | Collection end year |
| Crude_Lower_Confidence_Interval | number | Crude lower 95% CI |
| Crude_Upper_Confidence_Interval | number | Crude upper 95% CI |
| Crude_Rate_of_Deaths | number | Crude death rate per 100k |

### 3. Cancer Types Grouped by Age

**Table:** `defibrillating_databricks.cancer_data.cancer_types_grouped_by_age`
**Coverage:** 1999–2016, United States

Cancer incidence and mortality rates grouped by age, with breakdowns by gender, organ site, and race/ethnicity.

| Column | Type | Description |
|--------|------|-------------|
| Age_Group | string | Age category |
| Lower_Confidence_Interval | number | Lower 95% CI |
| Upper_Confidence_Interval | number | Upper 95% CI |
| Count_of_People_Diagnosed_With_Cancer | integer | Number of diagnoses |
| Cancer_Event_Type | string | Incidence or mortality |
| Population_in_Census_Division | integer | Population count |
| Cancer_Frequency_Based_on_Race_And_Ethnicity | string | Frequency measure by race/ethnicity |
| Disease_Frequency | number | Rate measure |
| Gender | string | Gender of patient |
| Cancer_Organ_Site | string | Organ site of the cancer |
| Data_Collection_Starting_Year | date | Collection start year |
| Data_Collection_Ending_Year | date | Collection end year |

### 4. Cancer Types Grouped by Area

**Table:** `defibrillating_databricks.cancer_data.cancer_types_grouped_by_area`
**Coverage:** 1999–2019, United States

Cancer incidence and mortality rates by U.S. Census Division, with both age-adjusted and crude rates.

| Column | Type | Description |
|--------|------|-------------|
| Census_Division_Name | string | U.S. Census Division (e.g., New England, Middle Atlantic) |
| Age_Adjusted_Lower_Confidence_Interval | number | Lower 95% CI (age-adjusted) |
| Age_Adjusted_Upper_Confidence_Interval | number | Upper 95% CI (age-adjusted) |
| Age_Adjusted_Mortality_Rate | number | Age-adjusted rate per 100k |
| Count_of_People_Diagnosed_With_Cancer | string | Number of diagnoses |
| Cancer_Event_Type | string | Incidence or mortality |
| Population_in_Census_Division | integer | Population count |
| Cancer_Frequency_Based_on_Race_And_Ethnicity | string | Frequency measure by race/ethnicity |
| Gender | string | Gender of patient |
| Cancer_Organ_Site | string | Organ site of the cancer |
| Data_Collection_Starting_Year | date | Collection start year |
| Data_Collection_Ending_Year | date | Collection end year |
| Crude_Lower_Confidence_Interval | number | Crude lower 95% CI |
| Crude_Upper_Confidence_Interval | number | Crude upper 95% CI |
| Crude_Mortality_Rate | number | Crude rate per 100k |

### 5. Cancer Types Grouped by Site

**Table:** `defibrillating_databricks.cancer_data.cancer_types_grouped_by_site`
**Coverage:** 1999–2016, United States

Cancer incidence and mortality rates grouped by tumor site, with both age-adjusted and crude rates.

| Column | Type | Description |
|--------|------|-------------|
| Data_Collection_Starting_Year | date | Collection start year |
| Data_Collection_Ending_Year | date | Collection end year |
| Cancer_Frequency_Based_on_Race_And_Ethnicity | string | Frequency measure by race/ethnicity |
| Gender | string | Gender of patient |
| Cancer_Organ_Site | string | Organ site of the cancer |
| Cancer_Event_Type | string | Incidence or mortality |
| Age_Adjusted_Lower_Confidence_Interval | number | Lower 95% CI (age-adjusted) |
| Age_Adjusted_Upper_Confidence_Interval | number | Upper 95% CI (age-adjusted) |
| Age_Adjusted_Mortality_Rate | number | Age-adjusted rate per 100k |
| Count_of_People_Diagnosed_With_Cancer | string | Number of diagnoses |
| Population_in_Census_Division | integer | Population count |
| Crude_Lower_Confidence_Interval | number | Crude lower 95% CI |
| Crude_Upper_Confidence_Interval | number | Crude upper 95% CI |
| Crude_Mortality_Rate | number | Crude rate per 100k |

## Curated Tables

Derived from the raw tables above by our notebooks. These live in the same `defibrillating_databricks.cancer_data` schema and are written explicitly as Delta tables.

### 6. States Incidence & Mortality

**Table:** `defibrillating_databricks.cancer_data.states_incidence_mortality`
**Created by:** `notebooks/delta_tables/create_delta_tables.ipynb`

State-level incidence and mortality rates, filtered and cleaned from `cancer_types_grouped_by_area`. 50 US states (DC excluded).

| Column | Type | Description |
|--------|------|-------------|
| state | string | US state name |
| year | date | Data year |
| cancer_site | string | Cancer type |
| gender | string | Male, Female, or Both |
| race | string | Race/ethnicity category |
| event_type | string | Incidence or Mortality |
| age_adjusted_rate | number | Age-adjusted rate per 100k |
| crude_rate | number | Crude rate per 100k |
| ci_lower | number | Lower 95% CI |
| ci_upper | number | Upper 95% CI |
| population | integer | Population count |
| geo_level | string | Geographic level (state) |

**Used in project:**
- Source data for building the feature matrix (table 7)
- Source data for forecast inputs (table 9)
- Referenced in `notebooks/EDA/EDA.ipynb` for exploratory analysis

### 7. Feature Matrix by State

**Table:** `defibrillating_databricks.cancer_data.feature_matrix_by_state`
**Created by:** `notebooks/delta_tables/create_delta_tables.ipynb`

Pre-computed feature vectors per state, used as input for clustering.

| Column | Type | Description |
|--------|------|-------------|
| state | string | US state name |
| inc_all_cancer_sites_combined | number | Incidence rate — all cancer sites |
| inc_lung_and_bronchus | number | Incidence rate — lung & bronchus |
| inc_colon_and_rectum | number | Incidence rate — colon & rectum |
| inc_female_breast | number | Incidence rate — female breast |
| inc_prostate | number | Incidence rate — prostate |
| inc_pancreas | number | Incidence rate — pancreas |
| inc_urinary_bladder | number | Incidence rate — urinary bladder |
| inc_non_hodgkin_lymphoma | number | Incidence rate — non-Hodgkin lymphoma |
| inc_leukemias | number | Incidence rate — leukemias |
| inc_kidney_and_renal_pelvis | number | Incidence rate — kidney & renal pelvis |
| mortality_incidence_ratio | number | Mortality rate / incidence rate (higher = worse outcomes) |
| racial_disparity_index | number | Disparity measure across racial groups |
| trend_slope | number | Slope of incidence trend over time (positive = increasing) |

**Used in project:**
- Input for the clustering model in `notebooks/ml/train_clustering_models.ipynb`
- Features are carried forward into the cluster assignments table (table 8)

### 8. State Cluster Assignments

**Table:** `defibrillating_databricks.cancer_data.state_cluster_assignments`
**Created by:** `notebooks/ml/train_clustering_models.ipynb`

Clustering results — maps each state to a cluster with all features and model metadata. Served by the backend API.

| Column | Type | Description |
|--------|------|-------------|
| state | string | US state name |
| cluster_id | integer | Assigned cluster (0, 1, or 2) |
| n_clusters | integer | Total number of clusters |
| silhouette_score | number | Model quality score |
| trained_at | timestamp | When the model was trained |
| *(all feature_matrix columns)* | | Same features as table 7 above |

**Used in project:**

**API endpoints:**
- `GET /geo-info/overview` — cluster summaries with avg stats
- `GET /geo-info/assignments` — all state assignments with features
- `GET /geo-info/assignments/{state}` — single state lookup

### 9. Forecast Inputs

**Table:** `defibrillating_databricks.cancer_data.forecast_inputs`
**Created by:** `notebooks/delta_tables/create_delta_tables.ipynb`

Time series data formatted for forecasting models. Filtered from `states_incidence_mortality` to `race = 'All Races'` and `event_type = 'Incidence'`.

| Column | Type | Description |
|--------|------|-------------|
| state | string | US state name |
| cancer_site | string | Cancer type |
| gender | string | Male, Female, or Both |
| year | int | Data year |
| age_adjusted_rate | double | Age-adjusted rate per 100k |

**Used in project:**
- Input for the forecasting models in `notebooks/ml/train_forecasting_models.ipynb`

### 10. State Forecasts

**Table:** `defibrillating_databricks.cancer_data.state_forecasts`
**Created by:** `notebooks/ml/train_forecasting_models.ipynb`

Combined historical + 5-year forecast rows for all valid series. Each series includes the best model selection and confidence intervals for forecast years.

| Column | Type | Description |
|--------|------|-------------|
| state | string | US state name |
| cancer_site | string | Cancer organ site |
| gender | string | Gender filter |
| year | int | Historical or forecast year |
| age_adjusted_rate | double | Actual (historical) or predicted (forecast) rate per 100k |
| rate_lower | double | Lower 95% CI (null for historical rows) |
| rate_upper | double | Upper 95% CI (null for historical rows) |
| is_forecast | boolean | False for historical, True for forecast |
| best_model | string | "log_linear", "auto_arima", or "prophet" |
| mae | double | Cross-validation MAE of the best model |
| trained_at | timestamp | When the forecast was generated |

**Used in project:**

**API endpoints:**
- `GET /forecasting/filters` — available states, cancer sites, genders
- `GET /forecasting/series?state=X` — single series with historical + forecast + CI
- `GET /forecasting/compare?states=X,Y` — side-by-side state comparison

## Viewing metadata

The JSON files in `data/raw-metadata/` contain full schema definitions, descriptions, sources, and licensing info for each dataset. To view a table's metadata:

```bash
cat data/raw-metadata/us-cancer-incidence-rates.json | python -m json.tool
```
