from collections.abc import Sequence
import logging
import math

from fastapi.testclient import TestClient
import httpx
import pytest

from app import main as app_main
from app.config import settings
from app.corpus_service import CorpusService, _safe_error_message
from app.embedding_service import (
    EmbeddingConfigurationError,
    EmbeddingProvider,
    EmbeddingProviderError,
    EmbeddingQuotaError,
)
from app.main import app, get_corpus_ingest_service, get_corpus_service
from app.research_service import canonical_openalex_url, normalize_openalex_work_id
from app.retrieval_service import RetrievalService
from app.vector_store import IndexMismatchError, SQLiteVectorStore, VectorStoreError


class _FakeEmbeddingProvider(EmbeddingProvider):
    def __init__(self, model_id: str = "gemini-embedding-001", dimensions: int = 4) -> None:
        self._model_id = model_id
        self._dimensions = dimensions
        self.calls: list[list[str]] = []

    @property
    def model_id(self) -> str:
        return self._model_id

    @property
    def dimensions(self) -> int:
        return self._dimensions

    def _encode(self, text: str) -> list[float]:
        vec = [float(len(text) % 7 + 1), 1.0, 0.5, 0.25]
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        self.calls.append(list(texts))
        return [self._encode(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


def _make_service(tmp_path, fetch_fn=None, download_fn=None, extract_fn=None, embed_provider=None):
    store = SQLiteVectorStore(db_path=tmp_path / "corpus.db")
    embed = embed_provider or _FakeEmbeddingProvider()
    retrieval = RetrievalService(embed, store)

    async def default_fetch(paper_id: str):
        short_id = normalize_openalex_work_id(paper_id)
        return {
            "id": f"https://openalex.org/{short_id}",
            "title": f"Paper {short_id}",
            "abstract": "Abstract text.",
            "pdf_url": f"https://example.org/{short_id}.pdf",
            "landing_page_url": f"https://example.org/landing/{short_id}",
            "publication_year": 2025,
            "doi": f"https://doi.org/10.1000/{short_id}",
            "authors": ["Ada Lovelace"],
            "open_access": True,
        }

    async def default_download(pdf_url: str, paper_id: str):
        return f"fake_{paper_id}.pdf"

    def default_extract(pdf_path: str):
        return {
            "total_pages": 2,
            "pages": [
                {"page_number": 1, "text": "Page one discusses retrieval augmented generation."},
                {"page_number": 2, "text": "Page two evaluates factual grounding."},
            ],
        }

    service = CorpusService(
        vector_store=store,
        retrieval_service=retrieval,
        fetch_paper_fn=fetch_fn or default_fetch,
        download_pdf_fn=download_fn or default_download,
        extract_pdf_fn=extract_fn or default_extract,
    )
    return service, store, embed


def test_cors_allows_configured_origin_and_blocks_unknown():
    client = TestClient(app)

    preflight_ok = client.options(
        "/corpus/papers",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert preflight_ok.status_code == 200
    assert preflight_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"

    preflight_bad = client.options(
        "/corpus/papers",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in preflight_bad.headers


@pytest.mark.parametrize(
    "raw_id,expected_short,expected_url",
    [
        ("W4389519118", "W4389519118", "https://openalex.org/W4389519118"),
        (
            "https://openalex.org/W4389519118",
            "W4389519118",
            "https://openalex.org/W4389519118",
        ),
    ],
)
def test_normalize_openalex_work_id_valid(raw_id, expected_short, expected_url):
    assert normalize_openalex_work_id(raw_id) == expected_short
    assert canonical_openalex_url(raw_id) == expected_url


@pytest.mark.parametrize(
    "bad_id",
    [
        "",
        "   ",
        "https://evil.example/paper.pdf",
        "http://openalex.org/W123",
        "https://openalex.org/W123?foo=bar",
        "https://openalex.org/W123#frag",
        "W123/../../etc/passwd",
        "A123",
    ],
)
def test_normalize_openalex_work_id_rejects_invalid(bad_id):
    with pytest.raises(ValueError):
        normalize_openalex_work_id(bad_id)


def test_list_corpus_papers_empty_and_populated(tmp_path):
    service, store, _ = _make_service(tmp_path)
    app.dependency_overrides[get_corpus_service] = lambda: service
    app.dependency_overrides[get_corpus_ingest_service] = lambda: service
    try:
        client = TestClient(app)

        empty_resp = client.get("/corpus/papers")
        assert empty_resp.status_code == 200
        assert empty_resp.json()["total_papers"] == 0
        assert empty_resp.json()["total_chunks"] == 0
        assert empty_resp.json()["papers"] == []

        ingest_resp = client.post(
            "/corpus/papers/ingest",
            json={"paper_ids": ["W101"]},
        )
        assert ingest_resp.status_code == 200

        list_resp = client.get("/corpus/papers")
        assert list_resp.status_code == 200
        body = list_resp.json()
        assert body["total_papers"] == 1
        assert body["total_chunks"] == 2
        assert body["embedding_model"] == "gemini-embedding-001"
        assert body["embedding_dim"] == 4
        assert body["llm_model"] == settings.LLM_MODEL
        assert body["papers"][0]["paper_id"] == "https://openalex.org/W101"
        assert body["papers"][0]["chunk_count"] == 2
        assert body["papers"][0]["landing_page_url"] == "https://example.org/landing/W101"
    finally:
        app.dependency_overrides.clear()


def test_ingest_rejects_client_supplied_pdf_url_and_bad_ids(tmp_path):
    service, _, _ = _make_service(tmp_path)
    app.dependency_overrides[get_corpus_ingest_service] = lambda: service
    try:
        client = TestClient(app)
        assert (
            client.post(
                "/corpus/papers/ingest",
                json={"paper_ids": ["W101"], "pdf_url": "https://evil.example/a.pdf"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/corpus/papers/ingest",
                json={"paper_ids": ["https://evil.example/a.pdf"]},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/corpus/papers/ingest",
                json={"paper_ids": ["W1", "W2", "W3", "W4", "W5", "W6"]},
            ).status_code
            == 422
        )
    finally:
        app.dependency_overrides.clear()


def test_ingest_deduplicates_skips_duplicates_and_supports_force_reindex(tmp_path):
    fetch_calls: list[str] = []

    async def tracked_fetch(paper_id: str):
        fetch_calls.append(paper_id)
        return {
            "id": "https://openalex.org/W42",
            "title": "Tracked Paper",
            "pdf_url": "https://example.org/w42.pdf",
            "open_access": True,
        }

    service, _, embed = _make_service(tmp_path, fetch_fn=tracked_fetch)
    app.dependency_overrides[get_corpus_ingest_service] = lambda: service
    try:
        client = TestClient(app)

        # W42 and full URL dedupe to one fetch & one ingest
        first = client.post(
            "/corpus/papers/ingest",
            json={"paper_ids": ["W42", "https://openalex.org/W42"]},
        )
        assert first.status_code == 200
        assert first.json()["ingested_count"] == 1
        assert len(fetch_calls) == 1
        assert len(embed.calls) == 1

        # Re-submitting without force_reindex skips without calling OpenAlex or Gemini
        second = client.post("/corpus/papers/ingest", json={"paper_ids": ["W42"]})
        assert second.status_code == 200
        assert second.json()["skipped_duplicate_count"] == 1
        assert second.json()["results"][0]["status"] == "skipped_duplicate"
        assert second.json()["results"][0]["title"] == "Tracked Paper"
        assert len(fetch_calls) == 1
        assert len(embed.calls) == 1

        # force_reindex=True re-fetches and re-indexes atomically
        third = client.post(
            "/corpus/papers/ingest",
            json={"paper_ids": ["W42"], "force_reindex": True},
        )
        assert third.status_code == 200
        assert third.json()["ingested_count"] == 1
        assert len(fetch_calls) == 2
        assert len(embed.calls) == 2
    finally:
        app.dependency_overrides.clear()


def test_ingest_batch_handles_partial_failures_and_redacts_secrets(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "OPENALEX_API_KEY", "SECRET_OA_KEY_ABC")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "SECRET_GEM_KEY_XYZ")

    async def mixed_fetch(paper_id: str):
        if paper_id.endswith("W1"):
            return {
                "id": "https://openalex.org/W1",
                "title": "Good OA Paper",
                "pdf_url": "https://example.org/w1.pdf",
                "open_access": True,
            }
        if paper_id.endswith("W2"):
            return {
                "id": "https://openalex.org/W2",
                "title": "Closed Paper",
                "pdf_url": None,
                "open_access": False,
            }
        raise RuntimeError("Failed with SECRET_OA_KEY_ABC and SECRET_GEM_KEY_XYZ")

    service, _, _ = _make_service(tmp_path, fetch_fn=mixed_fetch)
    app.dependency_overrides[get_corpus_ingest_service] = lambda: service
    try:
        client = TestClient(app)
        resp = client.post("/corpus/papers/ingest", json={"paper_ids": ["W1", "W2", "W3"]})
        assert resp.status_code == 200
        body = resp.json()
        assert body["ingested_count"] == 1
        assert body["failed_count"] == 2
        assert body["total_papers"] == 1
        assert body["total_chunks"] == 2
        statuses = {r["paper_id"].split("/")[-1]: r["status"] for r in body["results"]}
        assert statuses == {"W1": "ingested", "W2": "failed", "W3": "failed"}
        assert "SECRET_OA_KEY_ABC" not in resp.text
        assert "SECRET_GEM_KEY_XYZ" not in resp.text
        assert "[REDACTED]" in resp.text
    finally:
        app.dependency_overrides.clear()


def test_force_reindex_failure_preserves_existing_chunks(tmp_path):
    class FlakyEmbeddingProvider(_FakeEmbeddingProvider):
        def __init__(self):
            super().__init__()
            self.fail = False

        def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
            if self.fail:
                raise EmbeddingProviderError("Temporary embedding outage")
            return super().embed_documents(texts)

    embed = FlakyEmbeddingProvider()
    service, store, _ = _make_service(tmp_path, embed_provider=embed)
    app.dependency_overrides[get_corpus_ingest_service] = lambda: service
    try:
        client = TestClient(app)
        ok = client.post("/corpus/papers/ingest", json={"paper_ids": ["W77"]})
        assert ok.status_code == 200
        assert store.count_chunks() == 2

        embed.fail = True
        failed = client.post(
            "/corpus/papers/ingest",
            json={"paper_ids": ["W77"], "force_reindex": True},
        )
        assert failed.status_code == 200
        assert failed.json()["failed_count"] == 1
        # Previously indexed paper and chunks must remain intact
        assert store.count_chunks() == 2
        assert len(store.list_papers()) == 1
    finally:
        app.dependency_overrides.clear()


def test_delete_corpus_paper_with_slashes_is_atomic_and_isolated(tmp_path):
    service, store, _ = _make_service(tmp_path)
    app.dependency_overrides[get_corpus_service] = lambda: service
    app.dependency_overrides[get_corpus_ingest_service] = lambda: service
    try:
        client = TestClient(app)
        client.post("/corpus/papers/ingest", json={"paper_ids": ["W10", "W20"]})
        assert store.count_chunks() == 4

        deleted = client.delete(
            "/corpus/papers",
            params={"paper_id": "https://openalex.org/W10"},
        )
        assert deleted.status_code == 200
        body = deleted.json()
        assert body["deleted"] is True
        assert body["deleted_chunks"] == 2
        assert body["total_papers"] == 1
        assert body["total_chunks"] == 2
        assert [p.paper_id for p in store.list_papers()] == ["https://openalex.org/W20"]

        missing = client.delete(
            "/corpus/papers",
            params={"paper_id": "https://openalex.org/W10"},
        )
        assert missing.status_code == 404

        blank = client.delete("/corpus/papers", params={"paper_id": "   "})
        assert blank.status_code == 400
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "exc,expected_status",
    [
        (EmbeddingConfigurationError("GEMINI_API_KEY missing"), 503),
        (EmbeddingQuotaError("429 quota"), 429),
        (IndexMismatchError("mismatch"), 409),
        (VectorStoreError("sqlite err"), 500),
    ],
)
def test_ingest_propagates_index_wide_errors_safely(exc, expected_status):
    class FailingCorpusService:
        async def ingest_papers(self, **kwargs):
            raise exc

    app.dependency_overrides[get_corpus_ingest_service] = lambda: FailingCorpusService()
    try:
        client = TestClient(app)
        resp = client.post("/corpus/papers/ingest", json={"paper_ids": ["W1"]})
        assert resp.status_code == expected_status
        assert "GEMINI_API_KEY" not in resp.text
    finally:
        app.dependency_overrides.clear()


def test_corpus_dependency_init_errors(monkeypatch):
    def _boom(require_embeddings: bool = False):
        raise NotImplementedError("postgres unavailable")

    monkeypatch.setattr(app_main, "build_default_corpus_service", _boom)
    app.dependency_overrides.clear()
    client = TestClient(app)
    assert client.get("/corpus/papers").status_code == 503
    assert client.post("/corpus/papers/ingest", json={"paper_ids": ["W1"]}).status_code == 503
    assert client.delete("/corpus/papers", params={"paper_id": "W1"}).status_code == 503


@pytest.mark.parametrize(
    "exc_cls",
    [
        httpx.ConnectError,
        httpx.ConnectTimeout,
        httpx.ReadTimeout,
        httpx.RemoteProtocolError,
    ],
)
def test_safe_error_message_request_error_subclasses_and_sanitization(exc_cls, monkeypatch):
    monkeypatch.setattr(settings, "OPENALEX_API_KEY", "SECRET_OA_KEY_999")
    request = httpx.Request(
        "GET",
        "https://user:superpass@cdn.example.org:8443/papers/file.pdf?api_key=SECRET_OA_KEY_999&token=TOP_SECRET#page=1",
    )
    exc = exc_cls(
        "raw error mentioning SECRET_OA_KEY_999 and ?token=TOP_SECRET",
        request=request,
    )
    msg = _safe_error_message(exc, stage="pdf_download")
    assert msg == f"Network error during pdf_download ({exc_cls.__name__}) contacting cdn.example.org."
    assert "SECRET_OA_KEY_999" not in msg
    assert "TOP_SECRET" not in msg
    assert "superpass" not in msg
    assert "user:" not in msg
    assert "8443" not in msg
    assert "/papers/file.pdf" not in msg
    assert "api_key" not in msg


def test_safe_error_message_http_status_and_fallback_host():
    req = httpx.Request("GET", "https://api.openalex.org/works/W1?api_key=SECRET_KEY")
    resp = httpx.Response(status_code=403, request=req)
    status_exc = httpx.HTTPStatusError("Forbidden", request=req, response=resp)
    assert _safe_error_message(status_exc, stage="openalex_metadata") == "Upstream HTTP error (status 403)."

    no_req_exc = httpx.ConnectTimeout("timeout")
    assert (
        _safe_error_message(
            no_req_exc,
            stage="openalex_metadata",
            fallback_url="https://api.openalex.org",
        )
        == "Network error during openalex_metadata (ConnectTimeout) contacting api.openalex.org."
    )
    assert (
        _safe_error_message(no_req_exc, stage="pdf_download")
        == "Network error during pdf_download (ConnectTimeout) contacting unknown."
    )


def test_ingest_request_error_reports_stage_host_and_logs_without_secrets(
    tmp_path, monkeypatch, caplog
):
    monkeypatch.setattr(settings, "OPENALEX_API_KEY", "SECRET_OA_KEY_123")

    async def failing_fetch(paper_id: str):
        if paper_id.endswith("W1"):
            req = httpx.Request(
                "GET",
                "https://api.openalex.org/works/W1?api_key=SECRET_OA_KEY_123",
            )
            raise httpx.ConnectTimeout("timed out with SECRET_OA_KEY_123", request=req)
        return {
            "id": "https://openalex.org/W2",
            "title": "PDF Download Fails",
            "pdf_url": "https://origin.example.org/paper.pdf?token=ORIGIN_SECRET",
            "open_access": True,
        }

    async def failing_download(pdf_url: str, paper_id: str):
        # Simulate failure on a redirect hop with embedded credentials and query params
        hop_req = httpx.Request(
            "GET",
            "https://alice:pw@mirror.arxiv-test.org:9443/pdf/1234.pdf?sig=HOP_SECRET",
        )
        raise httpx.ReadTimeout("stream stalled HOP_SECRET", request=hop_req)

    service, _, _ = _make_service(
        tmp_path,
        fetch_fn=failing_fetch,
        download_fn=failing_download,
    )
    app.dependency_overrides[get_corpus_ingest_service] = lambda: service
    try:
        with caplog.at_level(logging.WARNING, logger="app.corpus_service"):
            client = TestClient(app)
            resp = client.post("/corpus/papers/ingest", json={"paper_ids": ["W1", "W2"]})

        assert resp.status_code == 200
        body = resp.json()
        assert body["failed_count"] == 2
        by_id = {item["paper_id"].split("/")[-1]: item for item in body["results"]}

        assert by_id["W1"]["title"] is None
        assert (
            by_id["W1"]["error"]
            == "Network error during openalex_metadata (ConnectTimeout) contacting api.openalex.org."
        )
        assert by_id["W2"]["title"] == "PDF Download Fails"
        assert (
            by_id["W2"]["error"]
            == "Network error during pdf_download (ReadTimeout) contacting mirror.arxiv-test.org."
        )

        # Ensure no secrets, credentials, or query strings leak into response or logs
        combined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
        for forbidden in ("SECRET_OA_KEY_123", "ORIGIN_SECRET", "HOP_SECRET", "alice:pw", "api_key", "?sig="):
            assert forbidden not in resp.text
            assert forbidden not in combined_logs

        assert len(caplog.records) == 2
        assert caplog.records[0].paper_id == "https://openalex.org/W1"
        assert caplog.records[0].stage == "openalex_metadata"
        assert caplog.records[0].exception_class == "ConnectTimeout"
        assert caplog.records[0].host == "api.openalex.org"
        assert caplog.records[1].paper_id == "https://openalex.org/W2"
        assert caplog.records[1].stage == "pdf_download"
        assert caplog.records[1].exception_class == "ReadTimeout"
        assert caplog.records[1].host == "mirror.arxiv-test.org"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "fail_stage",
    ["pdf_extract", "chunking", "embedding_index"],
)
def test_ingest_tracks_later_stages_in_warning_logs(tmp_path, caplog, fail_stage):
    def fail_extract(pdf_path: str):
        if fail_stage == "pdf_extract":
            raise RuntimeError("corrupt PDF stream")
        return {
            "total_pages": 1,
            "pages": [{"page_number": 1, "text": "Valid extracted page content."}],
        }

    def fail_chunk(**kwargs):
        if fail_stage == "chunking":
            raise ValueError("chunker failure")
        return {
            "chunks": [
                {
                    "chunk_id": "https://openalex.org/W9#p1#c1",
                    "paper_id": "https://openalex.org/W9",
                    "page_number": 1,
                    "chunk_index": 1,
                    "word_count": 4,
                    "text": "Valid extracted page content.",
                }
            ]
        }

    class FailingEmbed(_FakeEmbeddingProvider):
        def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
            raise EmbeddingProviderError("upstream embedding failure")

    service, _, _ = _make_service(
        tmp_path,
        extract_fn=fail_extract,
        embed_provider=FailingEmbed() if fail_stage == "embedding_index" else None,
    )
    service.create_chunks_fn = fail_chunk

    app.dependency_overrides[get_corpus_ingest_service] = lambda: service
    try:
        with caplog.at_level(logging.WARNING, logger="app.corpus_service"):
            client = TestClient(app)
            resp = client.post("/corpus/papers/ingest", json={"paper_ids": ["W9"]})

        assert resp.status_code == 200
        assert resp.json()["failed_count"] == 1
        assert len(caplog.records) == 1
        record = caplog.records[0]
        assert record.paper_id == "https://openalex.org/W9"
        assert record.stage == fail_stage
        assert record.host is None
    finally:
        app.dependency_overrides.clear()
