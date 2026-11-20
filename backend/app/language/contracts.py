"""Provider output contains observations only; server metadata is never model-generated."""

from dataclasses import dataclass
from typing import Literal, Protocol

from pydantic import Field, model_validator

from app.domain.expressions import Contract
from app.domain.profile import ProfileState
from app.domain.runtime import ActiveQuestion


class ExtractedField(Contract):
    field_id: str
    status: Literal["known", "unknown", "ambiguous", "conflicted"]
    value: str | int | float | bool | list[str] | None
    quote: str = Field(min_length=1, max_length=20000)

    @model_validator(mode="after")
    def known_value_only(self):
        if (self.status == "known") != (self.value is not None):
            raise ValueError("only known fields have a non-null decision value")
        return self


class Extraction(Contract):
    fields: list[ExtractedField] = Field(max_length=17)

    @model_validator(mode="after")
    def unique_fields(self):
        if len({f.field_id for f in self.fields}) != len(self.fields):
            raise ValueError("duplicate field IDs")
        return self


@dataclass(frozen=True)
class ExtractionContext:
    text: str
    profile: ProfileState
    question: ActiveQuestion | None
    advisor_context: str | None = None
    recent_dialogue: list[dict] | None = None
    wellness_question: dict | None = None
    # The current recommended pack (sku_id, name), so cart requests can name a product.
    pack: list[dict] | None = None


@dataclass(frozen=True)
class ProviderResult:
    payload: str | None = None
    reason_code: str | None = None
    model: str | None = None
    response_id: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None


class ExtractionProvider(Protocol):
    name: str
    model: str | None
    timeout_seconds: float

    def extract(self, context: ExtractionContext) -> ProviderResult: ...

    def close(self) -> None: ...
