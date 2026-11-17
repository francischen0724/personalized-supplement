"""Synthetic follow-up/skip regression; real calls only with explicit CLI opt-in."""

import argparse
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.demo2.config import load_config
from app.demo2.language import IntakePrompt
from app.language.providers import LanguageSettings, OpenAIProvider
from app.main import create_app
from qa.evaluate_demo2 import cases, evaluate


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", required=True, choices=["openai"])
    parser.add_argument("--report", required=True, type=Path)
    args = parser.parse_args()
    if args.report.exists() or args.report.with_suffix(".sqlite").exists():
        raise SystemExit("Use new report and database paths.")
    settings = LanguageSettings.from_env()
    settings = LanguageSettings(provider="openai", model=settings.model, api_key=settings.api_key,
                                timeout_seconds=45, max_output_tokens=3500)
    if not settings.api_key:
        raise SystemExit("No configured key.")
    provider = OpenAIProvider(settings, IntakePrompt(load_config()))
    calls = []
    extract = provider.extract

    def capture(context):
        result = extract(context)
        calls.append({"text": context["current_text"], "payload": result.payload,
                      "reason_code": result.reason_code})
        return result

    provider.extract = capture
    seed = next(c["seed"] for c in cases() if c["id"] == "show_review")
    seed = {**seed, "supplement_products": ["维生素D粉剂"], "supplement_use": ["每天一包"],
            "supplement_ingredients": ["vitamin_d"], "supplement_inventory_complete": "yes",
            "supplement_review_flags": "self_no_reaction"}
    records = [
        {"id": "vague_packet", "text": "紫色的小袋粉剂。", "known": {},
         "unresolved": ["supplement_label"], "next_field": "supplement_label"},
        {"id": "packet_frequency", "text": "紫色的小袋粉剂，每天一包。", "known": {},
         "unresolved": ["supplement_label"], "next_field": "supplement_label"},
        {"id": "dose_unknown", "text": "紫色的小袋粉剂，每天一包，具体含量我不清楚。",
         "known": {}, "skipped": ["supplement_label"]},
        {"id": "polite_skip", "text": "可以跳过这个问题吗？为什么问了两遍还没有跳过？",
         "known": {}, "skipped": ["supplement_label"]},
        {"id": "negated_skip", "text": "先不要跳过，我只是想知道为什么要问含量。",
         "known": {}, "unchanged": True, "next_field": "supplement_label"},
    ]
    with TestClient(create_app(args.report.with_suffix(".sqlite"), settings=settings,
                               demo2_provider=provider)) as client:
        results = [evaluate(client, {**case, "seed": seed,
                    "forbid": ["supplement_label"]}) for case in records]
        first = results[0]
        view = client.get(f"/api/demo2/sessions/{first['session_id']}").json()
        if not view.get("pending_input"):
            response = client.post(f"/api/demo2/sessions/{view['id']}/messages", json={
                "request_id": "second-answer", "base_profile_version": view["profile"]["version"],
                "question_id": (view["question"] or {}).get("id"),
                "text": "看上去就是紫色那种小袋子，还是没说清。",
            }).json()
            passed = (not response.get("pending_input")
                      and response["skipped"].get("supplement_label") == "two_unclear_answers"
                      and response["profile"]["fields"]["supplement_products"]["value"]
                      == seed["supplement_products"])
            results.append({"id": "two_vague_answers", "passed": passed,
                            "failures": [] if passed else ["two-answer skip failed"],
                            "response": response})
    report = {"synthetic_only": True, "passed": sum(r["passed"] for r in results),
              "total": len(results), "prompt": provider.prompt_version,
              "results": results, "calls": calls}
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k not in {"results", "calls"}}))
    for result in results:
        if not result["passed"]:
            print(result["id"], result["failures"])
    raise SystemExit(0 if all(r["passed"] for r in results) else 1)


if __name__ == "__main__":
    main()
