from abc import ABC, abstractmethod
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
from typing import Optional

import numpy as np

from app.config import resolve_backend_path, settings
from app.schemas import (
    EmbeddedChunk,
    PaperMetadata,
    RetrievalResult,
    VectorStoreMetadata,
)


class VectorStoreError(Exception):
    """Base error for vector storage operations."""


class IndexMismatchError(VectorStoreError):
    """Raised when embedding model ID or dimension does not match the stored index."""


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _validate_vector(values: Sequence[float], expected_dim: Optional[int] = None) -> np.ndarray:
    try:
        if any(
            isinstance(item, bool) or not isinstance(item, (int, float, np.integer, np.floating))
            for item in values
        ):
            raise VectorStoreError("Embedding vector must contain only numeric values.")
        arr64 = np.asarray(values, dtype=np.float64)
    except VectorStoreError:
        raise
    except (TypeError, ValueError):
        raise VectorStoreError("Embedding vector must contain only numeric values.") from None

    if arr64.ndim != 1 or arr64.size == 0:
        raise VectorStoreError("Embedding vector must be a non-empty 1D sequence.")
    if expected_dim is not None and arr64.size != expected_dim:
        raise IndexMismatchError(
            f"Embedding dimension mismatch: expected {expected_dim}, got {arr64.size}."
        )
    if not np.all(np.isfinite(arr64)):
        raise VectorStoreError("Embedding vector contains NaN or infinite values.")

    with np.errstate(over="ignore"):
        arr32 = np.ascontiguousarray(arr64, dtype=np.float32)
    if not np.all(np.isfinite(arr32)):
        raise VectorStoreError("Embedding vector overflows float32 representation.")
    return arr32


class VectorStore(ABC):
    """Modular vector store interface so PostgreSQL + pgvector can be swapped in later."""

    @abstractmethod
    def upsert_paper(self, paper: PaperMetadata) -> None:
        """Insert or update normalized paper metadata."""

    @abstractmethod
    def upsert_chunks(
        self,
        chunks: Sequence[EmbeddedChunk],
        paper: Optional[PaperMetadata] = None,
    ) -> int:
        """Insert or update embedded chunks (optionally with paper metadata atomically)."""

    @abstractmethod
    def delete_paper_chunks(self, paper_id: str) -> int:
        """Delete all stored chunks belonging to paper_id and return the deleted count."""

    @abstractmethod
    def delete_paper(self, paper_id: str) -> tuple[bool, int]:
        """Atomically delete a paper and all its chunks. Returns (paper_deleted, chunks_deleted)."""

    @abstractmethod
    def get_paper_chunk_counts(self) -> dict[str, int]:
        """Return mapping of paper_id -> stored chunk count."""

    @abstractmethod
    def replace_paper_chunks(
        self,
        paper: Optional[PaperMetadata],
        chunks: Sequence[EmbeddedChunk],
    ) -> int:
        """Atomically replace all chunks for a paper (and upsert paper metadata if given)."""

    @abstractmethod
    def search(
        self,
        query_embedding: Sequence[float],
        model_id: str,
        top_k: int = 5,
        min_score: Optional[float] = None,
        paper_id: Optional[str] = None,
        paper_ids: Optional[Sequence[str]] = None,
    ) -> list[RetrievalResult]:
        """Return top-k semantically similar chunks with full provenance."""

    @abstractmethod
    def get_metadata(self) -> VectorStoreMetadata:
        """Return active model ID, vector dimension, and record counts."""

    @abstractmethod
    def count_chunks(self) -> int:
        """Return the total number of stored chunks."""

    @abstractmethod
    def list_papers(self) -> list[PaperMetadata]:
        """Return all stored papers ordered by title/ID."""


