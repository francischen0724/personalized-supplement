from dataclasses import dataclass

from app.domain.assessment import DecisionPreview, RuleResult
from app.domain.config import RuleSet
from app.domain.expressions import AllOf, Expression, Predicate
from app.domain.profile import ProfileState


@dataclass(frozen=True)
class Evaluation:
    truth: bool | None
    missing: frozenset[str] = frozenset()
    evidence: frozenset[str] = frozenset()


def evaluate(expression: Expression, profile: ProfileState) -> Evaluation:
    if isinstance(expression, Predicate):
        state = profile.get(expression.field)
        if state.status != "known" or not state.confirmed:
            return Evaluation(None, frozenset({expression.field}))
        value, operand = state.value, expression.value
        op = expression.operator
        if op == "eq":
            truth = value == operand
        elif op == "in":
            truth = value in operand
        elif op == "contains_any":
            truth = bool(set(value) & set(operand))
        elif op == "empty":
            truth = len(value) == 0
        elif op == "not_empty":
            truth = len(value) > 0
        elif op == "lt":
            truth = value < operand
        else:  # gte; configuration is validated at startup
            truth = value >= operand
        return Evaluation(truth, evidence=frozenset(state.evidence_ids))
    children = [evaluate(clause, profile) for clause in expression.clauses]
    decisive = False if isinstance(expression, AllOf) else True
    # A decisive sibling suppresses irrelevant missing fields, independent of clause order.
    for child in children:
        if child.truth is decisive:
            return Evaluation(decisive, evidence=child.evidence)
    evidence = frozenset().union(*(child.evidence for child in children))
    missing = frozenset().union(*(child.missing for child in children))
    return Evaluation(None if missing else not decisive, missing, evidence)


def preview(profile: ProfileState, ruleset: RuleSet) -> DecisionPreview:
    results = []
    for rule in ruleset.rules:
        applicability = evaluate(rule.applies_if, profile)
        if applicability.truth is not True:
            result = applicability
        else:
            condition = evaluate(rule.when, profile)
            result = Evaluation(
                condition.truth, condition.missing, applicability.evidence | condition.evidence
            )
        status = {True: "TRIGGERED", False: "NOT_TRIGGERED", None: "UNRESOLVED"}[result.truth]
        results.append(
            RuleResult(
                rule_id=rule.id,
                status=status,
                missing_fields=sorted(result.missing),
                evidence_ids=sorted(result.evidence),
            )
        )
    return DecisionPreview(
        profile_version=profile.version, ruleset_version=ruleset.version, rule_results=results
    )
