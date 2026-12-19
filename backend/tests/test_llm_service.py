import json
from types import SimpleNamespace

from google.genai import _interactions_errors as interactions_errors
from google.genai import errors as genai_errors
import httpx
import pytest

from app.llm_service import (
    GeminiLLMProvider,
    LLMConfigurationError,
    LLMProviderError,
    LLMQuotaError,
    LLMValidationError,
)
from app.schemas import LLMGroundedAnswer


class _FakeInteractions:
    def __init__(self, handler):
        self._handler = handler
        self.calls: list[dict] = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        return self._handler(**kwargs)


class _FakeClient:
    def __init__(self, handler):
        self.interactions = _FakeInteractions(handler)


def _valid_payload() -> str:
    return json.dumps(
        {
            "status": "answered",
            "answer": "RAG reduces hallucinations by grounding answers in retrieved chunks.",
            "uncertainty_note": None,
            "cited_chunk_ids": ["W1_page_1_chunk_1"],
            "supporting_quotes": [
                {
                    "chunk_id": "W1_page_1_chunk_1",
                    "quote": "RAG reduces hallucinations",
                }
            ],
        }
    )


def test_provider_configuration_validation():
    with pytest.raises(LLMConfigurationError):
        GeminiLLMProvider(api_key="test", model_id="   ")
    with pytest.raises(LLMConfigurationError):
        GeminiLLMProvider(api_key="test", max_retries=-1)
    with pytest.raises(LLMConfigurationError):
        GeminiLLMProvider(api_key="test", timeout_seconds=0)
    with pytest.raises(LLMConfigurationError):
        GeminiLLMProvider(api_key="test", max_output_tokens=0)
    with pytest.raises(LLMConfigurationError):
        GeminiLLMProvider(api_key="test", temperature=2.5)


def test_missing_api_key_raises_configuration_error():
    provider = GeminiLLMProvider(api_key="", model_id="gemini-4-hydrogen")
    with pytest.raises(LLMConfigurationError, match="GEMINI_API_KEY"):
        provider.generate_structured("sys", "user", LLMGroundedAnswer)


def test_generate_structured_passes_expected_interactions_params():
    fake_client = _FakeClient(
        lambda **kwargs: SimpleNamespace(
            status="completed",
            output_text=_valid_payload(),
            errors=None,
        )
    )
    provider = GeminiLLMProvider(
        api_key="fake",
        model_id="gemini-4-hydrogen",
        max_output_tokens=512,
        temperature=0.1,
        timeout_seconds=30.0,
        client=fake_client,
    )

    result = provider.generate_structured(
        system_instruction="Be grounded.",
        user_input="Question and evidence",
        response_model=LLMGroundedAnswer,
    )

    assert result.status == "answered"
    assert result.cited_chunk_ids == ["W1_page_1_chunk_1"]
    assert len(fake_client.interactions.calls) == 1
    call = fake_client.interactions.calls[0]
    assert call["model"] == "gemini-4-hydrogen"
    assert call["system_instruction"] == "Be grounded."
    assert call["input"] == "Question and evidence"
    assert call["store"] is False
    assert call["timeout"] == 30.0
    assert call["response_format"]["type"] == "text"
    assert call["response_format"]["mime_type"] == "application/json"
    assert call["response_format"]["schema"] == LLMGroundedAnswer.model_json_schema()
    assert call["generation_config"]["max_output_tokens"] == 512
    assert call["generation_config"]["temperature"] == 0.1


@pytest.mark.parametrize(
    "output_text",
    [None, "", "   ", "not valid json", '{"status": "invalid_status", "answer": "x"}'],
)
def test_generate_structured_rejects_empty_or_invalid_output(output_text):
    fake_client = _FakeClient(
        lambda **kwargs: SimpleNamespace(
            status="completed",
            output_text=output_text,
            errors=None,
        )
    )
    provider = GeminiLLMProvider(api_key="fake", client=fake_client)
    with pytest.raises(LLMValidationError):
        provider.generate_structured("sys", "user", LLMGroundedAnswer)


def test_failed_interaction_status_raises_provider_error_redacted():
    secret = "SECRET_LLM_KEY_123"
    fake_client = _FakeClient(
        lambda **kwargs: SimpleNamespace(
            status="failed",
            output_text=None,
            errors=[f"Failure near {secret}"],
        )
    )
    provider = GeminiLLMProvider(api_key=secret, client=fake_client)
    with pytest.raises(LLMProviderError) as exc_info:
        provider.generate_structured("sys", "user", LLMGroundedAnswer)
    assert secret not in str(exc_info.value)
    assert "[REDACTED]" in str(exc_info.value)


