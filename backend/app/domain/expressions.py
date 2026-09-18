"""A small declarative condition language. Configuration never executes Python."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, JsonValue, model_validator


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)


class Predicate(Contract):
    kind: Literal["predicate"] = "predicate"
    field: str
    operator: Literal["eq", "in", "contains_any", "empty", "not_empty", "lt", "gte"]
    value: JsonValue = None

    @model_validator(mode="after")
    def check_operand(self) -> Predicate:
        if self.operator in {"empty", "not_empty"}:
            if self.value is not None:
                raise ValueError("empty/not_empty must not have an operand")
        elif self.value is None:
            raise ValueError("this operator requires an operand")
        if self.operator in {"in", "contains_any"}:
            if not isinstance(self.value, list) or not self.value:
                raise ValueError("in/contains_any require a non-empty list")
        return self


class AllOf(Contract):
    kind: Literal["all"] = "all"
    clauses: list[Expression] = Field(min_length=1)


class AnyOf(Contract):
    kind: Literal["any"] = "any"
    clauses: list[Expression] = Field(min_length=1)


Expression = Annotated[Predicate | AllOf | AnyOf, Field(discriminator="kind")]
AllOf.model_rebuild()
AnyOf.model_rebuild()


def predicates(expression: Expression):
    """Read references; evaluation and three-valued logic belong to stage 2."""
    if isinstance(expression, Predicate):
        yield expression
    else:
        for clause in expression.clauses:
            yield from predicates(clause)


def dependencies(*expressions: Expression | None) -> set[str]:
    return {
        predicate.field
        for expression in expressions
        if expression is not None
        for predicate in predicates(expression)
    }
