import copy
import hashlib
import json
import subprocess
import sys

import pytest
from pydantic import ValidationError

from app.contracts import (
    ConfigBundle,
    ContractError,
    configuration_snapshots,
    load_bundle,
    validate_expression,
    validate_value,
)
from app.domain.assessment import AcquisitionDecision, AssessmentSnapshot, RuleResult
from app.domain.config import DemoProduct
from app.domain.expressions import Predicate
from app.domain.profile import ProfileState, ProfileValue, ProposedUpdate


def parse(raw):
    # JSON input permits ISO datetime strings while preserving strict field types.
    return ConfigBundle.model_validate_json(json.dumps(raw, ensure_ascii=False))


def validate(raw):
    bundle = parse(raw)
    bundle.validate_references()
    return bundle


def known_field(value, *, confirmed=True, source="questionnaire"):
    return ProfileValue.model_validate_json(
        json.dumps(
            {
                "value": value,
                "status": "known",
                "source": source,
                "confirmed": confirmed,
                "evidence_ids": ["test_evidence"],
                "updated_at": "2026-09-17T12:00:00Z",
            }
        )
    )


def test_committed_bundle_is_internally_consistent():
    bundle = load_bundle()
    assert len(bundle.scenarios.scenarios) == 12
    assert sum(len(s.checkpoints) for s in bundle.scenarios.scenarios) == 19
    optional = {r.id for r in bundle.ruleset.rules if not r.required_for_ready}
    # Besides the activity note, only the new questionnaire's demo expansion rules are
    # optional; they read focus_areas, which Demo 1 scenarios never set.
    assert {r for r in optional if not r.startswith("RULE_FOCUS_")} == {"RULE_ACTIVITY_RECORDED"}
    for rule in bundle.ruleset.rules:
        if rule.id.startswith("RULE_FOCUS_"):
            assert rule.dependencies() == {"focus_areas"}


def test_missing_information_remains_unknown_and_explicit_empty_is_distinct():
    profile = ProfileState(version=0)
    assert profile.get("medications").status == "unknown"
    assert profile.get("medications").value is None
    negative = known_field([])
    assert negative.confirmed is True
    assert negative.value == []


@pytest.mark.parametrize(
    "payload",
    [
        {"status": "unknown", "value": []},
        {"status": "unknown", "confirmed": True},
        {"status": "ambiguous", "value": "mixed"},
        {"status": "known", "value": 6},
        {"status": "unknown", "evidence_ids": ["orphan"]},
    ],
)
def test_invalid_information_states_fail_closed(payload):
    with pytest.raises(ValidationError):
        ProfileValue.model_validate(payload)


def test_llm_cannot_confirm_its_own_output(raw_bundle):
    proposal = raw_bundle["mocks"]["fixtures"][0]["proposal"]
    proposal["fields"]["age"]["confirmed"] = True
    with pytest.raises(ValidationError, match="cannot confirm itself"):
        ProposedUpdate.model_validate_json(json.dumps(proposal))


def test_llm_cannot_claim_a_different_evidence_source(raw_bundle):
    proposal = raw_bundle["mocks"]["fixtures"][0]["proposal"]
    proposal["fields"]["age"]["source"] = "questionnaire"
    with pytest.raises(ValidationError, match="own free-text evidence"):
        ProposedUpdate.model_validate_json(json.dumps(proposal))


def test_rules_derive_dependencies_including_applicability():
    bundle = load_bundle()
    rule = next(r for r in bundle.ruleset.rules if r.id == "RULE_LOW_FISH")
    assert rule.dependencies() == {"selected_goals", "diet_type", "fish_frequency"}


def test_unknown_rule_field_is_rejected(raw_bundle):
    raw_bundle["ruleset"]["rules"][0]["when"]["field"] = "fish_typo"
    with pytest.raises(ContractError, match="unknown field"):
        validate(raw_bundle)


def test_duplicate_rule_id_is_rejected(raw_bundle):
    raw_bundle["ruleset"]["rules"].append(copy.deepcopy(raw_bundle["ruleset"]["rules"][0]))
    with pytest.raises(ContractError, match="duplicate IDs"):
        validate(raw_bundle)