def test_quota_error_retries_then_raises_redacted():
    secret = "SECRET_QUOTA_KEY_456"
    sleeps: list[float] = []

    def handler(**kwargs):
        raise genai_errors.ClientError(
            429,
            {"error": {"status": "RESOURCE_EXHAUSTED", "message": f"Rate limit for {secret}"}},
        )

    fake_client = _FakeClient(handler)
    provider = GeminiLLMProvider(
        api_key=secret,
        max_retries=2,
        client=fake_client,
        sleep_fn=sleeps.append,
    )
    with pytest.raises(LLMQuotaError) as exc_info:
        provider.generate_structured("sys", "user", LLMGroundedAnswer)

    assert len(fake_client.interactions.calls) == 3
    assert sleeps == [1.0, 2.0]
    assert secret not in str(exc_info.value)
    assert "[REDACTED]" in str(exc_info.value)


@pytest.mark.parametrize("code,status", [(400, "INVALID_ARGUMENT"), (403, "PERMISSION_DENIED")])
def test_non_429_error_mentioning_quota_is_not_retried_as_quota(code, status):
    def handler(**kwargs):
        raise genai_errors.ClientError(
            code,
            {"error": {"status": status, "message": "Quota setting invalid"}},
        )

    fake_client = _FakeClient(handler)
    provider = GeminiLLMProvider(api_key="fake", max_retries=2, client=fake_client)
    with pytest.raises(LLMProviderError):
        provider.generate_structured("sys", "user", LLMGroundedAnswer)
    assert len(fake_client.interactions.calls) == 1


def test_server_error_retries_and_recovers():
    attempts = {"count": 0}
    sleeps: list[float] = []

    def handler(**kwargs):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise genai_errors.ServerError(
                503, {"error": {"status": "UNAVAILABLE", "message": "Temporary"}}
            )
        return SimpleNamespace(status="completed", output_text=_valid_payload(), errors=None)

    fake_client = _FakeClient(handler)
    provider = GeminiLLMProvider(
        api_key="fake",
        max_retries=1,
        client=fake_client,
        sleep_fn=sleeps.append,
    )
    result = provider.generate_structured("sys", "user", LLMGroundedAnswer)
    assert result.status == "answered"
    assert attempts["count"] == 2
    assert sleeps == [1.0]


def test_interactions_rate_limit_error_retries_and_redacts():
    secret = "INTERACTIONS_SECRET_789"
    sleeps: list[float] = []
    req = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1/interactions")
    resp = httpx.Response(429, request=req)

    def handler(**kwargs):
        raise interactions_errors.RateLimitError(
            f"Rate limited for {secret}", response=resp, body={"error": "rate_limit"}
        )

    fake_client = _FakeClient(handler)
    provider = GeminiLLMProvider(
        api_key=secret,
        max_retries=1,
        client=fake_client,
        sleep_fn=sleeps.append,
    )
    with pytest.raises(LLMQuotaError) as exc_info:
        provider.generate_structured("sys", "user", LLMGroundedAnswer)

    assert len(fake_client.interactions.calls) == 2
    assert sleeps == [1.0]
    assert secret not in str(exc_info.value)
    assert "[REDACTED]" in str(exc_info.value)


def test_interactions_bad_request_mentioning_quota_is_not_retried_as_quota():
    req = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1/interactions")
    resp = httpx.Response(400, request=req)

    def handler(**kwargs):
        raise interactions_errors.BadRequestError(
            "Invalid quota configuration field", response=resp, body={}
        )

    fake_client = _FakeClient(handler)
    provider = GeminiLLMProvider(api_key="fake", max_retries=2, client=fake_client)
    with pytest.raises(LLMProviderError):
        provider.generate_structured("sys", "user", LLMGroundedAnswer)
    assert len(fake_client.interactions.calls) == 1


def test_interactions_server_error_retries_and_recovers():
    attempts = {"count": 0}
    sleeps: list[float] = []
    req = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1/interactions")
    resp = httpx.Response(503, request=req)

    def handler(**kwargs):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise interactions_errors.InternalServerError(
                "Temporary error", response=resp, body={}
            )
        return SimpleNamespace(status="completed", output_text=_valid_payload(), errors=None)

    fake_client = _FakeClient(handler)
    provider = GeminiLLMProvider(
        api_key="fake",
        max_retries=1,
        client=fake_client,
        sleep_fn=sleeps.append,
    )
    result = provider.generate_structured("sys", "user", LLMGroundedAnswer)
    assert result.status == "answered"
    assert attempts["count"] == 2
    assert sleeps == [1.0]
