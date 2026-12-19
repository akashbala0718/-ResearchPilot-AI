-- ResearchPilot PostgreSQL + pgvector reference schema (for future migration)
-- Prerequisites:
--   1. PostgreSQL 16+ with the pgvector extension installed.
--   2. Python driver such as psycopg[binary] and pgvector package.
--   3. Update vector dimension if EMBEDDING_DIMENSIONS differs from 768.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS index_meta (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    model_id TEXT NOT NULL,
    embedding_dim INTEGER NOT NULL CHECK (embedding_dim > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS papers (
    paper_id TEXT PRIMARY KEY,
    title TEXT,
    abstract TEXT,
    pdf_url TEXT,
    publication_year INTEGER,
    doi TEXT,
    authors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    open_access BOOLEAN,
    landing_page_url TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chunks (
    chunk_id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL REFERENCES papers(paper_id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL CHECK (page_number >= 1),
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 1),
    word_count INTEGER NOT NULL CHECK (word_count >= 1),
    text TEXT NOT NULL,
    model_id TEXT NOT NULL,
    embedding_dim INTEGER NOT NULL CHECK (embedding_dim = 768),
    embedding vector(768) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chunks_paper_id ON chunks(paper_id);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
    ON chunks USING hnsw (embedding vector_cosine_ops);
