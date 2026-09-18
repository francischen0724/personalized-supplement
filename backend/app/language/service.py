"""Reserve, call outside SQLite, then validate and finish atomically against current state."""

import json
import time
from datetime import timedelta

from pydantic import ValidationError

from app.contracts import ContractError
from app.domain.assessment import LLMCallRef
from app.domain.runtime import ExtractionResponse, ExtractProfileRequest, InputReview
from app.language.contracts import Extraction, ExtractionContext, ProviderResult
from app.language.prompt import ExtractionPrompt
from app.repository import ServiceError
from app.service import AssessmentService, digest
from app.services.profiles import identifier, now

OUTCOMES = {
    "PROPOSED": "proposed",
    "INVALID_OUTPUT": "invalid_output",
    "PROVIDER_TIMEOUT": "timeout",
    "STALE_EXTRACTION": "stale",
    "MOCK_UNMATCHED": "mock_unmatched",
    "PROVIDER_NOT_CONFIGURED": "not_configured",
    "PROVIDER_REFUSAL": "refused",
    "PROVIDER_INCOMPLETE": "incomplete",
    "EMPTY_EXTRACTION": "empty",
    "INPUT_CANCELLED": "cancelled",
    "PROVIDER_ERROR": "provider_error",
    "PROVIDER_CONNECTION_ERROR": "provider_error",
    "PROVIDER_AUTH_ERROR": "provider_error",
    "PROVIDER_RATE_LIMITED": "provider_error",
    "PROVIDER_HTTP_ERROR": "provider_error",
}
MESSAGES = {
    "PROPOSED": "已整理你描述的信息，请核对后确认；有差异的字段需要明确选择。",
    "MOCK_UNMATCHED": "此描述不在固定演示样例中，请使用结构化输入，或放弃这段描述。",
    "PROVIDER_NOT_CONFIGURED": "语言服务尚未配置，请使用结构化输入，或放弃这段描述。",
    "PROVIDER_TIMEOUT": "本次提取超时，画像未改变。可以使用结构化输入，或放弃后重试。",
    "STALE_EXTRACTION": "提取期间画像或配置已变化，本次结果未应用，请检查当前信息。",
    "INPUT_CANCELLED": "这段输入已被放弃，本次结果未应用。",
}


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON keys")
        result[key] = value
    return result


