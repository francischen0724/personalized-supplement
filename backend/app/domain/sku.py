"""Fixed-specification demo SKUs. No clinical dose or efficacy inference."""

from decimal import ROUND_CEILING, Decimal
from typing import Annotated, Literal

from pydantic import Field, model_validator

from app.domain.expressions import Contract

Amount = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=6)]
Unit = Literal["mg", "mcg", "g"]


class DemoSource(Contract):
    source_id: str = Field(min_length=1)
    note: str = Field(min_length=1)
    review_status: Literal["demo_only"] = "demo_only"


class SKUIngredient(Contract):
    ingredient_id: str = Field(pattern=r"^[a-z][a-z0-9_]*$")
    name: str = Field(min_length=1)
    chemical_form: str = Field(min_length=1)
    amount_per_unit: Amount
    label_amount_per_serving: Amount
    unit: Unit


class QuantityOption(Contract):
    units_per_day: int = Field(strict=True, ge=1, le=4)
    candidate_ids: list[str] = Field(min_length=1, max_length=4)
    rationale: str = Field(min_length=1)

    @model_validator(mode="after")
    def unique_candidates(self):
        if len(self.candidate_ids) != len(set(self.candidate_ids)):
            raise ValueError("quantity option repeats a candidate")
        return self


class QuantityPolicy(Contract):
    version: str = Field(min_length=1)
    source: DemoSource
    options: list[QuantityOption] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def ordered_quantities(self):
        counts = [o.units_per_day for o in self.options]
        if counts != sorted(set(counts)):
            raise ValueError("quantity options must be unique and ascending")
        return self


class PriceQuote(Contract):
    version: str = Field(min_length=1)
    currency: Literal["CNY"] = "CNY"
    amount_cents: int = Field(strict=True, gt=0)
    basis_units: int = Field(strict=True, ge=1)
    source: DemoSource

    def cost(self, units: int) -> int:
        # One rounding per line, in integer minor currency units, never per capsule.
        return int(
            (Decimal(self.amount_cents) * units / self.basis_units).to_integral_value(
                rounding=ROUND_CEILING
            )
        )


class DemoProduct(Contract):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]*$")
    sku_version: str = Field(min_length=1)
    name: str = Field(min_length=1)
    form: Literal["capsule", "tablet", "sachet"]
    label_serving_units: int = Field(strict=True, ge=1, le=20)
    source: DemoSource
    ingredients: list[SKUIngredient] = Field(min_length=1, max_length=20)
    quantity_policy: QuantityPolicy
    price: PriceQuote
    suitable_diets: list[str] = Field(min_length=1)
    active: bool = True
    demo_only: Literal[True] = True
    description: str

    @model_validator(mode="after")
    def consistent_label(self):
        ids = [i.ingredient_id for i in self.ingredients]
        if len(ids) != len(set(ids)):
            raise ValueError("duplicate ingredient: consolidate its label basis explicitly")
        for ingredient in self.ingredients:
            if ingredient.amount_per_unit * self.label_serving_units != (
                ingredient.label_amount_per_serving
            ):
                raise ValueError("label serving and per-unit ingredient amounts disagree")
        return self

    # Read-only compatibility views for V0 scenario assertions, never editable sources.
    @property
    def daily_demo_units(self) -> int:
        return self.quantity_policy.options[0].units_per_day

    @property
    def monthly_cost_cents(self) -> int:
        return self.price.cost(30 * self.daily_demo_units)

    @property
    def candidate_id(self) -> str:
        return self.quantity_policy.options[0].candidate_ids[0]

    @property
    def ingredient_tags(self) -> list[str]:
        return [i.ingredient_id for i in self.ingredients]


class PlanLine(Contract):
    sku_id: str
    sku_version: str
    name: str
    form: Literal["capsule", "tablet", "sachet"]
    units_per_day: int = Field(ge=1, le=4)
    total_units: int = Field(ge=1)
    period_cost_cents: int = Field(ge=0)
    label_serving_units: int = Field(ge=1)
    ingredients: list[SKUIngredient] = Field(min_length=1)
    source: DemoSource
    price: PriceQuote
    quantity_policy: QuantityPolicy
    covered_candidate_ids: list[str] = Field(min_length=1)
    rule_ids: list[str] = Field(min_length=1)
    evidence_ids: list[str] = Field(min_length=1)
    explanations: list[str] = Field(min_length=1)


class IngredientTotal(Contract):
    ingredient_id: str
    name: str
    chemical_form: str
    unit: Unit
    amount_per_day: Amount


class DailyPlan(Contract):
    schema_version: Literal["1.0.0"] = "1.0.0"
    demo_only: Literal[True] = True
    purpose: Literal["assessment_demo_not_for_production"] = "assessment_demo_not_for_production"
    intake_scope: Literal["new_selected_products_only"] = "new_selected_products_only"
    days: Literal[30] = 30
    currency: Literal["CNY"] = "CNY"
    catalog_version: str
    ruleset_version: str
    optimizer_version: str
    lines: list[PlanLine] = Field(max_length=4)
    ingredient_totals: list[IngredientTotal]
    total_cost_cents: int = Field(ge=0)
    total_units_per_day: int = Field(ge=0)

    @model_validator(mode="after")
    def consistent_lines(self):
        if len({line.sku_id for line in self.lines}) != len(self.lines):
            raise ValueError("plan repeats a SKU")
        for line in self.lines:
            if line.total_units != self.days * line.units_per_day:
                raise ValueError("plan total units disagree")
            if line.period_cost_cents != line.price.cost(line.total_units):
                raise ValueError("plan line price disagrees")
            option = next(
                (o for o in line.quantity_policy.options if o.units_per_day == line.units_per_day),
                None,
            )
            if option is None or not set(line.covered_candidate_ids) <= set(option.candidate_ids):
                raise ValueError("plan quantity or coverage is not allowed")
        if self.total_cost_cents != sum(line.period_cost_cents for line in self.lines):
            raise ValueError("plan total cost disagrees")
        if self.total_units_per_day != sum(line.units_per_day for line in self.lines):
            raise ValueError("plan daily units disagree")
        totals: dict[tuple, Decimal] = {}
        for line in self.lines:
            for ingredient in line.ingredients:
                key = (ingredient.ingredient_id, ingredient.chemical_form, ingredient.unit)
                totals[key] = totals.get(key, Decimal(0)) + (
                    ingredient.amount_per_unit * line.units_per_day
                )
        actual = {
            (t.ingredient_id, t.chemical_form, t.unit): t.amount_per_day
            for t in self.ingredient_totals
        }
        if len(actual) != len(self.ingredient_totals) or actual != totals:
            raise ValueError("plan ingredient totals disagree")
        return self
