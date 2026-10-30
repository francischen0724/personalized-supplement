"""Load and cross-validate V0 configuration without generating recommendations."""

from __future__ import annotations

import hashlib
import json
import math
from collections import Counter
from pathlib import Path

from pydantic import JsonValue

from app.domain.assessment import ConfigSnapshot
from app.domain.config import (
    FieldRegistry,
    FieldSpec,
    OptimizerConfig,
    PlanConfiguration,
    ProductCatalog,
    QuestionBank,
    RuleSet,
    SafetyPolicy,
)
from app.domain.expressions import Expression, dependencies, predicates
from app.domain.profile import ProfileEvidence, ProfileState
from app.domain.scenarios import MockFixtureSet, ScenarioSuite

DATA_DIR = Path(__file__).resolve().parent / "data"


class ContractError(ValueError):
    """A configuration reference or domain constraint is inconsistent."""


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ContractError(message)


def index_unique(items, label: str) -> dict:
    counts = Counter(item.id for item in items)
    duplicates = sorted(key for key, count in counts.items() if count > 1)
    require(not duplicates, f"{label}: duplicate IDs {duplicates}")
    return {item.id: item for item in items}


def validate_value(spec: FieldSpec, value: JsonValue) -> None:
    prefix = f"field {spec.id}"
    kind = spec.value_type
    if kind in {"integer", "number"}:
        numeric = type(value) is int if kind == "integer" else type(value) in {int, float}
        require(numeric, f"{prefix}: expected {kind}; strings and booleans are not numbers")
        require(math.isfinite(value), f"{prefix}: value must be finite")
        require(spec.minimum is None or value >= spec.minimum, f"{prefix}: below minimum")
        require(spec.maximum is None or value <= spec.maximum, f"{prefix}: above maximum")
    elif kind == "boolean":
        require(type(value) is bool, f"{prefix}: expected boolean")
    elif kind == "enum":
        require(isinstance(value, str) and value in spec.options, f"{prefix}: invalid option")
    else:
        require(isinstance(value, list), f"{prefix}: expected list")
        require(all(isinstance(v, str) and v.strip() for v in value), f"{prefix}: invalid item")
        require(len(value) == len(set(value)), f"{prefix}: duplicate items")
        require(len(value) >= spec.min_items, f"{prefix}: too few items")
        require(spec.max_items is None or len(value) <= spec.max_items, f"{prefix}: too many items")
        if kind == "enum_list":
            require(all(v in spec.options for v in value), f"{prefix}: invalid option")


def validate_expression(expression: Expression, fields: dict[str, FieldSpec]) -> None:
    for predicate in predicates(expression):
        require(predicate.field in fields, f"unknown field: {predicate.field}")
        spec = fields[predicate.field]
        op = predicate.operator
        if op in {"empty", "not_empty", "contains_any"}:
            require(spec.value_type.endswith("_list"), f"{spec.id}: {op} requires a list field")
            if op == "contains_any":
                for value in predicate.value:
                    validate_value(spec.model_copy(update={"min_items": 0}), [value])
        elif op in {"lt", "gte"}:
            require(spec.value_type in {"integer", "number"}, f"{spec.id}: {op} requires a number")
            validate_value(spec, predicate.value)
        elif op == "in":
            require(not spec.value_type.endswith("_list"), f"{spec.id}: use contains_any for lists")
            for value in predicate.value:
                validate_value(spec, value)
        else:
            validate_value(spec, predicate.value)


def validate_profile(
    profile: ProfileState,
    fields: dict[str, FieldSpec],
    evidence: dict[str, ProfileEvidence],
) -> None:
    for field_id, state in profile.fields.items():
        require(field_id in fields, f"unknown profile field: {field_id}")
        spec = fields[field_id]
        if state.status == "known":
            validate_value(spec, state.value)
        if spec.safety_critical:
            require(state.source != "derived", f"{field_id}: safety information cannot be inferred")
        for evidence_id in state.evidence_ids:
            require(evidence_id in evidence, f"{field_id}: missing evidence {evidence_id}")
            item = evidence[evidence_id]
            require(field_id in item.field_ids, f"{field_id}: evidence does not cover this field")
            require(state.updated_at >= item.recorded_at, f"{field_id}: update predates evidence")
    selected, primary = profile.get("selected_goals"), profile.get("primary_goal")
    if selected.status == primary.status == "known":
        require(primary.value in selected.value, "primary_goal must belong to selected_goals")


