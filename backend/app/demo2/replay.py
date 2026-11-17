"""Recompute a Demo 2 plan using its frozen profile, intake config and catalog."""

import argparse
import json
from pathlib import Path

from app.contracts import load_bundle
from app.demo2.config import validate_config
from app.demo2.controller import IntakeController
from app.demo2.models import IntakeConfig, IntakeState, Plan
from app.domain.config import ProductCatalog
from app.domain.profile import ProfileState
from app.domain.runtime import SessionRecord
from app.service import digest


def replay_export(payload):
    if payload.get("purpose") != "assessment_demo_not_for_production":
        raise ValueError("unsupported export purpose")
    plan = Plan.model_validate(payload["plan"])
    snapshot = plan.snapshot
    config = validate_config(IntakeConfig.model_validate(snapshot["config"]))
    catalog = ProductCatalog.model_validate_json(json.dumps(snapshot["catalog"]))
    fingerprint = digest(
        {"intake": config.model_dump(mode="json"), "catalog": catalog.model_dump(mode="json")}
    )
    if fingerprint != plan.config_fingerprint:
        raise ValueError("configuration fingerprint mismatch")
    bundle = load_bundle().model_copy(update={"catalog": catalog})
    state = SessionRecord(
        id="replay",
        config_fingerprint=fingerprint,
        profile=ProfileState.model_validate_json(json.dumps(snapshot["profile"])),
        demo2=IntakeState(config_snapshot=snapshot["config"], skipped=snapshot["skipped"]),
    )
    actual = IntakeController(config, bundle).build_plan(state, fingerprint)
    ignore = {"id", "created_at", "snapshot"}
    if actual.model_dump(exclude=ignore) != plan.model_dump(exclude=ignore):
        raise ValueError("plan does not match frozen decision inputs")
    return {"matched": True, "plan_id": plan.id, "config_fingerprint": fingerprint}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("export", type=Path)
    args = parser.parse_args()
    result = replay_export(json.loads(args.export.read_text(encoding="utf-8")))
    print(json.dumps(result))


if __name__ == "__main__":
    main()
