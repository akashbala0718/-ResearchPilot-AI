from collections.abc import Sequence
import logging
from typing import Any, Callable
from urllib.parse import urlparse

import httpx

from app.chunking_service import create_chunks
from app.config import settings
from app.embedding_service import (
    EmbeddingConfigurationError,
    EmbeddingError,
    EmbeddingQuotaError,
    GeminiEmbeddingProvider,
)
from app.pdf_service import download_pdf, extract_text_from_pdf
from app.research_service import canonical_openalex_url, fetch_paper_by_id
from app.retrieval_service import RetrievalService
from app.schemas import (
    CorpusDeleteResponse,
    CorpusIngestResponse,
    CorpusPaperItem,
    CorpusPapersResponse,
    PaperIngestResult,
    PaperMetadata,
)
from app.vector_store import IndexMismatchError, VectorStore, create_vector_store


logger = logging.getLogger(__name__)
_OPENALEX_METADATA_HOST_URL = "https://api.openalex.org"


class PaperNotFoundError(Exception):
    """Raised when a requested paper does not exist in the corpus."""


def _redact_secrets(text: str) -> str:
    redacted = text
    for secret in (settings.OPENALEX_API_KEY, settings.GEMINI_API_KEY):
        if secret and secret.strip() and secret in redacted:
            redacted = redacted.replace(secret, "[REDACTED]")
    return redacted


def _sanitize_hostname(raw_url: str | None) -> str | None:
    if not raw_url:
        return None
    try:
        parsed = urlparse(raw_url)
    except ValueError:
        return None
    host = parsed.hostname
    if not host:
        return None
    cleaned = "".join(ch for ch in host.strip().lower() if ch.isprintable())
    if not cleaned:
        return None
    return _redact_secrets(cleaned)


def _extract_sanitized_host(
    exc: Exception,
    fallback_url: str | None = None,
) -> str:
    req_url = None
    try:
        request = getattr(exc, "request", None)
        if request is not None:
            req_url = getattr(request, "url", None)
    except RuntimeError:
        # httpx raises RuntimeError when accessing .request before it is set.
        req_url = None
    host = _sanitize_hostname(str(req_url) if req_url is not None else None)
    if host is None:
        host = _sanitize_hostname(fallback_url)
    return host or "unknown"


def _safe_error_message(
    exc: Exception,
    stage: str | None = None,
    fallback_url: str | None = None,
) -> str:
    if isinstance(exc, httpx.HTTPStatusError):
        status = getattr(getattr(exc, "response", None), "status_code", "unknown")
        return f"Upstream HTTP error (status {status})."
    if isinstance(exc, httpx.RequestError):
        exc_class = type(exc).__name__
        host = _extract_sanitized_host(exc, fallback_url=fallback_url)
        if stage:
            return _redact_secrets(
                f"Network error during {stage} ({exc_class}) contacting {host}."
            )
        return _redact_secrets(f"Network error ({exc_class}) contacting {host}.")
    return _redact_secrets(str(exc)) or "Ingestion failed."


def _paper_dict_to_metadata(paper: dict, fallback_paper_id: str) -> PaperMetadata:
    return PaperMetadata(
        paper_id=str(paper.get("id") or paper.get("paper_id") or fallback_paper_id),
        title=paper.get("title"),
        abstract=paper.get("abstract"),
        pdf_url=paper.get("pdf_url"),
        publication_year=paper.get("publication_year"),
        doi=paper.get("doi"),
        authors=list(paper.get("authors") or []),
        open_access=paper.get("open_access"),
        landing_page_url=paper.get("landing_page_url"),
    )


