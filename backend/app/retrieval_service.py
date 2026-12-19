from collections.abc import Sequence
from typing import Optional

from app.embedding_service import EmbeddingProvider, GeminiEmbeddingProvider
from app.schemas import (
    EmbeddedChunk,
    PaperMetadata,
    RetrievalSearchResponse,
    TextChunk,
)
from app.vector_store import IndexMismatchError, VectorStore, create_vector_store


def _normalize_paper_metadata(paper: dict | PaperMetadata) -> PaperMetadata:
    if isinstance(paper, PaperMetadata):
        return paper
    normalized = dict(paper)
    if "paper_id" not in normalized and "id" in normalized:
        normalized["paper_id"] = normalized["id"]
    return PaperMetadata.model_validate(normalized)


def _normalize_chunk(chunk: dict | TextChunk) -> TextChunk:
    if isinstance(chunk, TextChunk):
        return chunk
    return TextChunk.model_validate(chunk)


class RetrievalService:
    """Orchestrates chunk embedding, persistent storage, and semantic top-k retrieval."""

    def __init__(
        self,
        embedding_provider: EmbeddingProvider,
        vector_store: VectorStore,
    ) -> None:
        self.embedding_provider = embedding_provider
        self.vector_store = vector_store

    def index_chunks(
        self,
        chunks: Sequence[dict | TextChunk],
        paper: Optional[dict | PaperMetadata] = None,
        replace_existing: bool = False,
    ) -> int:
        """Validate, embed, and atomically persist chunks (and optional paper metadata)."""
        normalized_paper = (
            _normalize_paper_metadata(paper) if paper is not None else None
        )

        if not chunks:
            if replace_existing and normalized_paper is not None:
                return self.vector_store.replace_paper_chunks(normalized_paper, [])
            if normalized_paper is not None:
                self.vector_store.upsert_paper(normalized_paper)
            return 0

        validated_chunks = [_normalize_chunk(chunk) for chunk in chunks]

        seen_chunk_ids: set[str] = set()
        for chunk in validated_chunks:
            if chunk.chunk_id in seen_chunk_ids:
                raise ValueError(f"Duplicate chunk_id in batch: '{chunk.chunk_id}'.")
            seen_chunk_ids.add(chunk.chunk_id)

            if (
                normalized_paper is not None
                and chunk.paper_id != normalized_paper.paper_id
            ):
                raise ValueError(
                    f"Chunk '{chunk.chunk_id}' has paper_id '{chunk.paper_id}', "
                    f"which does not match paper.paper_id '{normalized_paper.paper_id}'."
                )

        if replace_existing and normalized_paper is None:
            unique_paper_ids = {chunk.paper_id for chunk in validated_chunks}
            if len(unique_paper_ids) > 1:
                raise ValueError(
                    "replace_existing=True requires all chunks in the batch to share one paper_id."
                )

        model_id = self.embedding_provider.model_id
        embedding_dim = self.embedding_provider.dimensions

        # Check index compatibility before spending embedding API calls or persisting paper data.
        meta = self.vector_store.get_metadata()
        if meta.model_id is not None and (
            meta.model_id != model_id or meta.embedding_dim != embedding_dim
        ):
            raise IndexMismatchError(
                "Configured embedding provider does not match stored vector index. "
                f"Index uses ({meta.model_id}, {meta.embedding_dim}), "
                f"provider uses ({model_id}, {embedding_dim})."
            )

        texts = [chunk.text for chunk in validated_chunks]
        vectors = self.embedding_provider.embed_documents(texts)

        embedded_chunks = [
            EmbeddedChunk(
                chunk_id=chunk.chunk_id,
                paper_id=chunk.paper_id,
                page_number=chunk.page_number,
                chunk_index=chunk.chunk_index,
                word_count=chunk.word_count,
                text=chunk.text,
                model_id=model_id,
                embedding_dim=embedding_dim,
                embedding=vector,
            )
            for chunk, vector in zip(validated_chunks, vectors)
        ]

        if replace_existing:
            return self.vector_store.replace_paper_chunks(
                normalized_paper,
                embedded_chunks,
            )
        return self.vector_store.upsert_chunks(embedded_chunks, paper=normalized_paper)

    def reindex_paper(
        self,
        paper: dict | PaperMetadata,
        chunks: Sequence[dict | TextChunk],
    ) -> int:
        """Atomically replace a paper's metadata and indexed chunks without stale leftovers."""
        return self.index_chunks(chunks=chunks, paper=paper, replace_existing=True)

    def search(
        self,
        query: str,
        top_k: int = 5,
        min_score: Optional[float] = None,
        paper_id: Optional[str] = None,
        paper_ids: Optional[Sequence[str]] = None,
    ) -> RetrievalSearchResponse:
        """Retrieve the most semantically relevant stored chunks for a query."""
        cleaned_query = (query or "").strip()
        if not cleaned_query:
            raise ValueError("Query must not be empty or whitespace only.")
        if top_k < 1:
            raise ValueError("top_k must be at least 1.")

        meta = self.vector_store.get_metadata()
        model_id = self.embedding_provider.model_id
        embedding_dim = self.embedding_provider.dimensions

        # Short-circuit on an empty corpus so no unnecessary embedding API call is made.
        if meta.total_chunks == 0:
            return RetrievalSearchResponse(
                query=cleaned_query,
                model_id=model_id,
                embedding_dim=embedding_dim,
                total_indexed_chunks=0,
                total_results=0,
                results=[],
            )

        # Ensure query and stored chunks use the exact same model and dimension.
        if meta.model_id != model_id or meta.embedding_dim != embedding_dim:
            raise IndexMismatchError(
                "Configured embedding provider does not match stored vector index. "
                f"Index uses ({meta.model_id}, {meta.embedding_dim}), "
                f"provider uses ({model_id}, {embedding_dim})."
            )

        query_embedding = self.embedding_provider.embed_query(cleaned_query)
        results = self.vector_store.search(
            query_embedding=query_embedding,
            model_id=model_id,
            top_k=top_k,
            min_score=min_score,
            paper_id=paper_id,
            paper_ids=paper_ids,
        )

        return RetrievalSearchResponse(
            query=cleaned_query,
            model_id=model_id,
            embedding_dim=embedding_dim,
            total_indexed_chunks=meta.total_chunks,
            total_results=len(results),
            results=results,
        )


def build_default_retrieval_service() -> RetrievalService:
    """Create the default RetrievalService from application settings."""
    provider = GeminiEmbeddingProvider()
    store = create_vector_store()
    return RetrievalService(embedding_provider=provider, vector_store=store)
