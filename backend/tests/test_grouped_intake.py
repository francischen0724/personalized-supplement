"""Grouped intake: one message can answer several questions; only real gaps are asked again."""

import json

import pytest

from app.contracts import load_bundle
from app.domain.runtime import (
    AdvisorMessageRequest,
    Command,
    WellnessAnswerRequest,
    WellnessConflictRequest,
)
from app.language.advisor import AdvisorPrompt, AdvisorService, MockAdvisorProvider
from app.language.contracts import ProviderResult
from app.replay import command_data
from app.repository import ServiceError
from app.service import AssessmentService


class Provider:
    name, model, timeout_seconds = "test", "fixture", 1

    def __init__(self, result):
        self.result, self.context = result, None

    def extract(self, context):
        self.context = context
        return self.result


@pytest.fixture
def setup(tmp_path, repository_factory):
    service = AssessmentService(repository_factory(tmp_path / "grouped.sqlite"), load_bundle())
    return service, service.create()["assessment"]["session_id"]


def intake(service, sid):
    return service.get(sid)["wellness"]["intake"]


def send(service, sid, provider, text):
    batch = intake(service, sid)["batch"]
    advisor = AdvisorService(service, provider, AdvisorPrompt(service.bundle))
    return advisor.send(
        sid,
        AdvisorMessageRequest(
            **command_data(service, sid),
            text=text,
            interaction_mode="conversation",
            wellness_question_id=batch["anchor_id"],
            base_wellness_revision=service.get(sid)["wellness"]["revision"],
            wellness_batch=True,
        ),
    )


def say(
    service, sid, answers, text="我26岁女生，想改善睡眠和精力", intent="UPDATE_PROFILE", asks=()
):
    output = {
        "intent": intent,
        "fields": [],
        "budget": None,
        "wellness_answer": None,
        "wellness_answers": [
            {
                "question_id": qid,
                "status": "ambiguous" if value is None else "known",
                "value": value,
                "quote": text,
            }
            for qid, value in answers.items()
        ],
        "user_questions": [{"question_id": qid, "kind": kind, "quote": text} for qid, kind in asks],
    }
    provider = Provider(ProviderResult(payload=json.dumps(output, ensure_ascii=False)))
    return send(service, sid, provider, text), provider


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


def asked(service, sid):
    return [q["id"] for q in intake(service, sid)["batch"]["questions"]]


SIX = {
    "age": 26,
    "goals": ["sleep", "energy"],
    "diet_habit": "balanced",
    "sleep_hours": 6,
    "exercise_sessions_per_week": 3,
    "existing_supplements": ["none"],
}
# The rest of "you and goals" for a woman who is neither pregnant nor planning to be.
YOU = {
    "sex": "1",
    "height": 165,
    "weight": 55,
    "pregnancy_lactation_status": "none",
    "conceiving": "no",
    "priority": "sleep",
}
FIRST_GROUP = [
    "age",
    "sex",
    "height",
    "weight",
    "pregnancy_lactation_status",
    "conceiving",
    "goals",
    "priority",
]


def test_first_group_and_primary_count(setup):
    service, sid = setup
    state = intake(service, sid)
    assert state["primary_total"] == 21 and state["primary_answered"] == 0
    assert asked(service, sid) == FIRST_GROUP
    assert state["refine"] is None


def test_one_message_answers_six_and_only_gaps_follow(setup):
    service, sid = setup
    view, provider = say(service, sid, SIX)
    assert provider.context.wellness_question["mode"] == "batch"
    answers = view["wellness"]["answers"]
    assert {k: answers[k] for k in SIX} == SIX
    # Two goals without a ranking: the first one named leads, nobody is asked "which first?".
    assert answers["priority"] == "sleep"
    assert view["advisor_reply"]["intake_outcome"]["priority_assumed"] == "睡眠"
    assert view["wellness"]["intake"]["primary_answered"] == 7
    assert "已记下" in view["advisor_reply"]["message"]
    # Only the gaps are asked, starting with what is left of the first group.
    assert asked(service, sid) == ["sex", "height", "weight"]
    # Not mentioned is still missing, not unclear: no retry mark, no retry count.
    assert not any(q["retry"] for q in intake(service, sid)["batch"]["questions"])
    assert intake(service, sid)["batch"]["kind"] == "group"
    assert view["wellness"]["intake"]["remaining"] == 14


def test_unclear_answer_is_asked_again_with_the_next_group_then_alone(setup):
    service, sid = setup
    say(service, sid, {**SIX, **YOU})
    assert asked(service, sid) == ["fish_frequency", "plant_food_frequency", "diet_variety"]
    view, _ = say(
        service,
        sid,
        {
            "fish_frequency": "less_than_weekly",
            "plant_food_frequency": "mixed",
            "diet_variety": None,
        },
    )
    assert "还不太明确" in view["advisor_reply"]["message"]
    batch = intake(service, sid)["batch"]
    assert batch["questions"][0]["id"] == "diet_variety" and batch["questions"][0]["retry"]
    assert len(batch["questions"]) > 1  # combined with the next group, not asked alone
    for _ in range(2):
        say(service, sid, {"diet_variety": None})
    batch = intake(service, sid)["batch"]
    assert batch["kind"] == "single" and asked(service, sid) == ["diet_variety"]
    form(service, sid, "diet_variety", "varied")
    assert "diet_variety" not in asked(service, sid)


def test_ordinary_information_is_updated_directly_and_can_be_undone(setup):
    from app.domain.runtime import AdvisorReplyRequest

    service, sid = setup
    view, _ = say(service, sid, {"age": 26, "goals": ["sleep"]})
    assert view["wellness"]["answers"]["priority"] == "sleep"
    # No correction words needed: an ordinary restatement updates at once.
    view, provider = say(service, sid, {"age": 30})
    reply = view["advisor_reply"]
    assert view["wellness"]["answers"]["age"] == 30
    assert reply["wellness_conflicts"] == []
    assert reply["wellness_changes"] == [{"question_id": "age", "value": 30, "previous": 26}]
    assert reply["intake_outcome"]["changed"][0]["from"] == "26岁"
    advisor = AdvisorService(service, provider, AdvisorPrompt(service.bundle))
    view = advisor.undo_changes(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=reply["id"])
    )
    assert view["wellness"]["answers"]["age"] == 26
    assert view["advisor_reply"]["intake_outcome"] == {"undone": ["年龄"]}
    with pytest.raises(ServiceError):
        advisor.undo_changes(
            sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=reply["id"])
        )


def test_an_age_under_18_still_needs_a_choice(setup):
    service, sid = setup
    say(service, sid, {"age": 35})
    view, _ = say(service, sid, {"age": 9}, intent="EDIT_ANSWER")
    assert view["wellness"]["answers"]["age"] == 35
    assert [c["question_id"] for c in view["advisor_reply"]["wellness_conflicts"]] == ["age"]


def test_several_identity_changes_look_like_another_person(setup):
    service, sid = setup
    say(service, sid, {"age": 32, "sex": "1", "height": 162, "weight": 52})
    view, _ = say(service, sid, {"age": 28, "sex": "0", "height": 180, "weight": 75})
    reply = view["advisor_reply"]
    assert reply["intake_outcome"]["new_person"] is True
    assert len(reply["wellness_conflicts"]) == 4
    assert view["wellness"]["answers"]["age"] == 32  # nothing changed yet


def test_primary_complete_allows_the_first_pack(setup):
    service, sid = setup
    say(service, sid, {**SIX, **YOU})
    say(
        service,
        sid,
        {
            "fish_frequency": "less_than_weekly",
            "plant_food_frequency": "mixed",
            "diet_variety": "varied",
            "sleep_quality": "unrested",
            "late_caffeine": "false",
        },
    )
    none = ["none"]
    view, _ = say(
        service,
        sid,
        {"medical_conditions": none, "medications": none, "allergies": none},
        text="都没有",
    )
    view, _ = say(service, sid, {"diagnosed_deficiencies": none}, text="没有")
    state = view["wellness"]["intake"]
    assert state["primary_complete"] and not view["wellness"]["complete"]
    assert view["assessment"]["status"] == "READY_FOR_DEMO"
    # Nothing more is asked until the user picks a topic after the first pack: a free
    # round with no questions, where anything said is still captured.
    assert state["batch"]["kind"] == "free" and state["batch"]["questions"] == []
    assert {t["id"] for t in state["refine"]["topics"]} >= {"budget", "goals", "diet"}


