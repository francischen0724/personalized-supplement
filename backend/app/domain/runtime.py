from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, JsonValue, model_validator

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


class WellnessConflict(Contract):
    """A grouped-intake answer that differs from the saved one and needs the user's choice."""

    question_id: str
    value: JsonValue
    previous: JsonValue


class CartProposal(Contract):
    """Cart changes asked for in chat. The cart is a browser-side purchase choice; the
    user applies these with one tap, and nothing on the server changes."""

    remove: list[str] = Field(default_factory=list, max_length=12)
    restore: list[str] = Field(default_factory=list, max_length=12)
    quantity: dict[str, int] = Field(default_factory=dict)
    days: Literal[30, 60, 90] | None = None
    names: dict[str, str] = Field(default_factory=dict)


class AdvisorReply(Contract):
    id: str
    kind: Literal["explanation", "budget", "clarification", "profile", "cart"]
    message: str
    context_fingerprint: str
    run_id: str | None = None
    proposed_constraints: PackConstraints | None = None
    proposed_cart: CartProposal | None = None
    cart_item_names: list[str] | None = Field(default=None, exclude_if=lambda v: v is None)
    can_stream: bool = False
    wellness_question_id: str | None = None
    proposed_wellness_value: JsonValue = None
    # Grouped intake: every differing answer from one message; the first is also mirrored
    # in wellness_question_id / proposed_wellness_value so existing guards keep blocking.
    wellness_conflicts: list[WellnessConflict] = Field(default_factory=list)
    # Grouped intake: what the server did with the message. A reply model words it as a
    # natural answer; `message` is the deterministic fallback and audit text.
    intake_outcome: dict[str, JsonValue] | None = None
    # Ordinary answers this message changed directly; the user may undo them at once.
    wellness_changes: list[WellnessConflict] = Field(default_factory=list)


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
    # Grouped intake: how many times each question was asked without a clear answer.
    wellness_unclear: dict[str, int] = Field(default_factory=dict)
    # Grouped intake: how many times each asked question went unmentioned while the user
    # answered others. Never treated as "none"; only moves the question to its own turn.
    wellness_ignored: dict[str, int] = Field(default_factory=dict)
    # Grouped intake: the open self-introduction turn has been answered.
    intake_opened: bool = False
    # Grouped intake after the primary questions: the optional topic the user picked.
    intake_refine: str | None = None
    # Questions the user asked about in their last message; their answer hints open.
    intake_asked_about: list[str] = Field(default_factory=list)
    # A pack was built at least once; optional topics stay offered even if a later
    # change invalidates it.
    intake_pack_built: bool = False
    # Grouped intake reply style picked in this session (None: the configured default).
    intake_style: str | None = None
    # Optional questions the user said they do not want to answer; not asked again.
    wellness_declined: list[str] = Field(default_factory=list)
    # Grouped intake: answers said before the question they depend on applies ("一周吃一次
    # 鱼" before the diet is known). Saved once it applies, dropped if it never can.
    wellness_deferred: dict[str, JsonValue] = Field(default_factory=dict)


class Command(Contract):
    request_id: str = Field(min_length=1, max_length=100)
    base_profile_version: int = Field(ge=0)


class LabelConfirmation(Command):
    name: str = Field(min_length=1, max_length=80)
    ingredients: list[str] = Field(min_length=1, max_length=40)


class ProfilePatch(Command):
    updates: dict[str, JsonValue] = Field(min_length=1)
    kind: Literal["initial", "correction", "life_change"] = "correction"
    resolve_input_id: str | None = None


class WellnessAnswerRequest(Command):
    base_wellness_revision: int = Field(ge=0)
    schema_version: str
    question_id: str
    value: JsonValue


class SpeechRequest(Contract):
    """Read-aloud: the Advisor text to speak. Nothing is saved."""

    text: str = Field(min_length=1, max_length=1200)


class TranscriptView(Contract):
    """Text from the voice button; it fills the input box and nothing is saved."""

    text: str
    provider: str
    model: str | None = None


class WellnessDeclineRequest(Command):
    # The standard questionnaire's "不想回答": optional questions only.
    base_wellness_revision: int = Field(ge=0)
    schema_version: str
    question_id: str


class IntakeTopicRequest(Command):
    # A refine topic from wellness.intake.refine.topics, or null to close the topic.
    topic: str | None = None


class IntakeStyleRequest(Command):
    # A key of wellness.intake.styles, e.g. "brief" or "standard".
    style: str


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


class WellnessConflictRequest(AdvisorReplyRequest):
    # Question IDs whose new value is used; every other listed conflict keeps the saved one.
    accept: list[str] = Field(default_factory=list, max_length=30)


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
    # Answer the current group of intake questions (and anything else the text covers).
    wellness_batch: bool = False
    cart_run_id: str | None = Field(default=None, max_length=100, exclude_if=lambda v: v is None)
    cart_added: list[str] = Field(default_factory=list, max_length=32, exclude_if=lambda v: not v)
    cart_skipped: list[str] = Field(default_factory=list, max_length=32, exclude_if=lambda v: not v)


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
