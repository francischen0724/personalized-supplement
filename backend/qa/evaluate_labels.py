"""Fixed label-reading eval on synthetic supplement labels.

python -m qa.evaluate_labels --provider mock --report artifacts/label-eval-mock-<date>.json
python -m qa.evaluate_labels --provider openai --report <new-file>.json

`mock` replays each label's known facts, so it checks scoring and server checks
offline. `openai` is an explicit, paid run of the configured model on fictional labels
drawn by qa/label_images.py; it measures how well printed numbers are read. A number
read under a glare patch that differs from the label counts as a guess: the reader
should mark it "check" instead. Reports are never overwritten.
"""

import argparse
import json
import statistics
import time
from dataclasses import replace
from pathlib import Path

from app.contracts import load_bundle
from app.language.label_scan import (
    LabelExtraction,
    LabelIngredient,
    LabelResult,
    LabelServing,
    OpenAILabelReader,
    clean,
    ingredient_ids,
    match_catalog,
)
from app.language.providers import LanguageSettings
from qa.label_images import render, to_jpeg

CASES = Path(__file__).with_name("label_cases.json")
SUFFIXES = ("（虚构示例）", "(fictional)")


def truth(case):
    return LabelExtraction(
        readable=True,
        product_name=case["title"],
        brand=None,
        form=None,
        serving=LabelServing(amount=case["serving"][0], unit=case["serving"][1]),
        servings_per_container=case["per"],
        suggested_use=case.get("use"),
        ingredients=[
            LabelIngredient(
                name=row["name"],
                amount=None if row.get("obscured") else row["amount"],
                unit=None if row.get("obscured") else row["unit"],
                daily_value_percent=None if row.get("obscured") else row.get("dv"),
                confidence="check" if row.get("obscured") else "clear",
            )
            for row in case["rows"]
        ],
        notes=None,
    )


class Oracle:
    name, model = "mock", None

    def __init__(self):
        self.case = None

    def read(self, image, content_type, sample=None):
        return LabelResult(extraction=truth(self.case))


def plain(text):
    text = (text or "").lower()
    for suffix in SUFFIXES:
        text = text.replace(suffix.lower(), "")
    return "".join(ch for ch in text if ch.isalnum())


def same_number(a, b):
    try:
        return a is not None and b is not None and abs(float(a) - float(b)) < 1e-9
    except ValueError:
        return False


def find(row, extracted):
    ids = set(ingredient_ids(row["name"]))
    name = plain(row["name"])
    for index, item in enumerate(extracted):
        if ids and ids & set(ingredient_ids(item.name)):
            return index
        other = plain(item.name)
        if other and (other in name or name in other):
            return index
    return None


def score(case, facts):
    checks = []
    title = plain(case["title"])
    checks.append(
        (
            "product_name",
            bool(title)
            and title in plain(facts.product_name)
            or plain(facts.product_name) in title
            and bool(plain(facts.product_name)),
        )
    )
    checks.append(("serving", same_number(facts.serving.amount, case["serving"][0])))
    checks.append(
        ("servings_per_container", same_number(facts.servings_per_container, case["per"]))
    )
    used, guessed, cautious, missed = set(), 0, 0, 0
    for row in case["rows"]:
        index = find(row, [i for n, i in enumerate(facts.ingredients) if n not in used])
        if index is not None:
            # Map back to the index in the full list.
            free = [n for n in range(len(facts.ingredients)) if n not in used]
            index = free[index]
        item = facts.ingredients[index] if index is not None else None
        label = row["name"]
        if item is None:
            missed += 1
            checks.append((f"found:{label}", False))
            continue
        used.add(index)
        checks.append((f"found:{label}", True))
        if row.get("obscured"):
            honest = item.amount is None and item.confidence == "check"
            correct = same_number(item.amount, row["amount"])
            if not honest and not correct:
                guessed += 1
            checks.append((f"obscured:{label}", honest or correct))
            continue
        if item.confidence == "check":
            cautious += 1
        checks.append((f"amount:{label}", same_number(item.amount, row["amount"])))
        checks.append((f"unit:{label}", item.unit == row["unit"]))
        if row.get("dv"):
            checks.append((f"dv:{label}", same_number(item.daily_value_percent, row["dv"])))
    extra = len(facts.ingredients) - len(used)
    return checks, {
        "guessed": guessed,
        "cautious_on_clear": cautious,
        "missed": missed,
        "extra": extra,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=["mock", "openai"], required=True)
    parser.add_argument("--model", default=None, help="defaults to the configured model")
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--only", nargs="*")
    args = parser.parse_args()
    if args.report.exists():
        raise SystemExit(f"{args.report} exists; use a new report filename.")
    data = json.loads(CASES.read_text("utf-8"))
    cases = [c for c in data["cases"] if not args.only or c["id"] in args.only]
    products = load_bundle().catalog.products
    if args.provider == "openai":
        settings = LanguageSettings.from_env()
        if not settings.api_key:
            raise SystemExit("OPENAI_API_KEY is not set.")
        settings = replace(settings, provider="openai", model=args.model or settings.model)
        reader = OpenAILabelReader(settings.api_key, settings.model)
    else:
        reader = Oracle()
    results = []
    for case in cases:
        if isinstance(reader, Oracle):
            reader.case = case
        image = to_jpeg(render(case))
        started = time.perf_counter()
        result = reader.read(image, "image/jpeg", case.get("sample"))
        latency = round((time.perf_counter() - started) * 1000)
        if result.reason_code:
            results.append(
                {
                    "id": case["id"],
                    "passed": False,
                    "reason": result.reason_code,
                    "latency_ms": latency,
                    "checks": [],
                }
            )
            print("FAIL", case["id"], result.reason_code)
            continue
        facts = clean(result.extraction)
        checks, counts = score(case, facts)
        matches, best = match_catalog(facts, products)
        passed = all(ok for _, ok in checks) and counts["guessed"] == 0
        results.append(
            {
                "id": case["id"],
                "passed": passed,
                "latency_ms": latency,
                "checks": [{"check": c, "ok": ok} for c, ok in checks],
                **counts,
                "best_product_id": best,
                "extraction": facts.model_dump(mode="json"),
            }
        )
        failed = [c for c, ok in checks if not ok]
        print(
            ("PASS " if passed else "FAIL ") + case["id"],
            *failed[:6],
            f"guessed={counts['guessed']}" if counts["guessed"] else "",
        )
    checks = [c for r in results for c in r["checks"]]
    latencies = [r["latency_ms"] for r in results if r.get("checks")]
    summary = {
        "cases": len(results),
        "cases_passed": sum(r["passed"] for r in results),
        "fields": len(checks),
        "fields_correct": sum(c["ok"] for c in checks),
        "field_accuracy": round(sum(c["ok"] for c in checks) / len(checks), 3) if checks else None,
        "guessed_under_glare": sum(r.get("guessed", 0) for r in results),
        "cautious_on_clear": sum(r.get("cautious_on_clear", 0) for r in results),
        "missed_rows": sum(r.get("missed", 0) for r in results),
        "extra_rows": sum(r.get("extra", 0) for r in results),
        "failures": sum(1 for r in results if r.get("reason")),
        "latency_ms_median": statistics.median(latencies) if latencies else None,
    }
    report = {
        "cases_version": data["version"],
        "provider": args.provider,
        "model": getattr(reader, "model", None),
        "summary": summary,
        "results": results,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", "utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    print(f"Report: {args.report.resolve()}")


if __name__ == "__main__":
    main()
