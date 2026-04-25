import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    DATABRICKS_HOST: str = os.getenv("DATABRICKS_HOST", "")
    DATABRICKS_HTTP_PATH: str = os.getenv("DATABRICKS_HTTP_PATH", "")
    DATABRICKS_CATALOG: str = "defibrillating_databricks"
    DATABRICKS_SCHEMA: str = "cancer_data"
    # Model Serving endpoint name for defibrillating_databricks.cancer_models.oncogrid_agent
    ONCOGRID_AGENT_ENDPOINT: str = os.getenv("ONCOGRID_AGENT_ENDPOINT", "oncogrid-agent")
    ONCOGRID_AGENT_TIMEOUT_S: int = int(os.getenv("ONCOGRID_AGENT_TIMEOUT_S", "300"))


settings = Settings()