def check_question_cycles(graph: dict[str, set[str]]) -> None:
    visiting, visited = set(), set()

    def visit(node: str) -> None:
        require(node not in visiting, f"cyclic question eligibility dependency: {node}")
        if node in visited:
            return
        visiting.add(node)
        for neighbor in graph.get(node, set()):
            visit(neighbor)
        visiting.remove(node)
        visited.add(node)

    for node in graph:
        visit(node)


class ConfigBundle(PlanConfiguration):
    registry: FieldRegistry
    questions: QuestionBank
    safety: SafetyPolicy
    scenarios: ScenarioSuite
    mocks: MockFixtureSet

    def validate_references(self) -> None:
        fields = index_unique(self.registry.fields, "fields")
        questions = index_unique(self.questions.questions, "questions")
        rules = index_unique(self.ruleset.rules, "rules")
        outputs = index_unique(self.ruleset.outputs, "outputs")
        products = index_unique(self.catalog.products, "products")
        review_rules = index_unique(self.safety.review_rules, "safety review rules")
        scenarios = index_unique(self.scenarios.scenarios, "scenarios")
        index_unique(self.mocks.fixtures, "mock fixtures")
        question_fields = [q.feature_id for q in questions.values()]
        require(set(question_fields) == set(fields), "each field must have a canonical question")
        require(
            len(question_fields) == len(set(question_fields)), "duplicate canonical field question"
        )
        mandatory = self.safety.mandatory_fields
        require(len(mandatory) == len(set(mandatory)), "duplicate mandatory safety fields")
        require(
            set(mandatory) == {f.id for f in fields.values() if f.safety_critical},
            "mandatory safety fields must match the field registry",
        )

        expected_inputs = {
            "integer": "number",
            "number": "number",
            "boolean": "boolean",
            "enum": "single_choice",
            "enum_list": "multi_choice",
            "string_list": "string_list",
        }
        graph = {}
        for question in questions.values():
            spec = fields[question.feature_id]
            require(
                question.input_type == expected_inputs[spec.value_type],
                f"{question.id}: input type does not match field",
            )
            if spec.safety_critical:
                require(
                    question.ask_when is None, f"{question.id}: safety question cannot be gated"
                )
            if question.ask_when is not None:
                validate_expression(question.ask_when, fields)
            graph[question.feature_id] = dependencies(question.ask_when)
        check_question_cycles(graph)

        used_fields = set(mandatory) | {"selected_goals", "primary_goal"}
        for rule in rules.values():
            require(rule.output_id in outputs, f"{rule.id}: unknown output")
            is_candidate = outputs[rule.output_id].kind == "candidate"
            require(
                (rule.score is not None) == is_candidate,
                f"{rule.id}: only candidate rules have demo scores",
            )
            validate_expression(rule.applies_if, fields)
            validate_expression(rule.when, fields)
            used_fields |= rule.dependencies()
        require(
            {r.output_id for r in rules.values()} == set(outputs), "output without a source rule"
        )
        for rule in review_rules.values():
            validate_expression(rule.when, fields)
            refs = dependencies(rule.when)
            require(refs <= set(mandatory), f"{rule.id}: review rule uses non-safety information")
        require(
            used_fields == set(fields),
            f"fields without a decision purpose: {set(fields) - used_fields}",
        )

        require(
            "diet_type" in fields and "existing_supplements" in fields, "missing catalog inputs"
        )
        for product in products.values():
            for option in product.quantity_policy.options:
                for candidate_id in option.candidate_ids:
                    require(candidate_id in outputs, f"{product.id}: unknown candidate")
                    require(
                        outputs[candidate_id].kind == "candidate",
                        f"{product.id}: mapped to insight",
                    )
            require(
                set(product.suitable_diets) <= set(fields["diet_type"].options),
                f"{product.id}: unknown diet",
            )
            require(
                len(set(product.ingredient_tags)) == len(product.ingredient_tags),
                f"{product.id}: duplicate ingredient tags",
            )
        require(
            set(fields["existing_supplements"].options) == set(products) | {"other"},
            "existing supplement options must match demo catalog plus other",
        )
        candidate_ids = {key for key, value in outputs.items() if value.kind == "candidate"}
        require(
            {
                c
                for p in products.values()
                if p.active
                for o in p.quantity_policy.options
                for c in o.candidate_ids
            }
            == candidate_ids,
            "each candidate must have an active mapped product",
        )
        ingredient_definitions = {}
        for product in products.values():
            for ingredient in product.ingredients:
                definition = (ingredient.name, ingredient.unit)
                require(
                    ingredient_definitions.setdefault(ingredient.ingredient_id, definition)
                    == definition,
                    "ingredient IDs must have consistent names and units",
                )

        for scenario in scenarios.values():
            evidence = index_unique(scenario.evidence, f"{scenario.id} evidence")
            for item in evidence.values():
                require(set(item.field_ids) <= set(fields), f"{item.id}: unknown evidence field")
            previous = None
            for checkpoint in scenario.checkpoints:
                profile, expected = checkpoint.profile, checkpoint.expected
                validate_profile(profile, fields, evidence)
                if previous is not None:
                    require(
                        profile.version >= previous.version,
                        f"{scenario.id}: version went backwards",
                    )
                    if profile.fields != previous.fields:
                        require(
                            profile.version == previous.version + 1,
                            f"{scenario.id}: changed profile must advance exactly one version",
                        )
                    else:
                        require(
                            profile.version == previous.version,
                            f"{scenario.id}: unchanged profile must retain its version",
                        )
                previous = profile
                require(
                    set(expected.candidate_ids) <= candidate_ids,
                    f"{scenario.id}: unknown candidate",
                )
                require(
                    set(expected.insight_ids) <= set(outputs) - candidate_ids,
                    f"{scenario.id}: unknown insight",
                )
                require(
                    set(expected.must_not_ask) <= set(fields),
                    f"{scenario.id}: unknown skipped field",
                )
                require(
                    set(expected.review_reason_codes)
                    <= {r.reason_code for r in review_rules.values()},
                    f"{scenario.id}: unknown review reason",
                )
                action = expected.action
                if action.question_id:
                    require(
                        action.question_id in questions, f"{scenario.id}: unknown expected question"
                    )
                    require(
                        questions[action.question_id].feature_id == action.feature_id,
                        f"{scenario.id}: question/field mismatch",
                    )
                require(
                    set(action.related_rule_ids) <= set(rules) | set(review_rules),
                    f"{scenario.id}: unknown related rule",
                )
                if expected.status == "READY_FOR_DEMO":
                    require(
                        action.action == "GENERATE", f"{scenario.id}: ready action must generate"
                    )
                    for field_id in mandatory + ["selected_goals", "primary_goal"]:
                        state = profile.get(field_id)
                        require(
                            state.status == "known" and state.confirmed,
                            f"{scenario.id}: ready but {field_id} is unconfirmed or unknown",
                        )
                    require(
                        not expected.review_reason_codes,
                        f"{scenario.id}: ready with review reasons",
                    )
                elif expected.status in {"REVIEW_REQUIRED", "INCOMPLETE"}:
                    require(action.action == "STOP", f"{scenario.id}: terminal action must stop")
                else:
                    require(
                        action.action in {"CONFIRM", "ASK", "CLARIFY"},
                        f"{scenario.id}: invalid collection action",
                    )
                if expected.status == "REVIEW_REQUIRED":
                    require(
                        bool(expected.review_reason_codes), f"{scenario.id}: missing review reason"
                    )
                self._validate_expected_pack(checkpoint, products)

        texts = [fixture.text.strip() for fixture in self.mocks.fixtures]
        require(len(texts) == len(set(texts)), "duplicate mock utterances")
        for fixture in self.mocks.fixtures:
            proposal = fixture.proposal
            require(bool(proposal.fields), f"{fixture.id}: canonical mock must produce a proposal")
            for field_id, value in proposal.fields.items():
                require(field_id in fields, f"{fixture.id}: unknown proposal field")
                require(value.source == "free_text", f"{fixture.id}: mock source must be free_text")
                require(
                    value.evidence_ids == [proposal.evidence_id], f"{fixture.id}: wrong evidence"
                )
                if value.status == "known":
                    validate_value(fields[field_id], value.value)

    @staticmethod
    def _validate_expected_pack(checkpoint, products) -> None:
        ids = checkpoint.expected.selected_product_ids
        require(len(ids) == len(set(ids)), "expected pack has duplicate products")
        require(set(ids) <= set(products), "expected pack refers to unknown products")
        selected = [products[product_id] for product_id in ids]
        constraints = checkpoint.constraints
        require(len(ids) <= constraints.max_products, "expected pack exceeds product count")
        total_cost = sum(p.monthly_cost_cents for p in selected)
        total_units = sum(p.daily_demo_units for p in selected)
        require(
            constraints.monthly_budget_cents is None
            or total_cost <= constraints.monthly_budget_cents,
            "expected pack exceeds budget",
        )
        require(
            constraints.max_daily_demo_units is None
            or total_units <= constraints.max_daily_demo_units,
            "expected pack exceeds daily units",
        )
        candidate_ids = [p.candidate_id for p in selected]
        require(len(candidate_ids) == len(set(candidate_ids)), "expected pack repeats a candidate")
        require(
            set(candidate_ids) <= set(checkpoint.expected.candidate_ids),
            "expected pack has no candidate evidence",
        )
        tags = set()
        existing = checkpoint.profile.get("existing_supplements")
        if existing.status == "known":
            for product_id in existing.value:
                if product_id in products:
                    tags |= set(products[product_id].ingredient_tags)
        diet = checkpoint.profile.get("diet_type")
        for product in selected:
            require(product.active, "expected pack selects an inactive product")
            require(
                diet.status == "known" and diet.confirmed and diet.value in product.suitable_diets,
                "expected pack lacks a compatible confirmed diet",
            )
            require(not tags & set(product.ingredient_tags), "expected pack has ingredient overlap")
            tags |= set(product.ingredient_tags)