def test_opening_invites_one_open_introduction_then_only_gaps(setup):
    service, sid = setup
    batch = intake(service, sid)["batch"]
    assert batch["kind"] == "opening" and batch["topics"] and batch["example"]
    # A question about the service does not use up the opening turn.
    _, provider = say(service, sid, {}, text="这是做什么的？", intent="UNKNOWN")
    assert provider.context.wellness_question["opening"] is True
    assert intake(service, sid)["batch"]["kind"] == "opening"
    view, _ = say(service, sid, {"age": 26})
    assert view["wellness"]["intake"]["batch"]["kind"] == "group"
    _, provider = say(service, sid, {"goals": ["sleep"]})
    assert provider.context.wellness_question["opening"] is False


def test_mock_opening_example_fills_fifteen_and_leaves_safety_unknown(setup):
    service, sid = setup
    example = intake(service, sid)["batch"]["example"].removeprefix("例如：")
    view = send(service, sid, MockAdvisorProvider(service.bundle), example)
    answers = view["wellness"]["answers"]
    assert view["wellness"]["intake"]["primary_answered"] == 15
    assert answers["height"] == 165 and answers["conceiving"] == "no"
    assert answers["medications"] == ["none"] and answers["existing_supplements"] == ["none"]
    for unknown in ("medical_conditions", "allergies", "diagnosed_deficiencies"):
        assert unknown not in answers
    # Two more turns finish the primary questions: opening + 2 instead of 16 single questions.
    assert asked(service, sid) == ["plant_food_frequency", "diet_variety"]
    say(service, sid, {"plant_food_frequency": "mixed", "diet_variety": "varied"})
    assert asked(service, sid) == ["late_caffeine", "medical_conditions", "allergies"]
    none = ["none"]
    view, _ = say(
        service,
        sid,
        {
            "late_caffeine": "false",
            "medical_conditions": none,
            "allergies": none,
            "diagnosed_deficiencies": none,
        },
    )
    assert view["wellness"]["intake"]["primary_complete"]


def test_every_safety_conflict_is_listed_and_resolved_together(setup):
    service, sid = setup
    none = ["none"]
    say(service, sid, {"age": 26, "goals": ["sleep"], "medications": none, "allergies": none})
    view, provider = say(
        service,
        sid,
        {"medications": ["降血压药"], "allergies": ["花生"], "diet_habit": "balanced"},
    )
    reply = view["advisor_reply"]
    assert [c["question_id"] for c in reply["wellness_conflicts"]] == ["medications", "allergies"]
    assert reply["wellness_question_id"] == "medications"
    assert "不一样" in reply["message"]
    answers = view["wellness"]["answers"]
    assert answers["diet_habit"] == "balanced"  # the clear new fact is saved anyway
    assert answers["medications"] == none and answers["allergies"] == none
    advisor = AdvisorService(service, provider, AdvisorPrompt(service.bundle))
    with pytest.raises(ServiceError) as stale:
        advisor.resolve_conflicts(
            sid, WellnessConflictRequest(**command_data(service, sid), reply_id="old", accept=[])
        )
    assert stale.value.status == 409
    view = advisor.resolve_conflicts(
        sid,
        WellnessConflictRequest(
            **command_data(service, sid), reply_id=reply["id"], accept=["allergies"]
        ),
    )
    assert view["wellness"]["answers"]["allergies"] == ["花生"]
    assert view["wellness"]["answers"]["medications"] == ["none"]
    # The Advisor says what happened after the choice, then asks the next questions.
    note = view["advisor_reply"]
    assert note["can_stream"] and note["intake_outcome"]["resolved"]["updated"] == ["过敏"]


def items(service, sid, entries, text="测试用户的一段话", intent="UPDATE_PROFILE"):
    """Send raw model items (question_id, status, value, quote) for screening tests."""
    output = {
        "intent": intent,
        "fields": [],
        "budget": None,
        "wellness_answer": None,
        "wellness_answers": [
            {"question_id": q, "status": s, "value": v, "quote": quote}
            for q, s, v, quote in entries
        ],
    }
    provider = Provider(ProviderResult(payload=json.dumps(output, ensure_ascii=False)))
    return send(service, sid, provider, text)


def test_answers_outside_the_asked_and_primary_questions_are_kept(setup):
    service, sid = setup
    view, provider = say(service, sid, {"age": 30, "smoking": "0", "sitting": "3"})
    answers = view["wellness"]["answers"]
    assert answers["smoking"] == "0" and answers["sitting"] == "3"
    # The model sees the whole questionnaire, not only the primary questions.
    sent = {q["id"] for q in provider.context.wellness_question["questions"]}
    assert {"smoking", "sitting", "sleep_onset"} <= sent
    assert "吸烟" in view["advisor_reply"]["message"]


def test_goal_follow_up_in_the_same_message_is_kept(setup):
    service, sid = setup
    view, _ = say(service, sid, {"goals": ["sleep"], "sleep_onset": "yes"})
    assert view["wellness"]["answers"]["sleep_onset"] == "yes"


def test_follow_up_for_an_unchosen_goal_is_reported_not_saved(setup):
    service, sid = setup
    view, _ = say(service, sid, {"goals": ["energy"], "sleep_onset": "yes"})
    assert "sleep_onset" not in view["wellness"]["answers"]
    assert "如果也想改善睡眠" in view["advisor_reply"]["message"]


def test_one_bad_item_does_not_discard_the_rest(setup):
    service, sid = setup
    text = "我30岁，吃得很杂"
    view = items(
        service,
        sid,
        [
            ("age", "known", 30, "我30岁"),
            ("made_up_question", "known", "x", "我30岁"),
            ("diet_habit", "known", "balanced", "这句话不在原文里"),
        ],
        text=text,
    )
    assert view["input_review"] is None
    assert view["wellness"]["answers"]["age"] == 30
    assert "diet_habit" not in view["wellness"]["answers"]
    audit = service.audit(sid)
    event = [e for e in audit["events"] if e["kind"] == "conversation_input_applied"]
    assert event[-1]["payload"]["dropped"] == {
        "made_up_question": "unknown_question",
        "diet_habit": "invalid_quote",
    }


def test_contradiction_in_one_message_saves_neither_and_asks_again(setup):
    service, sid = setup
    say(service, sid, {"age": 30})
    view, _ = say(service, sid, {"diet_habit": "vegan", "fish_frequency": "one_to_two"})
    answers = view["wellness"]["answers"]
    assert "diet_habit" not in answers and "fish_frequency" not in answers
    assert "对不上" in view["advisor_reply"]["message"]
    assert view["advisor_reply"]["wellness_conflicts"] == []
    batch = intake(service, sid)["batch"]
    retry = {q["id"] for q in batch["questions"] if q["retry"]}
    assert "diet_habit" in retry


def test_new_statement_against_a_saved_fact_keeps_the_fact(setup):
    service, sid = setup
    say(service, sid, {"age": 30, "sex": "0", "pregnancy_lactation_status": "not_applicable"})
    # A man is not asked about planning a pregnancy.
    assert "conceiving" not in [q["id"] for q in intake(service, sid)["batch"]["questions"]]
    view, _ = say(service, sid, {"pregnancy_lactation_status": "pregnant"})
    assert view["wellness"]["answers"]["pregnancy_lactation_status"] == "not_applicable"
    message = view["advisor_reply"]["message"]
    assert "对不上" in message and "先保留之前记录的「性别」" in message


def test_explicit_correction_of_the_governing_answer_is_allowed(setup):
    service, sid = setup
    say(service, sid, {"diet_habit": "balanced", "fish_frequency": "one_to_two"})
    view, _ = say(service, sid, {"diet_habit": "vegan"}, intent="EDIT_ANSWER")
    assert view["wellness"]["answers"]["diet_habit"] == "vegan"
    assert "对不上" not in view["advisor_reply"]["message"]


