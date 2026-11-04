import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event

import httpx
import pytest
from fastapi.testclient import TestClient
from openai import OpenAI

from app.contracts import load_bundle
from app.domain.profile import ProfileState
from app.domain.runtime import (
    Command,
    ConfirmRequest,
    DiscardInputRequest,
    ExtractProfileRequest,
    ProfilePatch,
    RejectProposalRequest,
)
from app.language.contracts import ExtractionContext, ProviderResult
from app.language.prompt import ExtractionPrompt
from app.language.providers import LanguageSettings, MockProvider, OpenAIProvider
from app.language.service import LanguageService
from app.language_demo import replay_language
from app.replay import command_data
from app.repository import ServiceError
from app.service import AssessmentService
from app.services.profiles import now


class FixedProvider:
    name, model, timeout_seconds = "test", "requested-model", 1.0

    def __init__(self, result):
        self.result, self.calls = result, 0

    def extract(self, context):
        self.calls += 1
        if isinstance(self.result, Exception):
            raise self.result
        return self.result

    def close(self):
        pass


class BlockingProvider(FixedProvider):
    def __init__(self, result):
        super().__init__(result)
        self.entered, self.release = Event(), Event()

    def extract(self, context):
        self.calls += 1
        self.entered.set()
        assert self.release.wait(timeout=5), "test forgot to release provider"
        return self.result


def output(field="age", value=26, status="known", quote="我26岁"):
    return json.dumps(
        {
            "fields": [
                {
                    "field_id": field,
                    "status": status,
                    "value": value,
                    "quote": quote,
                }
            ]
        },
        ensure_ascii=False,
    )


@pytest.fixture
def service(tmp_path, repository_factory):
    return AssessmentService(repository_factory(tmp_path / "language.sqlite"), load_bundle())


def language(service, provider=None):
    return LanguageService(
        service, provider or MockProvider(service.bundle), ExtractionPrompt(service.bundle)
    )


def session(service, ready=False):
    session_id = service.create()["assessment"]["session_id"]
    if ready:
        fields = service.bundle.scenarios.scenarios[0].checkpoints[0].profile.fields
        service.patch(
            session_id,
            ProfilePatch(
                **command_data(service, session_id),
                updates={key: field.value for key, field in fields.items() if field.confirmed},
                kind="initial",
            ),
        )
    return session_id


def extract(service, session_id, text="我26岁", provider=None):
    return language(service, provider).extract(
        session_id,
        ExtractProfileRequest(
            **command_data(service, session_id),
            text=text,
        ),
    )


@pytest.mark.parametrize("index", range(6))
def test_mock_fixtures_are_runtime_bound_and_confirmed_explicitly(service, index):
    report = replay_language(service, language(service), service.bundle.mocks.fixtures[index])
    assert report["passed"], report
    audit = service.audit(report["session_id"])
    assert report["call"]["model"] is None
    assert report["call"]["input_tokens"] is None
    assert audit["llm_calls"] == [report["call"]]
    assert all(not item["id"].startswith("mock_input_") for item in audit["evidence"])
    assert audit["evidence"][0]["recorded_at"] != "2026-09-17T12:00:00Z"


def test_unknown_mock_input_requires_explicit_structured_fallback(service):
    session_id = session(service, ready=True)
    before = service.get(session_id)["assessment"]["profile"]
    result = extract(service, session_id, text="一段 Mock 不认识的用户描述")
    assert not result["accepted"] and result["reason_code"] == "MOCK_UNMATCHED"
    assert service.get(session_id)["assessment"]["profile"] == before
    assert (
        result["session"]["assessment"]["next_action"]["reason_code"] == "STRUCTURED_INPUT_REQUIRED"
    )
    with pytest.raises(ServiceError, match="不能生成"):
        service.generate(session_id, Command(**command_data(service, session_id)))
    # Unrelated edits cannot silently consume the unparsed description.
    service.patch(
        session_id, ProfilePatch(**command_data(service, session_id), updates={"age": 27})
    )
    assert service.get(session_id)["input_review"] is not None
    completed = service.patch(
        session_id,
        ProfilePatch(
            **command_data(service, session_id),
            updates={"age": 28},
            resolve_input_id=result["call"]["call_id"],
        ),
    )
    assert completed["input_review"] is None
    assert completed["assessment"]["status"] == "READY_FOR_DEMO"


