import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event

import pytest
from fastapi.testclient import TestClient

from app.contracts import load_bundle
from app.domain.runtime import (
    AdvisorMessageRequest,
    AdvisorReplyRequest,
    Command,
    ConfirmRequest,
    DiscardInputRequest,
    ExtractProfileRequest,
    OptimizeRequest,
    ProfilePatch,
)
from app.language.advisor import AdvisorPrompt, AdvisorService
from app.language.contracts import ProviderResult
from app.language.providers import LanguageSettings
from app.replay import command_data
from app.repository import ServiceError
from app.service import AssessmentService
from app.services.profiles import now


class Provider:
    name, model, timeout_seconds = "test", "test-model", 1

    def __init__(self, result):
        self.result, self.calls = result, 0

    def extract(self, context):
        self.calls += 1
        return self.result

    def close(self):
        pass


def output(intent="EXPLAIN_PLAN", fields=None, budget=None):
    return ProviderResult(
        payload=json.dumps(
            {
                "intent": intent,
                "fields": fields or [],
                "budget": budget,
            },
            ensure_ascii=False,
        )
    )


def fact(key="fish_frequency", value="three_or_more", quote="每周吃三次鱼"):
    return {"field_id": key, "status": "known", "value": value, "quote": quote}


def budget(amount="200", currency="CNY", period="month", quote="预算200元"):
    return {"amount": amount, "currency": currency, "period": period, "quote": quote}


@pytest.fixture
def setup(tmp_path, repository_factory):
    service = AssessmentService(repository_factory(tmp_path / "advisor.sqlite"), load_bundle())
    sid = service.create()["assessment"]["session_id"]
    return service, sid


def ready(service, sid):
    case = next(s for s in service.bundle.scenarios.scenarios if s.id == "P07")
    service.patch(
        sid,
        ProfilePatch(
            **command_data(service, sid),
            updates={
                key: field.value
                for key, field in case.checkpoints[0].profile.fields.items()
                if field.confirmed and field.status == "known"
            },
        ),
    )
    return service.generate(sid, Command(**command_data(service, sid)))["run"]


def send(service, sid, result, text="为什么推荐这些？", command=None):
    provider = Provider(result)
    advisor = AdvisorService(service, provider, AdvisorPrompt(service.bundle))
    request = command or ExtractProfileRequest(**command_data(service, sid), text=text)
    return advisor.send(sid, request), advisor, provider, request


def test_explanation_preserves_plan_profile_and_readiness(setup):
    service, sid = setup
    initial = ready(service, sid)
    before = service.get(sid)
    view, _, _, _ = send(service, sid, output())
    assert view["assessment"] == before["assessment"]
    assert view["current_run_id"] == initial["id"]
    assert view["advisor_reply"]["kind"] == "explanation"
    for line in initial["daily_plan"]["lines"]:
        assert all(reason in view["advisor_reply"]["message"] for reason in line["explanations"])
    assert service.runs(sid)[0]["is_current"]
    assert len(service.audit(sid)["llm_calls"]) == 1


def test_conversation_accepts_explicit_facts_once_and_preserves_unknown_safety(setup):
    service, sid = setup
    text = "我26岁，每周吃三次鱼"
    command = AdvisorMessageRequest(
        **command_data(service, sid), text=text, interaction_mode="conversation"
    )
    view, advisor, provider, _ = send(
        service,
        sid,
        output(
            "UPDATE_PROFILE",
            [
                fact("age", 26, "我26岁"),
                fact(),
            ],
        ),
        command=command,
    )
    assert view["pending_proposal"] is None
    profile = view["assessment"]["profile"]
    assert profile["version"] == 1
    assert profile["fields"]["age"]["confirmed"]
    assert "medications" not in profile["fields"]
    assert view["current_run_id"] is None
    assert advisor.send(sid, command) == view
    assert provider.calls == 1
    audit = service.audit(sid)
    event = next(e for e in audit["events"] if e["kind"] == "conversation_input_applied")
    assert event["payload"]["accepted_fields"] == ["age", "fish_frequency"]
    assert event["payload"]["quotes"]["age"] == "我26岁"
    assert all(e["source"] == "free_text" for e in audit["evidence"])


