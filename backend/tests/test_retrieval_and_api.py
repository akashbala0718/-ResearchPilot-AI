from collections.abc import Sequence
import math

from fastapi.testclient import TestClient
import httpx
import pytest

from app import main as app_main
from app.embedding_service import (
    EmbeddingConfigurationError,
    EmbeddingProvider,
    EmbeddingProviderError,
    EmbeddingQuotaError,
    EmbeddingValidationError,
)
from app.main import app, get_retrieval_service
from app.retrieval_service import RetrievalService
from app.vector_store import IndexMismatchError, SQLiteVectorStore, VectorStoreError


class FakeEmbeddingProvider(EmbeddingProvider):
    """Deterministic keyword-hash embedding provider for unit/API tests."""

    def __init__(self, model_id: str = "fake-embed-v1", dimensions: int = 4) -> None:
        self._model_id = model_id
        self._dimensions = dimensions
        self.document_calls: list[list[str]] = []
        self.query_calls: list[str] = []

    @property
    def model_id(self) -> str:
        return self._model_id

    @property
    def dimensions(self) -> int:
        return self._dimensions

    def _encode(self, text: str) -> list[float]:
        lowered = text.lower()
        vec = [
            float(sum(w in lowered for w in ("rag", "retrieval", "grounding", "citation"))),
            float(sum(w in lowered for w in ("vector", "embedding", "cosine", "index"))),
            float(sum(w in lowered for w in ("plant", "leaf", "photosynthesis", "chloroplast"))),
            0.1,
        ]
        if len(vec) < self._dimensions:
            vec.extend([0.0] * (self._dimensions - len(vec)))
        vec = vec[: self._dimensions]
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        self.document_calls.append(list(texts))
        return [self._encode(text) for text in texts]

    def embed_query(self, text: str) -> list[float]:
        self.query_calls.append(text)
        return self._encode(text)


@pytest.fixture
def retrieval_setup(tmp_path):
    provider = FakeEmbeddingProvider(model_id="gemini-embedding-001", dimensions=4)
    store = SQLiteVectorStore(db_path=tmp_path / "test_vectors.db")
    service = RetrievalService(embedding_provider=provider, vector_store=store)
    return service, provider, store


def test_retrieval_service_indexes_and_retrieves_with_provenance(retrieval_setup):
    service, provider, _ = retrieval_setup
    paper = {
        "id": "https://openalex.org/W100",
        "title": "Grounded RAG Systems",
        "doi": "https://doi.org/10.1000/rag",
        "pdf_url": "https://example.org/rag.pdf",
        "publication_year": 2025,
        "authors": ["Ada Lovelace"],
        "open_access": True,
    }
    chunks = [
        {
            "chunk_id": "W100_page_1_chunk_1",
            "paper_id": "https://openalex.org/W100",
            "page_number": 1,
            "chunk_index": 1,
            "word_count": 7,
            "text": "RAG retrieval grounding and citation improve faithfulness.",
        },
        {
            "chunk_id": "W100_page_4_chunk_2",
            "paper_id": "https://openalex.org/W100",
            "page_number": 4,
            "chunk_index": 2,
            "word_count": 5,
            "text": "Photosynthesis happens in plant chloroplasts.",
        },
    ]

    assert service.index_chunks(chunks, paper=paper) == 2
    response = service.search("retrieval grounding citation", top_k=2)

    assert response.model_id == "gemini-embedding-001"
    assert response.embedding_dim == 4
    assert response.total_indexed_chunks == 2
    assert response.total_results == 2
    assert response.results[0].chunk_id == "W100_page_1_chunk_1"
    assert response.results[0].paper_id == "https://openalex.org/W100"
    assert response.results[0].page_number == 1
    assert response.results[0].paper_title == "Grounded RAG Systems"
    assert response.results[0].doi == "https://doi.org/10.1000/rag"
    assert response.results[0].score > response.results[1].score
    assert len(provider.query_calls) == 1


def test_retrieval_service_empty_corpus_skips_query_embedding(retrieval_setup):
    service, provider, _ = retrieval_setup
    response = service.search("anything", top_k=5)
    assert response.total_indexed_chunks == 0
    assert response.total_results == 0
    assert response.results == []
    assert provider.query_calls == []


def test_retrieval_service_detects_model_mismatch_before_api_call(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "mismatch.db")
    service_a = RetrievalService(
        embedding_provider=FakeEmbeddingProvider(model_id="model-a", dimensions=4),
        vector_store=store,
    )
    service_a.index_chunks(
        [
            {
                "chunk_id": "c1",
                "paper_id": "W1",
                "page_number": 1,
                "chunk_index": 1,
                "word_count": 2,
                "text": "RAG retrieval",
            }
        ]
    )

    provider_b = FakeEmbeddingProvider(model_id="model-b", dimensions=4)
    service_b = RetrievalService(embedding_provider=provider_b, vector_store=store)

    from app.vector_store import IndexMismatchError

    with pytest.raises(IndexMismatchError):
        service_b.search("RAG retrieval", top_k=1)
    assert provider_b.query_calls == []


