from fastapi.testclient import TestClient
import pytest

from app import main as app_main
from app.analysis_service import ContradictionService, ResearchGapService
from app.embedding_service import EmbeddingConfigurationError, EmbeddingQuotaError
from app.llm_service import LLMConfigurationError, LLMProviderError, LLMQuotaError
from app.main import (
    app,
    get_contradiction_service,
    get_research_gap_service,
    get_workflow_service,
)
from app.rag_service import RAGService
from app.retrieval_service import RetrievalService
from app.schemas import (
    LLMBatchedVerification,
    LLMCandidateGap,
    LLMClaimEvaluation,
    LLMClaimEvidenceItem,
    LLMContradictionPair,
    LLMContradictionSide,
    LLMCrossPaperContradictions,
    LLMExtractedClaims,
    LLMExtractedLimitation,
    LLMGapEvidenceRef,
    LLMGroundedAnswer,
    LLMResearchGapsOutput,
    LLMStudyContext,
    LLMSupportingQuote,
)
from app.vector_store import IndexMismatchError, SQLiteVectorStore, VectorStoreError
from app.verification_service import VerificationService
from app.workflow_service import ResearchWorkflowService
from tests.test_analysis_service import _FakeEmbeddingProvider, _seed_two_papers


class _RoutedPhase4LLM:
    @property
    def model_id(self) -> str:
        return "gemini-3.5-flash-lite"

    def generate_structured(self, system_instruction, user_input, response_model, max_output_tokens=None):
        if response_model is LLMCrossPaperContradictions:
            return LLMCrossPaperContradictions(
                pairs=[
                    LLMContradictionPair(
                        conflict_type="non_comparable_experiments",
                        side_a=LLMContradictionSide(
                            chunk_id="W1_p1_c1",
                            finding="78% accuracy on NQ.",
                            quote="achieved 78 percent accuracy",
                        ),
                        side_b=LLMContradictionSide(
                            chunk_id="W2_p2_c1",
                            finding="Lower F1 on HotpotQA without reranking.",
                            quote="lower F1 and increased hallucination",
                        ),
                        explanation="Different datasets and metrics.",
                        study_contexts=[
                            LLMStudyContext(chunk_id="W1_p1_c1", dataset_or_population="NQ"),
                            LLMStudyContext(chunk_id="W2_p2_c1", dataset_or_population="HotpotQA"),
                        ],
                    )
                ]
            )
        if response_model is LLMResearchGapsOutput:
            return LLMResearchGapsOutput(
                extracted_limitations=[
                    LLMExtractedLimitation(
                        chunk_id="W1_p5_c1",
                        limitation_type="author_limitation",
                        statement="English-only evaluation.",
                        quote="only evaluated English datasets",
                    )
                ],
                candidate_gaps=[
                    LLMCandidateGap(
                        title="Multilingual RAG evaluation",
                        description="Needs multilingual benchmarks.",
                        gap_type="future_work",
                        origin="author_stated",
                        rationale="Noted by both studies.",
                        supporting_evidence=[
                            LLMGapEvidenceRef(
                                chunk_id="W1_p5_c1",
                                evidence_role="author_limitation",
                                quote="multilingual testing is future work",
                            )
                        ],
                    )
                ],
            )
        if response_model is LLMGroundedAnswer:
            return LLMGroundedAnswer(
                status="answered",
                answer="On NQ, RAG retrieval reduced hallucination.",
                cited_chunk_ids=["W1_p1_c1"],
                supporting_quotes=[
                    LLMSupportingQuote(chunk_id="W1_p1_c1", quote="reduced hallucination")
                ],
            )
        if response_model is LLMExtractedClaims:
            return LLMExtractedClaims(claims=["On NQ, RAG retrieval reduced hallucination."])
        if response_model is LLMBatchedVerification:
            return LLMBatchedVerification(
                evaluations=[
                    LLMClaimEvaluation(
                        claim_id="claim_1",
                        support_status="supported",
                        evidence_items=[
                            LLMClaimEvidenceItem(
                                chunk_id="W1_p1_c1",
                                stance="supports",
                                quote="reduced hallucination",
                                reported_finding="Reduced hallucination on NQ.",
                                reasoning="Direct match.",
                            )
                        ],
                    )
                ]
            )
        raise AssertionError(f"Unexpected schema: {response_model}")


def test_post_research_contradictions_success(tmp_path):
    retrieval, _ = _seed_two_papers(tmp_path)
    service = ContradictionService(retrieval, _RoutedPhase4LLM())
    app.dependency_overrides[get_contradiction_service] = lambda: service
    try:
        client = TestClient(app)
        resp = client.post("/research/contradictions", json={"topic": "RAG retrieval hallucination"})
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "analyzed"
        assert len(body["contradictions"]) == 1
        assert body["contradictions"][0]["conflict_type"] == "non_comparable_experiments"
    finally:
        app.dependency_overrides.clear()