def test_safety_question_cannot_be_hidden_by_branching(raw_bundle):
    question = next(
        q for q in raw_bundle["questions"]["questions"] if q["feature_id"] == "medications"
    )
    question["ask_when"] = {
        "kind": "predicate",
        "field": "diet_type",
        "operator": "eq",
        "value": "vegan",
    }
    with pytest.raises(ContractError, match="safety question cannot be gated"):
        validate(raw_bundle)


def test_registry_and_mandatory_safety_set_cannot_drift(raw_bundle):
    raw_bundle["safety"]["mandatory_fields"].remove("medications")
    with pytest.raises(ContractError, match="must match the field registry"):
        validate(raw_bundle)


def test_question_eligibility_cycle_is_rejected(raw_bundle):
    question = next(
        q for q in raw_bundle["questions"]["questions"] if q["feature_id"] == "diet_type"
    )
    question["ask_when"] = {
        "kind": "predicate",
        "field": "fish_frequency",
        "operator": "eq",
        "value": "less_than_weekly",
    }
    with pytest.raises(ContractError, match="cyclic question"):
        validate(raw_bundle)


@pytest.mark.parametrize("value", [True, "26", -1, 121, 26.5])
def test_age_rejects_coercion_and_invalid_ranges(value):
    spec = next(f for f in load_bundle().registry.fields if f.id == "age")
    with pytest.raises(ContractError):
        validate_value(spec, value)


@pytest.mark.parametrize("value", [float("nan"), float("inf"), -0.5, 25, "6", True])
def test_sleep_hours_reject_invalid_numeric_values(value):
    spec = next(f for f in load_bundle().registry.fields if f.id == "sleep_hours")
    with pytest.raises(ContractError):
        validate_value(spec, value)


def test_rule_operator_must_match_field_type():
    fields = {f.id: f for f in load_bundle().registry.fields}
    with pytest.raises(ContractError, match="requires a number"):
        validate_expression(Predicate(field="diet_type", operator="lt", value=2), fields)


def test_safety_value_cannot_be_inferred(raw_bundle):
    raw_bundle["scenarios"]["scenarios"][0]["checkpoints"][0]["profile"]["fields"]["medications"][
        "source"
    ] = "derived"
    with pytest.raises(ContractError, match="safety information cannot be inferred"):
        validate(raw_bundle)


def test_evidence_must_exist_and_cover_the_field(raw_bundle):
    raw_bundle["scenarios"]["scenarios"][0]["evidence"][0]["field_ids"].remove("age")
    with pytest.raises(ContractError, match="evidence does not cover"):
        validate(raw_bundle)


def test_ready_scenario_cannot_omit_medication_confirmation(raw_bundle):
    del raw_bundle["scenarios"]["scenarios"][0]["checkpoints"][0]["profile"]["fields"][
        "medications"
    ]
    with pytest.raises(ContractError, match="ready but medications"):
        validate(raw_bundle)


def test_primary_goal_must_be_selected(raw_bundle):
    raw_bundle["scenarios"]["scenarios"][1]["checkpoints"][0]["profile"]["fields"]["primary_goal"][
        "value"
    ] = "sleep_energy"
    with pytest.raises(ContractError, match="primary_goal must belong"):
        validate(raw_bundle)


def test_changed_profile_needs_new_version(raw_bundle):
    scenario = next(s for s in raw_bundle["scenarios"]["scenarios"] if s["id"] == "P10")
    scenario["checkpoints"][1]["profile"]["version"] = 1
    with pytest.raises(ContractError, match="advance exactly one version"):
        validate(raw_bundle)


def test_budget_change_does_not_fake_a_profile_update(raw_bundle):
    scenario = next(s for s in raw_bundle["scenarios"]["scenarios"] if s["id"] == "P07")
    scenario["checkpoints"][1]["profile"]["version"] = 2
    with pytest.raises(ContractError, match="unchanged profile must retain"):
        validate(raw_bundle)


