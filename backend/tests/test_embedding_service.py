import math
from types import SimpleNamespace

from google.genai import errors as genai_errors
import numpy as np
import pytest

from app.embedding_service import (
    EmbeddingConfigurationError,
    EmbeddingProviderError,
    EmbeddingQuotaError,
    EmbeddingValidationError,
    GeminiEmbeddingProvider,
    validate_and_normalize_vector,
)


def _make_response(vectors: list[list[float]]):
    return SimpleNamespace(
        embeddings=[SimpleNamespace(values=vec) for vec in vectors]
    )


class _FakeModels:
    def __init__(self, handler):
        self._handler = handler
        self.calls: list[dict] = []

    def embed_content(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        return self._handler(model, contents, config)


class _FakeClient:
    def __init__(self, handler):
        self.models = _FakeModels(handler)


def _basis_vec(dim: int, index: int, scale: float = 2.0) -> list[float]:
    vec = [0.0] * dim
    vec[index % dim] = scale
    return vec


def test_validate_and_normalize_vector_success():
    vec = validate_and_normalize_vector([3.0, 4.0], expected_dim=2, normalize=True)
    assert len(vec) == 2
    assert math.isclose(np.linalg.norm(vec), 1.0, rel_tol=1e-5)
    assert math.isclose(vec[0], 0.6, rel_tol=1e-5)
    assert math.isclose(vec[1], 0.8, rel_tol=1e-5)


@pytest.mark.parametrize(
    "values,expected_dim",
    [
        (None, 4),
        ([1.0, 2.0], 4),
        ([1.0, float("nan"), 0.0, 0.0], 4),
        ([1.0, float("inf"), 0.0, 0.0], 4),
        ([0.0, 0.0, 0.0, 0.0], 4),
    ],
)
def test_validate_and_normalize_vector_rejects_invalid(values, expected_dim):
    with pytest.raises(EmbeddingValidationError):
        validate_and_normalize_vector(values, expected_dim=expected_dim, normalize=True)


def test_provider_configuration_validation():
    with pytest.raises(EmbeddingConfigurationError):
        GeminiEmbeddingProvider(api_key="test", dimensions=64)
    with pytest.raises(EmbeddingConfigurationError):
        GeminiEmbeddingProvider(api_key="test", batch_size=0)
    with pytest.raises(EmbeddingConfigurationError):
        GeminiEmbeddingProvider(api_key="test", model_id="   ")


def test_missing_api_key_raises_without_leaking():
    provider = GeminiEmbeddingProvider(api_key="", dimensions=128)
    with pytest.raises(EmbeddingConfigurationError, match="GEMINI_API_KEY"):
        provider.embed_query("test query")


def test_embed_documents_batches_and_normalizes():
    dim = 128
    fake_client = _FakeClient(
        lambda model, contents, config: _make_response(
            [_basis_vec(dim, idx, scale=3.0) for idx in range(len(contents))]
        )
    )
    provider = GeminiEmbeddingProvider(
        api_key="fake-key-do-not-leak",
        model_id="gemini-embedding-001",
        dimensions=dim,
        batch_size=2,
        normalize=True,
        client=fake_client,
    )

    texts = ["chunk one", "chunk two", "chunk three", "chunk four", "chunk five"]
    vectors = provider.embed_documents(texts)

    assert len(vectors) == 5
    assert [len(c["contents"]) for c in fake_client.models.calls] == [2, 2, 1]
    for call in fake_client.models.calls:
        assert call["model"] == "gemini-embedding-001"
        assert call["config"].task_type == "RETRIEVAL_DOCUMENT"
        assert call["config"].output_dimensionality == dim
    for vec in vectors:
        assert len(vec) == dim
        assert all(math.isfinite(x) for x in vec)
        assert math.isclose(np.linalg.norm(vec), 1.0, rel_tol=1e-5)


def test_embed_documents_empty_input_makes_no_api_call():
    fake_client = _FakeClient(lambda *_: _make_response([]))
    provider = GeminiEmbeddingProvider(api_key="fake", dimensions=128, client=fake_client)
    assert provider.embed_documents([]) == []
    assert fake_client.models.calls == []


def test_embed_query_and_documents_reject_whitespace():
    fake_client = _FakeClient(lambda *_: _make_response([]))
    provider = GeminiEmbeddingProvider(api_key="fake", dimensions=128, client=fake_client)
    with pytest.raises(ValueError):
        provider.embed_query("   ")
    with pytest.raises(ValueError):
        provider.embed_documents(["valid", "   "])


def test_embed_query_uses_same_model_and_query_task_type():
    dim = 768
    fake_client = _FakeClient(
        lambda model, contents, config: _make_response([_basis_vec(dim, 7, scale=5.0)])
    )
    provider = GeminiEmbeddingProvider(
        api_key="fake",
        model_id="gemini-embedding-001",
        dimensions=dim,
        client=fake_client,
    )

    vec = provider.embed_query("What is retrieval augmented generation?")
    assert len(vec) == dim
    assert math.isclose(np.linalg.norm(vec), 1.0, rel_tol=1e-5)
    assert len(fake_client.models.calls) == 1
    call = fake_client.models.calls[0]
    assert call["model"] == "gemini-embedding-001"
    assert call["config"].task_type == "RETRIEVAL_QUERY"
    assert call["config"].output_dimensionality == dim


def test_quota_error_retries_then_raises_redacted():
    secret = "SUPER_SECRET_TEST_KEY_12345"
    sleeps: list[float] = []

    def handler(model, contents, config):
        raise genai_errors.ClientError(
            429,
            {"error": {"status": "RESOURCE_EXHAUSTED", "message": f"Quota hit for {secret}"}},
        )

    fake_client = _FakeClient(handler)
    provider = GeminiEmbeddingProvider(
        api_key=secret,
        dimensions=128,
        max_retries=2,
        client=fake_client,
        sleep_fn=sleeps.append,
    )

    with pytest.raises(EmbeddingQuotaError) as exc_info:
        provider.embed_query("quota test")

    assert len(fake_client.models.calls) == 3
    assert sleeps == [1.0, 2.0]
    assert secret not in str(exc_info.value)
    assert "[REDACTED]" in str(exc_info.value)


def test_server_error_retries_and_succeeds():
    dim = 128
    attempts = {"count": 0}
    sleeps: list[float] = []

    def handler(model, contents, config):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise genai_errors.ServerError(
                503, {"error": {"status": "UNAVAILABLE", "message": "Temporary outage"}}
            )
        return _make_response([_basis_vec(dim, 0)])

    fake_client = _FakeClient(handler)
    provider = GeminiEmbeddingProvider(
        api_key="fake",
        dimensions=dim,
        max_retries=1,
        client=fake_client,
        sleep_fn=sleeps.append,
    )

    vec = provider.embed_query("retry test")
    assert len(vec) == dim
    assert attempts["count"] == 2
    assert sleeps == [1.0]


def test_generic_provider_error_redacts_secret():
    secret = "ANOTHER_SECRET_KEY_999"

    def handler(model, contents, config):
        raise RuntimeError(f"Network reset with key={secret}")

    fake_client = _FakeClient(handler)
    provider = GeminiEmbeddingProvider(
        api_key=secret,
        dimensions=128,
        max_retries=1,
        client=fake_client,
    )

    with pytest.raises(EmbeddingProviderError) as exc_info:
        provider.embed_query("boom")

    assert secret not in str(exc_info.value)
    assert "[REDACTED]" in str(exc_info.value)


def test_wrong_embedding_count_raises_validation_error():
    dim = 128
    fake_client = _FakeClient(
        lambda model, contents, config: _make_response([_basis_vec(dim, 0)])
    )
    provider = GeminiEmbeddingProvider(
        api_key="fake",
        dimensions=dim,
        client=fake_client,
    )

    with pytest.raises(EmbeddingValidationError, match="Expected 2"):
        provider.embed_documents(["one", "two"])


def test_validate_and_normalize_vector_rejects_float32_overflow():
    with pytest.raises(EmbeddingValidationError, match="float32"):
        validate_and_normalize_vector([1e300, 1.0], expected_dim=2, normalize=False)


@pytest.mark.parametrize(
    "bad_values",
    [
        ["not-a-number", "0.5"],
        [1.0, None],
        [True, False],
    ],
)
def test_validate_and_normalize_vector_rejects_non_numeric(bad_values):
    with pytest.raises(EmbeddingValidationError, match="numeric"):
        validate_and_normalize_vector(bad_values, expected_dim=2, normalize=True)


@pytest.mark.parametrize("status_code,status_text", [(400, "INVALID_ARGUMENT"), (403, "PERMISSION_DENIED")])
def test_non_429_error_mentioning_quota_is_not_classified_as_quota_error(status_code, status_text):
    def handler(model, contents, config):
        raise genai_errors.ClientError(
            status_code,
            {"error": {"status": status_text, "message": "Project quota config issue"}},
        )

    fake_client = _FakeClient(handler)
    provider = GeminiEmbeddingProvider(
        api_key="fake",
        dimensions=128,
        max_retries=2,
        client=fake_client,
    )

    with pytest.raises(EmbeddingProviderError):
        provider.embed_query("test")

    assert len(fake_client.models.calls) == 1
