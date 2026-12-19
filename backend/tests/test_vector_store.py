import math
import sqlite3

import numpy as np
import pytest

from app.schemas import EmbeddedChunk, PaperMetadata
from app.vector_store import (
    IndexMismatchError,
    SQLiteVectorStore,
    VectorStoreError,
    create_vector_store,
)


def _sample_paper(
    paper_id: str = "https://openalex.org/W1",
    title: str = "Sample Paper",
    landing_page_url: str | None = "https://example.org/landing/w1",
) -> PaperMetadata:
    return PaperMetadata(
        paper_id=paper_id,
        title=title,
        abstract="An abstract about RAG.",
        pdf_url="https://example.org/paper.pdf",
        publication_year=2025,
        doi="https://doi.org/10.1000/test",
        authors=["Alice Smith", "Bob Jones"],
        open_access=True,
        landing_page_url=landing_page_url,
    )


def _chunk(
    chunk_id: str,
    paper_id: str,
    page_number: int,
    text: str,
    embedding: list[float],
    model_id: str = "gemini-embedding-001",
    chunk_index: int = 1,
) -> EmbeddedChunk:
    return EmbeddedChunk(
        chunk_id=chunk_id,
        paper_id=paper_id,
        page_number=page_number,
        chunk_index=chunk_index,
        word_count=len(text.split()),
        text=text,
        model_id=model_id,
        embedding_dim=len(embedding),
        embedding=embedding,
    )


def test_sqlite_store_persists_across_reopen(tmp_path):
    db_file = tmp_path / "vectors.db"
    store = SQLiteVectorStore(db_path=db_file)
    paper = _sample_paper()
    store.upsert_paper(paper)
    inserted = store.upsert_chunks(
        [
            _chunk("p1_c1", paper.paper_id, 1, "retrieval augmented generation", [1.0, 0.0, 0.0, 0.0]),
            _chunk("p1_c2", paper.paper_id, 2, "transformer attention heads", [0.0, 1.0, 0.0, 0.0], chunk_index=2),
        ]
    )
    assert inserted == 2

    reopened = SQLiteVectorStore(db_path=db_file)
    meta = reopened.get_metadata()
    assert meta.model_id == "gemini-embedding-001"
    assert meta.embedding_dim == 4
    assert meta.total_papers == 1
    assert meta.total_chunks == 2
    papers = reopened.list_papers()
    assert len(papers) == 1
    assert papers[0].title == "Sample Paper"
    assert papers[0].authors == ["Alice Smith", "Bob Jones"]


def test_upsert_chunks_is_idempotent(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "vectors.db")
    chunk_v1 = _chunk("p1_c1", "W1", 1, "old text", [1.0, 0.0, 0.0, 0.0])
    chunk_v2 = _chunk("p1_c1", "W1", 1, "updated text", [0.0, 1.0, 0.0, 0.0])

    store.upsert_chunks([chunk_v1])
    store.upsert_chunks([chunk_v2])

    assert store.count_chunks() == 1
    hits = store.search([0.0, 1.0, 0.0, 0.0], model_id="gemini-embedding-001", top_k=1)
    assert len(hits) == 1
    assert hits[0].text == "updated text"
    assert math.isclose(hits[0].score, 1.0, rel_tol=1e-5)


def test_search_ranking_filters_and_provenance(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "vectors.db")
    store.upsert_paper(_sample_paper("W1", "Paper One"))
    store.upsert_paper(_sample_paper("W2", "Paper Two"))

    store.upsert_chunks(
        [
            _chunk("c1", "W1", 1, "exact match", [1.0, 0.0, 0.0]),
            _chunk("c2", "W2", 3, "partial match", [0.8, 0.6, 0.0]),
            _chunk("c3", "W1", 5, "orthogonal", [0.0, 0.0, 1.0]),
        ]
    )

    hits = store.search([1.0, 0.0, 0.0], model_id="gemini-embedding-001", top_k=3)
    assert [h.chunk_id for h in hits] == ["c1", "c2", "c3"]
    assert math.isclose(hits[0].score, 1.0, rel_tol=1e-5)
    assert math.isclose(hits[1].score, 0.8, rel_tol=1e-5)
    assert math.isclose(hits[2].score, 0.0, abs_tol=1e-5)
    assert hits[0].paper_title == "Paper One"
    assert hits[1].page_number == 3
    assert hits[1].paper_title == "Paper Two"

    filtered = store.search(
        [1.0, 0.0, 0.0],
        model_id="gemini-embedding-001",
        top_k=5,
        min_score=0.5,
        paper_id="W2",
    )
    assert [h.chunk_id for h in filtered] == ["c2"]


