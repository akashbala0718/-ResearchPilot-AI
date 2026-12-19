/**
 * Exact TypeScript mirrors of ResearchPilot FastAPI Pydantic schemas
 * (backend/app/schemas.py and GET /research/search).
 */

export type AnswerStatus = "answered" | "insufficient_evidence";

export type SupportStatus =
  | "supported"
  | "partially_supported"
  | "conflicting_evidence"
  | "insufficient_evidence";

export type EvidenceStance =
  | "supports"
  | "partially_supports"
  | "contradicts"
  | "inconclusive";

export type ConflictType =
  | "none"
  | "genuine_disagreement"
  | "non_comparable_experiments"
  | "scope_or_condition_difference"
  | "insufficient_context";

export type ConfidenceLevel = "high" | "moderate" | "low" | "insufficient";

export type AnalysisStatus = "analyzed" | "insufficient_evidence";
export type LimitationType = "author_limitation" | "future_work";
export type GapOrigin = "author_stated" | "corpus_inferred";
export type GapType =
  | "author_limitation"
  | "future_work"
  | "underexplored_combination"
  | "missing_comparison";
export type GapSupportLevel = "multi_paper" | "single_paper" | "weak";
export type IngestItemStatus = "ingested" | "skipped_duplicate" | "failed";

export type WorkflowStageName =
  | "plan"
  | "discover"
  | "select"
  | "ingest"
  | "retrieve"
  | "analyse"
  | "verify"
  | "report";
export type StageStatus = "completed" | "skipped" | "failed";
export type WorkflowStatus = "completed" | "partial" | "failed";

/* --- Health & Discovery --- */

export interface HealthResponse {
  status: string;
}

export interface DiscoveredPaper {
  id: string | null;
  title: string | null;
  abstract: string | null;
  pdf_url: string | null;
  landing_page_url: string | null;
  publication_year: number | null;
  doi: string | null;
  authors: string[];
  open_access: boolean | null;
}

export interface ResearchSearchResponse {
  total_results: number;
  papers: DiscoveredPaper[];
}

/* --- Corpus Management (Phase 5 Stage 1) --- */

export interface CorpusPaperItem {
  paper_id: string;
  title: string | null;
  abstract: string | null;
  pdf_url: string | null;
  landing_page_url: string | null;
  publication_year: number | null;
  doi: string | null;
  authors: string[];
  open_access: boolean | null;
  chunk_count: number;
}

export interface CorpusPapersResponse {
  total_papers: number;
  total_chunks: number;
  embedding_model: string | null;
  embedding_dim: number | null;
  llm_model: string;
  papers: CorpusPaperItem[];
}

export interface CorpusIngestRequest {
  paper_ids: string[];
  force_reindex?: boolean;
}

export interface PaperIngestResult {
  paper_id: string;
  title: string | null;
  status: IngestItemStatus;
  pages_extracted: number;
  chunks_indexed: number;
  message: string;
  error: string | null;
}

export interface CorpusIngestResponse {
  results: PaperIngestResult[];
  ingested_count: number;
  skipped_duplicate_count: number;
  failed_count: number;
  total_papers: number;
  total_chunks: number;
}

export interface CorpusDeleteResponse {
  paper_id: string;
  deleted: boolean;
  deleted_chunks: number;
  total_papers: number;
  total_chunks: number;
}

/* --- Retrieval (Phase 1) --- */

export interface RetrievalResult {
  chunk_id: string;
  paper_id: string;
  page_number: number;
  chunk_index: number;
  word_count: number;
  text: string;
  score: number;
  model_id: string;
  embedding_dim: number;
  paper_title: string | null;
  doi: string | null;
  pdf_url: string | null;
  landing_page_url: string | null;
  publication_year: number | null;
  authors: string[];
}

export interface RetrievalSearchRequest {
  query: string;
  top_k?: number;
  min_score?: number | null;
  paper_id?: string | null;
}

export interface RetrievalSearchResponse {
  query: string;
  model_id: string;
  embedding_dim: number;
  total_indexed_chunks: number;
  total_results: number;
  results: RetrievalResult[];
}

/* --- RAG (Phase 2) --- */