@pytest.mark.parametrize(
    "payload",
    [
        "{",
        '{"fields":[],"confirmed":true}',
        output(field="invented"),
        output(value="26"),
        output(value=True),
        output(value=-1),
        output(quote="不存在的原文"),
        output(value=None),
        output(status="ambiguous", value=26),
        output(field="medications", value=[""]),
        '{"fields":[],"fields":[]}',
        json.dumps({"fields": json.loads(output())["fields"] * 2}),
    ],
)
def test_invalid_output_never_mutates_profile_or_evidence(service, payload):
    session_id = session(service, ready=True)
    profile = service.get(session_id)["assessment"]["profile"]
    evidence = service.audit(session_id)["evidence"]
    result = extract(service, session_id, provider=FixedProvider(ProviderResult(payload=payload)))
    assert result["reason_code"] == "INVALID_OUTPUT"
    assert result["session"]["assessment"]["profile"] == profile
    assert service.audit(session_id)["evidence"] == evidence
    assert result["session"]["pending_proposal"] is None
    assert result["session"]["assessment"]["status"] != "READY_FOR_DEMO"


@pytest.mark.parametrize(
    ("result", "reason"),
    [
        (ProviderResult(reason_code="PROVIDER_TIMEOUT"), "PROVIDER_TIMEOUT"),
        (ProviderResult(reason_code="PROVIDER_REFUSAL"), "PROVIDER_REFUSAL"),
        (ProviderResult(reason_code="PROVIDER_INCOMPLETE"), "PROVIDER_INCOMPLETE"),
        (ProviderResult(payload='{"fields":[]}'), "EMPTY_EXTRACTION"),
        (TimeoutError("private transport details"), "PROVIDER_TIMEOUT"),
        (RuntimeError("private transport details"), "PROVIDER_ERROR"),
    ],
)
def test_failures_have_safe_retryable_fallbacks(service, result, reason):
    session_id = session(service)
    provider = FixedProvider(result)
    response = extract(service, session_id, provider=provider)
    assert response["reason_code"] == reason
    assert response["session"]["assessment"]["profile"]["version"] == 0
    assert "private transport details" not in json.dumps(service.audit(session_id))
    discarded = service.discard_input(
        session_id,
        DiscardInputRequest(
            **command_data(service, session_id),
            call_id=response["call"]["call_id"],
        ),
    )
    assert discarded["input_review"] is None
    assert discarded["active_question"]["feature_id"] == "age"


def test_success_and_failure_retries_do_not_call_provider_again(service):
    for result in (
        ProviderResult(payload=output()),
        ProviderResult(reason_code="PROVIDER_TIMEOUT"),
    ):
        session_id = session(service)
        provider = FixedProvider(result)
        adapter = language(service, provider)
        command = ExtractProfileRequest(**command_data(service, session_id), text="我26岁")
        first = adapter.extract(session_id, command)
        before = service.audit(session_id)
        assert adapter.extract(session_id, command) == first
        assert provider.calls == 1 and service.audit(session_id) == before
        with pytest.raises(ServiceError) as error:
            adapter.extract(session_id, command.model_copy(update={"text": "另一条描述"}))
        assert error.value.code == "REQUEST_ID_REUSED"


