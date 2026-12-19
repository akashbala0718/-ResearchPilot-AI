from collections.abc import Sequence
import math

import pytest

from app.analysis_service import (
    ContradictionService,
    ResearchGapService,
    select_diverse_passages,
)
from app.embedding_service import EmbeddingProvider
from app.llm_service import LLMProvider
from app.retrieval_service import RetrievalService
from app.schemas import (
    LLMCandidateGap,
    LLMContradictionPair,
    LLMContradictionSide,
    LLMCrossPaperContradictions,
    LLMExtractedLimitation,
    LLMGapEvidenceRef,
    LLMResearchGapsOutput,
    LLMStudyContext,
    RetrievalResult,
)
from app.vector_store import SQLiteVectorStore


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
            float(sum(w in lowered for w in ("rag", "retrieval", "hallucination", "accuracy", "f1"))),
            float(sum(w in lowered for w in ("limitation", "future", "challenge", "open", "work"))),
            float(sum(w in lowered for w in ("multilingual", "dataset", "benchmark", "latency"))),
            0.1,
        ]
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._encode(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


class _StaticLLMProvider(LLMProvider):
    def __init__(self, response) -> None:
        self._response = response
        self.calls: list[dict] = []

    @property
    def model_id(self) -> str:
        return "gemini-3.5-flash-lite"

    def generate_structured(self, system_instruction, user_input, response_model, max_output_tokens=None):
        self.calls.append(
            {
                "system_instruction": system_instruction,
                "user_input": user_input,
                "response_model": response_model,
                "max_output_tokens": max_output_tokens,
            }
        )
        return self._response


def _make_hit(chunk_id: str, paper_id: str, score: float) -> RetrievalResult:
    return RetrievalResult(
        chunk_id=chunk_id,
        paper_id=paper_id,
        page_number=1,
        chunk_index=1,
        word_count=5,
        text="sample text",
        score=score,
        model_id="gemini-embedding-001",
        embedding_dim=4,
    )


def _seed_two_papers(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "phase4.db")
    retrieval = RetrievalService(embedding_provider=_FakeEmbeddingProvider(), vector_store=store)
    retrieval.reindex_paper(
        paper={
            "id": "W1",
            "title": "RAG Study One",
            "doi": "https://doi.org/10.1000/p1",
            "landing_page_url": "https://example.org/p1",
            "publication_year": 2024,
            "authors": ["Alice"],
        },
        chunks=[
            {
                "chunk_id": "W1_p1_c1",
                "paper_id": "W1",
                "page_number": 1,
                "chunk_index": 1,
                "word_count": 14,
                "text": "On NQ dataset, RAG retrieval reduced hallucination and achieved 78 percent accuracy.",
            },
            {
                "chunk_id": "W1_p5_c1",
                "paper_id": "W1",
                "page_number": 5,
                "chunk_index": 1,
                "word_count": 15,
                "text": "A key limitation is that we only evaluated English datasets; multilingual testing is future work.",
            },
        ],
    )
    retrieval.reindex_paper(
        paper={
            "id": "W2",
            "title": "RAG Study Two",
            "doi": "https://doi.org/10.1000/p2",
            "landing_page_url": "https://example.org/p2",
            "publication_year": 2025,
            "authors": ["Bob"],
        },
        chunks=[
            {
                "chunk_id": "W2_p2_c1",
                "paper_id": "W2",
                "page_number": 2,
                "chunk_index": 1,
                "word_count": 16,
                "text": "On HotpotQA benchmark without reranking, RAG retrieval showed lower F1 and increased hallucination.",
            },
            {
                "chunk_id": "W2_p8_c1",
                "paper_id": "W2",
                "page_number": 8,
                "chunk_index": 1,
                "word_count": 13,
                "text": "Future work should investigate multilingual benchmarks and high-latency deployment constraints.",
            },
        ],
    )
    return retrieval, store


def test_select_diverse_passages_prevents_single_paper_dominance():
    hits = [
        _make_hit("W1_c1", "W1", 0.99),
        _make_hit("W1_c2", "W1", 0.98),
        _make_hit("W1_c3", "W1", 0.97),
        _make_hit("W2_c1", "W2", 0.90),
        _make_hit("W3_c1", "W3", 0.85),
    ]
    selected = select_diverse_passages(hits, max_passages=4)
    assert [s.chunk_id for s in selected] == ["W1_c1", "W2_c1", "W3_c1", "W1_c2"]


def test_contradictions_short_circuit_with_single_paper(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "one.db")
    retrieval = RetrievalService(embedding_provider=_FakeEmbeddingProvider(), vector_store=store)
    retrieval.reindex_paper(
        paper={"id": "W1", "title": "Only One Paper"},
        chunks=[
            {
                "chunk_id": "W1_p1_c1",
                "paper_id": "W1",
                "page_number": 1,
                "chunk_index": 1,
                "word_count": 6,
                "text": "RAG retrieval reduces hallucination on NQ.",
            }
        ],
    )
    llm = _StaticLLMProvider(LLMCrossPaperContradictions(pairs=[]))
    service = ContradictionService(retrieval_service=retrieval, llm_provider=llm)

    resp = service.detect_contradictions("RAG hallucination")
    assert resp.status == "insufficient_evidence"
    assert resp.llm_calls_made == 0
    assert llm.calls == []


def test_contradictions_filters_same_paper_and_downgrades_insufficient_context(tmp_path):
    retrieval, _ = _seed_two_papers(tmp_path)
    llm = _StaticLLMProvider(
        LLMCrossPaperContradictions(
            pairs=[
                # Valid cross-paper pair claimed genuine_disagreement without 2 shared dims -> downgraded!
                LLMContradictionPair(
                    conflict_type="genuine_disagreement",
                    side_a=LLMContradictionSide(
                        chunk_id="W1_p1_c1",
                        finding="Reduced hallucination on NQ.",
                        quote="reduced hallucination and achieved 78 percent accuracy",
                    ),
                    side_b=LLMContradictionSide(
                        chunk_id="W2_p2_c1",
                        finding="Increased hallucination on HotpotQA.",
                        quote="This quote is fabricated.",
                    ),
                    explanation="Opposing hallucination outcomes reported.",
                    study_contexts=[
                        LLMStudyContext(chunk_id="W1_p1_c1", dataset_or_population="NQ"),
                        LLMStudyContext(chunk_id="W2_p2_c1", dataset_or_population="HotpotQA"),
                        LLMStudyContext(chunk_id="FAKE_ID", dataset_or_population="Invented"),
                    ],
                ),
                # Same-paper pair -> rejected
                LLMContradictionPair(
                    conflict_type="scope_or_condition_difference",
                    side_a=LLMContradictionSide(chunk_id="W1_p1_c1", finding="A"),
                    side_b=LLMContradictionSide(chunk_id="W1_p1_c1", finding="B"),
                    explanation="Same paper.",
                ),
                # Unretrieved chunk pair -> filtered
                LLMContradictionPair(
                    conflict_type="non_comparable_experiments",
                    side_a=LLMContradictionSide(chunk_id="MISSING_CHUNK", finding="X"),
                    side_b=LLMContradictionSide(chunk_id="W2_p2_c1", finding="Y"),
                    explanation="Missing chunk.",
                ),
            ]
        )
    )
    service = ContradictionService(retrieval_service=retrieval, llm_provider=llm)

    resp = service.detect_contradictions("RAG retrieval hallucination")
    assert resp.status == "analyzed"
    assert resp.llm_calls_made == 1
    assert len(resp.contradictions) == 1
    assert resp.rejected_same_paper_pairs == 1
    assert resp.filtered_unverified_evidence == 2  # FAKE_ID + MISSING_CHUNK
    assert resp.filtered_unverified_quotes == 1  # fabricated quote on side_b

    pair = resp.contradictions[0]
    assert pair.conflict_type == "insufficient_context"
    assert pair.comparability_downgraded is True
    assert pair.side_a.paper_title == "RAG Study One"
    assert pair.side_a.excerpt_verified is True
    assert pair.side_b.paper_title == "RAG Study Two"
    assert pair.side_b.excerpt is None
    assert pair.side_b.excerpt_verified is False
    assert [c.chunk_id for c in pair.study_context_comparisons] == ["W1_p1_c1", "W2_p2_c1"]


def test_research_gaps_distinguishes_limitations_and_drops_ungrounded_gaps(tmp_path):
    retrieval, _ = _seed_two_papers(tmp_path)
    llm = _StaticLLMProvider(
        LLMResearchGapsOutput(
            extracted_limitations=[
                LLMExtractedLimitation(
                    chunk_id="W1_p5_c1",
                    limitation_type="author_limitation",
                    statement="Evaluation was limited to English datasets.",
                    quote="only evaluated English datasets",
                ),
                LLMExtractedLimitation(
                    chunk_id="W2_p8_c1",
                    limitation_type="future_work",
                    statement="Multilingual benchmarks need further study.",
                    quote="multilingual benchmarks",
                ),
                LLMExtractedLimitation(
                    chunk_id="FAKE_LIM_CHUNK",
                    limitation_type="author_limitation",
                    statement="Should be dropped.",
                ),
            ],
            candidate_gaps=[
                LLMCandidateGap(
                    title="Multilingual RAG evaluation",
                    description="Both papers flag missing multilingual benchmarks.",
                    gap_type="future_work",
                    origin="author_stated",
                    rationale="Repeatedly stated across W1 and W2.",
                    supporting_evidence=[
                        LLMGapEvidenceRef(
                            chunk_id="W1_p5_c1",
                            evidence_role="author_limitation",
                            quote="multilingual testing is future work",
                        ),
                        LLMGapEvidenceRef(
                            chunk_id="W2_p8_c1",
                            evidence_role="future_work",
                            quote="investigate multilingual benchmarks",
                        ),
                    ],
                ),
                LLMCandidateGap(
                    title="Ungrounded hallucinated gap",
                    description="No real chunk backs this.",
                    gap_type="underexplored_combination",
                    origin="corpus_inferred",
                    rationale="Invalid.",
                    supporting_evidence=[
                        LLMGapEvidenceRef(chunk_id="NOT_IN_CORPUS", evidence_role="supporting_context")
                    ],
                ),
            ],
        )
    )
    service = ResearchGapService(retrieval_service=retrieval, llm_provider=llm)

    resp = service.identify_gaps("RAG retrieval limitations multilingual")
    assert resp.status == "analyzed"
    assert resp.llm_calls_made == 1
    assert resp.corpus_scope.total_indexed_papers == 2
    assert resp.corpus_scope.years_covered == [2024, 2025]
    assert "do NOT prove" in resp.corpus_scope_caveat
    assert len(resp.extracted_limitations) == 2
    assert len(resp.candidate_gaps) == 1
    assert resp.dropped_ungrounded_gaps == 1
    assert resp.filtered_unverified_evidence == 2  # FAKE_LIM_CHUNK + NOT_IN_CORPUS

    gap = resp.candidate_gaps[0]
    assert gap.scope_label == "corpus_candidate"
    assert gap.origin == "author_stated"
    assert gap.evidence_support_level == "multi_paper"
    assert gap.distinct_supporting_papers == 2


def test_research_gaps_empty_corpus_skips_llm(tmp_path):
    store = SQLiteVectorStore(db_path=tmp_path / "empty.db")
    retrieval = RetrievalService(embedding_provider=_FakeEmbeddingProvider(), vector_store=store)
    llm = _StaticLLMProvider(LLMResearchGapsOutput())
    service = ResearchGapService(retrieval_service=retrieval, llm_provider=llm)

    resp = service.identify_gaps("RAG limitations")
    assert resp.status == "insufficient_evidence"
    assert resp.llm_calls_made == 0
    assert resp.candidate_gaps == []


def test_paper_ids_filtering_restricts_vector_store_and_retrieval(tmp_path):
    retrieval, _ = _seed_two_papers(tmp_path)
    resp = retrieval.search("RAG retrieval", top_k=10, paper_ids=["W2"])
    assert len(resp.results) > 0
    assert all(r.paper_id == "W2" for r in resp.results)
    assert retrieval.search("RAG retrieval", top_k=5, paper_ids=[]).results == []
