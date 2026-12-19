from abc import ABC, abstractmethod
import time
from typing import Any, Callable, Optional, TypeVar

from google import genai
from google.genai import _interactions_errors as interactions_errors
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, ValidationError

from app.config import settings


T = TypeVar("T", bound=BaseModel)


class LLMError(Exception):
    """Base error for LLM provider failures."""


class LLMConfigurationError(LLMError):
    """Raised when the LLM provider is missing required configuration."""


class LLMQuotaError(LLMError):
    """Raised when the LLM provider reports rate-limit or quota exhaustion."""


class LLMProviderError(LLMError):
    """Raised when the LLM provider fails due to API, network, or generation errors."""


class LLMValidationError(LLMError):
    """Raised when LLM output is missing or does not match the expected JSON schema."""


def _redact_secret(message: str, secret: Optional[str]) -> str:
    """Remove accidental occurrences of an API key from error strings."""
    if secret and secret in message:
        return message.replace(secret, "[REDACTED]")
    return message


class LLMProvider(ABC):
    """Provider abstraction for generating structured grounded answers."""

    @property
    @abstractmethod
    def model_id(self) -> str:
        """Exact identifier of the generation model."""

    @abstractmethod
    def generate_structured(
        self,
        system_instruction: str,
        user_input: str,
        response_model: type[T],
        max_output_tokens: Optional[int] = None,
    ) -> T:
        """Generate and validate a response matching response_model."""


class GeminiLLMProvider(LLMProvider):
    """Gemini API generation provider using the official google-genai Interactions API."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_id: Optional[str] = None,
        max_retries: Optional[int] = None,
        timeout_seconds: Optional[float] = None,
        max_output_tokens: Optional[int] = None,
        temperature: Optional[float] = None,
        client: Any = None,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self._api_key = settings.GEMINI_API_KEY if api_key is None else api_key
        self._model_id = settings.LLM_MODEL if model_id is None else model_id
        self._max_retries = settings.LLM_MAX_RETRIES if max_retries is None else max_retries
        self._timeout_seconds = (
            settings.LLM_TIMEOUT_SECONDS if timeout_seconds is None else timeout_seconds
        )
        self._max_output_tokens = (
            settings.LLM_MAX_OUTPUT_TOKENS
            if max_output_tokens is None
            else max_output_tokens
        )
        self._temperature = settings.LLM_TEMPERATURE if temperature is None else temperature
        self._client = client
        self._sleep_fn = sleep_fn

        if not self._model_id or not self._model_id.strip():
            raise LLMConfigurationError("LLM_MODEL must not be empty.")
        if self._max_retries < 0:
            raise LLMConfigurationError("LLM_MAX_RETRIES must be non-negative.")
        if self._timeout_seconds <= 0:
            raise LLMConfigurationError("LLM_TIMEOUT_SECONDS must be greater than zero.")
        if self._max_output_tokens < 1:
            raise LLMConfigurationError("LLM_MAX_OUTPUT_TOKENS must be at least 1.")
        if not (0.0 <= self._temperature <= 2.0):
            raise LLMConfigurationError("LLM_TEMPERATURE must be between 0.0 and 2.0.")

    @property
    def model_id(self) -> str:
        return self._model_id

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client

        if not self._api_key or not self._api_key.strip():
            raise LLMConfigurationError(
                "GEMINI_API_KEY is not configured. Set it in backend/.env or environment variables."
            )

        timeout_ms = max(1000, int(self._timeout_seconds * 1000))
        self._client = genai.Client(
            api_key=self._api_key,
            http_options=types.HttpOptions(timeout=timeout_ms),
        )
        return self._client

    @staticmethod
    def _is_quota_error(exc: Exception) -> bool:
        if isinstance(exc, interactions_errors.RateLimitError):
            return True
        code = getattr(exc, "code", None)
        status_code = getattr(exc, "status_code", None)
        status = str(getattr(exc, "status", "") or "").upper()
        return code == 429 or status_code == 429 or status == "RESOURCE_EXHAUSTED"

    @staticmethod
    def _is_retryable_server_error(exc: Exception) -> bool:
        code = getattr(exc, "code", None)
        status_code = getattr(exc, "status_code", None)
        return (
            isinstance(code, int) and 500 <= code < 600
        ) or (
            isinstance(status_code, int) and 500 <= status_code < 600
        )

    def generate_structured(
        self,
        system_instruction: str,
        user_input: str,
        response_model: type[T],
        max_output_tokens: Optional[int] = None,
    ) -> T:
        if not user_input or not user_input.strip():
            raise ValueError("user_input must not be empty.")

        effective_max_tokens = (
            self._max_output_tokens if max_output_tokens is None else max_output_tokens
        )
        if effective_max_tokens < 1:
            raise LLMConfigurationError("max_output_tokens must be at least 1.")

        client = self._get_client()
        response_format = {
            "type": "text",
            "mime_type": "application/json",
            "schema": response_model.model_json_schema(),
        }
        generation_config = {
            "max_output_tokens": effective_max_tokens,
            "temperature": self._temperature,
        }

        interaction = None
        for attempt in range(self._max_retries + 1):
            try:
                # store=False opts out of persistent interaction storage for follow-ups;
                # it does not guarantee zero data retention or free-tier policy exemptions.
                interaction = client.interactions.create(
                    model=self._model_id,
                    system_instruction=system_instruction,
                    input=user_input,
                    store=False,
                    response_format=response_format,
                    generation_config=generation_config,
                    timeout=self._timeout_seconds,
                )
                break
            except (genai_errors.APIError, interactions_errors.APIError) as exc:
                is_quota = self._is_quota_error(exc)
                is_server = self._is_retryable_server_error(exc)
                if (is_quota or is_server) and attempt < self._max_retries:
                    self._sleep_fn(float(2**attempt))
                    continue

                safe_msg = _redact_secret(str(exc), self._api_key)
                if is_quota:
                    raise LLMQuotaError(
                        f"Gemini generation quota or rate limit exceeded: {safe_msg}"
                    ) from None
                raise LLMProviderError(
                    f"Gemini generation API error: {safe_msg}"
                ) from None
            except Exception as exc:
                safe_msg = _redact_secret(str(exc), self._api_key)
                raise LLMProviderError(
                    f"Gemini generation request failed: {safe_msg}"
                ) from None

        if interaction is None:
            raise LLMProviderError("Gemini generation returned no response.")

        status = str(getattr(interaction, "status", "") or "").lower()
        if status in {"failed", "cancelled"}:
            errors = getattr(interaction, "errors", None)
            safe_err = _redact_secret(str(errors or status), self._api_key)
            raise LLMProviderError(f"Gemini interaction {status}: {safe_err}")

        output_text = getattr(interaction, "output_text", None)
        if not isinstance(output_text, str) or not output_text.strip():
            raise LLMValidationError(
                "Gemini generation response did not contain output text."
            )

        try:
            return response_model.model_validate_json(output_text)
        except ValidationError as exc:
            safe_err = _redact_secret(str(exc), self._api_key)
            raise LLMValidationError(
                f"Gemini output failed schema validation: {safe_err}"
            ) from None