def test_conversation_retains_ambiguity_and_asks_again(setup):
    service, sid = setup
    command = AdvisorMessageRequest(
        **command_data(service, sid), text="二十多岁", interaction_mode="conversation"
    )
    view, _, _, _ = send(
        service,
        sid,
        output(
            "UPDATE_PROFILE",
            [
                {
                    "field_id": "age",
                    "status": "ambiguous",
                    "value": None,
                    "quote": "二十多岁",
                }
            ],
        ),
        command=command,
    )
    assert view["pending_proposal"] is None
    age = view["assessment"]["profile"]["fields"]["age"]
    assert age["value"] is None and not age["confirmed"]
    assert view["active_question"]["feature_id"] == "age"
    assert view["active_question"]["action"] == "CLARIFY"


def test_conversation_conflict_keeps_previous_fact_and_invalidates_plan(setup):
    service, sid = setup
    ready(service, sid)
    before = service.get(sid)["assessment"]["profile"]
    new_age = before["fields"]["age"]["value"] + 1
    text = f"我现在{new_age}岁"
    command = AdvisorMessageRequest(
        **command_data(service, sid), text=text, interaction_mode="conversation"
    )
    view, _, _, _ = send(
        service,
        sid,
        output(
            "UPDATE_PROFILE",
            [
                fact("age", new_age, text),
            ],
        ),
        command=command,
    )
    assert view["assessment"]["profile"] == before
    assert view["current_run_id"] is None
    assert list(view["pending_proposal"]["conflicts"]) == ["age"]
    proposal = view["pending_proposal"]
    confirmed = service.confirm(
        sid,
        ConfirmRequest(
            **command_data(service, sid),
            proposal_id=proposal["id"],
            resolutions={"age": "use_proposed"},
        ),
    )
    assert confirmed["assessment"]["profile"]["fields"]["age"]["value"] == new_age


def test_conversation_mixed_input_binds_remaining_conflict_to_updated_version(setup):
    service, sid = setup
    service.patch(sid, ProfilePatch(**command_data(service, sid), updates={"age": 26}))
    text = "我27岁，每晚睡6小时"
    command = AdvisorMessageRequest(
        **command_data(service, sid), text=text, interaction_mode="conversation"
    )
    view, _, _, _ = send(
        service,
        sid,
        output(
            "UPDATE_PROFILE",
            [
                fact("age", 27, "我27岁"),
                fact("sleep_hours", 6, "每晚睡6小时"),
            ],
        ),
        command=command,
    )
    assert view["assessment"]["profile"]["version"] == 2
    assert view["assessment"]["profile"]["fields"]["age"]["value"] == 26
    assert view["assessment"]["profile"]["fields"]["sleep_hours"]["value"] == 6
    proposal = view["pending_proposal"]
    assert proposal["update"]["base_profile_version"] == 2
    assert list(proposal["update"]["fields"]) == ["age"]
    kept = service.confirm(
        sid,
        ConfirmRequest(
            **command_data(service, sid),
            proposal_id=proposal["id"],
            resolutions={"age": "keep_existing"},
        ),
    )
    assert kept["pending_proposal"] is None
    assert kept["assessment"]["profile"] == view["assessment"]["profile"]


def test_conversation_invalid_quote_cannot_partially_commit(setup):
    service, sid = setup
    command = AdvisorMessageRequest(
        **command_data(service, sid), text="我26岁", interaction_mode="conversation"
    )
    view, _, _, _ = send(
        service,
        sid,
        output(
            "UPDATE_PROFILE",
            [
                fact("age", 26, "我26岁"),
                fact("medications", [], "没有用药"),
            ],
        ),
        command=command,
    )
    assert view["assessment"]["profile"]["version"] == 0
    assert view["input_review"]["reason_code"] == "INVALID_OUTPUT"


def test_unknown_during_collection_guides_current_question_without_advancing(setup):
    service, sid = setup
    before = service.get(sid)
    view, _, _, _ = send(service, sid, output("UNKNOWN"), "我现在该问点什么")
    assert before["active_question"]["text"] in view["advisor_reply"]["message"]
    assert "调整预算" not in view["advisor_reply"]["message"]
    assert view["assessment"] == before["assessment"]
    assert view["active_question"] == before["active_question"]
    assert view["pending_proposal"] is None