FILES = {
    "registry": ("fields.json", FieldRegistry),
    "questions": ("questions.json", QuestionBank),
    "ruleset": ("rules.json", RuleSet),
    "safety": ("safety.json", SafetyPolicy),
    "catalog": ("products.json", ProductCatalog),
    "optimizer": ("optimizer.json", OptimizerConfig),
    "scenarios": ("scenarios.json", ScenarioSuite),
    "mocks": ("mock_extractions.json", MockFixtureSet),
}


def load_bundle(data_dir: Path = DATA_DIR) -> ConfigBundle:
    configs = {
        key: model.model_validate_json((data_dir / filename).read_text(encoding="utf-8"))
        for key, (filename, model) in FILES.items()
    }
    bundle = ConfigBundle(**configs)
    bundle.validate_references()
    return bundle


def configuration_snapshots(bundle: ConfigBundle) -> list[ConfigSnapshot]:
    """Embed canonical parsed content, not just labels that can later be overwritten."""
    snapshots = []
    for key, (filename, _) in FILES.items():
        model = getattr(bundle, key)
        content = model.model_dump(mode="json")
        canonical = json.dumps(content, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        snapshots.append(
            ConfigSnapshot(
                filename=filename,
                version=model.version,
                sha256=hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
                content=content,
            )
        )
    return snapshots
