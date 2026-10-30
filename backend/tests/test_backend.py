import copy
import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.contracts import load_bundle
from app.domain.config import PackConstraints
from app.domain.expressions import AllOf, AnyOf, Predicate
from app.domain.profile import ProfileState
from app.domain.runtime import (
    Command,
    ConfirmRequest,
    OptimizeRequest,
    ProfilePatch,
    ProposalRequest,
)
from app.replay import command_data, replay_scenario
from app.repository import ServiceError, SQLiteRepository
from app.service import AssessmentService
from app.services.optimizer import collect_candidates
from app.services.rules import evaluate, preview


@pytest.fixture
def bundle():
    return load_bundle()


@pytest.fixture
def service(tmp_path, bundle, repository_factory):
    return AssessmentService(repository_factory(tmp_path / "test.sqlite"), bundle)


@pytest.fixture
def client(tmp_path, app_factory):
    with TestClient(app_factory(tmp_path / "http.sqlite")) as result:
        yield result


def seed(service, case_id="P01"):
    scenario = next(s for s in service.bundle.scenarios.scenarios if s.id == case_id)
    session_id = service.create()["assessment"]["session_id"]
    values = {
        key: value.value
        for key, value in scenario.checkpoints[0].profile.fields.items()
        if value.status == "known" and value.confirmed
    }
    service.patch(
        session_id,
        ProfilePatch(**command_data(service, session_id), updates=values, kind="initial"),
    )
    return session_id


@pytest.mark.parametrize("case_id", [f"P{i:02}" for i in range(1, 13)])
def test_all_personas_execute_real_state_transitions(service, case_id):
    scenario = next(s for s in service.bundle.scenarios.scenarios if s.id == case_id)
    report = replay_scenario(service, scenario)
    assert report["passed"]
    assert len(report["checkpoints"]) == len(scenario.checkpoints)


def test_three_valued_logic_suppresses_irrelevant_missing_fields(bundle):
    profile = bundle.scenarios.scenarios[0].checkpoints[0].profile
    unknown = Predicate(field="missing", operator="eq", value=1)
    yes = Predicate(field="age", operator="eq", value=26)
    no = Predicate(field="age", operator="eq", value=50)
    for clauses in ([unknown, no], [no, unknown]):
        result = evaluate(AllOf(clauses=clauses), profile)
        assert result.truth is False and not result.missing
    for clauses in ([unknown, yes], [yes, unknown]):
        result = evaluate(AnyOf(clauses=clauses), profile)
        assert result.truth is True and not result.missing
    result = evaluate(AllOf(clauses=[unknown, yes]), profile)
    assert result.truth is None and result.missing == {"missing"}


def test_unconfirmed_value_cannot_trigger_rule(bundle):
    profile = bundle.scenarios.scenarios[0].checkpoints[0].profile
    data = profile.model_dump(mode="json")
    data["fields"]["fish_frequency"]["confirmed"] = False
    result = preview(ProfileState.model_validate_json(json.dumps(data)), bundle.ruleset)
    fish = next(r for r in result.rule_results if r.rule_id == "RULE_LOW_FISH")
    assert fish.status == "UNRESOLVED" and fish.missing_fields == ["fish_frequency"]


def test_final_trace_reuses_preview_and_persists_after_restart(service, reopen_repository):
    session_id = seed(service)
    result = service.generate(session_id, Command(**command_data(service, session_id)))
    run = result["run"]
    profile = ProfileState.model_validate_json(json.dumps(run["profile_snapshot"]))
    assert (
        run["rule_results"]
        == preview(profile, service.bundle.ruleset).model_dump(mode="json")["rule_results"]
    )
    restarted = AssessmentService(reopen_repository(service.repository), service.bundle)
    assert restarted.get(session_id) == service.get(session_id)
    assert restarted.runs(session_id)[0]["run"] == run
    audit = restarted.audit(session_id)
    evidence_ids = {e["id"] for e in audit["evidence"]}
    assert all(set(c["evidence_ids"]) <= evidence_ids for c in run["candidates"])
    assert len(run["manifest"]["config_snapshots"]) == 6
    assert run["manifest"]["source_sha256"]


