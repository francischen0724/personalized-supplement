"""Explicit real-model height evaluation with synthetic sessions, outside offline tests."""

import argparse
import json
from dataclasses import replace
from pathlib import Path

from app.contracts import load_bundle
from app.domain.runtime import AdvisorMessageRequest, WellnessAnswerRequest
from app.language.advisor import AdvisorPrompt, AdvisorService
from app.language.providers import LanguageSettings, OpenAIProvider
from app.replay import command_data
from app.repository import SQLiteRepository
from app.service import AssessmentService

CASES = [
    ("apostrophe", "6'1", 185.4),
    ("curly", "6’1", 185.4),
    ("prime", "6′1″", 185.4),
    ("english", "6 feet 1 inch", 185.4),
    ("chinese", "我身高6英尺1英寸", 185.4),
    ("metres", "我身高1.85米", 185),
    ("centimetres", "185.4cm", 185.4),
    ("bare", "185.4", 185.4),
    ("correction", "刚才填错了，我身高是6 feet 1 inch", 185.4),
    ("ambiguous", "大概六尺左右，不确定具体多少", None),
    ("decimal_without_unit", "6.1", None),
    ("explanation", "6 feet 1 inch 是多少厘米？", None),
    ("hypothetical", "如果我有6 feet 1 inch会怎样？我没有这么高", None),
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=["openai"], required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--case", action="append", choices=[row[0] for row in CASES])
    args = parser.parse_args()
    if args.report.exists() or args.report.with_suffix(".sqlite").exists():
        parser.error("Use a fresh report name; preserve previous evidence.")
    settings = replace(LanguageSettings.from_env(), provider=args.provider, model=args.model)
    if not settings.api_key:
        parser.error("Configure an API key in the process environment.")
    args.report.parent.mkdir(parents=True, exist_ok=True)
    bundle = load_bundle()
    provider = OpenAIProvider(settings, AdvisorPrompt(bundle))
    repository = SQLiteRepository(args.report.with_suffix(".sqlite"))
    service = AssessmentService(repository, bundle)
    advisor = AdvisorService(service, provider, provider.prompt)
    report = {"model": args.model, "prompt": provider.prompt_version, "rows": []}
    try:
        for name, text, expected in CASES:
            if args.case and name not in args.case:
                continue
            sid = service.create()["assessment"]["session_id"]
            initial = [("age", 26), ("sex", "0")]
            if name == "correction":
                initial.append(("height", 175))
            for qid, value in initial:
                survey = service.get(sid)["wellness"]
                service.answer_wellness(
                    sid,
                    WellnessAnswerRequest(
                        **command_data(service, sid),
                        schema_version=survey["schema_version"],
                        base_wellness_revision=survey["revision"],
                        question_id=qid,
                        value=value,
                    ),
                )
            before = service.get(sid)
            command = AdvisorMessageRequest(
                **command_data(service, sid),
                text=text,
                interaction_mode="conversation",
                wellness_question_id=before["wellness"]["next_question_id"],
                base_wellness_revision=before["wellness"]["revision"],
            )
            view = advisor.send(sid, command)
            actual = view["wellness"]["answers"].get("height")
            passed = actual == expected and view["input_review"] is None
            if expected is not None:
                passed &= view["wellness"]["next_question_id"] == "weight"
                passed &= view["wellness"]["revision"] == before["wellness"]["revision"] + 1
                passed &= advisor.send(sid, command) == view
            else:
                passed &= view["wellness"] == before["wellness"]
            report["rows"].append(
                {
                    "id": name,
                    "text": text,
                    "expected": expected,
                    "actual": actual,
                    "passed": passed,
                    "reply": view["advisor_reply"],
                    "fallback": view["input_review"],
                    "audit": service.audit(sid),
                }
            )
            args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), "utf-8")
            print(f"{name}: {'PASS' if passed else 'FAIL'}", flush=True)
    finally:
        provider.close()
        repository.close()
    report["passed"] = all(row["passed"] for row in report["rows"])
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), "utf-8")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
