from fastapi.testclient import TestClient
from test_demo2 import ScriptedProvider, output, send

from app.main import create_app


def test_explicit_restore_budget_saves_once_and_preserves_other_fields(tmp_path):
    text = "把新增方案每月预算改回180元人民币，每天最多2颗，其他信息不变。请重新生成方案。"
    result = output(text, budget_amount=180, budget_currency="CNY", budget_period="month",
                    budget_scope="new_only", daily_unit_limit=2)
    result["intent"] = "generate_plan"
    for observation in result["observations"]:
        observation["correction"] = True
    with TestClient(create_app(tmp_path / "restore.sqlite",
                              demo2_provider=ScriptedProvider([result]))) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "new"}).json()
        view = client.patch(f"/api/demo2/sessions/{view['id']}/profile", json={
            "request_id": "seed", "base_profile_version": 0,
            "updates": {"age": 32, "budget_amount": 20},
        }).json()
        saved = send(client, view, text).json()
        assert saved["profile"]["fields"]["budget_amount"]["value"] == 180
        assert saved["profile"]["fields"]["budget_amount"]["status"] == "known"
        assert saved["profile"]["fields"]["age"] == view["profile"]["fields"]["age"]
        assert not saved["pending_input"]


def test_invalid_model_output_repaired_once_before_any_profile_commit(tmp_path):
    provider = ScriptedProvider([output("invented evidence", age=99), output("32岁", age=32)])
    provider.name = "openai"
    with TestClient(create_app(tmp_path / "repair.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "new"}).json()
        saved = send(client, view, "32岁").json()
        assert not saved["pending_input"]
        assert saved["profile"]["fields"]["age"]["value"] == 32
        assert saved["profile"]["version"] == 1
        assert provider.calls == 2
        assert not saved["attempts"]


def test_invalid_repair_never_saves_guesses_or_consumes_answers(tmp_path):
    provider = ScriptedProvider([output("invented", age=99), output("invented", age=88)])
    provider.name = "openai"
    with TestClient(create_app(tmp_path / "failed.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "new"}).json()
        saved = send(client, view, "32岁").json()
        assert saved["pending_input"]["status"] == "failed"
        assert saved["profile"] == view["profile"]
        assert not saved["attempts"]
        assert provider.calls == 2