@pytest.mark.parametrize("choice", ["use_proposed", "keep_existing", "edit", "reject"])
def test_conflict_resolution_preserves_old_facts_until_explicit_choice(service, choice):
    session_id = session(service, ready=True)
    before = service.get(session_id)["assessment"]["profile"]
    fixture = service.bundle.mocks.fixtures[5]
    result = extract(service, session_id, fixture.text)
    pending = result["session"]["pending_proposal"]
    assert set(pending["conflicts"]) == {"fish_frequency"}
    assert result["session"]["assessment"]["profile"] == before
    with pytest.raises(ServiceError) as error:
        service.confirm(
            session_id,
            ConfirmRequest(
                **command_data(service, session_id),
                proposal_id=pending["id"],
            ),
        )
    assert error.value.code == "CONFLICT_RESOLUTION_REQUIRED"
    if choice == "reject":
        view = service.reject_proposal(
            session_id,
            RejectProposalRequest(
                **command_data(service, session_id),
                proposal_id=pending["id"],
            ),
        )
    else:
        resolution = (
            {"edits": {"fish_frequency": "one_to_two"}}
            if choice == "edit"
            else {
                "resolutions": {"fish_frequency": choice},
            }
        )
        view = service.confirm(
            session_id,
            ConfirmRequest(
                **command_data(service, session_id),
                proposal_id=pending["id"],
                kind="life_change",
                **resolution,
            ),
        )
    assert view["pending_proposal"] is None
    profile = view["assessment"]["profile"]
    if choice in {"keep_existing", "reject"}:
        assert profile == before
    else:
        assert profile["version"] == before["version"] + 1
        assert service.audit(session_id)["changes"][-1]["kind"] == "life_change"
        run = service.generate(session_id, Command(**command_data(service, session_id)))["run"]
        assert "mock_omega3_fish" not in run["selected_product_ids"]


def test_ambiguous_language_does_not_become_a_known_negative(service):
    session_id = session(service, ready=True)
    result = extract(service, session_id, service.bundle.mocks.fixtures[4].text)
    pending = result["session"]["pending_proposal"]
    view = service.confirm(
        session_id,
        ConfirmRequest(
            **command_data(service, session_id),
            proposal_id=pending["id"],
            resolutions={field: "use_proposed" for field in pending["conflicts"]},
        ),
    )
    assert view["assessment"]["profile"]["fields"]["fish_frequency"]["status"] == "ambiguous"
    assert view["assessment"]["next_action"]["action"] == "CLARIFY"


def test_older_persisted_proposals_cannot_skip_new_conflict_confirmation(service):
    session_id = session(service, ready=True)
    result = extract(service, session_id, service.bundle.mocks.fixtures[5].text)
    with service.repository.transaction() as work:
        state = work.load(session_id)
        state.pending = state.pending.model_copy(update={"conflicts": {}})
        work.save(state)
    view = service.get(session_id)
    assert "fish_frequency" in view["pending_proposal"]["conflicts"]
    with pytest.raises(ServiceError) as error:
        service.confirm(
            session_id,
            ConfirmRequest(
                **command_data(service, session_id),
                proposal_id=result["session"]["pending_proposal"]["id"],
            ),
        )
    assert error.value.code == "CONFLICT_RESOLUTION_REQUIRED"


def test_call_is_outside_transaction_and_stale_result_cannot_overwrite(service):
    session_id = session(service)
    provider = BlockingProvider(ProviderResult(payload=output()))
    adapter = language(service, provider)
    command = ExtractProfileRequest(**command_data(service, session_id), text="我26岁")
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(adapter.extract, session_id, command)
        try:
            assert provider.entered.wait(2)
            with pytest.raises(ServiceError) as error:
                adapter.extract(session_id, command)
            assert error.value.code == "EXTRACTION_IN_PROGRESS"
            changed = service.patch(
                session_id,
                ProfilePatch(
                    **command_data(service, session_id),
                    updates={"age": 31},
                ),
            )
            assert changed["assessment"]["profile"]["version"] == 1
        finally:
            provider.release.set()
        response = future.result(timeout=3)
    assert response["reason_code"] == "STALE_EXTRACTION"
    assert response["session"]["pending_proposal"] is None
    assert service.get(session_id)["assessment"]["profile"]["fields"]["age"]["value"] == 31
    assert provider.calls == 1


def test_abandoned_request_reservation_can_be_recovered_without_another_call(
    service, monkeypatch, reopen_repository
):
    session_id = session(service)
    provider = BlockingProvider(ProviderResult(payload=output()))
    adapter = language(service, provider)
    command = ExtractProfileRequest(**command_data(service, session_id), text="我26岁")
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(adapter.extract, session_id, command)
        try:
            assert provider.entered.wait(2)
            later = now() + timedelta(minutes=2)
            monkeypatch.setattr("app.language.service.now", lambda: later)
            restarted = AssessmentService(reopen_repository(service.repository), service.bundle)
            replacement = FixedProvider(ProviderResult(payload=output()))
            recovered = language(restarted, replacement).extract(session_id, command)
            assert recovered["reason_code"] == "PROVIDER_TIMEOUT"
            assert replacement.calls == 0
        finally:
            provider.release.set()
        assert future.result(timeout=3) == recovered
    assert len(service.audit(session_id)["llm_calls"]) == 1


