"""AI and form answers share branching, validation, evidence and report semantics."""

import json

import pytest

from app.contracts import load_bundle
from app.domain.runtime import (
    AdvisorMessageRequest,
    AdvisorReplyRequest,
    Command,
    WellnessAnswerRequest,
)
from app.language.advisor import AdvisorPrompt, AdvisorService, MockAdvisorProvider
from app.language.answers import AnswerService
from app.language.contracts import ProviderResult
from app.replay import command_data
from app.repository import ServiceError
from app.service import AssessmentService
from app.services.wellness import CATALOG


class Provider:
    name, model, timeout_seconds = "test", "fixture", 1

    def __init__(self, result):
        self.result, self.context = result, None

    def extract(self, context):
        self.context = context
        return self.result


@pytest.fixture
def setup(tmp_path, repository_factory):
    service = AssessmentService(repository_factory(tmp_path / "guided.sqlite"), load_bundle())
    return service, service.create()["assessment"]["session_id"]


def form(service, sid, qid, value):
    survey = service.get(sid)["wellness"]
    return service.answer_wellness(
        sid,
        WellnessAnswerRequest(
            **command_data(service, sid),
            schema_version=survey["schema_version"],
            base_wellness_revision=survey["revision"],
            question_id=qid,
            value=value,
        ),
    )


def ai(
    service,
    sid,
    qid,
    value,
    *,
    status="known",
    quote=None,
    payload_id=None,
    intent="UPDATE_PROFILE",
    provider=None,
    text="测试用户的明确回答",
):
    output = {
        "intent": intent,
        "fields": [],
        "budget": None,
        "wellness_answer": {
            "question_id": payload_id or qid,
            "value": value,
            "status": status,
            "quote": quote if quote is not None else text,
        }
        if intent in {"UPDATE_PROFILE", "EDIT_ANSWER"}
        else None,
    }
    provider = provider or Provider(ProviderResult(payload=json.dumps(output)))
    advisor = AdvisorService(service, provider, AdvisorPrompt(service.bundle))
    command = AdvisorMessageRequest(
        **command_data(service, sid),
        text=text,
        interaction_mode="conversation",
        wellness_question_id=qid,
        base_wellness_revision=service.get(sid)["wellness"]["revision"],
    )
    return advisor.send(sid, command), advisor, command, provider


@pytest.mark.parametrize("goal", list(CATALOG["goals"]))
def test_all_goal_branches_and_option_sets_match_between_modes(setup, goal):
    service, sid = setup
    standard = service.create()["assessment"]["session_id"]
    v, _, _, _ = ai(service, sid, "goals", [goal])
    s = form(service, standard, "goals", [goal])
    assert v["wellness"] == s["wellness"]
    branch = [q for q in v["wellness"]["questions"] if q.get("goal")]
    assert branch and {q["goal"] for q in branch} == {goal}
    for q in branch:
        value = [next(iter(q["options"]))] if q["kind"] == "multi" else next(iter(q["options"]))
        v, _, _, _ = ai(service, sid, q["id"], value)
        s = form(service, standard, q["id"], value)
        assert v["wellness"] == s["wellness"]


def test_numeric_core_and_supplemental_answers_share_state_and_audit(setup):
    service, sid = setup
    v, advisor, command, _ = ai(service, sid, "age", 26)
    assert v["wellness"]["answers"]["age"] == 26
    assert v["assessment"]["profile"]["fields"]["age"]["confirmed"]
    assert advisor.send(sid, command) == v
    form(service, sid, "sex", "0")
    v, _, _, _ = ai(service, sid, "height", 175.5)
    form(service, sid, "weight", 70)
    v = service.get(sid)
    assert v["wellness"]["report"]["bmi"] == 22.7
    assert "medications" not in v["assessment"]["profile"]["fields"]
    events = service.audit(sid)["events"]
    assert len([e for e in events if e["kind"] == "conversation_input_applied"]) == 2
    event = next(e for e in events if e["kind"] == "wellness_answered")
    assert event["payload"]["source"] == "free_text"
    assert event["payload"]["raw_text"] == command.text


