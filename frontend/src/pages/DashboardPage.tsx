import { useMemo } from "react";
import {
  ArrowRight,
  BookOpen,
  Compass,
  FileText,
  GitCompareArrows,
  Library,
  Lightbulb,
  MessageSquareQuote,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { AlertBanner } from "../components/common/AlertBanner";
import { AdvancedPanel } from "../components/common/DisclosureSection";
import { EmptyState, ErrorCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { useSession } from "../context/SessionContext";
import { formatDuration, formatRelativeDate } from "../utils/format";
import { sanitizeTechnicalText } from "../utils/friendlyError";

const RESEARCH_ACTIVITIES = [
  {
    to: "/discover",
    title: "Explore a Topic",
    description: "Find relevant academic papers about a research topic.",
    cta: "Find papers",
    icon: BookOpen,
    iconStyle: "bg-indigo-soft text-indigo-brand",
  },
  {
    to: "/ask",
    title: "Understand Research",
    description: "Ask questions and understand findings from your research library.",
    cta: "Ask a question",
    icon: MessageSquareQuote,
    iconStyle: "bg-teal-soft text-teal-verified",
  },
  {
    to: "/verify",
    title: "Check Research",
    description: "Verify research claims using supporting academic evidence.",
    cta: "Check a claim",
    icon: ShieldCheck,
    iconStyle: "bg-supported-bg text-supported-text",
  },
  {
    to: "/gaps",
    title: "Discover New Ideas",
    description: "Explore research gaps and potential research directions.",
    cta: "Explore gaps",
    icon: Lightbulb,
    iconStyle: "bg-partial-bg text-partial-text",
  },
];

const GETTING_STARTED_STEPS = [
  {
    number: "1",
    title: "Find papers",
    description: "Search published studies on any topic.",
    to: "/discover",
  },
  {
    number: "2",
    title: "Build your library",
    description: "Add open-access PDFs so ResearchPilot can read them.",
    to: "/corpus",
  },
  {
    number: "3",
    title: "Ask & verify",
    description: "Get answers with quotes and check claims against evidence.",
    to: "/ask",
  },
];

export function DashboardPage() {
  const {
    isAdvancedMode,
    backendStatus,
    corpus,
    corpusLoading,
    corpusError,
    refreshHealth,
    refreshCorpus,
    history,
    selectHistoryEntry,
  } = useSession();

  const hasInitialCorpusFailure = Boolean(corpusError) && !corpus;
  const isInitialLoading = corpusLoading && !corpus;
  const totalPapers = corpus?.total_papers ?? 0;
  const totalChunks = corpus?.total_chunks ?? 0;

  const yearSpanLabel = useMemo(() => {
    const years = (corpus?.papers ?? [])
      .map((paper) => paper.publication_year)
      .filter((year): year is number => typeof year === "number" && Number.isFinite(year));
    if (years.length === 0) return null;
    const min = Math.min(...years);
    const max = Math.max(...years);
    return min === max ? String(min) : `${min}–${max}`;
  }, [corpus]);

  const handleRetryStatus = () => {
    void refreshHealth();
    void refreshCorpus();
  };

  return (
    <div className="space-y-6">
      {/* Welcoming header */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-7">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-brand">
              Welcome to ResearchPilot
            </p>
            <h2 className="mt-1.5 font-serif text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">
              What would you like to research today?
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              ResearchPilot helps you find real published papers, ask questions grounded in your
              saved library, check whether claims are supported by evidence, and spot unanswered
              questions for future work.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Link
              to="/discover"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Find Research Papers
            </Link>
            <Link
              to="/investigate"
              className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Research a Topic
            </Link>
          </div>
        </div>
      </section>

      {/* Service / library error states */}
      {backendStatus === "offline" && (
        <AlertBanner variant="warning" title={isAdvancedMode ? "Backend API unreachable" : "Research service unavailable"}>
          {isAdvancedMode ? (
            <>
              Cannot reach <code className="font-mono text-xs">/api/health</code>. Start the
              FastAPI backend on port <code className="font-mono text-xs">8000</code> and refresh.
            </>
          ) : (
            "ResearchPilot cannot reach its research service right now. Make sure the app is running, then click Refresh."
          )}
        </AlertBanner>
      )}

      {corpusError && backendStatus !== "offline" && (
        <ErrorCard
          title={
            isAdvancedMode
              ? "Failed to load /corpus/papers"
              : "Could not load your research library"
          }
          message={
            isAdvancedMode
              ? sanitizeTechnicalText(corpusError)
              : "Your saved library could not be retrieved right now. Try refreshing in a moment."
          }
          onRetry={handleRetryStatus}
        />
      )}

      {/* Four primary research activity cards */}
      <section aria-labelledby="primary-activities-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="primary-activities-heading" className="font-serif text-lg font-semibold text-ink">
            Start a Research Activity
          </h3>
          <p className="text-xs text-ink-muted">Choose what you want to accomplish</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {RESEARCH_ACTIVITIES.map((activity) => {
            const Icon = activity.icon;
            return (
              <Link
                key={activity.to}
                to={activity.to}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-indigo-brand/40 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
              >
                <div>
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${activity.iconStyle}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h4 className="mt-4 font-serif text-base font-semibold text-ink group-hover:text-indigo-brand">
                    {activity.title}
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                    {activity.description}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-brand">
                  {activity.cta}
                  <ArrowRight
                    className="h-3.5 w-3.5 transition group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Library overview & recently explored */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Research Library Overview */}
        <section aria-labelledby="library-overview-heading" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 id="library-overview-heading" className="font-serif text-lg font-semibold text-ink">
              My Research Library
            </h3>
            <button
              type="button"
              onClick={() => void refreshCorpus()}
              disabled={corpusLoading}
              aria-label="Refresh library summary"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium text-ink-muted transition hover:border-border-strong hover:text-ink focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3 w-3 ${corpusLoading ? "animate-spin text-indigo-brand" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>

          <div className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-medium text-ink-muted">Saved papers</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-ink">
                  {isInitialLoading || hasInitialCorpusFailure ? "—" : totalPapers}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-ink-muted">
                  {isAdvancedMode ? "Indexed chunks" : "Evidence passages"}
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold text-ink">
                  {isInitialLoading || hasInitialCorpusFailure ? "—" : totalChunks}
                </p>
              </div>
            </div>

            {yearSpanLabel && !hasInitialCorpusFailure && (
              <p className="border-t border-border/70 pt-3 text-xs text-ink-secondary">
                Publication years in your library:{" "}
                <span className="font-semibold text-ink">{yearSpanLabel}</span>
              </p>
            )}

            {isInitialLoading && (
              <p className="border-t border-border/70 pt-3 text-xs text-ink-muted">
                Loading your research library...
              </p>
            )}

            {!isInitialLoading && !hasInitialCorpusFailure && totalPapers === 0 && (
              <div className="space-y-2 border-t border-border/70 pt-3">
                <p className="text-xs font-medium text-ink">Getting started</p>
                <ol className="space-y-2">
                  {GETTING_STARTED_STEPS.map((step) => (
                    <li key={step.number}>
                      <Link
                        to={step.to}
                        className="flex items-start gap-2.5 rounded-lg p-1.5 text-xs transition hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-soft font-semibold text-indigo-brand">
                          {step.number}
                        </span>
                        <span>
                          <span className="font-semibold text-ink">{step.title}:</span>{" "}
                          <span className="text-ink-muted">{step.description}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="border-t border-border/70 pt-3">
              <Link
                to="/corpus"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-brand hover:underline"
              >
                <Library className="h-3.5 w-3.5" aria-hidden="true" />
                Open My Research Library
              </Link>
            </div>
          </div>

          <AlertBanner variant="caveat" title="How ResearchPilot stays honest">
            Answers link directly to paper passages and check quoted text. If your library does not
            contain enough evidence, ResearchPilot tells you instead of guessing.
            {isAdvancedMode && (
              <p className="mt-1.5 text-xs text-ink-muted">
                Technical note: Cosine similarity indicates retrieval proximity only, and heuristic
                evidence strength scores are not calibrated scientific probabilities.
              </p>
            )}
          </AlertBanner>
        </section>

        {/* Recently Explored */}
        <section aria-labelledby="recently-explored-heading" className="space-y-3.5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="recently-explored-heading" className="font-serif text-lg font-semibold text-ink">
              Recently Explored
            </h3>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                {isAdvancedMode ? "Stored in localStorage" : "Saved on this device"}
              </span>
              {history.length > 0 && (
                <Link
                  to="/report"
                  className="text-xs font-semibold text-indigo-brand hover:underline"
                >
                  All reports
                </Link>
              )}
            </div>
          </div>

          {history.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No recent investigations yet"
              description="When you research a topic, your completed summaries and checked sources will appear here so you can revisit or print them anytime."
              action={
                <Link
                  to="/investigate"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 py-2 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  Research a Topic
                </Link>
              }
            />
          ) : (
            <ul className="space-y-2.5">
              {history.slice(0, 6).map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{entry.question}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {formatRelativeDate(entry.timestamp)}
                      {isAdvancedMode && (
                        <>
                          {" · "}
                          {entry.total_llm_calls} LLM calls
                          {" · "}
                          {formatDuration(entry.total_duration_ms)}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <StatusBadge status={entry.status} />
                    <Link
                      to="/report"
                      onClick={() => selectHistoryEntry(entry.id)}
                      className="rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
                    >
                      Open report
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* More ways to explore strip */}
          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <Link
              to="/contradictions"
              className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 transition hover:border-indigo-brand/40 focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
            >
              <GitCompareArrows
                className="mt-0.5 h-4.5 w-4.5 shrink-0 text-conflict-text"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-ink">Compare Research Findings</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                  See where studies disagree or tested different datasets and conditions.
                </p>
              </div>
            </Link>
            <Link
              to="/investigate"
              className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 transition hover:border-indigo-brand/40 focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
            >
              <Compass
                className="mt-0.5 h-4.5 w-4.5 shrink-0 text-indigo-brand"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-ink">Full Topic Investigation</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                  Run search, reading, claim checking, and reporting in one guided step.
                </p>
              </div>
            </Link>
          </div>
        </section>
      </div>

      {/* Advanced Mode technical diagnostics */}
      {isAdvancedMode && (
        <AdvancedPanel
          title="System & Model Details"
          description="Live status reported by the FastAPI backend and vector store."
          defaultOpen
        >
          <div className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-paper p-3">
              <p className="text-ink-muted">Backend Status</p>
              <div className="mt-1.5">
                <StatusBadge
                  status={
                    backendStatus === "online"
                      ? "completed"
                      : backendStatus === "offline"
                        ? "failed"
                        : "skipped"
                  }
                  label={
                    backendStatus === "online"
                      ? "Online"
                      : backendStatus === "offline"
                        ? "Offline"
                        : "Checking"
                  }
                />
              </div>
            </div>
            <div className="rounded-lg border border-border bg-paper p-3">
              <p className="text-ink-muted">LLM Model</p>
              <p className="mt-1.5 truncate font-mono font-semibold text-ink">
                {corpus?.llm_model ?? "—"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-paper p-3">
              <p className="text-ink-muted">Embedding Model</p>
              <p className="mt-1.5 truncate font-mono font-semibold text-ink">
                {corpus?.embedding_model ?? "None indexed"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-paper p-3">
              <p className="text-ink-muted">Embedding Dimensions</p>
              <p className="mt-1.5 font-mono font-semibold text-ink">
                {corpus?.embedding_dim ? `${corpus.embedding_dim}d` : "—"}
              </p>
            </div>
          </div>
        </AdvancedPanel>
      )}
    </div>
  );
}
