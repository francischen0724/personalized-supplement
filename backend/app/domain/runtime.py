from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, JsonValue, model_validator

from app.demo2.models import IntakeState
from app.domain.assessment import (
    AssessmentSnapshot,
    LLMCallRef,
    RecommendationRun,
)
from app.domain.config import PackConstraints
from app.domain.expressions import Contract
from app.domain.profile import ProfileState, ProfileValue, ProposedUpdate


class ActiveQuestion(Contract):
    instance_id: str
    question_id: str
    feature_id: str
    action: Literal["ASK", "CLARIFY"]
    text: str
    options: dict[str, str]
    help_text: str
    clarification_number: int = Field(ge=0)


class ProposalConflict(Contract):
    previous: ProfileValue
    proposed: ProfileValue


class PendingProposal(Contract):
    id: str
    update: ProposedUpdate
    conflicts: dict[str, ProposalConflict] = Field(default_factory=dict)
    quotes: dict[str, str] = Field(default_factory=dict)


class InputReview(Contract):
    call_id: str
    request_id: str
    base_profile_version: int
    status: Literal["processing", "fallback"]
    reason_code: str
    expires_at: AwareDatetime
    previous_question: ActiveQuestion | None = None


class AdvisorReply(Contract):
    id: str
    kind: Literal["explanation", "budget", "clarification", "profile"]
    message: str
    context_fingerprint: str
    run_id: str | None = None
    proposed_constraints: PackConstraints | None = None
    can_stream: bool = False
    wellness_question_id: str | None = None
    proposed_wellness_value: JsonValue = None


class AdvisorTurn(Contract):
    id: str
    reply_id: str
    request_id: str
    user_text: str
    assistant_text: str = ""
    status: Literal["streaming", "completed", "interrupted"] = "streaming"
    profile_version: int
    run_id: str | None
    context_fingerprint: str
    created_at: AwareDatetime
    expires_at: AwareDatetime
    reason_code: str | None = None


class SessionRecord(BaseModel):
    """Mutable transaction-local aggregate. Client requests never deserialize into this model."""

    model_config = ConfigDict(extra="forbid", strict=True)
    id: str
    profile: ProfileState = Field(default_factory=lambda: ProfileState(version=0))
    constraints: PackConstraints = Field(default_factory=PackConstraints)
    assessment: AssessmentSnapshot | None = None
    active_question: ActiveQuestion | None = None
    pending: PendingProposal | None = None
    input_review: InputReview | None = None
    clarifications_asked: dict[str, int] = Field(default_factory=dict)
    declined_fields: list[str] = Field(default_factory=list)
    stopped: bool = False
    current_run_id: str | None = None
    config_fingerprint: str
    llm_calls: list[LLMCallRef] = Field(default_factory=list)
    advisor_reply: AdvisorReply | None = None
    advisor_turns: list[AdvisorTurn] = Field(default_factory=list)
    wellness_answers: dict[str, JsonValue] = Field(default_factory=dict)
    wellness_revision: int = 0
    wellness_schema: dict[str, JsonValue] | None = None
    demo2: IntakeState | None = None


class Command(Contract):
    request_id: str = Field(min_length=1, max_length=100)
    base_profile_version: int = Field(ge=0)


class ProfilePatch(Command):
    updates: dict[str, JsonValue] = Field(min_length=1)
    kind: Literal["initial", "correction", "life_change"] = "correction"
    resolve_input_id: str | None = None


class WellnessAnswerRequest(Command):
    base_wellness_revision: int = Field(ge=0)
    schema_version: str
    question_id: str
    value: JsonValue


class AnswerRequest(Command):
    question_instance_id: str
    question_id: str
    action: Literal["answer", "unknown", "decline"]
    value: JsonValue = None

    @model_validator(mode="after")
    def value_matches_action(self) -> AnswerRequest:
        if (self.value is not None) != (self.action == "answer"):
            raise ValueError("only action=answer requires a non-null value")
        return self


class OptimizeRequest(Command):
    constraints: PackConstraints


class ConfirmRequest(Command):
    proposal_id: str
    edits: dict[str, JsonValue] = Field(default_factory=dict)
    resolutions: dict[str, Literal["keep_existing", "use_proposed"]] = Field(default_factory=dict)
    kind: Literal["initial", "correction", "life_change"] = "correction"


class RejectProposalRequest(Command):
    proposal_id: str


class DiscardInputRequest(Command):
    call_id: str


class AdvisorReplyRequest(Command):
    reply_id: str


class ExtractProfileRequest(Command):
    text: str = Field(min_length=1, max_length=20000)
    question_instance_id: str | None = None

    @model_validator(mode="after")
    def nonblank(self):
        if not self.text.strip():
            raise ValueError("text cannot be blank")
        return self


class AdvisorMessageRequest(ExtractProfileRequest):
    interaction_mode: Literal["review", "conversation"] = "review"
    wellness_question_id: str | None = None
    base_wellness_revision: int | None = Field(default=None, ge=0)


class ProposalRequest(Command):
    """Offline provider boundary; no model is called in stage 2."""

    raw_text: str = Field(min_length=1, max_length=20000)
    payload: str = Field(max_length=100000)


class ConflictRequest(Command):
    feature_id: str
    raw_text: str = Field(min_length=1)


class SessionView(Contract):
    assessment: AssessmentSnapshot
    constraints: PackConstraints
    active_question: ActiveQuestion | None
    pending_proposal: PendingProposal | None
    current_run_id: str | None
    configuration_changed: bool = False
    input_review: InputReview | None = None
    advisor_reply: AdvisorReply | None = None
    advisor_turns: list[AdvisorTurn] = Field(default_factory=list)
    wellness: dict[str, JsonValue] = Field(default_factory=dict)


class ExtractionResponse(Contract):
    accepted: bool
    reason_code: str
    message: str
    fallback_mode: Literal["structured_input"] | None = None
    call: LLMCallRef
    session: SessionView


class RunView(Contract):
    run: RecommendationRun
    is_current: bool
    stale_reasons: list[str]


class GenerationResponse(Contract):
    session: SessionView
    run: RecommendationRun


class PlanExport(Contract):
    schema_version: Literal["1.0.0"] = "1.0.0"
    purpose: Literal["assessment_demo_not_for_production"] = "assessment_demo_not_for_production"
    run_view: RunView