def test_retrieval_service_validates_query_and_top_k(retrieval_setup):
    service, _, _ = retrieval_setup
    with pytest.raises(ValueError):
        service.search("   ", top_k=3)
    with pytest.raises(ValueError):
        service.search("valid query", top_k=0)


def test_existing_routes_still_work():
    client = TestClient(app)
    home = client.get("/")
    assert home.status_code == 200
    assert home.json() == {"message": "Welcome to ResearchPilot!", "status": "running"}

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "healthy"}


def test_post_retrieval_search_success(retrieval_setup):
    service, _, _ = retrieval_setup
    service.index_chunks(
        [
            {
                "chunk_id": "p1_page_2_chunk_1",
                "paper_id": "W1",
                "page_number": 2,
                "chunk_index": 1,
                "word_count": 6,
                "text": "Vector embedding cosine similarity index search.",
            }
        ],
        paper={"id": "W1", "title": "Vector Search Guide"},
    )

    app.dependency_overrides[get_retrieval_service] = lambda: service
    try:
        client = TestClient(app)
        resp = client.post("/retrieval/search", json={"query": "cosine vector index", "top_k": 3})
        assert resp.status_code == 200
        body = resp.json()
        assert body["model_id"] == "gemini-embedding-001"
        assert body["embedding_dim"] == 4
        assert body["total_indexed_chunks"] == 1
        assert body["total_results"] == 1
        hit = body["results"][0]
        assert hit["chunk_id"] == "p1_page_2_chunk_1"
        assert hit["paper_id"] == "W1"
        assert hit["page_number"] == 2
        assert hit["paper_title"] == "Vector Search Guide"
        assert "embedding" not in hit
    finally:
        app.dependency_overrides.clear()


def test_post_retrieval_search_rejects_invalid_requests(retrieval_setup):
    service, _, _ = retrieval_setup
    app.dependency_overrides[get_retrieval_service] = lambda: service
    try:
        client = TestClient(app)
        assert client.post("/retrieval/search", json={"query": "   ", "top_k": 5}).status_code == 422
        assert client.post("/retrieval/search", json={"query": "ok", "top_k": 0}).status_code == 422
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "exc,expected_status",
    [
        (ValueError("invalid parameter"), 400),
        (IndexMismatchError("model mismatch"), 409),
        (EmbeddingConfigurationError("missing GEMINI_API_KEY"), 503),
        (EmbeddingQuotaError("429 quota exceeded"), 429),
        (EmbeddingValidationError("bad vector"), 502),
        (EmbeddingProviderError("provider failure"), 502),
        (VectorStoreError("corrupted db"), 500),
    ],
)
def test_post_retrieval_search_maps_provider_errors(exc, expected_status):
    class FailingService:
        def search(self, **kwargs):
            raise exc

    app.dependency_overrides[get_retrieval_service] = lambda: FailingService()
    try:
        client = TestClient(app)
        resp = client.post("/retrieval/search", json={"query": "test query", "top_k": 3})
        assert resp.status_code == expected_status
        assert "GEMINI_API_KEY" not in resp.text
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "init_exc,expected_status",
    [
        (EmbeddingConfigurationError("bad embedding config"), 503),
        (NotImplementedError("postgres not installed"), 503),
        (ValueError("unsupported backend"), 503),
        (VectorStoreError("sqlite init failed"), 500),
    ],
)
def test_post_retrieval_search_handles_dependency_init_errors(monkeypatch, init_exc, expected_status):
    def _boom():
        raise init_exc

    monkeypatch.setattr(app_main, "build_default_retrieval_service", _boom)
    app.dependency_overrides.clear()
    client = TestClient(app)
    resp = client.post("/retrieval/search", json={"query": "test query", "top_k": 3})
    assert resp.status_code == expected_status
    assert "GEMINI_API_KEY" not in resp.text


def test_get_research_search_success_and_error_paths(monkeypatch):
    client = TestClient(app)

    async def fake_ok(topic: str, limit: int = 10):
        return {
            "total_results": 1,
            "papers": [
                {
                    "id": "https://openalex.org/W1",
                    "title": "RAG Study",
                    "abstract": "Summary",
                    "pdf_url": "https://example.org/p.pdf",
                    "publication_year": 2025,
                    "doi": None,
                    "authors": ["Ada"],
                    "open_access": True,
                }
            ],
        }

    monkeypatch.setattr(app_main, "search_papers", fake_ok)
    ok_resp = client.get("/research/search", params={"topic": "RAG", "limit": 1})
    assert ok_resp.status_code == 200
    assert ok_resp.json()["total_results"] == 1
    assert ok_resp.json()["papers"][0]["title"] == "RAG Study"

    async def fake_http_status_err(topic: str, limit: int = 10):
        req = httpx.Request("GET", "https://api.openalex.org/works")
        resp = httpx.Response(500, request=req)
        raise httpx.HTTPStatusError("upstream error", request=req, response=resp)

    monkeypatch.setattr(app_main, "search_papers", fake_http_status_err)
    assert client.get("/research/search", params={"topic": "RAG"}).status_code == 502

    async def fake_request_err(topic: str, limit: int = 10):
        raise httpx.RequestError("network down")

    monkeypatch.setattr(app_main, "search_papers", fake_request_err)
    assert client.get("/research/search", params={"topic": "RAG"}).status_code == 503