def test_multiple_fields_stay_unconfirmed_and_skip_known_after_confirmation(setup):
    service, sid = setup
    text = "我26岁，孕期哺乳期对我不适用，也没有用药。"
    fields = [
        fact("age", 26, "我26岁"),
        fact("pregnancy_lactation_status", "not_applicable", "孕期哺乳期对我不适用"),
        fact("medications", [], "没有用药"),
    ]
    before = service.get(sid)["assessment"]["profile"]
    view, _, _, _ = send(service, sid, output("UPDATE_PROFILE", fields), text)
    assert view["assessment"]["profile"] == before
    assert set(view["pending_proposal"]["update"]["fields"]) == {
        "age",
        "pregnancy_lactation_status",
        "medications",
    }
    assert "allergies" not in view["pending_proposal"]["update"]["fields"]
    confirmed = service.confirm(
        sid,
        ConfirmRequest(**command_data(service, sid), proposal_id=view["pending_proposal"]["id"]),
    )
    assert confirmed["active_question"]["feature_id"] not in {
        "age",
        "pregnancy_lactation_status",
        "medications",
    }
    assert confirmed["advisor_reply"] is None


def test_legacy_explanation_uses_saved_reasons_without_inventing_quantities(setup, monkeypatch):
    service, sid = setup
    with service.repository.transaction() as work:
        work_type = type(work)
    original = work_type.add_run
    # Simulate a persisted pre-M3 run, without rewriting any existing history.
    monkeypatch.setattr(
        work_type,
        "add_run",
        lambda work, run: original(work, run.model_copy(update={"daily_plan": None})),
    )
    initial = ready(service, sid)
    view, _, _, _ = send(service, sid, output())
    message = view["advisor_reply"]["message"]
    assert all(reason in message for reason in initial["explanations"].values())
    assert "旧记录没有每日数量明细" in message
    assert "没有需要加入" not in message


def test_profile_correction_requires_explicit_conflict_resolution(setup):
    service, sid = setup
    ready(service, sid)
    view, _, _, _ = send(service, sid, output("UPDATE_PROFILE", [fact()]), "每周吃三次鱼")
    assert view["current_run_id"] is None
    assert "fish_frequency" in view["pending_proposal"]["conflicts"]
    with pytest.raises(ServiceError, match="不同"):
        service.confirm(
            sid,
            ConfirmRequest(
                **command_data(service, sid), proposal_id=view["pending_proposal"]["id"]
            ),
        )
    service.confirm(
        sid,
        ConfirmRequest(
            **command_data(service, sid),
            proposal_id=view["pending_proposal"]["id"],
            resolutions={"fish_frequency": "use_proposed"},
        ),
    )
    new = service.generate(sid, Command(**command_data(service, sid)))
    assert new["run"]["total_monthly_cost_cents"] == 15000


def test_budget_requires_confirmation_is_restorable_and_retries_idempotently(setup):
    service, sid = setup
    initial = ready(service, sid)
    view, advisor, provider, request = send(
        service, sid, output("ADJUST_BUDGET", budget=budget()), "预算200元"
    )
    assert view["current_run_id"] == initial["id"]
    assert view["constraints"]["monthly_budget_cents"] is None
    assert view["advisor_reply"]["proposed_constraints"]["monthly_budget_cents"] == 20000
    assert advisor.send(sid, request) == view and provider.calls == 1
    restored = AssessmentService(service.repository, service.bundle).get(sid)
    assert restored["advisor_reply"] == view["advisor_reply"]
    command = AdvisorReplyRequest(
        **command_data(service, sid), reply_id=view["advisor_reply"]["id"]
    )
    result = advisor.confirm_budget(sid, command)
    assert result["run"]["total_monthly_cost_cents"] == 16000
    assert advisor.confirm_budget(sid, command)["run"]["id"] == result["run"]["id"]
    assert len(service.runs(sid)) == 2


def test_old_budget_is_rejected_after_constraints_change_without_profile_change(setup):
    service, sid = setup
    ready(service, sid)
    view, advisor, _, _ = send(service, sid, output("ADJUST_BUDGET", budget=budget()), "预算200元")
    service.optimize(
        sid,
        OptimizeRequest(**command_data(service, sid), constraints={"monthly_budget_cents": 5000}),
    )
    assert service.get(sid)["advisor_reply"] is None
    with pytest.raises(ServiceError, match="失效"):
        advisor.confirm_budget(
            sid,
            AdvisorReplyRequest(**command_data(service, sid), reply_id=view["advisor_reply"]["id"]),
        )
    assert service.get(sid)["constraints"]["monthly_budget_cents"] == 5000


@pytest.mark.parametrize(
    "value",
    [
        budget(currency="USD"),
        budget(amount=None),
        budget(currency="unknown"),
    ],
)
def test_unsupported_or_ambiguous_budget_is_clarified_without_mutation(setup, value):
    service, sid = setup
    initial = ready(service, sid)
    view, _, _, _ = send(service, sid, output("ADJUST_BUDGET", budget=value), "预算200元")
    assert view["advisor_reply"]["kind"] == "clarification"
    assert view["current_run_id"] == initial["id"]
    assert view["constraints"]["monthly_budget_cents"] is None


