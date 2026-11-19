"""Survey branches, shared profile authority, and non-clinical report boundaries."""

import copy

import pytest
from fastapi.testclient import TestClient

from app.contracts import load_bundle
from app.domain.runtime import Command, ProfilePatch, WellnessAnswerRequest
from app.replay import command_data
from app.repository import ServiceError
from app.service import AssessmentService
from app.services.wellness import CATALOG, validate_answer


@pytest.fixture
def service(tmp_path, repository_factory):
    return AssessmentService(repository_factory(tmp_path / "wellness.sqlite"), load_bundle())


def start(service):
    return service.create()["assessment"]["session_id"]


def request(service, sid, question, value):
    survey = service.get(sid)["wellness"]
    return WellnessAnswerRequest(
        **command_data(service, sid),
        base_wellness_revision=survey["revision"],
        schema_version=survey["schema_version"],
        question_id=question,
        value=value,
    )


def answer(service, sid, question, value):
    return service.answer_wellness(sid, request(service, sid, question, value))


def patch(service, sid, **updates):
    return service.patch(sid, ProfilePatch(**command_data(service, sid), updates=updates))


def complete(service, sid):
    values = {
        "age": 26,
        "height": 175,
        "weight": 70,
        "goals": ["sleep"],
        "priority": "sleep",
        "pregnancy_lactation_status": "none",
        "diet_habit": "balanced",
        "fish_frequency": "less_than_weekly",
        "plant_food_frequency": "low",
        "diet_variety": "limited",
        "sleep_hours": 6,
        "sleep_quality": "unrested",
        "late_caffeine": "false",
        "exercise_sessions_per_week": 2,
        "fruit": "1",
        "vegetables": "1",
        "sleep_rating": "2",
        "mood_rating": "3",
    }
    for _ in range(100):
        survey = service.get(sid)["wellness"]
        if survey["complete"]:
            return service.get(sid)
        q = next(q for q in survey["questions"] if q["id"] == survey["next_question_id"])
        value = values.get(q["id"])
        if value is None:
            option = next(
                (v for v in ("none", "no") if v in q["options"]), next(iter(q["options"]), None)
            )
            value = [option] if q["kind"] == "multi" else option
        answer(service, sid, q["id"], value)
    pytest.fail("Questionnaire did not complete")


@pytest.mark.parametrize("goal", list(CATALOG["goals"]))
def test_every_researched_goal_activates_its_own_followups(service, goal):
    sid = start(service)
    view = answer(service, sid, "goals", [goal])
    branch = [q for q in view["wellness"]["questions"] if q.get("goal")]
    assert branch and {q["goal"] for q in branch} == {goal}
    for q in branch:
        for option in q["options"]:
            value = [option] if q["kind"] == "multi" else option
            result = answer(service, sid, q["id"], value)
            assert result["wellness"]["answers"][q["id"]] == value
    assert len(CATALOG["goals"]) == 13
    assert sum(bool(q.get("goal")) for q in CATALOG["questions"]) == 29


def test_branch_switch_preserves_answers_but_excludes_hidden_observations(service):
    sid = start(service)
    answer(service, sid, "goals", ["sleep"])
    answer(service, sid, "sleep_onset", "yes")
    view = answer(service, sid, "goals", ["brain"])
    assert "sleep_onset" not in view["wellness"]["answers"]
    assert all(q.get("goal") != "sleep" for q in view["wellness"]["questions"])
    assert view["wellness"]["report"]["goal_observations"] == []
    view = answer(service, sid, "goals", ["sleep"])
    assert view["wellness"]["answers"]["sleep_onset"] == "yes"


def test_complete_report_matches_own_formula_and_core_engine(service, reopen_repository):
    sid = start(service)
    view = complete(service, sid)
    assert view["wellness"]["complete"]
    report = view["wellness"]["report"]
    # Five equal demo dimensions; the total is their rounded mean.
    dims = {d["id"]: d for d in report["dimensions"]}
    assert set(dims) == {"diet", "sleep", "activity", "mood", "lifestyle"}
    scores = [d["score"] for d in dims.values()]
    assert all(score is not None for score in scores)
    assert report["score"] == int(sum(scores) / len(scores) + 0.5)
    assert report["bmi"] == 22.9
    assert report["goals"] == ["睡眠"]
    assert report["goal_observations"]
    assert len(view["wellness"]["reference_catalog"]) == 20
    generated = service.generate(sid, Command(**command_data(service, sid)))
    assert generated["run"]["selected_product_ids"]
    other = start(service)
    fields = view["assessment"]["profile"]["fields"]
    patch(
        service,
        other,
        **{k: v["value"] for k, v in fields.items() if v["status"] == "known" and v["confirmed"]},
    )
    same = service.generate(other, Command(**command_data(service, other)))
    assert same["run"]["selected_product_ids"] == generated["run"]["selected_product_ids"]

    # Each session owns different evidence IDs; all decisions and quantities match.
    def decisions(run):
        return [
            {key: value for key, value in line.items() if key != "evidence_ids"}
            for line in run["daily_plan"]["lines"]
        ]

    assert decisions(same["run"]) == decisions(generated["run"])
    assert all(line["evidence_ids"] for line in generated["run"]["daily_plan"]["lines"])
    before = service.get(sid)
    restarted = AssessmentService(reopen_repository(service.repository), service.bundle)
    assert restarted.get(sid) == before
    for question, value in (
        ("fruit", "2"),
        ("vegetables", "2"),
        ("diet_variety", "varied"),
        ("mood_rating", "0"),
    ):
        answer(service, sid, question, value)
    refreshed = {d["id"]: d for d in service.get(sid)["wellness"]["report"]["dimensions"]}
    assert refreshed["diet"]["precision"] == "refined"
    assert refreshed["mood"]["score"] == 20  # mood rating "1 · 很差" replaces the estimate


