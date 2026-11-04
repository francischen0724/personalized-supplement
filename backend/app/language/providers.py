import hashlib
import math
import os
from dataclasses import dataclass, field

from openai import APIConnectionError, APIStatusError, APITimeoutError, OpenAI

from app.contracts import ConfigBundle
from app.language.contracts import ExtractedField, Extraction, ExtractionContext, ProviderResult
from app.language.prompt import ExtractionPrompt


@dataclass(frozen=True)
class LanguageSettings:
    provider: str = "mock"
    model: str = "gpt-6-luna"
    api_key: str | None = field(default=None, repr=False)
    timeout_seconds: float = 20.0
    max_output_tokens: int = 2500

    def __post_init__(self):
        if self.provider not in {"mock", "openai"}:
            raise ValueError("LLM_PROVIDER must be mock or openai")
        if not self.model.strip():
            raise ValueError("LLM_MODEL cannot be blank")
        if not math.isfinite(self.timeout_seconds) or not 1 <= self.timeout_seconds <= 60:
            raise ValueError("LLM_TIMEOUT_SECONDS must be between 1 and 60")
        if not 256 <= self.max_output_tokens <= 8000:
            raise ValueError("LLM_MAX_OUTPUT_TOKENS must be between 256 and 8000")

    @classmethod
    def from_env(cls):
        return cls(
            provider=os.environ.get("LLM_PROVIDER", "mock"),
            model=os.environ.get("LLM_MODEL") or cls.model,
            api_key=os.environ.get("OPENAI_API_KEY") or os.environ.get("LLM_API_KEY"),
            timeout_seconds=float(os.environ.get("LLM_TIMEOUT_SECONDS", "20")),
            max_output_tokens=int(os.environ.get("LLM_MAX_OUTPUT_TOKENS", "2500")),
        )


class MockProvider:
    name, model, timeout_seconds = "mock", None, 1.0

    def __init__(self, bundle: ConfigBundle):
        self.fixtures = {fixture.text: fixture for fixture in bundle.mocks.fixtures}
        self.prompt_version = f"mock-fixtures-{bundle.mocks.version}"
        self.prompt_sha256 = hashlib.sha256(bundle.mocks.model_dump_json().encode()).hexdigest()

    def extract(self, context: ExtractionContext) -> ProviderResult:
        fixture = self.fixtures.get(context.text.strip())
        if fixture is None:
            return ProviderResult(reason_code="MOCK_UNMATCHED")
        result = Extraction(
            fields=[
                ExtractedField(
                    field_id=key, status=value.status, value=value.value, quote=fixture.text
                )
                for key, value in fixture.proposal.fields.items()
            ]
        )
        return ProviderResult(payload=result.model_dump_json())

    def close(self):
        pass


class OpenAIProvider:
    name = "openai"

    def __init__(self, settings: LanguageSettings, prompt: ExtractionPrompt, client=None):
        self.model, self.timeout_seconds = settings.model, settings.timeout_seconds
        self.settings, self.prompt = settings, prompt
        self.prompt_version, self.prompt_sha256 = prompt.version, prompt.sha256
        # Fix the intended host; ambient OPENAI_BASE_URL must not redirect health text or keys.
        self.client = client or (
            OpenAI(
                api_key=settings.api_key,
                base_url="https://api.openai.com/v1",
                timeout=settings.timeout_seconds,
                max_retries=0,
            )
            if settings.api_key
            else None
        )

    def extract(self, context: ExtractionContext) -> ProviderResult:
        if self.client is None:
            return ProviderResult(reason_code="PROVIDER_NOT_CONFIGURED")
        try:
            response = self.client.responses.create(
                model=self.model,
                input=self.prompt.messages(context),
                text={
                    "format": {
                        "type": "json_schema",
                        "name": "profile_extraction",
                        "strict": True,
                        "schema": self.prompt.schema,
                    }
                },
                max_output_tokens=self.settings.max_output_tokens,
                store=False,
                # Focused extraction does not need an extended reasoning step.
                **({"reasoning": {"effort": "none"}} if self.model == "gpt-6-luna" else {}),
            )
        except APITimeoutError:
            return ProviderResult(reason_code="PROVIDER_TIMEOUT")
        except APIConnectionError:
            return ProviderResult(reason_code="PROVIDER_CONNECTION_ERROR")
        except APIStatusError as error:
            code = {
                401: "PROVIDER_AUTH_ERROR",
                403: "PROVIDER_AUTH_ERROR",
                429: "PROVIDER_RATE_LIMITED",
            }.get(error.status_code, "PROVIDER_HTTP_ERROR")
            # Do not persist or expose remote exception bodies or authorization headers.
            return ProviderResult(reason_code=code)
        usage = response.usage
        metadata = {
            "model": response.model,
            "response_id": response.id,
            "input_tokens": usage.input_tokens if usage else None,
            "output_tokens": usage.output_tokens if usage else None,
            "total_tokens": usage.total_tokens if usage else None,
        }
        if any(
            content.type == "refusal"
            for item in response.output
            if item.type == "message"
            for content in item.content
        ):
            return ProviderResult(reason_code="PROVIDER_REFUSAL", **metadata)
        if response.status != "completed":
            return ProviderResult(reason_code="PROVIDER_INCOMPLETE", **metadata)
        return ProviderResult(payload=response.output_text, **metadata)

    def close(self):
        if self.client:
            self.client.close()


def build_provider(settings, bundle, prompt):
    return MockProvider(bundle) if settings.provider == "mock" else OpenAIProvider(settings, prompt)
