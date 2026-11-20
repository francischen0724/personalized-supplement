import asyncio
import json
from datetime import timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from test_advisor import output, ready, send

from app.contracts import load_bundle
from app.domain.runtime import AdvisorReplyRequest, Command, ProfilePatch, SessionRecord
from app.language.answers import AnswerProvider, AnswerService, recent_dialogue
from app.language.providers import LanguageSettings
from app.replay import command_data
from app.repository import ServiceError
from app.service import AssessmentService
from app.services.profiles import now


@pytest.fixture
def setup(tmp_path, repository_factory):
    service = AssessmentService(repository_factory(tmp_path / "answers.sqlite"), load_bundle())
    return service, service.create()["assessment"]["session_id"]


class Provider:
    name, model, timeout_seconds = "test", "test-model", 1

    def __init__(self, failure=False):
        self.contexts, self.failure, self.closed = [], failure, False

    async def stream(self, context):
        self.contexts.append(context)
        try:
            yield {"type": "delta", "text": "根据当前方案，"}
            if self.failure:
                raise ConnectionError("secret provider body must not reach client")
            yield {"type": "delta", "text": "我可以说明已保存的依据。"}
            yield {
                "type": "usage",
                "metadata": {"input_tokens": 150, "output_tokens": 20, "total_tokens": 170},
            }
            yield {"type": "done"}
        finally:
            self.closed = True

    async def close(self):
        pass


def prepare(service, sid, provider=None, text="为什么推荐这些？"):
    view, _, _, _ = send(service, sid, output(), text)
    answers = AnswerService(service, provider or Provider())
    request = AdvisorReplyRequest(
        **command_data(service, sid), reply_id=view["advisor_reply"]["id"]
    )
    return answers, request, answers.prepare(sid, request)


def consume(answers, sid, prepared):
    async def collect():
        return [event async for event in answers.events(sid, prepared)]

    return asyncio.run(collect())


def test_stream_is_incremental_persisted_readonly_and_replay_does_not_call_model(setup):
    service, sid = setup
    run = ready(service, sid)
    before = service.get(sid)
    evidence = service.audit(sid)["evidence"]
    answers, request, prepared = prepare(service, sid)
    events = consume(answers, sid, prepared)
    assert [e["type"] for e in events] == ["start", "delta", "delta", "done"]
    assert events[-1]["turn"]["status"] == "completed"
    after = service.get(sid)
    assert after["assessment"] == before["assessment"]
    assert after["constraints"] == before["constraints"]
    assert after["current_run_id"] == run["id"]
    assert service.audit(sid)["evidence"] == evidence
    assert after["advisor_turns"][0]["assistant_text"] == after["advisor_reply"]["message"]
    replay = consume(answers, sid, answers.prepare(sid, request))
    assert len(replay) == 1 and replay[0]["replay"]
    assert len(answers.provider.contexts) == 1
    assert service.audit(sid)["llm_calls"][-1]["total_tokens"] == 170


def test_multiturn_context_uses_server_text_and_current_facts_not_stale_plan(setup):
    service, sid = setup
    old_run = ready(service, sid)
    answers, _, prepared = prepare(service, sid)
    consume(answers, sid, prepared)
    service.patch(
        sid, ProfilePatch(**command_data(service, sid), updates={"fish_frequency": "three_or_more"})
    )
    new_run = service.generate(sid, Command(**command_data(service, sid)))["run"]
    answers, _, prepared = prepare(service, sid, text="那刚才的鱼油为什么变了？")
    context = prepared["context"]
    assert context["current_context"]["confirmed_profile"]["fish_frequency"] == "three_or_more"
    assert (
        context["current_context"]["daily_plan"]["total_cost_cents"]
        == new_run["daily_plan"]["total_cost_cents"]
    )
    assert [line["name"] for line in context["current_context"]["daily_plan"]["lines"]] == [
        line["name"] for line in new_run["daily_plan"]["lines"]
    ]
    assert context["recent_dialogue"][0]["run_id"] == old_run["id"]
    assert "当前方案" in context["recent_dialogue"][0]["assistant"]


def test_midstream_failure_retains_partial_but_not_context_or_profile(setup):
    service, sid = setup
    ready(service, sid)
    answers, _, prepared = prepare(service, sid, Provider(failure=True))
    events = consume(answers, sid, prepared)
    assert events[-1]["turn"]["status"] == "interrupted"
    assert events[-1]["turn"]["assistant_text"] == "根据当前方案，"
    assert "secret" not in json.dumps(events)
    with service.repository.transaction(write=False) as work:
        assert recent_dialogue(work.load(sid)) == []
    assert service.get(sid)["pending_proposal"] is None
    assert answers.provider.closed


def test_profile_change_while_streaming_discards_reply_binding(setup):
    service, sid = setup
    ready(service, sid)
    answers, _, prepared = prepare(service, sid)

    async def run():
        stream = answers.events(sid, prepared)
        await anext(stream)
        await anext(stream)
        service.patch(
            sid,
            ProfilePatch(**command_data(service, sid), updates={"fish_frequency": "three_or_more"}),
        )
        return [e async for e in stream]

    events = asyncio.run(run())
    assert events[-1]["turn"]["reason_code"] == "STALE_ANSWER"
    assert service.get(sid)["advisor_reply"] is None
    assert service.get(sid)["current_run_id"] is None


def test_disconnect_closes_provider_and_does_not_label_partial_complete(setup):
    service, sid = setup
    ready(service, sid)
    answers, _, prepared = prepare(service, sid)

    async def run():
        stream = answers.events(sid, prepared)
        await anext(stream)
        await anext(stream)
        await stream.aclose()

    asyncio.run(run())
    assert answers.provider.closed
    assert service.get(sid)["advisor_turns"][-1]["status"] == "interrupted"


