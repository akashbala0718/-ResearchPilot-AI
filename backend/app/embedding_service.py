from abc import ABC, abstractmethod
from collections.abc import Sequence
import math
import time
from typing import Any, Callable, Optional

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
import numpy as np

from app.config import settings


DEFAULT_TASK_DOCUMENT = "RETRIEVAL_DOCUMENT"
DEFAULT_TASK_QUERY = "RETRIEVAL_QUERY"


class EmbeddingError(Exception):
    """Base error for embedding provider failures."""


class EmbeddingConfigurationError(EmbeddingError):
    """Raised when the embedding provider is missing required configuration."""


class EmbeddingQuotaError(EmbeddingError):
    """Raised when the embedding provider reports rate-limit or quota exhaustion."""


class EmbeddingProviderError(EmbeddingError):
    """Raised when the embedding provider fails due to API or network errors."""


class EmbeddingValidationError(EmbeddingError):
    """Raised when returned embeddings fail dimension or numeric integrity checks."""


def _redact_secret(message: str, secret: Optional[str]) -> str:
    """Remove accidental occurrences of an API key from error strings."""
    if secret and secret in message:
        return message.replace(secret, "[REDACTED]")
    return message


def validate_and_normalize_vector(
    values: Sequence[float] | None,
    expected_dim: int,
    normalize: bool = True,
) -> list[float]:
    """Validate embedding length and finiteness, optionally L2-normalizing it."""
    if values is None:
        raise EmbeddingValidationError("Embedding vector is missing.")

    try:
        if any(
            isinstance(item, bool) or not isinstance(item, (int, float, np.integer, np.floating))
            for item in values
        ):
            raise EmbeddingValidationError(
                "Embedding vector must contain only numeric values."
            )
        vector = np.asarray(values, dtype=np.float64)
    except EmbeddingValidationError:
        raise
    except (TypeError, ValueError):
        raise EmbeddingValidationError(
            "Embedding vector must contain only numeric values."
        ) from None

    if vector.ndim != 1:
        raise EmbeddingValidationError(
            f"Expected a 1D embedding vector, got shape {vector.shape}."
        )
    if vector.shape[0] != expected_dim:
        raise EmbeddingValidationError(
            f"Embedding dimension mismatch: expected {expected_dim}, got {vector.shape[0]}."
        )
    if not np.all(np.isfinite(vector)):
        raise EmbeddingValidationError(
            "Embedding vector contains NaN or infinite values."
        )

    if normalize:
        norm = float(np.linalg.norm(vector))
        if norm == 0.0 or not math.isfinite(norm):
            raise EmbeddingValidationError(
                "Embedding vector has zero norm and cannot be normalized."
            )
        vector = vector / norm

    with np.errstate(over="ignore"):
        vector_f32 = vector.astype(np.float32)
    if not np.all(np.isfinite(vector_f32)):
        raise EmbeddingValidationError(
            "Embedding vector contains values that overflow float32."
        )
    if normalize and float(np.linalg.norm(vector_f32.astype(np.float64))) == 0.0:
        raise EmbeddingValidationError(
            "Normalized embedding vector underflowed to zero in float32."
        )

    return vector_f32.tolist()


class EmbeddingProvider(ABC):
    """Provider abstraction for generating document and query embeddings."""

    @property
    @abstractmethod
    def model_id(self) -> str:
        """Exact identifier of the embedding model."""

    @property
    @abstractmethod
    def dimensions(self) -> int:
        """Expected embedding vector length."""

    @abstractmethod
    def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        """Embed a sequence of document texts in order."""

    @abstractmethod
    def embed_query(self, text: str) -> list[float]:
        """Embed a single natural-language search query."""


