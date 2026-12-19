from collections.abc import Sequence
import math

import pytest

from app.analysis_service import ContradictionService, ResearchGapService
from app.embedding_service import EmbeddingProvider
from app.llm_service import LLMProvider
from app.rag_service import RAGService
from app.retrieval_service import RetrievalService
from app.schemas import (
    LLMBatchedVerification,
    LLMCandidateGap,
    LLMClaimEvaluation,
    LLMClaimEvidenceItem,
    LLMCrossPaperContradictions,
    LLMExtractedClaims,
    LLMGapEvidenceRef,
    LLMGroundedAnswer,
    LLMResearchGapsOutput,
    LLMSupportingQuote,
)
from app.vector_store import SQLiteVectorStore
from app.verification_service import VerificationService
from app.workflow_service import ResearchWorkflowService


class _FakeEmbeddingProvider(EmbeddingProvider):
    @property
    def model_id(self) -> str:
        return "gemini-embedding-001"

    @property
    def dimensions(self) -> int:
        return 4

    def _encode(self, text: str) -> list[float]:
        lowered = text.lower()
        vec = [
            float(sum(w in lowered for w in ("rag", "retrieval", "hallucination", "grounding"))),
            float(sum(w in lowered for w in ("limitation", "future", "multilingual"))),
            float(sum(w in lowered for w in ("dataset", "benchmark"))),
            0.1,
        ]
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._encode(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


class _RoutedFakeLLMProvider(LLMProvider):
    @property
    def model_id(self) -> str:
        return "gemini-3.5-flash-lite"

    def generate_structured(self, system_instruction, user_input, response_model, max_output_tokens=None):
        if response_model is LLMGroundedAnswer:
            return LLMGroundedAnswer(
                status="answered",
                answer="RAG retrieval reduces hallucination in academic answers.",
                cited_chunk_ids=["W1_page_1_chunk_1"],
                supporting_quotes=[
                    LLMSupportingQuote(
                        chunk_id="W1_page_1_chunk_1",
                        quote="RAG retrieval reduces hallucination",
                    )
                ],
            )
        if response_model is LLMExtractedClaims:
            return LLMExtractedClaims(claims=["RAG retrieval reduces hallucination."])
        if response_model is LLMBatchedVerification:
            return LLMBatchedVerification(
                evaluations=[
                    LLMClaimEvaluation(
                        claim_id="claim_1",
                        support_status="supported",
                        evidence_items=[
                            LLMClaimEvidenceItem(
                                chunk_id="W1_page_1_chunk_1",
                                stance="supports",
                                quote="RAG retrieval reduces hallucination",
                                reported_finding="Reduced hallucination reported.",
                                reasoning="Direct match.",
                            )
                        ],
                    )
                ]
            )
        if response_model is LLMCrossPaperContradictions:
            return LLMCrossPaperContradictions(pairs=[])
        if response_model is LLMResearchGapsOutput:
            return LLMResearchGapsOutput(
                candidate_gaps=[
                    LLMCandidateGap(
                        title="Multilingual evaluation",
                        description="Limitation noted in paper.",
                        gap_type="future_work",
                        origin="author_stated",
                        rationale="Explicitly noted.",
                        supporting_evidence=[
                            LLMGapEvidenceRef(
                                chunk_id="W1_page_1_chunk_1",
                                evidence_role="future_work",
                                quote="multilingual testing is future work",
                            )
                        ],
                    )
                ]
            )
        raise AssertionError(f"Unexpected model: {response_model}")


def _build_workflow(tmp_path, **overrides):
    store = SQLiteVectorStore(db_path=tmp_path / "wf.db")
    embed = _FakeEmbeddingProvider()
    llm = _RoutedFakeLLMProvider()
    retrieval = RetrievalService(embed, store)
    rag = RAGService(retrieval, llm)
    verify = VerificationService(retrieval, llm, rag_service=rag)
    contradictions = ContradictionService(retrieval, llm)
    gaps = ResearchGapService(retrieval, llm)

    async def fake_search(topic: str, limit: int = 10):
        return {
            "total_results": 2,
            "papers": [
                {
                    "id": "W1",
                    "title": "Paper One",
                    "pdf_url": "https://example.org/w1.pdf",
                    "publication_year": 2024,
                    "authors": ["Alice"],
                },
                {
                    "id": "W2",
                    "title": "Paywalled Paper",
                    "pdf_url": None,
                    "publication_year": 2025,
                    "authors": ["Bob"],
                },
            ],
        }

    async def fake_download(pdf_url: str, paper_id: str):
        return f"dummy_{paper_id}.pdf"

    def fake_extract(pdf_path: str):
        return {
            "total_pages": 1,
            "pages": [
                {
                    "page_number": 1,
                    "text": "RAG retrieval reduces hallucination; multilingual testing is future work.",
                }
            ],
        }

    kwargs = {
        "retrieval_service": retrieval,
        "rag_service": rag,
        "verification_service": verify,
        "contradiction_service": contradictions,
        "gap_service": gaps,
        "search_papers_fn": fake_search,
        "download_pdf_fn": fake_download,
        "extract_pdf_fn": fake_extract,
    }
    kwargs.update(overrides)
    return ResearchWorkflowService(**kwargs), retrieval


def test_workflow_runs_all_8_stages_end_to_end(tmp_path):
    wf, _ = _build_workflow(tmp_path)
    resp = wf.run(question="How does RAG retrieval reduce hallucination?")

    assert resp.status == "completed"
    assert [s.stage for s in resp.stages] == [
        "plan",
        "discover",
        "select",
        "ingest",
        "retrieve",
        "analyse",
        "verify",
        "report",
    ]
    assert all(s.status == "completed" for s in resp.stages)
    assert len(resp.ingested_papers) == 1
    assert len(resp.skipped_papers) == 1  # W2 had no PDF URL
    assert resp.synthesis is not None and resp.synthesis.status == "answered"
    assert resp.verification is not None and resp.verification.overall_status == "supported"
    assert resp.research_gaps is not None and len(resp.research_gaps.candidate_gaps) == 1
    assert "cannot always be forcibly cancelled" in resp.deadline_note


def test_workflow_skip_discovery_uses_existing_corpus(tmp_path):
    wf, retrieval = _build_workflow(tmp_path)
    retrieval.reindex_paper(
        paper={"id": "W1", "title": "Preindexed"},
        chunks=[
            {
                "chunk_id": "W1_page_1_chunk_1",
                "paper_id": "W1",
                "page_number": 1,
                "chunk_index": 1,
                "word_count": 9,
                "text": "RAG retrieval reduces hallucination; multilingual testing is future work.",
            }
        ],
    )

    resp = wf.run(question="Does RAG retrieval reduce hallucination?", skip_discovery=True)
    assert resp.status == "completed"
    by_stage = {s.stage: s for s in resp.stages}
    assert by_stage["discover"].status == "skipped"
    assert by_stage["select"].status == "skipped"
    assert by_stage["ingest"].status == "skipped"
    assert by_stage["analyse"].status == "completed"
    assert by_stage["verify"].status == "completed"


def test_workflow_per_paper_download_failure_returns_partial(tmp_path):
    async def failing_download(pdf_url: str, paper_id: str):
        raise RuntimeError("Network reset")

    wf, retrieval = _build_workflow(tmp_path, download_pdf_fn=failing_download)
    retrieval.reindex_paper(
        paper={"id": "W1", "title": "Existing Paper"},
        chunks=[
            {
                "chunk_id": "W1_page_1_chunk_1",
                "paper_id": "W1",
                "page_number": 1,
                "chunk_index": 1,
                "word_count": 9,
                "text": "RAG retrieval reduces hallucination; multilingual testing is future work.",
            }
        ],
    )

    resp = wf.run(question="Does RAG retrieval reduce hallucination?")
    assert resp.status == "partial"
    assert any("Network reset" in p.reason for p in resp.skipped_papers)
    assert resp.synthesis is not None


def test_workflow_bounded_retries_terminate_without_infinite_loop(tmp_path):
    attempts = {"count": 0}

    async def always_failing_search(topic: str, limit: int = 10):
        attempts["count"] += 1
        raise RuntimeError("OpenAlex down")

    wf, _ = _build_workflow(
        tmp_path,
        search_papers_fn=always_failing_search,
        max_stage_retries=2,
    )
    resp = wf.run(question="Does RAG retrieval reduce hallucination?")

    assert resp.status == "failed"
    assert resp.failed_stage == "discover"
    assert attempts["count"] == 3  # 1 initial + 2 retries


def test_workflow_deadline_halts_remaining_stages(tmp_path):
    wf, _ = _build_workflow(tmp_path, timeout_seconds=0.0001)
    import time

    time.sleep(0.01)
    # Force immediate expiry by passing negative/tiny timeout in run check via monkeypatch
    wf.timeout_seconds = -1.0
    resp = wf.run(question="Does RAG retrieval reduce hallucination?")

    assert resp.status == "failed"
    assert resp.failed_stage == "plan"
    assert "deadline" in (resp.stages[0].error or "").lower()
