from __future__ import annotations

from typing import Any

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph

from agent.nodes.human_in_the_loop_approval import human_in_the_loop_approval
from agent.nodes.job_requirement_extractor import job_requirement_extractor_async
from agent.nodes.skill_gap_semantic_matcher import skill_gap_semantic_matcher
from agent.nodes.tailored_resume_cover_letter_generator import (
    tailored_resume_cover_letter_generator,
)
from agent.state import AgentState

JOB_REQUIREMENT_EXTRACTOR = "JobRequirementExtractor"
SKILL_GAP_SEMANTIC_MATCHER = "SkillGapSemanticMatcher"
TAILORED_RESUME_COVER_LETTER_GENERATOR = "TailoredResumeCoverLetterGenerator"
HUMAN_IN_THE_LOOP_APPROVAL = "HumanInTheLoopApproval"


def build_graph(checkpointer: Any | None = None) -> CompiledStateGraph:
    """JobRequirementExtractor → SkillGapSemanticMatcher → TailoredResumeCoverLetterGenerator → HumanInTheLoopApproval."""
    builder: StateGraph = StateGraph(AgentState)

    builder.add_node(JOB_REQUIREMENT_EXTRACTOR, job_requirement_extractor_async)
    builder.add_node(SKILL_GAP_SEMANTIC_MATCHER, skill_gap_semantic_matcher)
    builder.add_node(TAILORED_RESUME_COVER_LETTER_GENERATOR, tailored_resume_cover_letter_generator)
    builder.add_node(HUMAN_IN_THE_LOOP_APPROVAL, human_in_the_loop_approval)

    builder.add_edge(START, JOB_REQUIREMENT_EXTRACTOR)
    builder.add_edge(JOB_REQUIREMENT_EXTRACTOR, SKILL_GAP_SEMANTIC_MATCHER)
    builder.add_edge(SKILL_GAP_SEMANTIC_MATCHER, TAILORED_RESUME_COVER_LETTER_GENERATOR)
    builder.add_edge(TAILORED_RESUME_COVER_LETTER_GENERATOR, HUMAN_IN_THE_LOOP_APPROVAL)
    builder.add_edge(HUMAN_IN_THE_LOOP_APPROVAL, END)

    return builder.compile(checkpointer=checkpointer or MemorySaver())


def new_checkpointer() -> MemorySaver:
    return MemorySaver()
