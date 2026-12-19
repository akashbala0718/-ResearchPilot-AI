from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.research_service import canonical_openalex_url


class PaperMetadata(BaseModel):
    """Normalized academic paper metadata stored alongside indexed chunks."""

    paper_id: str = Field(..., min_length=1)
    title: Optional[str] = None
    abstract: Optional[str] = None
    pdf_url: Optional[str] = None
    publication_year: Optional[int] = None
    doi: Optional[str] = None
    authors: list[str] = Field(default_factory=list)
    open_access: Optional[bool] = None
    landing_page_url: Optional[str] = None


class TextChunk(BaseModel):
    """A single page-local chunk produced by chunking_service."""

    chunk_id: str = Field(..., min_length=1)
    paper_id: str = Field(..., min_length=1)
    page_number: int = Field(..., ge=1)
    chunk_index: int = Field(..., ge=1)
    word_count: int = Field(..., ge=1)
    text: str = Field(..., min_length=1)


class EmbeddedChunk(TextChunk):
    """A text chunk paired with its validated embedding vector and model metadata."""

    model_id: str = Field(..., min_length=1)
    embedding_dim: int = Field(..., ge=1)
    embedding: list[float]


class VectorStoreMetadata(BaseModel):
    """Summary metadata describing the persisted vector index."""

    model_id: Optional[str] = None
    embedding_dim: Optional[int] = None
    total_papers: int = 0
    total_chunks: int = 0


class RetrievalResult(BaseModel):
    """A ranked semantic search hit with full paper/page/chunk provenance."""

    chunk_id: str
    paper_id: str
    page_number: int = Field(..., ge=1)
    chunk_index: int = Field(..., ge=1)
    word_count: int = Field(..., ge=1)
    text: str
    score: float
    model_id: str
    embedding_dim: int = Field(..., ge=1)
    paper_title: Optional[str] = None
    doi: Optional[str] = None
    pdf_url: Optional[str] = None
    landing_page_url: Optional[str] = None
    publication_year: Optional[int] = None
    authors: list[str] = Field(default_factory=list)