class LanguageService:
    def __init__(self, service: AssessmentService, provider, prompt: ExtractionPrompt):
        self.service, self.provider, self.prompt = service, provider, prompt

    def extract(self, session_id: str, command: ExtractProfileRequest) -> dict:
        fingerprint = digest({"operation": "extract", "request": command.model_dump(mode="json")})
        retry = None
        with self.service.repository.transaction() as work:
            state = work.load(session_id)
            cached = work.cached(session_id, command.request_id, fingerprint)
            if cached is not None:
                if "_pending_extraction" not in cached:
                    return cached
                call = LLMCallRef.model_validate_json(json.dumps(cached["_pending_extraction"]))
                review = state.input_review
                if review and review.call_id == call.call_id:
                    if review.expires_at > now():
                        raise ServiceError(409, "EXTRACTION_IN_PROGRESS", "同一次提取仍在进行。")
                    retry = ProviderResult(reason_code="PROVIDER_TIMEOUT")
                else:
                    retry = ProviderResult(reason_code="INPUT_CANCELLED")
            else:
                if state.config_fingerprint != self.service.fingerprint:
                    raise ServiceError(409, "CONFIGURATION_CHANGED", "配置已变化，请创建新评估。")
                if command.base_profile_version != state.profile.version:
                    raise ServiceError(409, "STALE_PROFILE_VERSION", "画像已更新，请刷新后再提交。")
                if state.pending or state.input_review:
                    raise ServiceError(
                        409, "INPUT_REVIEW_REQUIRED", "请先处理当前待确认或未解析的输入。"
                    )
                if state.stopped:
                    raise ServiceError(409, "ASSESSMENT_STOPPED", "请先继续评估。")
                question = None
                if command.question_instance_id is not None:
                    question = state.active_question
                    if question is None or question.instance_id != command.question_instance_id:
                        raise ServiceError(
                            409, "STALE_QUESTION_INSTANCE", "问题实例已变化，请刷新。"
                        )
                context = ExtractionContext(command.text, state.profile, question)
                call = LLMCallRef(
                    call_id=identifier(),
                    provider=self.provider.name,
                    requested_model=self.provider.model,
                    prompt_version=getattr(self.provider, "prompt_version", self.prompt.version),
                    prompt_sha256=getattr(self.provider, "prompt_sha256", self.prompt.sha256),
                    input_sha256=digest(self.prompt.messages(context)),
                    base_profile_version=state.profile.version,
                    outcome="in_progress",
                    recorded_at=now(),
                )
                state.input_review = InputReview(
                    call_id=call.call_id,
                    request_id=command.request_id,
                    base_profile_version=state.profile.version,
                    status="processing",
                    reason_code="LANGUAGE_INPUT_PROCESSING",
                    expires_at=now() + timedelta(seconds=self.provider.timeout_seconds + 15),
                    previous_question=state.active_question,
                )
                if state.current_run_id:
                    self.service.event(
                        work,
                        state,
                        "recommendation_invalidated",
                        run_id=state.current_run_id,
                        reason="NEW_LANGUAGE_INPUT",
                    )
                    state.current_run_id = None
                self.service.event(
                    work,
                    state,
                    "input_received",
                    call_id=call.call_id,
                    raw_text=command.text,
                    question_instance_id=command.question_instance_id,
                )
                self.service.refresh(work, state)
                work.save(state)
                # Reservation prevents duplicate network calls, including across server processes.
                work.remember(
                    session_id,
                    command.request_id,
                    fingerprint,
                    {"_pending_extraction": call.model_dump(mode="json")},
                )
        if retry is not None:
            return self._finish(session_id, command, fingerprint, call, retry, None)
        started = time.perf_counter()
        try:
            result = self.provider.extract(context)
            if not isinstance(result, ProviderResult):
                result = ProviderResult(reason_code="PROVIDER_ERROR")
        except TimeoutError:
            result = ProviderResult(reason_code="PROVIDER_TIMEOUT")
        except Exception:
            # Unexpected adapter failures are safe fallbacks, never exception text sent to clients.
            result = ProviderResult(reason_code="PROVIDER_ERROR")
        elapsed = round((time.perf_counter() - started) * 1000)
        return self._finish(session_id, command, fingerprint, call, result, elapsed)

    def _validate(self, payload: str | None, text: str) -> Extraction:
        if not isinstance(payload, str) or len(payload) > 100000:
            raise ValueError("invalid response length")
        parsed = json.loads(payload, object_pairs_hook=unique_object)
        extraction = Extraction.model_validate(parsed)
        known = {}
        for field in extraction.fields:
            if field.field_id not in self.service.fields:
                raise ValueError("unknown field")
            if not field.quote.strip() or field.quote not in text:
                raise ValueError("quote must occur in this input")
            if field.status == "known":
                known[field.field_id] = field.value
        self.service.profiles.check_values(known)
        if "selected_goals" in known and "primary_goal" in known:
            if known["primary_goal"] not in known["selected_goals"]:
                raise ValueError("inconsistent extracted goals")
        return extraction

    def _finish(self, session_id, command, fingerprint, call, result, elapsed):
        with self.service.repository.transaction() as work:
            state = work.load(session_id)
            cached = work.cached(session_id, command.request_id, fingerprint)
            if "_pending_extraction" not in cached:
                return cached  # Already timed out or finalized by another request.
            review = state.input_review
            current = review is not None and review.call_id == call.call_id
            extraction = None
            reason = result.reason_code
            if reason is not None and reason not in {
                "MOCK_UNMATCHED",
                "PROVIDER_NOT_CONFIGURED",
                "PROVIDER_TIMEOUT",
                "PROVIDER_REFUSAL",
                "PROVIDER_INCOMPLETE",
                "PROVIDER_ERROR",
                "PROVIDER_CONNECTION_ERROR",
                "PROVIDER_AUTH_ERROR",
                "PROVIDER_RATE_LIMITED",
                "PROVIDER_HTTP_ERROR",
                "INPUT_CANCELLED",
            }:
                reason = "PROVIDER_ERROR"
            if not current:
                reason = "INPUT_CANCELLED"
            elif state.profile.version != call.base_profile_version or (
                state.config_fingerprint != self.service.fingerprint
            ):
                reason = "STALE_EXTRACTION"
            elif review.expires_at <= now():
                reason = "PROVIDER_TIMEOUT"
            elif reason is None:
                try:
                    extraction = self._validate(result.payload, command.text)
                    reason = "PROPOSED" if extraction.fields else "EMPTY_EXTRACTION"
                except (ValidationError, ContractError, ValueError, TypeError, RecursionError):
                    reason = "INVALID_OUTPUT"
            if reason == "PROPOSED":
                self.service.stage_proposal(
                    work,
                    state,
                    {f.field_id: f for f in extraction.fields},
                    command.text,
                    quotes={f.field_id: f.quote for f in extraction.fields},
                )
                state.input_review = None
            elif current:
                state.input_review = review.model_copy(
                    update={"status": "fallback", "reason_code": reason}
                )
            call = call.model_copy(
                update={
                    "model": result.model,
                    "provider_response_id": result.response_id,
                    "latency_ms": elapsed,
                    "input_tokens": result.input_tokens,
                    "output_tokens": result.output_tokens,
                    "total_tokens": result.total_tokens,
                    "outcome": OUTCOMES[reason],
                    "reason_code": reason,
                }
            )
            state.llm_calls.append(call)
            self.service.event(
                work, state, "extraction_finished", call=call.model_dump(mode="json")
            )
            self.service.refresh(work, state)
            work.save(state)
            response = ExtractionResponse(
                accepted=reason == "PROPOSED",
                reason_code=reason,
                message=MESSAGES.get(
                    reason, "本次未能可靠整理信息，画像未改变，请使用结构化输入或放弃这段描述。"
                ),
                fallback_mode=None if reason == "PROPOSED" else "structured_input",
                call=call,
                session=self.service.view(state),
            ).model_dump(mode="json")
            work.finish_reserved_command(session_id, command.request_id, response)
            return response
