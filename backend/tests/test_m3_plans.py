"""Business acceptance for fixed SKU quantities, frozen plans and review-only exports."""

import csv
import io
import json
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.contracts import ConfigBundle, ContractError, load_bundle
from app.domain.assessment import CandidateDecision, RecommendationRun
from app.domain.config import PackConstraints
from app.domain.runtime import Command, PlanExport, ProfilePatch
from app.domain.sku import DailyPlan, DemoProduct
from app.plan_export import plan_csv
from app.plan_replay import reproduce_run
from app.replay import command_data
from app.repository import ServiceError
from app.service import AssessmentService
from app.services.optimizer import PackOptimizer
from app.services.plans import build_plan


@pytest.fixture
def bundle():
    return load_bundle()


@pytest.fixture
def service(tmp_path, bundle, repository_factory):
    return AssessmentService(repository_factory(tmp_path / "m3.sqlite"), bundle)


def persona(bundle):
    return next(s for s in bundle.scenarios.scenarios if s.id == "P07").checkpoints[0].profile


def seed(service, changes=None):
    sid = service.create()["assessment"]["session_id"]
    values = {k: v.value for k, v in persona(service.bundle).fields.items() if v.confirmed}
    values.update(changes or {})
    service.patch(sid, ProfilePatch(**command_data(service, sid), updates=values))
    return sid


def generate(service, sid):
    result = service.generate(sid, Command(**command_data(service, sid)))
    return RecommendationRun.model_validate_json(json.dumps(result["run"]))


def candidate(key, score):
    return CandidateDecision(
        candidate_id=key,
        score=score,
        rule_ids=["synthetic-rule"],
        evidence_ids=["synthetic-evidence"],
    )


@pytest.mark.parametrize(
    "failure",
    [
        "missing_ingredients",
        "missing_form",
        "unknown_unit",
        "negative",
        "nan",
        "bad_serving",
        "fractional_quantity",
        "boolean_quantity",
        "duplicate_quantity",
        "too_many_options",
        "duplicate_ingredient",
        "zero_price_basis",
        "false_approval",
    ],
)
def test_reject_incomplete_or_inconsistent_catalog(bundle, failure):
    raw = bundle.catalog.products[0].model_dump(mode="json")
    if failure == "missing_ingredients":
        raw["ingredients"] = []
    elif failure == "missing_form":
        del raw["ingredients"][0]["chemical_form"]
    elif failure == "unknown_unit":
        raw["ingredients"][0]["unit"] = "IU"
    elif failure in {"negative", "nan"}:
        raw["ingredients"][0]["amount_per_unit"] = "-1" if failure == "negative" else "NaN"
    elif failure == "bad_serving":
        raw["label_serving_units"] = 2
    elif failure in {"fractional_quantity", "boolean_quantity"}:
        raw["quantity_policy"]["options"][0]["units_per_day"] = (
            1.5 if failure == "fractional_quantity" else True
        )
    elif failure in {"duplicate_quantity", "too_many_options"}:
        raw["quantity_policy"]["options"] *= 2 if failure == "duplicate_quantity" else 4
    elif failure == "duplicate_ingredient":
        raw["ingredients"] *= 2
    elif failure == "zero_price_basis":
        raw["price"]["basis_units"] = 0
    else:
        raw["source"]["review_status"] = "approved"
    with pytest.raises(ValidationError):
        DemoProduct.model_validate_json(json.dumps(raw))


def test_ingredient_unit_and_candidate_references_are_checked(raw_bundle):
    raw_bundle["catalog"]["products"][1]["ingredients"][0]["unit"] = "g"
    with pytest.raises(ContractError, match="consistent names and units"):
        ConfigBundle.model_validate_json(json.dumps(raw_bundle)).validate_references()
    raw_bundle["catalog"]["products"][1]["ingredients"][0]["unit"] = "mg"
    raw_bundle["catalog"]["products"][1]["quantity_policy"]["options"][0]["candidate_ids"] = [
        "made_up_candidate"
    ]
    with pytest.raises(ContractError, match="unknown candidate"):
        ConfigBundle.model_validate_json(json.dumps(raw_bundle)).validate_references()


