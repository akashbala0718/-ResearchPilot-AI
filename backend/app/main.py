from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
import httpx

from app.analysis_service import (
    ContradictionService,
    ResearchGapService,
    build_default_contradiction_service,
    build_default_research_gap_service,
)
from app.config import settings
from app.corpus_service import (
    CorpusService,
    PaperNotFoundError,
    build_default_corpus_service,
)
from app.embedding_service import (
    EmbeddingConfigurationError,
    EmbeddingProviderError,
    EmbeddingQuotaError,
    EmbeddingValidationError,
)
from app.llm_service import (
    LLMConfigurationError,
    LLMProviderError,
    LLMQuotaError,
    LLMValidationError,
)
from app.rag_service import RAGService, build_default_rag_service
from app.research_service import search_papers
from app.retrieval_service import RetrievalService, build_default_retrieval_service
from app.schemas import (
    ContradictionRequest,
    ContradictionResponse,
    CorpusDeleteResponse,
    CorpusIngestRequest,
    CorpusIngestResponse,
    CorpusPapersResponse,
    RAGQuestionRequest,
    RAGQuestionResponse,
    ResearchGapRequest,
    ResearchGapResponse,
    RetrievalSearchRequest,
    RetrievalSearchResponse,
    VerificationRequest,
    VerificationResponse,
    WorkflowRequest,
    WorkflowResponse,
)
from app.vector_store import IndexMismatchError, VectorStoreError
from app.verification_service import (
    VerificationService,
    build_default_verification_service,
)
from app.workflow_service import (
    ResearchWorkflowService,
    build_default_workflow_service,
)

app = FastAPI(
    title="ResearchPilot",
    description="Autonomous Research Investigation and Evidence Verification System",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
)


def get_retrieval_service() -> RetrievalService:
    try:
        return build_default_retrieval_service()
    except (EmbeddingConfigurationError, NotImplementedError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Retrieval service is not properly configured.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during initialization.",
        )


def get_rag_service() -> RAGService:
    try:
        return build_default_rag_service()
    except (
        EmbeddingConfigurationError,
        LLMConfigurationError,
        NotImplementedError,
        ValueError,
    ):
        raise HTTPException(
            status_code=503,
            detail="Research QA service is not properly configured.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during initialization.",
        )


def get_verification_service() -> VerificationService:
    try:
        return build_default_verification_service()
    except (
        EmbeddingConfigurationError,
        LLMConfigurationError,
        NotImplementedError,
        ValueError,
    ):
        raise HTTPException(
            status_code=503,
            detail="Verification service is not properly configured.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during initialization.",
        )


def get_contradiction_service() -> ContradictionService:
    try:
        return build_default_contradiction_service()
    except (
        EmbeddingConfigurationError,
        LLMConfigurationError,
        NotImplementedError,
        ValueError,
    ):
        raise HTTPException(
            status_code=503,
            detail="Contradiction analysis service is not properly configured.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during initialization.",
        )


def get_research_gap_service() -> ResearchGapService:
    try:
        return build_default_research_gap_service()
    except (
        EmbeddingConfigurationError,
        LLMConfigurationError,
        NotImplementedError,
        ValueError,
    ):
        raise HTTPException(
            status_code=503,
            detail="Research gap service is not properly configured.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during initialization.",
        )


def get_workflow_service() -> ResearchWorkflowService:
    try:
        return build_default_workflow_service()
    except (
        EmbeddingConfigurationError,
        LLMConfigurationError,
        NotImplementedError,
        ValueError,
    ):
        raise HTTPException(
            status_code=503,
            detail="Research workflow service is not properly configured.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during initialization.",
        )


def get_corpus_service() -> CorpusService:
    try:
        return build_default_corpus_service(require_embeddings=False)
    except (NotImplementedError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Corpus storage service is not properly configured.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during initialization.",
        )


def get_corpus_ingest_service() -> CorpusService:
    try:
        return build_default_corpus_service(require_embeddings=True)
    except (EmbeddingConfigurationError, NotImplementedError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Corpus ingestion service is not properly configured.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during initialization.",
        )