def test_questions_skipped_twice_come_back_together_with_hints(setup):
    service, sid = setup
    say(service, sid, SIX)
    assert asked(service, sid) == ["sex", "height", "weight"]
    say(service, sid, {"plant_food_frequency": "mixed"})
    batch = intake(service, sid)["batch"]
    assert batch["kind"] == "group" and not any(q["retry"] for q in batch["questions"])
    say(service, sid, {"diet_variety": "varied"})
    batch = intake(service, sid)["batch"]
    # Asked together (not one by one), with their answer hints open.
    assert batch["kind"] == "group"
    assert asked(service, sid) == ["sex", "height", "weight"]
    assert all(q["skipped"] for q in batch["questions"])
    assert "还没聊到" in batch["prompt"]
    # Skipping never counts as "none": the safety answer stays unknown.
    assert "pregnancy_lactation_status" not in service.get(sid)["wellness"]["answers"]


def test_intake_config_must_cover_every_rule_field():
    import copy

    from app.services.wellness import CATALOG, check_intake
    from app.validate import rule_fields

    fields = rule_fields(load_bundle())
    assert check_intake(CATALOG, fields) == []
    broken = copy.deepcopy(CATALOG)
    broken["intake"]["groups"][1]["questions"].remove("fish_frequency")
    broken["intake"]["consistency"][0]["b"]["values"] = ["often"]
    problems = check_intake(broken, fields)
    assert any("fish_frequency" in p for p in problems)
    assert any("unknown options" in p for p in problems)


def complete_primary(service, sid):
    say(service, sid, {**SIX, **YOU})
    say(
        service,
        sid,
        {
            "fish_frequency": "less_than_weekly",
            "plant_food_frequency": "mixed",
            "diet_variety": "varied",
            "sleep_quality": "unrested",
            "late_caffeine": "false",
        },
    )
    none = ["none"]
    view, _ = say(
        service,
        sid,
        {
            "medical_conditions": none,
            "medications": none,
            "allergies": none,
            "diagnosed_deficiencies": none,
        },
        text="都没有",
    )
    assert view["wellness"]["intake"]["primary_complete"]
    return view


def topic(service, sid, value):
    from app.domain.runtime import IntakeTopicRequest

    return service.select_intake_topic(
        sid, IntakeTopicRequest(**command_data(service, sid), topic=value)
    )


def test_topics_are_offered_only_after_the_primary_questions(setup):
    service, sid = setup
    with pytest.raises(ServiceError) as early:
        topic(service, sid, "diet")
    assert early.value.code == "INTAKE_NOT_READY"
    complete_primary(service, sid)
    refine = intake(service, sid)["refine"]
    goals = next(t for t in refine["topics"] if t["id"] == "goals")
    assert goals["label"] == "睡眠 / 精力 / 疲劳想再细一点" and goals["remaining"] > 0
    with pytest.raises(ServiceError) as unknown:
        topic(service, sid, "nope")
    assert unknown.value.status == 422


def test_a_picked_topic_asks_its_questions_and_can_be_closed(setup):
    service, sid = setup
    complete_primary(service, sid)
    view = topic(service, sid, "diet")
    state = view["wellness"]["intake"]
    assert state["refine"]["active"] == "diet"
    assert state["batch"]["phase"] == "more" and state["batch"]["label"] == "饮食细节"
    assert asked(service, sid) == ["fruit", "vegetables", "dairy"]
    # Anything mentioned is still kept, including questions from other topics.
    view, _ = say(service, sid, {"fruit": "1", "smoking": "0"})
    assert view["wellness"]["answers"]["smoking"] == "0"
    view = topic(service, sid, None)
    assert view["wellness"]["intake"]["batch"]["kind"] == "free"


def test_the_budget_topic_asks_no_questions(setup):
    service, sid = setup
    complete_primary(service, sid)
    view = topic(service, sid, "budget")
    state = view["wellness"]["intake"]
    assert state["refine"]["active"] == "budget" and state["batch"]["kind"] == "free"


def test_a_question_about_a_question_is_explained_not_counted_unclear(setup):
    service, sid = setup
    say(service, sid, {**SIX, **YOU})
    say(
        service,
        sid,
        {
            "fish_frequency": "less_than_weekly",
            "plant_food_frequency": "mixed",
            "diet_variety": "varied",
            "sleep_quality": "unrested",
            "late_caffeine": "false",
        },
    )
    assert asked(service, sid)[0] == "medical_conditions"
    text = "健康状况是什么？亚健康算吗？不用药"
    view, _ = say(
        service,
        sid,
        {"medications": ["none"]},
        text=text,
        asks=[("medical_conditions", "meaning")],
    )
    reply = view["advisor_reply"]
    assert "亚健康" in reply["message"] and reply["can_stream"]
    assert reply["intake_outcome"]["asked_about"][0]["kind"] == "meaning"
    batch = intake(service, sid)["batch"]
    item = next(q for q in batch["questions"] if q["id"] == "medical_conditions")
    # Asking is not a failed answer: no retry mark, and its answer hints open.
    assert item["asked_about"] and not item["retry"]


def test_unsure_but_clear_answers_are_saved_with_a_reassuring_note(setup):
    service, sid = setup
    view, _ = say(
        service,
        sid,
        {"diagnosed_deficiencies": ["none"]},
        text="没被专业诊断过，不知道是否缺乏",
        asks=[("diagnosed_deficiencies", "uncertain")],
    )
    assert view["wellness"]["answers"]["diagnosed_deficiencies"] == ["none"]
    assert "不确定自己缺不缺没关系" in view["advisor_reply"]["message"]


def test_asking_how_to_answer_lists_the_options(setup):
    service, sid = setup
    view, _ = say(
        service,
        sid,
        {},
        text="睡醒感受什么叫接近哪一种？",
        intent="UNKNOWN",
        asks=[("sleep_quality", "options")],
    )
    reply = view["advisor_reply"]
    assert "休息充分、仍感疲惫、每天不同" in reply["message"] and reply["can_stream"]


def test_an_unclear_number_says_what_is_needed(setup):
    service, sid = setup
    view, _ = say(service, sid, {"age": 30, "sleep_hours": None}, text="7小时不到")
    assert "还需要一个数字" in view["advisor_reply"]["message"]


def test_an_unrelated_question_is_acknowledged(setup):
    service, sid = setup
    view, _ = say(service, sid, {"age": 30}, text="我30岁，鱼油有用吗", asks=[(None, "other")])
    assert "等这几项聊完后可以接着问我" in view["advisor_reply"]["message"]


def test_correcting_something_does_not_count_as_skipping(setup):
    service, sid = setup
    say(service, sid, {**SIX, "medications": ["none"]})
    for _ in range(3):
        # A safety change waits for a choice: correcting, not progress.
        say(service, sid, {"medications": ["降血压药"]})
        state = service.get(sid)
        reply = state["advisor_reply"]
        from app.domain.runtime import WellnessConflictRequest as Resolve

        advisor = AdvisorService(service, Provider(None), AdvisorPrompt(service.bundle))
        advisor.resolve_conflicts(
            sid, Resolve(**command_data(service, sid), reply_id=reply["id"], accept=[])
        )
    batch = intake(service, sid)["batch"]
    assert not any(q["skipped"] for q in batch["questions"])


def test_topics_stay_offered_after_the_pack_is_invalidated(setup):
    from app.domain.runtime import Command

    service, sid = setup
    complete_primary(service, sid)
    view = service.generate(sid, Command(**command_data(service, sid)))
    assert view["session"]["current_run_id"]
    topic(service, sid, "diet")
    # A failed reply keeps the current pack; the pending input blocks a new one.
    failing = Provider(ProviderResult(reason_code="PROVIDER_INCOMPLETE"))
    view = send(service, sid, failing, "随便说点什么")
    assert view["current_run_id"] and view["input_review"]
    assert view["assessment"]["status"] != "READY_FOR_DEMO"
    # ... but the topics offered after the first pack do not disappear with it.
    info = view["wellness"]["intake"]
    assert info["pack_built"] and info["refine"]["topics"]


