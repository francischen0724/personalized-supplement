"""Speech to text for the voice button.

The transcript only fills the chat input box: the user reads and edits it, then sends it
like typed text, so every rule for typed messages applies unchanged. Audio is passed to
the provider and never stored; this module keeps no state and writes nothing.
"""

from dataclasses import dataclass, field

from openai import APIConnectionError, APIStatusError, APITimeoutError, OpenAI

TRANSCRIBE_MODEL = "gpt-transcribe"
MAX_AUDIO_BYTES = 10 * 1024 * 1024
# Browser recorders produce webm/ogg (Chrome, Firefox) or mp4 (Safari).
AUDIO_TYPES = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "mp4",
    "audio/m4a": "m4a",
    "audio/x-m4a": "m4a",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
}
LANGUAGES = ["zh", "en"]
PROMPT = (
    "这是一段营养评估对话里的口述回答：用户用中文或英文说年龄、性别、身高体重、饮食、"
    "睡眠、运动、健康状况、用药、过敏和在吃的补剂。"
    "可能提到的补剂：镁、益生菌、鱼油、维生素 D3、B 族、锌、钙、叶黄素、胶原蛋白。"
)


@dataclass(frozen=True)
class Transcript:
    text: str | None = None
    reason_code: str | None = None
    model: str | None = None
    languages: list[str] = field(default_factory=list)


def vocabulary(questions, products, limit=30):
    """Words from the questionnaire and catalog that speech recognition should expect.

    Kept short on purpose: in a check with synthetic speech, 80 keywords no longer fixed
    "镁" (heard as "美"), while a short list did.
    """
    # Product names keep any length ("镁"); one-character options ("是") are noise.
    words = [(name.replace("（模拟）", ""), 1) for name in products]
    for q in questions:
        words.append((q.get("short") or "", 2))
        words.extend((str(label), 2) for label in (q.get("options") or {}).values())
    seen, result = set(), []
    for word, shortest in words:
        word = word.strip()
        if shortest <= len(word) <= 20 and word not in seen:
            seen.add(word)
            result.append(word)
    return result[:limit]


class MockTranscriber:
    """Offline stand-in: returns a fixed synthetic sentence and never reads the audio."""

    name, model = "mock", None
    SAMPLE = "我30岁，男生，想改善睡眠。"

    def transcribe(self, audio, content_type, keywords):
        return Transcript(text=self.SAMPLE, languages=["zh"])


class OpenAITranscriber:
    name = "openai"

    def __init__(self, api_key, model=TRANSCRIBE_MODEL, timeout_seconds=30.0, client=None):
        self.model = model
        # Fixed host, as for the language provider: an ambient base URL must not get audio.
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

    def transcribe(self, audio, content_type, keywords):
        if self.client is None:
            return Transcript(reason_code="PROVIDER_NOT_CONFIGURED")
        extension = AUDIO_TYPES.get(content_type, "webm")
        try:
            response = self.client.audio.transcriptions.create(
                model=self.model,
                file=(f"speech.{extension}", audio, content_type),
                prompt=PROMPT,
                # Newer transcription options; passed as-is so the SDK version does not matter.
                extra_body={"languages": LANGUAGES, "keywords": keywords},
            )
        except APITimeoutError:
            return Transcript(reason_code="PROVIDER_TIMEOUT")
        except (APIConnectionError, APIStatusError):
            return Transcript(reason_code="PROVIDER_ERROR")
        text = (getattr(response, "text", "") or "").strip()
        if not text:
            return Transcript(reason_code="EMPTY_TRANSCRIPT", model=self.model)
        languages = [
            getattr(item, "code", item) for item in (getattr(response, "languages", None) or [])
        ]
        return Transcript(text=text, model=self.model, languages=languages)

    def close(self):
        if self.client is not None:
            self.client.close()
