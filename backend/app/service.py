"""Application transactions. The HTTP layer only validates requests and delegates here."""

import hashlib
import json
import subprocess
from pathlib import Path

from pydantic import ValidationError

from app import __version__
from app.contracts import ConfigBundle, ContractError, configuration_snapshots
from app.domain.assessment import AssessmentEvent, LLMCallRef, RecommendationRun, RunManifest
from app.domain.profile import ProfileEvidence, ProfileValue, ProposedUpdate
from app.domain.runtime import (
    ActiveQuestion,
    AdvisorReply,
    AnswerRequest,
    Command,
    ConfirmRequest,
    ConflictRequest,
    DiscardInputRequest,
    GenerationResponse,
    IntakeStyleRequest,
    IntakeTopicRequest,
    OptimizeRequest,
    PendingProposal,
    PlanExport,
    ProfilePatch,
    ProposalConflict,
    ProposalRequest,
    RejectProposalRequest,
    RunView,
    SessionRecord,
    SessionView,
    WellnessAnswerRequest,
    WellnessDeclineRequest,
)
from app.repository import Repository, ServiceError, Work
from app.services.controller import AssessmentController
from app.services.optimizer import PackOptimizer, collect_candidates
from app.services.plans import build_plan
from app.services.profiles import ProfileService, identifier, now
from app.services.rules import preview
from app.services.wellness import (
    answer_label,
    effective_answers,
    eligible_questions,
    inconsistencies,
    intake_catalog,
    intake_state,
    profile_updates,
    schema_for,
    validate_answer,
    wellness_view,
)


def digest(value) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


