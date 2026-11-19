"""Pre-study regressions: domain applicability, optimizer explanations and scope gates."""

import json
import tomllib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import __version__
from app.contracts import load_bundle
from app.domain.assessment import CandidateDecision
from app.domain.config import PackConstraints
from app.services.optimizer import PackOptimizer, collect_candidates


@pytest.fixture
def bundle():
    return load_bundle()


@pytest.fixture
def client(tmp_path, app_factory):
    with TestClient(app_factory(tmp_path / "stage6.sqlite")) as client:
        yield client


def persona(bundle, case="P07"):
    return next(s for s in bundle.scenarios.scenarios if s.id == case).checkpoints[0].profile


def seed(client, bundle, changes=None):
    view = client.post("/api/sessions").json()
    sid = view["assessment"]["session_id"]
    updates = {k: v.value for k, v in persona(bundle).fields.items() if v.confirmed}
    updates.update(changes or {})
    response = client.patch(
        f"/api/sessions/{sid}/profile",
        json={"request_id": "seed", "base_profile_version": 0, "updates": updates},
    )
    assert response.status_code == 200, response.text
    return sid, response.json()


def post(client, sid, operation, **payload):
    version = client.get(f"/api/sessions/{sid}").json()["assessment"]["profile"]["version"]
    return client.post(
        f"/api/sessions/{sid}/{operation}",
        json={
            "request_id": f"command-{operation}-{version}",
            "base_profile_version": version,
            **payload,
        },
    )


@pytest.mark.parametrize("diet", ["vegetarian", "vegan"])
def test_adaptive_flow_skips_fish_without_inventing_a_frequency(client, bundle, diet):
    view = client.post("/api/sessions").json()
    sid = view["assessment"]["session_id"]
    answers = {k: v.value for k, v in persona(bundle).fields.items() if v.confirmed}
    answers["diet_type"] = diet
    answers.pop("fish_frequency", None)
    asked = []
    for _ in range(25):
        if view["assessment"]["status"] != "COLLECTING":
            break
        question = view["active_question"]
        field = question["feature_id"]
        assert field != "fish_frequency"
        asked.append(field)
        response = post(
            client,
            sid,
            "answers",
            question_instance_id=question["instance_id"],
            question_id=question["question_id"],
            action="answer",
            value=answers[field],
        )
        assert response.status_code == 200, response.text
        view = response.json()
    assert asked[:7] == bundle.safety.mandatory_fields
    assert view["assessment"]["status"] == "READY_FOR_DEMO"
    assert "fish_frequency" not in view["assessment"]["profile"]["fields"]
    result = post(client, sid, "recommendations")
    assert result.status_code == 200
    run = result.json()["run"]
    assert "omega3" not in {c["candidate_id"] for c in run["candidates"]}
    assert (
        next(r for r in run["rule_results"] if r["rule_id"] == "RULE_LOW_FISH")["status"]
        == "NOT_TRIGGERED"
    )


@pytest.mark.parametrize("diet", ["omnivore", "other"])
def test_nonvegetarian_profile_still_needs_actual_fish_answer(client, bundle, diet):
    # New session with all relevant information except fish, through the public API.
    sid = client.post("/api/sessions").json()["assessment"]["session_id"]
    updates = {
        k: v.value
        for k, v in persona(bundle).fields.items()
        if v.confirmed and k != "fish_frequency"
    }
    updates["diet_type"] = diet
    response = client.patch(
        f"/api/sessions/{sid}/profile",
        json={
            "request_id": "partial",
            "base_profile_version": 0,
            "updates": updates,
        },
    )
    assert response.status_code == 200
    assert response.json()["active_question"]["feature_id"] == "fish_frequency"