@app.get("/")
def home():
    return {
        "message": "Welcome to ResearchPilot!",
        "status": "running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }


@app.get("/research/search")
async def research_search(
    topic: str = Query(..., min_length=3),
    limit: int = Query(10, ge=1, le=25)
):
    try:
        results = await search_papers(topic, limit)
        return results

    except httpx.HTTPStatusError:
        raise HTTPException(
            status_code=502,
            detail="OpenAlex returned an error."
        )

    except httpx.RequestError:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to OpenAlex."
        )


@app.post("/retrieval/search", response_model=RetrievalSearchResponse)
def retrieval_search(
    request: RetrievalSearchRequest,
    service: RetrievalService = Depends(get_retrieval_service),
):
    try:
        return service.search(
            query=request.query,
            top_k=request.top_k,
            min_score=request.min_score,
            paper_id=request.paper_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except EmbeddingConfigurationError:
        raise HTTPException(
            status_code=503,
            detail="Embedding provider is not configured.",
        )
    except EmbeddingQuotaError:
        raise HTTPException(
            status_code=429,
            detail="Embedding provider quota or rate limit exceeded.",
        )
    except IndexMismatchError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (EmbeddingValidationError, EmbeddingProviderError):
        raise HTTPException(
            status_code=502,
            detail="Embedding provider failed to process the query.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during retrieval.",
        )


@app.post("/research/ask", response_model=RAGQuestionResponse)
def research_ask(
    request: RAGQuestionRequest,
    service: RAGService = Depends(get_rag_service),
):
    try:
        return service.answer_question(
            question=request.question,
            top_k=request.top_k,
            min_score=request.min_score,
            paper_id=request.paper_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except (EmbeddingConfigurationError, LLMConfigurationError):
        raise HTTPException(
            status_code=503,
            detail="Research QA providers are not configured.",
        )
    except (EmbeddingQuotaError, LLMQuotaError):
        raise HTTPException(
            status_code=429,
            detail="Provider quota or rate limit exceeded.",
        )
    except IndexMismatchError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (
        EmbeddingValidationError,
        EmbeddingProviderError,
        LLMValidationError,
        LLMProviderError,
    ):
        raise HTTPException(
            status_code=502,
            detail="Upstream provider failed to answer the question.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during retrieval.",
        )


@app.post("/research/verify", response_model=VerificationResponse)
def research_verify(
    request: VerificationRequest,
    service: VerificationService = Depends(get_verification_service),
):
    try:
        return service.verify(
            question=request.question,
            answer=request.answer,
            top_k=request.top_k,
            per_claim_top_k=request.per_claim_top_k,
            max_claims=request.max_claims,
            min_score=request.min_score,
            paper_id=request.paper_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except (EmbeddingConfigurationError, LLMConfigurationError):
        raise HTTPException(
            status_code=503,
            detail="Verification providers are not configured.",
        )
    except (EmbeddingQuotaError, LLMQuotaError):
        raise HTTPException(
            status_code=429,
            detail="Provider quota or rate limit exceeded.",
        )
    except IndexMismatchError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (
        EmbeddingValidationError,
        EmbeddingProviderError,
        LLMValidationError,
        LLMProviderError,
    ):
        raise HTTPException(
            status_code=502,
            detail="Upstream provider failed during verification.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during verification.",
        )


@app.post("/research/contradictions", response_model=ContradictionResponse)
def research_contradictions(
    request: ContradictionRequest,
    service: ContradictionService = Depends(get_contradiction_service),
):
    try:
        return service.detect_contradictions(
            topic=request.topic,
            max_passages=request.max_passages,
            max_pairs=request.max_pairs,
            paper_ids=request.paper_ids,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except (EmbeddingConfigurationError, LLMConfigurationError):
        raise HTTPException(
            status_code=503,
            detail="Contradiction analysis providers are not configured.",
        )
    except (EmbeddingQuotaError, LLMQuotaError):
        raise HTTPException(
            status_code=429,
            detail="Provider quota or rate limit exceeded.",
        )
    except IndexMismatchError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (
        EmbeddingValidationError,
        EmbeddingProviderError,
        LLMValidationError,
        LLMProviderError,
    ):
        raise HTTPException(
            status_code=502,
            detail="Upstream provider failed during contradiction analysis.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during contradiction analysis.",
        )


@app.post("/research/gaps", response_model=ResearchGapResponse)
def research_gaps(
    request: ResearchGapRequest,
    service: ResearchGapService = Depends(get_research_gap_service),
):
    try:
        return service.identify_gaps(
            topic=request.topic,
            max_passages=request.max_passages,
            max_gaps=request.max_gaps,
            paper_ids=request.paper_ids,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except (EmbeddingConfigurationError, LLMConfigurationError):
        raise HTTPException(
            status_code=503,
            detail="Research gap providers are not configured.",
        )
    except (EmbeddingQuotaError, LLMQuotaError):
        raise HTTPException(
            status_code=429,
            detail="Provider quota or rate limit exceeded.",
        )
    except IndexMismatchError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (
        EmbeddingValidationError,
        EmbeddingProviderError,
        LLMValidationError,
        LLMProviderError,
    ):
        raise HTTPException(
            status_code=502,
            detail="Upstream provider failed during research gap analysis.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during research gap analysis.",
        )


@app.post("/research/investigate", response_model=WorkflowResponse)
def research_investigate(
    request: WorkflowRequest,
    service: ResearchWorkflowService = Depends(get_workflow_service),
):
    try:
        return service.run(
            question=request.question,
            max_papers=request.max_papers,
            skip_discovery=request.skip_discovery,
            include_contradictions=request.include_contradictions,
            include_gaps=request.include_gaps,
            verify_claims=request.verify_claims,
            max_claims=request.max_claims,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except (EmbeddingConfigurationError, LLMConfigurationError):
        raise HTTPException(
            status_code=503,
            detail="Research workflow providers are not configured.",
        )
    except (EmbeddingQuotaError, LLMQuotaError):
        raise HTTPException(
            status_code=429,
            detail="Provider quota or rate limit exceeded.",
        )
    except IndexMismatchError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (
        EmbeddingValidationError,
        EmbeddingProviderError,
        LLMValidationError,
        LLMProviderError,
    ):
        raise HTTPException(
            status_code=502,
            detail="Upstream provider failed during workflow execution.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during workflow execution.",
        )


@app.get("/corpus/papers", response_model=CorpusPapersResponse)
def list_corpus_papers(
    service: CorpusService = Depends(get_corpus_service),
):
    try:
        return service.list_corpus_papers()
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error while listing papers.",
        )


@app.post("/corpus/papers/ingest", response_model=CorpusIngestResponse)
async def ingest_corpus_papers(
    request: CorpusIngestRequest,
    service: CorpusService = Depends(get_corpus_ingest_service),
):
    try:
        return await service.ingest_papers(
            paper_ids=request.paper_ids,
            force_reindex=request.force_reindex,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except EmbeddingConfigurationError:
        raise HTTPException(
            status_code=503,
            detail="Embedding provider is not configured.",
        )
    except EmbeddingQuotaError:
        raise HTTPException(
            status_code=429,
            detail="Embedding provider quota or rate limit exceeded.",
        )
    except IndexMismatchError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (EmbeddingValidationError, EmbeddingProviderError):
        raise HTTPException(
            status_code=502,
            detail="Embedding provider failed during ingestion.",
        )
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error during ingestion.",
        )


@app.delete("/corpus/papers", response_model=CorpusDeleteResponse)
def delete_corpus_paper(
    paper_id: str = Query(..., min_length=1),
    service: CorpusService = Depends(get_corpus_service),
):
    try:
        return service.delete_paper(paper_id=paper_id)
    except PaperNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except VectorStoreError:
        raise HTTPException(
            status_code=500,
            detail="Vector store encountered an error while deleting the paper.",
        )