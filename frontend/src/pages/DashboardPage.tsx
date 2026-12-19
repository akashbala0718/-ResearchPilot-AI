import {
  ArrowRight,
  BookOpen,
  Compass,
  Database,
  FileText,
  GitCompareArrows,
  Lightbulb,
  MessageSquareQuote,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { AlertBanner } from "../components/common/AlertBanner";
import { EmptyState, ErrorCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { useSession } from "../context/SessionContext";
import { formatDuration, formatRelativeDate } from "../utils/format";

const QUICK_ACTIONS = [
  {
    to: "/discover",
    title: "Discover Papers",
    description: "Query OpenAlex metadata and queue open-access PDFs for indexing.",
    icon: BookOpen,
  },
  {
    to: "/ask",
    title: "Evidence-Grounded Q&A",
    description: "Generate answers constrained strictly to retrieved corpus passages.",
    icon: MessageSquareQuote,
  },
  {
    to: "/verify",
    title: "Verify Claims",
    description: "Decompose answers into atomic claims with deterministic quote checks.",
    icon: ShieldCheck,
  },
  {
    to: "/investigate",
    title: "Autonomous Investigation",
    description: "Run the 8-stage discovery, verification, contradiction, and gap workflow.",
    icon: Compass,
  },
];

export function DashboardPage() {
  const {
    backendStatus,
    corpus,
    corpusLoading,
    corpusError,
    refreshCorpus,
    history,
    selectHistoryEntry,
  } = useSession();

  const totalPapers = corpus?.total_papers ?? 0;
  const totalChunks = corpus?.total_chunks ?? 0;

  return (
    <div className="space-y-6">
      {/* Intro banner */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-brand">
              ResearchPilot · Academic Research Platform
            </p>
            <h2 className="mt-1.5 font-serif text-2xl font-bold tracking-tight text-ink">
              Investigate Research. Verify Evidence. Discover Insights.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              Grounded literature analysis backed by strict bibliographic provenance, deterministic
              quotation verification, cross-paper comparability checks, and explicit corpus-scope
              caveats.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link
              to="/discover"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-hover"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Discover Papers
            </Link>
            <Link
              to="/investigate"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              New Investigation
            </Link>
          </div>
        </div>
      </section>

      {/* Backend connectivity / corpus error notice */}
      {backendStatus === "offline" && (
        <AlertBanner variant="warning" title="FastAPI backend unreachable">
          The frontend cannot reach the backend API (<code className="font-mono text-xs">/api/health</code>).
          Start the FastAPI server on port <code className="font-mono text-xs">8000</code> and click{" "}
          <strong>Refresh</strong> in the top bar.
        </AlertBanner>
      )}

      {corpusError && backendStatus !== "offline" && (
        <ErrorCard
          title="Could not load corpus summary"
          message={corpusError}
          onRetry={() => void refreshCorpus()}
        />
      )}

      {/* Key metrics */}
      <section aria-label="Workspace metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">Backend Status</p>
          <div className="mt-2">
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
                    : "Checking..."
              }
            />
          </div>
          <p className="mt-2 text-xs text-ink-muted">FastAPI via Vite proxy</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">Indexed Papers</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-ink">
            {corpusLoading && !corpus ? "—" : totalPapers}
          </p>
          <Link
            to="/corpus"
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-indigo-brand hover:underline"
          >
            Manage corpus
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">Indexed Passages</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-ink">
            {corpusLoading && !corpus ? "—" : totalChunks}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted">
            {corpus?.embedding_model
              ? `${corpus.embedding_model}${corpus.embedding_dim ? ` · ${corpus.embedding_dim}d` : ""}`
              : "No embeddings indexed yet"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">Active LLM Model</p>
          <p className="mt-1.5 truncate font-mono text-sm font-semibold text-ink">
            {corpus?.llm_model ?? "—"}
          </p>
          <p className="mt-2 text-xs text-ink-muted">Configured on backend</p>
        </div>
      </section>

      {/* Quick actions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-semibold text-ink">Research Workflows</h3>
          <span className="text-xs text-ink-muted">Stages 3–5 interactive views pending</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.to}
                to={action.to}
                className="group flex flex-col justify-between rounded-xl border border-border bg-surface p-4 transition hover:border-indigo-brand/40 hover:shadow-sm"
              >
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-soft text-indigo-brand">
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </div>
                  <h4 className="mt-3 text-sm font-semibold text-ink group-hover:text-indigo-brand">
                    {action.title}
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {action.description}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-indigo-brand">
                  Open workspace
                  <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Analysis & local history */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-3 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-lg font-semibold text-ink">Recent Investigations</h3>
            <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              Saved in local browser storage
            </span>
          </div>

          {history.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No local investigations yet"
              description="Once autonomous investigations are run in Stage 5, completed runs are cached locally in this browser for quick review and report export."
              action={
                <Link
                  to="/investigate"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  Go to Investigate
                </Link>
              }
            />
          ) : (
            <ul className="space-y-2.5">
              {history.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{entry.question}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {formatRelativeDate(entry.timestamp)} · {entry.total_llm_calls} LLM calls ·{" "}
                      {formatDuration(entry.total_duration_ms)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <StatusBadge status={entry.status} />
                    <Link
                      to="/report"
                      onClick={() => selectHistoryEntry(entry.id)}
                      className="rounded-lg border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
                    >
                      Open report
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="font-serif text-lg font-semibold text-ink">Evidence Tools</h3>
          <div className="space-y-2.5 rounded-xl border border-border bg-surface p-4">
            <Link
              to="/contradictions"
              className="flex items-start gap-3 rounded-lg p-2 transition hover:bg-surface-subtle"
            >
              <GitCompareArrows className="mt-0.5 h-4 w-4 shrink-0 text-conflict-text" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-ink">Contradictions</p>
                <p className="text-xs text-ink-muted">
                  Separate genuine disagreement from non-comparable setups.
                </p>
              </div>
            </Link>
            <Link
              to="/gaps"
              className="flex items-start gap-3 rounded-lg p-2 transition hover:bg-surface-subtle"
            >
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-partial-text" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-ink">Research Gaps</p>
                <p className="text-xs text-ink-muted">
                  Distinguish author limitations from corpus-inferred gaps.
                </p>
              </div>
            </Link>
            <Link
              to="/corpus"
              className="flex items-start gap-3 rounded-lg p-2 transition hover:bg-surface-subtle"
            >
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-teal-verified" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-ink">Corpus Manager</p>
                <p className="text-xs text-ink-muted">
                  {totalPapers === 0
                    ? "No papers indexed yet."
                    : `${totalPapers} papers · ${totalChunks} searchable passages.`}
                </p>
              </div>
            </Link>
          </div>

          <AlertBanner variant="caveat" title="Research integrity principles">
            Similarity scores reflect retrieval proximity only. Heuristic evidence strength is
            never presented as a calibrated scientific probability.
          </AlertBanner>
        </section>
      </div>
    </div>
  );
}