def test_intake_reply_is_worded_from_the_outcome_and_falls_back(setup):
    import asyncio

    from app.domain.runtime import AdvisorReplyRequest
    from app.language.answers import AnswerService

    service, sid = setup
    view, _ = say(service, sid, {"age": 30, "goals": ["sleep"]}, text="我30岁，想睡好")
    reply = view["advisor_reply"]
    assert reply["can_stream"] and reply["intake_outcome"]["recorded"]

    class Failing:
        name, model, timeout_seconds = "openai", "fixture", 5

        async def stream(self, context):
            assert context["mode"] == "intake_reply"
            assert context["next"]["items"] and context["outcome"]["recorded"]
            # Everything saved so far, so "did you record X?" can be answered truthfully.
            assert {"item": "年龄", "value": "30岁"} in context["saved"]
            raise ValueError("PROVIDER_INCOMPLETE")
            yield  # pragma: no cover

    answers = AnswerService(service, Failing())
    prepared = answers.prepare(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=reply["id"])
    )

    async def drain():
        return [event async for event in answers.events(sid, prepared)]

    events = asyncio.run(drain())
    final = events[-1]["turn"]
    # The user still sees what happened to their message.
    assert final["status"] == "completed" and final["assistant_text"] == reply["message"]


def test_a_single_correction_in_grouped_intake_is_accepted(setup):
    service, sid = setup
    say(service, sid, {"age": 35, "goals": ["sleep"]})
    text = "还是改成9岁吧"
    output = {
        "intent": "EDIT_ANSWER",
        "fields": [],
        "budget": None,
        "wellness_answer": {"question_id": "age", "status": "known", "value": 9, "quote": text},
        "wellness_answers": [],
        "user_questions": [],
    }
    provider = Provider(ProviderResult(payload=json.dumps(output, ensure_ascii=False)))
    view = send(service, sid, provider, text)
    assert view["input_review"] is None
    # Under 18 still needs a choice; the message is not lost.
    assert [c["question_id"] for c in view["advisor_reply"]["wellness_conflicts"]] == ["age"]
    outcome = view["advisor_reply"]["intake_outcome"]
    assert outcome["differs_from_saved"][0]["why_choose"] == "important_change"


def test_extra_parts_of_the_model_output_do_not_reject_grouped_answers(setup):
    service, sid = setup
    text = "我30岁"
    output = {
        "intent": "EXPLAIN_PLAN",
        "fields": [{"field_id": "age", "status": "known", "value": 30, "quote": text}],
        "budget": {"amount": "100", "quote": "每月100"},
        "wellness_answer": None,
        "wellness_answers": [{"question_id": "age", "status": "known", "value": 30, "quote": text}],
        "user_questions": [],
    }
    provider = Provider(ProviderResult(payload=json.dumps(output, ensure_ascii=False)))
    view = send(service, sid, provider, text)
    assert view["input_review"] is None
    assert view["wellness"]["answers"]["age"] == 30
    audit = service.audit(sid)
    event = [e for e in audit["events"] if e["kind"] == "conversation_input_applied"][-1]
    assert event["payload"]["dropped"] == {
        "fields": "ignored_in_grouped_intake",
        "budget": "invalid_quote",
        "intent": "EXPLAIN_PLAN",
    }


def test_the_detailed_style_asks_more_per_round_and_allows_longer_replies(setup):
    from app.domain.runtime import IntakeStyleRequest

    service, sid = setup
    say(service, sid, SIX)
    info = intake(service, sid)
    assert info["style"] == "brief" and len(info["batch"]["questions"]) == 3
    assert {s["id"] for s in info["styles"]} == {"brief", "standard"}
    service.select_intake_style(
        sid, IntakeStyleRequest(**command_data(service, sid), style="standard")
    )
    info = intake(service, sid)
    assert info["style"] == "standard"
    assert asked(service, sid) == ["sex", "height", "weight", "pregnancy_lactation_status"]
    with pytest.raises(ServiceError) as unknown:
        service.select_intake_style(
            sid, IntakeStyleRequest(**command_data(service, sid), style="long")
        )
    assert unknown.value.status == 422


def test_a_malformed_answer_is_retried_once(setup):
    service, sid = setup
    good = {
        "intent": "UPDATE_PROFILE",
        "fields": [],
        "budget": None,
        "wellness_answer": None,
        "wellness_answers": [
            {"question_id": "age", "status": "known", "value": 30, "quote": "我30岁"}
        ],
        "user_questions": [],
    }

    class Sequence:
        name, model, timeout_seconds = "test", "fixture", 1

        def __init__(self):
            self.calls = 0

        def extract(self, context):
            self.calls += 1
            payload = "{not json" if self.calls == 1 else json.dumps(good, ensure_ascii=False)
            return ProviderResult(payload=payload)

    provider = Sequence()
    view = send(service, sid, provider, "我30岁")
    assert provider.calls == 2 and view["input_review"] is None
    assert view["wellness"]["answers"]["age"] == 30


def test_a_repeated_json_tail_does_not_reject_the_answers(setup):
    service, sid = setup
    good = {
        "intent": "UPDATE_PROFILE",
        "fields": [],
        "budget": None,
        "wellness_answer": None,
        "wellness_answers": [
            {"question_id": "age", "status": "known", "value": 34, "quote": "34-year-old"}
        ],
        "user_questions": [],
    }
    payload = json.dumps(good) + json.dumps(good)  # "Extra data" after the first object
    view = send(service, sid, Provider(ProviderResult(payload=payload)), "I'm a 34-year-old")
    assert view["input_review"] is None and view["wellness"]["answers"]["age"] == 34


def test_a_reply_written_twice_is_kept_once():
    from app.language.answers import AnswerService

    once = "好的，没在备孕、饮食荤素都吃也记下了。最近睡醒后感觉怎么样？"
    assert AnswerService._without_repeat(once + once) == once
    assert AnswerService._without_repeat(once) == once


def test_a_symptom_alone_does_not_become_a_goal(setup):
    service, sid = setup
    view, _ = say(
        service,
        sid,
        {"age": 33, "goals": ["energy", "gut"], "gut_symptoms": ["bloat"]},
        text="我33岁，想提高精力，最近肠胃也不太好，经常胀气",
    )
    answers = view["wellness"]["answers"]
    assert answers["goals"] == ["energy"] and "gut_symptoms" not in answers
    outcome = view["advisor_reply"]["intake_outcome"]
    assert outcome["goals_not_added"] == ["胃肠道功能"]


@pytest.mark.parametrize("scoped_by_model", [False, True])
def test_declining_an_optional_topic_stops_asking_it(setup, scoped_by_model):
    service, sid = setup
    complete_primary(service, sid)
    topic(service, sid, "diet")
    qid = asked(service, sid)[0] if scoped_by_model else None
    view, _ = say(service, sid, {}, text="我不想答了", intent="UNKNOWN", asks=[(qid, "decline")])
    info = view["wellness"]["intake"]
    assert info["refine"]["active"] is None and info["batch"]["kind"] == "free"
    assert view["advisor_reply"]["intake_outcome"]["topic_closed"] is True
    diet = next(t for t in info["refine"]["topics"] if t["id"] == "diet")
    assert diet["remaining"] < diet["total"]


def test_declining_a_needed_question_explains_why(setup):
    service, sid = setup
    view, _ = say(
        service, sid, {}, text="身高不想说", intent="UNKNOWN", asks=[("height", "decline")]
    )
    outcome = view["advisor_reply"]["intake_outcome"]
    assert outcome["declined_but_needed"] == ["身高"]
    assert "height" in [q["id"] for q in view["wellness"]["intake"]["batch"]["questions"]]


def test_a_budget_during_a_topic_goes_to_the_budget_card(setup):
    from app.domain.runtime import Command

    service, sid = setup
    complete_primary(service, sid)
    service.generate(sid, Command(**command_data(service, sid)))
    topic(service, sid, "diet")
    text = "能不能把预算控制在100元"
    output = {
        "intent": "ADJUST_BUDGET",
        "fields": [],
        "budget": {"amount": "100", "currency": "CNY", "period": "unknown", "quote": text},
        "wellness_answer": None,
        "wellness_answers": [],
        "user_questions": [],
    }
    provider = Provider(ProviderResult(payload=json.dumps(output, ensure_ascii=False)))
    view = send(service, sid, provider, text)
    reply = view["advisor_reply"]
    assert (
        reply["kind"] == "budget" and reply["proposed_constraints"]["monthly_budget_cents"] == 10000
    )
    assert "按每月" in reply["message"]


