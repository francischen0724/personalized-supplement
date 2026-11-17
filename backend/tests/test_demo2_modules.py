from fastapi.testclient import TestClient
from test_demo2 import ScriptedProvider, output, send

from app.main import create_app


def test_module_partial_and_cross_module_answers_do_not_consume_untouched_attempts(tmp_path):
    text = "我32岁，纯素"
    with TestClient(
        create_app(
            tmp_path / "modules.sqlite",
            demo2_provider=ScriptedProvider(
                [
                    output(text, age=32, diet_type="vegan"),
                ]
            ),
        )
    ) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "new"}).json()
        assert view["question"]["id"] == "M01"
        assert {"age", "life_stage", "supplements_status"} <= set(view["question"]["field_ids"])
        saved = send(client, view, text).json()
        assert saved["profile"]["fields"]["diet_type"]["value"] == "vegan"
        assert not saved["attempts"]
        assert "age" not in saved["question"]["field_ids"]
        assert "Age" not in saved["question"]["text"]["en"].split("Still needed: ")[1].split(", ")


def test_standard_batch_saves_and_skips_atomically_and_restart_keeps_source(tmp_path):
    with TestClient(create_app(tmp_path / "standard.sqlite")) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "new"}).json()
        path = f"/api/demo2/sessions/{view['id']}"
        body = {
            "request_id": "batch",
            "base_profile_version": 0,
            "updates": {"age": 32, "diet_type": "vegan"},
            "skipped_fields": {"life_stage": "declined"},
        }
        response = client.patch(path + "/profile", json=body)
        assert response.status_code == 200, response.text
        saved = response.json()
        assert saved["skipped"]["life_stage"] == "declined"
        assert saved["profile"]["fields"]["life_stage"]["status"] == "unknown"
        assert client.patch(path + "/profile", json=body).json() == saved
        new = client.post("/api/demo2/sessions", json={"request_id": "restart"}).json()
        assert new["id"] != saved["id"] and not new["profile"]["fields"]
        assert client.get(path).json() == saved


def test_module_ambiguity_counts_only_mentioned_field_and_clear_answer_recovers(tmp_path):
    unclear = {
        "intent": "answer",
        "observations": [
            {
                "field_id": "age",
                "status": "ambiguous",
                "value": None,
                "quote": "年龄不太确定",
                "correction": False,
            }
        ],
    }
    with TestClient(
        create_app(
            tmp_path / "unclear.sqlite",
            demo2_provider=ScriptedProvider(
                [
                    unclear,
                    unclear,
                    output("32岁", age=32),
                ]
            ),
        )
    ) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "new"}).json()
        first = send(client, view, "年龄不太确定", "one").json()
        second = send(client, first, "年龄不太确定", "two").json()
        assert second["skipped"] == {"age": "two_unclear_answers"}
        assert second["attempts"] == {"age": 2}
        assert "age" not in second["question"]["field_ids"]
        assert "life_stage" in second["question"]["field_ids"]
        third = send(client, second, "32岁", "three").json()
        assert not third["skipped"] and third["profile"]["fields"]["age"]["value"] == 32


def test_bare_no_cannot_clear_multiple_safety_fields_even_if_model_guesses(tmp_path):
    with TestClient(create_app(tmp_path / "negative.sqlite", demo2_provider=ScriptedProvider([
        output("没有", medical_conditions="none", medicines_status="none",
               allergies_status="none", life_stage="none"),
    ]))) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "new"}).json()
        saved = send(client, view, "没有").json()
        assert not saved["turns"][-1]["saved_fields"]
        assert all(v["status"] != "known" for v in saved["profile"]["fields"].values())
        assert "age" not in saved["attempts"]


def test_four_modules_then_optional_inventory_and_shared_plan(tmp_path):
    with TestClient(create_app(tmp_path / "complete.sqlite")) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "new"}).json()
        path = f"/api/demo2/sessions/{view['id']}"

        def save(values, request_id):
            nonlocal view
            response = client.patch(
                path + "/profile",
                json={
                    "request_id": request_id,
                    "base_profile_version": view["profile"]["version"],
                    "updates": values,
                },
            )
            assert response.status_code == 200, response.text
            view = response.json()

        save(
            dict(
                age=32,
                life_stage="none",
                medical_conditions="none",
                procedures="none",
                medicines_status="none",
                allergies_status="none",
                supplements_status="yes",
            ),
            "basic",
        )
        assert view["question"]["id"] == "M02"
        save(dict(goals=["b12"], diet_type="vegan"), "goals")
        assert view["question"]["id"] == "M03"
        save(dict(fortified_foods="never", meat_eggs="never"), "routine")
        assert view["question"]["id"] == "M04"
        save(
            dict(
                budget_amount=180, budget_currency="CNY", budget_period="month", daily_unit_limit=2
            ),
            "budget",
        )
        assert view["question"]["id"] == "M01"  # Optional product detail now, after core.
        plan = client.post(
            path + "/plan",
            json={"request_id": "plan", "base_profile_version": view["profile"]["version"]},
        ).json()
        assert plan["plan"]["status"] == "ready"
        assert not plan["plan"]["products"]  # Unverified inventory still holds products.