def test_expected_pack_cannot_duplicate_existing_ingredients(raw_bundle):
    scenario = next(s for s in raw_bundle["scenarios"]["scenarios"] if s["id"] == "P06")
    scenario["checkpoints"][0]["expected"]["selected_product_ids"] = ["mock_omega3_algae"]
    with pytest.raises(ContractError, match="ingredient overlap"):
        validate(raw_bundle)


def test_expected_pack_cannot_exceed_zero_budget(raw_bundle):
    scenario = next(s for s in raw_bundle["scenarios"]["scenarios"] if s["id"] == "P07")
    scenario["checkpoints"][-1]["expected"]["selected_product_ids"] = ["mock_fiber"]
    with pytest.raises(ContractError, match="exceeds budget"):
        validate(raw_bundle)


def test_expected_pack_requires_diet_compatibility(raw_bundle):
    scenario = next(s for s in raw_bundle["scenarios"]["scenarios"] if s["id"] == "P02")
    # Keep candidate evidence present so this test exercises the diet boundary.
    scenario["checkpoints"][0]["expected"]["candidate_ids"].append("omega3")
    scenario["checkpoints"][0]["expected"]["selected_product_ids"] = ["mock_omega3_fish"]
    with pytest.raises(ContractError, match="compatible confirmed diet"):
        validate(raw_bundle)


def test_no_clinical_dosage_field_can_sneak_into_catalog(raw_bundle):
    product = raw_bundle["catalog"]["products"][0]
    product["dosage_mg"] = 1000
    with pytest.raises(ValidationError, match="Extra inputs"):
        DemoProduct.model_validate(product)


def test_expected_pack_cannot_use_unconfirmed_diet(raw_bundle):
    profile = raw_bundle["scenarios"]["scenarios"][0]["checkpoints"][0]["profile"]
    profile["fields"]["diet_type"]["confirmed"] = False
    with pytest.raises(ContractError, match="compatible confirmed diet"):
        validate(raw_bundle)


def test_ready_state_cannot_expose_an_ask_action():
    with pytest.raises(ValidationError, match="inconsistent"):
        AssessmentSnapshot(
            session_id="demo",
            profile=ProfileState(version=0),
            status="READY_FOR_DEMO",
            next_action=AcquisitionDecision(
                action="ASK", feature_id="age", question_id="q_age", reason_code="MISSING"
            ),
        )


def test_rule_result_cannot_hide_unresolved_information():
    with pytest.raises(ValidationError, match="identify missing"):
        RuleResult(rule_id="test", status="UNRESOLVED")


def test_manifest_contains_recomputable_content_and_changes_with_config(raw_bundle):
    bundle = validate(raw_bundle)
    snapshots = configuration_snapshots(bundle)
    for snapshot in snapshots:
        canonical = json.dumps(
            snapshot.content, ensure_ascii=False, sort_keys=True, separators=(",", ":")
        )
        assert snapshot.sha256 == hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    old_hash = next(s.sha256 for s in snapshots if s.filename == "products.json")
    raw_bundle["catalog"]["products"][0]["description"] += " 更新说明。"
    new_hash = next(
        s.sha256
        for s in configuration_snapshots(validate(raw_bundle))
        if s.filename == "products.json"
    )
    assert old_hash != new_hash


def test_cli_exports_snapshots_and_schemas_without_a_model_key(tmp_path):
    manifest = tmp_path / "snapshot.json"
    schemas = tmp_path / "schemas"
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "app.validate",
            "--manifest",
            str(manifest),
            "--export-schemas",
            str(schemas),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "run app.replay for behavioral evaluation" in result.stdout
    assert len(json.loads(manifest.read_text(encoding="utf-8"))) == 8
    profile_schema = json.loads((schemas / "ProfileState.schema.json").read_text(encoding="utf-8"))
    assert profile_schema["additionalProperties"] is False


def test_cli_invalid_configuration_returns_nonzero(tmp_path):
    result = subprocess.run(
        [sys.executable, "-m", "app.validate", "--data-dir", str(tmp_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    assert result.returncode == 1
    assert "validation FAILED" in result.stdout