def test_search_empty_corpus_returns_empty(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "vectors.db")
    assert store.search([1.0, 0.0, 0.0], model_id="gemini-embedding-001", top_k=5) == []


def test_rejects_model_and_dimension_mismatch(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "vectors.db")
    store.upsert_chunks([_chunk("c1", "W1", 1, "hello world", [1.0, 0.0, 0.0, 0.0])])

    with pytest.raises(IndexMismatchError):
        store.upsert_chunks(
            [_chunk("c2", "W1", 1, "different model", [1.0, 0.0, 0.0, 0.0], model_id="other-model")]
        )

    with pytest.raises(IndexMismatchError):
        store.upsert_chunks([_chunk("c3", "W1", 1, "different dim", [1.0, 0.0])])

    with pytest.raises(IndexMismatchError):
        store.search([1.0, 0.0, 0.0, 0.0], model_id="other-model", top_k=1)

    with pytest.raises(IndexMismatchError):
        store.search([1.0, 0.0], model_id="gemini-embedding-001", top_k=1)


def test_invalid_vectors_and_top_k_rejected(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "vectors.db")

    with pytest.raises(VectorStoreError):
        store.upsert_chunks([_chunk("c1", "W1", 1, "bad vector", [1.0, float("nan")])])

    with pytest.raises(VectorStoreError):
        store.search([0.0, 0.0], model_id="gemini-embedding-001", top_k=1)

    with pytest.raises(ValueError):
        store.search([1.0, 0.0], model_id="gemini-embedding-001", top_k=0)


def test_factory_postgres_raises_clear_not_implemented():
    with pytest.raises(NotImplementedError, match="schema_pgvector.sql"):
        create_vector_store(backend="postgres")


def test_search_returns_landing_page_url(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "landing.db")
    paper = _sample_paper("W1", "Landing Page Paper", landing_page_url="https://doi.org/10.1000/landing")
    store.upsert_chunks(
        [_chunk("c1", "W1", 1, "semantic search", [1.0, 0.0, 0.0])],
        paper=paper,
    )

    hits = store.search([1.0, 0.0, 0.0], model_id="gemini-embedding-001", top_k=1)
    assert len(hits) == 1
    assert hits[0].landing_page_url == "https://doi.org/10.1000/landing"


def test_cosine_similarity_handles_large_float32_vectors_without_overflow(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "large.db")
    store.upsert_chunks(
        [
            _chunk("c1", "W1", 1, "large parallel", [1e20, 0.0, 0.0]),
            _chunk("c2", "W1", 2, "large orthogonal", [0.0, 1e20, 0.0], chunk_index=2),
        ]
    )

    hits = store.search([1e20, 0.0, 0.0], model_id="gemini-embedding-001", top_k=2)
    assert [h.chunk_id for h in hits] == ["c1", "c2"]
    assert math.isclose(hits[0].score, 1.0, rel_tol=1e-5)
    assert math.isclose(hits[1].score, 0.0, abs_tol=1e-5)


