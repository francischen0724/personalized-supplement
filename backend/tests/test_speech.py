"""Read-aloud: Advisor text in, MP3 out. No network in these tests."""

from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient
from openai import APITimeoutError

from app.language.speech import INSTRUCTIONS, OpenAISpeaker, Speech


class Recorder:
    name, model = "test", "fixture-tts"

    def __init__(self, reason=None):
        self.reason, self.calls = reason, []

    def speak(self, text):
        self.calls.append(text)
        return Speech(reason_code=self.reason) if self.reason else Speech(audio=b"ID3fake-mp3")


@pytest.fixture
def make_client(tmp_path, app_factory):
    def make(speaker=None):
        return TestClient(app_factory(tmp_path / "speech.sqlite", speaker=speaker))

    return make


def new_session(client):
    body = {"request_id": "speech-1"}
    return client.post("/api/sessions", json=body).json()["assessment"]["session_id"]


def test_a_reply_is_read_aloud_and_nothing_is_saved(make_client):
    speaker = Recorder()
    with make_client(speaker) as client:
        sid = new_session(client)
        before = client.get(f"/api/sessions/{sid}").json()
        response = client.post(f"/api/sessions/{sid}/speech", json={"text": "好的，30岁已经记下。"})
        assert response.status_code == 200
        assert response.headers["content-type"] == "audio/mpeg"
        assert response.content == b"ID3fake-mp3"
        assert speaker.calls == ["好的，30岁已经记下。"]
        after = client.get(f"/api/sessions/{sid}").json()
        assert after["wellness"]["revision"] == before["wellness"]["revision"]
        health = client.get("/health").json()
        assert health["speech_provider"] == "test" and health["speech_model"] == "fixture-tts"


def test_mock_mode_leaves_reading_to_the_browser(make_client):
    with make_client() as client:
        assert client.get("/health").json()["speech_provider"] == "browser"
        sid = new_session(client)
        response = client.post(f"/api/sessions/{sid}/speech", json={"text": "你好"})
        assert response.status_code == 409


def test_bad_requests_and_failures(make_client):
    with make_client(Recorder(reason="PROVIDER_TIMEOUT")) as client:
        sid = new_session(client)
        assert client.post(f"/api/sessions/{sid}/speech", json={"text": ""}).status_code == 422
        too_long = client.post(f"/api/sessions/{sid}/speech", json={"text": "字" * 1201})
        assert too_long.status_code == 422
        failed = client.post(f"/api/sessions/{sid}/speech", json={"text": "你好"})
        assert failed.status_code == 502


class FakeSpeech:
    def __init__(self, result=None, error=None):
        self.result, self.error, self.kwargs = result, error, None

    def create(self, **kwargs):
        self.kwargs = kwargs
        if self.error:
            raise self.error
        return self.result


def client_with(speech):
    return SimpleNamespace(audio=SimpleNamespace(speech=speech), close=lambda: None)


def test_the_openai_request_uses_a_natural_mandarin_voice():
    calls = FakeSpeech(SimpleNamespace(content=b"mp3"))
    speaker = OpenAISpeaker("test-key", client=client_with(calls))
    assert speaker.speak("好的").audio == b"mp3"
    assert calls.kwargs["model"] == "gpt-4o-mini-tts"
    assert calls.kwargs["voice"] == "marin"
    assert calls.kwargs["instructions"] == INSTRUCTIONS
    assert calls.kwargs["response_format"] == "mp3"


def test_openai_speech_errors_become_reason_codes():
    request = httpx.Request("POST", "https://api.openai.com/v1/audio/speech")
    timeout = OpenAISpeaker("k", client=client_with(FakeSpeech(error=APITimeoutError(request))))
    assert timeout.speak("你好").reason_code == "PROVIDER_TIMEOUT"
    empty = OpenAISpeaker("k", client=client_with(FakeSpeech(SimpleNamespace(content=b""))))
    assert empty.speak("你好").reason_code == "EMPTY_SPEECH"
    assert OpenAISpeaker(None).speak("你好").reason_code == "PROVIDER_NOT_CONFIGURED"