def test_converted_height_echoes_saved_value_and_preserves_original_evidence(setup):
    service, sid = setup
    form(service, sid, "age", 26)
    form(service, sid, "sex", "0")
    v, advisor, command, _ = ai(service, sid, "height", 185.4, text="6’1")
    assert v["wellness"]["answers"]["height"] == 185.4
    assert v["wellness"]["next_question_id"] == "weight"
    assert "185.4cm" in v["advisor_reply"]["message"]
    assert not v["advisor_reply"]["can_stream"]
    assert advisor.send(sid, command) == v
    events = service.audit(sid)["events"]
    applied = [e for e in events if e["kind"] == "conversation_input_applied"]
    assert len(applied) == 1
    assert applied[0]["payload"]["quotes"] == {"height": "6’1"}
    form(service, sid, "weight", 75)
    assert service.get(sid)["wellness"]["report"]["bmi"] == 21.8


@pytest.mark.parametrize(
    "qid,value,extra",
    [
        ("age", True, {}),
        ("age", 26.5, {}),
        ("age", -1, {}),
        ("age", 26, {"quote": "没有说过的话"}),
        ("age", 26, {"payload_id": "weight"}),
        ("sex", "unknown_key", {}),
        ("medications", ["none", "antibiotics"], {}),
    ],
)
def test_invalid_ai_never_pollutes_either_model(setup, qid, value, extra):
    service, sid = setup
    before = service.get(sid)
    v, _, _, _ = ai(service, sid, qid, value, **extra)
    assert v["input_review"]["reason_code"] == "INVALID_OUTPUT"
    assert v["wellness"] == before["wellness"]
    assert v["assessment"]["profile"] == before["assessment"]["profile"]


def test_ambiguity_and_question_explanations_do_not_fill_or_advance(setup):
    service, sid = setup
    v, _, _, _ = ai(service, sid, "height", None, status="ambiguous")
    assert "height" not in v["wellness"]["answers"]
    assert "明确" in v["advisor_reply"]["message"]
    v, _, _, provider = ai(service, sid, "height", None, intent="UNKNOWN")
    assert v["advisor_reply"]["can_stream"]
    assert provider.context.wellness_question["id"] == "height"
    with service.repository.transaction(write=False) as work:
        context = AnswerService(service, None)._context(work, work.load(sid), "是什么意思")
    assert context["current_context"]["wellness_question"]["id"] == "height"
    assert (
        context["current_context"]["active_question"] == provider.context.wellness_question["text"]
    )


def test_conflict_is_restorable_and_requires_explicit_resolution(setup):
    service, sid = setup
    form(service, sid, "height", 175)
    v, advisor, _, _ = ai(service, sid, "height", 180)
    assert v["wellness"]["answers"]["height"] == 175
    assert v["advisor_reply"]["proposed_wellness_value"] == 180
    assert service.get(sid)["advisor_reply"] == v["advisor_reply"]
    with pytest.raises(ServiceError):
        form(service, sid, "weight", 70)
    with pytest.raises(ServiceError):
        service.generate(sid, Command(**command_data(service, sid)))
    advisor.dismiss(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=v["advisor_reply"]["id"])
    )
    assert service.get(sid)["wellness"]["answers"]["height"] == 175
    ai(service, sid, "height", 180)
    v = form(service, sid, "height", 180)
    assert v["wellness"]["answers"]["height"] == 180
    assert v["advisor_reply"] is None


def test_changed_goal_and_diet_recompute_followups_without_guessing(setup):
    service, sid = setup
    ai(service, sid, "goals", ["sleep"])
    ai(service, sid, "sleep_onset", "yes")
    ai(service, sid, "goals", ["brain"])
    v = form(service, sid, "goals", ["brain"])
    assert "sleep_onset" not in v["wellness"]["answers"]
    assert all(q.get("goal") != "sleep" for q in v["wellness"]["questions"])
    v, _, _, _ = ai(service, sid, "diet_habit", "vegan")
    assert "fish_frequency" not in [q["id"] for q in v["wellness"]["questions"]]
    with pytest.raises(ServiceError):
        ai(service, sid, "sleep_onset", "yes")
    v = form(service, sid, "goals", ["sleep"])
    assert v["wellness"]["answers"]["sleep_onset"] == "yes"


