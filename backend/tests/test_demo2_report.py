"""Candidate-level simulation and explicit rule-version continuation."""

import json
from pathlib import Path

from fastapi.testclient import TestClient
from test_demo2 import edit, plan

from app.demo2.replay import replay_export
from app.main import create_app


def seed(client, ingredients):
    view = client.post("/api/demo2/sessions").json()
    examples = json.loads(Path("app/data/demo2_examples.json").read_text(encoding="utf-8"))
    values = examples[1]["values"]
    response = edit(client, view, {**values, "diet_type": "omnivore", "goals": ["b12", "omega3"],
        "fish": "never", "supplements_status": "yes",
        "supplement_products": ["虚构测试补剂"], "supplement_label": ["虚构完整标签"],
        "supplement_use": ["每天一份"], "supplement_supervision": ["自行选购，使用后无不适"],
        "supplement_ingredients": ingredients, "supplement_inventory_complete": "yes",
        "supplement_review_flags": "self_no_reaction"})
    assert response.status_code == 200, response.text
    return response.json()


def test_existing_c_does_not_block_unrelated_simulation(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = seed(client, ["vitamin_c"])
        result = plan(client, view).json()["plan"]
        assert result["status"] == "ready"
        assert result["products"]
        assert {d["status"] for d in result["candidate_decisions"]} <= {"selected", "eligible"}


def test_overlap_holds_only_affected_candidate_and_compound_skus(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = seed(client, ["b12"])
        result = plan(client, view).json()["plan"]
        decisions = {d["candidate_id"]: d for d in result["candidate_decisions"]}
        assert decisions["b12"]["status"] == "held"
        assert decisions["omega3"]["status"] == "selected"
        assert result["products"]
        assert all("b12" not in [i["ingredient_id"] for i in p["sku"]["ingredients"]]
                   for p in result["products"])
        path = f"/api/demo2/sessions/{view['id']}/plans/{result['id']}/export"
        exported = client.get(path).json()
        assert replay_export(exported)["matched"]


def test_incomplete_inventory_produces_report_with_held_candidates(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = seed(client, ["vitamin_c"])
        view = edit(client, view, {"supplement_inventory_complete": "no"}, "incomplete").json()
        result = plan(client, view).json()["plan"]
        assert not result["products"]
        assert all(d["status"] == "held" for d in result["candidate_decisions"])
        assert result["status"] != "review"


def test_continue_latest_copies_evidence_without_mutating_source_and_is_idempotent(tmp_path):
    app = create_app(tmp_path / "test.sqlite")
    with TestClient(app) as client:
        old = seed(client, ["b12"])
        old = plan(client, old).json()
        command = {"request_id": "continue", "base_profile_version": old["profile"]["version"]}
        url = f"/api/demo2/sessions/{old['id']}/continue-latest"
        response = client.post(url, json=command)
        assert response.status_code == 200, response.text
        new = response.json()
        assert new["id"] != old["id"] and new["plan"] is None
        assert new["history"] == old["history"]
        assert new["turns"] == old["turns"]
        assert new["profile"]["fields"]["supplement_ingredients"]["value"] == ["b12"]
        assert client.post(url, json=command).json() == new
        assert client.get(f"/api/demo2/sessions/{old['id']}").json() == old
        result = plan(client, new, "new-plan").json()["plan"]
        assert result["profile_version"] == new["profile"]["version"]
        assert result["candidate_decisions"]
        assert result["status"] != "review"


def test_medication_still_holds_all_candidates(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = seed(client, ["vitamin_c"])
        view = edit(client, view, {"medicines_status": "yes"}, "medication").json()
        result = plan(client, view).json()["plan"]
        assert result["status"] == "review"
        assert not result["products"]
