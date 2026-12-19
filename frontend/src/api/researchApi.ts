import { apiRequest } from "./client";
import type {
  ContradictionRequest,
  ContradictionResponse,
  CorpusDeleteResponse,
  CorpusIngestRequest,
  CorpusIngestResponse,
  CorpusPapersResponse,
  HealthResponse,
  RAGQuestionRequest,
  RAGQuestionResponse,
  ResearchGapRequest,
  ResearchGapResponse,
  ResearchSearchResponse,
  RetrievalSearchRequest,
  RetrievalSearchResponse,
  VerificationRequest,
  VerificationResponse,
  WorkflowRequest,
  WorkflowResponse,
} from "../types/api";

export function checkHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/health", { method: "GET", timeoutMs: 8000, signal });
}

export function searchPapers(
  topic: string,
  limit = 10,
  signal?: AbortSignal,
): Promise<ResearchSearchResponse> {
  return apiRequest<ResearchSearchResponse>("/research/search", {
    method: "GET",
    query: { topic, limit },
    timeoutMs: 35000,
    signal,
  });
}

export function listCorpusPapers(signal?: AbortSignal): Promise<CorpusPapersResponse> {
  return apiRequest<CorpusPapersResponse>("/corpus/papers", {
    method: "GET",
    timeoutMs: 15000,
    signal,
  });
}

export function ingestCorpusPapers(
  request: CorpusIngestRequest,
  signal?: AbortSignal,
): Promise<CorpusIngestResponse> {
  return apiRequest<CorpusIngestResponse>("/corpus/papers/ingest", {
    method: "POST",
    body: request,
    timeoutMs: 180000,
    signal,
  });
}

export function deleteCorpusPaper(
  paperId: string,
  signal?: AbortSignal,
): Promise<CorpusDeleteResponse> {
  return apiRequest<CorpusDeleteResponse>("/corpus/papers", {
    method: "DELETE",
    query: { paper_id: paperId },
    timeoutMs: 15000,
    signal,
  });
}

export function retrieveChunks(
  request: RetrievalSearchRequest,
  signal?: AbortSignal,
): Promise<RetrievalSearchResponse> {
  return apiRequest<RetrievalSearchResponse>("/retrieval/search", {
    method: "POST",
    body: request,
    timeoutMs: 35000,
    signal,
  });
}

export function askResearchQuestion(
  request: RAGQuestionRequest,
  signal?: AbortSignal,
): Promise<RAGQuestionResponse> {
  return apiRequest<RAGQuestionResponse>("/research/ask", {
    method: "POST",
    body: request,
    timeoutMs: 90000,
    signal,
  });
}

export function verifyResearchClaims(
  request: VerificationRequest,
  signal?: AbortSignal,
): Promise<VerificationResponse> {
  return apiRequest<VerificationResponse>("/research/verify", {
    method: "POST",
    body: request,
    timeoutMs: 120000,
    signal,
  });
}

export function detectContradictions(
  request: ContradictionRequest,
  signal?: AbortSignal,
): Promise<ContradictionResponse> {
  return apiRequest<ContradictionResponse>("/research/contradictions", {
    method: "POST",
    body: request,
    timeoutMs: 120000,
    signal,
  });
}

export function identifyResearchGaps(
  request: ResearchGapRequest,
  signal?: AbortSignal,
): Promise<ResearchGapResponse> {
  return apiRequest<ResearchGapResponse>("/research/gaps", {
    method: "POST",
    body: request,
    timeoutMs: 120000,
    signal,
  });
}

export function runInvestigationWorkflow(
  request: WorkflowRequest,
  signal?: AbortSignal,
): Promise<WorkflowResponse> {
  return apiRequest<WorkflowResponse>("/research/investigate", {
    method: "POST",
    body: request,
    timeoutMs: 180000,
    signal,
  });
}