def test_cancel_and_duplicate_pending_and_crash_recovery(setup):
    service, sid = setup
    ready(service, sid)
    answers, request, prepared = prepare(service, sid)
    with pytest.raises(ServiceError) as exc:
        answers.prepare(sid, request)
    assert exc.value.code == "ANSWER_IN_PROGRESS"
    cancelled = answers.cancel(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=request.reply_id)
    )
    assert cancelled["advisor_turns"][-1]["status"] == "interrupted"
    events = consume(answers, sid, prepared)
    assert events[-1]["turn"]["status"] == "interrupted"
    answers, request, prepared = prepare(service, sid)
    with service.repository.transaction() as work:
        state = work.load(sid)
        state.advisor_turns[-1] = state.advisor_turns[-1].model_copy(
            update={"expires_at": now() - timedelta(seconds=1)}
        )
        work.save(state)
        # Reservation snapshot is the durable recovery clock as well.
        work.finish_reserved_command(
            sid, request.request_id, {"turn": state.advisor_turns[-1].model_dump(mode="json")}
        )
    replay = answers.prepare(sid, request)
    assert replay["replay"] and replay["turn"].status == "interrupted"
    assert answers.provider.contexts == []


def test_mutations_require_confirmation_and_are_not_streamable(setup):
    service, sid = setup
    ready(service, sid)
    view, _, _, _ = send(
        service,
        sid,
        output(
            "ADJUST_BUDGET",
            budget={"amount": "200", "currency": "CNY", "period": "month", "quote": "预算200元"},
        ),
        "预算200元",
    )
    answers = AnswerService(service, Provider())
    assert view["advisor_reply"]["kind"] == "budget"
    assert not view["advisor_reply"]["can_stream"]
    with pytest.raises(ServiceError):
        answers.prepare(
            sid,
            AdvisorReplyRequest(**command_data(service, sid), reply_id=view["advisor_reply"]["id"]),
        )


def test_history_window_is_bounded_and_old_records_load(setup):
    service, sid = setup
    ready(service, sid)
    for _ in range(8):
        answers, _, prepared = prepare(service, sid)
        consume(answers, sid, prepared)
    with service.repository.transaction(write=False) as work:
        state = work.load(sid)
        assert len(state.advisor_turns) == 6
        history = recent_dialogue(state)
        assert len(history) == 4
        assert sum(len(t["user"]) + len(t["assistant"]) for t in history) <= 6000
        body = state.model_dump_json()
    old = json.loads(body)
    del old["advisor_turns"]
    assert SessionRecord.model_validate_json(json.dumps(old)).advisor_turns == []


def test_http_stream_contract_and_session_restore(tmp_path, app_factory):
    from test_advisor import Provider as RouterProvider

    app = app_factory(
        tmp_path / "sse.sqlite",
        settings=LanguageSettings(),
        advisor_provider=RouterProvider(output()),
        answer_provider=Provider(),
    )
    with TestClient(app) as client:
        service = app.state.service
        sid = service.create()["assessment"]["session_id"]
        ready(service, sid)
        reply = client.post(
            f"/api/sessions/{sid}/advisor",
            json={**command_data(service, sid), "text": "为什么推荐这些？"},
        ).json()
        response = client.post(
            f"/api/sessions/{sid}/advisor/stream",
            json={**command_data(service, sid), "reply_id": reply["advisor_reply"]["id"]},
        )
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        events = [
            json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")
        ]
        assert events[-1]["turn"]["status"] == "completed"
        assert client.get(f"/api/sessions/{sid}").json()["advisor_turns"][-1]["assistant_text"]


def test_openai_provider_forwards_deltas_before_completion_and_usage():
    class Stream:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        def __aiter__(self):
            async def events():
                yield SimpleNamespace(type="response.output_text.delta", delta="你好")
                yield SimpleNamespace(
                    type="response.completed",
                    response=SimpleNamespace(
                        id="test",
                        model="gpt-6-luna",
                        usage=SimpleNamespace(input_tokens=40, output_tokens=5, total_tokens=45),
                    ),
                )

            return events()

    class Client:
        def __init__(self):
            self.responses = self

        async def create(self, **kwargs):
            self.kwargs = kwargs
            return Stream()

    client = Client()
    provider = AnswerProvider(LanguageSettings(provider="openai"), client)

    async def run():
        return [e async for e in provider.stream({"user_text": "你好"})]

    events = asyncio.run(run())
    assert events[0] == {"type": "delta", "text": "你好"}
    assert events[1]["metadata"]["total_tokens"] == 45
    assert client.kwargs["stream"] is True and client.kwargs["store"] is False
    assert client.kwargs["max_output_tokens"] == 900
    assert "tools" not in client.kwargs and "previous_response_id" not in client.kwargs


def test_answer_context_carries_the_habit_score_and_what_fed_it(setup):
    service, sid = setup
    ready(service, sid)
    answers, _, prepared = prepare(service, sid, text="我的生活习惯分为什么这么低？")
    report = prepared["context"]["current_context"]["report"]
    expected = service.get(sid)["wellness"]["report"]
    assert report["score"] == expected["score"]
    labels = [d["label"] for d in expected["dimensions"]]
    assert [d["label"] for d in report["dimensions"]] == labels
    assert all("from_answers" in d and "basis" in d for d in report["dimensions"])
    assert "不是诊断" in report["method"]