class AssessmentService:
    def __init__(self, repository: Repository, bundle: ConfigBundle):
        self.repository, self.bundle = repository, bundle
        self.controller = AssessmentController(bundle)
        self.profiles = ProfileService(bundle)
        self.optimizer = PackOptimizer(bundle)
        self.questions = {q.id: q for q in bundle.questions.questions}
        self.fields = {f.id: f for f in bundle.registry.fields}
        self.snapshots = [
            s
            for s in configuration_snapshots(bundle)
            if s.filename not in {"scenarios.json", "mock_extractions.json"}
        ]
        self.fingerprint = digest({s.filename: s.sha256 for s in self.snapshots})
        backend = Path(__file__).resolve().parents[1]
        source_files = sorted((backend / "app").rglob("*.py")) + [
            backend / "pyproject.toml",
            backend / "uv.lock",
        ]
        hasher = hashlib.sha256()
        for path in source_files:
            hasher.update(path.relative_to(backend).as_posix().encode())
            hasher.update(path.read_bytes())
        self.source_hash = hasher.hexdigest()
        try:
            revision = subprocess.run(
                ["git", "rev-parse", "HEAD"], cwd=backend, capture_output=True, text=True, timeout=5
            )
            status = subprocess.run(
                ["git", "status", "--porcelain"],
                cwd=backend,
                capture_output=True,
                text=True,
                timeout=5,
            )
            self.code_revision = (
                revision.stdout.strip() if revision.returncode == 0 else "UNCOMMITTED"
            )
            self.dirty = (
                bool(status.stdout.strip()) or revision.returncode != 0 or status.returncode != 0
            )
        except (OSError, subprocess.TimeoutExpired):
            self.code_revision, self.dirty = "UNAVAILABLE", True

    @staticmethod
    def event(work, state, kind, **payload):
        work.event(
            AssessmentEvent(
                id=identifier(),
                session_id=state.id,
                recorded_at=now(),
                kind=kind,
                profile_version=state.profile.version,
                payload=payload,
            )
        )

    def view(self, state: SessionRecord) -> SessionView:
        pending = state.pending
        if pending:
            pending = pending.model_copy(
                update={"conflicts": self.proposal_conflicts(state.profile, pending.update.fields)}
            )
        return SessionView(
            assessment=state.assessment,
            constraints=state.constraints,
            active_question=state.active_question,
            pending_proposal=pending,
            current_run_id=state.current_run_id,
            configuration_changed=state.config_fingerprint != self.fingerprint,
            input_review=state.input_review,
            advisor_turns=state.advisor_turns,
            wellness=wellness_view(state),
            advisor_reply=state.advisor_reply
            if state.advisor_reply
            and state.advisor_reply.context_fingerprint == self.advisor_binding(state)
            else None,
        )

    @staticmethod
    def advisor_binding(state: SessionRecord) -> str:
        # A reply/proposal cannot outlive the facts, constraints or run it referred to.
        return digest(
            {
                "profile_version": state.profile.version,
                "wellness_revision": state.wellness_revision,
                "constraints": state.constraints.model_dump(mode="json"),
                "run_id": state.current_run_id,
                "pending": state.pending.id if state.pending else None,
                "input": state.input_review.call_id if state.input_review else None,
                "stopped": state.stopped,
                "config": state.config_fingerprint,
            }
        )

    def refresh(self, work: Work, state: SessionRecord):
        previous = state.assessment
        state.assessment = self.controller.decide(state)
        decision = state.assessment.next_action
        if decision.action in {"ASK", "CLARIFY"}:
            question = self.questions[decision.question_id]
            options = self.fields[question.feature_id].options
            if question.feature_id == "primary_goal":
                selected = state.profile.get("selected_goals").value or []
                options = {key: label for key, label in options.items() if key in selected}
            active = state.active_question
            if (
                active is None
                or active.question_id != question.id
                or active.action != decision.action
                or active.options != options
            ):
                count = state.clarifications_asked.get(question.feature_id, 0)
                text = question.canonical_question
                if decision.action == "CLARIFY":
                    text = question.clarification_templates[
                        min(count, len(question.clarification_templates) - 1)
                    ]
                    count += 1
                    state.clarifications_asked[question.feature_id] = count
                state.active_question = ActiveQuestion(
                    instance_id=identifier(),
                    question_id=question.id,
                    feature_id=question.feature_id,
                    action=decision.action,
                    text=text,
                    options=options,
                    help_text=question.help_text,
                    clarification_number=count if decision.action == "CLARIFY" else 0,
                )
                self.event(
                    work,
                    state,
                    "question_selected",
                    question=state.active_question.model_dump(mode="json"),
                    reason=decision.model_dump(mode="json"),
                )
        else:
            state.active_question = None
        if (
            previous is None
            or previous.status != state.assessment.status
            or previous.next_action != decision
        ):
            self.event(
                work,
                state,
                "state_changed",
                previous_status=previous.status if previous else None,
                status=state.assessment.status,
                next_action=decision.model_dump(mode="json"),
            )

    def create(self, request_id: str | None = None) -> dict:
        request_id = request_id or identifier()
        fingerprint = digest({"operation": "create", "request_id": request_id})
        with self.repository.transaction() as work:
            cached = work.cached("__create__", request_id, fingerprint)
            if cached is not None:
                return cached
            state = SessionRecord(
                id=identifier(),
                config_fingerprint=self.fingerprint,
                constraints=self.bundle.optimizer.default_constraints,
            )
            work.save(state)
            self.refresh(work, state)
            work.save(state)
            response = self.view(state).model_dump(mode="json")
            work.remember("__create__", request_id, fingerprint, response)
            return response

    def get(self, session_id: str) -> dict:
        with self.repository.transaction(write=False) as work:
            return self.view(work.load(session_id)).model_dump(mode="json")

    def _command(self, session_id: str, operation: str, command: Command, callback) -> dict:
        fingerprint = digest({"operation": operation, "request": command.model_dump(mode="json")})
        try:
            with self.repository.transaction() as work:
                state = work.load(session_id)
                cached = work.cached(session_id, command.request_id, fingerprint)
                if cached is not None:
                    return cached
                if state.config_fingerprint != self.fingerprint:
                    raise ServiceError(
                        409, "CONFIGURATION_CHANGED", "配置已变化，请创建新评估；旧记录仍可读取。"
                    )
                if command.base_profile_version != state.profile.version:
                    raise ServiceError(409, "STALE_PROFILE_VERSION", "画像已更新，请刷新后再提交。")
                old_version, old_run = state.profile.version, state.current_run_id
                outcome = callback(work, state)
                if state.profile.version != old_version:
                    self.event(
                        work,
                        state,
                        "profile_updated",
                        from_version=old_version,
                        to_version=state.profile.version,
                        operation=operation,
                    )
                if old_run and (state.profile.version != old_version or state.pending is not None):
                    state.current_run_id = None
                    self.event(
                        work,
                        state,
                        "recommendation_invalidated",
                        run_id=old_run,
                        reason="PROFILE_CHANGED"
                        if state.profile.version != old_version
                        else "PENDING_CONFIRMATION",
                    )
                self.refresh(work, state)
                work.save(state)
                view = self.view(state)
                if isinstance(outcome, RecommendationRun):
                    response = GenerationResponse(session=view, run=outcome).model_dump(mode="json")
                elif isinstance(outcome, dict):
                    response = {**outcome, "session": view.model_dump(mode="json")}
                else:
                    response = view.model_dump(mode="json")
                work.remember(session_id, command.request_id, fingerprint, response)
                return response
        except ContractError as error:
            raise ServiceError(422, "INVALID_PROFILE_DATA", str(error)) from error

    def answer_wellness(self, session_id: str, command: WellnessAnswerRequest) -> dict:
        def execute(work, state):
            if (
                state.pending
                or state.input_review
                or (state.advisor_reply and state.advisor_reply.kind == "budget")
            ):
                raise ServiceError(409, "INPUT_PENDING", "请先处理正在确认或理解的资料。")
            if command.base_wellness_revision != state.wellness_revision:
                raise ServiceError(409, "STALE_WELLNESS_VERSION", "问卷已更新，请同步后再提交。")
            schema = schema_for(state)
            if command.schema_version != schema["version"]:
                raise ServiceError(409, "WELLNESS_SCHEMA_CHANGED", "题库已变化，请同步进度。")
            question = next(
                (q for q in eligible_questions(state) if q["id"] == command.question_id), None
            )
            if question is None:
                raise ServiceError(422, "QUESTION_NOT_APPLICABLE", "此题不属于当前所选目标。")
            validate_answer(question, command.value)
            reply = self.view(state).advisor_reply
            if (
                reply
                and reply.proposed_wellness_value is not None
                and reply.wellness_question_id != question["id"]
            ):
                raise ServiceError(409, "INPUT_PENDING", "请先处理这次回答的差异。")
            # Same rules as the Advisor chat: two answers that cannot both be true are not
            # saved together; the saved one stays until the user changes it.
            saved = effective_answers(state)
            for _, sides in inconsistencies(state, saved, {question["id"]: command.value}):
                qid, value = next((q, v) for q, v, is_new in sides if not is_new)
                other = next(q for q in eligible_questions(state) if q["id"] == qid)
                raise ServiceError(
                    422,
                    "ANSWER_CONTRADICTS",
                    f"这和之前记录的「{other.get('short') or other['text']}："
                    f"{answer_label(other, value)}」对不上。如果之前选错了，请先修改那一项。",
                )
            self.apply_wellness_answer(work, state, question, command.value, command.request_id)
            if question["id"] == "sex":
                self.pregnancy_follows_sex(work, state, command.request_id)

        return self._command(session_id, "wellness_answer", command, execute)

    def decline_wellness(self, session_id: str, command: WellnessDeclineRequest) -> dict:
        """The standard questionnaire's "不想回答", with the same rule as the Advisor chat.

        Optional questions are skipped (an earlier answer is taken back); key questions the
        first pack needs can be changed but never skipped.
        """

        def execute(work, state):
            if state.pending or state.input_review:
                raise ServiceError(409, "INPUT_PENDING", "请先处理正在确认或理解的资料。")
            if command.base_wellness_revision != state.wellness_revision:
                raise ServiceError(409, "STALE_WELLNESS_VERSION", "问卷已更新，请同步后再提交。")
            if command.schema_version != schema_for(state)["version"]:
                raise ServiceError(409, "WELLNESS_SCHEMA_CHANGED", "题库已变化，请同步进度。")
            question = next(
                (q for q in eligible_questions(state) if q["id"] == command.question_id), None
            )
            if question is None:
                raise ServiceError(422, "QUESTION_NOT_APPLICABLE", "此题不属于当前所选目标。")
            primary = {q["id"] for q in intake_catalog(state) if q["primary"]}
            answered = question["id"] in effective_answers(state)
            if question["id"] in primary or (answered and question.get("core")):
                raise ServiceError(
                    422, "CORE_REQUIRED", "这是生成营养包需要的核心信息，可以修改，但不能跳过。"
                )
            if answered:
                self.remove_wellness_answer(work, state, question, command.request_id)
                return
            if question["id"] not in state.wellness_declined:
                state.wellness_declined.append(question["id"])
                state.wellness_revision += 1
                self.event(
                    work,
                    state,
                    "wellness_question_declined",
                    question_id=question["id"],
                    revision=state.wellness_revision,
                    request_id=command.request_id,
                )

        return self._command(session_id, "wellness_decline", command, execute)

    def pregnancy_follows_sex(self, work, state, request_id, raw_text=None):
        """Keep pregnancy / lactation consistent with the saved sex.

        A man with no pregnancy answer gets "不适用" (the option exists for this). When
        someone recorded as a man is now recorded otherwise, a saved "不适用" is no longer
        known to be true: it goes back to unknown and is asked again. Returns
        ("filled" | "reset", question) or None.
        """
        question = next(
            (q for q in eligible_questions(state) if q["id"] == "pregnancy_lactation_status"),
            None,
        )
        if question is None:
            return None
        answers = effective_answers(state)
        sex, status = answers.get("sex"), answers.get("pregnancy_lactation_status")
        if sex == "0" and status is None:
            self.apply_wellness_answer(
                work,
                state,
                question,
                "not_applicable",
                request_id,
                source="free_text" if raw_text else "questionnaire",
                raw_text=raw_text,
            )
            return ("filled", question)
        if sex in {"1", "2"} and status == "not_applicable":
            before = state.wellness_answers.pop(question["id"], None)
            state.wellness_revision += 1
            if question.get("core"):
                self.profiles.commit(
                    state,
                    work,
                    {},
                    source="free_text" if raw_text else "questionnaire",
                    unresolved={question["core"]: "unknown"},
                    raw_text=raw_text or "性别不再是男性，孕期 / 哺乳期需要重新确认。",
                )
            self.event(
                work,
                state,
                "wellness_answer_removed",
                question_id=question["id"],
                before=before or status,
                reason="sex_changed",
                revision=state.wellness_revision,
                request_id=request_id,
            )
            return ("reset", question)
        return None

    def select_intake_topic(self, session_id: str, command: IntakeTopicRequest) -> dict:
        """Pick (or close) an optional topic once the primary questions are answered."""

        def execute(work, state):
            if state.pending or state.input_review:
                raise ServiceError(409, "INPUT_PENDING", "请先处理正在确认或理解的资料。")
            reply = self.view(state).advisor_reply
            if reply and reply.proposed_wellness_value is not None:
                raise ServiceError(409, "INPUT_PENDING", "请先处理这次回答的差异。")
            refine = (intake_state(state) or {}).get("refine")
            if refine is None:
                raise ServiceError(409, "INTAKE_NOT_READY", "首要信息还没有齐。")
            if command.topic is not None and command.topic not in {
                t["id"] for t in refine["topics"]
            }:
                raise ServiceError(422, "UNKNOWN_TOPIC", "没有这个话题。")
            if state.intake_refine != command.topic:
                state.intake_refine = command.topic
                self.event(work, state, "intake_topic_selected", topic=command.topic)
            topic = next((t for t in refine["topics"] if t["id"] == command.topic), None)
            if topic is None:
                state.advisor_reply = None
                return
            batch = (intake_state(state) or {}).get("batch")
            asks = "；".join(q["text"] for q in (batch or {}).get("questions", []))
            state.advisor_reply = AdvisorReply(
                id=identifier(),
                kind="profile",
                message=f"{topic['prompt']}{asks}" if asks else topic["prompt"],
                context_fingerprint=self.advisor_binding(state),
                run_id=state.current_run_id,
                can_stream=topic["kind"] != "advisor",
                intake_outcome={"topic_started": topic["label"]},
            )

        return self._command(session_id, "intake_topic", command, execute)

    def select_intake_style(self, session_id: str, command: IntakeStyleRequest) -> dict:
        """Pick how much is asked per round and how long replies are; nothing else changes."""

        def execute(work, state):
            styles = (schema_for(state).get("intake") or {}).get("styles") or {}
            if command.style not in styles:
                raise ServiceError(422, "UNKNOWN_STYLE", "没有这种回复方式。")
            if state.intake_style != command.style:
                state.intake_style = command.style
                self.event(work, state, "intake_style_selected", style=command.style)

        return self._command(session_id, "intake_style", command, execute)

    def remove_wellness_answer(self, work, state, question, request_id):
        """Take back an optional answer the user no longer wants to give.

        Core questions are never removed (they can only be changed). Answers that feed a
        derived safety field (e.g. a self-reported condition) recompute that field.
        """
        if question["id"] not in state.wellness_answers or question.get("core"):
            return False
        before = state.wellness_answers.pop(question["id"])
        if question["id"] not in state.wellness_declined:
            state.wellness_declined.append(question["id"])
        state.wellness_revision += 1
        updates = profile_updates(state, question, None)
        updates = {k: v for k, v in updates.items() if k != question.get("core")}
        if updates:
            self.profiles.commit(
                state,
                work,
                updates,
                source="user_edit",
                raw_text=json.dumps(
                    {"removed_question": question["text"], "mapped_values": updates},
                    ensure_ascii=False,
                ),
            )
        self.event(
            work,
            state,
            "wellness_answer_removed",
            question_id=question["id"],
            before=before,
            revision=state.wellness_revision,
            request_id=request_id,
        )
        return True

    def apply_wellness_answer(
        self, work, state, question, value, request_id, *, source="questionnaire", raw_text=None
    ):
        """Shared transactional write after question, value and revision validation."""
        schema = schema_for(state)
        state.wellness_schema = schema
        before = state.wellness_answers.get(question["id"])
        state.wellness_answers[question["id"]] = value
        state.wellness_unclear.pop(question["id"], None)
        state.wellness_ignored.pop(question["id"], None)
        if question["id"] in state.intake_asked_about:
            state.intake_asked_about.remove(question["id"])
        state.wellness_revision += 1
        updates = profile_updates(state, question, value)
        if updates:
            self.profiles.commit(
                state,
                work,
                updates,
                source=source,
                raw_text=raw_text
                or json.dumps(
                    {"question": question["text"], "answer": value, "mapped_values": updates},
                    ensure_ascii=False,
                ),
            )
        self.event(
            work,
            state,
            "wellness_answered",
            question_id=question["id"],
            question=question,
            before=before,
            answer=value,
            revision=state.wellness_revision,
            schema_version=schema["version"],
            mapped_fields=updates,
            request_id=request_id,
            source=source,
            raw_text=raw_text,
        )
        state.advisor_reply = None

    def confirm_label(self, session_id, command):
        from app.domain.profile import ConfirmedLabel
        from app.language.label_scan import ingredient_ids

        def execute(work, state):
            if state.input_review or state.pending:
                raise ServiceError(409, "INPUT_PENDING", "请先处理当前待确认的输入。")
            field = state.profile.get("existing_supplements")
            if field.status in {"ambiguous", "conflicted"}:
                raise ServiceError(409, "SUPPLEMENTS_UNKNOWN", "请先确认已有补剂情况。")
            names = list(dict.fromkeys(n.strip() for n in command.ingredients))
            if any(not n or len(n) > 60 for n in names) or not command.name.strip():
                raise ServiceError(422, "INVALID_LABEL", "请核对品名和成分。")
            label = ConfirmedLabel(
                name=command.name.strip(),
                ingredients=names,
                ingredient_ids=sorted({i for n in names for i in ingredient_ids(n)}),
            )
            labels = list(field.labels)
            if label in labels:
                return
            labels.append(label)
            if len(labels) > 64:
                raise ServiceError(422, "LABEL_LIMIT", "已达标签数量上限。")
            unknown = [] if label.ingredient_ids else ["other"]
            self.profiles.commit(
                state,
                work,
                {"existing_supplements": list(dict.fromkeys([*(field.value or []), *unknown]))},
                confirmed_labels=labels,
                raw_text=label.model_dump_json(),
            )
            self.event(
                work,
                state,
                "profile_confirmed",
                fields=["existing_supplements"],
                change_kind="correction",
            )

        return self._command(session_id, "confirm_label", command, execute)

    def patch(self, session_id: str, command: ProfilePatch) -> dict:
        def execute(work, state):
            if command.resolve_input_id is not None:
                review = state.input_review
                if review is None or review.call_id != command.resolve_input_id:
                    raise ServiceError(409, "INPUT_NOT_CURRENT", "该自由描述已处理或被替换。")
                if review.status != "fallback":
                    raise ServiceError(
                        409, "EXTRACTION_IN_PROGRESS", "提取仍在进行，可取消后手动填写。"
                    )
                self.event(
                    work,
                    state,
                    "input_discarded",
                    call_id=review.call_id,
                    reason="REPLACED_BY_EXPLICIT_STRUCTURED_INPUT",
                )
                state.input_review = None
            if state.pending:
                self.event(
                    work,
                    state,
                    "proposal_rejected",
                    proposal_id=state.pending.id,
                    reason="REPLACED_BY_USER_EDIT",
                )
                state.pending = None
            self.profiles.commit(
                state,
                work,
                command.updates,
                kind=command.kind,
                source="questionnaire" if command.kind == "initial" else "user_edit",
            )
            self.event(
                work,
                state,
                "profile_confirmed",
                fields=sorted(command.updates),
                change_kind=command.kind,
            )

        return self._command(session_id, "patch", command, execute)

    def answer(self, session_id: str, command: AnswerRequest) -> dict:
        def execute(work, state):
            question = state.active_question
            if (
                question is None
                or question.instance_id != command.question_instance_id
                or question.question_id != command.question_id
            ):
                raise ServiceError(409, "STALE_QUESTION_INSTANCE", "该问题已回答或已被新问题替换。")
            if state.assessment.status != "COLLECTING" or state.pending:
                raise ServiceError(409, "ANSWER_NOT_EXPECTED", "当前状态不接受问题答案。")
            field_id = question.feature_id
            self.event(
                work,
                state,
                "answer_received",
                question_instance_id=question.instance_id,
                feature_id=field_id,
                action=command.action,
            )
            if command.action == "answer":
                self.profiles.commit(
                    state,
                    work,
                    {field_id: command.value},
                    source="questionnaire",
                    kind="initial"
                    if state.profile.get(field_id).status == "unknown"
                    else "correction",
                )
            else:
                self.profiles.commit(
                    state,
                    work,
                    {},
                    source="questionnaire",
                    unresolved={field_id: "unknown"},
                    raw_text="用户选择不知道。"
                    if command.action == "unknown"
                    else "用户选择不回答。",
                )
                if command.action == "decline":
                    state.declined_fields.append(field_id)

        return self._command(session_id, "answer", command, execute)

    def stop(self, session_id: str, command: Command) -> dict:
        def execute(work, state):
            # Stopping never upgrades incomplete information or removes review requirements.
            if self.controller.decide(state).status != "READY_FOR_DEMO":
                state.stopped = True
            self.event(work, state, "assessment_stopped")

        return self._command(session_id, "stop", command, execute)

    def resume(self, session_id: str, command: Command) -> dict:
        def execute(work, state):
            if state.assessment.status != "INCOMPLETE":
                raise ServiceError(409, "NOT_INCOMPLETE", "只有未完成的评估需要继续。")
            state.stopped = False
            state.declined_fields = []
            state.clarifications_asked = {}

        return self._command(session_id, "resume", command, execute)

    def conflict(self, session_id: str, command: ConflictRequest) -> dict:
        """Internal semantic-layer hook, also used by deterministic scenario replay."""

        def execute(work, state):
            if state.pending:
                raise ServiceError(409, "PENDING_PROPOSAL", "请先处理待确认的信息。")
            self.profiles.record_conflict(state, work, command.feature_id, command.raw_text)

        return self._command(session_id, "conflict", command, execute)

    @staticmethod
    def proposal_conflicts(profile, fields):
        conflicts = {}
        for key, proposed in fields.items():
            previous = profile.get(key)
            left, right = previous.value, proposed.value
            equal = (
                set(left) == set(right)
                if isinstance(left, list) and isinstance(right, list)
                else left == right
            )
            if (
                previous.status == "known"
                and previous.confirmed
                and (proposed.status != "known" or not equal)
            ):
                conflicts[key] = ProposalConflict(previous=previous, proposed=proposed)
        return conflicts

    def stage_proposal(self, work, state, fields, raw_text, quotes=None):
        """Shared server-owned proposal construction for both offline and provider input."""
        stamp, evidence_id = now(), identifier()
        work.add_evidence(
            state.id,
            ProfileEvidence(
                id=evidence_id,
                source="free_text",
                raw_text=raw_text,
                field_ids=sorted(fields),
                recorded_at=stamp,
            ),
        )
        normalized = {
            key: ProfileValue(
                value=value.value,
                status=value.status,
                source="free_text",
                confirmed=False,
                evidence_ids=[evidence_id],
                updated_at=stamp,
            )
            for key, value in fields.items()
        }
        conflicts = self.proposal_conflicts(state.profile, normalized)
        state.pending = PendingProposal(
            id=identifier(),
            update=ProposedUpdate(
                base_profile_version=state.profile.version,
                evidence_id=evidence_id,
                fields=normalized,
            ),
            conflicts=conflicts,
            quotes=quotes or {},
        )
        self.event(
            work,
            state,
            "proposal_created",
            proposal_id=state.pending.id,
            field_ids=sorted(normalized),
            conflicting_fields=sorted(conflicts),
        )
        return state.pending

    def ingest_proposal(self, session_id: str, command: ProposalRequest) -> dict:
        """Offline provider contract boundary; never calls an external model."""

        def execute(work, state):
            if state.pending or state.input_review:
                raise ServiceError(409, "PENDING_PROPOSAL", "已有待确认的提取结果。")
            call_id = identifier()
            try:
                proposal = ProposedUpdate.model_validate_json(command.payload)
                if proposal.base_profile_version != state.profile.version:
                    raise ServiceError(409, "STALE_PROPOSAL", "提取结果属于旧画像版本。")
                for field_id, value in proposal.fields.items():
                    if field_id not in self.fields:
                        raise ContractError(f"unknown proposal field: {field_id}")
                    if value.status == "known":
                        self.profiles.check_values({field_id: value.value})
            except (ValidationError, ContractError, ValueError) as error:
                state.llm_calls.append(
                    LLMCallRef(
                        call_id=call_id,
                        provider="offline_fixture",
                        prompt_version="stage2-contract",
                        base_profile_version=state.profile.version,
                        outcome="invalid_output",
                    )
                )
                self.event(
                    work,
                    state,
                    "proposal_rejected",
                    reason="INVALID_OUTPUT",
                    error_type=type(error).__name__,
                )
                return {"accepted": False, "reason_code": "INVALID_OUTPUT"}
            if not proposal.fields:
                self.event(work, state, "proposal_rejected", reason="EMPTY_PROPOSAL")
                return {"accepted": False, "reason_code": "EMPTY_PROPOSAL"}
            self.stage_proposal(work, state, proposal.fields, command.raw_text)
            state.llm_calls.append(
                LLMCallRef(
                    call_id=call_id,
                    provider="offline_fixture",
                    prompt_version="stage2-contract",
                    base_profile_version=state.profile.version,
                    outcome="proposed",
                )
            )
            return {"accepted": True, "proposal_id": state.pending.id}

        return self._command(session_id, "proposal", command, execute)

    def confirm(self, session_id: str, command: ConfirmRequest) -> dict:
        def execute(work, state):
            pending = state.pending
            if pending is None or pending.id != command.proposal_id:
                raise ServiceError(409, "PROPOSAL_NOT_CURRENT", "未找到当前待确认结果。")
            if pending.update.base_profile_version != state.profile.version:
                raise ServiceError(409, "STALE_PROPOSAL", "请重新提取当前信息。")
            # Recompute from facts: older persisted proposals may predate conflict metadata.
            pending = pending.model_copy(
                update={"conflicts": self.proposal_conflicts(state.profile, pending.update.fields)}
            )
            if not set(command.edits) <= set(pending.update.fields):
                raise ContractError("confirmation edits must belong to the proposal")
            if not set(command.resolutions) <= set(pending.conflicts):
                raise ContractError("resolutions must refer to conflicting fields")
            if set(command.resolutions) & set(command.edits):
                raise ContractError("choose a resolution or an edited value, not both")
            unresolved_conflicts = (
                set(pending.conflicts) - set(command.edits) - set(command.resolutions)
            )
            if unresolved_conflicts:
                raise ServiceError(
                    409, "CONFLICT_RESOLUTION_REQUIRED", "请明确处理与旧画像不同的字段。"
                )
            values, unresolved = {}, {}
            for key, field in pending.update.fields.items():
                if command.resolutions.get(key) == "keep_existing":
                    continue
                if key in command.edits:
                    values[key] = command.edits[key]
                elif field.status == "known":
                    values[key] = field.value
                else:
                    unresolved[key] = field.status
            if values or unresolved:
                self.profiles.commit(
                    state,
                    work,
                    values,
                    unresolved=unresolved,
                    source="user_edit",
                    kind=command.kind,
                    original_evidence_ids=[pending.update.evidence_id],
                )
            state.pending = None
            self.event(
                work,
                state,
                "profile_confirmed",
                proposal_id=pending.id,
                fields=sorted(pending.update.fields),
                resolutions=command.resolutions,
                change_kind=command.kind,
            )

        return self._command(session_id, "confirm", command, execute)

    def reject_proposal(self, session_id: str, command: RejectProposalRequest) -> dict:
        def execute(work, state):
            if state.pending is None or state.pending.id != command.proposal_id:
                raise ServiceError(409, "PROPOSAL_NOT_CURRENT", "未找到当前待确认结果。")
            self.event(
                work,
                state,
                "proposal_rejected",
                proposal_id=state.pending.id,
                reason="USER_REJECTED",
            )
            state.pending = None

        return self._command(session_id, "reject_proposal", command, execute)

    def discard_input(self, session_id: str, command: DiscardInputRequest) -> dict:
        def execute(work, state):
            review = state.input_review
            if review is None or review.call_id != command.call_id:
                raise ServiceError(409, "INPUT_NOT_CURRENT", "该自由描述已处理或被替换。")
            if review.base_profile_version == state.profile.version:
                state.active_question = review.previous_question
            state.input_review = None
            self.event(
                work, state, "input_discarded", call_id=command.call_id, reason="USER_DISCARDED"
            )

        return self._command(session_id, "discard_input", command, execute)

    def _generate(self, work: Work, state: SessionRecord) -> RecommendationRun:
        reply = self.view(state).advisor_reply
        if reply and reply.proposed_wellness_value is not None:
            raise ServiceError(409, "INPUT_PENDING", "请先处理待确认的问卷回答。")
        assessment = self.controller.decide(state)
        if assessment.status != "READY_FOR_DEMO":
            raise ServiceError(
                409, "ASSESSMENT_NOT_READY", f"当前状态为 {assessment.status}，不能生成方案。"
            )
        decision_preview = preview(state.profile, self.bundle.ruleset)
        candidates, insights = collect_candidates(decision_preview, self.bundle)
        pack = self.optimizer.optimize(state.profile, candidates, state.constraints)
        selected_outputs = {c.candidate_id for c in candidates} | set(insights)
        run = RecommendationRun(
            id=identifier(),
            session_id=state.id,
            created_at=now(),
            profile_snapshot=state.profile,
            constraints=state.constraints,
            manifest=RunManifest(
                code_revision=self.code_revision,
                dirty_worktree=self.dirty,
                source_sha256=self.source_hash,
                application_version=__version__,
                acquisition_policy_version=self.controller.policy.version,
                config_snapshots=self.snapshots,
                llm_calls=state.llm_calls,
            ),
            candidates=candidates,
            selected_product_ids=pack.selected,
            exclusions=pack.exclusions,
            rule_results=decision_preview.rule_results,
            insight_ids=insights,
            explanations={
                o.id: o.explanation_template
                for o in self.bundle.ruleset.outputs
                if o.id in selected_outputs
            },
            total_monthly_cost_cents=pack.cost,
            total_daily_demo_units=pack.units,
            daily_plan=build_plan(self.bundle, pack, candidates),
        )
        work.add_run(run)
        state.current_run_id = run.id
        state.intake_pack_built = True
        self.event(
            work,
            state,
            "recommendation_generated",
            run_id=run.id,
            selected_product_ids=pack.selected,
            config_fingerprint=self.fingerprint,
        )
        return run

    def generate(self, session_id: str, command: Command) -> dict:
        return self._command(session_id, "generate", command, self._generate)

    def optimize(self, session_id: str, command: OptimizeRequest) -> dict:
        def execute(work, state):
            state.constraints = command.constraints
            self.event(
                work,
                state,
                "constraints_changed",
                constraints=command.constraints.model_dump(mode="json"),
            )
            return self._generate(work, state)

        return self._command(session_id, "optimize", command, execute)

    def runs(self, session_id: str) -> list[dict]:
        with self.repository.transaction(write=False) as work:
            state = work.load(session_id)
            views = []
            for run in work.runs(session_id):
                stale = []
                if run.profile_snapshot.version != state.profile.version:
                    stale.append("PROFILE_CHANGED")
                if run.constraints != state.constraints:
                    stale.append("CONSTRAINTS_CHANGED")
                if (
                    state.pending is not None
                    or state.input_review is not None
                    or state.assessment.status != "READY_FOR_DEMO"
                ):
                    stale.append("ASSESSMENT_NOT_READY")
                if state.config_fingerprint != self.fingerprint:
                    stale.append("CONFIGURATION_CHANGED")
                if run.id != state.current_run_id:
                    stale.append("SUPERSEDED")
                views.append(
                    RunView(run=run, is_current=not stale, stale_reasons=stale).model_dump(
                        mode="json"
                    )
                )
            return views

    def export_plan(self, session_id: str, run_id: str) -> PlanExport:
        view = next((v for v in self.runs(session_id) if v["run"]["id"] == run_id), None)
        if view is None:
            raise ServiceError(404, "RUN_NOT_FOUND", "未找到该会话的方案。")
        if view["run"]["daily_plan"] is None:
            raise ServiceError(409, "LEGACY_PLAN_UNAVAILABLE", "旧版记录没有每日明细，不补造数量。")
        return PlanExport(run_view=RunView.model_validate_json(json.dumps(view)))

    def audit(self, session_id: str) -> dict:
        with self.repository.transaction(write=False) as work:
            state = work.load(session_id)
            return {
                **work.audit(session_id),
                "llm_calls": [call.model_dump(mode="json") for call in state.llm_calls],
            }