def test_more_units_do_not_receive_more_score_and_price_rounds_once(bundle):
    raw = bundle.catalog.products[1].model_dump(mode="json")
    raw["price"].update(amount_cents=1, basis_units=7)
    sku = DemoProduct.model_validate_json(json.dumps(raw))
    scoped = bundle.model_copy(
        update={"catalog": bundle.catalog.model_copy(update={"products": [sku]})}
    )
    pack = PackOptimizer(scoped).optimize(
        persona(bundle), [candidate("omega3", 5)], PackConstraints()
    )
    assert pack.quantities == {sku.id: 1}
    assert pack.cost == 5  # ceil(30/7), not 30 * ceil(1/7).
    plan = build_plan(scoped, pack, [candidate("omega3", 5)])
    assert plan.lines[0].total_units == 30
    assert plan.ingredient_totals[0].amount_per_day == Decimal("5")


def test_compound_coverage_quantity_and_budget_are_jointly_selected(bundle):
    vegan_multi = next(p for p in bundle.catalog.products if p.id == "mock_multi_vegan")
    raw = vegan_multi.model_dump(mode="json")
    option = raw["quantity_policy"]["options"][0]
    raw["quantity_policy"]["options"] = [
        dict(option, units_per_day=1, candidate_ids=["basic_nutrition"]),
        dict(option, units_per_day=2, candidate_ids=["basic_nutrition", "b12"]),
    ]
    sku = DemoProduct.model_validate_json(json.dumps(raw))
    scoped = bundle.model_copy(
        update={"catalog": bundle.catalog.model_copy(update={"products": [sku]})}
    )
    candidates = [candidate("basic_nutrition", 5), candidate("b12", 3)]
    engine = PackOptimizer(scoped)
    pack = engine.optimize(persona(bundle), candidates, PackConstraints())
    assert pack.quantities == {sku.id: 2}
    plan = build_plan(scoped, pack, candidates)
    assert plan.lines[0].covered_candidate_ids == ["b12", "basic_nutrition"]
    assert [i.amount_per_day for i in plan.ingredient_totals] == [Decimal("10")] * 2
    limited = engine.optimize(
        persona(bundle), candidates, PackConstraints(monthly_budget_cents=6000)
    )
    assert limited.quantities == {sku.id: 1}
    assert limited.cost == 6000
    empty = engine.optimize(persona(bundle), candidates, PackConstraints(max_daily_demo_units=0))
    assert empty.selected == []
    assert empty.exclusions[sku.id] == ["PRODUCT_EXCEEDS_DAILY_UNIT_LIMIT"]


def test_same_candidate_is_scored_once_even_without_ingredient_overlap(bundle):
    a = bundle.catalog.products[0]
    b = bundle.catalog.products[1]
    b = b.model_copy(
        update={
            "ingredients": [
                b.ingredients[0].model_copy(update={"ingredient_id": "different_demo_ingredient"})
            ]
        }
    )
    scoped = bundle.model_copy(
        update={"catalog": bundle.catalog.model_copy(update={"products": [a, b]})}
    )
    pack = PackOptimizer(scoped).optimize(
        persona(bundle), [candidate("omega3", 5)], PackConstraints()
    )
    assert pack.selected == [a.id]
    assert pack.exclusions[b.id] == ["HIGHER_COST_TIE_BREAK"]


def test_existing_compound_ingredients_all_block_and_unknown_stays_unknown(service):
    sid = seed(service, {"existing_supplements": ["mock_b12"]})
    run = generate(service, sid)
    assert run.exclusions["mock_multi_standard"] == ["OVERLAPS_EXISTING_SUPPLEMENT"]
    sid = seed(service, {"existing_supplements": ["other"]})
    with pytest.raises(ServiceError, match="不能生成方案"):
        generate(service, sid)


def test_frozen_plan_survives_new_catalog_and_reproduces_without_it(service, reopen_repository):
    sid = seed(service)
    command = Command(**command_data(service, sid))
    result = service.generate(sid, command)
    assert service.generate(sid, command) == result
    original = service.export_plan(sid, result["run"]["id"])
    before = original.run_view.run.daily_plan.model_dump(mode="json")
    raw = service.bundle.model_dump(mode="json")
    raw["catalog"]["version"] = "2.0.1"
    raw["catalog"]["products"][0].update(name="Changed catalogue name", sku_version="demo-2")
    raw["catalog"]["products"][0]["price"]["amount_cents"] *= 2
    changed = ConfigBundle.model_validate_json(json.dumps(raw))
    fresh = AssessmentService(reopen_repository(service.repository), changed)
    export = fresh.export_plan(sid, result["run"]["id"])
    assert export.run_view.run.daily_plan.model_dump(mode="json") == before
    assert not export.run_view.is_current
    assert "CONFIGURATION_CHANGED" in export.run_view.stale_reasons
    assert reproduce_run(export.run_view.run)["passed"]
    assert len(fresh.runs(sid)) == 1


