# ResearchPilot

**Investigate Research. Verify Evidence. Discover Insights.**

ResearchPilot is a full-stack academic research investigation and evidence verification platform. It helps students and researchers discover open-access papers, build a searchable research library, ask evidence-grounded questions with verified quotations, check claims against retrieved passages, compare differing findings across studies, and explore corpus-scoped candidate research gaps.

---

## Key Features

- **Simple & Advanced Research Modes:** Defaults to **Simple Mode** with plain-language labels and guided navigation for everyday users; optional **Advanced Mode** reveals technical controls, model identifiers, passage (`chunk_id`) metadata, cosine similarity retrieval signals, filtering counters, raw JSON export, and workflow stage audit logs.
- **Academic Paper Discovery (`/discover`):** Search published scholarly metadata via OpenAlex, inspect abstracts and open-access PDF availability, and add free PDFs directly into your research library.
- **Research Library Management (`/corpus`):** View, filter, add (by search or up to 5 validated OpenAlex IDs), atomically update/re-index, and remove saved papers with confirmation dialogs.
- **Evidence-Grounded Q&A (`/ask`):** Generate answers constrained to retrieved passages from your library, paired with verified/unverified quotation badges, source links, and an inspectable passage drawer. Downgrades to `insufficient_evidence` when verifiable citations are missing.
- **Claim Verification (`/verify`):** Decompose a question's synthesized answer (~3 LLM calls) or a user-supplied statement (~2 LLM calls) into atomic claims classified as `supported`, `partially_supported`, `conflicting_evidence`, or `insufficient_evidence`, with deterministic heuristic evidence-strength scores (single-paper claims conservatively capped) and study-context comparability tables.
- **Cross-Paper Contradiction Analysis (`/contradictions`):** Compare findings across distinct papers using paper-diverse retrieval, distinguishing genuine scientific disagreement from differences in datasets, tasks, models, metrics, or experimental conditions.
- **Research Gap Identification (`/gaps`):** Separates author-stated limitations and future work from corpus-inferred candidate research gaps, explicitly scoped to the indexed library with a mandatory scope caveat.
- **Autonomous Investigation (`/investigate`):** Executes an explicit 8-stage bounded Python workflow (`plan` → `discover` → `select` → `ingest` → `retrieve` → `analyse` → `verify` → `report`) with cooperative deadlines, bounded retries, and honest elapsed-time feedback.
- **Structured Research Reports (`/report`):** Printable research reports saved locally in browser `localStorage`, with **Print / Save as PDF**, **Markdown (`.md`)**, and Advanced-mode **JSON (`.json`)** exports.

---

## Architecture & Technology Stack

| Layer | Technology |
| --- | --- |
| **Backend API** | Python 3.13, FastAPI, Pydantic v2 / `pydantic-settings`, Uvicorn |
| **Paper Discovery & PDF** | OpenAlex API (`httpx`), `pypdf` PDF text extraction, custom word-based chunking |
| **Embeddings & LLM** | Google Gemini via `google-genai` (`gemini-embedding-001` at 768 dims; default LLM `gemini-3.5-flash-lite`) |
| **Vector Store (Current)** | **SQLite + NumPy** (`float32` serialized BLOBs, `float64` cosine similarity, atomic transactions) |
| **Workflow Engine** | **Explicit 8-stage Python state machine** (`backend/app/workflow_service.py`) — *not LangGraph* |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS 4, React Router 7, Lucide React |
| **Report Persistence** | Browser `localStorage` (up to 12 most recent investigation reports) |

### Repository Structure

