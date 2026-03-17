import pandas as pd
from databricks import sql as databricks_sql

from app.backend.config import settings


class DatabricksClient:
    def __init__(self):
        self.host = settings.DATABRICKS_HOST
        self.http_path = settings.DATABRICKS_HTTP_PATH
        self.catalog = settings.DATABRICKS_CATALOG
        self.schema = settings.DATABRICKS_SCHEMA
        self._conn = None

    def _get_connection(self):
        if self._conn is None or not self._conn.open:
            self._conn = databricks_sql.connect(
                server_hostname=self.host,
                http_path=self.http_path,
                auth_type="databricks-oauth",
            )
        return self._conn

    def get_table(self, table_name: str) -> pd.DataFrame:
        fqn = f"{self.catalog}.{self.schema}.{table_name}"
        conn = self._get_connection()
        with conn.cursor() as cursor:
            cursor.execute(f"SELECT * FROM {fqn}")
            columns = [desc[0] for desc in cursor.description]
            rows = cursor.fetchall()
            return pd.DataFrame(rows, columns=columns)

    def query(self, sql: str) -> pd.DataFrame:
        conn = self._get_connection()
        with conn.cursor() as cursor:
            cursor.execute(sql)
            columns = [desc[0] for desc in cursor.description]
            rows = cursor.fetchall()
            return pd.DataFrame(rows, columns=columns)


databricks_client = DatabricksClient()
