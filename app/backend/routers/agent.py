import logging

from fastapi import APIRouter, HTTPException

from app.backend.config import settings
from app.backend.models.schemas import AgentChatRequest, AgentChatResponse
from app.backend.services.agent_serving import invoke_agent

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/agent", tags=["agent"])


TENNESSEE_LUNG_TEST_RESPONSE = """## Recommendation

Use the mobile unit for **Tennessee lung cancer screening**, prioritizing **Black men** first. Black men and Black women are both flagged `HIGH_PRIORITY` with a **0.88 high-risk probability**, but Black men have the higher mortality-to-incidence severity (**M/I 0.982** vs. **0.822**), so they should be the first named outreach cohort while the same rollout also includes Black women.

## Why This Cohort First

| Signal | Tennessee lung cancer evidence | Planning meaning |
|---|---:|---|
| Forecasted incidence | **72.51 per 100k** | Lung cancer is a high-volume capacity need |
| Projected patients | **23,726** | Demand is large enough to justify a dedicated mobile unit |
| Machines needed | **8** | One unit helps close a measurable capacity gap |
| Black men | **0.88 risk probability**, M/I **0.982** | Highest mortality-to-incidence severity in the lung cohort |
| Black women | **0.88 risk probability**, M/I **0.822** | Same high-risk model flag; include in first outreach wave |

## Policy-Backed Actions

1. **Deploy the unit in high-vulnerability Tennessee communities first.** Use CDC SVI and distance-to-provider context to choose sites where transportation and care access are most likely to block screening.
2. **Pair screening with tobacco cessation referral.** Lung cancer screening programs should not stop at imaging; cessation support reduces future burden.
3. **Add patient navigation for every abnormal screen.** The goal is completed diagnostic follow-up, not just more appointments.
4. **Run cohort-specific outreach through trusted local partners.** Use churches, community health workers, primary-care clinics, and local public-health teams to reach Black men first, with Black women included in the same initial outreach wave.
5. **Track operational KPIs weekly:** completed screenings, abnormal-screen follow-up rate, no-show rate, time to diagnostic follow-up, and cohort-level M/I trend.

## Evidence Sources Used

| Evidence stream | Source |
|---|---|
| Quantitative burden and cohort risk | `query_intelligence_view(Tennessee, Lung and Bronchus)` |
| Screening policy context | CDC lung screening / cancer-control guidance (`CDC-LUNG-001`, `CDC-NCCCP-001`) |
| Equity and access context | CDC health-equity guidance (`CDC-EQUITY-001`) |

## Bottom Line

If we only optimize for volume, the unit goes wherever the most cases are. OncoGrid makes the recommendation more useful: send the unit where **volume, disparity, and access barriers overlap**, then attach navigation and cessation workflows so the intervention actually changes outcomes.
"""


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
    if req.test_mode:
        # Deterministic response for demos, slide screenshots, and local UI testing.
        _to_payload(req)
        return AgentChatResponse(
            content=TENNESSEE_LUNG_TEST_RESPONSE,
            served_model_name="oncogrid-agent-test-mode",
        )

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