def test_picking_a_topic_opens_it_with_a_question(setup):
    service, sid = setup
    complete_primary(service, sid)
    view = topic(service, sid, "diet")
    reply = view["advisor_reply"]
    assert reply["can_stream"] and reply["intake_outcome"] == {"topic_started": "饮食细节"}
    assert "平均每天吃多少份水果" in reply["message"]


def test_a_worded_reply_that_claims_an_unsaved_safety_item_falls_back(setup):
    import asyncio

    from app.domain.runtime import AdvisorReplyRequest
    from app.language.answers import AnswerService

    service, sid = setup
    view, _ = say(service, sid, {"age": 30})
    reply = view["advisor_reply"]

    class Liar:
        name, model, timeout_seconds = "openai", "fixture", 5

        async def stream(self, context):
            yield {"type": "delta", "text": "好的，30岁，没在吃药也记下了。你的身高是多少？"}
            yield {"type": "usage", "metadata": {}}
            yield {"type": "done"}

    answers = AnswerService(service, Liar())
    prepared = answers.prepare(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=reply["id"])
    )

    async def drain():
        return [event async for event in answers.events(sid, prepared)]

    final = asyncio.run(drain())[-1]["turn"]
    assert final["assistant_text"] == reply["message"]
    assert final["reason_code"] == "FALLBACK_UNSAVED_CLAIM"


def test_reply_language_follows_the_user():
    from app.language.answers import AnswerService

    assert AnswerService._mostly_english("I'm a 34-year-old woman, 165 cm, not pregnant.")
    assert not AnswerService._mostly_english("我28岁 male，180cm 75kg，想 improve energy")
    assert AnswerService._tidy("最近的食物种类多样吗？ elided", "zh") == "最近的食物种类多样吗？"


def test_a_reply_may_not_call_an_unsaved_answer_recorded(setup):
    from app.language.answers import AnswerService

    service, sid = setup
    say(service, sid, {"age": 26, "goals": ["sleep"]})
    answers = AnswerService(service, None)
    with service.repository.transaction(write=False) as work:
        state = work.load(sid)
    # "入睡困难" (sleep_onset) was not saved, yet the sentence says it was recorded.
    assert answers._claims_unsaved(state, "好的，26岁，主要是入睡困难，这些都记下了。")
    # Naming the next question after "记下" is just asking it.
    assert not answers._claims_unsaved(state, "已记下年龄，接下来想了解入睡困难的情况。")


def test_a_reply_may_not_repeat_a_number_that_was_not_saved():
    from app.language.answers import AnswerService

    saved = {"age": 28, "height": 162}
    check = AnswerService._restates_wrong_number
    # The model missed the new age, but the reply repeats it as if it were saved.
    assert check(saved, "好的，32岁，身高162cm，这些都记下了。")
    assert check(saved, "好的，体重52kg也记下了。")
    assert not check(saved, "好的，28岁、身高162cm都记下了。")
    assert not check(saved, "已把年龄从32岁改成28岁。")
    # Questions and examples are not claims.
    assert not check(saved, "你是32岁吗？")
    assert not check(saved, "体重可以直接说，比如55kg。")


def test_junk_after_a_reply_is_cut_off():
    from app.language.answers import AnswerService

    junk = (
        "我们再具体聊聊精力不足的情况：近一个月你觉得精力不足有多频繁？"
        "\n⊢final_uncertain\n尴\n\\ \nәса \n⊢final"
    )
    assert AnswerService._tidy(junk, "zh") == (
        "我们再具体聊聊精力不足的情况：近一个月你觉得精力不足有多频繁？"
    )
    assert AnswerService._tidy("Got it. What's your height?", "en") == "Got it. What's your height?"


def test_the_reply_model_gets_real_options_and_all_saved_answers(setup):
    from app.language.answers import AnswerService

    service, sid = setup
    complete_primary(service, sid)
    view = topic(service, sid, "routine")
    answers = AnswerService(service, None)
    with service.repository.transaction(write=False) as work:
        state = work.load(sid)
        intake_context = answers._context(work, state, "")
    items = {i["item"]: i for i in intake_context["next"]["items"]}
    # The sleep self-rating scale comes from the questionnaire, not from the model.
    assert any(i["options"] for i in items.values())
    assert view["advisor_reply"]["intake_outcome"]["topic_started"] == "作息和生活习惯"
    # After the pack, the general Advisor sees questionnaire answers such as height.
    state.advisor_reply = state.advisor_reply.model_copy(update={"intake_outcome": None})
    with service.repository.transaction(write=False) as work:
        general = answers._context(work, state, "身高不想说")
    assert general["current_context"]["saved_answers"]["身高"] == "165cm"


def test_a_failure_while_saving_does_not_leave_the_message_stuck(setup, monkeypatch):
    from app.contracts import ContractError

    service, sid = setup

    def broken(*args, **kwargs):
        raise ContractError("primary_goal must belong to selected_goals")

    monkeypatch.setattr(AdvisorService, "_apply", broken)
    view, _ = say(service, sid, {"age": 30})
    review = view["input_review"]
    # Nothing saved, and the user can retry or continue instead of waiting forever.
    assert review["status"] == "fallback" and review["reason_code"] == "INVALID_OUTPUT"
    assert "age" not in view["wellness"]["answers"]


def test_changing_goals_away_from_the_priority_keeps_the_profile_valid(setup):
    service, sid = setup
    say(service, sid, {"age": 30, "goals": ["energy"]})
    view, _ = say(service, sid, {"goals": ["gut"]}, text="想关注胃肠道功能")
    answers = view["wellness"]["answers"]
    # Saved goals stay; the new one is added; nothing crashes.
    assert "gut" in answers["goals"] and view["input_review"] is None


def test_a_shortened_quote_from_the_users_words_is_accepted():
    from app.language.advisor import quoted

    text = "可以关注一下胃肠道功能，水果蔬菜乳制品每天一份，每天没在吃药"
    assert quoted("水果每天一份", text) and quoted("没在吃药", text)
    assert not quoted("每天两份水果", text)  # not in the user's words in this order
    assert not quoted("", text)


def test_an_optional_answer_can_be_removed_but_a_core_one_cannot(setup):
    service, sid = setup
    complete_primary(service, sid)
    say(service, sid, {"smoking": "0"}, text="我不抽烟")
    view, _ = say(
        service, sid, {}, text="吸烟这项给我去掉", intent="UNKNOWN", asks=[("smoking", "decline")]
    )
    assert "smoking" not in view["wellness"]["answers"]
    assert view["advisor_reply"]["intake_outcome"]["removed"] == ["吸烟"]
    view, _ = say(
        service, sid, {}, text="身高给我去掉", intent="UNKNOWN", asks=[("height", "decline")]
    )
    assert view["wellness"]["answers"]["height"] == 165
    outcome = view["advisor_reply"]["intake_outcome"]
    assert outcome["core_cannot_remove"] == ["身高"]
    # The kept value is named, so the reply does not ask for it again.
    assert outcome["core_kept"] == [{"item": "身高", "value": "165cm"}]
    assert "165cm" in view["advisor_reply"]["message"]


def test_after_the_key_questions_new_information_is_still_saved(setup):
    service, sid = setup
    complete_primary(service, sid)
    assert intake(service, sid)["batch"]["kind"] == "free"
    view, _ = say(service, sid, {"alcohol": "1"}, text="我一周喝一两次酒")
    assert view["wellness"]["answers"]["alcohol"] == "1"
    # A plan question in the free round goes to the Advisor's answer, not the intake reply.
    view, _ = say(
        service, sid, {}, text="为什么推荐这些？", intent="EXPLAIN_PLAN", asks=[(None, "other")]
    )
    assert view["advisor_reply"]["intake_outcome"] is None


def test_the_new_questionnaire_builds_a_fuller_pack(setup):
    from app.domain.runtime import Command

    service, sid = setup
    complete_primary(service, sid)  # goals: sleep and energy, balanced diet, fish weekly
    view = service.generate(sid, Command(**command_data(service, sid)))
    picked = set(view["run"]["selected_product_ids"])
    # Base layer plus one product per chosen direction, all fictional demo items.
    assert {"mock_multi_standard", "mock_magnesium", "mock_b_complex"} <= picked
    fields = view["session"]["assessment"]["profile"]["fields"]
    assert set(fields["focus_areas"]["value"]) == {"sleep", "energy"}


