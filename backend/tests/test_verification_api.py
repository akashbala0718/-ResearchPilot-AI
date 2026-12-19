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
from app.main import app, get_verification_service
from app.rag_service import RAGService
from app.retrieval_service import RetrievalService
from app.schemas import (
    LLMBatchedVerification,
    LLMClaimEvaluation,
    LLMClaimEvidenceItem,
    LLMExtractedClaims,
    LLMGroundedAnswer,
    LLMSupportingQuote,
)
from app.vector_store import IndexMismatchError, SQLiteVectorStore, VectorStoreError
from app.verification_service import VerificationService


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
        return [self._encode(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


class _RoutedFakeLLMProvider(LLMProvider):
    @property
    def model_id(self) -> str:
        return "gemini-3.5-flash-lite"

    def generate_structured(self, system_instruction, user_input, response_model, max_output_tokens=None):
        if response_model is LLMGroundedAnswer:
            return LLMGroundedAnswer(
                status="answered",
                answer="RAG retrieval grounding reduces hallucination.",
                cited_chunk_ids=["W1_page_1_chunk_1"],
                supporting_quotes=[
                    LLMSupportingQuote(
                        chunk_id="W1_page_1_chunk_1",
                        quote="RAG retrieval grounding reduces hallucination",
                    )
                ],
            )
        if response_model is LLMExtractedClaims:
            return LLMExtractedClaims(claims=["RAG retrieval grounding reduces hallucination."])
        if response_model is LLMBatchedVerification:
            return LLMBatchedVerification(
                evaluations=[
                    LLMClaimEvaluation(
                        claim_id="claim_1",
                        support_status="supported",
                        evidence_items=[
                            LLMClaimEvidenceItem(
                                chunk_id="W1_page_1_chunk_1",
                                stance="supports",
                                quote="RAG retrieval grounding reduces hallucination.",
                                reported_finding="Reduced hallucination reported.",
                                reasoning="Direct match.",
                            )
                        ],
                    )
                ]
            )
        raise AssertionError(f"Unexpected schema: {response_model}")


@pytest.fixture
def verification_service(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "verify_api.db")
    retrieval = RetrievalService(embedding_provider=_FakeEmbeddingProvider(), vector_store=store)
    retrieval.reindex_paper(
        paper={
            "id": "W1",
            "title": "API Verification Paper",
            "doi": "https://doi.org/10.1000/verify",
            "landing_page_url": "https://example.org/verify",
            "publication_year": 2025,
            "authors": ["Ada Lovelace"],
        },
        chunks=[
            {
                "chunk_id": "W1_page_1_chunk_1",
                "paper_id": "W1",
                "page_number": 1,
                "chunk_index": 1,
                "word_count": 7,
                "text": "RAG retrieval grounding reduces hallucination.",
            }
        ],
    )
    llm = _RoutedFakeLLMProvider()
    rag = RAGService(retrieval_service=retrieval, llm_provider=llm)
    return VerificationService(retrieval_service=retrieval, llm_provider=llm, rag_service=rag)


def test_post_research_verify_question_mode(verification_service):
    app.dependency_overrides[get_verification_service] = lambda: verification_service
    try:
        client = TestClient(app)
        resp = client.post(
            "/research/verify",
            json={"question": "Does RAG retrieval grounding reduce hallucination?"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["mode"] == "question"
        assert body["llm_calls_made"] == 3
        assert body["overall_status"] == "supported"
        assert body["status_summary"]["supported"] == 1
        assert body["claims"][0]["evidence"][0]["chunk_id"] == "W1_page_1_chunk_1"
        assert body["claims"][0]["evidence"][0]["paper_title"] == "API Verification Paper"
    finally:
        app.dependency_overrides.clear()


def test_post_research_verify_answer_mode(verification_service):
    app.dependency_overrides[get_verification_service] = lambda: verification_service
    try:
        client = TestClient(app)
        resp = client.post(
            "/research/verify",
            json={"answer": "RAG retrieval grounding reduces hallucination."},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["mode"] == "answer"
        assert body["llm_calls_made"] == 2
        assert body["overall_status"] == "supported"
        assert body["claims"][0]["confidence_level"] in {"moderate", "high"}
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"question": "   ", "answer": "   "},
        {"answer": "ok", "max_claims": 0},
        {"answer": "ok", "max_claims": 13},
        {"answer": "ok", "per_claim_top_k": 0},
        {"answer": "ok", "paper_id": "   "},
    ],
)
def test_post_research_verify_rejects_invalid_requests(verification_service, payload):
    app.dependency_overrides[get_verification_service] = lambda: verification_service
    try:
        client = TestClient(app)
        assert client.post("/research/verify", json=payload).status_code == 422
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
        (LLMValidationError("bad json"), 502),
        (LLMProviderError("llm down"), 502),
        (VectorStoreError("sqlite down"), 500),
    ],
)
def test_post_research_verify_maps_errors_without_leaking_secrets(exc, expected_status):
    class FailingVerificationService:
        def verify(self, **kwargs):
            raise exc

    app.dependency_overrides[get_verification_service] = lambda: FailingVerificationService()
    try:
        client = TestClient(app)
        resp = client.post("/research/verify", json={"answer": "Test claim."})
        assert resp.status_code == expected_status
        assert "GEMINI_API_KEY" not in resp.text
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "init_exc,expected_status",
    [
        (LLMConfigurationError("bad llm"), 503),
        (EmbeddingConfigurationError("bad embed"), 503),
        (NotImplementedError("postgres unavailable"), 503),
        (VectorStoreError("sqlite init failed"), 500),
    ],
)
def test_post_research_verify_handles_dependency_init_errors(monkeypatch, init_exc, expected_status):
    def _boom():
        raise init_exc

    monkeypatch.setattr(app_main, "build_default_verification_service", _boom)
    app.dependency_overrides.clear()
    client = TestClient(app)
    resp = client.post("/research/verify", json={"answer": "Test claim."})
    assert resp.status_code == expected_status
    assert "GEMINI_API_KEY" not in resp.text