def test_post_research_gaps_success(tmp_path):
    retrieval, _ = _seed_two_papers(tmp_path)
    service = ResearchGapService(retrieval, _RoutedPhase4LLM())
    app.dependency_overrides[get_research_gap_service] = lambda: service
    try:
        client = TestClient(app)
        resp = client.post("/research/gaps", json={"topic": "RAG retrieval limitations"})
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "analyzed"
        assert body["candidate_gaps"][0]["scope_label"] == "corpus_candidate"
        assert body["candidate_gaps"][0]["origin"] == "author_stated"
    finally:
        app.dependency_overrides.clear()


def test_post_research_investigate_skip_discovery_success(tmp_path):
    retrieval, _ = _seed_two_papers(tmp_path)
    llm = _RoutedPhase4LLM()
    rag = RAGService(retrieval, llm)
    wf = ResearchWorkflowService(
        retrieval_service=retrieval,
        rag_service=rag,
        verification_service=VerificationService(retrieval, llm, rag_service=rag),
        contradiction_service=ContradictionService(retrieval, llm),
        gap_service=ResearchGapService(retrieval, llm),
    )
    app.dependency_overrides[get_workflow_service] = lambda: wf
    try:
        client = TestClient(app)
        resp = client.post(
            "/research/investigate",
            json={"question": "Does RAG retrieval reduce hallucination?", "skip_discovery": True},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "completed"
        assert len(body["stages"]) == 8
        assert body["synthesis"]["status"] == "answered"
        assert body["verification"]["overall_status"] == "supported"
        assert len(body["contradictions"]["contradictions"]) == 1
        assert len(body["research_gaps"]["candidate_gaps"]) == 1
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "endpoint,payload",
    [
        ("/research/contradictions", {"topic": "ab"}),
        ("/research/contradictions", {"topic": "RAG", "max_passages": 1}),
        ("/research/gaps", {"topic": "   "}),
        ("/research/gaps", {"topic": "RAG", "max_gaps": 11}),
        ("/research/investigate", {"question": "hi"}),
        ("/research/investigate", {"question": "valid question", "max_papers": 6}),
    ],
)
def test_phase4_validation_errors(endpoint, payload):
    client = TestClient(app)
    app.dependency_overrides[get_contradiction_service] = lambda: object()
    app.dependency_overrides[get_research_gap_service] = lambda: object()
    app.dependency_overrides[get_workflow_service] = lambda: object()
    try:
        assert client.post(endpoint, json=payload).status_code == 422
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "exc,expected_status",
    [
        (ValueError("bad"), 400),
        (IndexMismatchError("mismatch"), 409),
        (EmbeddingConfigurationError("GEMINI_API_KEY missing"), 503),
        (LLMConfigurationError("GEMINI_API_KEY missing"), 503),
        (EmbeddingQuotaError("429"), 429),
        (LLMQuotaError("429"), 429),
        (LLMProviderError("down"), 502),
        (VectorStoreError("db err"), 500),
    ],
)
def test_phase4_error_mappings_no_secrets(exc, expected_status):
    class FailingContradictions:
        def detect_contradictions(self, **kwargs):
            raise exc

    class FailingGaps:
        def identify_gaps(self, **kwargs):
            raise exc

    class FailingWorkflow:
        def run(self, **kwargs):
            raise exc

    app.dependency_overrides[get_contradiction_service] = lambda: FailingContradictions()
    app.dependency_overrides[get_research_gap_service] = lambda: FailingGaps()
    app.dependency_overrides[get_workflow_service] = lambda: FailingWorkflow()
    try:
        client = TestClient(app)
        for url, payload in (
            ("/research/contradictions", {"topic": "RAG retrieval"}),
            ("/research/gaps", {"topic": "RAG retrieval"}),
            ("/research/investigate", {"question": "Does RAG help?"}),
        ):
            resp = client.post(url, json=payload)
            assert resp.status_code == expected_status
            assert "GEMINI_API_KEY" not in resp.text
    finally:
        app.dependency_overrides.clear()


def test_phase4_dependency_init_errors(monkeypatch):
    def _boom():
        raise NotImplementedError("postgres unavailable")

    monkeypatch.setattr(app_main, "build_default_contradiction_service", _boom)
    monkeypatch.setattr(app_main, "build_default_research_gap_service", _boom)
    monkeypatch.setattr(app_main, "build_default_workflow_service", _boom)
    app.dependency_overrides.clear()

    client = TestClient(app)
    assert client.post("/research/contradictions", json={"topic": "RAG retrieval"}).status_code == 503
    assert client.post("/research/gaps", json={"topic": "RAG retrieval"}).status_code == 503
    assert client.post("/research/investigate", json={"question": "Does RAG help?"}).status_code == 503