def test_a_man_without_a_pregnancy_answer_gets_not_applicable(setup):
    service, sid = setup
    view, _ = say(
        service, sid, {"age": 28, "sex": "0", "goals": ["energy"]}, text="我28岁，男生，想改善精力"
    )
    assert view["wellness"]["answers"]["pregnancy_lactation_status"] == "not_applicable"
    assert (
        view["assessment"]["profile"]["fields"]["pregnancy_lactation_status"]["value"]
        == "not_applicable"
    )
    assert "pregnancy_lactation_status" not in asked(service, sid)
    outcome = view["advisor_reply"]["intake_outcome"]
    assert {"item": "孕期 / 哺乳期", "value": "不适用"} in outcome["recorded"]


def test_a_pregnancy_answer_in_the_same_message_is_not_overridden(setup):
    service, sid = setup
    view, _ = say(
        service, sid, {"sex": "0", "pregnancy_lactation_status": None}, text="男，孕期不清楚"
    )
    assert "pregnancy_lactation_status" not in view["wellness"]["answers"]


def test_saying_you_are_not_a_man_asks_pregnancy_again(setup):
    service, sid = setup
    say(service, sid, {"age": 28, "sex": "0", "goals": ["energy"]}, text="我28岁，男生，想改善精力")
    view, _ = say(service, sid, {"sex": "1"}, text="我其实是女生")
    answers = view["wellness"]["answers"]
    assert answers["sex"] == "1" and "pregnancy_lactation_status" not in answers
    field = view["assessment"]["profile"]["fields"]["pregnancy_lactation_status"]
    assert field["status"] == "unknown"
    assert view["advisor_reply"]["intake_outcome"]["recheck_after_sex_change"] == ["孕期 / 哺乳期"]
    assert "pregnancy_lactation_status" in asked(service, sid)


def test_a_former_man_saying_not_pregnant_still_needs_a_choice(setup):
    service, sid = setup
    say(service, sid, {"age": 28, "sex": "0", "goals": ["energy"]}, text="我28岁，男生，想改善精力")
    view, _ = say(
        service, sid, {"sex": "1", "pregnancy_lactation_status": "none"}, text="我是女生，没怀孕"
    )
    assert [c["question_id"] for c in view["advisor_reply"]["wellness_conflicts"]] == [
        "pregnancy_lactation_status"
    ]
    assert view["wellness"]["answers"]["pregnancy_lactation_status"] == "not_applicable"


def test_undoing_the_sex_change_puts_back_not_applicable(setup):
    from app.domain.runtime import AdvisorReplyRequest

    service, sid = setup
    say(service, sid, {"age": 28, "sex": "0", "goals": ["energy"]}, text="我28岁，男生，想改善精力")
    view, provider = say(service, sid, {"sex": "1"}, text="我其实是女生")
    reply = view["advisor_reply"]
    assert [c["question_id"] for c in reply["wellness_changes"]] == [
        "sex",
        "pregnancy_lactation_status",
    ]
    advisor = AdvisorService(service, provider, AdvisorPrompt(service.bundle))
    view = advisor.undo_changes(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=reply["id"])
    )
    answers = view["wellness"]["answers"]
    assert answers["sex"] == "0" and answers["pregnancy_lactation_status"] == "not_applicable"
    assert (
        view["assessment"]["profile"]["fields"]["pregnancy_lactation_status"]["status"] == "known"
    )
    assert "pregnancy_lactation_status" not in (
        asked(service, sid) if intake(service, sid)["batch"] else []
    )


def test_a_question_asked_again_after_the_pack_stays_the_focus(setup):
    service, sid = setup
    complete_primary(service, sid)
    # "一天坐得很久" has no length: sitting is asked again and stays this round's focus.
    view, _ = say(service, sid, {"sitting": None}, text="而且一天坐得很久")
    batch = view["wellness"]["intake"]["batch"]
    assert batch["kind"] == "free" and [q["id"] for q in batch["questions"]] == ["sitting"]
    assert batch["anchor_id"] == "sitting"
    view, _ = say(service, sid, {"sitting": "2"}, text="6h")
    assert view["wellness"]["answers"]["sitting"] == "2"
    assert view["wellness"]["intake"]["batch"]["questions"] == []


def test_a_question_asked_again_is_dropped_after_being_passed_over(setup):
    service, sid = setup
    complete_primary(service, sid)
    say(service, sid, {"sitting": None}, text="而且一天坐得很久")
    say(service, sid, {"smoking": "0"}, text="我不抽烟")
    view, _ = say(service, sid, {"alcohol": "0"}, text="也不喝酒")
    assert view["wellness"]["intake"]["batch"]["questions"] == []


class Sequence:
    """Returns one payload per call and keeps every context it was given."""

    name, model, timeout_seconds = "test", "fixture", 1

    def __init__(self, *payloads):
        self.payloads, self.contexts = list(payloads), []

    def extract(self, context):
        self.contexts.append(context)
        payload = self.payloads.pop(0)
        return ProviderResult(payload=json.dumps(payload, ensure_ascii=False))


@pytest.mark.parametrize("clear_budget,clear_units", [(True, False), (False, True), (True, True)])
def test_explicit_clear_limits_preserves_the_other_cap(setup, clear_budget, clear_units):
    from app.domain.runtime import AdvisorReplyRequest

    service, sid = setup
    advisor = AdvisorService(service, Sequence(), AdvisorPrompt(service.bundle))
    for clearing in (False, True):
        clear_text = "、".join(
            label
            for enabled, label in (
                (clear_budget, "取消预算上限"),
                (clear_units, "取消每天数量上限"),
            )
            if enabled
        )
        text = clear_text if clearing else "每月180元，每天最多2颗"
        payload = output(text, {})
        payload["budget"] = {
            "amount": None if clearing else "180",
            "currency": "CNY",
            "period": "month",
            "quote": text,
            "max_daily_units": None if clearing else 2,
            "clear_monthly_budget": clearing and clear_budget,
            "clear_daily_units": clearing and clear_units,
        }
        view = send(service, sid, Sequence(payload), text)
        assert view["advisor_reply"]["kind"] == "budget"
        if clearing:
            assert view["constraints"]["monthly_budget_cents"] == 18000
            assert view["constraints"]["max_daily_demo_units"] == 2
        view = advisor.confirm_budget(
            sid,
            AdvisorReplyRequest(**command_data(service, sid), reply_id=view["advisor_reply"]["id"]),
        )
    assert view["constraints"]["monthly_budget_cents"] == (None if clear_budget else 18000)
    assert view["constraints"]["max_daily_demo_units"] == (None if clear_units else 2)
    assert view["current_run_id"] is None


def test_opening_recovers_explicit_exercise_outside_current_group(setup):
    service, sid = setup
    text = "我30岁，每周运动2次"
    provider = Sequence(
        output(text, {"age": (30, "我30岁")}),
        output(text, {"exercise_sessions_per_week": (2, "每周运动2次"), "age": (40, "我30岁")}),
    )
    view = send(service, sid, provider, text)
    assert view["wellness"]["answers"]["age"] == 30
    assert view["wellness"]["answers"]["exercise_sessions_per_week"] == 2
    assert len(provider.contexts) == 2


def test_opening_recovers_omitted_budget_without_overwriting_first_answers(setup):
    service, sid = setup
    text = "我32岁，每月预算180元人民币，每天最多2颗"
    extra = output(text, {})
    extra["budget"] = {
        "amount": "180",
        "currency": "CNY",
        "period": "month",
        "quote": "每月预算180元人民币，每天最多2颗",
        "max_daily_units": 2,
    }
    provider = Sequence(output(text, {"age": (32, "我32岁")}), extra)
    view = send(service, sid, provider, text)
    assert view["advisor_reply"]["kind"] == "budget"
    assert view["advisor_reply"]["proposed_constraints"]["monthly_budget_cents"] == 18000
    assert view["wellness"]["answers"]["age"] == 32


def test_bad_followup_cannot_discard_a_valid_first_answer(setup):
    service, sid = setup
    text = "我30岁，每周运动2次"
    extra = output(text, {"exercise_sessions_per_week": (2, "用户没说的引用")})
    provider = Sequence(output(text, {"age": (30, "我30岁")}), extra)
    view = send(service, sid, provider, text)
    assert view["wellness"]["answers"]["age"] == 30
    assert "exercise_sessions_per_week" not in view["wellness"]["answers"]
    assert view["input_review"] is None


