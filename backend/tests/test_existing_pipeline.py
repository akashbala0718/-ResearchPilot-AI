import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock

import httpx
import pytest

from app import pdf_service, research_service
from app.chunking_service import clean_text, create_chunks


def test_reconstruct_abstract_orders_words():
    inverted = {"world": [1], "Hello": [0], "RAG": [2]}
    assert research_service.reconstruct_abstract(inverted) == "Hello world RAG"
    assert research_service.reconstruct_abstract(None) is None
    assert research_service.reconstruct_abstract({}) is None


def test_search_papers_normalizes_and_handles_missing_fields(monkeypatch):
    payload = {
        "meta": {"count": 2},
        "results": [
            {
                "id": "https://openalex.org/W1",
                "title": "Paper With Best OA",
                "abstract_inverted_index": {"Test": [0], "abstract": [1]},
                "best_oa_location": {"pdf_url": "https://example.org/w1.pdf"},
                "publication_year": 2024,
                "doi": "https://doi.org/10.1000/w1",
                "authorships": [{"author": {"display_name": "Author One"}}],
                "open_access": {"is_oa": True},
            },
            {
                "id": "https://openalex.org/W2",
                "title": "Paper Without Abstract Or PDF",
                "abstract_inverted_index": None,
                "best_oa_location": None,
                "locations": [{"is_oa": False, "pdf_url": "https://example.org/closed.pdf"}],
                "publication_year": 2023,
                "doi": None,
                "authorships": [],
                "open_access": {"is_oa": False},
            },
        ],
    }

    mock_response = MagicMock()
    mock_response.json.return_value = payload
    mock_response.raise_for_status.return_value = None

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None):
            return mock_response

    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)

    result = asyncio.run(research_service.search_papers("RAG", limit=2))
    assert result["total_results"] == 2
    assert len(result["papers"]) == 2
    assert result["papers"][0]["abstract"] == "Test abstract"
    assert result["papers"][0]["pdf_url"] == "https://example.org/w1.pdf"
    assert result["papers"][0]["authors"] == ["Author One"]
    assert result["papers"][1]["abstract"] is None
    assert result["papers"][1]["pdf_url"] is None


def test_download_pdf_rejects_non_https(tmp_path, monkeypatch):
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)
    with pytest.raises(ValueError, match="HTTPS"):
        asyncio.run(pdf_service.download_pdf("http://example.org/paper.pdf", "W1"))


def _make_stream_client(chunks: list[bytes]):
    class FakeStreamResponse:
        def raise_for_status(self):
            return None

        async def aiter_bytes(self):
            for chunk in chunks:
                yield chunk

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method, url):
            return FakeStreamResponse()

    return FakeAsyncClient


def test_download_pdf_rejects_non_pdf_and_cleans_part(tmp_path, monkeypatch):
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(httpx, "AsyncClient", _make_stream_client([b"<html>not pdf</html>"]))

    with pytest.raises(ValueError, match="not a valid PDF"):
        asyncio.run(pdf_service.download_pdf("https://example.org/bad.pdf", "W1"))

    assert list(tmp_path.glob("*.part")) == []
    assert list(tmp_path.glob("*.pdf")) == []


def test_download_pdf_rejects_oversized(tmp_path, monkeypatch):
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(pdf_service, "MAX_PDF_SIZE", 10)
    monkeypatch.setattr(httpx, "AsyncClient", _make_stream_client([b"%PDF-1.7-TOO-LARGE"]))

    with pytest.raises(ValueError, match="size limit"):
        asyncio.run(pdf_service.download_pdf("https://example.org/big.pdf", "W2"))

    assert list(tmp_path.glob("*.part")) == []


def test_extract_text_from_pdf_preserves_page_numbers(monkeypatch):
    fake_pages = [
        SimpleNamespace(extract_text=lambda: "Page one content"),
        SimpleNamespace(extract_text=lambda: ""),
        SimpleNamespace(extract_text=lambda: None),
    ]
    monkeypatch.setattr(pdf_service, "PdfReader", lambda path: SimpleNamespace(pages=fake_pages))

    extracted = pdf_service.extract_text_from_pdf("dummy.pdf")
    assert extracted["total_pages"] == 3
    assert extracted["pages"][0] == {"page_number": 1, "text": "Page one content"}
    assert extracted["pages"][1] == {"page_number": 2, "text": ""}
    assert extracted["pages"][2] == {"page_number": 3, "text": ""}


def test_clean_text_and_create_chunks_validation_and_provenance():
    assert clean_text("  hello \n\t  world  ") == "hello world"
    assert clean_text("") == ""

    with pytest.raises(ValueError):
        create_chunks([], paper_id="W1", chunk_size=0, overlap=0)
    with pytest.raises(ValueError):
        create_chunks([], paper_id="W1", chunk_size=10, overlap=10)
    with pytest.raises(ValueError):
        create_chunks([], paper_id="W1", chunk_size=10, overlap=-1)

    pages = [
        {"page_number": 1, "text": " ".join(f"word{i}" for i in range(10))},
        {"page_number": 2, "text": "   "},
        {"page_number": 3, "text": "final page text"},
    ]
    result = create_chunks(pages, paper_id="W42", chunk_size=6, overlap=2)
    assert result["total_chunks"] == 3
    assert [c["chunk_id"] for c in result["chunks"]] == [
        "W42_page_1_chunk_1",
        "W42_page_1_chunk_2",
        "W42_page_3_chunk_1",
    ]
    assert result["chunks"][0]["paper_id"] == "W42"
    assert result["chunks"][0]["page_number"] == 1
    assert result["chunks"][1]["word_count"] == 6
    assert result["chunks"][2]["page_number"] == 3
