"""Thin HTTP adapter; mutations live in IntakeService."""

import json
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import Response
from pydantic import Field

from app.demo2.models import (
    DiscardRequest,
    EditRequest,
    IntakeCommand,
    IntakeView,
    MessageRequest,
    SkipRequest,
)
from app.domain.expressions import Contract

router = APIRouter(prefix="/api/demo2", tags=["Demo 2.0 text intake"])


class CreateIntakeRequest(Contract):
    request_id: str | None = Field(default=None, min_length=1, max_length=100)


def view(payload):
    return IntakeView.model_validate_json(json.dumps(payload, ensure_ascii=False))


@router.get("/config")
def configuration(request: Request):
    service = request.app.state.demo2
    path = Path(__file__).resolve().parents[1] / "data" / "demo2_examples.json"
    examples = json.loads(path.read_text(encoding="utf-8"))
    return {
        "config": service.config.model_dump(mode="json"),
        "provider": service.provider.name,
        "model": service.provider.model,
        "examples": [{k: s[k] for k in ("id", "text", "label")} for s in examples],
    }


@router.post("/sessions", response_model=IntakeView, status_code=201)
def create(request: Request, body: CreateIntakeRequest | None = None):
    return view(request.app.state.demo2.create(body.request_id if body else None))


@router.get("/sessions/{session_id}", response_model=IntakeView)
def get(session_id: str, request: Request):
    return view(request.app.state.demo2.get(session_id))


@router.post("/sessions/{session_id}/messages", response_model=IntakeView)
def message(session_id: str, body: MessageRequest, request: Request):
    return view(request.app.state.demo2.message(session_id, body))


@router.patch("/sessions/{session_id}/profile", response_model=IntakeView)
def edit(session_id: str, body: EditRequest, request: Request):
    return view(request.app.state.demo2.edit(session_id, body))


@router.post("/sessions/{session_id}/skip", response_model=IntakeView)
def skip(session_id: str, body: SkipRequest, request: Request):
    return view(request.app.state.demo2.skip(session_id, body))


@router.post("/sessions/{session_id}/discard", response_model=IntakeView)
def discard(session_id: str, body: DiscardRequest, request: Request):
    return view(request.app.state.demo2.discard(session_id, body))


@router.post("/sessions/{session_id}/plan", response_model=IntakeView)
def generate(session_id: str, body: IntakeCommand, request: Request):
    return view(request.app.state.demo2.generate(session_id, body))


@router.post("/sessions/{session_id}/continue-latest", response_model=IntakeView)
def continue_latest(session_id: str, body: IntakeCommand, request: Request):
    return view(request.app.state.demo2.continue_latest(session_id, body))


@router.get("/sessions/{session_id}/plans/{plan_id}/export")
def export(session_id: str, plan_id: str, request: Request):
    payload = request.app.state.demo2.export(session_id, plan_id)
    return Response(
        json.dumps(payload, ensure_ascii=False, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="demo2-plan.json"'},
    )
