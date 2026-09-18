"""Execute fixed personas through real application commands and persistent SQLite storage."""

import argparse
import json
from pathlib import Path

from app.contracts import load_bundle
from app.domain.runtime import (
    Command,
    ConflictRequest,
    OptimizeRequest,
    ProfilePatch,
    ProposalRequest,
)
from app.repository import SQLiteRepository
from app.service import AssessmentService
from app.services.profiles import identifier


def command_data(service, session_id):
    view = service.get(session_id)
    return {
        "request_id": identifier(),
        "base_profile_version": view["assessment"]["profile"]["version"],
    }


def replay_scenario(service: AssessmentService, scenario) -> dict:
    created = service.create()
    session_id = created["assessment"]["session_id"]
    rows = []
    previous_expected_profile = None
    previous_actual_version = None
    for index, checkpoint in enumerate(scenario.checkpoints):
        if index == 0:
            values = {
                key: state.value
                for key, state in checkpoint.profile.fields.items()
                if state.status == "known" and state.confirmed
            }
            # P05 starts with two conflicting pieces of evidence. Establish the earlier
            # confirmed value, then exercise the semantic conflict hook as a real update.
            if checkpoint.trigger == "conflict_detected":
                values["fish_frequency"] = "less_than_weekly"
            service.patch(
                session_id,
                ProfilePatch(**command_data(service, session_id), updates=values, kind="initial"),
            )
            if checkpoint.trigger == "conflict_detected":
                service.conflict(
                    session_id,
                    ConflictRequest(
                        **command_data(service, session_id),
                        feature_id="fish_frequency",
                        raw_text="前面说错了，其实每周吃三次鱼。",
                    ),
                )
            if checkpoint.constraints != service.bundle.optimizer.default_constraints:
                service.optimize(
                    session_id,
                    OptimizeRequest(
                        **command_data(service, session_id), constraints=checkpoint.constraints
                    ),
                )
        elif checkpoint.trigger in {"correction_confirmed", "life_change_confirmed"}:
            updates = {
                key: value.value
                for key, value in checkpoint.profile.fields.items()
                if value != previous_expected_profile.get(key) and value.status == "known"
            }
            service.patch(
                session_id,
                ProfilePatch(
                    **command_data(service, session_id),
                    updates=updates,
                    kind="life_change"
                    if checkpoint.trigger == "life_change_confirmed"
                    else "correction",
                ),
            )
        elif checkpoint.trigger == "constraints_changed":
            service.optimize(
                session_id,
                OptimizeRequest(
                    **command_data(service, session_id), constraints=checkpoint.constraints
                ),
            )
        elif checkpoint.trigger == "user_stopped":
            service.stop(session_id, Command(**command_data(service, session_id)))
        elif checkpoint.trigger == "invalid_llm_output":
            before = service.get(session_id)["assessment"]["profile"]
            response = service.ingest_proposal(
                session_id,
                ProposalRequest(
                    **command_data(service, session_id),
                    raw_text="一段离线测试输入",
                    payload='{"fields":{"medications": []}}',
                ),
            )
            assert response["accepted"] is False
            assert service.get(session_id)["assessment"]["profile"] == before
        else:
            raise AssertionError(f"unsupported replay transition: {checkpoint.trigger}")

        view = service.get(session_id)
        assessment, expected = view["assessment"], checkpoint.expected
        assert assessment["status"] == expected.status, (
            checkpoint.label,
            assessment["status"],
            expected.status,
        )
        decision = assessment["next_action"]
        assert decision == expected.action.model_dump(mode="json"), (
            checkpoint.label,
            decision,
            expected.action,
        )
        assert set(assessment["review_reason_codes"]) == set(expected.review_reason_codes)
        assert decision["feature_id"] not in expected.must_not_ask
        if previous_expected_profile is not None:
            delta = checkpoint.profile.version - previous_expected_profile.version
            assert assessment["profile"]["version"] - previous_actual_version == delta
        run_id = None
        if expected.status == "READY_FOR_DEMO":
            response = service.generate(session_id, Command(**command_data(service, session_id)))
            run = response["run"]
            assert {c["candidate_id"] for c in run["candidates"]} == set(expected.candidate_ids)
            assert run["selected_product_ids"] == sorted(expected.selected_product_ids)
            assert set(run["insight_ids"]) == set(expected.insight_ids)
            run_id = run["id"]
        rows.append(
            {
                "label": checkpoint.label,
                "status": assessment["status"],
                "profile_version": assessment["profile"]["version"],
                "run_id": run_id,
                "passed": True,
            }
        )
        previous_expected_profile = checkpoint.profile
        previous_actual_version = assessment["profile"]["version"]
    return {
        "scenario_id": scenario.id,
        "session_id": session_id,
        "checkpoints": rows,
        "passed": True,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run all 12 backend personas without an LLM or UI")
    parser.add_argument(
        "--db",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "artifacts" / "replay.sqlite",
    )
    parser.add_argument("--report", type=Path)
    parser.add_argument("--scenario", help="Optional single scenario ID such as P07")
    args = parser.parse_args()
    bundle = load_bundle()
    selected = [
        s for s in bundle.scenarios.scenarios if args.scenario is None or s.id == args.scenario
    ]
    if not selected:
        parser.error("unknown scenario ID")
    service = AssessmentService(SQLiteRepository(args.db), bundle)
    reports = []
    for scenario in selected:
        try:
            report = replay_scenario(service, scenario)
            print(f"PASS {scenario.id}: {len(report['checkpoints'])} checkpoints")
        except Exception as error:
            report = {"scenario_id": scenario.id, "passed": False, "error": str(error)}
            print(f"FAIL {scenario.id}: {error}")
        reports.append(report)
    passed = all(r["passed"] for r in reports)
    output = {"passed": passed, "database": str(args.db.resolve()), "scenarios": reports}
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(
            json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