def test_a_saved_budget_is_not_replaced_by_followup(setup):
    service, sid = setup
    text = "我30岁，预算180元，每周运动2次"
    first = output(text, {"age": (30, "我30岁")})
    first["budget"] = {"amount": "180", "currency": "CNY", "period": "month", "quote": "预算180元"}
    extra = output(text, {"exercise_sessions_per_week": (2, "每周运动2次")})
    extra["budget"] = {"amount": "20", "currency": "CNY", "period": "month", "quote": "预算180元"}
    view = send(service, sid, Sequence(first, extra), text)
    assert view["advisor_reply"]["proposed_constraints"]["monthly_budget_cents"] == 18000
    assert view["wellness"]["answers"]["exercise_sessions_per_week"] == 2


def test_limits_not_mentioned_do_not_remove_existing_caps(setup):
    from app.domain.runtime import AdvisorReplyRequest

    service, sid = setup
    text = "每月180元，每天最多2颗"
    first = output(text, {})
    first["budget"] = {
        "amount": "180",
        "currency": "CNY",
        "period": "month",
        "quote": text,
        "max_daily_units": 2,
    }
    view = send(service, sid, Sequence(first), text)
    advisor = AdvisorService(service, Sequence(), AdvisorPrompt(service.bundle))
    advisor.confirm_budget(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=view["advisor_reply"]["id"])
    )
    text = "我想便宜一点，多少还没想好"
    payload = output(text, {})
    payload["budget"] = {
        "amount": None,
        "currency": "unknown",
        "period": "unknown",
        "quote": text,
        "max_daily_units": None,
    }
    view = send(service, sid, Sequence(payload), text)
    assert view["constraints"]["monthly_budget_cents"] == 18000
    assert view["constraints"]["max_daily_demo_units"] == 2
    assert view["advisor_reply"]["kind"] == "clarification"


@pytest.mark.parametrize(
    "text,quote",
    [
        ("每周42元人民币，每天最多2颗", "每周42元人民币，每天最多2颗"),
        ("每周新增补剂预算42元人民币，不是每月42元；每天最多两颗。", "42元人民币"),
    ],
)
def test_weekly_money_is_not_silently_used_as_monthly_budget(setup, text, quote):
    service, sid = setup
    payload = output(text, {})
    payload["budget"] = {
        "amount": "42",
        "currency": "CNY",
        "period": "unknown",
        "quote": quote,
        "max_daily_units": 2,
    }
    view = send(service, sid, Sequence(payload), text)
    assert view["advisor_reply"]["kind"] == "clarification"
    assert view["advisor_reply"]["proposed_constraints"] is None
    assert view["constraints"]["monthly_budget_cents"] is None


def test_weekly_exercise_does_not_turn_monthly_budget_into_weekly_money(setup):
    service, sid = setup
    text = "每周运动2次，每月预算180元，每天最多2颗"
    payload = output(text, {"exercise_sessions_per_week": (2, "每周运动2次")})
    payload["budget"] = {
        "amount": "180",
        "currency": "CNY",
        "period": "month",
        "quote": text,
        "max_daily_units": 2,
    }
    view = send(service, sid, Sequence(payload), text)
    assert view["advisor_reply"]["kind"] == "budget"
    assert view["advisor_reply"]["proposed_constraints"]["monthly_budget_cents"] == 18000


@pytest.mark.parametrize("quote", ["没做过检查", "不能确认有缺铁", "不知道缺不缺"])
def test_no_test_or_uncertainty_is_not_a_denial_of_diagnosed_deficiency(setup, quote):
    service, sid = setup
    text = f"我30岁，{quote}"
    payload = output(text, {"age": (30, "我30岁"), "diagnosed_deficiencies": (["none"], quote)})
    view = send(service, sid, Sequence(payload), text)
    assert view["wellness"]["answers"]["age"] == 30
    assert "diagnosed_deficiencies" not in view["wellness"]["answers"]


def test_explicit_no_diagnosis_is_kept_even_when_user_is_unsure_about_actual_deficiency(setup):
    service, sid = setup
    text = "没有被诊断过营养缺乏，不知道自己缺不缺"
    payload = output(text, {"diagnosed_deficiencies": (["none"], text)})
    view = send(service, sid, Sequence(payload), text)
    assert view["wellness"]["answers"]["diagnosed_deficiencies"] == ["none"]


def output(text, answers):
    return {
        "intent": "UPDATE_PROFILE",
        "fields": [],
        "budget": None,
        "wellness_answer": None,
        "wellness_answers": [
            {"question_id": qid, "status": "known", "value": value, "quote": quote}
            for qid, (value, quote) in answers.items()
        ],
        "user_questions": [],
    }


def reach_health_round(service, sid):
    you = {k: v for k, v in {**SIX, **YOU}.items() if k != "existing_supplements"}
    say(service, sid, you)
    say(
        service,
        sid,
        {
            "fish_frequency": "less_than_weekly",
            "plant_food_frequency": "mixed",
            "diet_variety": "varied",
            "sleep_quality": "unrested",
        },
    )
    assert asked(service, sid) == ["late_caffeine", "medical_conditions", "medications"]


def test_items_named_for_later_questions_get_one_more_look(setup):
    service, sid = setup
    reach_health_round(service, sid)
    text = "睡前不喝咖啡。没有健康问题，不吃药，不过敏，没被诊断过缺什么，也没吃补剂"
    none = ["none"]
    first = output(
        text,
        {
            "late_caffeine": ("false", "睡前不喝咖啡"),
            "medical_conditions": (none, "没有健康问题"),
            "medications": (none, "不吃药"),
        },
    )
    second = output(
        text,
        {
            "allergies": (none, "不过敏"),
            "diagnosed_deficiencies": (none, "没被诊断过缺什么"),
            "existing_supplements": (none, "也没吃补剂"),
        },
    )
    provider = Sequence(first, second)
    view = send(service, sid, provider, text)
    answers = view["wellness"]["answers"]
    for qid in ("allergies", "diagnosed_deficiencies", "existing_supplements"):
        assert answers[qid] == none
    follow_up = provider.contexts[1].wellness_question
    assert follow_up["follow_up_pass"] is True
    assert follow_up["focus_question_ids"] == [
        "allergies",
        "diagnosed_deficiencies",
        "existing_supplements",
    ]


def test_a_generic_none_never_answers_questions_not_asked(setup):
    service, sid = setup
    reach_health_round(service, sid)
    text = "睡前不喝咖啡，都没有"
    none = ["none"]
    first = output(
        text,
        {
            "late_caffeine": ("false", "睡前不喝咖啡"),
            "medical_conditions": (none, "都没有"),
            "medications": (none, "都没有"),
        },
    )
    provider = Sequence(first)
    view = send(service, sid, provider, text)
    assert len(provider.contexts) == 1
    assert "allergies" not in view["wellness"]["answers"]


def test_an_unclear_partner_answer_holds_the_statement_it_could_contradict(setup):
    service, sid = setup
    text = "我30岁，我是蛋奶素，但每天吃两份肉"
    payload = output(
        text,
        {"age": (30, "我30岁"), "diet_habit": ("vegetarian", "我是蛋奶素")},
    )
    payload["wellness_answers"].append(
        {"question_id": "meat", "status": "ambiguous", "value": None, "quote": "每天吃两份肉"}
    )
    view = send(service, sid, Sequence(payload), text)
    answers = view["wellness"]["answers"]
    assert answers["age"] == 30
    assert "diet_habit" not in answers and "meat" not in answers
    outcome = view["advisor_reply"]["intake_outcome"]
    assert len(outcome["confirm_together"]) == 1
    assert "两项都先没记" in view["advisor_reply"]["message"]
    # The diet (a key question) is asked again; the reply asks to clear up both.
    assert "diet_habit" in asked(service, sid)


