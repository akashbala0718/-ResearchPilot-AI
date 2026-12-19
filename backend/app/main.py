from fastapi import Depends, FastAPI, HTTPException, Query
import httpx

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
    RAGQuestionRequest,
    RAGQuestionResponse,
    RetrievalSearchRequest,
    RetrievalSearchResponse,
    VerificationRequest,
    VerificationResponse,
)
from app.vector_store import IndexMismatchError, VectorStoreError
from app.verification_service import (
    VerificationService,
    build_default_verification_service,
)

app = FastAPI(
    title="ResearchPilot",
    description="Autonomous Research Investigation and Evidence Verification System",
    version="1.0.0"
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