"""The standard questionnaire asks like grouped intake and follows the same rules."""

import json

import pytest

from app.contracts import load_bundle
from app.domain.runtime import (
    AdvisorMessageRequest,
    Command,
    IntakeTopicRequest,
    WellnessAnswerRequest,
    WellnessDeclineRequest,
)
from app.language.advisor import AdvisorPrompt, AdvisorService
from app.language.contracts import ProviderResult
from app.replay import command_data
from app.repository import ServiceError
from app.service import AssessmentService

NONE = ["none"]
# A synthetic man; pregnancy is left out on purpose (it follows the stated sex).
PERSON = {
    "age": 30,
    "sex": "0",
    "height": 178,
    "weight": 72,
    "goals": ["sleep"],
    "priority": "sleep",
    "diet_habit": "balanced",
    "fish_frequency": "one_to_two",
    "plant_food_frequency": "regular",
    "diet_variety": "varied",
    "sleep_hours": 6,
    "sleep_quality": "unrested",
    "late_caffeine": "false",
    "exercise_sessions_per_week": 2,
    "medical_conditions": NONE,
    "medications": NONE,
    "allergies": NONE,
    "diagnosed_deficiencies": NONE,
    "existing_supplements": NONE,
}


@pytest.fixture
def service(tmp_path, repository_factory):
    return AssessmentService(repository_factory(tmp_path / "form.sqlite"), load_bundle())


def new(service):
    return service.create()["assessment"]["session_id"]


def plan(service, sid):
    return service.get(sid)["wellness"]["form"]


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


def decline(service, sid, qid):
    survey = service.get(sid)["wellness"]
    return service.decline_wellness(
        sid,
        WellnessDeclineRequest(
            **command_data(service, sid),
            schema_version=survey["schema_version"],
            base_wellness_revision=survey["revision"],
            question_id=qid,
        ),
    )


def answer_key_questions(service, sid, person=PERSON):
    asked = []
    while (upcoming := plan(service, sid)["next_question_id"]) is not None:
        asked.append(upcoming)
        form(service, sid, upcoming, person[upcoming])
    return asked


def test_the_form_asks_key_questions_in_intake_group_order(service):
    sid = new(service)
    first = plan(service, sid)
    assert first["phase"] == "primary" and first["next_question_id"] == "age"
    asked = answer_key_questions(service, sid)
    # Same groups as the Advisor: you and goals, diet, routine, health.
    assert asked[:4] == ["age", "sex", "height", "weight"]
    assert asked.index("goals") < asked.index("diet_habit") < asked.index("sleep_hours")
    assert asked.index("sleep_hours") < asked.index("medical_conditions")
    # A man is not asked about pregnancy or conceiving.
    assert "pregnancy_lactation_status" not in asked and "conceiving" not in asked


def test_after_the_key_questions_the_form_reaches_the_pack_checkpoint(service):
    sid = new(service)
    answer_key_questions(service, sid)
    view = service.get(sid)
    assert view["wellness"]["form"]["phase"] == "checkpoint"
    assert view["wellness"]["intake"]["primary_complete"]
    assert view["assessment"]["status"] == "READY_FOR_DEMO"
    assert view["wellness"]["form"]["remaining"]  # optional questions are still there


def test_a_topic_picked_in_the_form_asks_its_questions(service):
    sid = new(service)
    answer_key_questions(service, sid)
    service.select_intake_topic(sid, IntakeTopicRequest(**command_data(service, sid), topic="diet"))
    current = plan(service, sid)
    assert current["phase"] == "topic" and current["topic"] == "diet"
    # The diet topic starts with fruit, an optional question nobody answered yet.
    assert current["next_question_id"] == "fruit"


def test_pregnancy_follows_sex_in_the_form(service):
    sid = new(service)
    form(service, sid, "age", 30)
    view = form(service, sid, "sex", "0")
    assert view["wellness"]["answers"]["pregnancy_lactation_status"] == "not_applicable"
    view = form(service, sid, "sex", "1")
    assert "pregnancy_lactation_status" not in view["wellness"]["answers"]
    field = view["assessment"]["profile"]["fields"]["pregnancy_lactation_status"]
    assert field["status"] == "unknown"
    form(service, sid, "height", 165)
    form(service, sid, "weight", 55)
    assert plan(service, sid)["next_question_id"] == "pregnancy_lactation_status"


def test_a_form_answer_that_contradicts_a_saved_one_is_not_saved(service):
    sid = new(service)
    form(service, sid, "age", 30)
    form(service, sid, "diet_habit", "vegetarian")
    with pytest.raises(ServiceError) as error:
        form(service, sid, "meat", "1")
    assert error.value.code == "ANSWER_CONTRADICTS"
    assert "蛋奶素食" in error.value.message
    assert "meat" not in service.get(sid)["wellness"]["answers"]
    # Changing the saved answer first makes the other one possible.
    form(service, sid, "diet_habit", "balanced")
    assert form(service, sid, "meat", "1")["wellness"]["answers"]["meat"] == "1"


def test_key_questions_cannot_be_skipped_but_optional_ones_can(service):
    sid = new(service)
    with pytest.raises(ServiceError) as error:
        decline(service, sid, "height")
    assert error.value.code == "CORE_REQUIRED"
    answer_key_questions(service, sid)
    assert "smoking" in plan(service, sid)["remaining"]
    decline(service, sid, "smoking")
    assert "smoking" not in plan(service, sid)["remaining"]
    form(service, sid, "alcohol", "1")
    view = decline(service, sid, "alcohol")
    assert "alcohol" not in view["wellness"]["answers"]


class Provider:
    name, model, timeout_seconds = "test", "fixture", 1

    def __init__(self, payload):
        self.payload = payload

    def extract(self, context):
        return ProviderResult(payload=json.dumps(self.payload, ensure_ascii=False))


def chat(service, sid, answers, text):
    payload = {
        "intent": "UPDATE_PROFILE",
        "fields": [],
        "budget": None,
        "wellness_answer": None,
        "wellness_answers": [
            {"question_id": qid, "status": "known", "value": value, "quote": text}
            for qid, value in answers.items()
        ],
        "user_questions": [],
    }
    batch = service.get(sid)["wellness"]["intake"]["batch"]
    advisor = AdvisorService(service, Provider(payload), AdvisorPrompt(service.bundle))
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


def test_the_form_and_the_chat_reach_the_same_answers_report_and_pack(service):
    by_form = new(service)
    answer_key_questions(service, by_form)
    by_chat = new(service)
    chat(service, by_chat, PERSON, "我30岁男生，想改善睡眠，这是测试用的一段自我介绍")
    views = [service.get(sid) for sid in (by_form, by_chat)]
    assert views[0]["wellness"]["answers"] == views[1]["wellness"]["answers"]
    reports = [v["wellness"]["report"] for v in views]
    assert [d["score"] for d in reports[0]["dimensions"]] == [
        d["score"] for d in reports[1]["dimensions"]
    ]
    assert reports[0]["score"] == reports[1]["score"]
    runs = [
        service.generate(sid, Command(**command_data(service, sid))) for sid in (by_form, by_chat)
    ]
    assert runs[0]["run"]["selected_product_ids"] == runs[1]["run"]["selected_product_ids"]