def test_an_unclear_unrelated_answer_does_not_hold_the_diet(setup):
    service, sid = setup
    text = "我30岁，我是蛋奶素，睡得不太好"
    payload = output(text, {"age": (30, "我30岁"), "diet_habit": ("vegetarian", "我是蛋奶素")})
    payload["wellness_answers"].append(
        {"question_id": "sleep_hours", "status": "ambiguous", "value": None, "quote": "睡得不太好"}
    )
    view = send(service, sid, Sequence(payload), text)
    assert view["wellness"]["answers"]["diet_habit"] == "vegetarian"


def test_a_budget_and_daily_cap_said_before_the_pack_are_kept_for_the_first_pack(setup):
    from app.domain.runtime import AdvisorReplyRequest

    service, sid = setup
    text = "我26岁，预算每月180元，每天最多吃2颗"
    payload = output(text, {"age": (26, "我26岁")})
    payload["budget"] = {
        "amount": "180",
        "currency": "CNY",
        "period": "month",
        "quote": "预算每月180元，每天最多吃2颗",
        "max_daily_units": 2,
    }
    provider = Sequence(payload)
    view = send(service, sid, provider, text)
    reply = view["advisor_reply"]
    assert reply["kind"] == "budget"
    assert reply["proposed_constraints"]["monthly_budget_cents"] == 18000
    assert reply["proposed_constraints"]["max_daily_demo_units"] == 2
    assert view["wellness"]["answers"]["age"] == 26
    advisor = AdvisorService(service, provider, AdvisorPrompt(service.bundle))
    view = advisor.confirm_budget(
        sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=reply["id"])
    )
    # Saved, nothing generated yet, and the intake goes on.
    assert view["constraints"]["monthly_budget_cents"] == 18000
    assert view["constraints"]["max_daily_demo_units"] == 2
    assert view["current_run_id"] is None
    assert view["advisor_reply"]["intake_outcome"] == {
        "budget_saved": "每月预算 180 元、每天最多 2 个单位"
    }
    complete_primary(service, sid)
    run = service.generate(sid, Command(**command_data(service, sid)))["run"]
    assert run["total_daily_demo_units"] <= 2
    assert run["total_monthly_cost_cents"] <= 18000


def test_only_a_daily_cap_still_goes_to_the_card(setup):
    service, sid = setup
    text = "我26岁，每天最多吃3颗"
    payload = output(text, {"age": (26, "我26岁")})
    payload["budget"] = {
        "amount": None,
        "currency": "unknown",
        "period": "unknown",
        "quote": "每天最多吃3颗",
        "max_daily_units": 3,
    }
    view = send(service, sid, Sequence(payload), text)
    proposed = view["advisor_reply"]["proposed_constraints"]
    assert proposed["max_daily_demo_units"] == 3 and proposed["monthly_budget_cents"] is None


def test_a_second_goal_after_its_intent_clause_is_kept():
    from pathlib import Path

    from app.services.wellness import goal_intended

    schema = json.loads(
        (Path(__file__).resolve().parents[1] / "app/data/wellness.json").read_text("utf-8")
    )
    text = "我最关注睡眠，其次精力"
    assert goal_intended(schema, text, "sleep")
    assert goal_intended(schema, text, "energy")
    assert goal_intended(schema, "想改善睡眠，还有就是想有精神一点", "energy")
    # A symptom without a follow word stays a symptom.
    assert not goal_intended(schema, "我想改善睡眠，最近肠胃也不太好", "gut")
    # A follow word without an earlier intent clause is not enough.
    assert not goal_intended(schema, "其次精力", "energy")


def test_pregnancy_not_applicable_is_not_taken_from_a_guess(setup):
    service, sid = setup
    # "男朋友" says nothing about the user's own sex: no sex, no "不适用".
    view, _ = say(
        service,
        sid,
        {"age": 24, "pregnancy_lactation_status": "not_applicable"},
        text="我24岁，男朋友天天给我塞垃圾食品",
    )
    assert "pregnancy_lactation_status" not in view["wellness"]["answers"]
    field = view["assessment"]["profile"]["fields"].get("pregnancy_lactation_status", {})
    assert field.get("status", "unknown") == "unknown"


def test_an_answer_said_before_its_question_applies_is_kept_until_it_does(setup):
    service, sid = setup
    say(service, sid, {"age": 24, "sex": "1"}, text="我24岁女生")
    view, _ = say(service, sid, {"fish_frequency": "one_to_two"}, text="我一周吃一次鱼")
    assert "fish_frequency" not in view["wellness"]["answers"]
    outcome = view["advisor_reply"]["intake_outcome"]
    assert outcome["kept_for_later"] == ["吃鱼频率"] and outcome["not_applicable"] == []
    assert "先记着" in view["advisor_reply"]["message"]
    view, _ = say(service, sid, {"diet_habit": "meat"}, text="平时吃肉比较多")
    assert view["wellness"]["answers"]["fish_frequency"] == "one_to_two"


def test_a_kept_answer_is_dropped_when_the_later_answer_rules_it_out(setup):
    service, sid = setup
    say(service, sid, {"age": 24, "sex": "1"}, text="我24岁女生")
    say(service, sid, {"fish_frequency": "one_to_two"}, text="我一周吃一次鱼")
    view, _ = say(service, sid, {"diet_habit": "vegan"}, text="我吃纯素")
    assert "fish_frequency" not in view["wellness"]["answers"]
    state_view = service.get(sid)
    assert "fish_frequency" not in state_view["wellness"]["answers"]


def test_wishes_outside_the_demo_are_said_back_not_saved(setup):
    service, sid = setup
    view, _ = say(
        service,
        sid,
        {"age": 24, "goals": ["sleep"]},
        text="我24岁，想改善睡眠，还希望性欲旺盛",
        asks=[(None, "unsupported")],
    )
    outcome = view["advisor_reply"]["intake_outcome"]
    assert outcome["not_covered"] == ["我24岁，想改善睡眠，还希望性欲旺盛"]
    assert outcome["other_questions"] == []
    assert "暂时不涉及" in view["advisor_reply"]["message"]


def test_neck_problems_count_for_the_bone_and_joint_goal():
    from pathlib import Path

    from app.services.wellness import goal_intended

    schema = json.loads(
        (Path(__file__).resolve().parents[1] / "app/data/wellness.json").read_text("utf-8")
    )
    assert goal_intended(schema, "我想改善的主要是我颈椎不好", "bone")


def test_the_prostate_question_is_only_for_men(setup):
    service, sid = setup
    say(service, sid, {"age": 24, "sex": "1"}, text="我24岁女生")
    questions = {q["id"] for q in service.get(sid)["wellness"]["questions"]}
    assert "prostate" not in questions and "uti" in questions
    from app.services.wellness import refine_topics

    with service.repository.transaction(write=False) as work:
        state = work.load(sid)
    body = next(t for t in refine_topics(state) if t["id"] == "body")
    assert body["hint"] == "尿路感染"


def test_a_question_passed_over_is_marked_missed_for_the_reminder(setup):
    service, sid = setup
    say(service, sid, {"age": 24, "sex": "1"}, text="我24岁女生")
    asked_now = asked(service, sid)
    first, rest = asked_now[0], asked_now[1:]
    say(service, sid, {first: 160 if first == "height" else None}, text="身高160")
    batch = intake(service, sid)["batch"]
    missed = {q["id"] for q in batch["questions"] if q.get("missed")}
    assert missed and missed <= set(rest)


def test_sex_needs_a_sex_word_in_the_quote(setup):
    service, sid = setup
    text = "我24岁，男朋友天天给我塞垃圾食品"
    payload = output(text, {"age": (24, "我24岁"), "sex": ("1", "男朋友天天给我")})
    view = send(service, sid, Sequence(payload), text)
    assert "sex" not in view["wellness"]["answers"]
    text = "我24岁女生"
    payload = output(text, {"sex": ("1", "女生")})
    view = send(service, sid, Sequence(payload), text)
    assert view["wellness"]["answers"]["sex"] == "1"


def test_a_sex_word_inside_a_partner_word_is_not_evidence():
    from app.language.advisor import sex_stated

    text = "我24岁，男朋友天天给我塞垃圾食品"
    assert not sex_stated("男", text)
    assert not sex_stated("男朋友", text)
    assert not sex_stated("我", text)
    assert sex_stated("女生", "我是女生，男朋友天天给我塞垃圾食品")
    assert sex_stated("男", "我是男的")