def test_index_chunks_checks_mismatch_before_calling_embedding_provider(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "idx_mismatch.db")
    service_a = RetrievalService(
        embedding_provider=FakeEmbeddingProvider(model_id="model-a", dimensions=4),
        vector_store=store,
    )
    service_a.index_chunks(
        [
            {
                "chunk_id": "W1_c1",
                "paper_id": "W1",
                "page_number": 1,
                "chunk_index": 1,
                "word_count": 2,
                "text": "RAG retrieval",
            }
        ],
        paper={"id": "W1", "title": "Paper One"},
    )

    provider_b = FakeEmbeddingProvider(model_id="model-b", dimensions=4)
    service_b = RetrievalService(embedding_provider=provider_b, vector_store=store)

    with pytest.raises(IndexMismatchError):
        service_b.index_chunks(
            [
                {
                    "chunk_id": "W2_c1",
                    "paper_id": "W2",
                    "page_number": 1,
                    "chunk_index": 1,
                    "word_count": 2,
                    "text": "new paper",
                }
            ],
            paper={"id": "W2", "title": "Paper Two"},
        )

    assert provider_b.document_calls == []
    assert [p.paper_id for p in store.list_papers()] == ["W1"]


def test_index_chunks_rejects_paper_id_mismatch_and_duplicates_without_api_call(retrieval_setup):
    service, provider, store = retrieval_setup
    paper = {"id": "W10", "title": "Paper Ten"}

    with pytest.raises(ValueError, match="does not match paper.paper_id"):
        service.index_chunks(
            [
                {
                    "chunk_id": "W99_c1",
                    "paper_id": "W99",
                    "page_number": 1,
                    "chunk_index": 1,
                    "word_count": 2,
                    "text": "wrong paper",
                }
            ],
            paper=paper,
        )

    with pytest.raises(ValueError, match="Duplicate chunk_id"):
        service.index_chunks(
            [
                {
                    "chunk_id": "W10_c1",
                    "paper_id": "W10",
                    "page_number": 1,
                    "chunk_index": 1,
                    "word_count": 2,
                    "text": "first copy",
                },
                {
                    "chunk_id": "W10_c1",
                    "paper_id": "W10",
                    "page_number": 1,
                    "chunk_index": 1,
                    "word_count": 2,
                    "text": "second copy",
                },
            ],
            paper=paper,
        )

    assert provider.document_calls == []
    assert store.list_papers() == []
    assert store.count_chunks() == 0


def test_index_chunks_embedding_failure_leaves_no_orphan_paper(tmp_path):
    class FailingEmbeddingProvider(FakeEmbeddingProvider):
        def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
            raise EmbeddingQuotaError("429 quota exceeded")

    store = SQLiteVectorStore(db_path=tmp_path / "no_orphan.db")
    service = RetrievalService(
        embedding_provider=FailingEmbeddingProvider(model_id="gemini-embedding-001", dimensions=4),
        vector_store=store,
    )

    with pytest.raises(EmbeddingQuotaError):
        service.index_chunks(
            [
                {
                    "chunk_id": "W1_c1",
                    "paper_id": "W1",
                    "page_number": 1,
                    "chunk_index": 1,
                    "word_count": 2,
                    "text": "will fail",
                }
            ],
            paper={"id": "W1", "title": "Should Not Persist"},
        )

    assert store.list_papers() == []
    assert store.count_chunks() == 0


def test_reindex_paper_replaces_stale_chunks(retrieval_setup):
    service, _, store = retrieval_setup
    paper = {"id": "W5", "title": "Evolving Paper", "landing_page_url": "https://example.org/w5"}

    assert (
        service.reindex_paper(
            paper,
            [
                {
                    "chunk_id": "W5_page_1_chunk_1",
                    "paper_id": "W5",
                    "page_number": 1,
                    "chunk_index": 1,
                    "word_count": 3,
                    "text": "RAG retrieval grounding",
                },
                {
                    "chunk_id": "W5_page_2_chunk_1",
                    "paper_id": "W5",
                    "page_number": 2,
                    "chunk_index": 1,
                    "word_count": 3,
                    "text": "vector embedding index",
                },
            ],
        )
        == 2
    )
    assert store.count_chunks() == 2

    assert (
        service.reindex_paper(
            {"id": "W5", "title": "Evolving Paper v2", "landing_page_url": "https://example.org/w5-v2"},
            [
                {
                    "chunk_id": "W5_page_1_chunk_1",
                    "paper_id": "W5",
                    "page_number": 1,
                    "chunk_index": 1,
                    "word_count": 3,
                    "text": "RAG retrieval updated",
                }
            ],
        )
        == 1
    )
    assert store.count_chunks() == 1
    resp = service.search("RAG retrieval", top_k=5)
    assert [r.chunk_id for r in resp.results] == ["W5_page_1_chunk_1"]
    assert resp.results[0].paper_title == "Evolving Paper v2"
    assert resp.results[0].landing_page_url == "https://example.org/w5-v2"