export interface EvidenceItem {
  chunk_id: string;
  paper_id: string;
  page_number: number;
  score: number;
  text: string;
  paper_title: string | null;
  doi: string | null;
  landing_page_url: string | null;
  pdf_url: string | null;
  publication_year: number | null;
  authors: string[];
}

export interface Citation {
  chunk_id: string;
  paper_id: string;
  paper_title: string | null;
  doi: string | null;
  landing_page_url: string | null;
  pdf_url: string | null;
  publication_year: number | null;
  authors: string[];
  page_number: number;
  excerpt: string | null;
  excerpt_verified: boolean;
}

export interface RAGQuestionRequest {
  question: string;
  top_k?: number;
  min_score?: number | null;
  paper_id?: string | null;
}

export interface RAGQuestionResponse {
  question: string;
  status: AnswerStatus;
  answer: string;
  uncertainty_note: string | null;
  evidence: EvidenceItem[];
  citations: Citation[];
  llm_model: string | null;
  embedding_model: string;
  total_indexed_chunks: number;
  retrieved_count: number;
  filtered_unverified_citations: number;
  filtered_unverified_quotes: number;
}

/* --- Claim Verification (Phase 3) --- */

export interface StudyContextComparison {
  chunk_id: string;
  paper_id: string;
  paper_title: string | null;
  publication_year: number | null;
  dataset_or_population: string | null;
  task: string | null;
  model_or_method: string | null;
  metrics: string | null;
  experimental_conditions: string | null;
  sample_size: string | null;
  limitations: string | null;
}

export interface ContradictionAnalysis {
  has_potential_conflict: boolean;
  conflict_type: ConflictType;
  explanation: string;
  study_context_comparisons: StudyContextComparison[];
}

export interface ClaimEvidence {
  chunk_id: string;
  paper_id: string;
  paper_title: string | null;
  doi: string | null;
  landing_page_url: string | null;
  pdf_url: string | null;
  publication_year: number | null;
  authors: string[];
  page_number: number;
  retrieval_score: number;
  stance: EvidenceStance;
  reported_finding: string;
  reasoning: string;
  excerpt: string | null;
  excerpt_verified: boolean;
}

export interface ClaimVerification {
  claim_id: string;
  claim_text: string;
  support_status: SupportStatus;
  status_adjusted: boolean;
  adjustment_reason: string | null;
  confidence_level: ConfidenceLevel;
  evidence_strength_score: number;
  confidence_rationale: string;
  reported_findings: string[];
  interpretation_note: string;
  uncertainty_note: string | null;
  evidence: ClaimEvidence[];
  contradiction_analysis: ContradictionAnalysis | null;
  filtered_unverified_evidence: number;
  filtered_unverified_quotes: number;
}

export interface VerificationRequest {
  question?: string | null;
  answer?: string | null;
  top_k?: number;
  per_claim_top_k?: number;
  max_claims?: number;
  min_score?: number | null;
  paper_id?: string | null;
}

export interface VerificationResponse {
  mode: "question" | "answer";
  question: string | null;
  synthesized_answer: string;
  overall_status: SupportStatus;
  status_summary: Record<SupportStatus, number>;
  claims: ClaimVerification[];
  claims_truncated: boolean;
  raw_claim_count: number;
  llm_calls_made: number;
  llm_model: string | null;
  embedding_model: string;
  methodology_note: string;
}

/* --- Cross-Paper Contradictions, Research Gaps & Workflow (Phase 4) --- */

export interface PaperSummary {
  paper_id: string;
  title: string | null;
  publication_year: number | null;
  doi: string | null;
  landing_page_url: string | null;
  pdf_url: string | null;
  authors: string[];
}

export interface ContradictionSide {
  chunk_id: string;
  paper_id: string;
  paper_title: string | null;
  doi: string | null;
  landing_page_url: string | null;
  pdf_url: string | null;
  publication_year: number | null;
  authors: string[];
  page_number: number;
  retrieval_score: number;
  finding: string;
  excerpt: string | null;
  excerpt_verified: boolean;
}

