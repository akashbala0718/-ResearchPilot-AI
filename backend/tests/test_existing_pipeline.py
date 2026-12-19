import asyncio
import socket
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


def _addrinfo(ip: str, family: int = socket.AF_INET):
    sockaddr = (ip, 443) if family == socket.AF_INET else (ip, 443, 0, 0)
    return (family, socket.SOCK_STREAM, 6, "", sockaddr)


def _mock_public_dns(monkeypatch):
    def fake_getaddrinfo(host, port, family=0, type=0):
        return [_addrinfo("93.184.216.34", socket.AF_INET)]

    monkeypatch.setattr(pdf_service.socket, "getaddrinfo", fake_getaddrinfo)


def test_download_pdf_rejects_non_pdf_and_cleans_part(tmp_path, monkeypatch):
    _mock_public_dns(monkeypatch)
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(httpx, "AsyncClient", _make_stream_client([b"<html>not pdf</html>"]))

    with pytest.raises(ValueError, match="not a valid PDF"):
        asyncio.run(pdf_service.download_pdf("https://example.org/bad.pdf", "W1"))

    assert list(tmp_path.glob("*.part")) == []
    assert list(tmp_path.glob("*.pdf")) == []


def test_download_pdf_rejects_oversized(tmp_path, monkeypatch):
    _mock_public_dns(monkeypatch)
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


def test_download_pdf_blocks_http_and_private_ip_redirects(tmp_path, monkeypatch):
    _mock_public_dns(monkeypatch)
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)

    class RedirectClient:
        def __init__(self, location: str):
            self.location = location

        def __call__(self, *args, **kwargs):
            assert kwargs.get("follow_redirects") is False
            return self

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method, url):
            location = self.location

            class RedirectResp:
                status_code = 302
                headers = {"location": location}

                async def __aenter__(self):
                    return self

                async def __aexit__(self, *args):
                    return False

            return RedirectResp()

    # Downgrade to http://
    monkeypatch.setattr(httpx, "AsyncClient", RedirectClient("http://example.org/evil.pdf"))
    with pytest.raises(ValueError, match="HTTPS"):
        asyncio.run(pdf_service.download_pdf("https://example.org/start.pdf", "W1"))

    # Redirect to loopback / private IP
    monkeypatch.setattr(httpx, "AsyncClient", RedirectClient("https://127.0.0.1/secret.pdf"))
    with pytest.raises(ValueError, match="Private|non-public"):
        asyncio.run(pdf_service.download_pdf("https://example.org/start.pdf", "W2"))

    # Redirect to localhost hostname
    monkeypatch.setattr(httpx, "AsyncClient", RedirectClient("https://localhost/secret.pdf"))
    with pytest.raises(ValueError, match="Localhost"):
        asyncio.run(pdf_service.download_pdf("https://example.org/start.pdf", "W3"))


def test_download_pdf_handles_small_first_chunk_signature(tmp_path, monkeypatch):
    _mock_public_dns(monkeypatch)
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(httpx, "AsyncClient", _make_stream_client([b"%P", b"DF-", b"1.7 body"]))
    saved_path = asyncio.run(pdf_service.download_pdf("https://example.org/valid.pdf", "W99"))
    assert saved_path.endswith("W99.pdf")


def test_download_pdf_allows_public_ipv4_and_ipv6_dns(tmp_path, monkeypatch):
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(httpx, "AsyncClient", _make_stream_client([b"%PDF-1.7 content"]))
    monkeypatch.setattr(
        pdf_service.socket,
        "getaddrinfo",
        lambda host, port, family=0, type=0: [
            _addrinfo("93.184.216.34", socket.AF_INET),
            _addrinfo("2606:2800:220:1:248:1893:25c8:1946", socket.AF_INET6),
        ],
    )

    saved_path = asyncio.run(pdf_service.download_pdf("https://public.example.org/paper.pdf", "W200"))
    assert saved_path.endswith("W200.pdf")


@pytest.mark.parametrize(
    "records",
    [
        [_addrinfo("10.0.0.5", socket.AF_INET)],                       # private IPv4
        [_addrinfo("127.0.0.1", socket.AF_INET)],                      # loopback IPv4
        [_addrinfo("169.254.169.254", socket.AF_INET)],                # link-local metadata IPv4
        [_addrinfo("fd00::1", socket.AF_INET6)],                       # private IPv6 (ULA)
        [_addrinfo("::1", socket.AF_INET6)],                           # loopback IPv6
        [_addrinfo("::ffff:127.0.0.1", socket.AF_INET6)],              # IPv4-mapped loopback IPv6
        [_addrinfo("100.64.0.1", socket.AF_INET)],                      # CGNAT shared space (RFC 6598)
        [_addrinfo("198.18.0.1", socket.AF_INET)],                      # benchmarking range (non-global)
        [_addrinfo("192.0.2.1", socket.AF_INET)],                       # documentation TEST-NET-1
        [_addrinfo("2001:db8::1", socket.AF_INET6)],                    # documentation IPv6
        [_addrinfo("::ffff:100.64.0.1", socket.AF_INET6)],             # IPv4-mapped CGNAT IPv6
        [                                                               # mixed public + private
            _addrinfo("93.184.216.34", socket.AF_INET),
            _addrinfo("192.168.1.10", socket.AF_INET),
        ],
    ],
)
def test_download_pdf_rejects_non_public_dns_resolutions(tmp_path, monkeypatch, records):
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(
        pdf_service.socket,
        "getaddrinfo",
        lambda host, port, family=0, type=0: records,
    )

    with pytest.raises(ValueError, match="private or non-public"):
        asyncio.run(pdf_service.download_pdf("https://evil.example.org/paper.pdf", "W201"))


