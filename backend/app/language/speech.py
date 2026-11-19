"""Read-aloud for Advisor replies.

The text is a reply already shown on screen; the audio is generated on request and not
stored. In mock mode the browser's own speech synthesis reads it, so nothing leaves the
machine. OpenAI lists the Speech API models as deprecated (shutdown 2027-01-06); this is
fine for the demo and is noted in the docs.
"""

from dataclasses import dataclass

from openai import APIConnectionError, APIStatusError, APITimeoutError, OpenAI

SPEECH_MODEL = "gpt-4o-mini-tts"
VOICE = "marin"
MAX_SPEECH_CHARS = 1200
INSTRUCTIONS = (
    "用温和、自然、语速稍慢的普通话朗读，像营养顾问在和用户面对面聊天；"
    "数字按中文口语读（“2个”读作“两个”，“180元”读作“一百八十元”）；"
    "英文部分用自然的英文读。不要加入原文没有的内容。"
)


@dataclass(frozen=True)
class Speech:
    audio: bytes | None = None
    reason_code: str | None = None


class OpenAISpeaker:
    name = "openai"

    def __init__(self, api_key, model=SPEECH_MODEL, voice=VOICE, timeout_seconds=30.0, client=None):
        self.model, self.voice = model, voice
        # Fixed host, as for the language provider.
        self.client = client or (
            OpenAI(
                api_key=api_key,
                base_url="https://api.openai.com/v1",
                timeout=timeout_seconds,
                max_retries=0,
            )
            if api_key
            else None
        )

    def speak(self, text):
        if self.client is None:
            return Speech(reason_code="PROVIDER_NOT_CONFIGURED")
        try:
            response = self.client.audio.speech.create(
                model=self.model,
                voice=self.voice,
                input=text,
                instructions=INSTRUCTIONS,
                response_format="mp3",
            )
        except APITimeoutError:
            return Speech(reason_code="PROVIDER_TIMEOUT")
        except (APIConnectionError, APIStatusError):
            return Speech(reason_code="PROVIDER_ERROR")
        audio = getattr(response, "content", None) or b""
        if not audio:
            return Speech(reason_code="EMPTY_SPEECH")
        return Speech(audio=audio)

    def close(self):
        if self.client is not None:
            self.client.close()
