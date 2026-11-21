from dataclasses import dataclass
from itertools import product as cartesian_product

from app.domain.assessment import CandidateDecision, DecisionPreview
from app.domain.config import DemoProduct, PackConstraints, PlanConfiguration
from app.domain.profile import ProfileState
from app.domain.sku import QuantityOption


def collect_candidates(decision_preview: DecisionPreview, bundle: PlanConfiguration):
    rules = {r.id: r for r in bundle.ruleset.rules}
    outputs = {o.id: o for o in bundle.ruleset.outputs}
    scores: dict[str, int] = {}
    rule_ids: dict[str, list[str]] = {}
    evidence: dict[str, set[str]] = {}
    insights = set()
    for result in decision_preview.rule_results:
        if result.status != "TRIGGERED":
            continue
        rule = rules[result.rule_id]
        if outputs[rule.output_id].kind == "insight":
            insights.add(rule.output_id)
            continue
        key = rule.output_id
        scores[key] = scores.get(key, 0) + rule.score
        rule_ids.setdefault(key, []).append(rule.id)
        evidence.setdefault(key, set()).update(result.evidence_ids)
    candidates = [
        CandidateDecision(
            candidate_id=key,
            score=scores[key],
            rule_ids=sorted(rule_ids[key]),
            evidence_ids=sorted(evidence[key]),
        )
        for key in sorted(scores)
    ]
    return candidates, sorted(insights)


@dataclass(frozen=True)
class OptimizedPack:
    selected: list[str]
    cost: int
    units: int
    exclusions: dict[str, list[str]]
    quantities: dict[str, int]


@dataclass(frozen=True)
class Selection:
    product: DemoProduct
    option: QuantityOption

    @property
    def cost(self):
        return self.product.price.cost(30 * self.option.units_per_day)


class PackOptimizer:
    def __init__(self, bundle: PlanConfiguration):
        self.bundle = bundle

    @staticmethod
    def constraint_violations(
        products: tuple[DemoProduct | Selection, ...], constraints: PackConstraints
    ) -> list[str]:
        selections = tuple(
            p if isinstance(p, Selection) else Selection(p, p.quantity_policy.options[0])
            for p in products
        )
        reasons = []
        if len(selections) > constraints.max_products:
            reasons.append("PRODUCT_COUNT_LIMIT")
        if constraints.monthly_budget_cents is not None:
            if sum(p.cost for p in selections) > constraints.monthly_budget_cents:
                reasons.append("MONTHLY_BUDGET")
        if constraints.max_daily_demo_units is not None:
            if sum(p.option.units_per_day for p in selections) > constraints.max_daily_demo_units:
                reasons.append("DAILY_UNIT_LIMIT")
        tags = set()
        for selection in selections:
            product = selection.product
            if tags.intersection(product.ingredient_tags):
                reasons.append("OVERLAPPING_INGREDIENTS")
            tags.update(product.ingredient_tags)
        return list(dict.fromkeys(reasons))

    @classmethod
    def feasible(cls, products: tuple[DemoProduct | Selection, ...], constraints: PackConstraints):
        return not cls.constraint_violations(products, constraints)

    def optimize(
        self,
        profile: ProfileState,
        candidates: list[CandidateDecision],
        constraints: PackConstraints,
    ) -> OptimizedPack:
        scores = {c.candidate_id: c.score for c in candidates}
        products = {p.id: p for p in self.bundle.catalog.products}
        existing = profile.get("existing_supplements")
        existing_tags = {
            tag
            for key in (existing.value or [])
            if key in products
            for tag in products[key].ingredient_tags
        }
        existing_tags.update(tag for label in existing.labels for tag in label.ingredient_ids)
        diet = profile.get("diet_type")
        eligible: list[list[Selection]] = []
        exclusions = {}
        for product in sorted(products.values(), key=lambda p: p.id):
            reasons = []
            if not product.active:
                reasons.append("INACTIVE_PRODUCT")
            options = [
                Selection(product, option)
                for option in product.quantity_policy.options
                if set(option.candidate_ids) & scores.keys()
            ]
            if not options:
                reasons.append("NO_TRIGGERED_CANDIDATE")
            if (
                existing.status != "known"
                or not existing.confirmed
                or not set(existing.value or []) <= products.keys()
            ):
                reasons.append("EXISTING_SUPPLEMENT_UNCONFIRMED_OR_UNKNOWN")
            if scores and (
                diet.status != "known"
                or not diet.confirmed
                or diet.value not in product.suitable_diets
            ):
                reasons.append("DIET_NOT_COMPATIBLE_OR_UNCONFIRMED")
            if existing_tags.intersection(product.ingredient_tags):
                reasons.append("OVERLAPS_EXISTING_SUPPLEMENT")
            if reasons:
                exclusions[product.id] = reasons
            else:
                eligible.append(options)
        best, best_key = (), (0, 0, 0, 0, ())
        # Same feasible search and ordering as selection: retain the best key for
        # every product forced into a pack, allowing replacements of other items.
        best_with_product = {}
        for choices in cartesian_product(*[[None, *options] for options in eligible]):
            pack = tuple(choice for choice in choices if choice is not None)
            if not self.feasible(pack, constraints):
                continue
            covered = {c for selection in pack for c in selection.option.candidate_ids}
            key = (
                -sum(scores.get(c, 0) for c in covered),
                sum(p.cost for p in pack),
                sum(p.option.units_per_day for p in pack),
                len(pack),
                tuple((p.product.id, p.option.units_per_day) for p in pack),
            )
            if key < best_key:
                best, best_key = pack, key
            for selection in pack:
                pid = selection.product.id
                if pid not in best_with_product or key < best_with_product[pid]:
                    best_with_product[pid] = key
        selected_ids = [p.product.id for p in best]
        for options in eligible:
            product = options[0].product
            if product.id in selected_ids:
                continue
            forced_key = best_with_product.get(product.id)
            if forced_key is None:
                # Upper bounds: the smallest eligible quantity is the cheapest
                # singleton, and fits iff any containing pack can fit.
                singleton_codes = {
                    "MONTHLY_BUDGET": "PRODUCT_EXCEEDS_MONTHLY_BUDGET",
                    "DAILY_UNIT_LIMIT": "PRODUCT_EXCEEDS_DAILY_UNIT_LIMIT",
                    "PRODUCT_COUNT_LIMIT": "NO_PRODUCTS_ALLOWED",
                }
                exclusions[product.id] = [
                    singleton_codes[code]
                    for code in self.constraint_violations((options[0],), constraints)
                ]
                continue
            # The first differing part of the existing total ordering determines
            # the reason. Higher score wins, then lower cost/units/count, then ID.
            comparison_codes = (
                "LOWER_OBJECTIVE_VALUE",
                "HIGHER_COST_TIE_BREAK",
                "MORE_DAILY_UNITS_TIE_BREAK",
                "MORE_PRODUCTS_TIE_BREAK",
                "PRODUCT_ID_TIE_BREAK",
            )
            exclusions[product.id] = [
                next(
                    code
                    for code, current, forced in zip(
                        comparison_codes, best_key, forced_key, strict=True
                    )
                    if current != forced
                )
            ]
        return OptimizedPack(
            selected_ids,
            sum(p.cost for p in best),
            sum(p.option.units_per_day for p in best),
            exclusions,
            {p.product.id: p.option.units_per_day for p in best},
        )
