from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from app.domain.expressions import Contract, Expression, dependencies


class VersionedConfig(Contract):
    version: str = Field(pattern=r"^\d+\.\d+\.\d+$")
    demo_only: Literal[True] = True


class FieldSpec(Contract):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]*$")
    label: str
    value_type: Literal["integer", "number", "boolean", "enum", "enum_list", "string_list"]
    options: dict[str, str] = Field(default_factory=dict)
    minimum: float | None = None
    maximum: float | None = None
    min_items: int = Field(default=0, ge=0)
    max_items: int | None = Field(default=None, ge=1)
    safety_critical: bool = False
    purpose: str = Field(min_length=1)

    @model_validator(mode="after")
    def consistent_type(self) -> FieldSpec:
        if self.value_type in {"enum", "enum_list"}:
            if not self.options:
                raise ValueError("enum fields need options")
        elif self.options:
            raise ValueError("non-enum fields cannot have options")
        if self.minimum is not None or self.maximum is not None:
            if self.value_type not in {"integer", "number"}:
                raise ValueError("numeric bounds require a numeric field")
        if self.minimum is not None and self.maximum is not None and self.minimum > self.maximum:
            raise ValueError("minimum exceeds maximum")
        if self.max_items is not None and self.min_items > self.max_items:
            raise ValueError("min_items exceeds max_items")
        return self


class FieldRegistry(VersionedConfig):
    fields: list[FieldSpec] = Field(min_length=1)


class QuestionSpec(Contract):
    id: str
    feature_id: str
    canonical_question: str
    input_type: Literal["single_choice", "multi_choice", "number", "boolean", "string_list"]
    help_text: str
    burden: Literal["low", "medium"] = "low"
    ask_when: Expression | None = None
    clarification_templates: list[str] = Field(min_length=1, max_length=2)
    allow_unknown: Literal[True] = True
    allow_decline: Literal[True] = True


class QuestionBank(VersionedConfig):
    max_clarifications_per_field: int = Field(default=2, ge=1, le=2)
    questions: list[QuestionSpec] = Field(min_length=1)


class OutputSpec(Contract):
    id: str
    kind: Literal["candidate", "insight"]
    label: str
    explanation_template: str


class DecisionRule(Contract):
    id: str
    output_id: str
    applies_if: Expression
    when: Expression
    priority: int = Field(ge=0)
    score: int | None = Field(default=None, gt=0)
    required_for_ready: bool = True
    reason_code: str

    def dependencies(self) -> set[str]:
        return dependencies(self.applies_if, self.when)


class RuleSet(VersionedConfig):
    outputs: list[OutputSpec] = Field(min_length=1)
    rules: list[DecisionRule] = Field(min_length=1)


class SafetyReviewRule(Contract):
    id: str
    when: Expression
    reason_code: str
    message: str


class SafetyPolicy(VersionedConfig):
    mandatory_fields: list[str] = Field(min_length=1)
    review_rules: list[SafetyReviewRule] = Field(min_length=1)
    message: str


class DemoProduct(Contract):
    id: str
    name: str
    candidate_id: str
    monthly_cost_cents: int = Field(gt=0)
    daily_demo_units: int = Field(gt=0)
    form: Literal["capsule", "tablet", "sachet"]
    ingredient_tags: list[str] = Field(min_length=1)
    suitable_diets: list[str] = Field(min_length=1)
    active: bool = True
    demo_only: Literal[True] = True
    description: str


class ProductCatalog(VersionedConfig):
    currency: Literal["CNY"] = "CNY"
    products: list[DemoProduct] = Field(min_length=1, max_length=8)


class PackConstraints(Contract):
    # Applies to the newly proposed demo pack, not existing products.
    monthly_budget_cents: int | None = Field(default=None, ge=0)
    max_products: int = Field(default=4, ge=0, le=4)
    max_daily_demo_units: int | None = Field(default=None, ge=0)


class OptimizerConfig(VersionedConfig):
    algorithm: Literal["exhaustive_subsets"] = "exhaustive_subsets"
    default_constraints: PackConstraints = Field(default_factory=PackConstraints)
    objective: Literal["sum_unique_candidate_scores"] = "sum_unique_candidate_scores"
    tie_break: Literal["lower_cost_then_fewer_units_then_fewer_products_then_product_ids"]
    allow_empty_pack: Literal[True] = True
    block_overlapping_ingredient_tags: Literal[True] = True
    block_existing_ingredient_tags: Literal[True] = True