def test_concurrent_updates_and_idempotent_retries(service):
    session_id = service.create()["assessment"]["session_id"]
    commands = [
        ProfilePatch(request_id=f"edit-{age}", base_profile_version=0, updates={"age": age})
        for age in (25, 26)
    ]

    def apply(command):
        try:
            return service.patch(session_id, command)
        except ServiceError as error:
            return error.code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(apply, commands))
    assert sum(isinstance(result, dict) for result in results) == 1
    assert "STALE_PROFILE_VERSION" in results
    winner = commands[next(i for i, result in enumerate(results) if isinstance(result, dict))]
    before = service.audit(session_id)
    assert service.patch(session_id, winner) == next(r for r in results if isinstance(r, dict))
    assert service.audit(session_id) == before
    with pytest.raises(ServiceError, match="request_id"):
        service.patch(session_id, winner.model_copy(update={"updates": {"age": 27}}))


def test_invalid_batch_rolls_back_profile_evidence_and_events(service):
    session_id = service.create()["assessment"]["session_id"]
    before_view, before_audit = service.get(session_id), service.audit(session_id)
    with pytest.raises(ServiceError) as error:
        service.patch(
            session_id,
            ProfilePatch(
                **command_data(service, session_id),
                updates={
                    "age": 26,
                    "selected_goals": ["basic_nutrition"],
                    "primary_goal": "sleep_energy",
                },
            ),
        )
    assert error.value.status == 422
    assert service.get(session_id) == before_view
    assert service.audit(session_id) == before_audit


def test_profile_update_invalidates_old_run_but_keeps_history(service):
    session_id = seed(service, "P07")
    first = service.generate(session_id, Command(**command_data(service, session_id)))["run"]
    service.patch(
        session_id,
        ProfilePatch(
            **command_data(service, session_id),
            updates={"fish_frequency": "three_or_more"},
            kind="life_change",
        ),
    )
    assert service.get(session_id)["current_run_id"] is None
    old = service.runs(session_id)[0]
    assert not old["is_current"] and "PROFILE_CHANGED" in old["stale_reasons"]
    assert old["run"] == first
    second = service.generate(session_id, Command(**command_data(service, session_id)))["run"]
    assert "mock_omega3_fish" not in second["selected_product_ids"]
    assert len(service.audit(session_id)["evidence"]) == 2


def test_budget_update_preserves_profile_and_does_not_ask_questions(service):
    session_id = seed(service, "P07")
    before = service.get(session_id)["assessment"]["profile"]
    question_count = sum(
        e["kind"] == "question_selected" for e in service.audit(session_id)["events"]
    )
    result = service.optimize(
        session_id,
        OptimizeRequest(
            **command_data(service, session_id),
            constraints=PackConstraints(monthly_budget_cents=20000),
        ),
    )["run"]
    assert result["selected_product_ids"] == ["mock_fiber", "mock_omega3_fish"]
    assert service.get(session_id)["assessment"]["profile"] == before
    assert (
        sum(e["kind"] == "question_selected" for e in service.audit(session_id)["events"])
        == question_count
    )


def test_optimizer_does_not_use_greedy_selection(service):
    session_id = seed(service, "P07")
    # 150 yuan: greedy score order would take omega3 (7); fiber + multi score 10 wins.
    run = service.optimize(
        session_id,
        OptimizeRequest(
            **command_data(service, session_id),
            constraints=PackConstraints(monthly_budget_cents=15000),
        ),
    )["run"]
    assert run["selected_product_ids"] == ["mock_fiber", "mock_multi_standard"]
    assert run["total_monthly_cost_cents"] == 15000


def test_zero_products_and_existing_ingredients_are_hard_constraints(service):
    session_id = seed(service, "P06")
    run = service.generate(session_id, Command(**command_data(service, session_id)))["run"]
    assert run["selected_product_ids"] == []
    assert "OVERLAPS_EXISTING_SUPPLEMENT" in run["exclusions"]["mock_omega3_algae"]
    session_id = seed(service, "P07")
    run = service.optimize(
        session_id,
        OptimizeRequest(
            **command_data(service, session_id), constraints=PackConstraints(max_products=0)
        ),
    )["run"]
    assert run["selected_product_ids"] == [] and run["total_monthly_cost_cents"] == 0