class GeminiEmbeddingProvider(EmbeddingProvider):
    """Gemini API embedding provider backed by the official google-genai SDK."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_id: Optional[str] = None,
        dimensions: Optional[int] = None,
        batch_size: Optional[int] = None,
        max_retries: Optional[int] = None,
        timeout_seconds: Optional[float] = None,
        normalize: Optional[bool] = None,
        client: Any = None,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self._api_key = settings.GEMINI_API_KEY if api_key is None else api_key
        self._model_id = settings.EMBEDDING_MODEL if model_id is None else model_id
        self._dimensions = (
            settings.EMBEDDING_DIMENSIONS if dimensions is None else dimensions
        )
        self._batch_size = (
            settings.EMBEDDING_BATCH_SIZE if batch_size is None else batch_size
        )
        self._max_retries = (
            settings.EMBEDDING_MAX_RETRIES if max_retries is None else max_retries
        )
        self._timeout_seconds = (
            settings.EMBEDDING_TIMEOUT_SECONDS
            if timeout_seconds is None
            else timeout_seconds
        )
        self._normalize = settings.EMBEDDING_NORMALIZE if normalize is None else normalize
        self._client = client
        self._sleep_fn = sleep_fn

        if not self._model_id or not self._model_id.strip():
            raise EmbeddingConfigurationError("EMBEDDING_MODEL must not be empty.")
        if not (128 <= self._dimensions <= 3072):
            raise EmbeddingConfigurationError(
                "EMBEDDING_DIMENSIONS must be between 128 and 3072."
            )
        if self._batch_size < 1:
            raise EmbeddingConfigurationError("EMBEDDING_BATCH_SIZE must be at least 1.")
        if self._max_retries < 0:
            raise EmbeddingConfigurationError("EMBEDDING_MAX_RETRIES must be non-negative.")
        if self._timeout_seconds <= 0:
            raise EmbeddingConfigurationError(
                "EMBEDDING_TIMEOUT_SECONDS must be greater than zero."
            )

    @property
    def model_id(self) -> str:
        return self._model_id

    @property
    def dimensions(self) -> int:
        return self._dimensions

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client

        if not self._api_key or not self._api_key.strip():
            raise EmbeddingConfigurationError(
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
        code = getattr(exc, "code", None)
        status = str(getattr(exc, "status", "") or "").upper()
        return code == 429 or status == "RESOURCE_EXHAUSTED"

    @staticmethod
    def _is_retryable_server_error(exc: Exception) -> bool:
        code = getattr(exc, "code", None)
        return isinstance(code, int) and 500 <= code < 600

    def _embed_batch(self, texts: list[str], task_type: str) -> list[list[float]]:
        client = self._get_client()
        config = types.EmbedContentConfig(
            task_type=task_type,
            output_dimensionality=self._dimensions,
        )

        last_error: Optional[Exception] = None
        for attempt in range(self._max_retries + 1):
            try:
                response = client.models.embed_content(
                    model=self._model_id,
                    contents=texts,
                    config=config,
                )
                break
            except genai_errors.APIError as exc:
                last_error = exc
                is_quota = self._is_quota_error(exc)
                is_server = self._is_retryable_server_error(exc)
                if (is_quota or is_server) and attempt < self._max_retries:
                    self._sleep_fn(float(2**attempt))
                    continue

                safe_msg = _redact_secret(str(exc), self._api_key)
                if is_quota:
                    raise EmbeddingQuotaError(
                        f"Gemini embedding quota or rate limit exceeded: {safe_msg}"
                    ) from None
                raise EmbeddingProviderError(
                    f"Gemini embedding API error: {safe_msg}"
                ) from None
            except Exception as exc:
                last_error = exc
                safe_msg = _redact_secret(str(exc), self._api_key)
                raise EmbeddingProviderError(
                    f"Gemini embedding request failed: {safe_msg}"
                ) from None
        else:
            safe_msg = _redact_secret(str(last_error or "Unknown error"), self._api_key)
            raise EmbeddingProviderError(
                f"Gemini embedding request failed after retries: {safe_msg}"
            ) from None

        embeddings = getattr(response, "embeddings", None)
        if embeddings is None:
            raise EmbeddingValidationError(
                "Gemini embedding response did not contain embeddings."
            )
        if len(embeddings) != len(texts):
            raise EmbeddingValidationError(
                f"Expected {len(texts)} embeddings from provider, got {len(embeddings)}."
            )

        validated: list[list[float]] = []
        for item in embeddings:
            values = getattr(item, "values", None)
            validated.append(
                validate_and_normalize_vector(
                    values=values,
                    expected_dim=self._dimensions,
                    normalize=self._normalize,
                )
            )
        return validated

    def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []

        cleaned_texts: list[str] = []
        for index, text in enumerate(texts):
            if not isinstance(text, str) or not text.strip():
                raise ValueError(f"Document text at index {index} must not be empty.")
            cleaned_texts.append(text.strip())

        all_vectors: list[list[float]] = []
        for start in range(0, len(cleaned_texts), self._batch_size):
            batch = cleaned_texts[start : start + self._batch_size]
            all_vectors.extend(
                self._embed_batch(batch, task_type=DEFAULT_TASK_DOCUMENT)
            )
        return all_vectors

    def embed_query(self, text: str) -> list[float]:
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Query text must not be empty or whitespace only.")

        vectors = self._embed_batch([text.strip()], task_type=DEFAULT_TASK_QUERY)
        return vectors[0]
