"""Optional live smoke test for Phase 4 contradiction detection & research gaps.

Uses a temporary SQLite DB and existing GEMINI_API_KEY (free tier only).
Never prints API keys or secret values.

Run from repository root:
    .\\.venv\\Scripts\\python.exe backend\\smoke_test_phase4.py
"""

from pathlib import Path
import sys
import tempfile

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.analysis_service import ContradictionService, ResearchGapService
from app.config import settings
from app.embedding_service import GeminiEmbeddingProvider
from app.llm_service import GeminiLLMProvider
from app.retrieval_service import RetrievalService
from app.schemas import PaperMetadata, TextChunk
from app.vector_store import SQLiteVectorStore


def main() -> None:
    key_present = bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())
    print(f"GEMINI_API_KEY configured: {key_present}")
    print(f"Embedding model: {settings.EMBEDDING_MODEL} ({settings.EMBEDDING_DIMENSIONS} dims)")
    print(f"LLM model: {settings.LLM_MODEL}")

    if not key_present:
        print("Skipping live Phase 4 smoke test because GEMINI_API_KEY is not configured.")
        return

    embed = GeminiEmbeddingProvider()
    llm = GeminiLLMProvider()

    paper_a = PaperMetadata(
        paper_id="p4_smoke_W1",
        title="Synthetic Study A: RAG on Natural Questions",
        doi="https://doi.org/10.0000/p4-a",
        landing_page_url="https://example.org/p4-a",
        publication_year=2024,
        authors=["Author A"],
        open_access=True,
    )
    paper_b = PaperMetadata(
        paper_id="p4_smoke_W2",
        title="Synthetic Study B: RAG on Multi-Hop QA",
        doi="https://doi.org/10.0000/p4-b",
        landing_page_url="https://example.org/p4-b",
        publication_year=2025,
        authors=["Author B"],
        open_access=True,
    )

    chunks_a = [
        TextChunk(
            chunk_id="p4_smoke_W1_p1_c1",
            paper_id="p4_smoke_W1",
            page_number=1,
            chunk_index=1,
            word_count=26,
            text=(
                "On the Natural Questions dataset with 1,000 test queries, RAG with dense "
                "reranking reduced unsupported claims and reached 78 percent exact-match accuracy."
            ),
        ),
        TextChunk(
            chunk_id="p4_smoke_W1_p6_c1",
            paper_id="p4_smoke_W1",
            page_number=6,
            chunk_index=1,
            word_count=22,
            text=(
                "Limitations: Our evaluation covers only English Wikipedia questions. "
                "Testing RAG robustness on multilingual and low-resource domains remains future work."
            ),
        ),
    ]
    chunks_b = [
        TextChunk(
            chunk_id="p4_smoke_W2_p2_c1",
            paper_id="p4_smoke_W2",
            page_number=2,
            chunk_index=1,
            word_count=25,
            text=(
                "On HotpotQA multi-hop QA without reranking, RAG achieved 62 percent F1 "
                "and failed to reduce unsupported claims compared with the closed-book baseline."
            ),
        ),
        TextChunk(
            chunk_id="p4_smoke_W2_p8_c1",
            paper_id="p4_smoke_W2",
            page_number=8,
            chunk_index=1,
            word_count=21,
            text=(
                "Future work should evaluate multilingual retrieval quality and measure "
                "end-to-end latency under real-time production constraints."
            ),
        ),
    ]

    with tempfile.TemporaryDirectory() as tmp_dir:
        store = SQLiteVectorStore(db_path=Path(tmp_dir) / "p4_smoke.db")
        retrieval = RetrievalService(embed, store)
        retrieval.reindex_paper(paper_a, chunks_a)
        retrieval.reindex_paper(paper_b, chunks_b)

        c_service = ContradictionService(retrieval, llm)
        g_service = ResearchGapService(retrieval, llm)

        print("\n--- Cross-Paper Contradictions ---")
        c_res = c_service.detect_contradictions("RAG unsupported claims accuracy")
        print(
            f"status={c_res.status} | papers={len(c_res.papers_analyzed)} | "
            f"pairs={len(c_res.contradictions)} | calls={c_res.llm_calls_made} | "
            f"f_ev={c_res.filtered_unverified_evidence} | f_q={c_res.filtered_unverified_quotes}"
        )
        for pair in c_res.contradictions:
            print(
                f"  - [{pair.pair_id}] {pair.conflict_type} (downgraded={pair.comparability_downgraded}) | "
                f"{pair.side_a.paper_id} p.{pair.side_a.page_number} vs "
                f"{pair.side_b.paper_id} p.{pair.side_b.page_number}"
            )
            print(f"    explanation: {pair.explanation[:120]}...")

        print("\n--- Candidate Research Gaps ---")
        g_res = g_service.identify_gaps("RAG evaluation limitations multilingual")
        print(
            f"status={g_res.status} | limitations={len(g_res.extracted_limitations)} | "
            f"gaps={len(g_res.candidate_gaps)} | dropped={g_res.dropped_ungrounded_gaps} | "
            f"calls={g_res.llm_calls_made}"
        )
        for gap in g_res.candidate_gaps:
            print(
                f"  - [{gap.gap_id}] origin={gap.origin} | type={gap.gap_type} | "
                f"support={gap.evidence_support_level} ({gap.distinct_supporting_papers} papers) | "
                f"scope={gap.scope_label} | {gap.title}"
            )

        assert c_res.status == "analyzed"
        assert g_res.status == "analyzed"
        assert len(g_res.candidate_gaps) >= 1
        assert all(g.scope_label == "corpus_candidate" for g in g_res.candidate_gaps)
        print("\nLive Phase 4 smoke test PASSED.")


if __name__ == "__main__":
    main()