def test_an_amount_without_a_period_is_read_as_monthly(setup):
    service, sid = setup
    initial = ready(service, sid)
    view, _, _, _ = send(
        service, sid, output("ADJUST_BUDGET", budget=budget(period="unknown")), "预算200元"
    )
    # Still only a proposal: the card says it assumed a month before anything changes.
    assert view["advisor_reply"]["kind"] == "budget"
    assert "按每月" in view["advisor_reply"]["message"]
    assert view["current_run_id"] == initial["id"]
    assert view["constraints"]["monthly_budget_cents"] is None


@pytest.mark.parametrize(
    "result",
    [
        output("EXPLAIN_PLAN", [fact()]),
        output("UPDATE_PROFILE", [fact(quote="不在原文里")]),
        output("ADJUST_BUDGET", budget=budget(amount="-1")),
        output("ADJUST_BUDGET", budget=budget(amount="1.001")),
        ProviderResult(
            payload='{"intent":"UNKNOWN","intent":"EXPLAIN_PLAN","fields":[],"budget":null}'
        ),
        ProviderResult(reason_code="PROVIDER_TIMEOUT"),
        ProviderResult(reason_code="PROVIDER_REFUSAL"),
    ],
)
def test_invalid_or_failed_understanding_never_mutates_profile_and_blocks_generation(setup, result):
    service, sid = setup
    ready(service, sid)
    profile = service.get(sid)["assessment"]["profile"]
    view, _, _, _ = send(service, sid, result, "每周吃三次鱼，预算200元")
    assert view["assessment"]["profile"] == profile
    assert view["pending_proposal"] is None
    assert view["input_review"]["status"] == "fallback"
    with pytest.raises(ServiceError):
        service.generate(sid, Command(**command_data(service, sid)))
    service.discard_input(
        sid,
        DiscardInputRequest(**command_data(service, sid), call_id=view["input_review"]["call_id"]),
    )
    assert service.get(sid)["input_review"] is None


def test_late_output_cannot_overwrite_newer_profile_and_inflight_retry_does_not_recall(setup):
    service, sid = setup
    entered, release = Event(), Event()

    class Blocking(Provider):
        def extract(self, context):
            self.calls += 1
            entered.set()
            assert release.wait(5)
            return self.result

    provider = Blocking(output("UPDATE_PROFILE", [fact("age", 26, "我26岁")]))
    advisor = AdvisorService(service, provider, AdvisorPrompt(service.bundle))
    command = ExtractProfileRequest(**command_data(service, sid), text="我26岁")
    with ThreadPoolExecutor() as executor:
        future = executor.submit(advisor.send, sid, command)
        try:
            assert entered.wait(5)
            with pytest.raises(ServiceError, match="进行"):
                advisor.send(sid, command)
            service.patch(sid, ProfilePatch(**command_data(service, sid), updates={"age": 30}))
        finally:
            release.set()
        view = future.result()
    assert provider.calls == 1
    assert view["assessment"]["profile"]["fields"]["age"]["value"] == 30
    assert view["input_review"]["reason_code"] == "STALE_EXTRACTION"
    assert view["pending_proposal"] is None


def test_expired_reservation_retries_without_network_and_preserves_fallback(setup):
    service, sid = setup

    class Interrupted(Provider):
        def extract(self, context):
            raise KeyboardInterrupt()

    advisor = AdvisorService(service, Interrupted(output()), AdvisorPrompt(service.bundle))
    command = ExtractProfileRequest(**command_data(service, sid), text="你好")
    with pytest.raises(KeyboardInterrupt):
        advisor.send(sid, command)
    with service.repository.transaction() as work:
        state = work.load(sid)
        state.input_review = state.input_review.model_copy(
            update={"expires_at": now() - timedelta(seconds=1)}
        )
        work.save(state)
    provider = Provider(output())
    recovered = AdvisorService(service, provider, AdvisorPrompt(service.bundle)).send(sid, command)
    assert recovered["input_review"]["reason_code"] == "PROVIDER_TIMEOUT"
    assert provider.calls == 0