def test_stale_noncore_revision_and_provider_failure_stay_safe(setup):
    service, sid = setup
    _, advisor, command, provider = ai(service, sid, "height", 175)
    stale = command.model_copy(update={"request_id": "new-request"})
    with pytest.raises(ServiceError, match="问卷已更新"):
        advisor.send(sid, stale)
    v, _, _, _ = ai(
        service,
        sid,
        "weight",
        None,
        provider=Provider(ProviderResult(reason_code="PROVIDER_TIMEOUT")),
    )
    assert v["input_review"]["status"] == "fallback"
    assert "weight" not in v["wellness"]["answers"]


def test_mock_questionnaire_fixture_is_truthful(setup):
    service, sid = setup
    advisor = AdvisorService(
        service, MockAdvisorProvider(service.bundle), AdvisorPrompt(service.bundle)
    )
    v = advisor.send(
        sid,
        AdvisorMessageRequest(
            **command_data(service, sid),
            text="我26岁",
            interaction_mode="conversation",
            wellness_question_id="age",
            base_wellness_revision=0,
        ),
    )
    assert v["wellness"]["answers"]["age"] == 26


def test_mixed_entry_completion_restores_and_generates_same_report_and_pack(
    setup, reopen_repository
):
    from tests.test_wellness import complete

    service, sid = setup
    standard = service.create()["assessment"]["session_id"]
    reference = complete(service, standard)
    answers = reference["wellness"]["answers"]
    for index in range(100):
        survey = service.get(sid)["wellness"]
        if survey["complete"]:
            break
        qid = survey["next_question_id"]
        if index % 2:
            ai(service, sid, qid, answers[qid])
        else:
            form(service, sid, qid, answers[qid])
    else:
        pytest.fail("Mixed-entry questionnaire did not complete")
    assert service.get(sid)["wellness"] == reference["wellness"]
    restarted = AssessmentService(reopen_repository(service.repository), service.bundle)
    assert restarted.get(sid) == service.get(sid)
    mixed_run = restarted.generate(sid, Command(**command_data(restarted, sid)))["run"]
    standard_run = service.generate(standard, Command(**command_data(service, standard)))["run"]
    for key in ("selected_product_ids", "total_monthly_cost_cents", "total_daily_demo_units"):
        assert mixed_run[key] == standard_run[key]

    def decisions(run):
        return [
            {key: value for key, value in line.items() if key != "evidence_ids"}
            for line in run["daily_plan"]["lines"]
        ]

    assert decisions(mixed_run) == decisions(standard_run)


def test_supplemental_answer_preserves_existing_pack_in_both_modes(setup):
    from tests.test_wellness import complete

    service, sid = setup
    standard = service.create()["assessment"]["session_id"]
    for session_id in (sid, standard):
        complete(service, session_id)
        service.generate(session_id, Command(**command_data(service, session_id)))
        # An older completed profile may not have this supplemental report answer.
        with service.repository.transaction() as work:
            state = work.load(session_id)
            state.wellness_answers.pop("height", None)
            work.save(state)
    original = service.get(sid)["current_run_id"]
    v, _, _, _ = ai(service, sid, "height", 175)
    s = form(service, standard, "height", 175)
    assert v["current_run_id"] == original
    assert s["current_run_id"] is not None
    assert v["wellness"]["answers"] == s["wellness"]["answers"]
    assert v["wellness"]["report"]["bmi"] == s["wellness"]["report"]["bmi"]


def before_fruit(service, sid):
    from tests.test_wellness import complete

    reference = service.create()["assessment"]["session_id"]
    answers = complete(service, reference)["wellness"]["answers"]
    while (qid := service.get(sid)["wellness"]["next_question_id"]) != "fruit":
        form(service, sid, qid, "plant" if qid == "diet_habit" else answers[qid])