def test_optimizer_does_not_count_alternative_skus_twice(service):
    session_id = seed(service)
    profile = ProfileState.model_validate_json(
        json.dumps(service.get(session_id)["assessment"]["profile"])
    )
    candidates, _ = collect_candidates(preview(profile, service.bundle.ruleset), service.bundle)
    result = service.optimizer.optimize(profile, candidates, PackConstraints())
    assert result.selected == ["mock_omega3_fish"]


def test_new_products_with_overlapping_ingredients_cannot_be_combined(service):
    session_id = seed(service, "P02")
    service.patch(
        session_id,
        ProfilePatch(**command_data(service, session_id), updates={"diet_variety": "limited"}),
    )
    run = service.generate(session_id, Command(**command_data(service, session_id)))["run"]
    assert {c["candidate_id"] for c in run["candidates"]} == {"b12", "basic_nutrition"}
    assert run["selected_product_ids"] == ["mock_b12"]
    products = {p.id: p for p in service.bundle.catalog.products}
    assert not service.optimizer.feasible(
        (products["mock_b12"], products["mock_multi_vegan"]), PackConstraints()
    )
    # The multi is a feasible replacement, but its candidate scores below B12.
    assert run["exclusions"]["mock_multi_vegan"] == ["LOWER_OBJECTIVE_VALUE"]


def test_generation_retry_does_not_append_duplicate_run(service):
    session_id = seed(service)
    command = Command(**command_data(service, session_id))
    first = service.generate(session_id, command)
    before = service.audit(session_id)
    assert service.generate(session_id, command) == first
    assert len(service.runs(session_id)) == 1
    assert service.audit(session_id) == before


def test_repository_refuses_newer_schema_without_overwriting_version(tmp_path):
    path = tmp_path / "newer.sqlite"
    with sqlite3.connect(path) as connection:
        connection.execute("PRAGMA user_version=2")
    with pytest.raises(RuntimeError, match="schema version: 2"):
        SQLiteRepository(path)
    with sqlite3.connect(path) as connection:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == 2


def test_changed_configuration_blocks_mutation_but_preserves_old_runs(service):
    session_id = seed(service)
    service.generate(session_id, Command(**command_data(service, session_id)))
    changed = copy.deepcopy(service.bundle)
    changed.ruleset.rules[0] = changed.ruleset.rules[0].model_copy(update={"score": 10})
    restarted = AssessmentService(service.repository, changed)
    assert restarted.get(session_id)["configuration_changed"] is True
    with pytest.raises(ServiceError) as error:
        restarted.generate(session_id, Command(**command_data(restarted, session_id)))
    assert error.value.code == "CONFIGURATION_CHANGED"
    assert "CONFIGURATION_CHANGED" in restarted.runs(session_id)[0]["stale_reasons"]


def proposal_for(service, session_id, values):
    proposal = copy.deepcopy(service.bundle.mocks.fixtures[0].proposal.model_dump(mode="json"))
    prototype = proposal["fields"]["age"]
    proposal["fields"] = {
        key: {**prototype, "value": value, "status": "known"} for key, value in values.items()
    }
    proposal["base_profile_version"] = command_data(service, session_id)["base_profile_version"]
    return ProposalRequest(
        **command_data(service, session_id),
        raw_text="离线提取结果测试",
        payload=json.dumps(proposal),
    )


def test_pending_proposal_blocks_generation_until_confirmation(service):
    session_id = seed(service)
    old_profile = service.get(session_id)["assessment"]["profile"]
    proposal = service.ingest_proposal(
        session_id, proposal_for(service, session_id, {"medications": ["演示药物"]})
    )
    assert service.get(session_id)["assessment"]["profile"] == old_profile
    assert service.get(session_id)["assessment"]["next_action"]["action"] == "CONFIRM"
    with pytest.raises(ServiceError) as error:
        service.generate(session_id, Command(**command_data(service, session_id)))
    assert error.value.code == "ASSESSMENT_NOT_READY"
    result = service.confirm(
        session_id,
        ConfirmRequest(
            **command_data(service, session_id),
            proposal_id=proposal["proposal_id"],
            resolutions={"medications": "use_proposed"},
        ),
    )
    assert result["assessment"]["status"] == "REVIEW_REQUIRED"


