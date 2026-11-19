"""Voice button: audio in, text out for the input box. No network in these tests."""

from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient
from openai import APIStatusError, APITimeoutError

from app.language.transcription import MockTranscriber, OpenAITranscriber, vocabulary

AUDIO = b"\x1aE\xdf\xa3 fake webm bytes"


class Recorder:
    name, model = "test", "fixture-transcribe"

    def __init__(self, text="我28岁，男生", reason=None):
        self.text, self.reason, self.calls = text, reason, []

    def transcribe(self, audio, content_type, keywords):
        from app.language.transcription import Transcript

        self.calls.append((audio, content_type, keywords))
        if self.reason:
            return Transcript(reason_code=self.reason)
        return Transcript(text=self.text, model=self.model)


@pytest.fixture
def make_client(tmp_path, app_factory):
    def make(transcriber=None):
        return TestClient(app_factory(tmp_path / "voice.sqlite", transcriber=transcriber))

    return make


def new_session(client):
    return client.post("/api/sessions", json={"request_id": "voice-1"}).json()["assessment"][
        "session_id"
    ]


def test_audio_becomes_text_and_nothing_is_saved(make_client):
    recorder = Recorder()
    with make_client(recorder) as client:
        sid = new_session(client)
        before = client.get(f"/api/sessions/{sid}").json()
        response = client.post(
            f"/api/sessions/{sid}/transcribe",
            content=AUDIO,
            headers={"Content-Type": "audio/webm;codecs=opus"},
        )
        assert response.status_code == 200
        assert response.json() == {
            "text": "我28岁，男生",
            "provider": "test",
            "model": recorder.model,
        }
        audio, content_type, keywords = recorder.calls[0]
        assert audio == AUDIO and content_type == "audio/webm"
        # A short list of expected words helps recognition (supplement names first).
        assert "镁" in keywords and len(keywords) <= 30
        after = client.get(f"/api/sessions/{sid}").json()
        assert (
            after["assessment"]["profile"]["version"] == before["assessment"]["profile"]["version"]
        )
        assert after["wellness"]["revision"] == before["wellness"]["revision"]


def test_bad_audio_requests_are_refused(make_client):
    with make_client(Recorder()) as client:
        sid = new_session(client)
        url = f"/api/sessions/{sid}/transcribe"
        assert (
            client.post(url, content=b"x", headers={"Content-Type": "text/plain"}).status_code
            == 415
        )
        empty = client.post(url, content=b"", headers={"Content-Type": "audio/webm"})
        assert empty.status_code == 422
        missing = client.post(
            "/api/sessions/no-such-session/transcribe",
            content=AUDIO,
            headers={"Content-Type": "audio/webm"},
        )
        assert missing.status_code == 404


def test_a_failed_transcription_asks_to_try_again(make_client):
    with make_client(Recorder(reason="PROVIDER_TIMEOUT")) as client:
        sid = new_session(client)
        response = client.post(
            f"/api/sessions/{sid}/transcribe", content=AUDIO, headers={"Content-Type": "audio/mp4"}
        )
        assert response.status_code == 502
        assert response.json()["detail"]["code"] == "PROVIDER_TIMEOUT"


def test_mock_mode_stays_offline(make_client):
    with make_client() as client:
        assert client.get("/health").json()["transcription_provider"] == "mock"
        sid = new_session(client)
        response = client.post(
            f"/api/sessions/{sid}/transcribe", content=AUDIO, headers={"Content-Type": "audio/ogg"}
        )
        assert response.json()["text"] == MockTranscriber.SAMPLE


class FakeTranscriptions:
    def __init__(self, result=None, error=None):
        self.result, self.error, self.kwargs = result, error, None

    def create(self, **kwargs):
        self.kwargs = kwargs
        if self.error:
            raise self.error
        return self.result


def fake_client(transcriptions):
    return SimpleNamespace(audio=SimpleNamespace(transcriptions=transcriptions), close=lambda: None)


def test_the_openai_request_uses_gpt_transcribe_with_languages_and_keywords():
    calls = FakeTranscriptions(SimpleNamespace(text=" 我一周吃两次鱼 ", languages=["zh"]))
    transcriber = OpenAITranscriber("test-key", client=fake_client(calls))
    result = transcriber.transcribe(AUDIO, "audio/webm", ["蛋奶素食"])
    assert result.text == "我一周吃两次鱼" and result.languages == ["zh"]
    assert calls.kwargs["model"] == "gpt-transcribe"
    assert calls.kwargs["file"] == ("speech.webm", AUDIO, "audio/webm")
    assert calls.kwargs["extra_body"] == {"languages": ["zh", "en"], "keywords": ["蛋奶素食"]}


def test_openai_errors_become_reason_codes():
    request = httpx.Request("POST", "https://api.openai.com/v1/audio/transcriptions")
    timeout = OpenAITranscriber(
        "k", client=fake_client(FakeTranscriptions(error=APITimeoutError(request)))
    )
    assert timeout.transcribe(AUDIO, "audio/webm", []).reason_code == "PROVIDER_TIMEOUT"
    status = APIStatusError("bad", response=httpx.Response(400, request=request), body=None)
    failed = OpenAITranscriber("k", client=fake_client(FakeTranscriptions(error=status)))
    assert failed.transcribe(AUDIO, "audio/webm", []).reason_code == "PROVIDER_ERROR"
    empty = OpenAITranscriber(
        "k", client=fake_client(FakeTranscriptions(SimpleNamespace(text=" ")))
    )
    assert empty.transcribe(AUDIO, "audio/webm", []).reason_code == "EMPTY_TRANSCRIPT"
    assert OpenAITranscriber(None).transcribe(AUDIO, "audio/webm", []).reason_code == (
        "PROVIDER_NOT_CONFIGURED"
    )


def test_vocabulary_is_short_unique_and_drops_demo_markers():
    words = vocabulary(
        [{"short": "饮食类型", "options": {"a": "蛋奶素食", "b": "蛋奶素食", "c": "x"}}],
        ["镁（模拟）"],
    )
    assert words == ["镁", "饮食类型", "蛋奶素食"]
