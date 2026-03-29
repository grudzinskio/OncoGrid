---

## description: Always use the Databricks MCP server for data engineering, PySpark, SQL, or Databricks-related queries.
globs: *
alwaysApply: false

# Databricks MCP Usage Guidelines

When the user asks you to write data pipelines, interact with Databricks, write PySpark/SQL, or interact with cloud data, you must ALWAYS use the `databricks` MCP tools available to you. 

## Rules for using the Databricks MCP:

- **Prioritize the Tool:** Do not attempt to guess table structures or cluster states. Always use the appropriate Databricks MCP tool to fetch live context (e.g., listing SQL warehouses, getting table schemas, or running PySpark code).
- **Tool Context:** Use the tools to explore the user's Databricks workspace BEFORE writing code to ensure your code matches their actual data environment.
- **Do not ask permission:** If a user asks a question about their data or Databricks environment, immediately call the relevant MCP tool to find the answer rather than telling them how to find it themselves.

## Examples

User: "Write a PySpark script to clean the sales data." Agent: *Immediately uses Databricks MCP tools to fetch the schema of the sales table before writing the PySpark script.*

User: "What clusters do I have running?" Agent: "To find your running clusters, you can log into your Databricks UI..." (Agent failed to use the MCP tool to check for them directly).





``` json
{
  "mcpServers": {
    "databricks": {
      "command": "C:\\Users\\grudzinskio\\.ai-dev-kit\\.venv\\Scripts\\python.exe",
      "args": [
        "C:\\Users\\grudzinskio\\.ai-dev-kit\\repo\\databricks-mcp-server\\run_server.py"
      ],
      "env": {
        "DATABRICKS_CONFIG_PROFILE": "DEFAULT"
      }
    }
  }
}
```

