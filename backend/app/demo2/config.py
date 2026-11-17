"""Executable intake configuration; reuse the existing typed expression language."""

import os
from pathlib import Path

from app.contracts import (
    check_question_cycles,
    index_unique,
    require,
    validate_expression,
)
from app.demo2.models import IntakeConfig
from app.domain.expressions import dependencies


def validate_config(config: IntakeConfig):
    domains = index_unique(config.domains, "demo2 domains")
    fields = index_unique(config.fields, "demo2 fields")
    index_unique(config.questions, "demo2 questions")
    index_unique(config.rules, "demo2 rules")
    sources = {s["id"] for s in config.sources}
    require(len(sources) == len(config.sources), "duplicate source IDs")
    graph = {key: set() for key in fields}
    coverage = set()
    for field in fields.values():
        require(field.domain in domains, f"unknown domain: {field.domain}")
        require(set(field.options) == set(field.options_en), "option translations incomplete")
    for question in config.questions:
        require(set(question.targets) <= fields.keys(), f"{question.id}: unknown target")
        require(len(question.targets) == len(set(question.targets)), "duplicate targets")
        require(set(question.source_ids) <= sources, "unknown question source")
        if question.mode == "module":
            require(bool(question.targets), "module needs targets")
            require(question.when is None, "module activation follows canonical target conditions")
        if question.enabled and question.mode in {"required", "conditional", "optional"}:
            require(bool(question.targets), f"{question.id}: needs targets")
            coverage.update(question.targets)
            if question.when:
                validate_expression(question.when, fields)
                for key in question.targets:
                    graph[key] |= dependencies(question.when)
            if question.mode == "conditional":
                require(question.when is not None, "conditional question needs trigger")
    check_question_cycles(graph)
    for relation in config.relationships:
        require(
            relation.flag in fields and set(relation.details) <= fields.keys(),
            "unknown relationship field",
        )
        require(
            relation.absent_value in fields[relation.flag].options,
            "unknown absent option in relationship",
        )
        require(
            all(fields[k].value_type == "string_list" for k in relation.details),
            "relationship details must use string lists",
        )
    # Some optional detail slots are collected only when volunteered, so their domain has a
    # canonical question even when they are not completion requirements.
    require({fields[k].domain for k in coverage} == set(domains), "uncovered domain")
    for rule in config.rules:
        validate_expression(rule.when, fields)
        require(set(rule.source_ids) <= sources and bool(rule.source_ids), "missing rule sources")
        require(
            (rule.kind in {"candidate", "eligibility", "candidate_hold"})
            == (rule.candidate_id is not None),
            "candidate rules and gates must reference catalog candidates",
        )
        require(dependencies(rule.when) <= coverage, f"{rule.id}: rule field has no question")
    return config


def load_config(path: Path | None = None):
    configured = os.environ.get("SUPPLEMENT_DEMO2_CONFIG")
    path = path or (
        Path(configured)
        if configured
        else Path(__file__).resolve().parents[1] / "data" / "demo2.json"
    )
    return validate_config(IntakeConfig.model_validate_json(path.read_text(encoding="utf-8")))
