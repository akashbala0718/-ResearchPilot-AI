# Instructions for the AI Coding Agent

You are implementing ResearchPilot inside an existing repository. You are not starting a new project.

## Mandatory workflow
1. Inspect the repository tree, README if present, dependency files, Git status, and existing backend modules before editing.
2. Summarise the current architecture and identify the exact files you intend to change.
3. Implement one phase at a time. Do not silently skip acceptance criteria.
4. Preserve existing working behaviour. Do not replace existing services wholesale unless technically necessary.
5. Before editing, explain the design briefly. After editing, list changed files and why.
6. Run relevant tests and show actual command/output summaries. Never claim a test passed unless it was run.
7. If a test fails, diagnose and fix it before moving to the next phase.
8. Do not proceed to the next phase until the current phase's acceptance criteria pass.
9. Do not make unrelated refactors or add unnecessary dependencies.
10. Keep code readable and suitable for a final-year undergraduate to understand. Add concise comments where they clarify non-obvious logic.

## Security rules
- Never open, print, copy, or reveal `.env` contents.
- Never hard-code API keys, tokens, passwords, or credentials.
- Never add `.env`, `.venv`, downloaded PDFs, generated datasets, or local secrets to Git.
- Do not weaken Windows security or bypass Application Control.
- Do not enable paid billing or select paid-only services without explicit user approval.
- Validate external URLs, enforce timeouts and file-size limits, and handle provider errors.

## Engineering rules
- Use typed request/response models for FastAPI endpoints.
- Separate API routes, services, schemas, and persistence logic sensibly.
- Add unit tests for business logic and integration tests for API workflows where feasible.
- Use deterministic test fixtures; mock external APIs in unit tests.
- Keep embedding model name and vector dimension configurable and consistent.
- Add database migrations or reproducible schema setup.
- Use stable IDs and preserve paper/page/chunk provenance.
- Avoid fake citations. Every citation must refer to a retrieved stored chunk.
- Treat research-gap outputs as candidate gaps limited to the analysed corpus.
- Bound agent retries, tool calls, and execution time.
- Add clear error responses without leaking provider secrets.

## Required response after each phase
Provide:
- summary of implementation;
- files created/modified;
- commands run;
- tests run and their actual outcomes;
- known limitations;
- exact next step.
Do not claim overall project completion based only on code generation.

## Start instruction
Begin by inspecting the existing repository. Do not modify files yet. Report the current state and proposed Phase 1 changes, then wait for approval.
