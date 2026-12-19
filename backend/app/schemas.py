from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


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
