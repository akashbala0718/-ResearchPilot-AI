# Phase 1 — Embeddings, Vector Storage, and Semantic Retrieval

## Goal
Convert existing text chunks into embeddings, store them persistently, and retrieve relevant chunks for a natural-language query.

## First inspect
Review existing `backend/app/` modules, `backend/requirements.txt`, current tests, and database availability. Do not read `.env`.

## Tasks
1. Propose an embedding provider after verifying current model availability, API support, dimension, quota, and cost implications. The Gemini API key may already be present in `.env`; do not display it.
2. Implement a provider abstraction with clear configuration and safe error handling.
3. Implement chunk embedding in batches, with stable metadata: paper ID, chunk ID, page number, text, model ID.
4. Add persistent vector storage. Prefer PostgreSQL + pgvector if it can be set up reliably. Explain setup prerequisites before making changes.
5. Implement semantic top-k retrieval with provenance.
6. Add tests using mocked embedding responses; do not require live API access for unit tests.
7. Add a small optional live smoke test that never prints secrets.

## Acceptance criteria
- Existing PDF/chunk pipeline still passes.
- Embeddings have the expected configured dimension and contain finite values.
- Stored vectors can be queried semantically.
- Every retrieval result includes paper ID, chunk ID, page number, and text.
- Empty corpus and provider failures are handled.
- Model ID and dimension are explicit and consistent.
