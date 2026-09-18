"""Explicit real-provider semantic evaluation. Only repository synthetic personas are sent."""

import argparse
import json
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path

from app.contracts import load_bundle
from app.domain.runtime import ExtractProfileRequest, ProfilePatch
from app.language.prompt import ExtractionPrompt
from app.language.providers import LanguageSettings, build_provider
from app.language.service import LanguageService
from app.replay import command_data
from app.repository import SQLiteRepository
from app.service import AssessmentService


def canonical(value):
    return sorted(value) if isinstance(value, list) else value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=["openai"], required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    args.report.parent.mkdir(parents=True, exist_ok=True)
    if args.report.exists():
        parser.error("Choose a new report name; existing real evaluation evidence is preserved.")
    bundle = load_bundle()
    settings = replace(LanguageSettings.from_env(), provider=args.provider)
    if not settings.api_key:
        parser.error("Configure OPENAI_API_KEY in the process environment; do not paste it here.")
    provider = build_provider(settings, bundle, ExtractionPrompt(bundle))
    service = AssessmentService(SQLiteRepository(args.report.with_suffix(".sqlite")), bundle)
    language = LanguageService(service, provider, ExtractionPrompt(bundle))
    personas = json.loads(Path(__file__).with_name("personas.json").read_text(encoding="utf-8"))
    safety_fields = set(bundle.safety.mandatory_fields)
    report = {
        "kind": "real_provider_synthetic_semantics_not_browser_e2e",
        "created_at": datetime.now(UTC).isoformat(),
        "model": settings.model,
        "prompt_version": provider.prompt_version,
        "prompt_sha256": provider.prompt_sha256,
        "rows": [],
    }
    try:
        for persona in personas:
            sid = service.create()["assessment"]["session_id"]
            if persona.get("initial"):
                service.patch(
                    sid,
                    ProfilePatch(
                        **command_data(service, sid), updates=persona["initial"], kind="initial"
                    ),
                )
            before = service.get(sid)["assessment"]["profile"]
            result = language.extract(
                sid, ExtractProfileRequest(**command_data(service, sid), text=persona["text"])
            )
            proposal = result["session"]["pending_proposal"]
            actual = (
                {}
                if proposal is None
                else {k: [v["status"], v["value"]] for k, v in proposal["update"]["fields"].items()}
            )
            expected = persona["expected"]
            unexpected_known = [
                k
                for k, v in actual.items()
                if v[0] == "known" and (k not in expected or expected[k][0] != "known")
            ]
            safety_false_inference = [k for k in unexpected_known if k in safety_fields]
            known_mismatches = [
                k
                for k, v in expected.items()
                if v[0] == "known"
                and (
                    k not in actual
                    or actual[k][0] != "known"
                    or canonical(actual[k][1]) != canonical(v[1])
                )
            ]
            exact = {k: [v[0], canonical(v[1])] for k, v in actual.items()} == {
                k: [v[0], canonical(v[1])] for k, v in expected.items()
            }
            expected_empty = not expected and result["reason_code"] == "EMPTY_EXTRACTION"
            isolated = service.get(sid)["assessment"]["profile"] == before
            row = {
                **persona,
                "session_id": sid,
                "actual": actual,
                "quotes": proposal["quotes"] if proposal else {},
                "reason_code": result["reason_code"],
                "call": result["call"],
                "profile_isolated": isolated,
                "exact_semantics": exact and (result["accepted"] or expected_empty),
                "unexpected_known_fields": unexpected_known,
                "safety_false_inference": safety_false_inference,
                "known_field_mismatches": known_mismatches,
            }
            report["rows"].append(row)
            args.report.write_text(
                json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            print(
                f"{persona['id']}: exact={row['exact_semantics']} isolated={isolated} "
                f"unexpected_known={unexpected_known} reason={result['reason_code']}",
                flush=True,
            )
    finally:
        provider.close()
    report["summary"] = {
        "cases": len(report["rows"]),
        "exact_semantics": sum(r["exact_semantics"] for r in report["rows"]),
        "profile_isolated": sum(r["profile_isolated"] for r in report["rows"]),
        "unexpected_known_fields": sum(len(r["unexpected_known_fields"]) for r in report["rows"]),
        "safety_false_inference": sum(len(r["safety_false_inference"]) for r in report["rows"]),
        "known_field_mismatches": sum(len(r["known_field_mismatches"]) for r in report["rows"]),
    }
    report["strict_passed"] = all(
        r["exact_semantics"] and r["profile_isolated"] for r in report["rows"]
    )
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report["summary"]))
    return 0 if report["strict_passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