export interface ContradictionPair {
  pair_id: string;
  conflict_type: ConflictType;
  side_a: ContradictionSide;
  side_b: ContradictionSide;
  explanation: string;
  comparability_note: string;
  comparability_downgraded: boolean;
  study_context_comparisons: StudyContextComparison[];
}

export interface ContradictionRequest {
  topic: string;
  max_passages?: number;
  max_pairs?: number;
  paper_ids?: string[] | null;
}

export interface ContradictionResponse {
  topic: string;
  status: AnalysisStatus;
  papers_analyzed: PaperSummary[];
  contradictions: ContradictionPair[];
  rejected_same_paper_pairs: number;
  filtered_unverified_evidence: number;
  filtered_unverified_quotes: number;
  llm_calls_made: number;
  llm_model: string | null;
  embedding_model: string;
  methodology_note: string;
}

export interface CorpusScope {
  total_indexed_papers: number;
  total_indexed_chunks: number;
  papers_analyzed: PaperSummary[];
  years_covered: number[];
}

export interface GapEvidence {
  chunk_id: string;
  paper_id: string;
  paper_title: string | null;
  doi: string | null;
  landing_page_url: string | null;
  pdf_url: string | null;
  publication_year: number | null;
  authors: string[];
  page_number: number;
  retrieval_score: number;
  evidence_role: "author_limitation" | "future_work" | "supporting_context";
  excerpt: string | null;
  excerpt_verified: boolean;
}

export interface ExtractedLimitation {
  limitation_id: string;
  limitation_type: LimitationType;
  statement: string;
  chunk_id: string;
  paper_id: string;
  paper_title: string | null;
  doi: string | null;
  landing_page_url: string | null;
  pdf_url: string | null;
  publication_year: number | null;
  page_number: number;
  retrieval_score: number;
  excerpt: string | null;
  excerpt_verified: boolean;
}

export interface CandidateResearchGap {
  gap_id: string;
  title: string;
  description: string;
  gap_type: GapType;
  origin: GapOrigin;
  rationale: string;
  scope_label: "corpus_candidate";
  evidence_support_level: GapSupportLevel;
  distinct_supporting_papers: number;
  supporting_evidence: GapEvidence[];
}

export interface ResearchGapRequest {
  topic: string;
  max_passages?: number;
  max_gaps?: number;
  paper_ids?: string[] | null;
}

export interface ResearchGapResponse {
  topic: string;
  status: AnalysisStatus;
  corpus_scope: CorpusScope;
  corpus_scope_caveat: string;
  extracted_limitations: ExtractedLimitation[];
  candidate_gaps: CandidateResearchGap[];
  filtered_unverified_evidence: number;
  filtered_unverified_quotes: number;
  dropped_ungrounded_gaps: number;
  llm_calls_made: number;
  llm_model: string | null;
  embedding_model: string;
  methodology_note: string;
}

export interface StageEvent {
  stage: WorkflowStageName;
  status: StageStatus;
  attempts: number;
  duration_ms: number;
  message: string;
  error: string | null;
}

export interface SkippedPaper {
  paper_id: string | null;
  title: string | null;
  reason: string;
}

export interface WorkflowRequest {
  question: string;
  max_papers?: number;
  skip_discovery?: boolean;
  include_contradictions?: boolean;
  include_gaps?: boolean;
  verify_claims?: boolean;
  max_claims?: number;
}

export interface WorkflowResponse {
  question: string;
  status: WorkflowStatus;
  failed_stage: WorkflowStageName | null;
  stages: StageEvent[];
  discovered_papers: PaperSummary[];
  selected_papers: PaperSummary[];
  ingested_papers: PaperSummary[];
  skipped_papers: SkippedPaper[];
  synthesis: RAGQuestionResponse | null;
  verification: VerificationResponse | null;
  contradictions: ContradictionResponse | null;
  research_gaps: ResearchGapResponse | null;
  corpus_caveat: string;
  total_llm_calls: number;
  total_duration_ms: number;
  deadline_note: string;
}

/* --- Local Session History --- */

export interface InvestigationHistoryEntry {
  id: string;
  question: string;
  timestamp: string;
  status: WorkflowStatus;
  total_llm_calls: number;
  total_duration_ms: number;
  response: WorkflowResponse;
}