def test_explicit_diet_correction_saves_once_then_resumes_fruit(setup):
    service, sid = setup
    before_fruit(service, sid)
    before = service.get(sid)
    v, advisor, command, provider = ai(
        service,
        sid,
        "fruit",
        "balanced",
        intent="EDIT_ANSWER",
        payload_id="diet_habit",
        text="我要修改上一题答案，我什么都吃",
    )
    context = provider.context.wellness_question
    assert context["previous_question_id"] == "diet_habit"
    diet = next(q for q in context["answered_questions"] if q["id"] == "diet_habit")
    assert diet["saved_answer"] == "plant" and "balanced" in diet["options"]
    assert v["wellness"]["revision"] == before["wellness"]["revision"] + 1
    assert v["advisor_reply"]["wellness_question_id"] == "diet_habit"
    assert v["advisor_reply"]["proposed_wellness_value"] is None
    assert "偏素食" in v["advisor_reply"]["message"]
    assert "荤素均衡" in v["advisor_reply"]["message"]
    assert not v["advisor_reply"]["can_stream"]
    assert advisor.send(sid, command) == v
    assert service.get(sid)["advisor_reply"] == v["advisor_reply"]
    assert v["wellness"]["answers"]["diet_habit"] == "balanced"
    assert "fruit" not in v["wellness"]["answers"]
    assert v["wellness"]["next_question_id"] == "fruit"
    assert v["advisor_reply"]["kind"] == "profile"
    event = [e for e in service.audit(sid)["events"] if e["kind"] == "wellness_answered"][-1]
    assert event["payload"]["question_id"] == "diet_habit"


def test_previous_correction_can_be_kept_or_clarified_without_changing_answers(setup):
    service, sid = setup
    form(service, sid, "diet_habit", "plant")
    v, advisor, _, _ = ai(service, sid, "diet_habit", "balanced")
    advisor.dismiss(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=v["advisor_reply"]["id"])
    )
    v, _, _, _ = ai(
        service,
        sid,
        "fruit",
        None,
        status="ambiguous",
        intent="EDIT_ANSWER",
        payload_id="diet_habit",
    )
    assert v["advisor_reply"]["wellness_question_id"] == "diet_habit"
    assert v["advisor_reply"]["proposed_wellness_value"] is None
    assert not v["advisor_reply"]["can_stream"]
    assert v["wellness"]["answers"]["diet_habit"] == "plant"
    assert "fruit" not in v["wellness"]["answers"]


@pytest.mark.parametrize(
    "target,value", [("height", 180), ("sleep_onset", "yes"), ("diet_habit", "invented")]
)
def test_edit_target_must_be_saved_applicable_and_valid(setup, target, value):
    service, sid = setup
    form(service, sid, "diet_habit", "plant")
    before = service.get(sid)
    v, _, _, _ = ai(service, sid, "fruit", value, intent="EDIT_ANSWER", payload_id=target)
    assert v["input_review"]["reason_code"] == "INVALID_OUTPUT"
    assert v["wellness"] == before["wellness"]


def test_unrecognized_edit_does_not_stream_a_false_saved_claim(setup):
    service, sid = setup
    form(service, sid, "diet_habit", "plant")
    v, _, _, _ = ai(service, sid, "fruit", None, intent="UNKNOWN", text="我要修改之前那个答案")
    assert "还没有保存" in v["advisor_reply"]["message"]
    assert not v["advisor_reply"]["can_stream"]
    assert v["wellness"]["answers"]["diet_habit"] == "plant"


def test_same_answer_edit_resolves_without_a_stuck_clarification(setup):
    service, sid = setup
    before_fruit(service, sid)
    before = service.get(sid)["wellness"]
    v, _, _, _ = ai(service, sid, "fruit", "plant", intent="EDIT_ANSWER", payload_id="diet_habit")
    assert v["wellness"] == before
    assert v["advisor_reply"]["kind"] == "profile"
    assert v["advisor_reply"]["proposed_wellness_value"] is None
    assert not v["advisor_reply"]["can_stream"]


