"""Isolated loopback fault harness. Not a production provider or product API."""

import json
import os
import time
from pathlib import Path
from uuid import uuid4

import httpx
from openai import OpenAI

from app.contracts import load_bundle
from app.language.prompt import ExtractionPrompt
from app.language.providers import LanguageSettings, OpenAIProvider
from app.main import create_app

ARTIFACTS = Path(
    os.environ.get(
        "SUPPLEMENT_QA_ARTIFACTS", Path(__file__).resolve().parents[1] / "artifacts" / "stage5"
    )
).resolve()
CONTROL = ARTIFACTS / "fault-control.json"
TRANSPORT_LOG = ARTIFACTS / "fault-transport.jsonl"


def control():
    return json.loads(CONTROL.read_text(encoding="utf-8-sig")) if CONTROL.exists() else {}


def response(payload, *, refusal=False):
    content = (
        {"type": "refusal", "refusal": "Synthetic refusal"}
        if refusal
        else {"type": "output_text", "text": payload, "annotations": []}
    )
    return {
        "id": "resp-fault-" + str(uuid4()),
        "object": "response",
        "created_at": 1,
        "model": "synthetic-sdk-transport",
        "status": "completed",
        "output": [
            {
                "id": "msg-fault",
                "type": "message",
                "role": "assistant",
                "status": "completed",
                "content": [content],
            }
        ],
        "usage": {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0},
    }


def transport(request):
    state = control()
    mode = state.get("mode", "success")
    with TRANSPORT_LOG.open("a", encoding="utf-8") as log:
        log.write(json.dumps({"mode": mode, "time": time.time()}) + "\n")
    if mode in {"timeout", "hold", "delayed_success"}:
        time.sleep(state.get("delay_seconds", 21))
    if mode == "timeout":
        raise httpx.ReadTimeout("Synthetic timeout", request=request)
    if mode == "connection":
        raise httpx.ConnectError("Synthetic disconnect", request=request)
    if mode in {"auth", "rate_limit", "upstream_500"}:
        status = {"auth": 401, "rate_limit": 429, "upstream_500": 500}[mode]
        return httpx.Response(status, json={"error": {"message": "SYNTHETIC_PRIVATE_BODY"}})
    payload = json.dumps(
        {"fields": [{"field_id": "age", "status": "known", "value": 26, "quote": "26岁"}]},
        ensure_ascii=False,
    )
    if mode == "invalid":
        payload = (
            '{"fields":[{"field_id":"medications","status":"known",'
            '"value":[],"quote":"not-in-input"}]}'
        )
    return httpx.Response(200, json=response(payload, refusal=mode == "refusal"))


class LostResponse:
    """Lose one successful command response AFTER the actual app commits it."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        state = control()
        path = scope.get("path", "")
        suffix = state.get("drop_after_commit")
        if (
            scope["type"] != "http"
            or not suffix
            or not path.endswith(suffix)
            or scope.get("method") != "POST"
        ):
            return await self.app(scope, receive, send)
        messages = []

        async def capture(message):
            messages.append(message)

        await self.app(scope, receive, capture)
        start = next((m for m in messages if m["type"] == "http.response.start"), {})
        if start.get("status") == 200:
            state.pop("drop_after_commit", None)
            CONTROL.write_text(json.dumps(state), encoding="utf-8")
            await send(
                {
                    "type": "http.response.start",
                    "status": 502,
                    "headers": [(b"content-type", b"text/plain")],
                }
            )
            await send(
                {"type": "http.response.body", "body": b"Synthetic response lost after commit"}
            )
        else:
            for message in messages:
                await send(message)


def create_fault_app():
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    settings = LanguageSettings(
        provider="openai",
        api_key=None,
        timeout_seconds=float(os.environ.get("QA_TIMEOUT_SECONDS", "20")),
    )
    client = OpenAI(
        api_key="synthetic-no-network-key",
        max_retries=0,
        http_client=httpx.Client(transport=httpx.MockTransport(transport)),
    )
    provider = OpenAIProvider(settings, ExtractionPrompt(load_bundle()), client=client)
    # Name explicitly distinguishes injected traffic from real OpenAI evaluation.
    provider.name = "qa_fault"
    if control().get("mode") == "missing_key":
        client.close()
        provider.client = None
    app = create_app(ARTIFACTS / "fault-browser.sqlite", provider=provider)
    app.add_middleware(LostResponse)
    return app