class SQLiteVectorStore(VectorStore):
    """Persistent MVP vector store backed by SQLite + exact float64 cosine similarity."""

    def __init__(self, db_path: Optional[str | Path] = None) -> None:
        raw_path = settings.VECTOR_DB_PATH if db_path is None else db_path
        self.db_path = resolve_backend_path(raw_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA foreign_keys = ON;")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL;")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS index_meta (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    model_id TEXT NOT NULL,
                    embedding_dim INTEGER NOT NULL CHECK (embedding_dim > 0),
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS papers (
                    paper_id TEXT PRIMARY KEY,
                    title TEXT,
                    abstract TEXT,
                    pdf_url TEXT,
                    publication_year INTEGER,
                    doi TEXT,
                    authors_json TEXT NOT NULL DEFAULT '[]',
                    open_access INTEGER,
                    landing_page_url TEXT,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS chunks (
                    chunk_id TEXT PRIMARY KEY,
                    paper_id TEXT NOT NULL,
                    page_number INTEGER NOT NULL CHECK (page_number >= 1),
                    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 1),
                    word_count INTEGER NOT NULL CHECK (word_count >= 1),
                    text TEXT NOT NULL,
                    model_id TEXT NOT NULL,
                    embedding_dim INTEGER NOT NULL CHECK (embedding_dim > 0),
                    embedding_blob BLOB NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_chunks_paper_id ON chunks(paper_id);
                """
            )

    def _get_index_meta_row(self, conn: sqlite3.Connection) -> Optional[sqlite3.Row]:
        return conn.execute(
            "SELECT model_id, embedding_dim FROM index_meta WHERE id = 1;"
        ).fetchone()

    def _ensure_index_meta(
        self,
        conn: sqlite3.Connection,
        model_id: str,
        embedding_dim: int,
        now: str,
    ) -> None:
        meta_row = self._get_index_meta_row(conn)
        if meta_row is None:
            conn.execute(
                """
                INSERT INTO index_meta (id, model_id, embedding_dim, updated_at)
                VALUES (1, ?, ?, ?);
                """,
                (model_id, embedding_dim, now),
            )
            return

        if meta_row["model_id"] != model_id or meta_row["embedding_dim"] != embedding_dim:
            raise IndexMismatchError(
                "Cannot mix embeddings from different models or dimensions. "
                f"Index uses ({meta_row['model_id']}, {meta_row['embedding_dim']}), "
                f"got ({model_id}, {embedding_dim})."
            )

    @staticmethod
    def _upsert_paper_row(conn: sqlite3.Connection, paper: PaperMetadata, now: str) -> None:
        open_access_int: Optional[int]
        if paper.open_access is None:
            open_access_int = None
        else:
            open_access_int = 1 if paper.open_access else 0

        conn.execute(
            """
            INSERT INTO papers (
                paper_id, title, abstract, pdf_url, publication_year,
                doi, authors_json, open_access, landing_page_url, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(paper_id) DO UPDATE SET
                title = excluded.title,
                abstract = excluded.abstract,
                pdf_url = excluded.pdf_url,
                publication_year = excluded.publication_year,
                doi = excluded.doi,
                authors_json = excluded.authors_json,
                open_access = excluded.open_access,
                landing_page_url = excluded.landing_page_url,
                updated_at = excluded.updated_at;
            """,
            (
                paper.paper_id,
                paper.title,
                paper.abstract,
                paper.pdf_url,
                paper.publication_year,
                paper.doi,
                json.dumps(paper.authors),
                open_access_int,
                paper.landing_page_url,
                now,
            ),
        )

    @staticmethod
    def _prepare_chunk_rows(
        chunks: Sequence[EmbeddedChunk],
        now: str,
        expected_paper_id: Optional[str] = None,
    ) -> tuple[str, int, list[tuple]]:
        target_model_id = chunks[0].model_id
        target_dim = chunks[0].embedding_dim
        seen_chunk_ids: set[str] = set()
        prepared_rows: list[tuple] = []

        for chunk in chunks:
            if chunk.chunk_id in seen_chunk_ids:
                raise ValueError(f"Duplicate chunk_id in batch: '{chunk.chunk_id}'.")
            seen_chunk_ids.add(chunk.chunk_id)

            if expected_paper_id is not None and chunk.paper_id != expected_paper_id:
                raise ValueError(
                    f"Chunk '{chunk.chunk_id}' has paper_id '{chunk.paper_id}', "
                    f"expected '{expected_paper_id}'."
                )

            if chunk.model_id != target_model_id or chunk.embedding_dim != target_dim:
                raise IndexMismatchError(
                    "All chunks in a batch must share the same model_id and embedding_dim."
                )

            vector = _validate_vector(chunk.embedding, expected_dim=target_dim)
            prepared_rows.append(
                (
                    chunk.chunk_id,
                    chunk.paper_id,
                    chunk.page_number,
                    chunk.chunk_index,
                    chunk.word_count,
                    chunk.text,
                    chunk.model_id,
                    chunk.embedding_dim,
                    vector.tobytes(),
                    now,
                )
            )

        return target_model_id, target_dim, prepared_rows

    @staticmethod
    def _insert_chunk_rows(conn: sqlite3.Connection, prepared_rows: list[tuple]) -> None:
        conn.executemany(
            """
            INSERT INTO chunks (
                chunk_id, paper_id, page_number, chunk_index, word_count,
                text, model_id, embedding_dim, embedding_blob, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(chunk_id) DO UPDATE SET
                paper_id = excluded.paper_id,
                page_number = excluded.page_number,
                chunk_index = excluded.chunk_index,
                word_count = excluded.word_count,
                text = excluded.text,
                model_id = excluded.model_id,
                embedding_dim = excluded.embedding_dim,
                embedding_blob = excluded.embedding_blob,
                created_at = excluded.created_at;
            """,
            prepared_rows,
        )

    def upsert_paper(self, paper: PaperMetadata) -> None:
        with self._connect() as conn:
            self._upsert_paper_row(conn, paper, _utc_now_iso())

    def upsert_chunks(
        self,
        chunks: Sequence[EmbeddedChunk],
        paper: Optional[PaperMetadata] = None,
    ) -> int:
        now = _utc_now_iso()
        if not chunks:
            if paper is not None:
                with self._connect() as conn:
                    self._upsert_paper_row(conn, paper, now)
            return 0

        expected_paper_id = paper.paper_id if paper is not None else None
        target_model_id, target_dim, prepared_rows = self._prepare_chunk_rows(
            chunks,
            now=now,
            expected_paper_id=expected_paper_id,
        )

        with self._connect() as conn:
            # Verify index compatibility before writing paper or chunk rows.
            self._ensure_index_meta(conn, target_model_id, target_dim, now)
            if paper is not None:
                self._upsert_paper_row(conn, paper, now)
            self._insert_chunk_rows(conn, prepared_rows)

        return len(prepared_rows)

    def delete_paper_chunks(self, paper_id: str) -> int:
        if not paper_id or not paper_id.strip():
            raise ValueError("paper_id must not be empty.")
        with self._connect() as conn:
            cursor = conn.execute("DELETE FROM chunks WHERE paper_id = ?;", (paper_id,))
            return int(cursor.rowcount)

    def delete_paper(self, paper_id: str) -> tuple[bool, int]:
        if not paper_id or not paper_id.strip():
            raise ValueError("paper_id must not be empty.")
        with self._connect() as conn:
            chunks_cursor = conn.execute("DELETE FROM chunks WHERE paper_id = ?;", (paper_id,))
            paper_cursor = conn.execute("DELETE FROM papers WHERE paper_id = ?;", (paper_id,))
            return (paper_cursor.rowcount > 0, int(chunks_cursor.rowcount))

    def get_paper_chunk_counts(self) -> dict[str, int]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT paper_id, COUNT(*) AS chunk_count FROM chunks GROUP BY paper_id;"
            ).fetchall()
        return {str(row["paper_id"]): int(row["chunk_count"]) for row in rows}

    def replace_paper_chunks(
        self,
        paper: Optional[PaperMetadata],
        chunks: Sequence[EmbeddedChunk],
    ) -> int:
        now = _utc_now_iso()

        if paper is not None:
            target_paper_id = paper.paper_id
        elif chunks:
            target_paper_id = chunks[0].paper_id
        else:
            return 0

        if not target_paper_id or not target_paper_id.strip():
            raise ValueError("paper_id must not be empty.")

        prepared_rows: list[tuple] = []
        target_model_id: Optional[str] = None
        target_dim: Optional[int] = None
        if chunks:
            target_model_id, target_dim, prepared_rows = self._prepare_chunk_rows(
                chunks,
                now=now,
                expected_paper_id=target_paper_id,
            )

        with self._connect() as conn:
            if target_model_id is not None and target_dim is not None:
                # Check compatibility before mutating paper or deleting existing chunks.
                self._ensure_index_meta(conn, target_model_id, target_dim, now)
            if paper is not None:
                self._upsert_paper_row(conn, paper, now)
            conn.execute("DELETE FROM chunks WHERE paper_id = ?;", (target_paper_id,))
            if prepared_rows:
                self._insert_chunk_rows(conn, prepared_rows)

        return len(prepared_rows)

    def search(
        self,
        query_embedding: Sequence[float],
        model_id: str,
        top_k: int = 5,
        min_score: Optional[float] = None,
        paper_id: Optional[str] = None,
        paper_ids: Optional[Sequence[str]] = None,
    ) -> list[RetrievalResult]:
        if top_k < 1:
            raise ValueError("top_k must be at least 1.")
        if min_score is not None and not math.isfinite(min_score):
            raise ValueError("min_score must be a finite number.")

        query_vec = _validate_vector(query_embedding).astype(np.float64)
        query_norm = float(np.linalg.norm(query_vec))
        if query_norm == 0.0 or not math.isfinite(query_norm):
            raise VectorStoreError("Query embedding vector has zero or non-finite norm.")

        with self._connect() as conn:
            meta_row = self._get_index_meta_row(conn)
            if meta_row is None:
                return []

            index_model_id = str(meta_row["model_id"])
            index_dim = int(meta_row["embedding_dim"])

            if index_model_id != model_id:
                raise IndexMismatchError(
                    f"Query model '{model_id}' does not match index model '{index_model_id}'."
                )
            if query_vec.size != index_dim:
                raise IndexMismatchError(
                    f"Query embedding dimension {query_vec.size} does not match "
                    f"index dimension {index_dim}."
                )

            sql = """
                SELECT
                    c.chunk_id,
                    c.paper_id,
                    c.page_number,
                    c.chunk_index,
                    c.word_count,
                    c.text,
                    c.model_id,
                    c.embedding_dim,
                    c.embedding_blob,
                    p.title AS paper_title,
                    p.doi AS doi,
                    p.pdf_url AS pdf_url,
                    p.landing_page_url AS landing_page_url,
                    p.publication_year AS publication_year,
                    p.authors_json AS authors_json
                FROM chunks c
                LEFT JOIN papers p ON p.paper_id = c.paper_id
            """
            where_clauses: list[str] = []
            params: list[str] = []
            if paper_id is not None:
                where_clauses.append("c.paper_id = ?")
                params.append(paper_id)
            if paper_ids is not None:
                cleaned_ids = [pid for pid in paper_ids if pid and pid.strip()]
                if not cleaned_ids:
                    return []
                placeholders = ", ".join("?" for _ in cleaned_ids)
                where_clauses.append(f"c.paper_id IN ({placeholders})")
                params.extend(cleaned_ids)
            if where_clauses:
                sql += " WHERE " + " AND ".join(where_clauses)

            rows = conn.execute(sql, params).fetchall()

        if not rows:
            return []

        expected_bytes = index_dim * 4
        vectors64: list[np.ndarray] = []
        for row in rows:
            chunk_id = row["chunk_id"]
            row_dim = int(row["embedding_dim"])
            if row_dim != index_dim:
                raise VectorStoreError(
                    f"Corrupted chunk '{chunk_id}': stored embedding_dim {row_dim} "
                    f"does not match index dimension {index_dim}."
                )
            blob = row["embedding_blob"]
            if not isinstance(blob, (bytes, bytearray, memoryview)) or len(blob) != expected_bytes:
                actual_len = 0 if blob is None else len(blob)
                raise VectorStoreError(
                    f"Corrupted embedding BLOB for chunk '{chunk_id}': "
                    f"expected {expected_bytes} bytes, got {actual_len}."
                )
            vec64 = np.frombuffer(blob, dtype=np.float32, count=index_dim).astype(np.float64)
            if not np.all(np.isfinite(vec64)):
                raise VectorStoreError(
                    f"Corrupted embedding vector for chunk '{chunk_id}': "
                    "contains NaN or infinite values."
                )
            vectors64.append(vec64)

        matrix = np.vstack(vectors64)

        # Compute exact cosine similarity in float64 to avoid float32 norm overflow.
        doc_norms = np.linalg.norm(matrix, axis=1)
        safe_norms = np.where(doc_norms == 0.0, 1.0, doc_norms)
        scores = (matrix @ query_vec) / (safe_norms * query_norm)
        scores = np.where(doc_norms == 0.0, -1.0, scores)
        if not np.all(np.isfinite(scores)):
            raise VectorStoreError("Computed cosine similarity contains non-finite values.")
        scores = np.clip(scores, -1.0, 1.0)

        ranked_indices = sorted(
            range(len(rows)),
            key=lambda idx: (-float(scores[idx]), rows[idx]["chunk_id"]),
        )

        results: list[RetrievalResult] = []
        for idx in ranked_indices:
            score = float(scores[idx])
            if min_score is not None and score < min_score:
                continue

            row = rows[idx]
            authors_raw = row["authors_json"]
            authors = json.loads(authors_raw) if authors_raw else []
            results.append(
                RetrievalResult(
                    chunk_id=row["chunk_id"],
                    paper_id=row["paper_id"],
                    page_number=row["page_number"],
                    chunk_index=row["chunk_index"],
                    word_count=row["word_count"],
                    text=row["text"],
                    score=score,
                    model_id=row["model_id"],
                    embedding_dim=row["embedding_dim"],
                    paper_title=row["paper_title"],
                    doi=row["doi"],
                    pdf_url=row["pdf_url"],
                    landing_page_url=row["landing_page_url"],
                    publication_year=row["publication_year"],
                    authors=authors,
                )
            )
            if len(results) >= top_k:
                break

        return results

    def get_metadata(self) -> VectorStoreMetadata:
        with self._connect() as conn:
            meta_row = self._get_index_meta_row(conn)
            total_papers = conn.execute("SELECT COUNT(*) FROM papers;").fetchone()[0]
            total_chunks = conn.execute("SELECT COUNT(*) FROM chunks;").fetchone()[0]

        return VectorStoreMetadata(
            model_id=meta_row["model_id"] if meta_row else None,
            embedding_dim=meta_row["embedding_dim"] if meta_row else None,
            total_papers=int(total_papers),
            total_chunks=int(total_chunks),
        )

    def count_chunks(self) -> int:
        with self._connect() as conn:
            return int(conn.execute("SELECT COUNT(*) FROM chunks;").fetchone()[0])

    def list_papers(self) -> list[PaperMetadata]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    paper_id, title, abstract, pdf_url, publication_year,
                    doi, authors_json, open_access, landing_page_url
                FROM papers
                ORDER BY COALESCE(title, ''), paper_id;
                """
            ).fetchall()

        papers: list[PaperMetadata] = []
        for row in rows:
            open_access_val = None
            if row["open_access"] is not None:
                open_access_val = bool(row["open_access"])
            papers.append(
                PaperMetadata(
                    paper_id=row["paper_id"],
                    title=row["title"],
                    abstract=row["abstract"],
                    pdf_url=row["pdf_url"],
                    publication_year=row["publication_year"],
                    doi=row["doi"],
                    authors=json.loads(row["authors_json"] or "[]"),
                    open_access=open_access_val,
                    landing_page_url=row["landing_page_url"],
                )
            )
        return papers


def create_vector_store(
    backend: Optional[str] = None,
    db_path: Optional[str | Path] = None,
    database_url: Optional[str] = None,
) -> VectorStore:
    """Factory returning the configured VectorStore implementation."""
    selected = (settings.VECTOR_STORE_BACKEND if backend is None else backend).lower()
    if selected == "sqlite":
        return SQLiteVectorStore(db_path=db_path)
    if selected == "postgres":
        _ = settings.DATABASE_URL if database_url is None else database_url
        raise NotImplementedError(
            "PostgreSQL + pgvector backend is not yet installed in this environment. "
            "See backend/db/schema_pgvector.sql for the migration schema, or set "
            "VECTOR_STORE_BACKEND=sqlite."
        )
    raise ValueError(f"Unsupported VECTOR_STORE_BACKEND: '{selected}'.")
