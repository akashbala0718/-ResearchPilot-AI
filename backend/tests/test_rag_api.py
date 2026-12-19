from collections.abc import Sequence
import math

from fastapi.testclient import TestClient
import pytest

from app import main as app_main
from app.embedding_service import (
    EmbeddingConfigurationError,
    EmbeddingProvider,
    EmbeddingProviderError,
    EmbeddingQuotaError,
)
from app.llm_service import (
    LLMConfigurationError,
    LLMProvider,
    LLMProviderError,
    LLMQuotaError,
    LLMValidationError,
)
from app.main import app, get_rag_service
from app.rag_service import RAGService
from app.retrieval_service import RetrievalService
from app.schemas import LLMGroundedAnswer, LLMSupportingQuote
from app.vector_store import IndexMismatchError, SQLiteVectorStore, VectorStoreError


class _FakeEmbeddingProvider(EmbeddingProvider):
    @property
    def model_id(self) -> str:
        return "gemini-embedding-001"

    @property
    def dimensions(self) -> int:
        return 4

    def _encode(self, text: str) -> list[float]:
        lowered = text.lower()
        vec = [
            float(sum(w in lowered for w in ("rag", "retrieval", "grounding", "hallucination"))),
            float(sum(w in lowered for w in ("vector", "cosine", "index"))),
            float(sum(w in lowered for w in ("plant", "photosynthesis"))),
            0.05,
        ]
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._encode(text) for text in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


class _FakeLLMProvider(LLMProvider):
    def __init__(self, response: LLMGroundedAnswer) -> None:
        self._response = response

    @property
    def model_id(self) -> str:
        return "gemini-4-hydrogen"

    def generate_structured(self, system_instruction, user_input, response_model):
        return self._response


@pytest.fixture
def rag_service(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "api_rag.db")
    retrieval = RetrievalService(embedding_provider=_FakeEmbeddingProvider(), vector_store=store)
    retrieval.reindex_paper(
        paper={
            "id": "W1",
            "title": "API RAG Paper",
            "doi": "https://doi.org/10.1000/api-rag",
            "landing_page_url": "https://example.org/w1",
            "pdf_url": "https://example.org/w1.pdf",
            "publication_year": 2025,
            "authors": ["Ada Lovelace"],
        },
        chunks=[
            {
                "chunk_id": "W1_page_3_chunk_1",
                "paper_id": "W1",
                "page_number": 3,
                "chunk_index": 1,
                "word_count": 9,
                "text": "RAG retrieval grounding reduces hallucination in synthesized research answers.",
            }
        ],
    )
    llm = _FakeLLMProvider(
        LLMGroundedAnswer(
            status="answered",
            answer="RAG retrieval grounding reduces hallucination.",
            cited_chunk_ids=["W1_page_3_chunk_1"],
            supporting_quotes=[
                LLMSupportingQuote(
                    chunk_id="W1_page_3_chunk_1",
                    quote="RAG retrieval grounding reduces hallucination",
                )
            ],
        )
    )
    return RAGService(retrieval_service=retrieval, llm_provider=llm, min_relevance_score=0.55)


def test_post_research_ask_success(rag_service):
    app.dependency_overrides[get_rag_service] = lambda: rag_service
    try:
        client = TestClient(app)
        resp = client.post(
            "/research/ask",
            json={"question": "How does RAG grounding affect hallucination?", "top_k": 3},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "answered"
        assert body["llm_model"] == "gemini-4-hydrogen"
        assert body["embedding_model"] == "gemini-embedding-001"
        assert body["retrieved_count"] == 1
        assert len(body["citations"]) == 1
        cite = body["citations"][0]
        assert cite["chunk_id"] == "W1_page_3_chunk_1"
        assert cite["paper_title"] == "API RAG Paper"
        assert cite["doi"] == "https://doi.org/10.1000/api-rag"
        assert cite["landing_page_url"] == "https://example.org/w1"
        assert cite["page_number"] == 3
        assert cite["excerpt_verified"] is True
        assert body["filtered_unverified_citations"] == 0
    finally:
        app.dependency_overrides.clear()


def test_post_research_ask_insufficient_evidence(rag_service):
    app.dependency_overrides[get_rag_service] = lambda: rag_service
    try:
        client = TestClient(app)
        resp = client.post(
            "/research/ask",
            json={"question": "Unrelated topic about volcano eruptions", "top_k": 3},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "insufficient_evidence"
        assert body["llm_model"] is None
        assert body["citations"] == []
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "payload",
    [
        {"question": "   ", "top_k": 5},
        {"question": "valid", "top_k": 0},
        {"question": "valid", "top_k": 21},
        {"question": "valid", "paper_id": "   "},
        {"question": "x" * 2001, "top_k": 5},
    ],
)
def test_post_research_ask_rejects_invalid_requests(rag_service, payload):
    app.dependency_overrides[get_rag_service] = lambda: rag_service
    try:
        client = TestClient(app)
        assert client.post("/research/ask", json=payload).status_code == 422
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "exc,expected_status",
    [
        (ValueError("bad input"), 400),
        (IndexMismatchError("model mismatch"), 409),
        (EmbeddingConfigurationError("missing GEMINI_API_KEY"), 503),
        (LLMConfigurationError("missing GEMINI_API_KEY"), 503),
        (EmbeddingQuotaError("429 embed"), 429),
        (LLMQuotaError("429 llm"), 429),
        (EmbeddingProviderError("embed down"), 502),
        (LLMValidationError("bad schema"), 502),
        (LLMProviderError("llm down"), 502),
        (VectorStoreError("sqlite error"), 500),
    ],
)
def test_post_research_ask_maps_errors_without_leaking_secrets(exc, expected_status):
    class FailingRAGService:
        def answer_question(self, **kwargs):
            raise exc

    app.dependency_overrides[get_rag_service] = lambda: FailingRAGService()
    try:
        client = TestClient(app)
        resp = client.post("/research/ask", json={"question": "test question"})
        assert resp.status_code == expected_status
        assert "GEMINI_API_KEY" not in resp.text
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "init_exc,expected_status",
    [
        (LLMConfigurationError("bad llm config"), 503),
        (EmbeddingConfigurationError("bad embed config"), 503),
        (NotImplementedError("postgres unavailable"), 503),
        (VectorStoreError("db init error"), 500),
    ],
)
def test_post_research_ask_handles_dependency_init_errors(monkeypatch, init_exc, expected_status):
    def _boom():
        raise init_exc

    monkeypatch.setattr(app_main, "build_default_rag_service", _boom)
    app.dependency_overrides.clear()
    client = TestClient(app)
    resp = client.post("/research/ask", json={"question": "test question"})
    assert resp.status_code == expected_status
    assert "GEMINI_API_KEY" not in resp.text
