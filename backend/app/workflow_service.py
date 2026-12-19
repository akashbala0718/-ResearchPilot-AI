import asyncio
from dataclasses import dataclass, field
import inspect
import time
from typing import Any, Callable, Optional

from app.analysis_service import (
    ContradictionService,
    ResearchGapService,
)
from app.chunking_service import create_chunks
from app.config import settings
from app.embedding_service import (
    EmbeddingConfigurationError,
    EmbeddingError,
    GeminiEmbeddingProvider,
)
from app.llm_service import (
    GeminiLLMProvider,
    LLMConfigurationError,
    LLMError,
)
from app.pdf_service import download_pdf, extract_text_from_pdf
from app.rag_service import RAGService
from app.research_service import search_papers
from app.retrieval_service import RetrievalService
from app.schemas import (
    ContradictionResponse,
    PaperMetadata,
    PaperSummary,
    RAGQuestionResponse,
    ResearchGapResponse,
    SkippedPaper,
    StageEvent,
    VerificationResponse,
    WorkflowResponse,
    WorkflowStageName,
    WorkflowStatus,
)
from app.vector_store import IndexMismatchError, VectorStoreError, create_vector_store
from app.verification_service import VerificationService


DEADLINE_NOTE = (
    "Workflow deadline is enforced cooperatively between stages alongside provider-level "
    "timeouts. Synchronous in-flight HTTP, embedding, or LLM calls cannot always be "
    "forcibly cancelled mid-request."
)


def _redact_known_secrets(text: str) -> str:
    redacted = text
    for secret in (settings.OPENALEX_API_KEY, settings.GEMINI_API_KEY):
        if secret and secret.strip() and secret in redacted:
            redacted = redacted.replace(secret, "[REDACTED]")
    return redacted


def _run_maybe_async(value: Any) -> Any:
    if inspect.isawaitable(value):
        return asyncio.run(value)
    return value


def _raw_paper_to_summary(paper: dict) -> PaperSummary:
    paper_id = str(paper.get("id") or paper.get("paper_id") or "")
    return PaperSummary(
        paper_id=paper_id,
        title=paper.get("title"),
        publication_year=paper.get("publication_year"),
        doi=paper.get("doi"),
        landing_page_url=paper.get("landing_page_url"),
        pdf_url=paper.get("pdf_url"),
        authors=list(paper.get("authors") or []),
    )


def _raw_paper_to_metadata(paper: dict) -> PaperMetadata:
    return PaperMetadata(
        paper_id=str(paper.get("id") or paper.get("paper_id")),
        title=paper.get("title"),
        abstract=paper.get("abstract"),
        pdf_url=paper.get("pdf_url"),
        publication_year=paper.get("publication_year"),
        doi=paper.get("doi"),
        authors=list(paper.get("authors") or []),
        open_access=paper.get("open_access"),
        landing_page_url=paper.get("landing_page_url"),
    )


@dataclass
class WorkflowState:
    """Mutable typed state passed explicitly through the 8 workflow stages."""

    question: str
    max_papers: int
    skip_discovery: bool
    include_contradictions: bool
    include_gaps: bool
    verify_claims: bool
    max_claims: int
    deadline: float
    started_at: float
    stages: list[StageEvent] = field(default_factory=list)
    raw_discovered: list[dict] = field(default_factory=list)
    discovered_papers: list[PaperSummary] = field(default_factory=list)
    raw_selected: list[dict] = field(default_factory=list)
    selected_papers: list[PaperSummary] = field(default_factory=list)
    ingested_papers: list[PaperSummary] = field(default_factory=list)
    skipped_papers: list[SkippedPaper] = field(default_factory=list)
    indexed_chunk_count: int = 0
    synthesis: Optional[RAGQuestionResponse] = None
    verification: Optional[VerificationResponse] = None
    contradictions: Optional[ContradictionResponse] = None
    research_gaps: Optional[ResearchGapResponse] = None
    failed_stage: Optional[WorkflowStageName] = None
    had_non_fatal_failure: bool = False
    total_llm_calls: int = 0


