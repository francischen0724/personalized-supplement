from dataclasses import dataclass
from itertools import combinations

from app.contracts import ConfigBundle
from app.domain.assessment import CandidateDecision, DecisionPreview
from app.domain.config import DemoProduct, PackConstraints
from app.domain.profile import ProfileState


def collect_candidates(decision_preview: DecisionPreview, bundle: ConfigBundle):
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


class PackOptimizer:
    def __init__(self, bundle: ConfigBundle):
        self.bundle = bundle

    @staticmethod
    def constraint_violations(
        products: tuple[DemoProduct, ...], constraints: PackConstraints
    ) -> list[str]:
        reasons = []
        if len(products) > constraints.max_products:
            reasons.append("PRODUCT_COUNT_LIMIT")
        if constraints.monthly_budget_cents is not None:
            if sum(p.monthly_cost_cents for p in products) > constraints.monthly_budget_cents:
                reasons.append("MONTHLY_BUDGET")
        if constraints.max_daily_demo_units is not None:
            if sum(p.daily_demo_units for p in products) > constraints.max_daily_demo_units:
                reasons.append("DAILY_UNIT_LIMIT")
        tags, candidates = set(), set()
        for product in products:
            if product.candidate_id in candidates:
                reasons.append("DUPLICATE_CANDIDATE")
            if tags.intersection(product.ingredient_tags):
                reasons.append("OVERLAPPING_INGREDIENTS")
            candidates.add(product.candidate_id)
            tags.update(product.ingredient_tags)
        return list(dict.fromkeys(reasons))

    @classmethod
    def feasible(cls, products: tuple[DemoProduct, ...], constraints: PackConstraints) -> bool:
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
        diet = profile.get("diet_type")
        eligible, exclusions = [], {}
        for product in sorted(products.values(), key=lambda p: p.id):
            reasons = []
            if not product.active:
                reasons.append("INACTIVE_PRODUCT")
            if product.candidate_id not in scores:
                reasons.append("NO_TRIGGERED_CANDIDATE")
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
                eligible.append(product)
        best, best_key = (), (0, 0, 0, 0, ())
        # Same feasible search and ordering as selection: retain the best key for
        # every product forced into a pack, allowing replacements of other items.
        best_with_product = {}
        for size in range(1, min(len(eligible), constraints.max_products) + 1):
            for pack in combinations(eligible, size):
                if not self.feasible(pack, constraints):
                    continue
                key = (
                    -sum(scores[p.candidate_id] for p in pack),
                    sum(p.monthly_cost_cents for p in pack),
                    sum(p.daily_demo_units for p in pack),
                    len(pack),
                    tuple(p.id for p in pack),
                )
                if key < best_key:
                    best, best_key = pack, key
                for product in pack:
                    if product.id not in best_with_product or key < best_with_product[product.id]:
                        best_with_product[product.id] = key
        selected_ids = [p.id for p in best]
        for product in eligible:
            if product.id in selected_ids:
                continue
            forced_key = best_with_product.get(product.id)
            if forced_key is None:
                # All constraints are upper bounds or exclusions: an eligible
                # product has a feasible containing pack iff its singleton fits.
                singleton_codes = {
                    "MONTHLY_BUDGET": "PRODUCT_EXCEEDS_MONTHLY_BUDGET",
                    "DAILY_UNIT_LIMIT": "PRODUCT_EXCEEDS_DAILY_UNIT_LIMIT",
                    "PRODUCT_COUNT_LIMIT": "NO_PRODUCTS_ALLOWED",
                }
                exclusions[product.id] = [
                    singleton_codes[code]
                    for code in self.constraint_violations((product,), constraints)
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
            sum(p.monthly_cost_cents for p in best),
            sum(p.daily_demo_units for p in best),
            exclusions,
        )