```text
ResearchPilot/
├── .env.example                 # Environment variable template (placeholders only)
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, dependency guards, API routes
│   │   ├── config.py            # Pydantic settings resolved relative to backend/
│   │   ├── schemas.py           # Shared request, response & LLM JSON schemas
│   │   ├── research_service.py  # OpenAlex search & ID validation
│   │   ├── pdf_service.py       # SSRF-hardened PDF download & pypdf extraction
│   │   ├── chunking_service.py  # Page-local chunking with overlap
│   │   ├── embedding_service.py # Gemini embedding provider & vector validation
│   │   ├── vector_store.py      # VectorStore interface + SQLiteVectorStore
│   │   ├── retrieval_service.py # Indexing, atomic re-indexing & semantic search
│   │   ├── llm_service.py       # Gemini structured-output LLM provider
│   │   ├── rag_service.py       # Evidence-grounded Q&A & quote verification
│   │   ├── verification_service.py # Claim extraction, verification & confidence heuristics
│   │   ├── analysis_service.py  # Cross-paper contradictions & research gap services
│   │   ├── corpus_service.py    # Library listing, batch ingestion & atomic deletion
│   │   └── workflow_service.py  # Explicit 8-stage bounded investigation state machine
│   ├── db/schema_pgvector.sql   # Planned PostgreSQL/pgvector schema blueprint (not implemented)
│   ├── requirements.txt
│   └── tests/                   # 229 automated pytest unit & API tests
└── frontend/
    ├── src/
    │   ├── api/                 # Typed HTTP client & endpoint helpers
    │   ├── components/          # Common UI, layout shell & evidence provenance components
    │   ├── context/             # SessionContext (mode, health, corpus, localStorage history)
    │   ├── pages/               # 9 application views (/, /discover, /corpus, /ask, /verify, /contradictions, /gaps, /investigate, /report)
    │   ├── types/               # TypeScript mirrors of backend Pydantic schemas
    │   └── utils/               # URL/DOI/OpenAlex validation, error sanitization, focus trap, export
    └── package.json
```

---

## How the Investigation Workflow Operates

1. **Plan** — validates the question, paper limit, and cooperative workflow deadline.
2. **Discover** — searches OpenAlex (unless `skip_discovery=true`).
3. **Select** — chooses open-access candidates with valid PDF URLs.
4. **Ingest** — downloads PDFs securely, extracts text with `pypdf`, chunks pages, generates Gemini embeddings, and indexes atomically into SQLite.
5. **Retrieve** — retrieves relevant passages with paper-diversity balancing.
6. **Analyse** — runs cross-paper contradiction analysis and/or research gap identification (if enabled).
7. **Verify** — breaks the synthesized answer into atomic claims and verifies each against retrieved passages (if enabled).
8. **Report** — returns a structured `WorkflowResponse` containing all completed sections, scope caveats, skipped-paper reasons, and stage execution audit events (`completed`, `skipped`, `failed`).

> **Note:** `POST /research/investigate` executes synchronously as a single HTTP request without real-time streaming progress. The frontend displays an honest elapsed-time indicator and shows actual per-stage statuses once the response arrives.

---

## Setup & Configuration

### Prerequisites
- Python 3.11+ (tested with Python 3.13)
- Node.js 18+ (tested with Node.js 24)
- An OpenAlex API key and a Google Gemini API key

### 1. Environment Variables

Copy [.env.example](.env.example) to `backend/.env` and fill in your local credentials. **Never commit `backend/.env`.**

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `OPENALEX_API_KEY` | Yes (for discovery) | `""` | OpenAlex API key |
| `GEMINI_API_KEY` | Yes (for embeddings/LLM) | `None` | Google Gemini API key |
| `EMBEDDING_MODEL` | No | `gemini-embedding-001` | Embedding model identifier |
| `EMBEDDING_DIMENSIONS` | No | `768` | Vector dimensionality (128–3072) |
| `LLM_MODEL` | No | `gemini-3.5-flash-lite` | Default Gemini LLM model |
| `VECTOR_STORE_BACKEND` | No | `sqlite` | Only `sqlite` is currently implemented |
| `VECTOR_DB_PATH` | No | `data/researchpilot.db` | SQLite database path (relative to `backend/`) |
| `PDF_STORAGE_DIR` | No | `data/papers` | Downloaded PDF directory (relative to `backend/`) |
| `RAG_MIN_RELEVANCE_SCORE` | No | `0.55` | Experimental retrieval threshold |
| `VERIFY_MAX_CLAIMS` | No | `6` | Maximum claims verified per request |
| `WORKFLOW_MAX_PAPERS` | No | `3` | Default max papers in autonomous investigations |
| `WORKFLOW_TIMEOUT_SECONDS` | No | `120` | Cooperative workflow deadline |
| `ALLOWED_ORIGINS` | No | `http://localhost:5173,http://127.0.0.1:5173` | Explicit CORS allowlist (never `*`) |