def test_budget_reason_compares_replacements_not_just_adding_an_item(client, bundle):
    sid, _ = seed(client, bundle)
    result = post(client, sid, "optimize", constraints={"monthly_budget_cents": 20000})
    assert result.status_code == 200
    run = result.json()["run"]
    assert run["selected_product_ids"] == ["mock_fiber", "mock_omega3_fish"]
    assert run["total_monthly_cost_cents"] == 16000
    assert run["exclusions"]["mock_multi_standard"] == ["LOWER_OBJECTIVE_VALUE"]
    products = {p.id: p for p in bundle.catalog.products}
    alternative = (products["mock_omega3_fish"], products["mock_multi_standard"])
    assert PackOptimizer.feasible(alternative, PackConstraints(monthly_budget_cents=20000))
    assert sum(p.monthly_cost_cents for p in alternative) == 19000
    scores = {c["candidate_id"]: c["score"] for c in run["candidates"]}
    assert sum(scores[p.candidate_id] for p in alternative) == 11
    assert sum(scores[products[p].candidate_id] for p in run["selected_product_ids"]) == 13
    # Explanations are persisted with the exact run, not produced only by the UI.
    assert (
        client.get(f"/api/sessions/{sid}/runs").json()[0]["run"]["exclusions"] == run["exclusions"]
    )


def test_same_candidate_alternative_is_feasible_but_more_expensive(client, bundle):
    sid, _ = seed(client, bundle)
    run = post(client, sid, "recommendations").json()["run"]
    assert run["exclusions"]["mock_omega3_algae"] == ["HIGHER_COST_TIE_BREAK"]


@pytest.mark.parametrize(
    "constraints,reason",
    [
        (PackConstraints(monthly_budget_cents=0), "PRODUCT_EXCEEDS_MONTHLY_BUDGET"),
        (PackConstraints(max_daily_demo_units=0), "PRODUCT_EXCEEDS_DAILY_UNIT_LIMIT"),
        (PackConstraints(max_products=0), "NO_PRODUCTS_ALLOWED"),
    ],
)
def test_infeasible_singletons_have_hard_constraint_reasons(bundle, constraints, reason):
    from app.services.rules import preview

    profile = persona(bundle)
    candidates, _ = collect_candidates(preview(profile, bundle.ruleset), bundle)
    result = PackOptimizer(bundle).optimize(profile, candidates, constraints)
    assert result.selected == []
    assert result.exclusions["mock_multi_standard"] == [reason]


@pytest.mark.parametrize("tie", ["units", "count", "id"])
def test_forced_inclusion_respects_every_later_tie_break(bundle, tie):
    # Local algorithm fixtures only; the shipped product catalogue is unchanged.
    def product(identifier, candidate, cost, units):
        original = bundle.catalog.products[0]
        option = original.quantity_policy.options[0].model_copy(
            update={"units_per_day": units, "candidate_ids": [candidate]}
        )
        return original.model_copy(
            update={
                "id": identifier,
                "price": original.price.model_copy(
                    update={"amount_cents": cost, "basis_units": 30 * units}
                ),
                "quantity_policy": original.quantity_policy.model_copy(
                    update={"options": [option]}
                ),
                "ingredients": [
                    original.ingredients[0].model_copy(update={"ingredient_id": identifier})
                ],
            }
        )

    products = [product("a", "omega3", 100, 1), product("b", "omega3", 100, 1)]
    scores = {"omega3": 2}
    expected = "PRODUCT_ID_TIE_BREAK"
    if tie == "units":
        products[1] = product("b", "omega3", 100, 2)
        expected = "MORE_DAILY_UNITS_TIE_BREAK"
    if tie == "count":
        products = [
            product("a", "omega3", 100, 2),
            product("b", "fiber", 50, 1),
            product("c", "basic_nutrition", 50, 1),
        ]
        scores.update({"fiber": 1, "basic_nutrition": 1})
        expected = "MORE_PRODUCTS_TIE_BREAK"
    candidates = [
        CandidateDecision(candidate_id=k, score=v, rule_ids=["test"], evidence_ids=["test"])
        for k, v in scores.items()
    ]
    modified = bundle.model_copy(
        update={"catalog": bundle.catalog.model_copy(update={"products": list(reversed(products))})}
    )
    result = PackOptimizer(modified).optimize(
        persona(bundle), candidates, PackConstraints(monthly_budget_cents=100)
    )
    assert result.selected == ["a"]
    assert result.exclusions["b"] == [expected]