def test_stop_resume_preserves_pending_safety_information(service):
    session_id = seed(service)
    service.ingest_proposal(
        session_id, proposal_for(service, session_id, {"medications": ["演示药物"]})
    )
    stopped = service.stop(session_id, Command(**command_data(service, session_id)))
    assert stopped["assessment"]["status"] == "INCOMPLETE"
    resumed = service.resume(session_id, Command(**command_data(service, session_id)))
    assert resumed["assessment"]["next_action"]["action"] == "CONFIRM"
    with pytest.raises(ServiceError):
        service.generate(session_id, Command(**command_data(service, session_id)))


def test_stale_provider_output_cannot_overwrite_manual_update(service):
    session_id = seed(service)
    pending_request = proposal_for(service, session_id, {"fish_frequency": "less_than_weekly"})
    service.patch(
        session_id,
        ProfilePatch(
            **command_data(service, session_id), updates={"fish_frequency": "three_or_more"}
        ),
    )
    before = service.get(session_id)
    with pytest.raises(ServiceError) as error:
        service.ingest_proposal(session_id, pending_request)
    assert error.value.code == "STALE_PROFILE_VERSION"
    assert service.get(session_id) == before


def test_invalid_confirmation_keeps_proposal_and_evidence_unchanged(service):
    session_id = seed(service)
    proposal = service.ingest_proposal(
        session_id, proposal_for(service, session_id, {"primary_goal": "dietary_preferences"})
    )
    before_view, before_audit = service.get(session_id), service.audit(session_id)
    with pytest.raises(ServiceError) as error:
        service.confirm(
            session_id,
            ConfirmRequest(
                **command_data(service, session_id),
                proposal_id=proposal["proposal_id"],
                resolutions={"primary_goal": "use_proposed"},
            ),
        )
    assert error.value.status == 422
    assert service.get(session_id) == before_view
    assert service.audit(session_id) == before_audit


def post_command(client, session_id, path, **extra):
    view = client.get(f"/api/sessions/{session_id}").json()
    from app.services.profiles import identifier

    return client.post(
        f"/api/sessions/{session_id}/{path}",
        json={
            "request_id": identifier(),
            "base_profile_version": view["assessment"]["profile"]["version"],
            **extra,
        },
    )


def test_api_walks_entire_adaptive_flow_without_llm(client, bundle):
    view = client.post("/api/sessions").json()
    session_id = view["assessment"]["session_id"]
    answers = bundle.scenarios.scenarios[0].checkpoints[0].profile.fields
    asked = []
    for _ in range(25):
        if view["assessment"]["status"] != "COLLECTING":
            break
        question = view["active_question"]
        asked.append(question["feature_id"])
        response = post_command(
            client,
            session_id,
            "answers",
            question_instance_id=question["instance_id"],
            question_id=question["question_id"],
            action="answer",
            value=answers[question["feature_id"]].value,
        )
        assert response.status_code == 200, response.text
        view = response.json()
    assert view["assessment"]["status"] == "READY_FOR_DEMO"
    assert len(asked) == len(set(asked))
    assert "exercise_sessions_per_week" not in asked
    response = post_command(client, session_id, "recommendations")
    assert response.status_code == 200, response.text
    run = response.json()["run"]
    assert run["selected_product_ids"] == ["mock_omega3_fish"]
    assert client.get(f"/api/sessions/{session_id}/runs").json()[0]["is_current"]
    assert client.get("/health").json()["llm_enabled"] is False


@pytest.mark.parametrize("endpoint", ["recommendations", "optimize"])
def test_api_cannot_bypass_missing_safety_information(client, endpoint):
    session_id = client.post("/api/sessions").json()["assessment"]["session_id"]
    extra = {"constraints": {"monthly_budget_cents": 20000}} if endpoint == "optimize" else {}
    before = client.get(f"/api/sessions/{session_id}").json()
    response = post_command(client, session_id, endpoint, **extra)
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "ASSESSMENT_NOT_READY"
    assert client.get(f"/api/sessions/{session_id}").json() == before
    assert client.get(f"/api/sessions/{session_id}/runs").json() == []


