from __future__ import annotations

from typing import Any

from langgraph.types import interrupt

from agent.schemas import ApprovalDecision, Generation
from agent.state import AgentState

INTERRUPT_KEY = "human_in_the_loop_approval"


def human_in_the_loop_approval(state: AgentState) -> dict[str, Any]:
    """LangGraph node. interrupt() before any final output / file write / external API.

    Resume with Command(resume={"approved": bool, "edits": str|None, "reviewer": str|None}).
    Supports edit-and-resume: if `edits` is provided it is captured; caller can re-run generation.
    """
    if state.generation is None:
        return {"errors": [*state.errors, "HumanInTheLoopApproval: no generation to approve"]}

    payload = {
        "key": INTERRUPT_KEY,
        "requirements": state.requirements.model_dump() if state.requirements else None,
        "match": state.match.model_dump() if state.match else None,
        "generation": state.generation.model_dump(),
        "message": "Explicit approval required before final output / writing files / external APIs.",
    }

    resume_value: Any = interrupt(payload)
    decision = ApprovalDecision.model_validate(resume_value)

    generation = state.generation
    if decision.approved and decision.edits:
        # Edit-and-resume: apply explicit human edits; still grounded inputs, no new facts added.
        generation = Generation(
            resume_markdown=decision.edits,
            cover_letter_markdown=generation.cover_letter_markdown,
            resume_json=generation.resume_json,
            grounded_fact_ids=generation.grounded_fact_ids,
            ungrounded_flags=generation.ungrounded_flags,
        )

    return {
        "approval": decision,
        "approval_status": "approved" if decision.approved else "rejected",
        "generation": generation,
    }
