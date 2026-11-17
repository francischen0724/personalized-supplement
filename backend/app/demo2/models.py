from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, JsonValue, model_validator

from app.domain.config import FieldRegistry, FieldSpec
from app.domain.expressions import Contract, Expression
from app.domain.profile import ProfileState


class Copy(Contract):
    zh: str
    en: str


class Domain(Contract):
    id: str
    name: Copy
    purpose: str


class IntakeField(FieldSpec):
    domain: str
    label_en: str
    options_en: dict[str, str] = Field(default_factory=dict)
    unit: str | None = None


class Question(Contract):
    id: str
    text: Copy
    targets: list[str]
    mode: Literal["required", "conditional", "optional", "opening", "clarify", "summary", "module"]
    priority: int = Field(ge=0, le=3)
    when: Expression | None = None
    enabled: bool = True
    source_ids: list[str] = Field(default_factory=list)
    note: str = ""


class Rule(Contract):
    id: str
    kind: Literal["review", "insight", "candidate", "eligibility", "candidate_hold"]
    when: Expression
    message: Copy
    candidate_id: str | None = None
    score: int = Field(default=1, ge=1)
    source_ids: list[str]
    evidence_status: Literal["simulation_not_approved"] = "simulation_not_approved"


class InformationRelation(Contract):
    flag: str
    details: list[str]
    absent_value: str = "none"


class IntakeConfig(Contract):
    version: str
    demo_only: Literal[True] = True
    max_unclear_answers: Literal[2] = 2
    domains: list[Domain]
    fields: list[IntakeField]
    questions: list[Question]
    rules: list[Rule]
    sources: list[dict[str, str]]
    product_labels: dict[str, Copy]
    policy: Copy
    relationships: list[InformationRelation] = Field(default_factory=list)

    @property
    def registry(self):
        return FieldRegistry(version=self.version, fields=self.fields)


class Observation(Contract):
    field_id: str
    status: Literal["known", "ambiguous", "conflicted", "unknown", "declined"]
    value: str | int | float | bool | list[str] | None
    quote: str = Field(min_length=1, max_length=12000)
    correction: bool

    @model_validator(mode="after")
    def known_only(self):
        if (self.status == "known") != (self.value is not None):
            raise ValueError("only known observations have a value")
        return self


class Extraction(Contract):
    intent: Literal[
        "answer", "update", "explain", "other", "show_plan", "generate_plan", "next_question"
    ]
    observations: list[Observation] = Field(max_length=80)


class IntakeQuestion(Contract):
    id: str
    text: Copy
    field_ids: list[str]
    clarification: bool = False


class Turn(Contract):
    id: str
    text: str
    display_text: Copy | None = None
    reply: Copy
    status: Literal["processing", "completed", "failed", "discarded"]
    saved_fields: list[str] = Field(default_factory=list)
    unresolved_fields: list[str] = Field(default_factory=list)
    asked_question: IntakeQuestion | None = None
    question: IntakeQuestion | None = None
    created_at: str
    reason_code: str | None = None


class PendingInput(Contract):
    request_id: str
    status: Literal["processing", "failed"]
    expires_at: str
    reason_code: str | None = None


class Plan(Contract):
    id: str
    profile_version: int
    created_at: str
    status: Literal["ready", "insufficient", "review"]
    summary: Copy
    insights: list[dict[str, JsonValue]]
    products: list[dict[str, JsonValue]]
    missing_fields: list[str]
    review_rule_ids: list[str]
    total_cents: int
    daily_demo_units: int
    exclusions: dict[str, list[str]]
    candidate_decisions: list[dict[str, JsonValue]] = Field(default_factory=list)
    config_version: str
    config_fingerprint: str
    # Immutable snapshots are kept in storage; consumer responses omit the bulky snapshots.
    snapshot: dict[str, JsonValue] = Field(default_factory=dict)


class IntakeState(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    config_snapshot: dict[str, JsonValue]
    attempts: dict[str, int] = Field(default_factory=dict)
    skipped: dict[str, str] = Field(default_factory=dict)
    question: IntakeQuestion | None = None
    turns: list[Turn] = Field(default_factory=list)
    pending_input: PendingInput | None = None
    plans: list[Plan] = Field(default_factory=list)
    current_plan_id: str | None = None


class IntakeView(Contract):
    id: str
    profile: ProfileState
    question: IntakeQuestion | None
    attempts: dict[str, int]
    skipped: dict[str, str]
    turns: list[Turn]
    pending_input: PendingInput | None
    plan: Plan | None
    history: list[Plan]
    missing_fields: list[str]
    status: Literal["collecting", "ready", "insufficient", "review"]
    configuration_changed: bool
    config: IntakeConfig
    provider: str


class IntakeCommand(Contract):
    request_id: str = Field(min_length=1, max_length=100)
    base_profile_version: int = Field(ge=0)


class MessageRequest(IntakeCommand):
    text: str = Field(min_length=1, max_length=12000)
    question_id: str | None = None

    @model_validator(mode="after")
    def nonblank(self):
        if not self.text.strip():
            raise ValueError("text cannot be blank")
        return self


class EditRequest(IntakeCommand):
    updates: dict[str, JsonValue] = Field(default_factory=dict, max_length=80)
    skipped_fields: dict[str, Literal["unknown", "declined"]] = Field(
        default_factory=dict, max_length=80
    )

    @model_validator(mode="after")
    def nonempty_disjoint(self):
        if (not (self.updates or self.skipped_fields)
                or self.updates.keys() & self.skipped_fields.keys()):
            raise ValueError("provide values or skips, without overlapping fields")
        return self


class SkipRequest(IntakeCommand):
    question_id: str
    reason: Literal["declined", "unknown"]


class DiscardRequest(IntakeCommand):
    input_request_id: str