class ResearchWorkflowService:
    """Explicit 8-stage bounded state machine (no LangGraph dependency required).

    Stages: plan -> discover -> select -> ingest -> retrieve -> analyse -> verify -> report.
    """

    def __init__(
        self,
        retrieval_service: RetrievalService,
        rag_service: RAGService,
        verification_service: VerificationService,
        contradiction_service: ContradictionService,
        gap_service: ResearchGapService,
        search_papers_fn: Callable[..., Any] = search_papers,
        download_pdf_fn: Callable[..., Any] = download_pdf,
        extract_pdf_fn: Callable[..., Any] = extract_text_from_pdf,
        create_chunks_fn: Callable[..., Any] = create_chunks,
        max_stage_retries: Optional[int] = None,
        timeout_seconds: Optional[float] = None,
    ) -> None:
        self.retrieval_service = retrieval_service
        self.rag_service = rag_service
        self.verification_service = verification_service
        self.contradiction_service = contradiction_service
        self.gap_service = gap_service
        self.search_papers_fn = search_papers_fn
        self.download_pdf_fn = download_pdf_fn
        self.extract_pdf_fn = extract_pdf_fn
        self.create_chunks_fn = create_chunks_fn
        self.max_stage_retries = (
            settings.WORKFLOW_MAX_STAGE_RETRIES
            if max_stage_retries is None
            else max_stage_retries
        )
        self.timeout_seconds = (
            settings.WORKFLOW_TIMEOUT_SECONDS
            if timeout_seconds is None
            else timeout_seconds
        )

    @staticmethod
    def _remaining_seconds(state: WorkflowState) -> float:
        return state.deadline - time.monotonic()

    @staticmethod
    def _is_non_retryable(exc: Exception) -> bool:
        return isinstance(
            exc,
            (
                EmbeddingConfigurationError,
                LLMConfigurationError,
                IndexMismatchError,
                ValueError,
            ),
        )

    def _record_skipped(
        self,
        state: WorkflowState,
        stage: WorkflowStageName,
        message: str,
    ) -> None:
        state.stages.append(
            StageEvent(
                stage=stage,
                status="skipped",
                attempts=0,
                duration_ms=0,
                message=message,
            )
        )

    def _check_deadline_or_record(
        self,
        state: WorkflowState,
        stage: WorkflowStageName,
    ) -> bool:
        if self._remaining_seconds(state) <= 0:
            state.stages.append(
                StageEvent(
                    stage=stage,
                    status="failed",
                    attempts=0,
                    duration_ms=0,
                    message="Workflow deadline exceeded before stage started.",
                    error="Workflow deadline exceeded.",
                )
            )
            state.failed_stage = stage
            return False
        return True

    def _run_stage_with_retries(
        self,
        state: WorkflowState,
        stage: WorkflowStageName,
        fn: Callable[[], str],
        fatal: bool = False,
    ) -> bool:
        if not self._check_deadline_or_record(state, stage):
            return False

        t0 = time.monotonic()
        attempts = 0
        last_error: Optional[Exception] = None

        while attempts <= self.max_stage_retries:
            attempts += 1
            try:
                message = fn()
                state.stages.append(
                    StageEvent(
                        stage=stage,
                        status="completed",
                        attempts=attempts,
                        duration_ms=max(0, int((time.monotonic() - t0) * 1000)),
                        message=message,
                    )
                )
                return True
            except Exception as exc:
                last_error = exc
                if self._is_non_retryable(exc) or self._remaining_seconds(state) <= 0:
                    break
                if attempts > self.max_stage_retries:
                    break

        safe_err = _redact_known_secrets(str(last_error or "Unknown stage error."))
        state.stages.append(
            StageEvent(
                stage=stage,
                status="failed",
                attempts=attempts,
                duration_ms=max(0, int((time.monotonic() - t0) * 1000)),
                message=f"Stage '{stage}' failed after {attempts} attempt(s).",
                error=safe_err,
            )
        )
        if fatal:
            state.failed_stage = stage
        else:
            state.had_non_fatal_failure = True
        return False

    def run(
        self,
        question: str,
        max_papers: Optional[int] = None,
        skip_discovery: bool = False,
        include_contradictions: bool = True,
        include_gaps: bool = True,
        verify_claims: bool = True,
        max_claims: Optional[int] = None,
    ) -> WorkflowResponse:
        cleaned_question = (question or "").strip()
        if len(cleaned_question) < 5:
            raise ValueError("question must be at least 5 non-whitespace characters.")

        paper_limit = settings.WORKFLOW_MAX_PAPERS if max_papers is None else max_papers
        claim_limit = settings.VERIFY_MAX_CLAIMS if max_claims is None else max_claims
        if paper_limit < 1:
            raise ValueError("max_papers must be at least 1.")
        if claim_limit < 1:
            raise ValueError("max_claims must be at least 1.")

        started_at = time.monotonic()
        state = WorkflowState(
            question=cleaned_question,
            max_papers=paper_limit,
            skip_discovery=skip_discovery,
            include_contradictions=include_contradictions,
            include_gaps=include_gaps,
            verify_claims=verify_claims,
            max_claims=claim_limit,
            deadline=started_at + self.timeout_seconds,
            started_at=started_at,
        )

        # Stage 1: plan
        if self._check_deadline_or_record(state, "plan"):
            state.stages.append(
                StageEvent(
                    stage="plan",
                    status="completed",
                    attempts=1,
                    duration_ms=0,
                    message=(
                        f"Planned workflow (max_papers={paper_limit}, "
                        f"skip_discovery={skip_discovery}, max_claims={claim_limit}, "
                        f"timeout={self.timeout_seconds:.0f}s)."
                    ),
                )
            )
        else:
            return self._build_response(state, "failed")

        # Stage 2: discover
        if state.skip_discovery:
            self._record_skipped(state, "discover", "Skipped discovery (using indexed corpus).")
        else:
            def _discover() -> str:
                limit = max(paper_limit * 3, 10)
                results = _run_maybe_async(
                    self.search_papers_fn(topic=cleaned_question, limit=limit)
                )
                papers = list((results or {}).get("papers") or [])
                state.raw_discovered = papers
                state.discovered_papers = [
                    _raw_paper_to_summary(p) for p in papers if p.get("id") or p.get("paper_id")
                ]
                return f"Discovered {len(state.discovered_papers)} candidate paper(s)."

            if not self._run_stage_with_retries(state, "discover", _discover, fatal=False):
                # Fall back to already-indexed corpus if discovery fails.
                if self.retrieval_service.vector_store.count_chunks() == 0:
                    state.failed_stage = "discover"
                    return self._build_response(state, "failed")

        # Stage 3: select
        if state.skip_discovery or not state.raw_discovered:
            reason = (
                "Skipped selection (discovery skipped)."
                if state.skip_discovery
                else "Skipped selection (no discovered papers)."
            )
            self._record_skipped(state, "select", reason)
        elif self._check_deadline_or_record(state, "select"):
            t0 = time.monotonic()
            selected_raw: list[dict] = []
            for paper in state.raw_discovered:
                if len(selected_raw) >= paper_limit:
                    break
                paper_id = paper.get("id") or paper.get("paper_id")
                pdf_url = paper.get("pdf_url")
                if not paper_id or not pdf_url:
                    state.skipped_papers.append(
                        SkippedPaper(
                            paper_id=str(paper_id) if paper_id else None,
                            title=paper.get("title"),
                            reason="Missing paper ID or open-access PDF URL.",
                        )
                    )
                    continue
                selected_raw.append(paper)
            state.raw_selected = selected_raw
            state.selected_papers = [_raw_paper_to_summary(p) for p in selected_raw]
            state.stages.append(
                StageEvent(
                    stage="select",
                    status="completed",
                    attempts=1,
                    duration_ms=max(0, int((time.monotonic() - t0) * 1000)),
                    message=f"Selected {len(state.selected_papers)} open-access paper(s) for ingestion.",
                )
            )
        else:
            return self._build_response(state, "failed")

        # Stage 4: ingest
        if state.skip_discovery or not state.raw_selected:
            reason = (
                "Skipped ingestion (discovery skipped)."
                if state.skip_discovery
                else "Skipped ingestion (no selectable open-access PDFs)."
            )
            self._record_skipped(state, "ingest", reason)
        elif self._check_deadline_or_record(state, "ingest"):
            t0 = time.monotonic()
            for paper in state.raw_selected:
                if self._remaining_seconds(state) <= 0:
                    state.skipped_papers.append(
                        SkippedPaper(
                            paper_id=str(paper.get("id") or paper.get("paper_id") or ""),
                            title=paper.get("title"),
                            reason="Workflow deadline exceeded before paper ingestion.",
                        )
                    )
                    state.had_non_fatal_failure = True
                    continue

                pid = str(paper.get("id") or paper.get("paper_id"))
                try:
                    pdf_path = _run_maybe_async(
                        self.download_pdf_fn(pdf_url=paper["pdf_url"], paper_id=pid)
                    )
                    extracted = self.extract_pdf_fn(pdf_path)
                    chunk_data = self.create_chunks_fn(
                        pages=extracted["pages"],
                        paper_id=pid,
                        chunk_size=500,
                        overlap=50,
                    )
                    chunks = list((chunk_data or {}).get("chunks") or [])
                    if not chunks:
                        state.skipped_papers.append(
                            SkippedPaper(
                                paper_id=pid,
                                title=paper.get("title"),
                                reason="No extractable text chunks found in PDF.",
                            )
                        )
                        continue
                    self.retrieval_service.reindex_paper(
                        paper=_raw_paper_to_metadata(paper),
                        chunks=chunks,
                    )
                    state.ingested_papers.append(_raw_paper_to_summary(paper))
                except Exception as exc:
                    state.had_non_fatal_failure = True
                    state.skipped_papers.append(
                        SkippedPaper(
                            paper_id=pid,
                            title=paper.get("title"),
                            reason=_redact_known_secrets(str(exc)),
                        )
                    )

            status_val = "completed" if state.ingested_papers or not state.raw_selected else "failed"
            if status_val == "failed":
                state.had_non_fatal_failure = True
            state.stages.append(
                StageEvent(
                    stage="ingest",
                    status=status_val,
                    attempts=1,
                    duration_ms=max(0, int((time.monotonic() - t0) * 1000)),
                    message=(
                        f"Ingested {len(state.ingested_papers)} paper(s); "
                        f"skipped {len(state.skipped_papers)} paper(s)."
                    ),
                    error=(
                        "All selected papers failed ingestion."
                        if status_val == "failed"
                        else None
                    ),
                )
            )
        else:
            return self._build_response(state, "failed")

        # Stage 5: retrieve (confirm corpus availability before LLM synthesis)
        if not self._check_deadline_or_record(state, "retrieve"):
            return self._build_response(state, self._derive_status(state))

        def _retrieve_check() -> str:
            meta = self.retrieval_service.vector_store.get_metadata()
            state.indexed_chunk_count = meta.total_chunks
            return (
                f"Indexed corpus has {meta.total_papers} paper(s) and "
                f"{meta.total_chunks} chunk(s)."
            )

        if not self._run_stage_with_retries(state, "retrieve", _retrieve_check, fatal=True):
            return self._build_response(state, self._derive_status(state))

        # Stage 6: analyse (Phase 2 RAG synthesis + optional contradictions & candidate gaps)
        if not self._check_deadline_or_record(state, "analyse"):
            return self._build_response(state, self._derive_status(state))

        def _analyse() -> str:
            rag_resp = self.rag_service.answer_question(question=cleaned_question)
            state.synthesis = rag_resp
            if rag_resp.llm_model is not None:
                state.total_llm_calls += 1

            notes = [f"RAG status={rag_resp.status}"]

            if state.include_contradictions and self._remaining_seconds(state) > 0:
                c_resp = self.contradiction_service.detect_contradictions(topic=cleaned_question)
                state.contradictions = c_resp
                state.total_llm_calls += c_resp.llm_calls_made
                notes.append(f"contradictions={len(c_resp.contradictions)}")
            elif state.include_contradictions:
                state.had_non_fatal_failure = True
                notes.append("contradictions skipped (deadline)")

            if state.include_gaps and self._remaining_seconds(state) > 0:
                g_resp = self.gap_service.identify_gaps(topic=cleaned_question)
                state.research_gaps = g_resp
                state.total_llm_calls += g_resp.llm_calls_made
                notes.append(f"candidate_gaps={len(g_resp.candidate_gaps)}")
            elif state.include_gaps:
                state.had_non_fatal_failure = True
                notes.append("gaps skipped (deadline)")

            return "; ".join(notes) + "."

        self._run_stage_with_retries(state, "analyse", _analyse, fatal=False)

        # Stage 7: verify (Phase 3 claim verification on synthesis)
        if not state.verify_claims:
            self._record_skipped(state, "verify", "Skipped claim verification per request.")
        elif state.synthesis is None or state.synthesis.status == "insufficient_evidence":
            self._record_skipped(
                state,
                "verify",
                "Skipped claim verification (no grounded synthesis answer to verify).",
            )
        elif not self._check_deadline_or_record(state, "verify"):
            return self._build_response(state, self._derive_status(state))
        else:
            def _verify() -> str:
                assert state.synthesis is not None
                v_resp = self.verification_service.verify(
                    question=cleaned_question,
                    answer=state.synthesis.answer,
                    max_claims=state.max_claims,
                )
                state.verification = v_resp
                state.total_llm_calls += v_resp.llm_calls_made
                return (
                    f"Verified {len(v_resp.claims)} claim(s); "
                    f"overall_status={v_resp.overall_status}."
                )

            self._run_stage_with_retries(state, "verify", _verify, fatal=False)

        # Stage 8: report
        if self._check_deadline_or_record(state, "report"):
            state.stages.append(
                StageEvent(
                    stage="report",
                    status="completed",
                    attempts=1,
                    duration_ms=0,
                    message="Assembled structured research investigation report.",
                )
            )
        return self._build_response(state, self._derive_status(state))

    @staticmethod
    def _derive_status(state: WorkflowState) -> WorkflowStatus:
        if state.failed_stage is not None:
            has_any_output = any(
                x is not None
                for x in (
                    state.synthesis,
                    state.verification,
                    state.contradictions,
                    state.research_gaps,
                )
            )
            return "partial" if has_any_output else "failed"
        if state.synthesis is None and state.contradictions is None and state.research_gaps is None:
            return "failed"
        if state.had_non_fatal_failure:
            return "partial"
        return "completed"

    @staticmethod
    def _build_response(state: WorkflowState, status: WorkflowStatus) -> WorkflowResponse:
        papers_count = len(state.ingested_papers)
        corpus_caveat = (
            "All synthesis, claim verifications, contradiction comparisons, and candidate "
            "research gaps are strictly scoped to the currently indexed corpus "
            f"({state.indexed_chunk_count} chunk(s); {papers_count} paper(s) newly ingested in this run). "
            "Outputs do not represent exhaustive literature coverage or global novelty."
        )
        return WorkflowResponse(
            question=state.question,
            status=status,
            failed_stage=state.failed_stage,
            stages=state.stages,
            discovered_papers=state.discovered_papers,
            selected_papers=state.selected_papers,
            ingested_papers=state.ingested_papers,
            skipped_papers=state.skipped_papers,
            synthesis=state.synthesis,
            verification=state.verification,
            contradictions=state.contradictions,
            research_gaps=state.research_gaps,
            corpus_caveat=corpus_caveat,
            total_llm_calls=state.total_llm_calls,
            total_duration_ms=max(0, int((time.monotonic() - state.started_at) * 1000)),
            deadline_note=DEADLINE_NOTE,
        )


def build_default_workflow_service() -> ResearchWorkflowService:
    """Create the default ResearchWorkflowService sharing one provider/store instance."""
    embed_provider = GeminiEmbeddingProvider()
    llm_provider = GeminiLLMProvider()
    store = create_vector_store()
    retrieval_service = RetrievalService(
        embedding_provider=embed_provider,
        vector_store=store,
    )
    rag_service = RAGService(
        retrieval_service=retrieval_service,
        llm_provider=llm_provider,
    )
    verification_service = VerificationService(
        retrieval_service=retrieval_service,
        llm_provider=llm_provider,
        rag_service=rag_service,
    )
    contradiction_service = ContradictionService(
        retrieval_service=retrieval_service,
        llm_provider=llm_provider,
    )
    gap_service = ResearchGapService(
        retrieval_service=retrieval_service,
        llm_provider=llm_provider,
    )
    return ResearchWorkflowService(
        retrieval_service=retrieval_service,
        rag_service=rag_service,
        verification_service=verification_service,
        contradiction_service=contradiction_service,
        gap_service=gap_service,
    )