class RetrievalSearchRequest(BaseModel):
    """Request body for POST /retrieval/search."""

    query: str = Field(..., min_length=1, max_length=4000)
    top_k: int = Field(default=5, ge=1, le=50)
    min_score: Optional[float] = Field(default=None, ge=-1.0, le=1.0)
    paper_id: Optional[str] = Field(default=None, min_length=1)

    @field_validator("query")
    @classmethod
    def _strip_query(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Query must not be empty or whitespace only.")
        return stripped


class RetrievalSearchResponse(BaseModel):
    """Response body for POST /retrieval/search."""

    query: str
    model_id: str
    embedding_dim: int
    total_indexed_chunks: int
    total_results: int
    results: list[RetrievalResult]


AnswerStatus = Literal["answered", "insufficient_evidence"]


class EvidenceItem(BaseModel):
    """Retrieved passage supplied as context for RAG synthesis."""

    chunk_id: str
    paper_id: str
    page_number: int = Field(..., ge=1)
    score: float
    text: str
    paper_title: Optional[str] = None
    doi: Optional[str] = None
    landing_page_url: Optional[str] = None
    pdf_url: Optional[str] = None
    publication_year: Optional[int] = None
    authors: list[str] = Field(default_factory=list)


class Citation(BaseModel):
    """Application-verified citation populated strictly from stored chunk/paper metadata."""

    chunk_id: str
    paper_id: str
    paper_title: Optional[str] = None
    doi: Optional[str] = None
    landing_page_url: Optional[str] = None
    pdf_url: Optional[str] = None
    publication_year: Optional[int] = None
    authors: list[str] = Field(default_factory=list)
    page_number: int = Field(..., ge=1)
    excerpt: Optional[str] = None
    excerpt_verified: bool = False


class LLMSupportingQuote(BaseModel):
    """A short supporting quote proposed by the LLM for a specific retrieved chunk."""

    chunk_id: str = Field(..., min_length=1)
    quote: str = Field(..., min_length=1)


class LLMGroundedAnswer(BaseModel):
    """Structured JSON output contract enforced on the LLM (no bibliographic fields)."""

    status: AnswerStatus
    answer: str = Field(..., min_length=1)
    uncertainty_note: Optional[str] = None
    cited_chunk_ids: list[str] = Field(default_factory=list)
    supporting_quotes: list[LLMSupportingQuote] = Field(default_factory=list)


class RAGQuestionRequest(BaseModel):
    """Request body for POST /research/ask."""

    question: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)
    min_score: Optional[float] = Field(default=None, ge=-1.0, le=1.0)
    paper_id: Optional[str] = Field(default=None, min_length=1)

    @field_validator("question")
    @classmethod
    def _strip_question(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Question must not be empty or whitespace only.")
        return stripped

    @field_validator("paper_id")
    @classmethod
    def _strip_paper_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("paper_id must not be whitespace only.")
        return stripped


class RAGQuestionResponse(BaseModel):
    """Response body for POST /research/ask."""

    question: str
    status: AnswerStatus
    answer: str
    uncertainty_note: Optional[str] = None
    evidence: list[EvidenceItem]
    citations: list[Citation]
    llm_model: Optional[str] = None
    embedding_model: str
    total_indexed_chunks: int
    retrieved_count: int
    filtered_unverified_citations: int = 0
    filtered_unverified_quotes: int = 0


# ---------------------------------------------------------------------------
# Phase 3 — Claim Verification & Contradiction Analysis Schemas
# ---------------------------------------------------------------------------

SupportStatus = Literal[
    "supported",
    "partially_supported",
    "conflicting_evidence",
    "insufficient_evidence",
]
EvidenceStance = Literal[
    "supports",
    "partially_supports",
    "contradicts",
    "inconclusive",
]
ConflictType = Literal[
    "none",
    "genuine_disagreement",
    "non_comparable_experiments",
    "scope_or_condition_difference",
    "insufficient_context",
]
ConfidenceLevel = Literal["high", "moderate", "low", "insufficient"]


class LLMExtractedClaims(BaseModel):
    """Internal LLM output schema for atomic claim extraction."""

    claims: list[str] = Field(default_factory=list)


class LLMStudyContext(BaseModel):
    """Internal LLM output schema for study context comparison (no invented fields)."""

    chunk_id: str = Field(..., min_length=1)
    dataset_or_population: Optional[str] = None
    task: Optional[str] = None
    model_or_method: Optional[str] = None
    metrics: Optional[str] = None
    experimental_conditions: Optional[str] = None
    sample_size: Optional[str] = None
    limitations: Optional[str] = None


class LLMClaimEvidenceItem(BaseModel):
    """Internal LLM output schema linking a claim to one retrieved chunk."""

    chunk_id: str = Field(..., min_length=1)
    stance: EvidenceStance
    quote: Optional[str] = None
    reported_finding: str = Field(..., min_length=1)
    reasoning: str = Field(..., min_length=1)


class LLMContradictionAnalysis(BaseModel):
    """Internal LLM output schema explaining potential conflicts or non-comparability."""

    has_potential_conflict: bool = False
    conflict_type: ConflictType = "none"
    explanation: str = ""
    study_contexts: list[LLMStudyContext] = Field(default_factory=list)


class LLMClaimEvaluation(BaseModel):
    """Internal LLM output schema for verifying one extracted atomic claim."""

    claim_id: str = Field(..., min_length=1)
    support_status: SupportStatus
    evidence_items: list[LLMClaimEvidenceItem] = Field(default_factory=list)
    interpretation_note: str = ""
    uncertainty_note: Optional[str] = None
    contradiction_analysis: Optional[LLMContradictionAnalysis] = None


class LLMBatchedVerification(BaseModel):
    """Internal LLM output schema for batched verification of multiple claims."""

    evaluations: list[LLMClaimEvaluation] = Field(default_factory=list)


class StudyContextComparison(BaseModel):
    """Verified study-context entry comparing methodology and conditions across passages."""

    chunk_id: str
    paper_id: str
    paper_title: Optional[str] = None
    publication_year: Optional[int] = None
    dataset_or_population: Optional[str] = None
    task: Optional[str] = None
    model_or_method: Optional[str] = None
    metrics: Optional[str] = None
    experimental_conditions: Optional[str] = None
    sample_size: Optional[str] = None
    limitations: Optional[str] = None


class ContradictionAnalysis(BaseModel):
    """Structured analysis distinguishing genuine disagreement from non-comparable setups."""

    has_potential_conflict: bool = False
    conflict_type: ConflictType = "none"
    explanation: str = ""
    study_context_comparisons: list[StudyContextComparison] = Field(default_factory=list)


class ClaimEvidence(BaseModel):
    """Verified passage-level evidence linked to a claim with stored paper metadata."""

    chunk_id: str
    paper_id: str
    paper_title: Optional[str] = None
    doi: Optional[str] = None
    landing_page_url: Optional[str] = None
    pdf_url: Optional[str] = None
    publication_year: Optional[int] = None
    authors: list[str] = Field(default_factory=list)
    page_number: int = Field(..., ge=1)
    retrieval_score: float
    stance: EvidenceStance
    reported_finding: str
    reasoning: str
    excerpt: Optional[str] = None
    excerpt_verified: bool = False


class ClaimVerification(BaseModel):
    """Full verification result for a single atomic claim."""

    claim_id: str
    claim_text: str
    support_status: SupportStatus
    status_adjusted: bool = False
    adjustment_reason: Optional[str] = None
    confidence_level: ConfidenceLevel
    evidence_strength_score: float = Field(..., ge=0.0, le=1.0)
    confidence_rationale: str
    reported_findings: list[str] = Field(default_factory=list)
    interpretation_note: str = ""
    uncertainty_note: Optional[str] = None
    evidence: list[ClaimEvidence] = Field(default_factory=list)
    contradiction_analysis: Optional[ContradictionAnalysis] = None
    filtered_unverified_evidence: int = 0
    filtered_unverified_quotes: int = 0


class VerificationRequest(BaseModel):
    """Request body for POST /research/verify (question-only or supplied-answer mode)."""

    question: Optional[str] = Field(default=None, max_length=2000)
    answer: Optional[str] = Field(default=None, max_length=6000)
    top_k: int = Field(default=5, ge=1, le=20)
    per_claim_top_k: int = Field(default=4, ge=1, le=10)
    max_claims: int = Field(default=6, ge=1, le=12)
    min_score: Optional[float] = Field(default=None, ge=-1.0, le=1.0)
    paper_id: Optional[str] = None

    @field_validator("question", "answer", "paper_id")
    @classmethod
    def _strip_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Provided text field must not be whitespace only.")
        return stripped

    @model_validator(mode="after")
    def _require_question_or_answer(self) -> "VerificationRequest":
        if not self.question and not self.answer:
            raise ValueError("Either 'question' or 'answer' must be provided.")
        return self


class VerificationResponse(BaseModel):
    """Response body for POST /research/verify."""

    mode: Literal["question", "answer"]
    question: Optional[str] = None
    synthesized_answer: str
    overall_status: SupportStatus
    status_summary: dict[SupportStatus, int]
    claims: list[ClaimVerification]
    claims_truncated: bool = False
    raw_claim_count: int = 0
    llm_calls_made: int = 0
    llm_model: Optional[str] = None
    embedding_model: str
    methodology_note: str


# ---------------------------------------------------------------------------
# Phase 4 — Cross-Paper Contradictions, Candidate Research Gaps & Workflow
# ---------------------------------------------------------------------------

AnalysisStatus = Literal["analyzed", "insufficient_evidence"]
LimitationType = Literal["author_limitation", "future_work"]
GapOrigin = Literal["author_stated", "corpus_inferred"]
GapType = Literal[
    "author_limitation",
    "future_work",
    "underexplored_combination",
    "missing_comparison",
]
GapSupportLevel = Literal["multi_paper", "single_paper", "weak"]
WorkflowStageName = Literal[
    "plan",
    "discover",
    "select",
    "ingest",
    "retrieve",
    "analyse",
    "verify",
    "report",
]
StageStatus = Literal["completed", "skipped", "failed"]
WorkflowStatus = Literal["completed", "partial", "failed"]


class PaperSummary(BaseModel):
    """Compact stored paper reference included in Phase 4 analysis outputs."""

    paper_id: str
    title: Optional[str] = None
    publication_year: Optional[int] = None
    doi: Optional[str] = None
    landing_page_url: Optional[str] = None
    pdf_url: Optional[str] = None
    authors: list[str] = Field(default_factory=list)


# --- Internal LLM Schemas (no bibliographic fields) ---

class LLMContradictionSide(BaseModel):
    chunk_id: str = Field(..., min_length=1)
    finding: str = Field(..., min_length=1)
    quote: Optional[str] = None


class LLMContradictionPair(BaseModel):
    conflict_type: ConflictType
    side_a: LLMContradictionSide
    side_b: LLMContradictionSide
    explanation: str = Field(..., min_length=1)
    comparability_note: str = ""
    study_contexts: list[LLMStudyContext] = Field(default_factory=list)


class LLMCrossPaperContradictions(BaseModel):
    pairs: list[LLMContradictionPair] = Field(default_factory=list)


class LLMExtractedLimitation(BaseModel):
    chunk_id: str = Field(..., min_length=1)
    limitation_type: LimitationType
    statement: str = Field(..., min_length=1)
    quote: Optional[str] = None


class LLMGapEvidenceRef(BaseModel):
    chunk_id: str = Field(..., min_length=1)
    evidence_role: Literal["author_limitation", "future_work", "supporting_context"]
    quote: Optional[str] = None


class LLMCandidateGap(BaseModel):
    title: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1)
    gap_type: GapType
    origin: GapOrigin
    rationale: str = Field(..., min_length=1)
    supporting_evidence: list[LLMGapEvidenceRef] = Field(default_factory=list)


