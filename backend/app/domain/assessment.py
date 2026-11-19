from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, Field, JsonValue, model_validator

from app.domain.config import PackConstraints
from app.domain.expressions import Contract
from app.domain.profile import ProfileState
from app.domain.sku import DailyPlan

AssessmentStatus = Literal["COLLECTING", "READY_FOR_DEMO", "REVIEW_REQUIRED", "INCOMPLETE"]
Action = Literal["CONFIRM", "ASK", "CLARIFY", "GENERATE", "STOP"]
RuleStatus = Literal["TRIGGERED", "NOT_TRIGGERED", "UNRESOLVED"]


class RuleResult(Contract):
    rule_id: str
    status: RuleStatus
    missing_fields: list[str] = Field(default_factory=list)
    evidence_ids: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def consistent_result(self) -> RuleResult:
        if self.status == "UNRESOLVED" and not self.missing_fields:
            raise ValueError("unresolved rule must identify missing information")
        if self.status != "UNRESOLVED" and self.missing_fields:
            raise ValueError("resolved rule cannot have missing information")
        return self


class DecisionPreview(Contract):
    profile_version: int = Field(ge=0)
    ruleset_version: str
    rule_results: list[RuleResult]


class AcquisitionDecision(Contract):
    action: Action
    feature_id: str | None = None
    question_id: str | None = None
    reason_code: str
    related_rule_ids: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def question_pair(self) -> AcquisitionDecision:
        if self.action in {"ASK", "CLARIFY"}:
            if not self.feature_id or not self.question_id:
                raise ValueError("asking requires a feature and question")
        elif self.question_id is not None or self.feature_id is not None:
            raise ValueError("non-question actions cannot select a question or feature")
        return self


class AssessmentSnapshot(Contract):
    session_id: str
    profile: ProfileState
    status: AssessmentStatus
    next_action: AcquisitionDecision
    unresolved_safety_fields: list[str] = Field(default_factory=list)
    review_reason_codes: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def coherent_status(self) -> AssessmentSnapshot:
        permitted = {
            "COLLECTING": {"CONFIRM", "ASK", "CLARIFY"},
            "READY_FOR_DEMO": {"GENERATE"},
            "REVIEW_REQUIRED": {"STOP"},
            "INCOMPLETE": {"STOP"},
        }
        if self.next_action.action not in permitted[self.status]:
            raise ValueError("action is inconsistent with assessment status")
        if self.status == "READY_FOR_DEMO":
            if self.unresolved_safety_fields or self.review_reason_codes:
                raise ValueError(
                    "cannot be ready with unresolved safety information or review flags"
                )
        if self.status == "REVIEW_REQUIRED" and not self.review_reason_codes:
            raise ValueError("review status needs a reason")
        return self


class LLMCallRef(Contract):
    call_id: str
    provider: str
    model: str | None = None
    prompt_version: str
    base_profile_version: int = Field(ge=0)
    outcome: Literal[
        "in_progress",
        "completed",
        "proposed",
        "invalid_output",
        "timeout",
        "stale",
        "mock_unmatched",
        "provider_error",
        "refused",
        "incomplete",
        "not_configured",
        "empty",
        "cancelled",
    ]
    requested_model: str | None = None
    prompt_sha256: str | None = None
    input_sha256: str | None = None
    provider_response_id: str | None = None
    latency_ms: int | None = Field(default=None, ge=0)
    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    total_tokens: int | None = Field(default=None, ge=0)
    recorded_at: AwareDatetime | None = None
    reason_code: str | None = None


class ConfigSnapshot(Contract):
    filename: str
    version: str
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    content: dict[str, JsonValue]


class RunManifest(Contract):
    schema_version: Literal["1.0.0"] = "1.0.0"
    code_revision: str
    dirty_worktree: bool
    source_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    application_version: str
    acquisition_policy_version: str
    config_snapshots: list[ConfigSnapshot] = Field(min_length=1)
    llm_calls: list[LLMCallRef] = Field(default_factory=list)


class CandidateDecision(Contract):
    candidate_id: str
    score: int = Field(gt=0)
    rule_ids: list[str] = Field(min_length=1)
    evidence_ids: list[str] = Field(min_length=1)


class RecommendationRun(Contract):
    id: str
    session_id: str
    created_at: AwareDatetime
    profile_snapshot: ProfileState
    constraints: PackConstraints
    manifest: RunManifest
    candidates: list[CandidateDecision]
    selected_product_ids: list[str] = Field(max_length=4)
    exclusions: dict[str, list[str]] = Field(default_factory=dict)
    rule_results: list[RuleResult] = Field(default_factory=list)
    explanations: dict[str, str] = Field(default_factory=dict)
    insight_ids: list[str] = Field(default_factory=list)
    total_monthly_cost_cents: int = Field(ge=0)
    total_daily_demo_units: int = Field(ge=0)
    daily_plan: DailyPlan | None = None  # V0 history is readable; never backfill quantities.
    demo_only: Literal[True] = True

    @model_validator(mode="after")
    def coherent_daily_plan(self):
        if self.daily_plan is not None:
            if self.selected_product_ids != [line.sku_id for line in self.daily_plan.lines]:
                raise ValueError("run products disagree with daily plan")
            if self.total_monthly_cost_cents != self.daily_plan.total_cost_cents:
                raise ValueError("run cost disagrees with daily plan")
            if self.total_daily_demo_units != self.daily_plan.total_units_per_day:
                raise ValueError("run units disagree with daily plan")
        return self


class AssessmentEvent(Contract):
    id: str
    session_id: str
    recorded_at: AwareDatetime
    kind: Literal[
        "input_received",
        "proposal_created",
        "proposal_rejected",
        "profile_confirmed",
        "conversation_input_applied",
        "profile_updated",
        "question_selected",
        "answer_received",
        "wellness_answered",
        "state_changed",
        "recommendation_generated",
        "constraints_changed",
        "recommendation_invalidated",
        "assessment_stopped",
        "extraction_finished",
        "advisor_finished",
        "advisor_reply_dismissed",
        "advisor_answer_started",
        "advisor_answer_finished",
        "input_discarded",
        "intake_topic_selected",
        "intake_style_selected",
        "wellness_changes_undone",
        "wellness_answer_removed",
        "wellness_question_declined",
    ]
    profile_version: int = Field(ge=0)
    payload: dict[str, JsonValue]