def test_missing_dimensions_and_safety_never_imply_healthy(service):
    sid = start(service)
    answer(service, sid, "age", 26)
    view = service.get(sid)
    assert view["wellness"]["report"]["score"] is None
    assert view["wellness"]["report"]["bmi"] is None
    assert "medications" not in view["wellness"]["answers"]
    with pytest.raises(ServiceError):
        service.generate(sid, Command(**command_data(service, sid)))
    answer(service, sid, "goals", ["bone"])
    answer(service, sid, "bone_symptoms", ["osteoporosis"])
    view = answer(service, sid, "medical_conditions", ["none"])
    assert (
        "骨质疏松（目标自述）"
        in view["assessment"]["profile"]["fields"]["medical_conditions"]["value"]
    )
    assert view["wellness"]["report"]["reminders"]
    with pytest.raises(ServiceError):
        service.generate(sid, Command(**command_data(service, sid)))


def test_core_chat_updates_override_survey_and_invalidate_pack(service):
    sid = start(service)
    complete(service, sid)
    service.generate(sid, Command(**command_data(service, sid)))
    view = patch(
        service,
        sid,
        diet_type="vegan",
        selected_goals=["basic_nutrition"],
        primary_goal="basic_nutrition",
    )
    assert view["current_run_id"] is None
    survey = view["wellness"]
    assert survey["answers"]["diet_habit"] == "vegan"
    assert "fish_frequency" not in survey["answers"]
    assert "goals" not in survey["answers"]
    assert survey["report"]["goals"] == ["基础营养"]
    assert survey["report"]["goal_observations"] == []


def test_survey_idempotence_stale_revision_and_validation_are_atomic(service):
    sid = start(service)
    command = request(service, sid, "height", 175)
    first = service.answer_wellness(sid, command)
    assert service.answer_wellness(sid, command) == first
    before = service.audit(sid)
    stale = command.model_copy(update={"request_id": "another-request"})
    with pytest.raises(ServiceError, match="问卷已更新"):
        service.answer_wellness(sid, stale)
    for key, value in [
        ("height", 0),
        ("age", True),
        ("age", 26.5),
        ("medications", ["none", "不存在"]),
        ("goals", ["sleep"] * 2),
        ("goals", list(CATALOG["goals"])[:5]),
        ("sleep_onset", "yes"),
    ]:
        with pytest.raises(ServiceError):
            answer(service, sid, key, value)
    assert service.audit(sid) == before
    assert service.get(sid) == first


def test_frozen_questionnaire_survives_catalog_changes(service, monkeypatch):
    sid = start(service)
    answer(service, sid, "height", 175)
    original = service.get(sid)["wellness"]
    changed = copy.deepcopy(CATALOG)
    changed["version"] = "future"
    changed["questions"][0]["text"] = "Changed"
    monkeypatch.setattr("app.services.wellness.CATALOG", changed)
    assert service.get(sid)["wellness"] == original
    assert service.get(start(service))["wellness"]["schema_version"] == "future"


def test_catalog_options_validate_and_none_is_exclusive():
    for q in CATALOG["questions"]:
        if q["kind"] == "number":
            for value in [q["minimum"], q["maximum"]]:
                validate_answer(q, value)
        else:
            for option in q["options"]:
                validate_answer(q, [option] if q["kind"] == "multi" else option)
            if q["kind"] == "multi" and "none" in q["options"]:
                with pytest.raises(ServiceError):
                    validate_answer(q, ["none", next(k for k in q["options"] if k != "none")])


def test_http_wellness_command_and_retry(tmp_path, app_factory):
    with TestClient(app_factory(tmp_path / "http.sqlite")) as client:
        view = client.post("/api/sessions").json()
        sid = view["assessment"]["session_id"]
        payload = dict(
            request_id="wellness-http",
            base_profile_version=0,
            base_wellness_revision=0,
            schema_version=view["wellness"]["schema_version"],
            question_id="age",
            value=26,
        )
        response = client.post(f"/api/sessions/{sid}/wellness/answers", json=payload)
        assert response.status_code == 200
        assert response.json()["wellness"]["answers"]["age"] == 26
        assert (
            client.post(f"/api/sessions/{sid}/wellness/answers", json=payload).json()
            == response.json()
        )


def test_first_report_has_five_scores_from_key_answers_only():
    from app.services.wellness import CATALOG, score_dimensions

    answers = {
        "diet_habit": "balanced",
        "plant_food_frequency": "regular",
        "diet_variety": "varied",
        "fish_frequency": "one_to_two",
        "sleep_hours": 7,
        "sleep_quality": "unrested",
        "late_caffeine": "false",
        "exercise_sessions_per_week": 3,
    }
    dims = {d["id"]: d for d in score_dimensions(CATALOG["report_scoring"], answers, set())}
    assert dims["diet"]["score"] == 86 and dims["diet"]["precision"] == "basic"
    assert dims["sleep"]["score"] == 73  # (92 + 40 + 88) / 3
    assert dims["mood"]["precision"] == "estimated" and dims["mood"]["score"] == 52
    assert dims["lifestyle"]["score"] == 75
