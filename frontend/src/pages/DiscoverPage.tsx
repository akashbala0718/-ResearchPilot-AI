import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  BookOpen,
  CheckCircle2,
  Database,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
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

const LIMIT_OPTIONS = [5, 10, 15, 25] as const;
const ABSTRACT_PREVIEW_CHARS = 320;

function getAccessBadge(paper: DiscoveredPaper): { status: string; label: string; canIngest: boolean } {
  const hasSafePdf = Boolean(safeExternalUrl(paper.pdf_url));
  if (paper.open_access === false) {
    return { status: "insufficient_evidence", label: "Not open access", canIngest: false };
  }
  if (hasSafePdf) {
    return { status: "verified", label: "OA PDF available", canIngest: true };
  }
  if (paper.open_access === true) {
    return { status: "unverified", label: "Open access (no PDF)", canIngest: false };
  }
  return { status: "insufficient_evidence", label: "Access unknown", canIngest: false };
}

export function DiscoverPage() {
  const { corpus, refreshCorpus } = useSession();

  const [topic, setTopic] = useState("");
  const [limit, setLimit] = useState<number>(10);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [searchResult, setSearchResult] = useState<ResearchSearchResponse | null>(null);
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [ingestingPaperId, setIngestingPaperId] = useState<string | null>(null);
  const [ingestResponse, setIngestResponse] = useState<CorpusIngestResponse | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);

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
      setValidationError("Enter at least 3 characters to search OpenAlex.");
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
      setSearchError(err instanceof Error ? err.message : "Failed to search OpenAlex.");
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
      setIngestError(err instanceof Error ? err.message : "Failed to ingest paper.");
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
          <div>
            <h2 className="font-serif text-xl font-bold text-ink">Search Academic Literature</h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Query OpenAlex metadata and ingest open-access PDFs directly into your vector corpus.
            </p>
          </div>
          <Link
            to="/corpus"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            Corpus ({corpus?.total_papers ?? 0})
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
                placeholder="e.g., retrieval augmented generation hallucination verification"
                aria-invalid={Boolean(validationError)}
                aria-describedby={validationError ? "discover-topic-error" : undefined}
                className="w-full rounded-lg border border-border-strong bg-paper/40 py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <div>
                <label htmlFor="discover-limit" className="sr-only">
                  Maximum results
                </label>
                <select
                  id="discover-limit"
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="h-full rounded-lg border border-border-strong bg-surface px-3 py-2.5 text-sm text-ink focus:border-indigo-brand focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none"
                >
                  {LIMIT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt} results
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={searching}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-brand px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover disabled:opacity-60"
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

          {validationError && (
            <p id="discover-topic-error" role="alert" className="text-xs font-medium text-conflict-text">
              {validationError}
            </p>
          )}
        </form>
      </section>

      {/* Ingestion feedback */}
      {ingestError && (
        <AlertBanner variant="error" title="Ingestion request failed">
          {ingestError}
        </AlertBanner>
      )}

      {ingestResponse && (
        <IngestResultsBanner
          response={ingestResponse}
          onDismiss={() => setIngestResponse(null)}
          action={
            <Link
              to="/corpus"
              className="rounded-md border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-indigo-brand transition hover:bg-indigo-soft"
            >
              View corpus
            </Link>
          }
        />
      )}

      {/* Search states */}
      {searching && (
        <LoadingCard
          title="Searching OpenAlex..."
          description={`Fetching up to ${limit} scholarly records for "${topic.trim()}".`}
        />
      )}

      {!searching && searchError && (
        <ErrorCard
          title="Search failed"
          message={searchError}
          onRetry={() => void executeSearch(topic, limit)}
        />
      )}

      {!searching && !searchError && searchResult === null && (
        <EmptyState
          icon={BookOpen}
          title="Search for research papers"
          description="Enter a topic, method, or research question above to retrieve scholarly metadata and open-access availability from OpenAlex."
        />
      )}

      {!searching && !searchError && searchResult !== null && papers.length === 0 && (
        <EmptyState
          icon={Search}
          title="No matching papers found"
          description={`OpenAlex returned no results for "${lastQuery}". Try broader keywords or fewer constraints.`}
        />
      )}

      {/* Search results */}
      {!searching && !searchError && papers.length > 0 && (
        <section aria-label="Search results" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <p>
              Showing <span className="font-semibold text-ink">{papers.length}</span> of{" "}
              <span className="font-semibold text-ink">{totalResults.toLocaleString()}</span>{" "}
              OpenAlex matches for{" "}
              <span className="font-medium text-ink-secondary">&ldquo;{lastQuery}&rdquo;</span>
            </p>
            <span>Backend supports up to 25 results per query (no offset pagination).</span>
          </div>

          <ul className="space-y-4">
            {papers.map((paper, index) => {
              const canonicalId = normalizeOpenAlexId(paper.id);
              const shortId = canonicalId ? formatShortPaperId(canonicalId) : null;
              const indexedChunks = canonicalId ? indexedChunksByPaperId.get(canonicalId) : undefined;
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
                          {paper.publication_year ?? "Year not reported"}
                          {shortId && (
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
                            label={`In corpus · ${indexedChunks} ${
                              indexedChunks === 1 ? "chunk" : "chunks"
                            }`}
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
                            className="mt-1 text-xs font-medium text-indigo-brand hover:underline"
                          >
                            {isExpanded ? "Show less" : "Read full abstract"}
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="mt-3 text-xs italic text-ink-muted">
                        No abstract available in OpenAlex metadata.
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3.5">
                      <PaperLinks
                        doi={paper.doi}
                        landingPageUrl={paper.landing_page_url}
                        pdfUrl={paper.pdf_url}
                        pdfLabel="Open-access PDF"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        {!canonicalId ? (
                          <span className="text-xs italic text-ink-muted">
                            Missing valid OpenAlex ID
                          </span>
                        ) : !access.canIngest ? (
                          <span className="text-xs italic text-ink-muted">
                            {paper.open_access === false
                              ? "Cannot ingest non-OA paper"
                              : "No PDF URL for ingestion"}
                          </span>
                        ) : isIndexed ? (
                          <button
                            type="button"
                            disabled={isAnyIngesting}
                            onClick={() => void handleIngest(canonicalId, true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand disabled:opacity-60"
                          >
                            {isThisIngesting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {isThisIngesting ? "Re-indexing..." : "Re-index"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isAnyIngesting || !canSubmitIngest}
                            onClick={() => void handleIngest(canonicalId, false)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-brand px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-hover disabled:opacity-60"
                          >
                            {isThisIngesting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {isThisIngesting ? "Ingesting..." : "Ingest paper"}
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

      <AlertBanner variant="caveat" title="Source validation & ingestion safety">
        Ingestion sends only the validated OpenAlex work identifier (never a client-supplied
        URL). The backend resolves authoritative metadata and PDF URLs directly from OpenAlex
        before downloading, extracting, chunking, and embedding.
        {ingestingPaperId && (
          <p className="mt-1.5 flex items-center gap-1.5 font-medium text-indigo-brand">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Ingestion in progress for {formatShortPaperId(ingestingPaperId)}. Controls are locked
            to prevent duplicate requests.
          </p>
        )}
        {ingestResponse && ingestResponse.ingested_count > 0 && !ingestingPaperId && (
          <p className="mt-1.5 flex items-center gap-1.5 font-medium text-teal-verified">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Corpus index refreshed automatically.
          </p>
        )}
      </AlertBanner>
    </div>
  );
}
