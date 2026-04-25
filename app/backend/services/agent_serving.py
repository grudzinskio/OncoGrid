"""Call the OncoGrid UC agent deployed on Databricks Model Serving (ResponsesAgent / pyfunc).

Auth: Uses the databricks-sdk default credential chain (OAuth).
  - Databricks App: automatic service-principal auth
  - Local dev: run `databricks auth login --host <url>` once (cached in ~/.databrickscfg)
No PAT required.
"""

from __future__ import annotations

import json
import logging
from typing import Any

import requests
from databricks.sdk import WorkspaceClient

from app.backend.config import settings

logger = logging.getLogger(__name__)


def _normalize_host(host: str) -> str:
    h = (host or "").strip()
    if not h:
        raise ValueError("DATABRICKS_HOST is not set")
    if not h.startswith("http"):
        return f"https://{h.rstrip('/')}"
    return h.rstrip("/")


def _get_auth_headers() -> dict[str, str]:
    """Get OAuth auth headers via the SDK's default credential chain.

    Picks up credentials from (in order):
      1. Databricks App service principal (automatic when deployed as an app)
      2. ~/.databrickscfg profile (set up via `databricks auth login`)
      3. Environment variables (DATABRICKS_TOKEN, etc.)
    """
    w = WorkspaceClient(host=_normalize_host(settings.DATABRICKS_HOST))
    return w.config.authenticate()


def _text_from_item(obj: Any) -> str | None:
    """Extract text from a ResponsesAgent output item.

    Handles both flat and nested formats:
      - {"text": "..."} or {"content": "..."}
      - {"type": "message", "content": [{"text": "..."}]}  (ResponsesAgent)
    """
    if obj is None:
        return None
    if isinstance(obj, str):
        return obj
    if isinstance(obj, dict):
        t = obj.get("text")
        if isinstance(t, str) and t:
            return t
        c = obj.get("content")
        if isinstance(c, str) and c:
            return c
        # ResponsesAgent: content is a list of content blocks
        if isinstance(c, list):
            texts = []
            for block in c:
                if isinstance(block, dict) and block.get("text"):
                    texts.append(block["text"])
                elif isinstance(block, str):
                    texts.append(block)
            if texts:
                return "\n".join(texts)
    return None


def _extract_content(response_json: dict[str, Any]) -> str:
    """Extract text content from a ResponsesAgent or standard serving response."""
    parts: list[str] = []

    # ResponsesAgent format: {"output": [{"type": "message", "text": "..."}, ...]}
    output = response_json.get("output")
    if isinstance(output, list):
        for item in output:
            if isinstance(item, dict):
                text = _text_from_item(item)
                if text:
                    parts.append(text)

    # Standard pyfunc format: {"predictions": ...}
    if not parts:
        predictions = response_json.get("predictions")
        if predictions is not None:
            if isinstance(predictions, str):
                parts.append(predictions)
            elif isinstance(predictions, list):
                for pred in predictions:
                    text = _text_from_item(pred) if isinstance(pred, dict) else str(pred)
                    if text:
                        parts.append(text)
            elif isinstance(predictions, dict):
                text = _text_from_item(predictions)
                if text:
                    parts.append(text)

    # Chat completions format: {"choices": [{"message": {"content": "..."}}]}
    if not parts:
        choices = response_json.get("choices")
        if isinstance(choices, list):
            for ch in choices:
                if isinstance(ch, dict):
                    msg = ch.get("message", {})
                    if isinstance(msg, dict) and msg.get("content"):
                        parts.append(str(msg["content"]))

    text = "\n\n".join(parts).strip()
    return text if text else "The model returned an empty response."


def invoke_agent(messages: list[dict[str, str]]) -> dict[str, Any]:
    """
    Call the served ResponsesAgent via OAuth-authenticated HTTP POST.
    Request body: {"input": [{role, content}, ...]} matching the ResponsesAgentRequest schema.
    """
    if not settings.ONCOGRID_AGENT_ENDPOINT:
        raise ValueError("ONCOGRID_AGENT_ENDPOINT is not set")
    if not messages:
        raise ValueError("messages must not be empty")

    host = _normalize_host(settings.DATABRICKS_HOST)
    url = f"{host}/serving-endpoints/{settings.ONCOGRID_AGENT_ENDPOINT}/invocations"

    auth_headers = _get_auth_headers()
    headers = {**auth_headers, "Content-Type": "application/json"}

    try:
        resp = requests.post(
            url,
            headers=headers,
            json={"input": messages},
            timeout=settings.ONCOGRID_AGENT_TIMEOUT_S,
        )
        resp.raise_for_status()
    except requests.exceptions.HTTPError as e:
        status = e.response.status_code if e.response is not None else 0
        body = e.response.text[:500] if e.response is not None else ""
        logger.exception("Agent serving HTTP %s: %s", status, body)
        raise RuntimeError(f"Agent endpoint returned HTTP {status}: {body}") from e
    except requests.exceptions.RequestException as e:
        logger.exception("Agent serving request failed: %s", e)
        raise RuntimeError(f"Agent endpoint request failed: {e}") from e

    response_json = resp.json()
    content = _extract_content(response_json)

    return {
        "content": content,
        "served_model_name": response_json.get("served_model_name")
            or response_json.get("served-model-name"),
    }