def test_cancelled_late_result_does_not_replace_a_new_proposal(service):
    session_id = session(service)
    provider = BlockingProvider(ProviderResult(payload=output()))
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(extract, service, session_id, "我26岁", provider)
        try:
            assert provider.entered.wait(2)
            call_id = service.get(session_id)["input_review"]["call_id"]
            service.discard_input(
                session_id,
                DiscardInputRequest(
                    **command_data(service, session_id),
                    call_id=call_id,
                ),
            )
            second = extract(service, session_id, service.bundle.mocks.fixtures[1].text)
        finally:
            provider.release.set()
        assert future.result(timeout=3)["reason_code"] == "INPUT_CANCELLED"
    assert service.get(session_id)["pending_proposal"] == second["session"]["pending_proposal"]


def test_stop_during_call_keeps_proposal_for_resume(service):
    session_id = session(service)
    provider = BlockingProvider(ProviderResult(payload=output()))
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(extract, service, session_id, "我26岁", provider)
        try:
            assert provider.entered.wait(2)
            service.stop(session_id, Command(**command_data(service, session_id)))
        finally:
            provider.release.set()
        assert future.result(timeout=3)["session"]["assessment"]["status"] == "INCOMPLETE"
    view = service.resume(session_id, Command(**command_data(service, session_id)))
    assert view["pending_proposal"] is not None
    assert view["assessment"]["next_action"]["action"] == "CONFIRM"


def sdk_response(payload=None, status="completed", refusal=False):
    content = (
        {"type": "refusal", "refusal": "test refusal"}
        if refusal
        else {
            "type": "output_text",
            "text": payload or output(),
            "annotations": [],
        }
    )
    return {
        "id": "resp-test",
        "object": "response",
        "created_at": 1,
        "model": "actual-model-snapshot",
        "status": status,
        "output": [
            {
                "id": "msg-test",
                "type": "message",
                "role": "assistant",
                "status": "completed",
                "content": [content],
            }
        ],
        "usage": {"input_tokens": 20, "output_tokens": 10, "total_tokens": 30},
    }