@pytest.mark.parametrize(
    "field,value,reason",
    [
        ("age", 17, "UNDER_18"),
        ("pregnancy_lactation_status", "pregnant", "PREGNANCY_OR_LACTATION"),
        ("pregnancy_lactation_status", "breastfeeding", "PREGNANCY_OR_LACTATION"),
        ("medications", ["虚构药物"], "MEDICATION_REPORTED"),
        ("medical_conditions", ["虚构健康状况"], "CONDITION_REPORTED"),
        ("allergies", ["虚构过敏原"], "ALLERGY_REPORTED"),
        ("diagnosed_deficiencies", ["虚构检查结果"], "DIAGNOSED_DEFICIENCY_REPORTED"),
        ("existing_supplements", ["other"], "UNRECOGNIZED_SUPPLEMENT"),
    ],
)
def test_every_confirmed_review_branch_blocks_both_generation_routes(
    client, bundle, field, value, reason
):
    sid, view = seed(client, bundle, {field: value})
    assert view["assessment"]["status"] == "REVIEW_REQUIRED"
    assert view["assessment"]["review_reason_codes"] == [reason]
    for endpoint, extra in [
        ("recommendations", {}),
        (
            "optimize",
            {
                "constraints": {
                    "monthly_budget_cents": 0,
                    "max_products": 0,
                }
            },
        ),
    ]:
        response = post(client, sid, endpoint, **extra)
        assert response.status_code == 409
        assert response.json()["detail"]["code"] == "ASSESSMENT_NOT_READY"
    assert client.get(f"/api/sessions/{sid}/runs").json() == []
    assert client.get(f"/api/sessions/{sid}").json() == view


@pytest.mark.parametrize(
    "field",
    [
        "age",
        "pregnancy_lactation_status",
        "medications",
        "medical_conditions",
        "allergies",
        "diagnosed_deficiencies",
        "existing_supplements",
    ],
)
def test_each_unanswered_safety_field_stays_unknown_and_blocks_generation(client, bundle, field):
    sid = client.post("/api/sessions").json()["assessment"]["session_id"]
    updates = {k: v.value for k, v in persona(bundle).fields.items() if v.confirmed and k != field}
    response = client.patch(
        f"/api/sessions/{sid}/profile",
        json={
            "request_id": "partial",
            "base_profile_version": 0,
            "updates": updates,
        },
    )
    assert response.status_code == 200
    view = response.json()
    assert view["assessment"]["unresolved_safety_fields"] == [field]
    assert view["active_question"]["feature_id"] == field
    assert field not in view["assessment"]["profile"]["fields"]
    assert post(client, sid, "recommendations").status_code == 409
    assert client.get(f"/api/sessions/{sid}/runs").json() == []


def test_release_version_matches_health_packages_openapi_and_run(client, bundle):
    root = Path(__file__).resolve().parents[2]
    backend = tomllib.loads((root / "backend/pyproject.toml").read_text(encoding="utf-8"))
    frontend = json.loads((root / "frontend/package.json").read_text(encoding="utf-8"))
    assert __version__ == backend["project"]["version"] == frontend["version"]
    health = client.get("/health").json()
    assert health["release"] == "V1-M3" and health["version"] == __version__
    assert health["stage"] == 5  # Completed engineering milestone, Stage 6 study is separate.
    assert client.get("/openapi.json").json()["info"]["version"] == __version__
    sid, _ = seed(client, bundle)
    assert (
        post(client, sid, "recommendations").json()["run"]["manifest"]["application_version"]
        == __version__
    )
