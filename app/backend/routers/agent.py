import logging

from fastapi import APIRouter, HTTPException

from app.backend.config import settings
from app.backend.models.schemas import AgentChatRequest, AgentChatResponse
from app.backend.services.agent_serving import invoke_agent

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/agent", tags=["agent"])


def _to_payload(req: AgentChatRequest) -> list[dict[str, str]]:
    if req.messages and len(req.messages) > 0:
        return [{"role": m.role, "content": m.content} for m in req.messages]
    if req.message and req.message.strip():
        return [{"role": "user", "content": req.message.strip()}]
    raise HTTPException(
        status_code=400,
        detail="Provide either a non-empty `message` or a non-empty `messages` list.",
    )


@router.post("/chat", response_model=AgentChatResponse)
async def agent_chat(req: AgentChatRequest) -> AgentChatResponse:
    if not settings.DATABRICKS_HOST.strip():
        raise HTTPException(
            status_code=503,
            detail="Server is not configured: set DATABRICKS_HOST in the environment.",
        )
    if not settings.ONCOGRID_AGENT_ENDPOINT.strip():
        raise HTTPException(
            status_code=503,
            detail="Server is not configured: set ONCOGRID_AGENT_ENDPOINT to your Model Serving endpoint name.",
        )

    payload = _to_payload(req)
    for m in payload:
        if m["role"] not in ("user", "assistant", "system"):
            raise HTTPException(
                status_code=400,
                detail=f"Invalid message role: {m['role']!r} (use user, assistant, or system).",
            )
        if not m["content"].strip():
            raise HTTPException(status_code=400, detail="Message content must not be empty.")

    try:
        out = invoke_agent(payload)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except RuntimeError as e:
        logger.exception("Agent serving failed: %s", e)
        raise HTTPException(
            status_code=502,
            detail="The OncoGrid agent could not be reached. Confirm the endpoint is deployed "
            "and run `databricks auth login` if credentials have expired.",
        ) from e
    except Exception as e:
        logger.exception("Agent invocation error: %s", e)
        raise HTTPException(
            status_code=502,
            detail="Unexpected error while calling the agent endpoint.",
        ) from e

    return AgentChatResponse(
        content=out["content"],
        served_model_name=out.get("served_model_name"),
    )
