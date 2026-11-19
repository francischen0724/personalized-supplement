"""Run with: uv run python -m app.validate [--manifest artifacts/config-snapshot.json]."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from pydantic import ValidationError

from app.contracts import FILES, ContractError, configuration_snapshots, load_bundle
from app.domain.assessment import AssessmentSnapshot, RecommendationRun
from app.domain.profile import ProfileEvidence, ProfileState, ProposedUpdate
from app.domain.runtime import (
    AnswerRequest,
    Command,
    ConfirmRequest,
    DiscardInputRequest,
    ExtractionResponse,
    ExtractProfileRequest,
    GenerationResponse,
    ProfilePatch,
    RejectProposalRequest,
    SessionView,
)
from app.language.contracts import Extraction
from app.services.wellness import CATALOG, check_intake


def rule_fields(bundle) -> set[str]:
    """Fields the decision and safety rules read, from the expression trees."""
    used = set(bundle.safety.mandatory_fields) | {"selected_goals", "primary_goal"}
    for rule in bundle.ruleset.rules:
        used |= rule.dependencies()
    return used


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate domain contracts and demo fixtures")
    parser.add_argument("--data-dir", type=Path)
    parser.add_argument(
        "--manifest", type=Path, help="Write validated config contents and SHA-256 hashes"
    )
    parser.add_argument(
        "--export-schemas", type=Path, help="Export JSON Schemas from Pydantic models"
    )
    args = parser.parse_args()
    try:
        bundle = load_bundle(args.data_dir) if args.data_dir else load_bundle()
    except (ContractError, ValidationError, OSError, ValueError) as error:
        print(f"Contract validation FAILED: {error}")
        return 1
    problems = check_intake(CATALOG, rule_fields(bundle))
    if problems:
        print("Contract validation FAILED: grouped intake: " + "; ".join(problems))
        return 1
    counts = {
        "fields": len(bundle.registry.fields),
        "questions": len(bundle.questions.questions),
        "decision_rules": len(bundle.ruleset.rules),
        "safety_rules": len(bundle.safety.review_rules),
        "products": len(bundle.catalog.products),
        "scenarios": len(bundle.scenarios.scenarios),
        "checkpoints": sum(len(s.checkpoints) for s in bundle.scenarios.scenarios),
        "mock_utterances": len(bundle.mocks.fixtures),
        "intake_primary_questions": sum(len(g["questions"]) for g in CATALOG["intake"]["groups"]),
        "intake_consistency_rules": len(CATALOG["intake"].get("consistency", [])),
    }
    print("Contract validation PASSED")
    print(json.dumps(counts, indent=2))
    print("This command validates contracts only; run app.replay for behavioral evaluation.")
    if args.manifest:
        args.manifest.parent.mkdir(parents=True, exist_ok=True)
        snapshots = [s.model_dump(mode="json") for s in configuration_snapshots(bundle)]
        args.manifest.write_text(
            json.dumps(snapshots, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"Configuration snapshot: {args.manifest.resolve()}")
    if args.export_schemas:
        args.export_schemas.mkdir(parents=True, exist_ok=True)
        models = [model for _, model in FILES.values()] + [
            ProfileState,
            ProfileEvidence,
            ProposedUpdate,
            AssessmentSnapshot,
            RecommendationRun,
            SessionView,
            Command,
            ProfilePatch,
            AnswerRequest,
            GenerationResponse,
            ExtractProfileRequest,
            ExtractionResponse,
            Extraction,
            ConfirmRequest,
            RejectProposalRequest,
            DiscardInputRequest,
        ]
        for model in models:
            output = args.export_schemas / f"{model.__name__}.schema.json"
            output.write_text(
                json.dumps(model.model_json_schema(), ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
        print(f"JSON Schemas: {args.export_schemas.resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
