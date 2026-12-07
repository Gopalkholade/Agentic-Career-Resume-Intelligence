from __future__ import annotations

from langgraph.types import Command

from agent.graph import build_graph
from agent.profile.facts import facts_from_resume_text

FACTS = facts_from_resume_text("Jane\nSkills\nPython, FastAPI, Docker\nExperience\nAcme")
JD = "Python Engineer\nRequired: Python, FastAPI"


async def test_interrupt_before_final_output_and_approve() -> None:
    g = build_graph()
    cfg = {"configurable": {"thread_id": "graph-test-1"}}
    res = await g.ainvoke({"job_description": JD, "candidate_facts": FACTS}, cfg)
    assert res.get("approval_status") is None  # not approved yet
    snap = g.get_state(cfg)
    assert snap.next == ("HumanInTheLoopApproval",)
    assert snap.tasks and snap.tasks[0].interrupts  # interrupt fired
    interrupt_payload = snap.tasks[0].interrupts[0].value
    assert interrupt_payload["key"] == "human_in_the_loop_approval"
    assert interrupt_payload["generation"]["resume_markdown"]

    out = await g.ainvoke(Command(resume={"approved": True, "reviewer": "tester"}), cfg)
    assert out["approval_status"] == "approved"
    assert out["approval"].approved is True
    assert g.get_state(cfg).next == ()


async def test_edit_and_resume() -> None:
    g = build_graph()
    cfg = {"configurable": {"thread_id": "graph-test-2"}}
    await g.ainvoke({"job_description": JD, "candidate_facts": FACTS}, cfg)
    edited = "# Tailored Resume\n\n- Python (human-edited)\n"
    out = await g.ainvoke(Command(resume={"approved": True, "edits": edited}), cfg)
    assert out["approval_status"] == "approved"
    assert out["generation"].resume_markdown == edited


async def test_reject() -> None:
    g = build_graph()
    cfg = {"configurable": {"thread_id": "graph-test-3"}}
    await g.ainvoke({"job_description": JD, "candidate_facts": FACTS}, cfg)
    out = await g.ainvoke(Command(resume={"approved": False}), cfg)
    assert out["approval_status"] == "rejected"


def test_nodes_pure() -> None:
    # matching node returns updates; doesn't mutate input
    from agent.nodes.job_requirement_extractor import job_requirement_extractor
    from agent.nodes.skill_gap_semantic_matcher import skill_gap_semantic_matcher
    from agent.state import AgentState

    s0 = AgentState(job_description=JD, candidate_facts=[])
    s1 = AgentState(**{**s0.model_dump(), **job_requirement_extractor(s0)})
    snap = s1.model_copy(deep=True)
    skill_gap_semantic_matcher(s1)
    assert s1 == snap
