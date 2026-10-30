"""Explicit M3 integration smoke; real provider calls are opt-in and use synthetic facts."""

import argparse
import json
from dataclasses import replace
from pathlib import Path

from app.contracts import load_bundle
from app.domain.config import PackConstraints
from app.domain.runtime import (
    Command,
    ConfirmRequest,
    ExtractProfileRequest,
    OptimizeRequest,
    ProfilePatch,
)
from app.language.prompt import ExtractionPrompt
from app.language.providers import LanguageSettings, build_provider
from app.language.service import LanguageService
from app.plan_export import plan_csv
from app.plan_replay import reproduce_run
from app.replay import command_data
from app.repository import SQLiteRepository
from app.service import AssessmentService


def verify(directory: Path, provider: str) -> dict:
    directory.mkdir(parents=True, exist_ok=False)
    bundle = load_bundle()
    settings = replace(LanguageSettings.from_env(), provider=provider)
    prompt = ExtractionPrompt(bundle)
    repository = SQLiteRepository(directory / "synthetic.sqlite")
    service = AssessmentService(repository, bundle)
    language = LanguageService(service, build_provider(settings, bundle, prompt), prompt)
    report = {"provider": provider, "synthetic_data_only": True, "passed": False, "checks": {}}
    try:
        sid = service.create()["assessment"]["session_id"]
        fixture = next(f for f in bundle.mocks.fixtures if f.id == "MOCK_04")
        result = language.extract(
            sid, ExtractProfileRequest(**command_data(service, sid), text=fixture.text)
        )
        report["call"] = result["call"]
        report["checks"]["unconfirmed_profile_isolated"] = (
            service.get(sid)["assessment"]["profile"]["version"] == 0
        )
        pending = result["session"]["pending_proposal"]
        actual = (
            {
                k: {"status": v["status"], "value": v["value"]}
                for k, v in pending["update"]["fields"].items()
            }
            if pending
            else {}
        )
        expected = {
            k: {"status": v.status, "value": v.value} for k, v in fixture.proposal.fields.items()
        }
        report.update(fixture_id=fixture.id, actual=actual, expected=expected)
        report["checks"]["strict_fixture_match"] = actual == expected
        if not result["accepted"] or not all(report["checks"].values()):
            return report  # Never confirm unexpected model output to obtain a green smoke test.
        service.confirm(
            sid, ConfirmRequest(**command_data(service, sid), proposal_id=pending["id"])
        )
        case = next(s for s in bundle.scenarios.scenarios if s.id == "P07")
        values = {k: v.value for k, v in case.checkpoints[0].profile.fields.items() if v.confirmed}
        service.patch(sid, ProfilePatch(**command_data(service, sid), updates=values))
        result = service.generate(sid, Command(**command_data(service, sid)))
        original_id = result["run"]["id"]
        export = service.export_plan(sid, original_id)
        report["checks"]["initial_reproduces"] = reproduce_run(export.run_view.run)["passed"]
        result = service.optimize(
            sid,
            OptimizeRequest(
                **command_data(service, sid),
                constraints=PackConstraints(monthly_budget_cents=20000),
            ),
        )
        report["checks"]["budget_respected"] = result["run"]["total_monthly_cost_cents"] <= 20000
        service.patch(
            sid,
            ProfilePatch(**command_data(service, sid), updates={"fish_frequency": "three_or_more"}),
        )
        result = service.generate(sid, Command(**command_data(service, sid)))
        latest = service.export_plan(sid, result["run"]["id"])
        historical = service.export_plan(sid, original_id)
        report["checks"]["old_plan_stale"] = not historical.run_view.is_current
        report["checks"]["latest_reproduces"] = reproduce_run(latest.run_view.run)["passed"]
        report["checks"]["profile_change_applied"] = "mock_omega3_fish" not in (
            latest.run_view.run.selected_product_ids
        )
        for name, item in [("current", latest), ("historical", historical)]:
            (directory / f"{name}.json").write_text(
                item.model_dump_json(indent=2), encoding="utf-8"
            )
            (directory / f"{name}.csv").write_text(plan_csv(item), encoding="utf-8", newline="")
        report["session_id"] = sid
        report["passed"] = all(report["checks"].values())
        return report
    finally:
        repository.close()
        (directory / "report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=["mock", "openai"], default="mock")
    parser.add_argument("--report-dir", type=Path, required=True)
    args = parser.parse_args()
    report = verify(args.report_dir, args.provider)
    print(
        json.dumps(
            {
                "provider": report["provider"],
                "passed": report["passed"],
                "checks": report["checks"],
            },
            indent=2,
        )
    )
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