@pytest.mark.parametrize("endpoint", ["recommendations", "optimize"])
def test_api_cannot_generate_for_confirmed_out_of_scope_profile(client, endpoint, bundle):
    session_id = client.post("/api/sessions").json()["assessment"]["session_id"]
    fields = bundle.scenarios.scenarios[2].checkpoints[0].profile.fields
    response = client.patch(
        f"/api/sessions/{session_id}/profile",
        json={
            "request_id": "out-of-scope",
            "base_profile_version": 0,
            "updates": {key: field.value for key, field in fields.items() if field.confirmed},
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["assessment"]["status"] == "REVIEW_REQUIRED"
    extra = {"constraints": {"max_products": 0}} if endpoint == "optimize" else {}
    assert post_command(client, session_id, endpoint, **extra).status_code == 409
    assert client.get(f"/api/sessions/{session_id}/runs").json() == []


def test_decline_requires_resume_and_does_not_imply_a_negative_answer(client):
    view = client.post("/api/sessions").json()
    session_id = view["assessment"]["session_id"]
    question = view["active_question"]
    declined = post_command(
        client,
        session_id,
        "answers",
        question_instance_id=question["instance_id"],
        question_id=question["question_id"],
        action="decline",
    ).json()
    assert declined["assessment"]["status"] == "INCOMPLETE"
    field = declined["assessment"]["profile"]["fields"][question["feature_id"]]
    assert field["status"] == "unknown" and field["value"] is None
    resumed = post_command(client, session_id, "resume").json()
    assert resumed["assessment"]["status"] == "COLLECTING"
    assert resumed["active_question"]["feature_id"] == question["feature_id"]
    assert resumed["active_question"]["instance_id"] != question["instance_id"]


def test_get_is_read_only_and_unknown_answers_have_bounded_clarifications(client):
    view = client.post("/api/sessions").json()
    session_id = view["assessment"]["session_id"]
    audit_url = f"/api/sessions/{session_id}/audit"
    before = client.get(audit_url).json()
    for _ in range(3):
        assert client.get(f"/api/sessions/{session_id}").json() == view
    assert client.get(audit_url).json() == before
    for number in (1, 2, 3):
        question = view["active_question"]
        response = post_command(
            client,
            session_id,
            "answers",
            question_instance_id=question["instance_id"],
            question_id=question["question_id"],
            action="unknown",
        )
        assert response.status_code == 200, response.text
        view = response.json()
        if number < 3:
            assert view["active_question"]["clarification_number"] == number
        else:
            assert view["assessment"]["status"] == "INCOMPLETE"
            assert view["assessment"]["next_action"]["reason_code"] == "CLARIFICATION_LIMIT"
    assert post_command(client, session_id, "recommendations").status_code == 409


def test_duplicate_question_submission_is_idempotent(client):
    view = client.post("/api/sessions").json()
    session_id = view["assessment"]["session_id"]
    question = view["active_question"]
    body = {
        "request_id": "same-answer",
        "base_profile_version": 0,
        "question_instance_id": question["instance_id"],
        "question_id": question["question_id"],
        "action": "answer",
        "value": 26,
    }
    url = f"/api/sessions/{session_id}/answers"
    first = client.post(url, json=body)
    assert first.status_code == 200, first.text
    before = client.get(f"/api/sessions/{session_id}/audit").json()
    second = client.post(url, json=body)
    assert second.json() == first.json()
    assert client.get(f"/api/sessions/{session_id}/audit").json() == before
    body.update(request_id="different-id", base_profile_version=1)
    assert client.post(url, json=body).status_code == 409


def test_api_rejects_unknown_fields_and_type_coercion(client):
    session_id = client.post("/api/sessions").json()["assessment"]["session_id"]
    for updates in ({"age": True}, {"age": "26"}, {"age": -1}, {"medications": [""]}, {"typo": 10}):
        response = client.patch(
            f"/api/sessions/{session_id}/profile",
            json={"request_id": "invalid", "base_profile_version": 0, "updates": updates},
        )
        assert response.status_code == 422, response.text
    response = client.patch(
        f"/api/sessions/{session_id}/profile",
        json={
            "request_id": "invalid-state",
            "base_profile_version": 0,
            "updates": {"age": 26},
            "status": "READY_FOR_DEMO",
        },
    )
    assert response.status_code == 422
    assert client.get(f"/api/sessions/{session_id}").json()["assessment"]["profile"]["version"] == 0
