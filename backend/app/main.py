import json
import os
from contextlib import aclosing, asynccontextmanager
from dataclasses import replace
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import Field
from starlette.concurrency import run_in_threadpool

from app import __version__
from app.contracts import load_bundle
from app.domain.expressions import Contract
from app.domain.runtime import (
    AdvisorMessageRequest,
    AdvisorReplyRequest,
    AnswerRequest,
    Command,
    ConfirmRequest,
    DiscardInputRequest,
    ExtractionResponse,
    ExtractProfileRequest,
    GenerationResponse,
    IntakeStyleRequest,
    IntakeTopicRequest,
    LabelConfirmation,
    OptimizeRequest,
    PlanExport,
    ProfilePatch,
    RejectProposalRequest,
    RunView,
    SessionView,
    SpeechRequest,
    TranscriptView,
    WellnessAnswerRequest,
    WellnessConflictRequest,
    WellnessDeclineRequest,
)
from app.language.advisor import AdvisorPrompt, AdvisorService, MockAdvisorProvider
from app.language.answers import AnswerProvider, AnswerService
from app.language.label_scan import (
    IMAGE_TYPES,
    MAX_IMAGE_BYTES,
    LabelScanView,
    MockLabelReader,
    OpenAILabelReader,
    clean,
    match_catalog,
)
from app.language.prompt import ExtractionPrompt
from app.language.providers import LanguageSettings, OpenAIProvider, build_provider
from app.language.service import LanguageService
from app.language.speech import OpenAISpeaker
from app.language.transcription import (
    AUDIO_TYPES,
    MAX_AUDIO_BYTES,
    MockTranscriber,
    OpenAITranscriber,
    vocabulary,
)
from app.plan_export import plan_csv
from app.repository import ServiceError, SQLiteRepository
from app.service import AssessmentService


class CreateSessionRequest(Contract):
    request_id: str | None = Field(default=None, min_length=1, max_length=100)


def response_contract(model, payload):
    # Service/cache payloads are JSON values; strict contracts parse timestamps in JSON mode.
    return model.model_validate_json(json.dumps(payload, ensure_ascii=False))


