"""Transactional Demo 2 commands over the existing SQLite/PostgreSQL repository."""

import json
import re
from datetime import timedelta

from app.contracts import ContractError, validate_value
from app.demo2.config import load_config
from app.demo2.controller import IntakeController
from app.demo2.language import IntakeMockProvider, IntakePrompt
from app.demo2.models import (
    Copy,
    Extraction,
    IntakeConfig,
    IntakeState,
    IntakeView,
    PendingInput,
    Turn,
)
from app.demo2.presentation import edit_text, localized_turn, text_question
from app.domain.runtime import SessionRecord
from app.language.contracts import ProviderResult
from app.language.providers import OpenAIProvider
from app.language.service import unique_object
from app.repository import ServiceError
from app.service import digest
from app.services.profiles import ProfileService, identifier, now


class IntakeService:
    def __init__(self, legacy, settings, provider=None, config=None):
        self.legacy, self.repository = legacy, legacy.repository
        self.config = config or load_config()
        catalog = legacy.bundle.catalog.products
        candidate_ids = {
            c for p in catalog for o in p.quantity_policy.options for c in o.candidate_ids
        }
        if any(
            r.candidate_id not in candidate_ids for r in self.config.rules if r.candidate_id
        ):
            raise ValueError("Demo 2 rule references an unknown catalog candidate")
        if {p.id for p in catalog} - self.config.product_labels.keys():
            raise ValueError("Demo 2 catalog labels are incomplete")
        self.prompt = IntakePrompt(self.config)
        self.provider = provider or (
            IntakeMockProvider()
            if settings.provider == "mock"
            else OpenAIProvider(settings, self.prompt)
        )
        self.fingerprint = digest(
            {
                "intake": self.config.model_dump(mode="json"),
                "catalog": legacy.bundle.catalog.model_dump(mode="json"),
            }
        )
        self.profiles = ProfileService(self.config)
        self.controller = IntakeController(self.config, legacy.bundle)

    def event(self, work, state, kind, **payload):
        event_kind = {
            "created": "state_changed",
            "continued_from": "state_changed",
            "user_edit": "profile_updated",
            "skipped": "answer_received",
            "plan_generated": "recommendation_generated",
            "plan_invalidated": "recommendation_invalidated",
            "input_finished": "extraction_finished",
        }.get(kind, kind)
        self.legacy.event(work, state, event_kind, demo2_event=kind, **payload)

    @staticmethod
    def load(work, session_id):
        state = work.load(session_id)
        if state.demo2 is None:
            raise ServiceError(409, "WRONG_ASSESSMENT_MODE", "请使用该会话原来的入口。")
        return state

    def view(self, state):
        data = state.demo2
        # Stored config drives historical display; current code never relabels old answers.
        config = IntakeConfig.model_validate(data.config_snapshot)
        controller = IntakeController(config, self.legacy.bundle)
        plans = [p.model_copy(update={"snapshot": {}}) for p in data.plans]
        return IntakeView(
            id=state.id,
            profile=state.profile,
            question=controller.select_question(state),
            attempts=data.attempts,
            skipped=data.skipped,
            turns=[localized_turn(t, controller.fields) for t in data.turns],
            pending_input=data.pending_input,
            plan=next((p for p in plans if p.id == data.current_plan_id), None)
            if data.pending_input is None
            else None,
            history=plans,
            missing_fields=controller.missing(state),
            status=controller.status(state),
            configuration_changed=state.config_fingerprint != self.fingerprint,
            config=config,
            provider=self.provider.name,
        ).model_dump(mode="json")

    def create(self, request_id=None):
        request_id = request_id or identifier()
        fingerprint = digest({"operation": "demo2_create", "request_id": request_id})
        with self.repository.transaction() as work:
            cached = work.cached("__demo2_create__", request_id, fingerprint)
            if cached is not None:
                return cached
            state = SessionRecord(
                id=identifier(),
                config_fingerprint=self.fingerprint,
                demo2=IntakeState(config_snapshot=self.config.model_dump(mode="json")),
            )
            state.demo2.question = self.controller.select_question(state)
            work.save(state)
            self.event(work, state, "created", config_fingerprint=self.fingerprint)
            view = self.view(state)
            work.remember("__demo2_create__", request_id, fingerprint, view)
            return view

    def get(self, session_id):
        with self.repository.transaction(write=False) as work:
            return self.view(self.load(work, session_id))

    def continue_latest(self, session_id, command):
        """Explicit new assessment; preserve the old record and immutable plan snapshots."""
        fingerprint = digest({"operation": "continue_latest", "command": command.model_dump(),
                              "config": self.fingerprint})
        with self.repository.transaction() as work:
            cached = work.cached(session_id, command.request_id, fingerprint)
            if cached:
                return cached
            old = self.load(work, session_id)
            if old.profile.version != command.base_profile_version:
                raise ServiceError(409, "STALE_PROFILE_VERSION", "资料已变化，请同步后继续。")
            if old.demo2.pending_input:
                raise ServiceError(409, "INPUT_REVIEW_REQUIRED", "请先处理上次输入。")
            state = SessionRecord(id=identifier(), config_fingerprint=self.fingerprint,
                demo2=IntakeState(config_snapshot=self.config.model_dump(mode="json")))
            work.save(state)
            values, unresolved = {}, {}
            for key, value in old.profile.fields.items():
                if key not in self.profiles.fields:
                    continue
                if value.status == "known":
                    try:
                        validate_value(self.profiles.fields[key], value.value)
                        values[key] = value.value
                    except ContractError:
                        unresolved[key] = "ambiguous"
                else:
                    unresolved[key] = value.status
            if values or unresolved:
                self.profiles.commit(state, work, values, unresolved=unresolved, source="user_edit",
                    raw_text=f"User requested continuation from assessment {old.id}; "
                             "carried self-reports, not a new clinical confirmation.")
            state.demo2.turns = [t.model_copy(deep=True) for t in old.demo2.turns]
            state.demo2.plans = [p.model_copy(deep=True) for p in old.demo2.plans]
            state.demo2.skipped = {k: v for k, v in old.demo2.skipped.items()
                                  if k in unresolved}
            state.demo2.attempts = {k: v for k, v in old.demo2.attempts.items()
                                   if k in self.profiles.fields}
            state.demo2.question = self.controller.select_question(state)
            self.event(work, state, "continued_from", source_session_id=old.id,
                       source_profile_version=old.profile.version)
            work.save(state)
            response = self.view(state)
            work.remember(session_id, command.request_id, fingerprint, response)
            return response

    def check(self, state, command):
        if state.config_fingerprint != self.fingerprint:
            raise ServiceError(409, "CONFIGURATION_CHANGED", "配置已变化，请新建评估；历史仍保留。")
        if command.base_profile_version != state.profile.version:
            raise ServiceError(409, "STALE_PROFILE_VERSION", "资料已变化，请同步后再提交。")

    def mutate(self, session_id, operation, command, action, *, allow_pending=False):
        fingerprint = digest(
            {"operation": "demo2_" + operation, "request": command.model_dump(mode="json")}
        )
        with self.repository.transaction() as work:
            state = self.load(work, session_id)
            cached = work.cached(session_id, command.request_id, fingerprint)
            if cached is not None:
                return cached
            self.check(state, command)
            if state.demo2.pending_input and not allow_pending:
                raise ServiceError(409, "INPUT_REVIEW_REQUIRED", "请重试或放弃尚未整理成功的输入。")
            old_version = state.profile.version
            try:
                action(work, state)
            except ContractError as error:
                raise ServiceError(422, "INVALID_PROFILE_DATA", str(error)) from error
            if state.profile.version != old_version:
                state.demo2.current_plan_id = None
                self.event(work, state, "plan_invalidated", from_version=old_version)
            state.demo2.question = self.controller.select_question(state)
            work.save(state)
            response = self.view(state)
            work.remember(session_id, command.request_id, fingerprint, response)
            return response

    def clear_skips(self, state, keys):
        for key in keys:
            state.demo2.attempts.pop(key, None)
            state.demo2.skipped.pop(key, None)

    def reconcile(self, state, values, unresolved):
        for relation in self.config.relationships:
            details_in_turn = any(values.get(k) for k in relation.details)
            if values.get(relation.flag) == relation.absent_value and not details_in_turn:
                # A clear "no longer taking it" invalidates previously supplied details;
                # audit/history retains them, but the current profile must not display stale use.
                for key in relation.details:
                    if state.profile.get(key).status == "known":
                        unresolved[key] = "unknown"
            elif details_in_turn:
                flag = values.get(relation.flag, state.profile.get(relation.flag).value)
                if flag == relation.absent_value:
                    values.pop(relation.flag, None)
                    unresolved[relation.flag] = "conflicted"

    def edit(self, session_id, command):
        def action(work, state):
            asked_question = self.controller.select_question(state)
            entered = set(command.updates) | set(command.skipped_fields)
            if (asked_question and len(entered) == 1 and len(asked_question.field_ids) > 1
                    and any(q.id == asked_question.id and q.mode == "module"
                            for q in self.config.questions)):
                key = next(iter(entered))
                if key in asked_question.field_ids:
                    template = next((q for q in self.config.questions if q.enabled
                                     and q.mode in {"required", "conditional", "optional"}
                                     and q.targets == [key]), None)
                    field = self.profiles.fields[key]
                    asked_question = asked_question.model_copy(update={
                        "field_ids": [key],
                        "text": text_question(template.text) if template else Copy(
                            zh=field.label, en=field.label_en),
                    })
            values, unresolved = dict(command.updates), {}
            if not command.skipped_fields.keys() <= self.profiles.fields.keys():
                raise ServiceError(422, "INVALID_FIELD", "未知字段。")
            unresolved.update({k: "unknown" for k in command.skipped_fields})
            self.profiles.check_values(values)
            self.reconcile(state, values, unresolved)
            self.profiles.commit(state, work, values, unresolved=unresolved, source="user_edit")
            self.clear_skips(state, values)
            state.demo2.skipped.update(command.skipped_fields)
            self.event(work, state, "user_edit", updates=values, unresolved=unresolved,
                       skipped_fields=command.skipped_fields)
            display = edit_text(self.profiles.fields, command.updates)
            if command.skipped_fields:
                zh = "、".join(self.profiles.fields[k].label for k in command.skipped_fields)
                en = ", ".join(self.profiles.fields[k].label_en for k in command.skipped_fields)
                display = Copy(zh=display.zh + f"\n已跳过：{zh}",
                               en=display.en + f"\nSkipped: {en}")
            state.demo2.turns.append(
                Turn(
                    id=command.request_id,
                    text=display.zh,
                    display_text=display,
                    status="completed",
                    reply=Copy(zh="已保存你的填写。", en="Your entry has been saved."),
                    saved_fields=sorted(values),
                    unresolved_fields=sorted(unresolved),
                    created_at=now().isoformat(),
                    asked_question=asked_question,
                    question=self.controller.select_question(state),
                )
            )

        return self.mutate(session_id, "edit", command, action)

    def skip(self, session_id, command):
        def action(work, state):
            question = self.controller.select_question(state)
            if not question or question.id != command.question_id:
                raise ServiceError(409, "STALE_QUESTION_INSTANCE", "问题已变化，请同步后继续。")
            self.profiles.commit(
                state,
                work,
                {},
                unresolved={k: "unknown" for k in question.field_ids},
                source="questionnaire",
                raw_text=f"User selected {command.reason}: {question.id}",
            )
            for key in question.field_ids:
                state.demo2.skipped[key] = command.reason
            self.event(work, state, "skipped", fields=question.field_ids, reason=command.reason)
            state.demo2.turns.append(
                Turn(
                    id=command.request_id,
                    text="不清楚"
                    if command.reason == "unknown"
                    else "暂不提供",
                    display_text=Copy(zh="不清楚", en="I don't know")
                    if command.reason == "unknown"
                    else Copy(zh="暂不提供", en="Prefer not to say"),
                    status="completed",
                    reply=Copy(
                        zh="已跳过，保持未知，不再重复询问。",
                        en="Skipped. Kept unknown; this will not be asked again.",
                    ),
                    unresolved_fields=question.field_ids,
                    asked_question=question,
                    created_at=now().isoformat(),
                    question=self.controller.select_question(state),
                )
            )

        return self.mutate(session_id, "skip", command, action)

    def discard(self, session_id, command):
        def action(work, state):
            pending = state.demo2.pending_input
            if not pending or pending.request_id != command.input_request_id:
                raise ServiceError(409, "INPUT_NOT_CURRENT", "该输入已经处理。")
            state.demo2.turns = [
                t.model_copy(update={"status": "discarded"}) if t.id == pending.request_id else t
                for t in state.demo2.turns
            ]
            state.demo2.pending_input = None
            self.event(work, state, "input_discarded", input_id=pending.request_id)

        return self.mutate(session_id, "discard", command, action, allow_pending=True)

    def save_plan(self, work, state):
        plan = self.controller.build_plan(state, self.fingerprint)
        plan.snapshot.update(
            {
                "source_hash": self.legacy.source_hash,
                "code_revision": self.legacy.code_revision,
                "prompt_version": self.prompt.version,
                "evidence": [e.model_dump(mode="json") for e in work.evidence(state.id).values()],
            }
        )
        state.demo2.plans.append(plan)
        state.demo2.current_plan_id = plan.id
        self.event(work, state, "plan_generated", plan_id=plan.id, status=plan.status)
        return plan

    def generate(self, session_id, command):
        return self.mutate(session_id, "generate", command, self.save_plan)

    def export(self, session_id, plan_id):
        with self.repository.transaction(write=False) as work:
            state = self.load(work, session_id)
            plan = next((p for p in state.demo2.plans if p.id == plan_id), None)
            if not plan:
                raise ServiceError(404, "PLAN_NOT_FOUND", "未找到该方案。")
            return {
                "purpose": "assessment_demo_not_for_production",
                "is_current": state.demo2.current_plan_id == plan.id
                and state.config_fingerprint == self.fingerprint
                and state.demo2.pending_input is None,
                "plan": plan.model_dump(mode="json"),
            }

    def validate_extraction(self, payload, text):
        if not isinstance(payload, str) or len(payload) > 100000:
            raise ValueError("invalid response")
        result = Extraction.model_validate(json.loads(payload, object_pairs_hook=unique_object))
        seen = set()
        for item in result.observations:
            if item.field_id not in self.profiles.fields or item.field_id in seen:
                raise ValueError("unknown or repeated field")
            if not item.quote.strip() or item.quote not in text:
                raise ValueError("missing verbatim evidence")
            seen.add(item.field_id)
        if result.intent in {"explain", "other"} and result.observations:
            raise ValueError("non-answer cannot mutate profile")
        return result

    def message(self, session_id, command):
        fingerprint = digest(
            {"operation": "demo2_message", "request": command.model_dump(mode="json")}
        )
        expired = False
        with self.repository.transaction() as work:
            state = self.load(work, session_id)
            cached = work.cached(session_id, command.request_id, fingerprint)
            if cached is not None:
                if not cached.get("_demo2_pending"):
                    return cached
                pending = state.demo2.pending_input
                if pending and pending.request_id == command.request_id:
                    if pending.expires_at > now().isoformat():
                        raise ServiceError(409, "EXTRACTION_IN_PROGRESS", "这次输入仍在整理中。")
                    expired = True
                else:
                    return self.view(state)
            else:
                self.check(state, command)
                if state.demo2.pending_input:
                    raise ServiceError(409, "INPUT_REVIEW_REQUIRED", "请先重试或放弃上次输入。")
                question = self.controller.select_question(state)
                if command.question_id != (question.id if question else None):
                    raise ServiceError(409, "STALE_QUESTION_INSTANCE", "问题已变化，请同步后继续。")
                context = {
                    "current_text": command.text,
                    "profile": state.profile.model_dump(mode="json"),
                    "current_question": question.model_dump(mode="json") if question else None,
                    "current_workflow": {
                        "status": self.controller.status(state),
                        "missing_fields": self.controller.missing(state),
                        "skipped_fields": list(state.demo2.skipped),
                        "has_current_plan": state.demo2.current_plan_id is not None,
                    },
                }
                state.demo2.pending_input = PendingInput(
                    request_id=command.request_id,
                    status="processing",
                    expires_at=(
                        now() + timedelta(seconds=self.provider.timeout_seconds * 2 + 15)
                    ).isoformat(),
                )
                state.demo2.turns.append(
                    Turn(
                        id=command.request_id,
                        text=command.text,
                        asked_question=question,
                        reply=Copy(zh="正在整理…", en="Organizing…"),
                        status="processing",
                        created_at=now().isoformat(),
                    )
                )
                # The view/export hide the pack during processing. Preserve its pointer
                # until an actual profile change, so a progress question cannot erase it.
                self.event(
                    work,
                    state,
                    "input_received",
                    request_id=command.request_id,
                    raw_text=command.text,
                    prompt_version=self.prompt.version,
                    prompt_sha256=self.prompt.sha256,
                    provider=self.provider.name,
                    requested_model=self.provider.model,
                )
                work.save(state)
                work.remember(session_id, command.request_id, fingerprint, {"_demo2_pending": True})
        repair_attempt = None
        if expired:
            result = ProviderResult(reason_code="PROVIDER_TIMEOUT")
        else:
            try:
                result = self.provider.extract(context)
                if not isinstance(result, ProviderResult):
                    result = ProviderResult(reason_code="PROVIDER_ERROR")
                # Repair malformed model output once, before any profile mutation. The
                # replacement passes the same evidence/schema checks again in finish.
                if self.provider.name == "openai" and not result.reason_code:
                    try:
                        self.validate_extraction(result.payload, command.text)
                    except (ValueError, TypeError):
                        repair_attempt = {
                            "reason_code": "INVALID_OUTPUT",
                            "response_id": result.response_id,
                            "model": result.model,
                            "input_tokens": result.input_tokens,
                            "output_tokens": result.output_tokens,
                        }
                        result = self.provider.extract({
                            **context,
                            "validation_feedback": "Previous output failed validation. "
                            "Extract again from current_text only. Use unique valid fields, "
                            "valid values and exact verbatim quotes. Never invent evidence.",
                        })
                        if not isinstance(result, ProviderResult):
                            result = ProviderResult(reason_code="PROVIDER_ERROR")
            except TimeoutError:
                result = ProviderResult(reason_code="PROVIDER_TIMEOUT")
            except Exception:
                result = ProviderResult(reason_code="PROVIDER_ERROR")
        return self.finish(session_id, command, fingerprint, result, repair_attempt)

    def finish(self, session_id, command, fingerprint, result, repair_attempt=None):
        with self.repository.transaction() as work:
            state = self.load(work, session_id)
            cached = work.cached(session_id, command.request_id, fingerprint)
            if not cached.get("_demo2_pending"):
                return cached
            pending = state.demo2.pending_input
            if not pending or pending.request_id != command.request_id:
                response = self.view(state)
                work.finish_reserved_command(session_id, command.request_id, response)
                return response
            reason = result.reason_code
            extraction = None
            if state.profile.version != command.base_profile_version:
                reason = "STALE_EXTRACTION"
            if not reason:
                try:
                    extraction = self.validate_extraction(result.payload, command.text)
                except (ValueError, TypeError):
                    reason = "INVALID_OUTPUT"
            metadata = {
                "reason_code": reason,
                "model": result.model,
                "response_id": result.response_id,
                "input_tokens": result.input_tokens,
                "output_tokens": result.output_tokens,
                "total_tokens": result.total_tokens,
            }
            if repair_attempt:
                metadata["validation_repair"] = repair_attempt
            if reason:
                state.demo2.pending_input = pending.model_copy(
                    update={"status": "failed", "reason_code": reason}
                )
                reply = Copy(
                    zh="这次输入没有整理成功，画像未改变。可以重试、换句话说或手动填写。",
                    en="This input was not saved. Retry, rephrase or enter fields manually.",
                )
                saved, unresolved = [], []
            else:
                old_version = state.profile.version
                saved, unresolved, reply = self.apply_extraction(work, state, command, extraction)
                if state.profile.version != old_version:
                    state.demo2.current_plan_id = None
                    self.event(work, state, "plan_invalidated", from_version=old_version)
                state.demo2.pending_input = None
                state.demo2.question = self.controller.select_question(state)
                if extraction.intent == "next_question" and (saved or unresolved):
                    progress = self.workflow_reply(state)
                    reply = Copy(zh=reply.zh + "\n" + progress.zh, en=reply.en + "\n" + progress.en)
                if extraction.intent in {"generate_plan", "show_plan"}:
                    plan = next(
                        (p for p in state.demo2.plans if p.id == state.demo2.current_plan_id), None
                    )
                    if extraction.intent == "generate_plan" or plan is None:
                        plan = self.save_plan(work, state)
                    summary = self.workflow_reply(state, include_review=False)
                    reply = Copy(
                        zh=(reply.zh if saved or unresolved else "")
                        + plan.summary.zh + "\n" + summary.zh,
                        en=(reply.en if saved or unresolved else "")
                        + plan.summary.en + "\n" + summary.en,
                    )
            state.demo2.turns = [
                t.model_copy(
                    update={
                        "status": "failed" if reason else "completed",
                        "reply": reply,
                        "saved_fields": saved,
                        "unresolved_fields": unresolved,
                        "question": state.demo2.question,
                        "reason_code": reason,
                    }
                )
                if t.id == command.request_id
                else t
                for t in state.demo2.turns
            ]
            self.event(
                work,
                state,
                "input_finished",
                request_id=command.request_id,
                saved_fields=saved,
                unresolved_fields=unresolved,
                intent=extraction.intent if extraction else None,
                **metadata,
            )
            work.save(state)
            response = self.view(state)
            work.finish_reserved_command(session_id, command.request_id, response)
            return response

    def apply_extraction(self, work, state, command, extraction):
        values, unresolved, skipped = {}, {}, {}
        question = self.controller.select_question(state)
        module = question and any(q.id == question.id and q.mode == "module"
                                  for q in self.config.questions)
        unscoped_negative = module and len(question.field_ids) > 1 and re.fullmatch(
            r"(?:没有|没有啊|没|无|都没有|没有任何|none|no|nothing|nope)[。.!！?？\s]*",
            command.text.strip(), re.IGNORECASE,
        )
        for item in extraction.observations:
            key, status = item.field_id, item.status
            if unscoped_negative and status == "known":
                status = "ambiguous"
            if status == "known":
                try:
                    validate_value(self.profiles.fields[key], item.value)
                except ContractError:
                    status = "ambiguous"
                old = state.profile.get(key)
                if status == "known" and old.status == "known" and old.value != item.value:
                    # A model's correction flag alone cannot silently overwrite a conflict.
                    explicit = re.search(
                        r"修改|更正|纠正|改成|改为|改回|恢复为|恢复到|调回|换成|说错|填错|写错|其实|实际|漏说|漏填|不再|已经停"
                        r"|\b(actually|correct|correction|change|update|instead)\b|I meant",
                        command.text, re.IGNORECASE,
                    )
                    if not item.correction or not explicit:
                        status = "conflicted"
                if status == "known":
                    values[key] = item.value
            if status != "known":
                unresolved[key] = "unknown" if status in {"unknown", "declined"} else status
                if status in {"unknown", "declined"}:
                    skipped[key] = status
        self.reconcile(state, values, unresolved)
        answered = set(question.field_ids) if question else set()
        if module and extraction.observations:
            # Partial / cross-module information is not a failed answer to every other
            # field in a grouped prompt. Count only explicitly unclear observations.
            answered &= unresolved.keys()
        # Count completed, unsuccessful answers only, never reads, transport failures or retries.
        if extraction.intent == "answer":
            for key in answered - values.keys() - skipped.keys():
                unresolved.setdefault(key, "ambiguous")
                state.demo2.attempts[key] = state.demo2.attempts.get(key, 0) + 1
                if state.demo2.attempts[key] >= self.config.max_unclear_answers:
                    skipped[key] = "two_unclear_answers"
        if values or unresolved:
            self.profiles.commit(
                state,
                work,
                values,
                unresolved=unresolved,
                source="free_text",
                raw_text=command.text,
            )
            self.clear_skips(state, values)
            state.demo2.skipped.update(skipped)
            self.event(
                work,
                state,
                "conversation_input_applied",
                values=values,
                unresolved=unresolved,
                skipped=skipped,
                observations=[o.model_dump(mode="json") for o in extraction.observations],
            )
        if values or unresolved:
            reply = Copy(
                zh=("好，已经记下了。" if values else "这部分还没有说清楚。")
                + (
                    f"{len(unresolved) - len(skipped)} 项仍待澄清。"
                    if len(unresolved) > len(skipped)
                    else ""
                )
                + (f"{len(skipped)} 项已跳过，不再重复询问。" if skipped else ""),
                en=("Got it, I've saved that. " if values else "This still needs clarification. ")
                + (
                    f"{len(unresolved) - len(skipped)} need clarification. "
                    if len(unresolved) > len(skipped)
                    else ""
                )
                + (f"Skipped {len(skipped)}; these will not be asked again." if skipped else ""),
            )
        else:
            reply = self.workflow_reply(state, explain=extraction.intent == "explain")
        if unscoped_negative:
            reply = Copy(
                zh="这组包含多项信息，单说‘没有’还不能确定指哪些项。"
                   "可以具体说‘没有用药、没有过敏’，其他信息稍后补充。\n" + reply.zh,
                en="This group contains several questions, so 'no' is not specific enough. "
                   "You can say 'no medication and no allergies' and add other details later.\n"
                   + reply.en,
            )
        return sorted(values), sorted(unresolved), reply

    def workflow_reply(self, state, *, explain=False, include_review=True):
        question = self.controller.select_question(state)
        missing = self.controller.missing(state)
        reviews = [r for r in self.controller.triggered(state) if r.kind == "review"]
        zh, en = [], []
        if reviews and include_review:
            zh.append("当前需要专业确认，暂不自动新增补剂；仍可继续补充资料。")
            en.append("Professional review is needed, so no supplements will be added "
                      "automatically. We can still collect information.")
        skipped = [k for k in missing if k in state.demo2.skipped]
        remaining = [k for k in missing if k not in state.demo2.skipped]
        for keys, prefix_zh, prefix_en in [
            (remaining, "待补充：", "To clarify: "),
            (skipped, "已跳过，保持未知且不再追问：", "Skipped; still unknown, not asked again: "),
        ]:
            if keys and (explain or not question):
                zh.append(prefix_zh + "、".join(self.profiles.fields[k].label for k in keys) + "。")
                en.append(prefix_en + ", ".join(
                    self.profiles.fields[k].label_en for k in keys
                ) + ".")
        if question:
            if explain:
                domains = {self.profiles.fields[k].domain for k in question.field_ids}
                zh.extend(d.purpose for d in self.config.domains if d.id in domains)
                en.append("This information helps document your situation and check the "
                          "simulation's scope; it does not establish a diagnosis.")
            zh.append(question.text.zh)
            en.append(question.text.en)
        elif missing:
            if remaining:
                zh.append("其余未明确项目前没有适用的补问题目。")
                en.append("No applicable follow-up is currently configured "
                          "for the other unresolved items.")
            if reviews:
                zh.append("需要专业确认是当前模拟规则对方案的限制，不表示必须回答已跳过的问题。")
                en.append("Professional review restricts the simulated plan; "
                          "it does not require answers to skipped questions.")
            zh.append("你可以主动补充或在“我的信息”修改，也可以查看当前摘要。")
            en.append("Add details, edit My information, or view the current overview.")
        else:
            zh.append("当前需要的信息已齐，无需继续补问。可以查看"
                      + ("专业沟通摘要。" if reviews else "或重新生成模拟初步方案。"))
            en.append("The currently required information is complete. You can view "
                      + ("the review summary." if reviews else "or regenerate the initial plan."))
        return Copy(zh="\n".join(zh), en="\n".join(en))
