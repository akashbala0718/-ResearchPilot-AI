"""Optional live smoke test for Phase 2 RAG + source-level citations.

Uses a temporary SQLite database and existing GEMINI_API_KEY (free tier only).
Never prints API keys or secret values.

Run from repository root:
    .\\.venv\\Scripts\\python.exe backend\\smoke_test_rag.py
"""

from pathlib import Path
import sys
import tempfile

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import settings
from app.embedding_service import GeminiEmbeddingProvider
from app.llm_service import GeminiLLMProvider
from app.rag_service import RAGService
from app.retrieval_service import RetrievalService
from app.schemas import PaperMetadata, TextChunk
from app.vector_store import SQLiteVectorStore


def main() -> None:
    key_present = bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())
    print(f"GEMINI_API_KEY configured: {key_present}")
    print(f"Embedding model: {settings.EMBEDDING_MODEL} ({settings.EMBEDDING_DIMENSIONS} dims)")
    print(f"LLM model: {settings.LLM_MODEL}")
    print(f"RAG_MIN_RELEVANCE_SCORE: {settings.RAG_MIN_RELEVANCE_SCORE}")

    if not key_present:
        print("Skipping live RAG smoke test because GEMINI_API_KEY is not configured.")
        return

    embed_provider = GeminiEmbeddingProvider()
    llm_provider = GeminiLLMProvider()

    sample_paper = PaperMetadata(
        paper_id="rag_smoke_W1",
        title="Smoke Test: Grounding Language Models with Retrieval",
        doi="https://doi.org/10.0000/smoke-rag",
        landing_page_url="https://example.org/smoke-rag",
        publication_year=2025,
        authors=["Test Author"],
        open_access=True,
    )
    sample_chunks = [
        TextChunk(
            chunk_id="rag_smoke_W1_page_1_chunk_1",
            paper_id="rag_smoke_W1",
            page_number=1,
            chunk_index=1,
            word_count=20,
            text=(
                "Retrieval-augmented generation reduces hallucinations by conditioning "
                "language model outputs on retrieved external passages with explicit "
                "source provenance and page numbers."
            ),
        ),
        TextChunk(
            chunk_id="rag_smoke_W1_page_2_chunk_1",
            paper_id="rag_smoke_W1",
            page_number=2,
            chunk_index=1,
            word_count=17,
            text=(
                "Photosynthesis converts light energy into chemical energy inside plant "
                "chloroplasts through light-dependent reactions and the Calvin cycle."
            ),
        ),
    ]

    with tempfile.TemporaryDirectory() as tmp_dir:
        store = SQLiteVectorStore(db_path=Path(tmp_dir) / "rag_smoke.db")
        retrieval = RetrievalService(embedding_provider=embed_provider, vector_store=store)
        retrieval.reindex_paper(paper=sample_paper, chunks=sample_chunks)

        rag = RAGService(retrieval_service=retrieval, llm_provider=llm_provider)

        # 1. Grounded question
        q1 = "How does retrieval-augmented generation reduce hallucinations?"
        r1 = rag.answer_question(q1, top_k=2)
        print("\n--- Grounded Question ---")
        print(f"Status: {r1.status}")
        print(f"LLM model used: {r1.llm_model}")
        print(f"Top retrieval score: {r1.evidence[0].score:.4f}")
        print(f"Answer: {r1.answer}")
        print(f"Verified citations: {len(r1.citations)}")
        print(f"Filtered unverified citations: {r1.filtered_unverified_citations}")
        print(f"Filtered unverified quotes: {r1.filtered_unverified_quotes}")
        for c in r1.citations:
            print(
                f"  - {c.chunk_id} | page={c.page_number} | "
                f"quote_verified={c.excerpt_verified} | doi={c.doi}"
            )
        assert r1.status == "answered"
        assert len(r1.citations) >= 1
        assert all(c.chunk_id == "rag_smoke_W1_page_1_chunk_1" for c in r1.citations)

        # 2. Out-of-scope question (should return insufficient_evidence)
        q2 = "What was the average stock price of Acme Corp in 1998?"
        r2 = rag.answer_question(q2, top_k=2)
        print("\n--- Out-of-Scope Question ---")
        print(f"Status: {r2.status}")
        print(f"LLM model used: {r2.llm_model}")
        print(f"Top retrieval score: {r2.evidence[0].score:.4f}")
        print(f"Uncertainty note: {r2.uncertainty_note}")
        assert r2.status == "insufficient_evidence"

        print("\nLive RAG smoke test PASSED.")


if __name__ == "__main__":
    main()