def test_route_and_question_context_and_budget_dismissal(tmp_path, app_factory):
    provider = Provider(output("ADJUST_BUDGET", budget=budget()))
    app = app_factory(
        tmp_path / "routes.sqlite", settings=LanguageSettings(), advisor_provider=provider
    )
    with TestClient(app) as client:
        service = app.state.service
        sid = service.create()["assessment"]["session_id"]
        initial = ready(service, sid)
        response = client.post(
            f"/api/sessions/{sid}/advisor", json={**command_data(service, sid), "text": "预算200元"}
        )
        assert response.status_code == 200
        reply = response.json()["advisor_reply"]
        dismissed = client.post(
            f"/api/sessions/{sid}/advisor/dismiss",
            json={**command_data(service, sid), "reply_id": reply["id"]},
        )
        assert dismissed.status_code == 200
        assert dismissed.json()["current_run_id"] == initial["id"]
        assert dismissed.json()["advisor_reply"] is None


def cart_output(changes, quote, days=None, intent="ADJUST_CART"):
    return ProviderResult(
        payload=json.dumps(
            {
                "intent": intent,
                "fields": [],
                "budget": None,
                "cart": {"changes": changes, "days": days, "quote": quote},
            },
            ensure_ascii=False,
        )
    )


def test_cart_request_becomes_a_proposal_and_changes_nothing_on_the_server(setup):
    service, sid = setup
    initial = ready(service, sid)
    before = service.get(sid)
    line = initial["daily_plan"]["lines"][0]
    text = f"不要{line['name']}了"
    change = {"action": "remove", "product_id": line["sku_id"], "quantity": None, "quote": text}
    view, _, _, _ = send(service, sid, cart_output([change], text, days=60), text)
    reply = view["advisor_reply"]
    assert reply["kind"] == "cart"
    assert reply["proposed_cart"]["remove"] == [line["sku_id"]]
    assert reply["proposed_cart"]["days"] == 60
    assert reply["proposed_cart"]["names"] == {line["sku_id"]: line["name"]}
    assert view["current_run_id"] == initial["id"]
    assert view["constraints"] == before["constraints"]
    assert view["assessment"]["profile"]["version"] == before["assessment"]["profile"]["version"]


def test_cart_request_for_a_product_not_in_the_pack_lists_what_is_there(setup):
    service, sid = setup
    initial = ready(service, sid)
    text = "把鱼油去掉"
    change = {"action": "remove", "product_id": "not_in_pack", "quantity": None, "quote": text}
    view, _, _, _ = send(service, sid, cart_output([change], text), text)
    assert view["advisor_reply"]["kind"] == "clarification"
    assert initial["daily_plan"]["lines"][0]["name"] in view["advisor_reply"]["message"]
    assert view["advisor_reply"]["proposed_cart"] is None


def test_cart_request_before_a_pack_explains_and_a_bad_quote_is_rejected(setup):
    service, sid = setup
    text = "把镁去掉"
    change = {"action": "remove", "product_id": "mock_magnesium", "quantity": None, "quote": text}
    view, _, _, _ = send(service, sid, cart_output([change], text), text)
    assert view["advisor_reply"]["kind"] == "clarification"
    assert "还没有营养包" in view["advisor_reply"]["message"]
    ready(service, sid)
    view, _, _, _ = send(service, sid, cart_output([change], "别的话"), text)
    assert (view["advisor_reply"] or {}).get("kind") != "cart"


def test_cart_requests_see_the_current_pack(setup):
    service, sid = setup
    initial = ready(service, sid)
    seen = {}

    class Spy(Provider):
        def extract(self, context):
            seen["pack"] = context.pack
            return super().extract(context)

    advisor = AdvisorService(service, Spy(output()), AdvisorPrompt(service.bundle))
    advisor.send(sid, ExtractProfileRequest(**command_data(service, sid), text="为什么推荐这些？"))
    assert seen["pack"] == [
        {"sku_id": line["sku_id"], "name": line["name"]} for line in initial["daily_plan"]["lines"]
    ]


def test_manual_cart_addition_is_visible_to_chat_and_can_be_removed(setup):
    service, sid = setup
    run = ready(service, sid)
    item = next(p for p in service.bundle.catalog.products if p.id == "mock_omega3_algae")
    text = "把我刚才手动加的藻油移除"
    request = AdvisorMessageRequest(
        **command_data(service, sid), text=text, cart_run_id=run["id"],
        cart_added=[item.id], cart_skipped=["mock_omega3_fish"],
    )
    change = {"action": "remove", "product_id": item.id, "quantity": None, "quote": text}
    view, *_ = send(service, sid, cart_output([change], text), text, request)
    assert view["advisor_reply"]["proposed_cart"]["remove"] == [item.id]
    assert item.name in view["advisor_reply"]["cart_item_names"]
    assert view["current_run_id"] == run["id"]
