"""Human-review CSV; every row carries historical status and demo-only purpose."""

import csv
import io
import json

from app.domain.runtime import PlanExport


def spreadsheet_text(value):
    text = str(value)
    return "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text


def plan_csv(export: PlanExport) -> str:
    view = export.run_view
    plan = view.run.daily_plan
    if plan is None:
        raise ValueError("legacy run has no daily plan")
    output = io.StringIO(newline="")
    fields = [
        "purpose",
        "run_id",
        "profile_version",
        "is_current",
        "stale_reasons",
        "days",
        "currency",
        "total_cost_cents",
        "catalog_version",
        "ruleset_version",
        "optimizer_version",
        "sku_id",
        "sku_version",
        "name",
        "units_per_day",
        "total_units",
        "line_cost_cents",
        "price_version",
        "quantity_policy_version",
        "source_id",
        "review_status",
        "ingredients_json",
        "rule_ids",
        "evidence_ids",
    ]
    writer = csv.DictWriter(output, fieldnames=fields)
    writer.writeheader()
    common = dict(
        purpose=export.purpose,
        run_id=view.run.id,
        profile_version=view.run.profile_snapshot.version,
        is_current=view.is_current,
        stale_reasons="|".join(view.stale_reasons),
        days=plan.days,
        currency=plan.currency,
        total_cost_cents=plan.total_cost_cents,
        catalog_version=plan.catalog_version,
        ruleset_version=plan.ruleset_version,
        optimizer_version=plan.optimizer_version,
    )
    rows = [
        dict(
            common,
            sku_id=line.sku_id,
            sku_version=line.sku_version,
            name=line.name,
            units_per_day=line.units_per_day,
            total_units=line.total_units,
            line_cost_cents=line.period_cost_cents,
            price_version=line.price.version,
            quantity_policy_version=line.quantity_policy.version,
            source_id=line.source.source_id,
            review_status=line.source.review_status,
            ingredients_json=json.dumps(
                [i.model_dump(mode="json") for i in line.ingredients], ensure_ascii=False
            ),
            rule_ids="|".join(line.rule_ids),
            evidence_ids="|".join(line.evidence_ids),
        )
        for line in plan.lines
    ] or [dict(common, review_status="demo_only")]
    for row in rows:
        writer.writerow({key: spreadsheet_text(value) for key, value in row.items()})
    return "\ufeff" + output.getvalue()
