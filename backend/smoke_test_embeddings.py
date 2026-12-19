"""Optional live smoke test for Gemini embeddings + SQLite vector retrieval.

Run from the repository root:
    .\\.venv\\Scripts\\python.exe backend\\smoke_test_embeddings.py

Never prints API keys or secret values.
"""

import math
from pathlib import Path
import sys
import tempfile

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import settings
from app.embedding_service import GeminiEmbeddingProvider
from app.retrieval_service import RetrievalService
from app.schemas import PaperMetadata, TextChunk
from app.vector_store import SQLiteVectorStore


def main() -> None:
    key_present = bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())
    print(f"GEMINI_API_KEY configured: {key_present}")
    print(f"Embedding model: {settings.EMBEDDING_MODEL}")
    print(f"Embedding dimensions: {settings.EMBEDDING_DIMENSIONS}")

    if not key_present:
        print("Skipping live test because GEMINI_API_KEY is not configured.")
        return

    provider = GeminiEmbeddingProvider()

    sample_paper = PaperMetadata(
        paper_id="smoke_paper_1",
        title="Smoke Test Paper on Retrieval-Augmented Generation",
        publication_year=2025,
    )
    sample_chunks = [
        TextChunk(
            chunk_id="smoke_paper_1_page_1_chunk_1",
            paper_id="smoke_paper_1",
            page_number=1,
            chunk_index=1,
            word_count=16,
            text=(
                "Retrieval-augmented generation reduces hallucinations by grounding "
                "language model responses in retrieved external academic passages."
            ),
        ),
        TextChunk(
            chunk_id="smoke_paper_1_page_2_chunk_1",
            paper_id="smoke_paper_1",
            page_number=2,
            chunk_index=1,
            word_count=13,
            text=(
                "Photosynthesis converts solar energy into chemical energy inside "
                "plant chloroplasts during daylight."
            ),
        ),
        TextChunk(
            chunk_id="smoke_paper_1_page_3_chunk_1",
            paper_id="smoke_paper_1",
            page_number=3,
            chunk_index=1,
            word_count=14,
            text=(
                "Vector databases enable semantic similarity search over dense "
                "embeddings using cosine distance metrics."
            ),
        ),
    ]

    with tempfile.TemporaryDirectory() as tmp_dir:
        db_path = Path(tmp_dir) / "smoke.db"
        store = SQLiteVectorStore(db_path=db_path)
        service = RetrievalService(embedding_provider=provider, vector_store=store)

        indexed = service.index_chunks(sample_chunks, paper=sample_paper)
        print(f"Indexed chunks: {indexed}")

        response = service.search(
            query="How does RAG reduce hallucination in language models?",
            top_k=3,
        )
        assert response.total_results == 3
        assert response.embedding_dim == settings.EMBEDDING_DIMENSIONS
        assert response.model_id == settings.EMBEDDING_MODEL
        assert all(math.isfinite(hit.score) for hit in response.results)

        print("Top retrieval results:")
        for hit in response.results:
            print(
                f"  - {hit.chunk_id} | page={hit.page_number} | "
                f"score={hit.score:.4f} | {hit.text[:70]}..."
            )

        assert response.results[0].chunk_id == "smoke_paper_1_page_1_chunk_1"
        print("Live embedding smoke test PASSED.")


if __name__ == "__main__":
    main()
