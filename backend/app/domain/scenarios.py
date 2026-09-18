from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from app.domain.assessment import AcquisitionDecision, AssessmentStatus
from app.domain.config import PackConstraints, VersionedConfig
from app.domain.expressions import Contract
from app.domain.profile import ProfileEvidence, ProfileState, ProposedUpdate


class ScenarioExpectation(Contract):
    status: AssessmentStatus
    action: AcquisitionDecision
    candidate_ids: list[str] = Field(default_factory=list)
    selected_product_ids: list[str] = Field(default_factory=list, max_length=4)
    insight_ids: list[str] = Field(default_factory=list)
    review_reason_codes: list[str] = Field(default_factory=list)
    must_not_ask: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def no_pack_before_ready(self) -> ScenarioExpectation:
        if self.status != "READY_FOR_DEMO" and self.selected_product_ids:
            raise ValueError("non-ready scenarios cannot expect an automatic pack")
        return self


class ScenarioCheckpoint(Contract):
    label: str
    trigger: Literal[
        "confirmed_answers",
        "conflict_detected",
        "correction_confirmed",
        "life_change_confirmed",
        "constraints_changed",
        "user_stopped",
        "invalid_llm_output",
    ]
    profile: ProfileState
    constraints: PackConstraints = Field(default_factory=PackConstraints)
    expected: ScenarioExpectation


class DemoScenario(Contract):
    id: str
    title: str
    purpose: str
    evidence: list[ProfileEvidence] = Field(min_length=1)
    checkpoints: list[ScenarioCheckpoint] = Field(min_length=1)


class ScenarioSuite(VersionedConfig):
    scenarios: list[DemoScenario] = Field(min_length=1)


class MockExtraction(Contract):
    id: str
    text: str
    proposal: ProposedUpdate


class MockFixtureSet(VersionedConfig):
    matching: Literal["exact_text_after_outer_whitespace_strip"]
    unmatched_behavior: Literal["empty_proposal_and_structured_input_fallback"]
    fixtures: list[MockExtraction] = Field(min_length=1)
