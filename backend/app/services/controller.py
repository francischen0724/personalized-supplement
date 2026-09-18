from app.contracts import ConfigBundle
from app.domain.assessment import AcquisitionDecision, AssessmentSnapshot, DecisionPreview
from app.domain.expressions import predicates
from app.domain.profile import ProfileState
from app.domain.runtime import SessionRecord
from app.services.rules import evaluate, preview


class SafetyService:
    def __init__(self, bundle: ConfigBundle):
        self.policy = bundle.safety

    def check(self, profile: ProfileState) -> tuple[list[str], list[str]]:
        missing = [
            f
            for f in self.policy.mandatory_fields
            if profile.get(f).status != "known" or not profile.get(f).confirmed
        ]
        reasons = [
            r.reason_code
            for r in self.policy.review_rules
            if evaluate(r.when, profile).truth is True
        ]
        return missing, reasons


class RuleAwareAcquisitionPolicy:
    version = "1.0.0"

    def __init__(self, bundle: ConfigBundle):
        self.bundle = bundle
        self.questions = {q.feature_id: q for q in bundle.questions.questions}
        self.rules = {r.id: r for r in bundle.ruleset.rules}

    def question(
        self, field_id: str, profile: ProfileState, reason: str, rule_ids: list[str] | None = None
    ) -> AcquisitionDecision:
        state = profile.get(field_id)
        clarify = state.status in {"ambiguous", "conflicted"} or (
            state.status == "unknown" and bool(state.evidence_ids)
        )
        if state.status == "conflicted":
            reason = "CONFLICTING_EVIDENCE"
        elif clarify:
            reason = "AMBIGUOUS_ANSWER"
        return AcquisitionDecision(
            action="CLARIFY" if clarify else "ASK",
            feature_id=field_id,
            question_id=self.questions[field_id].id,
            reason_code=reason,
            related_rule_ids=sorted(rule_ids or []),
        )

    def _eligible_targets(self, field_id: str, profile: ProfileState) -> set[str]:
        gate = self.questions[field_id].ask_when
        if gate is None:
            return {field_id}
        result = evaluate(gate, profile)
        if result.truth is True:
            return {field_id}
        if result.truth is False:
            return set()
        return set().union(*(self._eligible_targets(f, profile) for f in result.missing))

    def select(
        self, profile: ProfileState, decision_preview: DecisionPreview
    ) -> AcquisitionDecision:
        by_field: dict[str, set[str]] = {}
        for result in decision_preview.rule_results:
            rule = self.rules[result.rule_id]
            if result.status != "UNRESOLVED" or not rule.required_for_ready:
                continue
            for missing in result.missing_fields:
                for target in self._eligible_targets(missing, profile):
                    by_field.setdefault(target, set()).add(rule.id)
        if not by_field:
            return AcquisitionDecision(action="STOP", reason_code="NO_ELIGIBLE_QUESTION")

        primary = profile.get("primary_goal").value

        def rank(field_id):
            rules = [self.rules[r] for r in by_field[field_id]]
            primary_match = any(
                p.field == "selected_goals" and p.operator == "contains_any" and primary in p.value
                for rule in rules
                for p in predicates(rule.applies_if)
            )
            state = profile.get(field_id)
            unresolved_expression = state.status in {"conflicted", "ambiguous"}
            return (
                not unresolved_expression,
                not primary_match,
                -max(r.priority for r in rules),
                self.questions[field_id].burden != "low",
                self.questions[field_id].id,
            )

        chosen = min(by_field, key=rank)
        return self.question(
            chosen, profile, "UNRESOLVED_RECOMMENDATION_RULE", list(by_field[chosen])
        )


class AssessmentController:
    def __init__(self, bundle: ConfigBundle):
        self.bundle = bundle
        self.safety = SafetyService(bundle)
        self.policy = RuleAwareAcquisitionPolicy(bundle)
        self.required_rules = {r.id for r in bundle.ruleset.rules if r.required_for_ready}

    def decide(self, state: SessionRecord) -> AssessmentSnapshot:
        profile = state.profile
        missing, reasons = self.safety.check(profile)
        status = "COLLECTING"
        if state.stopped:
            status = "REVIEW_REQUIRED" if reasons else "INCOMPLETE"
            decision = AcquisitionDecision(
                action="STOP",
                reason_code="OUTSIDE_DEMO_SCOPE"
                if reasons
                else "USER_STOPPED_WITH_MISSING_INFORMATION",
            )
        elif state.pending is not None:
            decision = AcquisitionDecision(
                action="CONFIRM", reason_code="PENDING_PROFILE_CONFIRMATION"
            )
        elif state.input_review is not None:
            decision = AcquisitionDecision(
                action="CONFIRM",
                reason_code="LANGUAGE_INPUT_PROCESSING"
                if state.input_review.status == "processing"
                else "STRUCTURED_INPUT_REQUIRED",
            )
        elif reasons:
            status = "REVIEW_REQUIRED"
            decision = AcquisitionDecision(action="STOP", reason_code="OUTSIDE_DEMO_SCOPE")
        elif missing:
            decision = self.policy.question(missing[0], profile, "MISSING_SAFETY_FIELD")
        else:
            goal_missing = next(
                (
                    f
                    for f in ("selected_goals", "primary_goal")
                    if profile.get(f).status != "known" or not profile.get(f).confirmed
                ),
                None,
            )
            if goal_missing:
                decision = self.policy.question(goal_missing, profile, "MISSING_ASSESSMENT_GOAL")
            else:
                decision_preview = preview(profile, self.bundle.ruleset)
                unresolved = [
                    r
                    for r in decision_preview.rule_results
                    if r.rule_id in self.required_rules and r.status == "UNRESOLVED"
                ]
                if unresolved:
                    decision = self.policy.select(profile, decision_preview)
                else:
                    status = "READY_FOR_DEMO"
                    decision = AcquisitionDecision(
                        action="GENERATE", reason_code="DECISION_REQUIREMENTS_RESOLVED"
                    )
        if decision.action in {"ASK", "CLARIFY"}:
            if decision.feature_id in state.declined_fields:
                status = "INCOMPLETE"
                decision = AcquisitionDecision(action="STOP", reason_code="REQUIRED_FIELD_DECLINED")
            elif decision.action == "CLARIFY":
                limit = self.bundle.questions.max_clarifications_per_field
                # An already issued clarification remains valid until it is answered.
                active = state.active_question
                still_active = (
                    active is not None
                    and active.feature_id == decision.feature_id
                    and active.action == "CLARIFY"
                )
                if (
                    not still_active
                    and state.clarifications_asked.get(decision.feature_id, 0) >= limit
                ):
                    status = "INCOMPLETE"
                    decision = AcquisitionDecision(action="STOP", reason_code="CLARIFICATION_LIMIT")
        if decision.action == "STOP" and status == "COLLECTING":
            status = "INCOMPLETE"
        return AssessmentSnapshot(
            session_id=state.id,
            profile=profile,
            status=status,
            next_action=decision,
            unresolved_safety_fields=missing,
            review_reason_codes=reasons,
        )