class LLMResearchGapsOutput(BaseModel):
    extracted_limitations: list[LLMExtractedLimitation] = Field(default_factory=list)
    candidate_gaps: list[LLMCandidateGap] = Field(default_factory=list)


# --- Public API Schemas: Contradictions ---

class ContradictionSide(BaseModel):
    chunk_id: str
    paper_id: str
    paper_title: Optional[str] = None
    doi: Optional[str] = None
    landing_page_url: Optional[str] = None
    pdf_url: Optional[str] = None
    publication_year: Optional[int] = None
    authors: list[str] = Field(default_factory=list)
    page_number: int = Field(..., ge=1)
    retrieval_score: float
    finding: str
    excerpt: Optional[str] = None
    excerpt_verified: bool = False


class ContradictionPair(BaseModel):
    pair_id: str
    conflict_type: ConflictType
    side_a: ContradictionSide
    side_b: ContradictionSide
    explanation: str
    comparability_note: str = ""
    comparability_downgraded: bool = False
    study_context_comparisons: list[StudyContextComparison] = Field(default_factory=list)


class ContradictionRequest(BaseModel):
    topic: str = Field(..., min_length=3, max_length=500)
    max_passages: int = Field(default=8, ge=2, le=16)
    max_pairs: int = Field(default=5, ge=1, le=10)
    paper_ids: Optional[list[str]] = None

    @field_validator("topic")
    @classmethod
    def _strip_topic(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("topic must be at least 3 non-whitespace characters.")
        return stripped

    @field_validator("paper_ids")
    @classmethod
    def _clean_paper_ids(cls, value: Optional[list[str]]) -> Optional[list[str]]:
        if value is None:
            return None
        cleaned = [pid.strip() for pid in value if pid and pid.strip()]
        return cleaned if cleaned else None


class ContradictionResponse(BaseModel):
    topic: str
    status: AnalysisStatus
    papers_analyzed: list[PaperSummary] = Field(default_factory=list)
    contradictions: list[ContradictionPair] = Field(default_factory=list)
    rejected_same_paper_pairs: int = 0
    filtered_unverified_evidence: int = 0
    filtered_unverified_quotes: int = 0
    llm_calls_made: int = 0
    llm_model: Optional[str] = None
    embedding_model: str
    methodology_note: str


# --- Public API Schemas: Research Gaps ---

class CorpusScope(BaseModel):
    total_indexed_papers: int = 0
    total_indexed_chunks: int = 0
    papers_analyzed: list[PaperSummary] = Field(default_factory=list)
    years_covered: list[int] = Field(default_factory=list)


class GapEvidence(BaseModel):
    chunk_id: str
    paper_id: str
    paper_title: Optional[str] = None
    doi: Optional[str] = None
    landing_page_url: Optional[str] = None
    pdf_url: Optional[str] = None
    publication_year: Optional[int] = None
    authors: list[str] = Field(default_factory=list)
    page_number: int = Field(..., ge=1)
    retrieval_score: float
    evidence_role: Literal["author_limitation", "future_work", "supporting_context"]
    excerpt: Optional[str] = None
    excerpt_verified: bool = False


class ExtractedLimitation(BaseModel):
    limitation_id: str
    limitation_type: LimitationType
    statement: str
    chunk_id: str
    paper_id: str
    paper_title: Optional[str] = None
    doi: Optional[str] = None
    landing_page_url: Optional[str] = None
    pdf_url: Optional[str] = None
    publication_year: Optional[int] = None
    page_number: int = Field(..., ge=1)
    retrieval_score: float
    excerpt: Optional[str] = None
    excerpt_verified: bool = False


class CandidateResearchGap(BaseModel):
    gap_id: str
    title: str
    description: str
    gap_type: GapType
    origin: GapOrigin
    rationale: str
    scope_label: Literal["corpus_candidate"] = "corpus_candidate"
    evidence_support_level: GapSupportLevel
    distinct_supporting_papers: int
    supporting_evidence: list[GapEvidence]


class ResearchGapRequest(BaseModel):
    topic: str = Field(..., min_length=3, max_length=500)
    max_passages: int = Field(default=12, ge=2, le=20)
    max_gaps: int = Field(default=6, ge=1, le=10)
    paper_ids: Optional[list[str]] = None

    @field_validator("topic")
    @classmethod
    def _strip_gap_topic(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("topic must be at least 3 non-whitespace characters.")
        return stripped

    @field_validator("paper_ids")
    @classmethod
    def _clean_gap_paper_ids(cls, value: Optional[list[str]]) -> Optional[list[str]]:
        if value is None:
            return None
        cleaned = [pid.strip() for pid in value if pid and pid.strip()]
        return cleaned if cleaned else None


class ResearchGapResponse(BaseModel):
    topic: str
    status: AnalysisStatus
    corpus_scope: CorpusScope
    corpus_scope_caveat: str
    extracted_limitations: list[ExtractedLimitation] = Field(default_factory=list)
    candidate_gaps: list[CandidateResearchGap] = Field(default_factory=list)
    filtered_unverified_evidence: int = 0
    filtered_unverified_quotes: int = 0
    dropped_ungrounded_gaps: int = 0
    llm_calls_made: int = 0
    llm_model: Optional[str] = None
    embedding_model: str
    methodology_note: str


# --- Public API Schemas: Bounded Workflow ---

class StageEvent(BaseModel):
    stage: WorkflowStageName
    status: StageStatus
    attempts: int = Field(default=0, ge=0)
    duration_ms: int = Field(default=0, ge=0)
    message: str = ""
    error: Optional[str] = None


class SkippedPaper(BaseModel):
    paper_id: Optional[str] = None
    title: Optional[str] = None
    reason: str


class WorkflowRequest(BaseModel):
    question: str = Field(..., min_length=5, max_length=2000)
    max_papers: int = Field(default=3, ge=1, le=5)
    skip_discovery: bool = False
    include_contradictions: bool = True
    include_gaps: bool = True
    verify_claims: bool = True
    max_claims: int = Field(default=6, ge=1, le=12)

    @field_validator("question")
    @classmethod
    def _strip_wf_question(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 5:
            raise ValueError("question must be at least 5 non-whitespace characters.")
        return stripped


class WorkflowResponse(BaseModel):
    question: str
    status: WorkflowStatus
    failed_stage: Optional[WorkflowStageName] = None
    stages: list[StageEvent] = Field(default_factory=list)
    discovered_papers: list[PaperSummary] = Field(default_factory=list)
    selected_papers: list[PaperSummary] = Field(default_factory=list)
    ingested_papers: list[PaperSummary] = Field(default_factory=list)
    skipped_papers: list[SkippedPaper] = Field(default_factory=list)
    synthesis: Optional[RAGQuestionResponse] = None
    verification: Optional[VerificationResponse] = None
    contradictions: Optional[ContradictionResponse] = None
    research_gaps: Optional[ResearchGapResponse] = None
    corpus_caveat: str
    total_llm_calls: int = 0
    total_duration_ms: int = 0
    deadline_note: str


# ---------------------------------------------------------------------------
# Phase 5 Stage 1 — Corpus Management API Schemas
# ---------------------------------------------------------------------------

IngestItemStatus = Literal["ingested", "skipped_duplicate", "failed"]


class CorpusPaperItem(BaseModel):
    """Stored paper metadata paired with its indexed chunk count."""

    paper_id: str
    title: Optional[str] = None
    abstract: Optional[str] = None
    pdf_url: Optional[str] = None
    landing_page_url: Optional[str] = None
    publication_year: Optional[int] = None
    doi: Optional[str] = None
    authors: list[str] = Field(default_factory=list)
    open_access: Optional[bool] = None
    chunk_count: int = 0


class CorpusPapersResponse(BaseModel):
    """Response body for GET /corpus/papers."""

    total_papers: int
    total_chunks: int
    embedding_model: Optional[str] = None
    embedding_dim: Optional[int] = None
    llm_model: str
    papers: list[CorpusPaperItem]


class CorpusIngestRequest(BaseModel):
    """Request body for POST /corpus/papers/ingest (validated OpenAlex IDs only)."""

    model_config = ConfigDict(extra="forbid")

    paper_ids: list[str] = Field(..., min_length=1, max_length=5)
    force_reindex: bool = False

    @field_validator("paper_ids")
    @classmethod
    def _validate_and_dedupe_paper_ids(cls, value: list[str]) -> list[str]:
        normalized: list[str] = []
        seen: set[str] = set()
        for raw_id in value:
            canonical = canonical_openalex_url(raw_id)
            if canonical not in seen:
                seen.add(canonical)
                normalized.append(canonical)
        return normalized


class PaperIngestResult(BaseModel):
    """Per-paper outcome returned by POST /corpus/papers/ingest."""

    paper_id: str
    title: Optional[str] = None
    status: IngestItemStatus
    pages_extracted: int = 0
    chunks_indexed: int = 0
    message: str
    error: Optional[str] = None


class CorpusIngestResponse(BaseModel):
    """Response body for POST /corpus/papers/ingest."""

    results: list[PaperIngestResult]
    ingested_count: int
    skipped_duplicate_count: int
    failed_count: int
    total_papers: int
    total_chunks: int


class CorpusDeleteResponse(BaseModel):
    """Response body for DELETE /corpus/papers."""

    paper_id: str
    deleted: bool
    deleted_chunks: int
    total_papers: int
    total_chunks: int