def test_search_rejects_corrupted_embedding_blobs_and_dims(tmp_path):
    db_file = tmp_path / "corrupt.db"
    store = SQLiteVectorStore(db_path=db_file)
    store.upsert_chunks([_chunk("c1", "W1", 1, "valid chunk", [1.0, 0.0, 0.0, 0.0])])

    # Truncated BLOB bytes
    with sqlite3.connect(str(db_file)) as conn:
        conn.execute("UPDATE chunks SET embedding_blob = ? WHERE chunk_id = 'c1'", (b"\x00\x01\x02",))
    with pytest.raises(VectorStoreError, match="Corrupted embedding BLOB"):
        store.search([1.0, 0.0, 0.0, 0.0], model_id="gemini-embedding-001", top_k=1)

    # Mismatched per-row embedding_dim
    valid_blob = np.asarray([1.0, 0.0, 0.0, 0.0], dtype=np.float32).tobytes()
    with sqlite3.connect(str(db_file)) as conn:
        conn.execute(
            "UPDATE chunks SET embedding_blob = ?, embedding_dim = 8 WHERE chunk_id = 'c1'",
            (valid_blob,),
        )
    with pytest.raises(VectorStoreError, match="stored embedding_dim"):
        store.search([1.0, 0.0, 0.0, 0.0], model_id="gemini-embedding-001", top_k=1)

    # Non-finite stored vector (NaN)
    nan_blob = np.asarray([float("nan"), 0.0, 0.0, 0.0], dtype=np.float32).tobytes()
    with sqlite3.connect(str(db_file)) as conn:
        conn.execute(
            "UPDATE chunks SET embedding_blob = ?, embedding_dim = 4 WHERE chunk_id = 'c1'",
            (nan_blob,),
        )
    with pytest.raises(VectorStoreError, match="NaN or infinite"):
        store.search([1.0, 0.0, 0.0, 0.0], model_id="gemini-embedding-001", top_k=1)


def test_replace_and_delete_paper_chunks_removes_stale_chunks(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "reindex.db")
    p1 = _sample_paper("W1", "Paper One")
    p2 = _sample_paper("W2", "Paper Two")

    store.replace_paper_chunks(
        p1,
        [
            _chunk("W1_c1", "W1", 1, "old one", [1.0, 0.0, 0.0]),
            _chunk("W1_c2", "W1", 2, "old two", [0.8, 0.2, 0.0], chunk_index=2),
            _chunk("W1_c3", "W1", 3, "old three", [0.0, 1.0, 0.0], chunk_index=3),
        ],
    )
    store.replace_paper_chunks(p2, [_chunk("W2_c1", "W2", 1, "other paper", [0.0, 0.0, 1.0])])
    assert store.count_chunks() == 4

    # Re-index W1 with fewer chunks — stale W1_c2 and W1_c3 must be gone, W2 untouched
    replaced = store.replace_paper_chunks(
        _sample_paper("W1", "Paper One Updated"),
        [_chunk("W1_c1", "W1", 1, "new one", [1.0, 0.0, 0.0])],
    )
    assert replaced == 1
    assert store.count_chunks() == 2

    hits = store.search([1.0, 0.0, 0.0], model_id="gemini-embedding-001", top_k=10, paper_id="W1")
    assert [h.chunk_id for h in hits] == ["W1_c1"]
    assert hits[0].paper_title == "Paper One Updated"
    assert hits[0].text == "new one"

    deleted = store.delete_paper_chunks("W2")
    assert deleted == 1
    assert store.count_chunks() == 1


def test_duplicate_chunk_ids_in_batch_rejected(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "dups.db")
    dup_chunks = [
        _chunk("dup_c1", "W1", 1, "first", [1.0, 0.0, 0.0]),
        _chunk("dup_c1", "W1", 1, "second", [0.0, 1.0, 0.0]),
    ]
    with pytest.raises(ValueError, match="Duplicate chunk_id"):
        store.upsert_chunks(dup_chunks, paper=_sample_paper("W1"))
    assert store.count_chunks() == 0
    assert store.list_papers() == []


def test_upsert_chunks_mismatch_leaves_no_orphan_paper(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "orphan.db")
    store.upsert_chunks(
        [_chunk("W1_c1", "W1", 1, "initial", [1.0, 0.0, 0.0, 0.0])],
        paper=_sample_paper("W1"),
    )

    with pytest.raises(IndexMismatchError):
        store.upsert_chunks(
            [_chunk("W2_c1", "W2", 1, "mismatch", [1.0, 0.0], model_id="other-model")],
            paper=_sample_paper("W2"),
        )

    assert [p.paper_id for p in store.list_papers()] == ["W1"]
    assert store.count_chunks() == 1
