"""Build a frozen, explicitly simulated daily plan from a deterministic selection."""

from decimal import Decimal

from app.domain.assessment import CandidateDecision
from app.domain.config import PlanConfiguration
from app.domain.sku import DailyPlan, IngredientTotal, PlanLine
from app.services.optimizer import OptimizedPack


def build_plan(
    bundle: PlanConfiguration, pack: OptimizedPack, candidates: list[CandidateDecision]
) -> DailyPlan:
    products = {p.id: p for p in bundle.catalog.products}
    decisions = {c.candidate_id: c for c in candidates}
    outputs = {o.id: o for o in bundle.ruleset.outputs}
    lines, totals, names = [], {}, {}
    for pid in pack.selected:
        sku = products[pid]
        units = pack.quantities[pid]
        option = next(o for o in sku.quantity_policy.options if o.units_per_day == units)
        covered = sorted(set(option.candidate_ids) & decisions.keys())
        line = PlanLine(
            sku_id=pid,
            sku_version=sku.sku_version,
            name=sku.name,
            form=sku.form,
            units_per_day=units,
            total_units=30 * units,
            period_cost_cents=sku.price.cost(30 * units),
            label_serving_units=sku.label_serving_units,
            ingredients=sku.ingredients,
            source=sku.source,
            price=sku.price,
            quantity_policy=sku.quantity_policy,
            covered_candidate_ids=covered,
            rule_ids=sorted({r for c in covered for r in decisions[c].rule_ids}),
            evidence_ids=sorted({e for c in covered for e in decisions[c].evidence_ids}),
            explanations=[outputs[c].explanation_template for c in covered],
        )
        lines.append(line)
        for ingredient in sku.ingredients:
            key = (ingredient.ingredient_id, ingredient.chemical_form, ingredient.unit)
            totals[key] = totals.get(key, Decimal(0)) + ingredient.amount_per_unit * units
            names[key] = ingredient.name
    return DailyPlan(
        catalog_version=bundle.catalog.version,
        ruleset_version=bundle.ruleset.version,
        optimizer_version=bundle.optimizer.version,
        lines=lines,
        ingredient_totals=[
            IngredientTotal(
                ingredient_id=k[0], name=names[k], chemical_form=k[1], unit=k[2], amount_per_day=v
            )
            for k, v in sorted(totals.items())
        ],
        total_cost_cents=pack.cost,
        total_units_per_day=pack.units,
    )
