import logging

from fastapi import APIRouter, HTTPException

from app.backend.config import settings
from app.backend.models.schemas import AgentChatRequest, AgentChatResponse
from app.backend.services.agent_serving import invoke_agent

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/agent", tags=["agent"])


def _to_payload(req: AgentChatRequest) -> list[dict[str, str]]:
    context_message = _context_message(req.context)
    if req.messages and len(req.messages) > 0:
        payload = [{"role": m.role, "content": m.content} for m in req.messages]
        return ([context_message] if context_message else []) + payload
    if req.message and req.message.strip():
        payload = [{"role": "user", "content": req.message.strip()}]
        return ([context_message] if context_message else []) + payload
    raise HTTPException(
        status_code=400,
        detail="Provide either a non-empty `message` or a non-empty `messages` list.",
    )


def _context_message(context: dict | None) -> dict[str, str] | None:
    if not context:
        return None

    summary = context.get("state_summary") or {}
    allocation = context.get("allocation_summary") or {}
    parts = [
        "Current OncoGrid UI context for this user turn:",
        f"selected_state={context.get('selected_state') or 'none'}",
        f"selected_cancer_site={context.get('selected_cancer_site') or 'none'}",
        f"map_metric={context.get('map_metric') or 'unknown'}",
    ]
    if summary:
        parts.extend([
            f"state_total_projected_patients={summary.get('total_projected_patients')}",
            f"state_total_machines_needed={summary.get('total_machines_needed')}",
            f"state_high_priority_count={summary.get('high_priority_count')}",
            f"top_cancer_sites={', '.join(summary.get('top_cancer_sites') or [])}",
        ])
    if allocation:
        parts.extend([
            f"allocation_sites={allocation.get('sites')}",
            f"allocation_states={allocation.get('states')}",
            f"facility_count={allocation.get('facilities')}",
            f"total_machines={allocation.get('total_machines')}",
        ])

    return {
        "role": "system",
        "content": "\n".join(parts),
    }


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
