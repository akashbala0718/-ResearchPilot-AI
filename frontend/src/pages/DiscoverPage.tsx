import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  BookOpen,
  CheckCircle2,
  Library,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { Link } from "react-router-dom";
import { ingestCorpusPapers, searchPapers } from "../api/researchApi";
import { AlertBanner } from "../components/common/AlertBanner";
import { IngestResultsBanner } from "../components/common/IngestResultsBanner";
import { PaperLinks } from "../components/common/PaperLinks";
import { EmptyState, ErrorCard, LoadingCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { useSession } from "../context/SessionContext";
import type {
  CorpusIngestResponse,
  DiscoveredPaper,
  ResearchSearchResponse,
} from "../types/api";
import {
  formatAuthors,
  formatShortPaperId,
  normalizeOpenAlexId,
  safeExternalUrl,
} from "../utils/format";
import { toFriendlyError, type FriendlyErrorInfo } from "../utils/friendlyError";

const LIMIT_OPTIONS = [5, 10, 15, 25] as const;
const ABSTRACT_PREVIEW_CHARS = 320;
const EXAMPLE_TOPICS = [
  "sleep and memory retention",
  "solar energy storage materials",
  "machine learning in healthcare",
];

function getAccessBadge(paper: DiscoveredPaper): {
  status: string;
  label: string;
  canIngest: boolean;
} {
  const hasSafePdf = Boolean(safeExternalUrl(paper.pdf_url));
  if (paper.open_access === false) {
    return { status: "insufficient_evidence", label: "Not freely available", canIngest: false };
  }
  if (hasSafePdf && paper.open_access === true) {
    return { status: "verified", label: "Free PDF available", canIngest: true };
  }
  if (hasSafePdf) {
    return { status: "verified", label: "PDF link available", canIngest: true };
  }
  if (paper.open_access === true) {
    return { status: "unverified", label: "Open access (PDF unavailable)", canIngest: false };
  }
  return { status: "insufficient_evidence", label: "Access not listed", canIngest: false };
}

export function DiscoverPage() {
  const { corpus, isAdvancedMode, refreshCorpus } = useSession();

  const [topic, setTopic] = useState("");
  const [limit, setLimit] = useState<number>(10);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [searchResult, setSearchResult] = useState<ResearchSearchResponse | null>(null);
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<FriendlyErrorInfo | null>(null);

  const [ingestingPaperId, setIngestingPaperId] = useState<string | null>(null);
  const [ingestResponse, setIngestResponse] = useState<CorpusIngestResponse | null>(null);
  const [ingestError, setIngestError] = useState<FriendlyErrorInfo | null>(null);

  const [expandedAbstracts, setExpandedAbstracts] = useState<Record<string, boolean>>({});

  const mountedRef = useRef(true);
  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      searchAbortRef.current?.abort();
    };
  }, []);

  const indexedChunksByPaperId = useMemo(() => {
    const map = new Map<string, number>();
    for (const paper of corpus?.papers ?? []) {
      const normalized = normalizeOpenAlexId(paper.paper_id) ?? paper.paper_id;
      map.set(normalized, paper.chunk_count);
    }
    return map;
  }, [corpus]);

  const executeSearch = async (queryTopic: string, queryLimit: number) => {
    const trimmed = queryTopic.trim();
    if (trimmed.length < 3) {
      setValidationError("Please enter at least 3 characters to search for papers.");
      return;
    }

    setValidationError(null);
    setSearchError(null);

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    try {
      const data = await searchPapers(trimmed, queryLimit, controller.signal);
      if (!mountedRef.current || controller.signal.aborted) return;
      setSearchResult(data);
      setLastQuery(trimmed);
      setExpandedAbstracts({});
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setSearchError(toFriendlyError(err, "We could not search for papers right now."));
    } finally {
      if (mountedRef.current && !controller.signal.aborted) {
        setSearching(false);
      }
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void executeSearch(topic, limit);
  };

  const handleExampleClick = (example: string) => {
    setTopic(example);
    setValidationError(null);
    void executeSearch(example, limit);
  };

  const handleIngest = async (canonicalId: string, forceReindex: boolean) => {
    if (ingestingPaperId !== null) return;

    setIngestingPaperId(canonicalId);
    setIngestError(null);
    setIngestResponse(null);

    try {
      const res = await ingestCorpusPapers({
        paper_ids: [canonicalId],
        force_reindex: forceReindex,
      });
      if (!mountedRef.current) return;
      setIngestResponse(res);
      await refreshCorpus();
    } catch (err) {
      if (!mountedRef.current) return;
      setIngestError(toFriendlyError(err, "Could not add this paper to your library."));
    } finally {
      if (mountedRef.current) {
        setIngestingPaperId(null);
      }
    }
  };

  const toggleAbstract = (key: string) => {
    setExpandedAbstracts((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const papers = searchResult?.papers ?? [];
  const totalResults = searchResult?.total_results ?? 0;

  return (
    <div className="space-y-6">
      {/* Search panel */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="font-serif text-xl font-bold text-ink">Find Research Papers</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              Enter any research topic, question, or keyword to find published academic studies.
              Papers with free PDFs can be added directly to your library.
            </p>
          </div>
          <Link
            to="/corpus"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
          >
            <Library className="h-3.5 w-3.5" aria-hidden="true" />
            My Library ({corpus?.total_papers ?? 0})
          </Link>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3" noValidate>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <label htmlFor="discover-topic" className="sr-only">
                Research topic or keywords
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                id="discover-topic"
                type="search"
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="Type a topic, e.g. renewable energy storage or sleep and memory"
                aria-invalid={Boolean(validationError)}
                aria-describedby={validationError ? "discover-topic-error" : "discover-topic-hint"}
                className="w-full rounded-lg border border-border-strong bg-paper/40 py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <div>
                <label htmlFor="discover-limit" className="sr-only">
                  Number of papers to show
                </label>
                <select
                  id="discover-limit"
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="h-full rounded-lg border border-border-strong bg-surface px-3 py-2.5 text-sm text-ink focus:border-indigo-brand focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none"
                >
                  {LIMIT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      Top {opt}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={searching}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-brand px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
              >
                {searching ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                Search
              </button>
            </div>
          </div>

          {validationError ? (
            <p
              id="discover-topic-error"
              role="alert"
              className="text-xs font-medium text-conflict-text"
            >
              {validationError}
            </p>
          ) : (
            <div
              id="discover-topic-hint"
              className="flex flex-wrap items-center gap-2 text-xs text-ink-muted"
            >
              <span>Try an example:</span>
              {EXAMPLE_TOPICS.map((example) => (
                <button
                  key={example}
                  type="button"
                  disabled={searching}
                  onClick={() => handleExampleClick(example)}
                  className="rounded-full border border-border bg-paper px-2.5 py-0.5 text-xs text-ink-secondary transition hover:border-indigo-brand/40 hover:text-indigo-brand focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
                >
                  {example}
                </button>
              ))}
            </div>
          )}
        </form>
      </section>

      {/* Library update feedback */}
      {ingestError && (
        <AlertBanner variant="error" title={ingestError.title}>
          <p>{ingestError.message}</p>
          <p className="mt-1 text-xs opacity-90">{ingestError.nextStep}</p>
          {isAdvancedMode && ingestError.technicalDetail && (
            <p className="mt-1.5 font-mono text-[11px] opacity-85">
              {ingestError.technicalDetail}
            </p>
          )}
        </AlertBanner>
      )}

      {ingestResponse && (
        <IngestResultsBanner
          response={ingestResponse}
          onDismiss={() => setIngestResponse(null)}
          action={
            <Link
              to="/corpus"
              className="rounded-md border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-indigo-brand transition hover:bg-indigo-soft focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
            >
              View in My Library
            </Link>
          }
        />
      )}

      {/* Search states */}
      {searching && (
        <LoadingCard
          title="Looking for published papers..."
          description={`Finding up to ${limit} matching studies for "${topic.trim()}".`}
        />
      )}

      {!searching && searchError && (
        <ErrorCard
          title={searchError.title}
          message={
            isAdvancedMode && searchError.technicalDetail
              ? `${searchError.message} ${searchError.nextStep} (${searchError.technicalDetail})`
              : `${searchError.message} ${searchError.nextStep}`
          }
          onRetry={() => void executeSearch(topic, limit)}
        />
      )}

      {!searching && !searchError && searchResult === null && (
        <EmptyState
          icon={BookOpen}
          title="Start by searching a topic"
          description="Type a subject you want to learn about — or click one of the example topics above — to browse relevant research papers."
        />
      )}

      {!searching && !searchError && searchResult !== null && papers.length === 0 && (
        <EmptyState
          icon={Search}
          title="No matching papers found"
          description={`We could not find papers matching "${lastQuery}". Try simpler keywords, fewer words, or a broader topic.`}
        />
      )}

      {/* Search results */}
      {!searching && !searchError && papers.length > 0 && (
        <section aria-label="Search results" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <p>
              Showing <span className="font-semibold text-ink">{papers.length}</span> of{" "}
              <span className="font-semibold text-ink">{totalResults.toLocaleString()}</span>{" "}
              matching papers for{" "}
              <span className="font-medium text-ink-secondary">&ldquo;{lastQuery}&rdquo;</span>.
              {!isAdvancedMode && " Pick any free PDF below to add it to your library."}
            </p>
            {isAdvancedMode && (
              <span>OpenAlex search API supports up to 25 results per query (no offset paging).</span>
            )}
          </div>

          <ul className="space-y-4">
            {papers.map((paper, index) => {
              const canonicalId = normalizeOpenAlexId(paper.id);
              const shortId = canonicalId ? formatShortPaperId(canonicalId) : null;
              const indexedChunks = canonicalId
                ? indexedChunksByPaperId.get(canonicalId)
                : undefined;
              const isIndexed = indexedChunks !== undefined;
              const access = getAccessBadge(paper);
              const cardKey = canonicalId ?? `${paper.title ?? "paper"}-${index}`;
              const abstractText = paper.abstract?.trim() ?? "";
              const isLongAbstract = abstractText.length > ABSTRACT_PREVIEW_CHARS;
              const isExpanded = Boolean(expandedAbstracts[cardKey]);
              const isThisIngesting = canonicalId !== null && ingestingPaperId === canonicalId;
              const isAnyIngesting = ingestingPaperId !== null;
              const canSubmitIngest = canonicalId !== null && access.canIngest;

              return (
                <li key={cardKey}>
                  <article className="rounded-xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-serif text-base font-semibold leading-snug text-ink">
                          {paper.title?.trim() || "Untitled paper"}
                        </h3>
                        <p className="mt-1 text-xs text-ink-muted">
                          {formatAuthors(paper.authors, 4)}
                          {" · "}
                          {paper.publication_year ?? "Year not listed"}
                          {isAdvancedMode && shortId && (
                            <>
                              {" · "}
                              <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary">
                                {shortId}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <StatusBadge status={access.status} label={access.label} />
                        {isIndexed && (
                          <StatusBadge
                            status="completed"
                            label={
                              isAdvancedMode
                                ? `In corpus · ${indexedChunks} chunks`
                                : "In your library"
                            }
                          />
                        )}
                      </div>
                    </div>

                    {abstractText ? (
                      <div className="mt-3 text-sm leading-relaxed text-ink-secondary">
                        <p>
                          {isLongAbstract && !isExpanded
                            ? `${abstractText.slice(0, ABSTRACT_PREVIEW_CHARS).trimEnd()}…`
                            : abstractText}
                        </p>
                        {isLongAbstract && (
                          <button
                            type="button"
                            onClick={() => toggleAbstract(cardKey)}
                            className="mt-1 text-xs font-medium text-indigo-brand hover:underline focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
                          >
                            {isExpanded ? "Show less" : "Read full summary"}
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="mt-3 text-xs italic text-ink-muted">
                        No summary is available for this paper.
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3.5">
                      <PaperLinks
                        doi={paper.doi}
                        landingPageUrl={paper.landing_page_url}
                        pdfUrl={paper.pdf_url}
                        pdfLabel="Free PDF"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        {!canonicalId ? (
                          <span className="text-xs italic text-ink-muted">
                            {isAdvancedMode
                              ? "Missing valid OpenAlex ID"
                              : "Cannot be added automatically"}
                          </span>
                        ) : !access.canIngest ? (
                          <span className="text-xs italic text-ink-muted">
                            {paper.open_access === false
                              ? "Not freely downloadable"
                              : "No PDF link available"}
                          </span>
                        ) : isIndexed ? (
                          <button
                            type="button"
                            disabled={isAnyIngesting}
                            onClick={() => void handleIngest(canonicalId, true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
                          >
                            {isThisIngesting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {isThisIngesting ? "Updating..." : "Update Paper"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isAnyIngesting || !canSubmitIngest}
                            onClick={() => void handleIngest(canonicalId, false)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-brand px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
                          >
                            {isThisIngesting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {isThisIngesting ? "Adding..." : "Add to My Research Library"}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <AlertBanner
        variant="caveat"
        title={isAdvancedMode ? "Source validation & ingestion safety" : "About free papers"}
      >
        {isAdvancedMode ? (
          "Ingestion sends only the validated OpenAlex work identifier (never a client-supplied URL). The backend resolves authoritative metadata and PDF URLs directly from OpenAlex before downloading, extracting, chunking, and embedding."
        ) : (
          "Only papers with a publicly accessible PDF can be added automatically. For other papers, use the source or DOI link to read them on the publisher's site."
        )}
        {ingestingPaperId && (
          <p className="mt-1.5 flex items-center gap-1.5 font-medium text-indigo-brand">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {isAdvancedMode
              ? `Ingestion in progress for ${formatShortPaperId(ingestingPaperId)}. Controls are locked to prevent duplicate requests.`
              : "Adding this paper to your library. Please wait a moment..."}
          </p>
        )}
        {ingestResponse && ingestResponse.ingested_count > 0 && !ingestingPaperId && (
          <p className="mt-1.5 flex items-center gap-1.5 font-medium text-teal-verified">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Your library has been updated.
          </p>
        )}
      </AlertBanner>
    </div>
  );
}
