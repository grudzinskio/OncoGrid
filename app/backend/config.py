import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    DATABRICKS_HOST: str = os.getenv("DATABRICKS_HOST", "")
    DATABRICKS_HTTP_PATH: str = os.getenv("DATABRICKS_HTTP_PATH", "")
    DATABRICKS_CATALOG: str = "defibrillating_databricks"
    DATABRICKS_SCHEMA: str = "cancer_data"


settings = Settings()
