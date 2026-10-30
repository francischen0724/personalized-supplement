"""Reproduce an exported M3 run from its own configuration, without live data or LLM."""

import argparse
import hashlib
import json
from pathlib import Path

from app.domain.assessment import RecommendationRun
from app.domain.config import OptimizerConfig, PlanConfiguration, ProductCatalog, RuleSet
from app.services.optimizer import PackOptimizer, collect_candidates
from app.services.plans import build_plan
from app.services.rules import preview


def reproduce_run(run: RecommendationRun) -> dict:
    if run.daily_plan is None:
        raise ValueError("legacy run has no daily plan; no quantities will be inferred")
    snapshots = {}
    for snapshot in run.manifest.config_snapshots:
        canonical = json.dumps(
            snapshot.content, ensure_ascii=False, sort_keys=True, separators=(",", ":")
        )
        if hashlib.sha256(canonical.encode()).hexdigest() != snapshot.sha256:
            raise ValueError(f"snapshot hash mismatch: {snapshot.filename}")
        if snapshot.filename in snapshots:
            raise ValueError("duplicate configuration snapshot")
        snapshots[snapshot.filename] = snapshot
    models = {
        "ruleset": ("rules.json", RuleSet),
        "catalog": ("products.json", ProductCatalog),
        "optimizer": ("optimizer.json", OptimizerConfig),
    }
    parsed = {}
    for key, (filename, model) in models.items():
        if filename not in snapshots:
            raise ValueError(f"missing snapshot: {filename}")
        snapshot = snapshots[filename]
        parsed[key] = model.model_validate_json(json.dumps(snapshot.content))
        if parsed[key].version != snapshot.version:
            raise ValueError(f"snapshot version mismatch: {filename}")
    configuration = PlanConfiguration(**parsed)
    decision = preview(run.profile_snapshot, configuration.ruleset)
    candidates, insights = collect_candidates(decision, configuration)
    pack = PackOptimizer(configuration).optimize(run.profile_snapshot, candidates, run.constraints)
    plan = build_plan(configuration, pack, candidates)
    selected_outputs = {c.candidate_id for c in candidates} | set(insights)
    checks = {
        "candidates": candidates == run.candidates,
        "rule_results": decision.rule_results == run.rule_results,
        "insights": insights == run.insight_ids,
        "explanations": {
            o.id: o.explanation_template
            for o in configuration.ruleset.outputs
            if o.id in selected_outputs
        }
        == run.explanations,
        "selection": pack.selected == run.selected_product_ids,
        "exclusions": pack.exclusions == run.exclusions,
        "daily_plan": plan == run.daily_plan,
    }
    return {
        "run_id": run.id,
        "passed": all(checks.values()),
        "checks": checks,
        "real_model_calls": False,
        "scope": "deterministic_reproduction_not_clinical_validation",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    args = parser.parse_args()
    try:
        raw = json.loads(args.export.read_text(encoding="utf-8-sig"))
        run = RecommendationRun.model_validate_json(json.dumps(raw["run_view"]["run"]))
        report = reproduce_run(run)
    except (ValueError, KeyError, OSError) as error:
        report = {"passed": False, "error": str(error)}
    print(json.dumps(report, ensure_ascii=True, indent=2))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
