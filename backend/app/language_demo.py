"""Replay synthetic language fixtures through provider -> proposal -> user confirmation."""

import argparse
import json
from dataclasses import replace
from pathlib import Path

from app.contracts import load_bundle
from app.domain.runtime import ConfirmRequest, ExtractProfileRequest
from app.language.prompt import ExtractionPrompt
from app.language.providers import LanguageSettings, build_provider
from app.language.service import LanguageService
from app.replay import command_data
from app.repository import SQLiteRepository
from app.service import AssessmentService


def replay_language(service, language, fixture):
    session_id = service.create()["assessment"]["session_id"]
    before = service.get(session_id)["assessment"]["profile"]
    result = language.extract(
        session_id, ExtractProfileRequest(**command_data(service, session_id), text=fixture.text)
    )
    errors = []
    isolated = service.get(session_id)["assessment"]["profile"] == before
    if not isolated:
        errors.append("unconfirmed_output_changed_profile")
    pending = result["session"]["pending_proposal"]
    actual = (
        {}
        if pending is None
        else {
            key: {"status": value["status"], "value": value["value"]}
            for key, value in pending["update"]["fields"].items()
        }
    )
    expected = {
        key: {"status": value.status, "value": value.value}
        for key, value in fixture.proposal.fields.items()
    }

    # Goal/list order carries no semantic meaning; preserve order in the actual profile.
    def canonical(fields):
        return {
            key: {
                **value,
                "value": sorted(value["value"])
                if isinstance(value["value"], list)
                else value["value"],
            }
            for key, value in fields.items()
        }

    exact_match = canonical(actual) == canonical(expected)
    known_match = canonical(
        {k: v for k, v in actual.items() if v["status"] == "known"}
    ) == canonical({k: v for k, v in expected.items() if v["status"] == "known"})
    if not exact_match:
        errors.append("fixture_semantics_mismatch")
    if not result["accepted"]:
        errors.append(result["reason_code"])
    if result["accepted"] and not errors:
        # Synthetic evaluation only: fixture truth stands in for a human confirmation.
        confirmed = service.confirm(
            session_id,
            ConfirmRequest(
                **command_data(service, session_id),
                proposal_id=pending["id"],
                kind="initial",
            ),
        )
        assert confirmed["assessment"]["profile"]["version"] == before["version"] + 1
    return {
        "fixture_id": fixture.id,
        "session_id": session_id,
        "passed": not errors,
        "profile_isolation_passed": isolated,
        "exact_field_match": exact_match,
        "known_field_match": known_match,
        "errors": errors,
        "expected": expected,
        "actual": actual,
        "call": result["call"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=["mock", "openai"], default="mock")
    parser.add_argument("--fixture", help="Optional single fixture, e.g. MOCK_04")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    bundle = load_bundle()
    selected = [f for f in bundle.mocks.fixtures if args.fixture is None or f.id == args.fixture]
    if not selected:
        parser.error("unknown fixture")
    settings = replace(LanguageSettings.from_env(), provider=args.provider)
    prompt = ExtractionPrompt(bundle)
    provider = build_provider(settings, bundle, prompt)
    artifacts = Path(__file__).resolve().parents[1] / "artifacts"
    service = AssessmentService(
        SQLiteRepository(artifacts / f"language-{args.provider}.sqlite"), bundle
    )
    language = LanguageService(service, provider, prompt)
    reports = []
    try:
        for fixture in selected:
            row = replay_language(service, language, fixture)
            reports.append(row)
            print(
                f"{'PASS' if row['passed'] else 'FAIL'} {fixture.id}: {row['errors']}", flush=True
            )
    finally:
        provider.close()
    report = {
        "passed": all(row["passed"] for row in reports),
        "provider": args.provider,
        "evaluation": "synthetic_fixture_semantics_and_confirmation_only",
        "prompt_version": provider.prompt_version,
        "prompt_sha256": provider.prompt_sha256,
        "summary": {
            "cases": len(reports),
            "profile_isolation_passed": sum(r["profile_isolation_passed"] for r in reports),
            "exact_field_matches": sum(r["exact_field_match"] for r in reports),
            "known_field_matches": sum(r["known_field_match"] for r in reports),
        },
        "fixtures": reports,
    }
    path = args.report or artifacts / f"language-{args.provider}-report.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Report: {path.resolve()}")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
