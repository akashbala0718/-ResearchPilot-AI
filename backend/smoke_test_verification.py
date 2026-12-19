"""Optional live smoke test for Phase 3 claim verification & contradiction analysis.

Uses a temporary SQLite DB, existing GEMINI_API_KEY (free tier only), and never prints secrets.

Run from repository root:
    .\\.venv\\Scripts\\python.exe backend\\smoke_test_verification.py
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
from app.retrieval_service import RetrievalService
from app.schemas import PaperMetadata, TextChunk
from app.vector_store import SQLiteVectorStore
from app.verification_service import VerificationService


def main() -> None:
    key_present = bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())
    print(f"GEMINI_API_KEY configured: {key_present}")
    print(f"Embedding model: {settings.EMBEDDING_MODEL} ({settings.EMBEDDING_DIMENSIONS} dims)")
    print(f"LLM model: {settings.LLM_MODEL}")

    if not key_present:
        print("Skipping live verification smoke test because GEMINI_API_KEY is not configured.")
        return

    embed_provider = GeminiEmbeddingProvider()
    llm_provider = GeminiLLMProvider()

    paper_a = PaperMetadata(
        paper_id="smoke_W1",
        title="Synthetic Study A: RAG on Natural Questions",
        doi="https://doi.org/10.0000/smoke-a",
        landing_page_url="https://example.org/smoke-a",
        publication_year=2024,
        authors=["Author A"],
        open_access=True,
    )
    paper_b = PaperMetadata(
        paper_id="smoke_W2",
        title="Synthetic Study B: RAG on Multi-Hop QA",
        doi="https://doi.org/10.0000/smoke-b",
        landing_page_url="https://example.org/smoke-b",
        publication_year=2025,
        authors=["Author B"],
        open_access=True,
    )

    chunks_a = [
        TextChunk(
            chunk_id="smoke_W1_page_1_chunk_1",
            paper_id="smoke_W1",
            page_number=1,
            chunk_index=1,
            word_count=26,
            text=(
                "On the Natural Questions dataset with 1,000 test queries, retrieval-augmented "
                "generation with dense passage reranking reduced unsupported factual claims "
                "and achieved 78 percent exact-match accuracy."
            ),
        )
    ]
    chunks_b = [
        TextChunk(
            chunk_id="smoke_W2_page_2_chunk_1",
            paper_id="smoke_W2",
            page_number=2,
            chunk_index=1,
            word_count=25,
            text=(
                "On the HotpotQA multi-hop benchmark without reranking, retrieval-augmented "
                "generation achieved 62 percent F1 and did not reduce unsupported claims "
                "compared with the baseline."
            ),
        )
    ]

    with tempfile.TemporaryDirectory() as tmp_dir:
        store = SQLiteVectorStore(db_path=Path(tmp_dir) / "verify_smoke.db")
        retrieval = RetrievalService(embedding_provider=embed_provider, vector_store=store)
        retrieval.reindex_paper(paper=paper_a, chunks=chunks_a)
        retrieval.reindex_paper(paper=paper_b, chunks=chunks_b)

        service = VerificationService(retrieval_service=retrieval, llm_provider=llm_provider)

        answer = (
            "Retrieval-augmented generation with reranking reduced unsupported claims on "
            "Natural Questions. However, RAG always improves F1 across all QA benchmarks. "
            "In 1998, Acme Corp stock averaged 42 dollars per share."
        )
        result = service.verify(answer=answer, max_claims=4, per_claim_top_k=2)

        print(f"\nMode: {result.mode}")
        print(f"LLM model used: {result.llm_model}")
        print(f"LLM calls made: {result.llm_calls_made}")
        print(f"Overall status: {result.overall_status}")
        print(f"Status summary: {result.status_summary}")

        for claim in result.claims:
            print(f"\n[{claim.claim_id}] {claim.claim_text}")
            print(
                f"  status={claim.support_status} (adjusted={claim.status_adjusted}) | "
                f"confidence={claim.confidence_level} ({claim.evidence_strength_score:.2f})"
            )
            print(
                f"  evidence={len(claim.evidence)} | "
                f"filtered_ev={claim.filtered_unverified_evidence} | "
                f"filtered_quotes={claim.filtered_unverified_quotes}"
            )
            for ev in claim.evidence:
                print(
                    f"    - {ev.chunk_id} p.{ev.page_number} | stance={ev.stance} | "
                    f"sim={ev.retrieval_score:.4f} | quote_verified={ev.excerpt_verified}"
                )
            if claim.contradiction_analysis and claim.contradiction_analysis.has_potential_conflict:
                ca = claim.contradiction_analysis
                print(f"  conflict_type={ca.conflict_type} | {ca.explanation[:120]}...")

        assert result.llm_calls_made <= 3
        assert len(result.claims) >= 2
        assert result.llm_model == settings.LLM_MODEL
        print("\nLive verification smoke test PASSED.")


if __name__ == "__main__":
    main()
