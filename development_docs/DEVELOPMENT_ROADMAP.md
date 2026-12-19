# ResearchPilot — Development Roadmap

The phases are implementation gates, not fixed-day promises. A phase is complete only when its acceptance criteria pass.

## Phase 1 — Embeddings, vector storage, semantic retrieval
Implement embedding provider abstraction, batch embedding, persistent vector storage, and top-k semantic retrieval. Verify model ID/dimensions and API limits first.

## Phase 2 — RAG and citations
Build a question-answering endpoint that retrieves relevant chunks and produces grounded answers with paper/page/chunk citations. Include an insufficient-evidence response.

## Phase 3 — Evidence verification and contradiction analysis
Extract atomic claims, link evidence, classify support status, and compare apparently conflicting findings with methodology and context.

## Phase 4 — Candidate research-gap analysis and agent workflow
Create a bounded, observable research workflow for discovery, ingestion, retrieval, analysis, and synthesis. Derive cautious candidate gaps from corpus limitations/future work.

## Phase 5 — Reports and frontend
Build a usable React interface for question entry, progress/status, results, evidence inspection, and report viewing/export. Generate structured reports.

## Phase 6 — Integration, evaluation, deployment
Run end-to-end tests, security checks, and documented evaluation. Deploy backend, frontend, and database using services that are actually available. Document environment variables and setup.

## Evaluation targets
Create a small, documented benchmark before reporting metrics. Potential metrics:
- Retrieval Recall@K / MRR
- Citation correctness
- Evidence faithfulness
- Unsupported-claim rate
- Workflow completion rate
Never invent or estimate benchmark scores. Report only measured results with dataset and method.

## Delivery definition
A portfolio-ready MVP must:
- run from documented setup instructions;
- complete an end-to-end research question workflow;
- cite source paper and page/chunk for material claims;
- handle insufficient or conflicting evidence honestly;
- have automated tests for core services and API routes;
- keep credentials out of source control;
- be deployed and accessible, or clearly document any deployment limitation;
- include a README with architecture, screenshots, setup, limitations, and demo steps.
