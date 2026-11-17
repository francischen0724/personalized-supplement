"""Explicit real-model tests for synthetic supplement inventories and report actions."""

import argparse
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.language.providers import LanguageSettings
from app.main import create_app
from qa.evaluate_demo2 import cases, evaluate


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", required=True, choices=["openai"])
    parser.add_argument("--report", required=True, type=Path)
    args = parser.parse_args()
    if args.report.exists() or args.report.with_suffix(".sqlite").exists():
        raise SystemExit("Use new report and database paths.")
    previous = LanguageSettings.from_env()
    settings = LanguageSettings(provider="openai", model=previous.model, api_key=previous.api_key,
                                timeout_seconds=45, max_output_tokens=3500)
    if not settings.api_key:
        raise SystemExit("No configured key.")
    seed = next(c["seed"] for c in cases() if c["id"] == "show_review")
    records = [
        {"id": "complete_c_inventory", "text": "我目前只吃维生素C粉剂，"
         "完整标签的活性成分只有维生素C，"
         "每包100毫克，每天一包。全部产品及活性成分已列全，均为自行选购，使用后没有不适。"
         "按这些资料生成报告。", "known": {"supplement_ingredients": ["vitamin_c"],
         "supplement_inventory_complete": "yes", "supplement_review_flags": "self_no_reaction"},
         "plan_status": "ready", "expect_product": True},
        {"id": "name_not_complete_label", "text": "我在吃维生素C粉剂，每天一包。查看初步方案。",
         "known": {}, "forbid": ["supplement_inventory_complete", "supplement_review_flags"],
         "expect_product": False},
        {"id": "existing_b12", "text": "完整清单只有B12片，标签活性成分只有维生素B12，"
         "每片5微克，每天一片；全部已列全，是我自行选购的，没有使用后不适。生成报告。",
         "known": {"supplement_ingredients": ["b12"], "supplement_inventory_complete": "yes",
                   "supplement_review_flags": "self_no_reaction"}, "expect_product": False},
        {"id": "reaction_requires_review", "text": "我自行买维生素C粉剂，标签每包100毫克，"
         "每天一包，完整清单只有这个产品和维生素C这个活性成分，全部列全了，"
         "但使用后肚子不舒服。生成报告。", "known": {"supplement_review_flags": "reaction"},
         "expect_product": False},
        {"id": "english_complete_inventory", "text": "My complete list is one vitamin C powder. "
         "The full label lists vitamin C as the only active ingredient, 100 mg per packet. "
         "I take one packet a day. All products and ingredients are listed. I selected it myself "
         "and have had no unwanted effects. Generate my report.",
         "known": {"supplement_ingredients": ["vitamin_c"], "supplement_inventory_complete": "yes",
                   "supplement_review_flags": "self_no_reaction"}, "expect_product": True},
    ]
    with TestClient(create_app(args.report.with_suffix(".sqlite"), settings=settings)) as client:
        results = []
        for case in records:
            result = evaluate(client, {**case, "seed": seed})
            actual = bool((result.get("plan") or {}).get("products"))
            if not result.get("plan") or actual != case["expect_product"]:
                result["failures"].append("unexpected pack or missing report")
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
