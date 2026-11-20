"""Label photos: read for display, checked by the server, nothing saved. No network."""

import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.contracts import load_bundle
from app.language.label_scan import (
    SAMPLES,
    LabelExtraction,
    LabelIngredient,
    LabelResult,
    LabelServing,
    OpenAILabelReader,
    clean,
    ingredient_ids,
    match_catalog,
    schema,
)

PNG = b"\x89PNG\r\n\x1a\n fake image bytes"


@pytest.fixture
def make_client(tmp_path, app_factory):
    def make(label_reader=None):
        return TestClient(app_factory(tmp_path / "label.sqlite", label_reader=label_reader))

    return make


def new_session(client):
    body = {"request_id": "label-1"}
    return client.post("/api/sessions", json=body).json()["assessment"]["session_id"]


def extraction(rows, readable=True):
    return LabelExtraction(
        readable=readable,
        product_name="测试标签",
        brand=None,
        form="tablet",
        serving=LabelServing(amount="2", unit="片"),
        servings_per_container="60",
        suggested_use=None,
        ingredients=[
            LabelIngredient(name=n, amount=a, unit=u, daily_value_percent=d, confidence=c)
            for n, a, u, d, c in rows
        ],
        notes=None,
    )


def test_a_sample_label_is_read_in_mock_mode_and_nothing_is_saved(make_client):
    with make_client() as client:
        assert client.get("/health").json()["label_provider"] == "mock"
        sid = new_session(client)
        before = client.get(f"/api/sessions/{sid}").json()
        response = client.post(
            f"/api/sessions/{sid}/label-scan",
            content=PNG,
            headers={"Content-Type": "image/png", "X-Label-Sample": "magnesium"},
        )
        assert response.status_code == 200
        body = response.json()
        facts = body["extraction"]
        assert facts["product_name"].startswith("甘氨酸镁")
        assert [i["confidence"] for i in facts["ingredients"]] == ["clear", "clear", "check"]
        assert body["matches"][0] == ["mock_magnesium"]
        assert body["best_product_id"] == "mock_magnesium"
        after = client.get(f"/api/sessions/{sid}").json()
        assert (
            after["assessment"]["profile"]["version"] == before["assessment"]["profile"]["version"]
        )


def test_bad_images_are_refused(make_client):
    with make_client() as client:
        sid = new_session(client)
        url = f"/api/sessions/{sid}/label-scan"
        assert (
            client.post(url, content=b"x", headers={"Content-Type": "text/plain"}).status_code
            == 415
        )
        assert (
            client.post(url, content=b"", headers={"Content-Type": "image/png"}).status_code == 422
        )


def test_a_failed_read_asks_for_another_photo(make_client):
    class Failing:
        name, model = "test", "fixture"

        def read(self, image, content_type, sample=None):
            return LabelResult(reason_code="PROVIDER_TIMEOUT")

    with make_client(Failing()) as client:
        sid = new_session(client)
        response = client.post(
            f"/api/sessions/{sid}/label-scan", content=PNG, headers={"Content-Type": "image/jpeg"}
        )
        assert response.status_code == 502


def test_numbers_and_units_are_checked_not_trusted():
    raw = extraction(
        [
            ("镁", "200", "mg", "67%", "clear"),
            ("锌", "约8", "mg", None, "clear"),  # not a number: check, no amount
            ("维生素C", "100", None, None, "clear"),  # amount without unit: check
            ("镁", "200", "mg", None, "clear"),  # duplicate line dropped
        ]
    )
    facts = clean(raw)
    assert [(i.name, i.amount, i.confidence) for i in facts.ingredients] == [
        ("镁", "200", "clear"),
        ("锌", None, "check"),
        ("维生素C", "100", "check"),
    ]
    assert facts.ingredients[0].daily_value_percent == "67"
    assert clean(extraction([("镁", "200", "mg", None, "clear")], readable=False)).ingredients == []


def test_label_names_map_to_catalog_ingredients():
    assert ingredient_ids("镁（甘氨酸镁）") == ["magnesium"]
    assert ingredient_ids("维生素B12") == ["b12"]  # not B1
    assert ingredient_ids("Vitamin B1") == ["vitamin_b1"]
    assert ingredient_ids("EPA") == ["omega3"]
    matches, best = match_catalog(clean(SAMPLES["multi"]), load_bundle().catalog.products)
    assert "mock_multi_standard" in matches[0] and best == "mock_multi_standard"


def test_the_schema_is_strict_for_structured_output():
    data = schema()
    assert data["additionalProperties"] is False
    assert set(data["required"]) == set(data["properties"])


class FakeResponses:
    def __init__(self, text=None, error=None):
        self.text, self.error, self.kwargs = text, error, None

    def create(self, **kwargs):
        self.kwargs = kwargs
        if self.error:
            raise self.error
        return SimpleNamespace(output_text=self.text)


def test_the_openai_request_sends_the_image_with_a_strict_schema():
    payload = SAMPLES["fish_oil"].model_dump()
    calls = FakeResponses(json.dumps(payload, ensure_ascii=False))
    reader = OpenAILabelReader("k", "test-model", client=SimpleNamespace(responses=calls))
    result = reader.read(PNG, "image/png")
    assert result.extraction.product_name.startswith("深海鱼油")
    content = calls.kwargs["input"][0]["content"]
    assert content[1]["type"] == "input_image"
    assert content[1]["image_url"].startswith("data:image/png;base64,")
    assert calls.kwargs["text"]["format"]["strict"] is True


def test_unusable_model_output_is_reported():
    reader = OpenAILabelReader(
        "k", "test-model", client=SimpleNamespace(responses=FakeResponses("not json"))
    )
    assert reader.read(PNG, "image/png").reason_code == "INVALID_OUTPUT"
    assert OpenAILabelReader(None, "m").read(PNG, "image/png").reason_code == (
        "PROVIDER_NOT_CONFIGURED"
    )
