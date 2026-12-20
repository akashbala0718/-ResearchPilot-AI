import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Clock,
  Compass,
  FileText,
  Loader2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { runInvestigationWorkflow } from "../api/researchApi";
import { AlertBanner } from "../components/common/AlertBanner";
import { AdvancedPanel } from "../components/common/DisclosureSection";
import { ErrorCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { StageTimeline } from "../components/evidence/StageTimeline";
import { useSession } from "../context/SessionContext";
import type { WorkflowResponse, WorkflowStageName } from "../types/api";
import { formatDuration } from "../utils/format";
import { toFriendlyError, type FriendlyErrorInfo } from "../utils/friendlyError";

const WORKFLOW_STEPS: Array<{ stage: WorkflowStageName; title: string; description: string }> = [
  {
    stage: "plan",
    title: "Planning the research",
    description: "Sets up the steps and paper limit for your question.",
  },
  {
    stage: "discover",
    title: "Finding academic papers",
    description: "Searches published research for relevant studies.",
  },
  {
    stage: "select",
    title: "Selecting relevant papers",
    description: "Picks open-access papers with downloadable PDFs.",
  },
  {
    stage: "ingest",
    title: "Adding papers to the library",
    description: "Reads PDFs and saves searchable evidence passages.",
  },
  {
    stage: "retrieve",
    title: "Finding relevant evidence",
    description: "Gathers the most useful passages for your question.",
  },
  {
    stage: "analyse",
    title: "Analysing findings",
    description: "Looks for differing findings and possible research gaps.",
  },
  {
    stage: "verify",
    title: "Checking claims",
    description: "Verifies individual statements and quoted text.",
  },
  {
    stage: "report",
    title: "Preparing the report",
    description: "Combines results, sources, and scope notes into a summary.",
  },
];

const STAGE_LABEL_MAP: Record<WorkflowStageName, string> = Object.fromEntries(
  WORKFLOW_STEPS.map((s) => [s.stage, s.title]),
) as Record<WorkflowStageName, string>;

export function InvestigatePage() {
  const { corpus, isAdvancedMode, recordInvestigation, refreshCorpus } = useSession();

  const [question, setQuestion] = useState("");
  const [maxPapers, setMaxPapers] = useState<number>(3);
  const [skipDiscovery, setSkipDiscovery] = useState(false);
  const [includeContradictions, setIncludeContradictions] = useState(true);
  const [includeGaps, setIncludeGaps] = useState(true);
  const [verifyClaims, setVerifyClaims] = useState(true);
  const [maxClaims, setMaxClaims] = useState<number>(6);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [running, setRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<FriendlyErrorInfo | null>(null);
  const [result, setResult] = useState<WorkflowResponse | null>(null);

  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [running]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (running) return;

    const trimmed = question.trim();
    if (trimmed.length < 5) {
      setValidationError("Please enter a research question or topic (at least 5 characters).");
      return;
    }
    if (trimmed.length > 2000) {
      setValidationError("Please shorten your question to under 2,000 characters.");
      return;
    }

    setValidationError(null);
    setError(null);
    setResult(null);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    try {
      const data = await runInvestigationWorkflow(
        {
          question: trimmed,
          max_papers: maxPapers,
          skip_discovery: skipDiscovery,
          include_contradictions: includeContradictions,
          include_gaps: includeGaps,
          verify_claims: verifyClaims,
          max_claims: isAdvancedMode ? maxClaims : 6,
        },
        controller.signal,
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      setResult(data);
      recordInvestigation(data);
      void refreshCorpus();
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setError(toFriendlyError(err, "We could not finish this investigation."));
    } finally {
      if (mountedRef.current && !controller.signal.aborted) {
        setRunning(false);
      }
    }
  };

  const canSkipWithoutLibrary = skipDiscovery && (corpus?.total_papers ?? 0) === 0;

  return (
    <div className="space-y-6">
      {/* Header & form */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
        <div className="max-w-2xl">
          <h2 className="font-serif text-xl font-bold text-ink">Research a Topic</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
            Enter a topic or question and ResearchPilot will find open-access papers, read them,
            check claims, compare findings, and prepare a structured report saved on this device.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div>
            <label
              htmlFor="investigate-question"
              className="block text-xs font-medium text-ink-secondary"
            >
              What topic or question should ResearchPilot investigate?
            </label>
            <textarea
              id="investigate-question"
              rows={3}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="e.g., How does retrieval augmented generation improve factual accuracy in question answering?"
              aria-invalid={Boolean(validationError)}
              disabled={running}
              className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper/40 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none disabled:opacity-60"
            />
            {validationError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-conflict-text">
                {validationError}
              </p>
            )}
          </div>

          <AdvancedPanel
            title={
              isAdvancedMode
                ? "Workflow Options"
                : "Customize what this investigation includes (optional)"
            }
            description={
              isAdvancedMode
                ? "Configure max_papers, skip_discovery, analysis toggles, and max_claims."
                : "Leave defaults if you want a complete investigation."
            }
            defaultOpen={isAdvancedMode}
          >
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="investigate-max-papers"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Papers to find and read (1–5)
                  </label>
                  <select
                    id="investigate-max-papers"
                    value={maxPapers}
                    onChange={(e) => setMaxPapers(Number(e.target.value))}
                    disabled={running}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus:border-indigo-brand focus:outline-none"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        Up to {n} {n === 1 ? "paper" : "papers"}
                      </option>
                    ))}
                  </select>
                </div>

                {isAdvancedMode && (
                  <div>
                    <label
                      htmlFor="investigate-max-claims"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Max claims to verify (1–12)
                    </label>
                    <input
                      id="investigate-max-claims"
                      type="number"
                      min={1}
                      max={12}
                      value={maxClaims}
                      onChange={(e) =>
                        setMaxClaims(Math.max(1, Math.min(12, Number(e.target.value) || 1)))
                      }
                      disabled={running || !verifyClaims}
                      className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus:border-indigo-brand focus:outline-none disabled:opacity-60"
                    />
                  </div>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-paper/60 px-3 py-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={skipDiscovery}
                    onChange={(e) => setSkipDiscovery(e.target.checked)}
                    disabled={running}
                    className="h-4 w-4 rounded border-border-strong text-indigo-brand focus:ring-indigo-brand"
                  />
                  <span>Use only papers already in my library</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-paper/60 px-3 py-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={verifyClaims}
                    onChange={(e) => setVerifyClaims(e.target.checked)}
                    disabled={running}
                    className="h-4 w-4 rounded border-border-strong text-indigo-brand focus:ring-indigo-brand"
                  />
                  <span>Check individual claims against evidence</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-paper/60 px-3 py-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={includeContradictions}
                    onChange={(e) => setIncludeContradictions(e.target.checked)}
                    disabled={running}
                    className="h-4 w-4 rounded border-border-strong text-indigo-brand focus:ring-indigo-brand"
                  />
                  <span>Compare differing findings across papers</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-paper/60 px-3 py-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={includeGaps}
                    onChange={(e) => setIncludeGaps(e.target.checked)}
                    disabled={running}
                    className="h-4 w-4 rounded border-border-strong text-indigo-brand focus:ring-indigo-brand"
                  />
                  <span>Look for limitations and unanswered questions</span>
                </label>
              </div>

              {canSkipWithoutLibrary && (
                <AlertBanner variant="warning" title="Your library is empty">
                  Turn off &ldquo;Use only papers already in my library&rdquo; so ResearchPilot can
                  search for open-access papers automatically.
                </AlertBanner>
              )}
            </div>
          </AdvancedPanel>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              Typical investigations can take 30–120 seconds depending on papers downloaded.
            </p>
            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Compass className="h-4 w-4" aria-hidden="true" />
              )}
              {running ? "Investigating..." : "Start Research"}
            </button>
          </div>
        </form>
      </section>

      {/* Honest blocking loading state (no fabricated per-stage live progress!) */}
      {running && (
        <section
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-indigo-200 bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Loader2 className="h-6 w-6 shrink-0 animate-spin text-indigo-brand" aria-hidden="true" />
              <div>
                <h3 className="font-serif text-base font-semibold text-ink">
                  Investigation in progress
                </h3>
                <p className="text-xs text-ink-secondary">
                  The service runs all steps together and returns full results when finished.
                  Individual step outcomes will appear automatically once complete.
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-soft px-3 py-1 font-mono text-xs font-semibold text-indigo-brand">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {elapsedSeconds}s elapsed
            </span>
          </div>

          <p className="mt-4 text-xs text-ink-muted">
            Please keep this page open until the request finishes. No live step-by-step progress
            stream is available yet.
          </p>
        </section>
      )}

      {/* Error state */}
      {!running && error && (
        <ErrorCard
          title={error.title}
          message={
            isAdvancedMode && error.technicalDetail
              ? `${error.message} ${error.nextStep} (${error.technicalDetail})`
              : `${error.message} ${error.nextStep}`
          }
          onRetry={() => {
            if (question.trim().length >= 5) {
              const fakeEvent = { preventDefault() {} } as FormEvent<HTMLFormElement>;
              void handleSubmit(fakeEvent);
            }
          }}
        />
      )}

      {/* Actual completed/partial/failed workflow results */}
      {!running && !error && result && (
        <section className="space-y-5 rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                Investigation Result
              </p>
              <h3 className="mt-1 font-serif text-lg font-semibold text-ink">{result.question}</h3>
              <p className="mt-1 text-xs text-ink-muted">
                Finished in {formatDuration(result.total_duration_ms)}
                {result.failed_stage
                  ? ` · Issue in: ${STAGE_LABEL_MAP[result.failed_stage] ?? result.failed_stage}`
                  : ""}
                {isAdvancedMode && ` · ${result.total_llm_calls} LLM calls`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={result.status} />
              <Link
                to="/report"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-brand px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                View Full Report
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-paper/60 p-3.5">
              <p className="text-xs text-ink-muted">Papers found</p>
              <p className="mt-1 font-mono text-xl font-semibold text-ink">
                {result.discovered_papers.length}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-paper/60 p-3.5">
              <p className="text-xs text-ink-muted">Papers selected</p>
              <p className="mt-1 font-mono text-xl font-semibold text-ink">
                {result.selected_papers.length}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-paper/60 p-3.5">
              <p className="text-xs text-ink-muted">Added to library</p>
              <p className="mt-1 font-mono text-xl font-semibold text-ink">
                {result.ingested_papers.length}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-paper/60 p-3.5">
              <p className="text-xs text-ink-muted">Skipped papers</p>
              <p className="mt-1 font-mono text-xl font-semibold text-ink">
                {result.skipped_papers.length}
              </p>
            </div>
          </div>

          {result.synthesis && (
            <div className="rounded-xl border border-border bg-paper/50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Summary Preview
              </p>
              <p className="mt-1.5 line-clamp-4 font-serif text-sm leading-relaxed text-ink-secondary">
                {result.synthesis.answer}
              </p>
            </div>
          )}

          {result.status === "partial" && (
            <AlertBanner variant="warning" title="Partially completed">
              Some steps could not finish within the time or service limits. The report includes
              every verified section that completed.
            </AlertBanner>
          )}

          {result.status === "failed" && (
            <AlertBanner variant="error" title="Investigation could not finish">
              ResearchPilot could not complete this investigation. Review the steps below or try
              again with fewer papers.
            </AlertBanner>
          )}

          <AlertBanner variant="caveat" title="Scope reminder">
            {result.corpus_caveat}
          </AlertBanner>

          {/* Actual stage audit returned by the backend */}
          <AdvancedPanel
            title="How ResearchPilot ran each step"
            description="Actual step-by-step outcome reported after the investigation finished."
            defaultOpen={result.status !== "completed" || isAdvancedMode}
          >
            <StageTimeline
              stages={result.stages}
            />
            {isAdvancedMode && result.deadline_note && (
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">{result.deadline_note}</p>
            )}
          </AdvancedPanel>
        </section>
      )}

      {/* 8-stage overview (shown before any run completes so users know what to expect) */}
      {!result && (
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
          <h3 className="font-serif text-base font-semibold text-ink">
            Steps included in an investigation
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            When you start research, ResearchPilot works through these eight steps and reports the
            exact outcome of each one afterward.
          </p>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((step, idx) => (
              <li
                key={step.stage}
                className="rounded-xl border border-border bg-paper/60 p-3.5 text-xs"
              >
                <span className="font-mono text-[11px] font-semibold text-indigo-brand">
                  Step {idx + 1}
                </span>
                <p className="mt-1 font-semibold text-ink">{step.title}</p>
                <p className="mt-0.5 leading-relaxed text-ink-muted">{step.description}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