def sdk_provider(service, handler):
    client = OpenAI(
        api_key="unit-test-key",
        max_retries=0,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    return OpenAIProvider(
        LanguageSettings(provider="openai"), ExtractionPrompt(service.bundle), client
    )


def test_real_adapter_uses_strict_schema_and_records_returned_model_and_usage(service):
    requests = []

    def handler(request):
        requests.append(json.loads(request.content))
        return httpx.Response(200, json=sdk_response())

    provider = sdk_provider(service, handler)
    try:
        session_id = session(service)
        result = extract(service, session_id, provider=provider)
    finally:
        provider.close()
    request = requests[0]
    assert request["store"] is False
    assert request["text"]["format"]["strict"] is True
    assert request["reasoning"] == {"effort": "none"}
    assert "tools" not in request
    assert result["call"]["model"] == "actual-model-snapshot"
    assert result["call"]["requested_model"] == LanguageSettings.model
    assert result["call"]["total_tokens"] == 30
    assert result["call"]["provider_response_id"] == "resp-test"
    assert result["call"]["prompt_sha256"] and result["call"]["latency_ms"] is not None
    assert "unit-test-key" not in json.dumps(service.audit(session_id))


@pytest.mark.parametrize(
    ("status", "reason"),
    [
        (401, "PROVIDER_AUTH_ERROR"),
        (403, "PROVIDER_AUTH_ERROR"),
        (429, "PROVIDER_RATE_LIMITED"),
        (500, "PROVIDER_HTTP_ERROR"),
    ],
)
def test_remote_errors_are_sanitized_without_hidden_retries(service, status, reason):
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(status, json={"error": {"message": "private-provider-message"}})

    provider = sdk_provider(service, handler)
    try:
        session_id = session(service)
        result = extract(service, session_id, provider=provider)
    finally:
        provider.close()
    assert result["reason_code"] == reason and len(seen) == 1
    assert "private-provider-message" not in json.dumps(service.audit(session_id))


@pytest.mark.parametrize(
    ("status", "refusal", "reason"),
    [
        ("incomplete", False, "PROVIDER_INCOMPLETE"),
        ("completed", True, "PROVIDER_REFUSAL"),
    ],
)
def test_truncated_or_refused_responses_never_reach_confirmation(service, status, refusal, reason):
    provider = sdk_provider(
        service,
        lambda request: httpx.Response(
            200,
            json=sdk_response(status=status, refusal=refusal),
        ),
    )
    try:
        result = extract(service, session(service), provider=provider)
    finally:
        provider.close()
    assert result["reason_code"] == reason and not result["accepted"]
    assert result["call"]["total_tokens"] == 30


def test_network_timeout_uses_same_fallback(service):
    def handler(request):
        raise httpx.ReadTimeout("sensitive timeout", request=request)

    provider = sdk_provider(service, handler)
    try:
        result = extract(service, session(service), provider=provider)
    finally:
        provider.close()
    assert result["reason_code"] == "PROVIDER_TIMEOUT"


def test_missing_key_is_explicit_fallback_and_never_silently_switches_to_mock(service):
    provider = OpenAIProvider(
        LanguageSettings(provider="openai", api_key=None), ExtractionPrompt(service.bundle)
    )
    result = extract(service, session(service), provider=provider)
    assert result["call"]["provider"] == "openai"
    assert result["reason_code"] == "PROVIDER_NOT_CONFIGURED"


def test_api_free_text_to_confirmation_to_dynamic_questions_and_recommendation(
    tmp_path, app_factory
):
    bundle = load_bundle()
    with TestClient(app_factory(tmp_path / "flow.sqlite", settings=LanguageSettings())) as client:
        view = client.post("/api/sessions").json()
        path = f"/api/sessions/{view['assessment']['session_id']}"

        def post(suffix, **extra):
            current = client.get(path).json()
            from uuid import uuid4

            return client.post(
                path + suffix,
                json={
                    "request_id": str(uuid4()),
                    "base_profile_version": current["assessment"]["profile"]["version"],
                    **extra,
                },
            )

        response = post("/extract-profile", text=bundle.mocks.fixtures[0].text)
        assert response.status_code == 200, response.text
        extracted = response.json()
        assert extracted["session"]["assessment"]["profile"]["version"] == 0
        assert post("/recommendations").status_code == 409
        confirmed = post(
            "/profile/confirm", proposal_id=extracted["session"]["pending_proposal"]["id"]
        )
        assert confirmed.status_code == 200, confirmed.text
        view = confirmed.json()
        answers = bundle.scenarios.scenarios[0].checkpoints[0].profile.fields
        for _ in range(20):
            if view["assessment"]["status"] != "COLLECTING":
                break
            question = view["active_question"]
            response = post(
                "/answers",
                question_id=question["question_id"],
                question_instance_id=question["instance_id"],
                action="answer",
                value=answers[question["feature_id"]].value,
            )
            assert response.status_code == 200, response.text
            view = response.json()
        response = post("/recommendations")
        assert response.status_code == 200, response.text
        run = response.json()["run"]
        assert run["selected_product_ids"] == ["mock_omega3_fish"]
        assert run["manifest"]["llm_calls"][0]["provider"] == "mock"
        invalid = post("/extract-profile", text=" ")
        assert invalid.status_code == 422


def test_question_context_requires_the_current_instance(service):
    session_id = session(service)
    provider = FixedProvider(ProviderResult(payload=output()))
    with pytest.raises(ServiceError) as error:
        language(service, provider).extract(
            session_id,
            ExtractProfileRequest(
                **command_data(service, session_id),
                text="26",
                question_instance_id="old-instance",
            ),
        )
    assert error.value.code == "STALE_QUESTION_INSTANCE" and provider.calls == 0
    view = service.get(session_id)
    prompt = ExtractionPrompt(service.bundle)
    without = json.loads(
        prompt.messages(ExtractionContext("26", ProfileState(version=0), None))[1]["content"]
    )
    assert without["question"] is None
    assert view["input_review"] is None
