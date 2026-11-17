"""Demo 2.0 user contracts; offline providers never make real model calls."""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Event

import pytest
from fastapi.testclient import TestClient

from app.language.contracts import ProviderResult
from app.main import create_app


@pytest.fixture(autouse=True)
def canonical_template_compatibility(tmp_path, monkeypatch):
    """Keep the pre-module atomic-template contracts covered alongside 2.2 tests."""
    from app.demo2.config import load_config
    config = load_config().model_dump(mode="json")
    config["questions"] = [q for q in config["questions"] if q["mode"] != "module"]
    config["version"] = "2.1.0"
    path = tmp_path / "canonical-config.json"
    path.write_text(json.dumps(config, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setenv("SUPPLEMENT_DEMO2_CONFIG", str(path))


class ScriptedProvider:
    name, model, timeout_seconds = "mock", None, 1

    def __init__(self, outputs):
        self.outputs, self.calls = iter(outputs), 0

    def extract(self, context):
        self.calls += 1
        return ProviderResult(payload=json.dumps(next(self.outputs), ensure_ascii=False))

    def close(self):
        pass


def output(text, **values):
    return {
        "intent": "answer",
        "observations": [
            {"field_id": key, "status": "known", "value": value, "quote": text, "correction": False}
            for key, value in values.items()
        ],
    }


def send(client, view, text, request_id="turn-1"):
    return client.post(
        f"/api/demo2/sessions/{view['id']}/messages",
        json={
            "request_id": request_id,
            "base_profile_version": view["profile"]["version"],
            "text": text,
            "question_id": view["question"]["id"] if view["question"] else None,
        },
    )


def test_clear_multi_field_statement_saves_without_confirmation(tmp_path):
    text = "我30岁，纯素，想改善睡眠，每晚睡6小时。"
    provider = ScriptedProvider(
        [output(text, age=30, diet_type="vegan", goals=["sleep"], sleep_hours=6)]
    )
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions", json={"request_id": "create"}).json()
        response = send(client, view, text)
        assert response.status_code == 200, response.text
        saved = response.json()
        assert saved["profile"]["fields"]["age"]["value"] == 30
        assert saved["profile"]["fields"]["diet_type"]["value"] == "vegan"
        assert saved["profile"]["fields"]["sleep_hours"]["value"] == 6
        assert saved["profile"]["fields"]["age"]["confirmed"] is True
        assert saved["question"]["id"] == "Q03"
        assert saved["turns"][0]["asked_question"] == view["question"]
        assert not saved["pending_input"]
        assert send(client, view, text).json() == saved
        assert provider.calls == 1
        assert client.get(f"/api/demo2/sessions/{saved['id']}").json() == saved


def test_two_unclear_answers_skip_field_without_making_it_safe(tmp_path):
    vague = {"intent": "answer", "observations": []}
    provider = ScriptedProvider([vague, vague])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        first = send(client, view, "这个不太好说").json()
        assert first["attempts"]["age"] == 1
        assert first["question"]["id"] == "Q02"
        second = send(client, first, "还是不好说", "turn-2").json()
        assert second["skipped"]["age"] == "two_unclear_answers"
        assert second["question"]["id"] != "Q02"
        assert second["profile"]["fields"]["age"]["status"] != "known"
        result = client.post(
            f"/api/demo2/sessions/{view['id']}/plan",
            json={
                "request_id": "plan",
                "base_profile_version": second["profile"]["version"],
            },
        ).json()
        assert result["plan"]["status"] == "insufficient"
        assert result["plan"]["products"] == []


def edit(client, view, updates, rid="edit"):
    return client.patch(
        f"/api/demo2/sessions/{view['id']}/profile",
        json={
            "request_id": rid,
            "base_profile_version": view["profile"]["version"],
            "updates": updates,
        },
    )


def plan(client, view, rid="plan"):
    return client.post(
        f"/api/demo2/sessions/{view['id']}/plan",
        json={
            "request_id": rid,
            "base_profile_version": view["profile"]["version"],
        },
    )


@pytest.mark.parametrize(
    "example_id,expected,has_products",
    [
        ("sleep", "ready", False),
        ("vegan", "ready", True),
        ("omega", "ready", True),
        ("review", "review", False),
    ],
)
def test_complete_examples_with_catalog_optimizer(tmp_path, example_id, expected, has_products):
    examples = json.loads(Path("app/data/demo2_examples.json").read_text(encoding="utf-8"))
    sample = next(s for s in examples if s["id"] == example_id)
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = client.post("/api/demo2/sessions").json()
        response = send(client, view, sample["text"])
        assert response.status_code == 200, response.text
        saved = response.json()
        result = plan(client, saved)
        assert result.status_code == 200, result.text
        result = result.json()["plan"]
        assert result["status"] == expected
        assert bool(result["products"]) is has_products
        if has_products:
            assert result["total_cents"] <= sample["values"]["budget_amount"] * 100
            assert result["daily_demo_units"] <= sample["values"]["daily_unit_limit"]
            assert all(p["rule_ids"] for p in result["products"])
        assert all(i["source_ids"] for i in result["insights"])


def test_clear_correction_directly_saves_and_conflict_waits(tmp_path):
    corrected = output("其实我29岁", age=29)
    corrected["observations"][0]["correction"] = True
    unannounced = output("我28岁", age=28)
    unannounced["observations"][0]["correction"] = True  # A model flag alone is not evidence.
    provider = ScriptedProvider([output("我30岁", age=30), corrected, unannounced])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        view = send(client, view, "我30岁").json()
        view = send(client, view, "其实我29岁", "correct").json()
        assert view["profile"]["fields"]["age"]["value"] == 29
        view = send(client, view, "我28岁", "conflict").json()
        assert view["profile"]["fields"]["age"]["status"] == "conflicted"
        assert view["question"]["id"] == "Q02"
        assert view["question"]["clarification"]
        view = edit(client, view, {"age": 28}).json()
        assert view["profile"]["fields"]["age"]["value"] == 28


def test_only_unclear_members_of_group_are_counted_and_decline_is_immediate(tmp_path):
    partial = output("两天，每次时长说不准", activity_days=2)
    partial["observations"].append(
        {
            "field_id": "activity_minutes",
            "status": "ambiguous",
            "value": None,
            "quote": "时长说不准",
            "correction": False,
        }
    )
    provider = ScriptedProvider([partial])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        view = edit(
            client,
            view,
            {
                "age": 30,
                "life_stage": "none",
                "medical_conditions": "none",
                "procedures": "none",
                "medicines_status": "none",
                "allergies_status": "none",
                "supplements_status": "none",
                "goals": ["exercise"],
                "diet_type": "omnivore",
                "meat_eggs": "weekly",
                "protein_meals": ["豆腐"],
            },
        ).json()
        assert view["question"]["id"] == "Q35"
        view = send(client, view, "两天，每次时长说不准").json()
        assert view["profile"]["fields"]["activity_days"]["value"] == 2
        assert view["attempts"] == {"activity_minutes": 1}
        assert view["question"]["field_ids"] == ["activity_minutes"]
        body = {
            "request_id": "skip",
            "base_profile_version": view["profile"]["version"],
            "question_id": "Q35",
            "reason": "declined",
        }
        view = client.post(f"/api/demo2/sessions/{view['id']}/skip", json=body).json()
        assert view["skipped"]["activity_minutes"] == "declined"
        assert view["profile"]["fields"]["activity_days"]["value"] == 2
        assert client.post(f"/api/demo2/sessions/{view['id']}/skip", json=body).json() == view
        view = edit(client, view, {"activity_minutes": 30}, "later").json()
        assert "activity_minutes" not in view["skipped"]


@pytest.mark.parametrize("bad", ["quote", "unknown_field", "duplicate", "nonanswer"])
def test_untrusted_model_output_cannot_write_profile_or_consume_attempt(tmp_path, bad):
    result = output("我30岁", age=30)
    if bad == "quote":
        result["observations"][0]["quote"] = "invented evidence"
    elif bad == "unknown_field":
        result["observations"][0]["field_id"] = "system_approved"
    elif bad == "duplicate":
        result["observations"].append(result["observations"][0])
    else:
        result["intent"] = "explain"
    provider = ScriptedProvider([result])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        saved = send(client, view, "我30岁").json()
        assert saved["profile"] == view["profile"]
        assert saved["attempts"] == {}
        assert saved["pending_input"]["reason_code"] == "INVALID_OUTPUT"
        assert plan(client, saved).status_code == 409


def test_one_invalid_value_does_not_drop_other_clear_fields(tmp_path):
    text = "我300岁，纯素"
    provider = ScriptedProvider([output(text, age=300, diet_type="vegan")])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        saved = send(client, view, text).json()
        assert saved["profile"]["fields"]["diet_type"]["value"] == "vegan"
        assert saved["profile"]["fields"]["age"]["status"] == "ambiguous"
        assert saved["attempts"]["age"] == 1


def test_failure_recovery_stale_writes_and_restart(tmp_path):
    path = tmp_path / "test.sqlite"
    with TestClient(create_app(path)) as client:
        view = client.post("/api/demo2/sessions").json()
        failed = send(client, view, "not a mock example").json()
        assert failed["pending_input"]["status"] == "failed"
        assert failed["attempts"] == {}
        assert edit(client, failed, {"age": 22}).status_code == 409
        cleared = client.post(
            f"/api/demo2/sessions/{view['id']}/discard",
            json={"request_id": "discard", "base_profile_version": 0, "input_request_id": "turn-1"},
        ).json()
        saved = edit(client, cleared, {"age": 22}).json()
        assert edit(client, cleared, {"age": 23}, "stale").status_code == 409
        assert edit(client, cleared, {"age": 23}).json()["detail"]["code"] == "REQUEST_ID_REUSED"
    with TestClient(create_app(path)) as client:
        assert client.get(f"/api/demo2/sessions/{saved['id']}").json() == saved


def test_zero_budget_and_edit_invalidates_snapshot_without_rewriting_history(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = client.post("/api/demo2/sessions").json()
        sample = client.get("/api/demo2/config").json()["examples"][1]
        view = send(client, view, sample["text"]).json()
        view = plan(client, view).json()
        old = view["plan"]
        endpoint = f"/api/demo2/sessions/{view['id']}/plans/{old['id']}/export"
        old_export = client.get(endpoint).json()
        from app.demo2.replay import replay_export

        assert replay_export(old_export)["matched"]
        view = edit(client, view, {"budget_amount": 0}).json()
        assert view["plan"] is None
        assert view["history"] == [old]
        new_export = client.get(endpoint).json()
        assert not new_export["is_current"]
        assert old_export["plan"] == new_export["plan"]
        view = plan(client, view, "new-plan").json()
        assert view["plan"]["products"] == []
        assert view["plan"]["total_cents"] == 0
        assert view["plan"]["status"] == "ready"


def test_clear_unsupported_currency_stops_without_repeated_clarification(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = client.post("/api/demo2/sessions").json()
        sample = client.get("/api/demo2/config").json()["examples"][1]
        view = send(client, view, sample["text"]).json()
        view = edit(client, view, {"budget_currency": "USD"}).json()
        assert view["status"] == "insufficient"
        assert view["question"] is None
        assert view["attempts"] == {}
        result = plan(client, view).json()["plan"]
        assert result["products"] == []
        assert "budget_currency" in result["missing_fields"]
        assert "未换算" in result["summary"]["zh"]


def test_config_replacement_keeps_history_readable_blocks_old_writes(tmp_path, monkeypatch):
    from app.demo2.config import load_config

    path = tmp_path / "test.sqlite"
    with TestClient(create_app(path)) as client:
        view = client.post("/api/demo2/sessions").json()
        view = edit(client, view, {"age": 30}).json()
    config = load_config().model_dump(mode="json")
    config["version"] = "2.0.1"
    config["fields"][0]["label"] = "新版本年龄文案"
    new_config = tmp_path / "config.json"
    new_config.write_text(json.dumps(config, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setenv("SUPPLEMENT_DEMO2_CONFIG", str(new_config))
    with TestClient(create_app(path)) as client:
        restored = client.get(f"/api/demo2/sessions/{view['id']}").json()
        assert restored["configuration_changed"]
        assert restored["config"]["fields"][0]["label"] == "年龄"
        assert edit(client, restored, {"age": 31}, "later").status_code == 409
        fresh = client.post("/api/demo2/sessions").json()
        assert fresh["config"]["version"] == "2.0.1"


def test_question_reads_and_explanation_do_not_consume_attempts(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = client.post("/api/demo2/sessions").json()
        view = send(client, view, "为什么问这个？").json()
        assert view["attempts"] == {}
        assert view["profile"]["version"] == 0
        for _ in range(3):
            assert client.get(f"/api/demo2/sessions/{view['id']}").json() == view


def test_positive_details_cannot_coexist_with_a_negative_safety_flag(tmp_path):
    text = "我每天吃处方药A。"
    provider = ScriptedProvider([output(text, medicine_details=["处方药A，每天"])])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        view = edit(client, view, {"age": 30, "medicines_status": "none"}).json()
        view = send(client, view, text).json()
        assert view["profile"]["fields"]["medicines_status"]["status"] == "conflicted"
        assert plan(client, view).json()["plan"]["products"] == []
        view = edit(client, view, {"medicines_status": "none"}, "correct").json()
        assert view["profile"]["fields"]["medicine_details"]["status"] == "unknown"


def test_partial_answer_counts_each_still_missing_member_of_asked_group(tmp_path):
    provider = ScriptedProvider(
        [output("200", budget_amount=200), output("还是200", budget_amount=200)]
    )
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        sample = json.loads(Path("app/data/demo2_examples.json").read_text(encoding="utf-8"))[1]
        seed = {k: v for k, v in sample["values"].items() if not k.startswith("budget_")}
        view = edit(client, view, seed).json()
        assert view["question"]["id"] == "Q43"
        view = send(client, view, "200").json()
        assert view["attempts"] == {"budget_currency": 1, "budget_period": 1}
        assert view["question"]["field_ids"] == ["budget_currency", "budget_period"]
        view = send(client, view, "还是200", "second").json()
        assert view["profile"]["fields"]["budget_amount"]["value"] == 200
        assert view["skipped"]["budget_currency"] == "two_unclear_answers"
        assert view["skipped"]["budget_period"] == "two_unclear_answers"
        assert view["question"] is None


def test_no_duplicate_network_calls_and_late_result_cannot_overwrite_edit(tmp_path):
    started, release = Event(), Event()

    class SlowProvider(ScriptedProvider):
        def extract(self, context):
            self.calls += 1
            started.set()
            assert release.wait(timeout=10)
            return ProviderResult(payload=json.dumps(output("我30岁", age=30)))

    provider = SlowProvider([])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(send, client, view, "我30岁")
            assert started.wait(timeout=5)
            try:
                assert send(client, view, "我30岁").status_code == 409
                assert plan(client, view).status_code == 409
                other = client.post("/api/demo2/sessions").json()
                assert edit(client, other, {"age": 50}).status_code == 200
                response = client.post(
                    f"/api/demo2/sessions/{view['id']}/discard",
                    json={
                        "request_id": "discard",
                        "base_profile_version": 0,
                        "input_request_id": "turn-1",
                    },
                )
                assert response.status_code == 200
                saved = edit(client, response.json(), {"age": 35}).json()
            finally:
                release.set()
            assert future.result().json()["profile"] == saved["profile"]
        assert provider.calls == 1
        assert client.get(f"/api/demo2/sessions/{view['id']}").json()["profile"] == saved["profile"]


def test_review_keeps_collecting_details_without_authorizing_a_pack(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = client.post("/api/demo2/sessions").json()
        seed = json.loads(Path("app/data/demo2_examples.json").read_text(encoding="utf-8"))[1]
        view = edit(client, view, {**seed["values"], "supplements_status": "yes",
                                  "daily_impact": "major"}).json()
        assert view["status"] == "review"
        assert view["question"]["field_ids"] == ["supplement_products"]
        details = {"supplement_ingredients": ["vitamin_c"],
                   "supplement_inventory_complete": "yes",
                   "supplement_review_flags": "self_no_reaction"}
        for index in range(7):
            field = view["question"]["field_ids"][0]
            assert field.startswith("supplement_")
            asked = view["question"]
            view = edit(client, view, {field: details.get(field, ["虚构标签信息"])},
                        f"detail-{index}").json()
            assert view["turns"][-1]["asked_question"] == asked
        assert view["question"] is None
        result = plan(client, view).json()["plan"]
        assert result["status"] == "review" and result["products"] == []


@pytest.mark.parametrize("intent", ["next_question", "explain", "other", "show_plan"])
def test_read_only_chat_preserves_plan_and_attempts(tmp_path, intent):
    provider = ScriptedProvider([{"intent": intent, "observations": []}])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        view = plan(client, view).json()
        original = view["plan"]
        result = send(client, view, "还需要了解什么信息？").json()
        assert not result["pending_input"]
        assert result["plan"] == original
        assert result["profile"] == view["profile"] and result["attempts"] == {}
        assert result["question"]["field_ids"] == ["age"]
        assert result["question"]["text"]["zh"] in result["turns"][-1]["reply"]["zh"]


def test_chat_regeneration_applies_edits_once_and_respects_review(tmp_path):
    text = "预算改成0元，再次生成方案"
    extraction = output(text, budget_amount=0)
    extraction["intent"] = "generate_plan"
    extraction["observations"][0]["correction"] = True
    provider = ScriptedProvider([extraction, {"intent": "generate_plan", "observations": []}])
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        seed = json.loads(Path("app/data/demo2_examples.json").read_text(encoding="utf-8"))[1]
        view = edit(client, view, seed["values"]).json()
        view = plan(client, view).json()
        old = view["plan"]
        changed = send(client, view, text).json()
        assert not changed["pending_input"]
        assert changed["plan"]["total_cents"] == 0
        assert changed["plan"]["profile_version"] == changed["profile"]["version"]
        assert changed["history"][0] == old
        assert len(changed["history"]) == 2
        assert send(client, view, text).json() == changed
        assert provider.calls == 1
        changed = edit(client, changed, {"supplements_status": "yes", "daily_impact": "major"},
                       "review").json()
        result = send(client, changed, "再次生成方案", "review-plan").json()
        assert result["plan"]["status"] == "review"
        assert result["plan"]["products"] == []
        assert result["question"]["field_ids"] == ["supplement_products"]
        assert "专业确认" in result["turns"][-1]["reply"]["zh"]


def test_structured_choices_have_separate_language_display(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = client.post("/api/demo2/sessions").json()
        view = edit(client, view, {"medical_conditions": "none"}).json()
        turn = view["turns"][-1]
        assert turn["display_text"]["zh"] == "疾病、治疗或营养限制: 没有"
        assert turn["display_text"]["en"] == "Conditions, treatment or restrictions: None"


def test_old_stopped_session_recovers_question_and_localized_history_without_rewriting(tmp_path):
    app = create_app(tmp_path / "test.sqlite")
    with TestClient(app) as client:
        view = client.post("/api/demo2/sessions").json()
        seed = json.loads(Path("app/data/demo2_examples.json").read_text(encoding="utf-8"))[1]
        view = edit(client, view, {**seed["values"], "supplements_status": "yes"}).json()
        service = app.state.demo2
        with service.repository.transaction() as work:
            state = work.load(view["id"])
            state.demo2.question = None  # A session stopped by the previous implementation.
            turn = state.demo2.turns[-1]
            state.demo2.turns[-1] = turn.model_copy(update={
                "text": "已有补剂情况 / Current supplements: 有 / Yes", "display_text": None,
            })
            work.save(state)
            before = state.model_dump(mode="json")
        restored = client.get(f"/api/demo2/sessions/{view['id']}").json()
        assert restored["question"]["field_ids"] == ["supplement_products"]
        assert "上传" not in restored["question"]["text"]["zh"]
        assert restored["turns"][-1]["display_text"]["zh"] == "已有补剂情况: 有"
        with service.repository.transaction(write=False) as work:
            assert work.load(view["id"]).model_dump(mode="json") == before
        answered = edit(client, restored, {"supplement_products": ["测试补剂"]}, "resume").json()
        assert "supplement_label" in answered["question"]["field_ids"]


def test_review_details_still_skip_after_two_unclear_answers(tmp_path):
    provider = ScriptedProvider([{"intent": "answer", "observations": []}] * 2)
    with TestClient(create_app(tmp_path / "test.sqlite", demo2_provider=provider)) as client:
        view = client.post("/api/demo2/sessions").json()
        seed = json.loads(Path("app/data/demo2_examples.json").read_text(encoding="utf-8"))[1]
        view = edit(client, view, {**seed["values"], "supplements_status": "yes"}).json()
        first = send(client, view, "说不准").json()
        second = send(client, first, "还是说不准", "again").json()
        assert second["skipped"]["supplement_products"] == "two_unclear_answers"
        assert "supplement_label" in second["question"]["field_ids"]
        assert plan(client, second).json()["plan"]["products"] == []


def test_review_with_only_skipped_fields_explains_no_remaining_questions(tmp_path):
    with TestClient(create_app(tmp_path / "test.sqlite")) as client:
        view = client.post("/api/demo2/sessions").json()
        seed = json.loads(Path("app/data/demo2_examples.json").read_text(encoding="utf-8"))[1]
        view = edit(client, view, {**seed["values"], "supplements_status": "yes",
                    "daily_impact": "major", "supplement_products": ["虚构产品"],
                    "supplement_use": ["每天一包"]}).json()
        for index in range(2):
            asked = view["question"]
            view = client.post(f"/api/demo2/sessions/{view['id']}/skip", json={
                "request_id": f"skip-{index}", "base_profile_version": view["profile"]["version"],
                "question_id": asked["id"], "reason": "declined",
            }).json()
            assert view["turns"][-1]["asked_question"] == asked
        assert view["question"] is None
        assert set(view["missing_fields"]) == {"supplement_label", "supplement_supervision",
            "supplement_ingredients", "supplement_inventory_complete", "supplement_review_flags"}
        response = send(client, view, "你还想知道什么信息").json()
        reply = response["turns"][-1]["reply"]
        assert "已跳过，保持未知且不再追问" in reply["zh"]
        assert "不表示必须回答已跳过的问题" in reply["zh"]
        assert "待补充：" not in reply["zh"]
        assert response["attempts"] == view["attempts"]
        assert plan(client, response).json()["plan"]["products"] == []