def test_legacy_run_remains_readable_without_inventing_plan(service):
    sid = seed(service)
    raw = generate(service, sid).model_dump(mode="json")
    raw.pop("daily_plan")
    raw["id"] = "legacy-run"
    legacy = RecommendationRun.model_validate_json(json.dumps(raw))
    with service.repository.transaction() as work:
        work.add_run(legacy)
    assert service.runs(sid)[-1]["run"]["daily_plan"] is None
    with pytest.raises(ServiceError) as error:
        service.export_plan(sid, "legacy-run")
    assert error.value.code == "LEGACY_PLAN_UNAVAILABLE"


def test_reproduction_rejects_changed_snapshot_and_reports_changed_decisions(service):
    run = generate(service, seed(service))
    assert reproduce_run(run)["passed"]
    changed = run.model_copy(update={"exclusions": {}})
    assert not reproduce_run(changed)["passed"]
    raw = run.model_dump(mode="json")
    raw["manifest"]["config_snapshots"][0]["content"]["version"] = "9.9.9"
    with pytest.raises(ValueError, match="hash mismatch"):
        reproduce_run(RecommendationRun.model_validate_json(json.dumps(raw)))


def test_plan_rejects_inconsistent_totals_and_quantities(service):
    run = generate(service, seed(service))
    for field, value in [("units_per_day", 4), ("period_cost_cents", 1)]:
        raw = run.daily_plan.model_dump(mode="json")
        raw["lines"][0][field] = value
        with pytest.raises(ValidationError):
            DailyPlan.model_validate_json(json.dumps(raw))
    raw = run.daily_plan.model_dump(mode="json")
    raw["ingredient_totals"][0]["amount_per_day"] = "999"
    with pytest.raises(ValidationError, match="ingredient totals"):
        DailyPlan.model_validate_json(json.dumps(raw))


def test_http_exports_are_read_only_scoped_and_label_history(tmp_path, app_factory):
    with TestClient(app_factory(tmp_path / "m3-http.sqlite")) as client:
        service = client.app.state.service
        sid = seed(service)
        run = generate(service, sid)
        path = f"/api/sessions/{sid}/runs/{run.id}/plan"
        audit = service.audit(sid)
        response = client.get(path)
        assert response.status_code == 200
        export = PlanExport.model_validate_json(response.text)
        assert export.run_view.is_current
        assert reproduce_run(export.run_view.run)["passed"]
        csv_response = client.get(path + "?format=csv")
        rows = list(csv.DictReader(io.StringIO(csv_response.text.lstrip("\ufeff"))))
        assert len(rows) == len(run.daily_plan.lines)
        assert all(r["purpose"] == "assessment_demo_not_for_production" for r in rows)
        assert rows[0]["is_current"] == "True"
        assert client.get(path + "?format=exe").status_code == 422
        assert service.audit(sid) == audit
        service.patch(sid, ProfilePatch(**command_data(service, sid), updates={"age": 27}))
        stale = client.get(path).json()["run_view"]
        assert not stale["is_current"] and "PROFILE_CHANGED" in stale["stale_reasons"]
        assert stale["run"]["daily_plan"] == run.daily_plan.model_dump(mode="json")
        other_sid = seed(service)
        assert client.get(f"/api/sessions/{other_sid}/runs/{run.id}/plan").status_code == 404


def test_empty_plan_exports_metadata_and_csv_formula_is_literal(service):
    sid = seed(service)
    from app.domain.runtime import OptimizeRequest

    result = service.optimize(
        sid,
        OptimizeRequest(**command_data(service, sid), constraints=PackConstraints(max_products=0)),
    )
    export = service.export_plan(sid, result["run"]["id"])
    assert export.run_view.run.daily_plan.lines == []
    assert reproduce_run(export.run_view.run)["passed"]
    rows = list(csv.DictReader(io.StringIO(plan_csv(export).lstrip("\ufeff"))))
    assert len(rows) == 1 and rows[0]["total_cost_cents"] == "0" and not rows[0]["sku_id"]
    sid = seed(service)
    run = generate(service, sid)
    raw = service.export_plan(sid, run.id).model_dump(mode="json")
    raw["run_view"]["run"]["daily_plan"]["lines"][0]["name"] = "=SUM(1,1)"
    text = plan_csv(PlanExport.model_validate_json(json.dumps(raw)))
    assert "'=SUM(1,1)" in text