def test_explicit_goal_correction_recomputes_followups(setup):
    service, sid = setup
    form(service, sid, "goals", ["sleep"])
    form(service, sid, "sleep_onset", "yes")
    v, _, _, _ = ai(service, sid, "fruit", ["brain"], intent="EDIT_ANSWER", payload_id="goals")
    assert v["advisor_reply"]["proposed_wellness_value"] is None
    assert "sleep_onset" not in v["wellness"]["answers"]
    assert all(q.get("goal") != "sleep" for q in v["wellness"]["questions"])
    assert any(q.get("goal") == "brain" for q in v["wellness"]["questions"])


def test_explicit_age_correction_updates_profile_once_and_invalidates_old_run(setup):
    from tests.test_wellness import complete

    service, sid = setup
    complete(service, sid)
    form(service, sid, "age", 26)
    run = service.generate(sid, Command(**command_data(service, sid)))["run"]
    before = service.get(sid)
    v, advisor, command, _ = ai(
        service,
        sid,
        "fruit",
        28,
        intent="EDIT_ANSWER",
        payload_id="age",
        text="我要修改一下我的信息，我其实28岁了",
    )
    assert v["wellness"]["answers"]["age"] == 28
    assert v["assessment"]["profile"]["fields"]["age"]["value"] == 28
    assert v["assessment"]["profile"]["version"] == before["assessment"]["profile"]["version"] + 1
    assert v["current_run_id"] is None
    assert v["advisor_reply"]["proposed_wellness_value"] is None
    assert "26" in v["advisor_reply"]["message"] and "28" in v["advisor_reply"]["message"]
    assert advisor.send(sid, command) == v
    with service.repository.transaction(write=False) as work:
        assert any(r.id == run["id"] for r in work.runs(sid))
    applied = [e for e in service.audit(sid)["events"] if e["kind"] == "conversation_input_applied"]
    assert applied[-1]["payload"]["previous_value"] == 26


@pytest.mark.parametrize(
    "qid,old,new",
    [
        ("age", 26, 17),
        ("age", 17, 26),
        ("medications", ["none"], ["抗生素"]),
        ("pregnancy_lactation_status", "none", "pregnant"),
    ],
)
def test_safety_correction_still_requires_confirmation(setup, qid, old, new):
    service, sid = setup
    form(service, sid, qid, old)
    before = service.get(sid)
    v, _, _, _ = ai(service, sid, "fruit", new, intent="EDIT_ANSWER", payload_id=qid)
    assert v["wellness"] == before["wellness"]
    assert v["assessment"]["profile"] == before["assessment"]["profile"]
    assert v["advisor_reply"]["proposed_wellness_value"] == new


@pytest.mark.parametrize("old,new", [(["0"], ["2"]), (["2"], ["0"])])
def test_correction_to_a_derived_safety_answer_also_requires_confirmation(setup, old, new):
    service, sid = setup
    form(service, sid, "goals", ["eye"])
    form(service, sid, "eye_symptoms", old)
    before = service.get(sid)
    v, _, _, _ = ai(service, sid, "fruit", new, intent="EDIT_ANSWER", payload_id="eye_symptoms")
    assert v["wellness"] == before["wellness"]
    assert v["assessment"]["profile"] == before["assessment"]["profile"]
    assert v["advisor_reply"]["proposed_wellness_value"] == new


def test_a_question_that_mentions_changing_is_answered_not_trapped(setup):
    service, sid = setup
    form(service, sid, "diet_habit", "plant")
    v, _, _, _ = ai(
        service, sid, "fruit", None, intent="UNKNOWN",
        text="我可以在这里跟你聊天，从而修改调整我的预算、我的购物车吗？",
    )
    assert "还没有保存" not in v["advisor_reply"]["message"]
    assert v["advisor_reply"]["can_stream"]
    assert v["wellness"]["answers"]["diet_habit"] == "plant"
