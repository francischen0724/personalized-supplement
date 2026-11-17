"""Opt-in real-model checks for grouped intake, using fictional profiles only."""
import argparse
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.language.providers import LanguageSettings
from app.main import create_app
from qa.evaluate_demo2 import evaluate


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", required=True, choices=["openai"])
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    if args.report.exists() or args.report.with_suffix(".sqlite").exists():
        raise SystemExit("Use new report and database paths.")
    previous = LanguageSettings.from_env()
    settings = LanguageSettings(provider="openai", model=previous.model, api_key=previous.api_key,
                                timeout_seconds=45, max_output_tokens=3500)
    if not settings.api_key:
        raise SystemExit("No configured key.")
    cases = [
        {"id": "partial_age", "text": "我32岁。", "known": {"age": 32},
         "allowed": ["age"]},
        {"id": "cross_module", "text": "我32岁，平时纯素，想了解B12。新增购买每月预算180元人民币。",
         "known": {"age": 32, "diet_type": "vegan", "goals": ["b12"],
                   "budget_amount": 180, "budget_currency": "CNY", "budget_period": "month",
                   "budget_scope": "new_only"},
         "allowed": ["age", "diet_type", "goals", "budget_amount", "budget_currency",
                     "budget_period", "budget_scope"]},
        {"id": "scoped_unknown", "text": "我32岁。用药情况暂不提供。",
         "known": {"age": 32}, "skipped": ["medicines_status"],
         "allowed": ["age", "medicines_status"]},
        {"id": "bare_none", "text": "没有", "known": {},
         "forbid": ["medical_conditions", "procedures", "medicines_status", "allergies_status",
                    "supplements_status", "life_stage", "age"]},
        {"id": "whole_context", "text": "我32岁，孕哺备孕都不适用。没有疾病、营养限制、"
         "近期手术或治疗操作，没有用药，没有过敏，也没有吃任何补剂。",
         "known": {"age": 32, "life_stage": "none", "medical_conditions": "none",
                   "procedures": "none", "medicines_status": "none", "allergies_status": "none",
                   "supplements_status": "none"},
         "allowed": ["age", "life_stage", "medical_conditions", "procedures", "medicines_status",
                     "allergies_status", "supplements_status"]},
    ]
    args.report.parent.mkdir(parents=True, exist_ok=True)
    results = []
    with TestClient(create_app(args.report.with_suffix(".sqlite"), settings=settings)) as client:
        for case in cases:
            result = evaluate(client, case)
            view = client.get(f"/api/demo2/sessions/{result['session_id']}").json()
            if "allowed" in case:
                if set(view["profile"]["fields"]) - set(case["allowed"]):
                    result["failures"].append("untouched fields were changed")
                if view["attempts"]:
                    result["failures"].append("partial answer consumed an attempt")
            result["attempts"] = view["attempts"]
            result["passed"] = not result["failures"]
            results.append(result)
    report = {"synthetic_only": True, "passed": sum(r["passed"] for r in results),
              "total": len(results), "results": results}
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "results"}))
    for result in results:
        if not result["passed"]:
            print(result["id"], result["failures"])
    raise SystemExit(0 if all(r["passed"] for r in results) else 1)


if __name__ == "__main__":
    main()
