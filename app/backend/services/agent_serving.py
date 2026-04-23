"""Call the OncoGrid UC agent deployed on Databricks Model Serving (ResponsesAgent / pyfunc)."""

from __future__ import annotations

import json
import logging
from typing import Any

from databricks.sdk import WorkspaceClient
from databricks.sdk.errors import DatabricksError
from databricks.sdk.service.serving import QueryEndpointResponse

from app.backend.config import settings

logger = logging.getLogger(__name__)


def _is_bad_request(err: DatabricksError) -> bool:
    s = f"{getattr(err, 'message', None) or err!s} {getattr(err, 'error_code', '')}".lower()
    return "400" in s or "bad request" in s or ("invalid" in s and "input" in s)


def _normalize_host(host: str) -> str:
    h = (host or "").strip()
    if not h:
        raise ValueError("DATABRICKS_HOST is not set")
    if not h.startswith("http"):
        return f"https://{h.rstrip('/')}"
    return h.rstrip("/")


def _workspace_client() -> WorkspaceClient:
    return WorkspaceClient(host=_normalize_host(settings.DATABRICKS_HOST))


def _text_from_item(obj: Any) -> str | None:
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
    return None


def _flatten_predictions(obj: Any, out: list[str]) -> None:
    if obj is None:
        return
    if isinstance(obj, str):
        if obj.strip():
            out.append(obj)
        return
    if isinstance(obj, list):
        for el in obj:
            _flatten_predictions(el, out)
        return
    if isinstance(obj, dict):
        tx = _text_from_item(obj)
        if tx:
            out.append(tx)
            return
        for k in ("output", "outputs", "predictions", "response", "data"):
            if k in obj:
                _flatten_predictions(obj[k], out)
                return
        if "type" in obj and obj.get("type") in ("message", "output", "text"):
            tx = _text_from_item(obj) or (str(obj.get("value")) if obj.get("value") is not None else None)
            if tx:
                out.append(tx)
            return
        out.append(json.dumps(obj, ensure_ascii=False, indent=2)[:200_000])
        return
    out.append(str(obj))


def _content_from_query_response(resp: QueryEndpointResponse) -> str:
    parts: list[str] = []

    if resp.predictions:
        _flatten_predictions(resp.predictions, parts)

    if not parts and resp.outputs:
        _flatten_predictions(resp.outputs, parts)

    if not parts and resp.choices:
        for ch in resp.choices:
            if ch.message and ch.message.content is not None:
                parts.append(str(ch.message.content))
            elif ch.text:
                parts.append(str(ch.text))

    if not parts and resp.data:
        for emb in resp.data or []:
            if hasattr(emb, "embedding") and emb.embedding is not None:
                parts.append(str(emb.embedding))

    text = "\n\n".join(parts).strip()
    return text if text else "The model returned an empty response."


def invoke_agent(messages: list[dict[str, str]]) -> dict[str, Any]:
    """
    Call the served ResponsesAgent. Request body uses the `input` field with a list of
    {role, content} messages, matching the logged input_example in notebook 05.
    """
    if not settings.ONCOGRID_AGENT_ENDPOINT:
        raise ValueError("ONCOGRID_AGENT_ENDPOINT is not set")
    if not messages:
        raise ValueError("messages must not be empty")

    w = _workspace_client()
    name = settings.ONCOGRID_AGENT_ENDPOINT

    try:
        # Logged input_example: {"input": [ ... ] } for ResponsesAgentRequest — try nested first.
        response = w.serving_endpoints.query(
            name=name,
            input={"input": messages},
        )
    except DatabricksError as e:
        # Some deployments expect the message list as the top-level "input" value.
        if _is_bad_request(e):
            logger.info("Retrying agent call with flat input list: %s", e)
            try:
                response = w.serving_endpoints.query(
                    name=name,
                    input=messages,
                )
            except DatabricksError:
                logger.exception("Databricks serving query failed: %s", e)
                raise
        else:
            logger.exception("Databricks serving query failed: %s", e)
            raise
    except Exception as e:  # pragma: no cover - network
        logger.exception("Unexpected error calling agent endpoint: %s", e)
        raise

    content = _content_from_query_response(response)
    return {
        "content": content,
        "served_model_name": response.served_model_name,
    }
