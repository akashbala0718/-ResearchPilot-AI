# Phase 2 — RAG and Source-Level Citations

## Goal
Answer research questions using retrieved chunks and cite the exact evidence used.

## Tasks
1. Design a RAG service using Phase 1 retrieval.
2. Add a typed API endpoint for research questions.
3. Construct prompts that clearly separate instructions from untrusted paper text.
4. Require concise answers grounded only in retrieved evidence.
5. Return structured citations with paper title, DOI/URL where available, page number, and chunk ID.
6. Return an explicit insufficient-evidence status when retrieval is weak or sources do not answer the question.
7. Add mocked unit tests and API tests.

## Acceptance criteria
- A query returns answer, evidence list, citations, and uncertainty/status.
- Every citation maps to a retrieved chunk.
- The system does not fabricate bibliographic metadata.
- Insufficient evidence is handled honestly.
- Existing endpoints remain functional.