def create_app(
    db_path: Path | None = None,
    *,
    database_url: str | None = None,
    settings=None,
    provider=None,
    advisor_provider=None,
    answer_provider=None,
    transcriber=None,
    speaker=None,
    label_reader=None,
) -> FastAPI:
    """uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000"""
    default_db = Path(__file__).resolve().parents[1] / "artifacts" / "demo.sqlite"
    database = db_path or Path(os.environ.get("SUPPLEMENT_DB_PATH", str(default_db)))
    if db_path is not None and database_url is not None:
        raise ValueError("Pass one explicit database configuration, not both.")
    url = database_url or (os.environ.get("SUPPLEMENT_DATABASE_URL") if db_path is None else None)

    @asynccontextmanager
    async def lifespan(application):
        if url:
            from app.postgres import PostgreSQLRepository

            repository = PostgreSQLRepository(url)
        else:
            repository = SQLiteRepository(database)
        adapter = advisor_adapter = answer_adapter = None
        try:
            application.state.service = AssessmentService(repository, load_bundle())
            service = application.state.service
            prompt = ExtractionPrompt(service.bundle)
            configuration = settings or LanguageSettings.from_env()
            adapter = provider or build_provider(configuration, service.bundle, prompt)
            application.state.language = LanguageService(service, adapter, prompt)
            advisor_prompt = AdvisorPrompt(service.bundle)
            advisor_adapter = advisor_provider or (
                MockAdvisorProvider(service.bundle)
                if configuration.provider == "mock"
                # Extraction replies are short; a low cap stops rare runaways early.
                else OpenAIProvider(
                    replace(
                        configuration,
                        max_output_tokens=min(1500, configuration.max_output_tokens),
                        # Normal turns take 2-3 s; a slow attempt is retried once instead.
                        timeout_seconds=min(12.0, configuration.timeout_seconds),
                    ),
                    advisor_prompt,
                )
            )
            application.state.advisor = AdvisorService(service, advisor_adapter, advisor_prompt)
            answer_adapter = answer_provider or AnswerProvider(configuration)
            application.state.answers = AnswerService(service, answer_adapter)
            # Voice follows the language provider: mock stays offline, never a silent switch.
            application.state.transcriber = transcriber or (
                MockTranscriber()
                if configuration.provider == "mock"
                else OpenAITranscriber(configuration.api_key)
            )
            # Read-aloud: OpenAI voice with the real provider; the browser reads in mock mode.
            # Label photos: the configured model reads them; mock mode returns sample facts.
            application.state.label_reader = label_reader or (
                MockLabelReader()
                if configuration.provider == "mock"
                else OpenAILabelReader(configuration.api_key, configuration.model)
            )
            application.state.speaker = speaker or (
                None if configuration.provider == "mock" else OpenAISpeaker(configuration.api_key)
            )
            yield
        finally:
            if adapter is not None:
                adapter.close()
            if advisor_adapter is not None:
                advisor_adapter.close()
            if answer_adapter is not None:
                await answer_adapter.close()
            for name in ("transcriber", "speaker", "label_reader"):
                closing = getattr(getattr(application.state, name, None), "close", None)
                if closing:
                    closing()
            repository.close()

    application = FastAPI(
        title="Personalized Supplement V0 — Demo Backend", version=__version__, lifespan=lifespan
    )

    @application.exception_handler(ServiceError)
    async def service_error(_request: Request, error: ServiceError):
        return JSONResponse(
            status_code=error.status,
            content={"detail": {"code": error.code, "message": error.message}},
        )

    @application.get("/health")
    def health(request: Request):
        adapter = request.app.state.language.provider
        return {
            "status": "ok",
            "stage": 5,
            "release": "V1-M3",
            "version": __version__,
            "demo_only": True,
            "llm_enabled": adapter.name != "mock",
            "language_provider": adapter.name,
            "model": adapter.model,
            "transcription_provider": request.app.state.transcriber.name,
            "transcription_model": request.app.state.transcriber.model,
            "speech_provider": speaker.name
            if (speaker := request.app.state.speaker)
            else "browser",
            "speech_model": speaker.model if speaker else None,
            "label_provider": request.app.state.label_reader.name,
        }

    @application.get("/api/config")
    def configuration(request: Request):
        service = request.app.state.service
        return {
            "fields": service.bundle.registry.model_dump(mode="json"),
            "questions": service.bundle.questions.model_dump(mode="json"),
            "catalog": service.bundle.catalog.model_dump(mode="json"),
            "config_fingerprint": service.fingerprint,
        }

    @application.post("/api/sessions", response_model=SessionView, status_code=201)
    def create_session(request: Request, body: CreateSessionRequest | None = None):
        return response_contract(
            SessionView, request.app.state.service.create(body.request_id if body else None)
        )

    @application.get("/api/sessions/{session_id}", response_model=SessionView)
    def get_session(session_id: str, request: Request):
        return response_contract(SessionView, request.app.state.service.get(session_id))

    @application.post("/api/sessions/{session_id}/wellness/answers", response_model=SessionView)
    def answer_wellness(session_id: str, body: WellnessAnswerRequest, request: Request):
        return response_contract(
            SessionView, request.app.state.service.answer_wellness(session_id, body)
        )

    @application.post("/api/sessions/{session_id}/label-confirm", response_model=SessionView)
    def confirm_label(session_id: str, body: LabelConfirmation, request: Request):
        return response_contract(
            SessionView, request.app.state.service.confirm_label(session_id, body)
        )

    @application.patch("/api/sessions/{session_id}/profile", response_model=SessionView)
    def patch_profile(session_id: str, body: ProfilePatch, request: Request):
        return response_contract(SessionView, request.app.state.service.patch(session_id, body))

    @application.post("/api/sessions/{session_id}/profile/confirm", response_model=SessionView)
    def confirm_profile(session_id: str, body: ConfirmRequest, request: Request):
        return response_contract(SessionView, request.app.state.service.confirm(session_id, body))

    @application.post(
        "/api/sessions/{session_id}/extract-profile", response_model=ExtractionResponse
    )
    def extract_profile(session_id: str, body: ExtractProfileRequest, request: Request):
        return response_contract(
            ExtractionResponse, request.app.state.language.extract(session_id, body)
        )

    @application.post("/api/sessions/{session_id}/advisor", response_model=SessionView)
    def advisor_message(session_id: str, body: AdvisorMessageRequest, request: Request):
        return response_contract(SessionView, request.app.state.advisor.send(session_id, body))

    @application.post(
        "/api/sessions/{session_id}/advisor/confirm",
        response_model=GenerationResponse | SessionView,
    )
    def advisor_confirm(session_id: str, body: AdvisorReplyRequest, request: Request):
        # Before the first pack (grouped intake) the limits are only saved: no run yet.
        result = request.app.state.advisor.confirm_budget(session_id, body)
        if "run" in result:
            return response_contract(GenerationResponse, result)
        return response_contract(SessionView, result)

    @application.post("/api/sessions/{session_id}/transcribe", response_model=TranscriptView)
    async def transcribe(session_id: str, request: Request):
        """Voice button: audio in the request body, text out. Nothing is saved."""
        service = request.app.state.service
        view = service.get(session_id)
        content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
        if content_type not in AUDIO_TYPES:
            raise ServiceError(415, "UNSUPPORTED_AUDIO", "不支持这种录音格式，请直接打字。")
        audio = await request.body()
        if not audio:
            raise ServiceError(422, "EMPTY_AUDIO", "没有收到录音，可以再说一次。")
        if len(audio) > MAX_AUDIO_BYTES:
            raise ServiceError(413, "AUDIO_TOO_LARGE", "录音太长了，请分几次说。")
        words = vocabulary(
            view["wellness"].get("questions", []),
            [p.name for p in service.bundle.catalog.products],
        )
        transcriber = request.app.state.transcriber
        result = await run_in_threadpool(transcriber.transcribe, audio, content_type, words)
        if result.reason_code:
            raise ServiceError(502, result.reason_code, "没听清，可以再说一次，或者直接打字。")
        return TranscriptView(text=result.text, provider=transcriber.name, model=result.model)

    @application.post("/api/sessions/{session_id}/label-scan", response_model=LabelScanView)
    async def label_scan(session_id: str, request: Request):
        """Read a supplement label photo for display. Nothing is saved or calculated."""
        service = request.app.state.service
        service.get(session_id)
        content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
        if content_type not in IMAGE_TYPES:
            raise ServiceError(415, "UNSUPPORTED_IMAGE", "请上传 JPG、PNG 或 WebP 图片。")
        image = await request.body()
        if not image:
            raise ServiceError(422, "EMPTY_IMAGE", "没有收到照片，请再拍一次。")
        if len(image) > MAX_IMAGE_BYTES:
            raise ServiceError(413, "IMAGE_TOO_LARGE", "照片太大了，请换一张或靠近一点重拍。")
        reader = request.app.state.label_reader
        sample = request.headers.get("x-label-sample")
        result = await run_in_threadpool(reader.read, image, content_type, sample)
        if result.reason_code:
            raise ServiceError(502, result.reason_code, "这张照片暂时没读出来，可以换个角度重拍。")
        extraction = clean(result.extraction)
        matches, best = match_catalog(extraction, service.bundle.catalog.products)
        return LabelScanView(
            extraction=extraction,
            matches=matches,
            best_product_id=best,
            provider=reader.name,
            model=result.model,
        )

    @application.post("/api/sessions/{session_id}/speech")
    async def speech(session_id: str, body: SpeechRequest, request: Request):
        """Read an Advisor reply aloud: MP3 out, nothing saved."""
        request.app.state.service.get(session_id)
        speaker = request.app.state.speaker
        if speaker is None:
            raise ServiceError(409, "SPEECH_IN_BROWSER", "演示模式由浏览器朗读。")
        result = await run_in_threadpool(speaker.speak, body.text)
        if result.reason_code:
            raise ServiceError(502, result.reason_code, "暂时读不出来，可以稍后再试。")
        return Response(
            content=result.audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"}
        )

    @application.post("/api/sessions/{session_id}/wellness/decline", response_model=SessionView)
    def decline_wellness(session_id: str, body: WellnessDeclineRequest, request: Request):
        return response_contract(
            SessionView, request.app.state.service.decline_wellness(session_id, body)
        )

    @application.post("/api/sessions/{session_id}/wellness/style", response_model=SessionView)
    def wellness_style(session_id: str, body: IntakeStyleRequest, request: Request):
        return response_contract(
            SessionView, request.app.state.service.select_intake_style(session_id, body)
        )

    @application.post("/api/sessions/{session_id}/wellness/refine", response_model=SessionView)
    def wellness_refine(session_id: str, body: IntakeTopicRequest, request: Request):
        return response_contract(
            SessionView, request.app.state.service.select_intake_topic(session_id, body)
        )

    @application.post(
        "/api/sessions/{session_id}/advisor/resolve-conflicts", response_model=SessionView
    )
    def advisor_resolve_conflicts(session_id: str, body: WellnessConflictRequest, request: Request):
        return response_contract(
            SessionView, request.app.state.advisor.resolve_conflicts(session_id, body)
        )

    @application.post("/api/sessions/{session_id}/advisor/undo", response_model=SessionView)
    def advisor_undo(session_id: str, body: AdvisorReplyRequest, request: Request):
        return response_contract(
            SessionView, request.app.state.advisor.undo_changes(session_id, body)
        )

    @application.post("/api/sessions/{session_id}/advisor/dismiss", response_model=SessionView)
    def advisor_dismiss(session_id: str, body: AdvisorReplyRequest, request: Request):
        return response_contract(SessionView, request.app.state.advisor.dismiss(session_id, body))

    @application.post("/api/sessions/{session_id}/advisor/stream")
    async def advisor_stream(session_id: str, body: AdvisorReplyRequest, request: Request):
        answers = request.app.state.answers
        prepared = await run_in_threadpool(answers.prepare, session_id, body)

        async def events():
            async with aclosing(answers.events(session_id, prepared)) as stream:
                async for event in stream:
                    yield "data: " + json.dumps(event, ensure_ascii=False) + "\n\n"

        return StreamingResponse(
            events(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )

    @application.post(
        "/api/sessions/{session_id}/advisor/stream/cancel", response_model=SessionView
    )
    def cancel_answer(session_id: str, body: AdvisorReplyRequest, request: Request):
        return response_contract(SessionView, request.app.state.answers.cancel(session_id, body))

    @application.post("/api/sessions/{session_id}/profile/reject", response_model=SessionView)
    def reject_profile(session_id: str, body: RejectProposalRequest, request: Request):
        return response_contract(
            SessionView, request.app.state.service.reject_proposal(session_id, body)
        )

    @application.post(
        "/api/sessions/{session_id}/extract-profile/discard", response_model=SessionView
    )
    def discard_input(session_id: str, body: DiscardInputRequest, request: Request):
        return response_contract(
            SessionView, request.app.state.service.discard_input(session_id, body)
        )

    @application.post("/api/sessions/{session_id}/answers", response_model=SessionView)
    def answer(session_id: str, body: AnswerRequest, request: Request):
        return response_contract(SessionView, request.app.state.service.answer(session_id, body))

    @application.post("/api/sessions/{session_id}/stop", response_model=SessionView)
    def stop(session_id: str, body: Command, request: Request):
        return response_contract(SessionView, request.app.state.service.stop(session_id, body))

    @application.post("/api/sessions/{session_id}/resume", response_model=SessionView)
    def resume(session_id: str, body: Command, request: Request):
        return response_contract(SessionView, request.app.state.service.resume(session_id, body))

    @application.post(
        "/api/sessions/{session_id}/recommendations", response_model=GenerationResponse
    )
    def recommend(session_id: str, body: Command, request: Request):
        return response_contract(
            GenerationResponse, request.app.state.service.generate(session_id, body)
        )

    @application.post("/api/sessions/{session_id}/optimize", response_model=GenerationResponse)
    def optimize(session_id: str, body: OptimizeRequest, request: Request):
        return response_contract(
            GenerationResponse, request.app.state.service.optimize(session_id, body)
        )

    @application.get("/api/sessions/{session_id}/runs", response_model=list[RunView])
    def runs(session_id: str, request: Request):
        return [
            response_contract(RunView, run) for run in request.app.state.service.runs(session_id)
        ]

    @application.get("/api/sessions/{session_id}/runs/{run_id}/plan", response_model=PlanExport)
    def export_plan(
        session_id: str, run_id: str, request: Request, format: Literal["json", "csv"] = "json"
    ):
        export = request.app.state.service.export_plan(session_id, run_id)
        # Static filename: never interpolate caller-controlled IDs into response headers.
        headers = {
            "Content-Disposition": f'attachment; filename="demo-daily-plan.{format}"',
            "Cache-Control": "no-store",
        }
        if format == "csv":
            return Response(plan_csv(export), media_type="text/csv; charset=utf-8", headers=headers)
        return JSONResponse(export.model_dump(mode="json"), headers=headers)

    @application.get("/api/sessions/{session_id}/audit")
    def audit(session_id: str, request: Request):
        return request.app.state.service.audit(session_id)

    return application