def test_download_pdf_rejects_dns_resolution_failure(tmp_path, monkeypatch):
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)

    def fail_dns(host, port, family=0, type=0):
        raise socket.gaierror("DNS lookup failed")

    monkeypatch.setattr(pdf_service.socket, "getaddrinfo", fail_dns)

    with pytest.raises(ValueError, match="Unable to resolve"):
        asyncio.run(pdf_service.download_pdf("https://nonexistent.example.invalid/paper.pdf", "W202"))


def test_download_pdf_blocks_redirect_to_hostname_resolving_private(tmp_path, monkeypatch):
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)

    def fake_dns(host, port, family=0, type=0):
        if host == "public.example.org":
            return [_addrinfo("93.184.216.34", socket.AF_INET)]
        if host == "internal.example.org":
            return [_addrinfo("10.1.2.3", socket.AF_INET)]
        raise socket.gaierror("unexpected host")

    monkeypatch.setattr(pdf_service.socket, "getaddrinfo", fake_dns)

    class OneRedirectClient:
        def __init__(self, *args, **kwargs):
            assert kwargs.get("follow_redirects") is False

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method, url):
            class Resp:
                status_code = 302
                headers = {"location": "https://internal.example.org/private.pdf"}

                async def __aenter__(self):
                    return self

                async def __aexit__(self, *args):
                    return False

            return Resp()

    monkeypatch.setattr(httpx, "AsyncClient", OneRedirectClient)

    with pytest.raises(ValueError, match="private or non-public"):
        asyncio.run(pdf_service.download_pdf("https://public.example.org/start.pdf", "W203"))


def test_download_pdf_handles_relative_redirect_and_revalidates(tmp_path, monkeypatch):
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)
    dns_hosts: list[str] = []
    requested_urls: list[str] = []

    def fake_dns(host, port, family=0, type=0):
        dns_hosts.append(host)
        return [_addrinfo("93.184.216.34", socket.AF_INET)]

    monkeypatch.setattr(pdf_service.socket, "getaddrinfo", fake_dns)

    class RelativeRedirectClient:
        def __init__(self, *args, **kwargs):
            assert kwargs.get("follow_redirects") is False

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method, url):
            requested_urls.append(url)
            if url.endswith("/start"):
                class RedirectResp:
                    status_code = 302
                    headers = {"location": "../files/final.pdf"}

                    async def __aenter__(self):
                        return self

                    async def __aexit__(self, *args):
                        return False

                return RedirectResp()

            class PdfResp:
                status_code = 200
                headers = {}

                def raise_for_status(self):
                    return None

                async def aiter_bytes(self):
                    yield b"%PDF-1.7 valid body"

                async def __aenter__(self):
                    return self

                async def __aexit__(self, *args):
                    return False

            return PdfResp()

    monkeypatch.setattr(httpx, "AsyncClient", RelativeRedirectClient)

    saved = asyncio.run(pdf_service.download_pdf("https://public.example.org/papers/start", "W204"))
    assert saved.endswith("W204.pdf")
    assert requested_urls == [
        "https://public.example.org/papers/start",
        "https://public.example.org/files/final.pdf",
    ]
    assert len(dns_hosts) == 2


def test_download_pdf_blocks_redirect_loop(tmp_path, monkeypatch):
    _mock_public_dns(monkeypatch)
    monkeypatch.setattr(pdf_service, "PDF_STORAGE_DIR", tmp_path)

    class LoopRedirectClient:
        def __init__(self, *args, **kwargs):
            assert kwargs.get("follow_redirects") is False

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method, url):
            class Resp:
                status_code = 302
                headers = {"location": "/loop"}

                async def __aenter__(self):
                    return self

                async def __aexit__(self, *args):
                    return False

            return Resp()

    monkeypatch.setattr(httpx, "AsyncClient", LoopRedirectClient)

    with pytest.raises(ValueError, match="Too many redirects"):
        asyncio.run(pdf_service.download_pdf("https://public.example.org/loop", "W205"))
