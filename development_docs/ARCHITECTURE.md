# ResearchPilot — Target Architecture

## High-level flow

User / React UI
    -> FastAPI application
    -> Research orchestration service
        -> OpenAlex discovery
        -> PDF acquisition and extraction
        -> Text cleaning and chunking
        -> Embedding service
        -> PostgreSQL + pgvector
        -> Semantic retrieval
        -> RAG answer synthesis
        -> Evidence verification and comparison
        -> Candidate research-gap analysis
        -> Report generation

## Core components

### 1. Discovery
Search OpenAlex and normalise paper metadata: OpenAlex ID, title, DOI, publication year, authors, abstract, open-access status, landing page, and PDF URL.

### 2. Ingestion
Download only allowed open-access PDFs. Validate HTTPS, response status, file size, and PDF signature. Extract page text and preserve page numbers. Store paper and chunk metadata.

### 3. Embeddings and vector storage
Use a supported embedding model/API. Before choosing, verify:
- exact model identifier and current availability;
- embedding dimensions;
- API key authentication;
- free-tier or billing constraints;
- rate limits and batch limits.
Persist the model identifier and vector dimension with the data. Do not mix vectors from different models in one index.

### 4. Retrieval and RAG
Embed the user query using the same model as the stored chunks. Retrieve top-k chunks, preferably with metadata filters and a similarity threshold. The LLM must answer only from supplied evidence and say when evidence is insufficient. Return citations containing paper title, DOI/URL where available, and page number/chunk ID.

### 5. Evidence analysis
Extract atomic claims and map each to supporting or opposing passages. Use statuses:
- supported
- partially_supported
- conflicting_evidence
- insufficient_evidence
Keep the quoted evidence short and preserve exact source references. Distinguish a paper's reported result from the system's interpretation.

### 6. Contradiction analysis
Flag potentially inconsistent findings, then compare population/dataset, task, model, metric, experimental setup, sample size, and publication context. Do not label results contradictory merely because wording differs.

### 7. Research-gap analysis
Derive candidate gaps from limitations, future-work sections, missing comparisons, and underrepresented settings in the retrieved corpus. State that gaps are candidates within the collected corpus, not proof that the entire literature lacks the work.

### 8. Agent orchestration
Use a controlled workflow (LangGraph or a simpler explicit state machine if that reduces complexity). Agents/tools should have typed inputs/outputs, bounded retries, timeouts, and observable intermediate state. Avoid autonomous loops without limits.

### 9. Reporting
Generate a report with question, search scope, included papers, synthesis, evidence table, disagreements, limitations, candidate gaps, and references.

## Persistence
Use PostgreSQL with pgvector if compatible and practical. Keep schema migrations and indexes reproducible. If local PostgreSQL setup is a blocker, use a clearly documented temporary development store only for the MVP; do not pretend it is production persistence.

## Security and reliability
Validate inputs, restrict downloads to HTTPS, set timeouts and size limits, handle provider failures, redact secrets, and avoid logging full API keys or sensitive environment values.