### 2. Backend Setup

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

Start the FastAPI server from the repository root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```

### 3. Frontend Setup

```powershell
cd frontend
npm.cmd install   # Use `npm install` outside restricted PowerShell execution policies
npm.cmd run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api/*` requests to `http://127.0.0.1:8000`.

Optional frontend environment variable (`frontend/.env.example`):
- `VITE_API_BASE_URL` — override API base URL if not using the Vite `/api` proxy.

---

## API Endpoint Overview

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/` | Welcome / running status |
| `GET` | `/health` | Health check |
| `GET` | `/research/search?topic=&limit=` | OpenAlex paper discovery (`limit`: 1–25) |
| `GET` | `/corpus/papers` | List indexed papers, chunk counts & active models |
| `POST` | `/corpus/papers/ingest` | Ingest 1–5 validated OpenAlex IDs (optional `force_reindex`) |
| `DELETE` | `/corpus/papers?paper_id=` | Atomically remove a paper and its indexed chunks |
| `POST` | `/retrieval/search` | Direct semantic chunk search |
| `POST` | `/research/ask` | Evidence-grounded Q&A with verified citations |
| `POST` | `/research/verify` | Claim verification (question-only or supplied-answer mode) |
| `POST` | `/research/contradictions` | Cross-paper contradiction & comparability analysis |
| `POST` | `/research/gaps` | Author-stated limitations & corpus-scoped candidate gaps |
| `POST` | `/research/investigate` | Run bounded 8-stage autonomous investigation workflow |

---

## Verification Commands

```powershell
# Backend test suite (229 automated tests, mocked external providers)
cd backend
..\.venv\Scripts\python.exe -m pytest tests -q

# Frontend typecheck and production build
cd frontend
npm.cmd run typecheck
npm.cmd run build
```

---

## Security & Research Integrity Safeguards

- **SSRF protection on PDF downloads:** enforces HTTPS only, blocks embedded credentials/localhost/non-global IP ranges (via `ip.is_global`), validates DNS resolution (IPv4 + IPv6) on initial URLs and every manual redirect hop (max 5 hops), enforces 30 MB limit and `%PDF-` signature validation.
- **No client-supplied download URLs:** `/corpus/papers/ingest` accepts validated OpenAlex work IDs (`W<digits>` or `https://openalex.org/W<digits>`) only and resolves PDF URLs from OpenAlex metadata.
- **Secret redaction & safe logging:** API keys, credentials, and URL query strings are redacted in error messages and warning logs; `backend/.env` and `backend/data/` are gitignored.
- **Strict evidence grounding:** bibliographic metadata comes strictly from stored records, citations are allowlisted to retrieved chunks, supporting quotes are verified deterministically (handling PDF line-break hyphenation and Unicode punctuation without fuzzy guessing), and retrieved passages are treated as untrusted data.

---

## Current Limitations & Future Improvements

- **Vector store:** currently implemented with **SQLite + NumPy**. **PostgreSQL + pgvector** (`backend/db/schema_pgvector.sql`) is a planned future backend, not yet implemented.
- **Report persistence:** investigation reports are stored only in **browser `localStorage`** (up to 12 entries). Clearing browser data removes saved history; server-side persistence is future work.
- **Synchronous workflow execution:** `POST /research/investigate` does not stream real-time per-stage progress. Adding background jobs with Server-Sent Events (SSE) or polling is planned for a future version.
- **Corpus-scoped research gaps:** candidate research gaps reflect only the papers indexed in your local library and are **not** proof that no relevant research exists globally.
- **Heuristic confidence scores:** `evidence_strength_score` and confidence levels are deterministic heuristics, not calibrated scientific probabilities. Cosine similarity is strictly a retrieval relevance signal.
- **Residual SSRF TOCTOU risk:** pre-flight DNS checks do not fully prevent DNS rebinding without pinned-IP HTTP transport or egress firewall rules.
- **OpenAlex metadata & search:** `GET /research/search` does not expose offset pagination (limit 1–25) or journal/venue names.
- **Frontend automated tests:** TypeScript checking and production builds pass, while automated component/E2E tests (e.g., Vitest/Playwright) and live browser smoke-testing remain future work.
