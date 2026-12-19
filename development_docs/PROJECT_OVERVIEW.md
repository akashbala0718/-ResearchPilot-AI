# ResearchPilot — Project Overview

## Product
**ResearchPilot — Autonomous Research Investigation & Verification System**

Tagline: **Investigate Research. Verify Evidence. Discover Insights.**

ResearchPilot is an AI-assisted research application that discovers academic papers, processes their full text, retrieves evidence relevant to a research question, and produces a traceable synthesis.

## Core user workflow
1. Enter a research question.
2. Discover relevant academic papers using OpenAlex (and later optional sources).
3. Obtain permitted open-access PDFs and extract text.
4. Split paper text into traceable chunks with paper and page metadata.
5. Embed chunks and retrieve semantically relevant evidence.
6. Generate answers grounded in retrieved passages.
7. Classify evidence as supported, partially supported, conflicting, or insufficient.
8. Compare potentially conflicting findings and their methods/conditions.
9. Derive candidate research gaps from the collected corpus, limitations, and future-work statements.
10. Generate a structured report with source-level citations.

## Differentiation
Prioritise transparency, reproducibility, evidence traceability, and honest uncertainty. Do not claim that contradiction detection or research-gap discovery is unique. Do not claim a candidate gap proves that no prior research exists.

## Current verified implementation
The project already has a working Python/FastAPI backend and a tested initial paper ingestion pipeline:
- OpenAlex paper search and metadata extraction.
- Open-access PDF URL discovery.
- PDF download with HTTPS validation and a 30 MB size limit.
- PDF text extraction using `pypdf`.
- Text cleaning and page-local chunking with overlap.
- A test script successfully found 10 papers, downloaded one paper, extracted 24 pages, and produced 43 chunks.
- Git repository is on `main`, remote is `origin`, and the working tree was clean at the last checkpoint.
- Existing milestones are committed and pushed.

## Existing stack and constraints
- Python 3.13.17
- FastAPI, Uvicorn, Pydantic Settings, httpx, pypdf
- OpenAlex API
- React frontend planned
- PostgreSQL + pgvector planned
- LangGraph planned for agentic orchestration
- Gemini API planned for LLM and embeddings, subject to model/API availability and quota checks
- Windows + PowerShell; use `.\.venv\Scripts\python.exe` rather than relying on Activate.ps1.
- `.env` is ignored by Git. Never read, print, copy, or expose secret values.
- Windows Application Control blocked native DLL imports for PyMuPDF and the `regex` dependency used by Sentence Transformers. Do not bypass or weaken Windows security. Sentence Transformers must not be used unless its import and model load are independently verified; prefer a supported hosted embedding API if available.

## Important implementation principles
- Inspect the existing repository before editing.
- Preserve working behaviour and existing API contracts unless a change is justified and documented.
- Do not rewrite the project from scratch.
- Use small, reviewable changes and complete file replacements only when necessary.
- Keep secrets in environment variables; never hard-code or log them.
- Respect publisher licensing and download only permitted open-access PDFs.
- Treat model-generated conclusions as hypotheses, not verified scientific facts.
- Every claim in a research answer must be traceable to evidence chunks and paper metadata.
