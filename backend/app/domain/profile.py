from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, Field, JsonValue, model_validator

from app.domain.expressions import Contract

InformationStatus = Literal["unknown", "known", "ambiguous", "conflicted"]
Source = Literal["questionnaire", "free_text", "user_edit", "derived"]


class ConfirmedLabel(Contract):
    name: str = Field(min_length=1, max_length=80)
    ingredients: list[str] = Field(min_length=1, max_length=40)
    ingredient_ids: list[str] = Field(default_factory=list)


class ProfileValue(Contract):
    labels: list[ConfirmedLabel] = Field(default_factory=list, exclude_if=lambda v: not v)
    value: JsonValue = None
    status: InformationStatus = "unknown"
    source: Source | None = None
    confirmed: bool = False
    evidence_ids: list[str] = Field(default_factory=list)
    updated_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def check_state(self) -> ProfileValue:
        if self.status == "known" and self.value is None:
            raise ValueError("known requires a value (an explicitly confirmed empty list is valid)")
        if self.status != "known" and self.value is not None:
            raise ValueError(
                "unresolved information has no decision value; preserve text as evidence"
            )
        if self.confirmed and self.status != "known":
            raise ValueError("only a known value can be confirmed")
        has_metadata = (
            self.source is not None or bool(self.evidence_ids) or self.updated_at is not None
        )
        if self.status != "unknown" or has_metadata:
            if not self.source or not self.evidence_ids or self.updated_at is None:
                raise ValueError("observations require source, evidence and timestamp")
        if len(set(self.evidence_ids)) != len(self.evidence_ids):
            raise ValueError("duplicate evidence references")
        return self


class ProfileState(Contract):
    version: int = Field(ge=0)
    fields: dict[str, ProfileValue] = Field(default_factory=dict)

    def get(self, field_id: str) -> ProfileValue:
        # A missing field is UNKNOWN, never false, zero, or an empty list.
        return self.fields.get(field_id, ProfileValue())


class ProfileEvidence(Contract):
    id: str
    source: Literal["questionnaire", "free_text", "user_edit"]
    raw_text: str = Field(min_length=1)
    field_ids: list[str] = Field(min_length=1)
    recorded_at: AwareDatetime


class ProposedUpdate(Contract):
    """LLM output cannot set confirmed or overwrite a profile directly."""

    base_profile_version: int = Field(ge=0)
    evidence_id: str
    fields: dict[str, ProfileValue]

    @model_validator(mode="after")
    def unconfirmed(self) -> ProposedUpdate:
        if any(value.confirmed for value in self.fields.values()):
            raise ValueError("a proposed update cannot confirm itself")
        for value in self.fields.values():
            if value.source != "free_text" or value.evidence_ids != [self.evidence_id]:
                raise ValueError("a proposal must refer to its own free-text evidence")
        return self


class ProfileChange(Contract):
    field_id: str
    before: ProfileValue
    after: ProfileValue
    from_version: int = Field(ge=0)
    to_version: int = Field(ge=1)
    kind: Literal["initial", "correction", "life_change"]

    @model_validator(mode="after")
    def advances_one_version(self) -> ProfileChange:
        if self.to_version != self.from_version + 1:
            raise ValueError("each accepted update advances the profile by one version")
        return self