class CorpusService:
    """Orchestrates listing, SSRF-safe OpenAlex ingestion, and atomic deletion."""

    def __init__(
        self,
        vector_store: VectorStore,
        retrieval_service: RetrievalService | None = None,
        fetch_paper_fn: Callable[..., Any] = fetch_paper_by_id,
        download_pdf_fn: Callable[..., Any] = download_pdf,
        extract_pdf_fn: Callable[..., Any] = extract_text_from_pdf,
        create_chunks_fn: Callable[..., Any] = create_chunks,
    ) -> None:
        self.vector_store = vector_store
        self.retrieval_service = retrieval_service
        self.fetch_paper_fn = fetch_paper_fn
        self.download_pdf_fn = download_pdf_fn
        self.extract_pdf_fn = extract_pdf_fn
        self.create_chunks_fn = create_chunks_fn

    def _require_retrieval_service(self) -> RetrievalService:
        if self.retrieval_service is None:
            provider = GeminiEmbeddingProvider()
            self.retrieval_service = RetrievalService(
                embedding_provider=provider,
                vector_store=self.vector_store,
            )
        return self.retrieval_service

    def list_corpus_papers(self) -> CorpusPapersResponse:
        meta = self.vector_store.get_metadata()
        papers = self.vector_store.list_papers()
        counts = self.vector_store.get_paper_chunk_counts()

        items = [
            CorpusPaperItem(
                paper_id=p.paper_id,
                title=p.title,
                abstract=p.abstract,
                pdf_url=p.pdf_url,
                landing_page_url=p.landing_page_url,
                publication_year=p.publication_year,
                doi=p.doi,
                authors=list(p.authors),
                open_access=p.open_access,
                chunk_count=counts.get(p.paper_id, 0),
            )
            for p in papers
        ]

        return CorpusPapersResponse(
            total_papers=meta.total_papers,
            total_chunks=meta.total_chunks,
            embedding_model=meta.model_id,
            embedding_dim=meta.embedding_dim,
            llm_model=settings.LLM_MODEL,
            papers=items,
        )

    async def ingest_papers(
        self,
        paper_ids: Sequence[str],
        force_reindex: bool = False,
    ) -> CorpusIngestResponse:
        # Normalize and deduplicate OpenAlex IDs in order so each unique paper runs once.
        unique_ids: list[str] = []
        seen: set[str] = set()
        for raw_id in paper_ids:
            canonical = canonical_openalex_url(raw_id)
            if canonical not in seen:
                seen.add(canonical)
                unique_ids.append(canonical)

        if not unique_ids:
            raise ValueError("At least one valid OpenAlex paper ID must be provided.")

        retrieval = self._require_retrieval_service()
        existing_counts = self.vector_store.get_paper_chunk_counts()
        existing_titles = {
            p.paper_id: p.title for p in self.vector_store.list_papers()
        }

        results: list[PaperIngestResult] = []
        ingested_count = 0
        skipped_count = 0
        failed_count = 0

        for paper_id in unique_ids:
            if not force_reindex and existing_counts.get(paper_id, 0) > 0:
                skipped_count += 1
                results.append(
                    PaperIngestResult(
                        paper_id=paper_id,
                        title=existing_titles.get(paper_id),
                        status="skipped_duplicate",
                        pages_extracted=0,
                        chunks_indexed=existing_counts[paper_id],
                        message=(
                            "Paper is already indexed in the corpus. "
                            "Set force_reindex=true to re-index."
                        ),
                    )
                )
                continue

            paper_title: str | None = None
            stage = "openalex_metadata"
            current_pdf_url: str | None = None
            try:
                # Resolve metadata and PDF URL exclusively from OpenAlex (never client input).
                paper_dict = await self.fetch_paper_fn(paper_id)
                paper_meta = _paper_dict_to_metadata(paper_dict, fallback_paper_id=paper_id)
                paper_title = paper_meta.title

                if paper_meta.open_access is False:
                    failed_count += 1
                    results.append(
                        PaperIngestResult(
                            paper_id=paper_meta.paper_id,
                            title=paper_title,
                            status="failed",
                            message="Paper is not open access.",
                            error="Paper is not marked open access in OpenAlex.",
                        )
                    )
                    continue

                if not paper_meta.pdf_url:
                    failed_count += 1
                    results.append(
                        PaperIngestResult(
                            paper_id=paper_meta.paper_id,
                            title=paper_title,
                            status="failed",
                            message="No open-access PDF URL available.",
                            error="OpenAlex did not provide an open-access PDF URL.",
                        )
                    )
                    continue

                stage = "pdf_download"
                current_pdf_url = paper_meta.pdf_url
                pdf_path = await self.download_pdf_fn(
                    pdf_url=paper_meta.pdf_url,
                    paper_id=paper_meta.paper_id,
                )

                stage = "pdf_extract"
                extracted = self.extract_pdf_fn(pdf_path)
                pages = list((extracted or {}).get("pages") or [])
                pages_extracted = int((extracted or {}).get("total_pages", len(pages)))

                stage = "chunking"
                chunk_data = self.create_chunks_fn(
                    pages=pages,
                    paper_id=paper_meta.paper_id,
                    chunk_size=500,
                    overlap=50,
                )
                chunks = list((chunk_data or {}).get("chunks") or [])
                if not chunks:
                    failed_count += 1
                    results.append(
                        PaperIngestResult(
                            paper_id=paper_meta.paper_id,
                            title=paper_title,
                            status="failed",
                            pages_extracted=pages_extracted,
                            message="No extractable text found in PDF.",
                            error="PDF contained no extractable text chunks.",
                        )
                    )
                    continue

                stage = "embedding_index"
                indexed = retrieval.reindex_paper(paper=paper_meta, chunks=chunks)
                ingested_count += 1
                results.append(
                    PaperIngestResult(
                        paper_id=paper_meta.paper_id,
                        title=paper_title,
                        status="ingested",
                        pages_extracted=pages_extracted,
                        chunks_indexed=indexed,
                        message=(
                            f"Indexed {indexed} chunk(s) from {pages_extracted} page(s)."
                        ),
                    )
                )
            except (
                EmbeddingConfigurationError,
                EmbeddingQuotaError,
                IndexMismatchError,
            ):
                # Propagate index-wide configuration/quota/mismatch failures to HTTP layer.
                raise
            except (EmbeddingError, httpx.HTTPError, ValueError, RuntimeError, OSError) as exc:
                fallback_url = (
                    _OPENALEX_METADATA_HOST_URL
                    if stage == "openalex_metadata"
                    else current_pdf_url
                    if stage == "pdf_download"
                    else None
                )
                sanitized_host = (
                    _extract_sanitized_host(exc, fallback_url=fallback_url)
                    if isinstance(exc, httpx.HTTPError)
                    else None
                )
                logger.warning(
                    "Paper ingestion failed (paper_id=%s, stage=%s, exception=%s, host=%s)",
                    _redact_secrets(paper_id),
                    stage,
                    type(exc).__name__,
                    sanitized_host or "n/a",
                    extra={
                        "paper_id": _redact_secrets(paper_id),
                        "stage": stage,
                        "exception_class": type(exc).__name__,
                        "host": sanitized_host,
                    },
                )
                failed_count += 1
                results.append(
                    PaperIngestResult(
                        paper_id=paper_id,
                        title=paper_title,
                        status="failed",
                        message="Paper ingestion failed.",
                        error=_safe_error_message(
                            exc,
                            stage=stage,
                            fallback_url=fallback_url,
                        ),
                    )
                )

        meta = self.vector_store.get_metadata()
        return CorpusIngestResponse(
            results=results,
            ingested_count=ingested_count,
            skipped_duplicate_count=skipped_count,
            failed_count=failed_count,
            total_papers=meta.total_papers,
            total_chunks=meta.total_chunks,
        )

    def delete_paper(self, paper_id: str) -> CorpusDeleteResponse:
        cleaned_id = (paper_id or "").strip()
        if not cleaned_id:
            raise ValueError("paper_id must not be empty or whitespace only.")

        paper_deleted, chunks_deleted = self.vector_store.delete_paper(cleaned_id)
        if not paper_deleted and chunks_deleted == 0:
            raise PaperNotFoundError(f"Paper '{cleaned_id}' was not found in the corpus.")

        meta = self.vector_store.get_metadata()
        return CorpusDeleteResponse(
            paper_id=cleaned_id,
            deleted=True,
            deleted_chunks=chunks_deleted,
            total_papers=meta.total_papers,
            total_chunks=meta.total_chunks,
        )


def build_default_corpus_service(require_embeddings: bool = False) -> CorpusService:
    store = create_vector_store()
    retrieval = None
    if require_embeddings:
        provider = GeminiEmbeddingProvider()
        retrieval = RetrievalService(embedding_provider=provider, vector_store=store)
    return CorpusService(vector_store=store, retrieval_service=retrieval)
