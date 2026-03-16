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

## Datasets

All rates are per 100,000 persons, age-adjusted to the 2000 U.S. standard population. Sources: John Snow Labs, CDC NPCR, and US National Center for Health Statistics.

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

## Viewing metadata

The JSON files in `data/raw-metadata/` contain full schema definitions, descriptions, sources, and licensing info for each dataset. To view a table's metadata:

```bash
cat data/raw-metadata/us-cancer-incidence-rates.json | python -m json.tool
```
