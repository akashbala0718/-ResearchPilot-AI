import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  BookOpen,
  Library,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { deleteCorpusPaper, ingestCorpusPapers } from "../api/researchApi";
import { AlertBanner } from "../components/common/AlertBanner";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { DisclosureSection } from "../components/common/DisclosureSection";
import { IngestResultsBanner } from "../components/common/IngestResultsBanner";
import { PaperLinks } from "../components/common/PaperLinks";
import { EmptyState, ErrorCard, LoadingCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { useSession } from "../context/SessionContext";
import type { CorpusIngestResponse, CorpusPaperItem } from "../types/api";
import { formatAuthors, formatShortPaperId, normalizeOpenAlexId } from "../utils/format";
import {
  sanitizeTechnicalText,
  toFriendlyError,
  type FriendlyErrorInfo,
} from "../utils/friendlyError";

const MAX_BATCH_IDS = 5;

export function CorpusPage() {
  const { corpus, corpusLoading, corpusError, isAdvancedMode, refreshCorpus } = useSession();

  const [filterText, setFilterText] = useState("");
  const [expandedAbstracts, setExpandedAbstracts] = useState<Record<string, boolean>>({});

  // Direct OpenAlex ID ingestion state
  const [rawPaperIds, setRawPaperIds] = useState("");
  const [forceReindex, setForceReindex] = useState(false);
  const [ingestValidationError, setIngestValidationError] = useState<string | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [activeReindexId, setActiveReindexId] = useState<string | null>(null);
  const [failedPaperIds, setFailedPaperIds] = useState<Record<string, string>>({});
  const [ingestResponse, setIngestResponse] = useState<CorpusIngestResponse | null>(null);
  const [ingestError, setIngestError] = useState<FriendlyErrorInfo | null>(null);

  // Deletion confirmation state
  const [paperToDelete, setPaperToDelete] = useState<CorpusPaperItem | null>(null);
  const [deletingPaperId, setDeletingPaperId] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<FriendlyErrorInfo | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const papers = corpus?.papers ?? [];
  const hasInitialError = Boolean(corpusError) && !corpus;
  const isInitialLoading = corpusLoading && !corpus;
  const totalPapers = corpus?.total_papers ?? 0;
  const totalChunks = corpus?.total_chunks ?? 0;

  const filteredPapers = useMemo(() => {
    const query = filterText.trim().toLowerCase();
    if (!query) return papers;
    return papers.filter((paper) => {
      const titleMatch = (paper.title ?? "").toLowerCase().includes(query);
      const idMatch = paper.paper_id.toLowerCase().includes(query);
      const yearMatch = paper.publication_year
        ? String(paper.publication_year).includes(query)
        : false;
      const authorMatch = paper.authors.some((author) => author.toLowerCase().includes(query));
      return titleMatch || idMatch || yearMatch || authorMatch;
    });
  }, [papers, filterText]);

  const isMutating = ingesting || deletingPaperId !== null;

  const syncFailedPaperMap = (res: CorpusIngestResponse) => {
    setFailedPaperIds((prev) => {
      const next = { ...prev };
      for (const item of res.results) {
        const key = normalizeOpenAlexId(item.paper_id) ?? item.paper_id;
        if (item.status === "failed") {
          next[key] = item.error || item.message || "Update failed.";
        } else {
          delete next[key];
        }
      }
      return next;
    });
  };

  const handleBatchIngest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isMutating) return;

    const tokens = rawPaperIds
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length === 0) {
      setIngestValidationError(
        isAdvancedMode
          ? "Enter at least one OpenAlex ID (e.g., W4389519118)."
          : "Paste at least one paper ID (for example, W4389519118).",
      );
      return;
    }

    const normalized: string[] = [];
    const seen = new Set<string>();
    const invalid: string[] = [];

    for (const token of tokens) {
      const canonical = normalizeOpenAlexId(token);
      if (!canonical) {
        invalid.push(token);
      } else if (!seen.has(canonical)) {
        seen.add(canonical);
        normalized.push(canonical);
      }
    }

    if (invalid.length > 0) {
      setIngestValidationError(
        `These IDs do not look valid: ${invalid.join(", ")}. Use formats like W4389519118 or https://openalex.org/W4389519118.`,
      );
      return;
    }

    if (normalized.length > MAX_BATCH_IDS) {
      setIngestValidationError(
        `You can add up to ${MAX_BATCH_IDS} unique papers at a time.`,
      );
      return;
    }

    setIngestValidationError(null);
    setIngestError(null);
    setIngestResponse(null);
    setDeleteSuccess(null);
    setDeleteError(null);
    setIngesting(true);

    try {
      const res = await ingestCorpusPapers({
        paper_ids: normalized,
        force_reindex: isAdvancedMode ? forceReindex : false,
      });
      if (!mountedRef.current) return;
      setIngestResponse(res);
      syncFailedPaperMap(res);
      if (res.ingested_count > 0 && res.failed_count === 0) {
        setRawPaperIds("");
      }
      await refreshCorpus();
    } catch (err) {
      if (!mountedRef.current) return;
      setIngestError(toFriendlyError(err, "Could not add the requested paper(s)."));
    } finally {
      if (mountedRef.current) {
        setIngesting(false);
      }
    }
  };

  const handleReindexPaper = async (paper: CorpusPaperItem) => {
    if (isMutating) return;
    const canonical = normalizeOpenAlexId(paper.paper_id);
    if (!canonical) {
      setIngestError({
        title: "Cannot update automatically",
        message: `"${paper.title || "This paper"}" does not have a supported paper ID for automatic updates.`,
        nextStep: "Try finding the paper again on Find Research Papers.",
        technicalDetail: null,
      });
      return;
    }

    setIngestError(null);
    setIngestResponse(null);
    setDeleteSuccess(null);
    setDeleteError(null);
    setIngesting(true);
    setActiveReindexId(paper.paper_id);

    try {
      const res = await ingestCorpusPapers({
        paper_ids: [canonical],
        force_reindex: true,
      });
      if (!mountedRef.current) return;
      setIngestResponse(res);
      syncFailedPaperMap(res);
      await refreshCorpus();
    } catch (err) {
      if (!mountedRef.current) return;
      const friendly = toFriendlyError(err, "Could not update this paper right now.");
      setIngestError(friendly);
      setFailedPaperIds((prev) => ({
        ...prev,
        [canonical]: friendly.technicalDetail || friendly.message,
      }));
    } finally {
      if (mountedRef.current) {
        setIngesting(false);
        setActiveReindexId(null);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!paperToDelete || deletingPaperId !== null) return;

    const target = paperToDelete;
    const targetKey = normalizeOpenAlexId(target.paper_id) ?? target.paper_id;
    setDeletingPaperId(target.paper_id);
    setDeleteError(null);
    setDeleteSuccess(null);
    setIngestError(null);

    try {
      const res = await deleteCorpusPaper(target.paper_id);
      if (!mountedRef.current) return;
      setPaperToDelete(null);
      setFailedPaperIds((prev) => {
        if (!(targetKey in prev)) return prev;
        const next = { ...prev };
        delete next[targetKey];
        return next;
      });
      setDeleteSuccess(
        isAdvancedMode
          ? `Deleted "${target.title || formatShortPaperId(target.paper_id)}" (${res.deleted_chunks} ${
              res.deleted_chunks === 1 ? "chunk" : "chunks"
            } removed).`
          : `Removed "${target.title || "paper"}" from your research library.`,
      );
      await refreshCorpus();
    } catch (err) {
      if (!mountedRef.current) return;
      setPaperToDelete(null);
      setDeleteError(toFriendlyError(err, "Could not remove this paper from your library."));
    } finally {
      if (mountedRef.current) {
        setDeletingPaperId(null);
      }
    }
  };

  const toggleAbstract = (paperId: string) => {
    setExpandedAbstracts((prev) => ({ ...prev, [paperId]: !prev[paperId] }));
  };

  return (
    <div className="space-y-6">
      {/* Page header */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="font-serif text-xl font-bold text-ink">My Research Library</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              All saved papers live here. ResearchPilot uses these papers to answer your questions,
              check claims, and compare findings across studies.
            </p>
          </div>
          <Link
            to="/discover"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Find Research Papers
          </Link>
        </div>

        {/* Clean library metrics */}
        <div
          aria-label="Library summary"
          className={`mt-5 grid gap-3 border-t border-border/80 pt-5 ${
            isAdvancedMode ? "sm:grid-cols-2 lg:grid-cols-4" : "max-w-md grid-cols-2"
          }`}
        >
          <div className="rounded-xl border border-border bg-paper/60 px-4 py-3">
            <p className="text-xs font-medium text-ink-muted">
              {isAdvancedMode ? "Total Papers" : "Papers in library"}
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-ink">
              {isInitialLoading || hasInitialError ? "—" : totalPapers}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-paper/60 px-4 py-3">
            <p className="text-xs font-medium text-ink-muted">
              {isAdvancedMode ? "Total Chunks" : "Evidence passages"}
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-ink">
              {isInitialLoading || hasInitialError ? "—" : totalChunks}
            </p>
          </div>

          {isAdvancedMode && (
            <>
              <div className="rounded-xl border border-border bg-paper/60 px-4 py-3">
                <p className="text-xs font-medium text-ink-muted">Embedding Model</p>
                <p className="mt-1 truncate font-mono text-sm font-semibold text-ink">
                  {hasInitialError ? "—" : (corpus?.embedding_model ?? "None")}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  {corpus?.embedding_dim ? `${corpus.embedding_dim} dimensions` : "No vectors stored"}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-paper/60 px-4 py-3">
                <p className="text-xs font-medium text-ink-muted">Active LLM Model</p>
                <p className="mt-1 truncate font-mono text-sm font-semibold text-ink">
                  {hasInitialError ? "—" : (corpus?.llm_model ?? "—")}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">Configured on backend</p>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Action feedback banners */}
      {deleteSuccess && (
        <AlertBanner variant="info" title="Paper removed">
          {deleteSuccess}
        </AlertBanner>
      )}

      {deleteError && (
        <AlertBanner variant="error" title={deleteError.title}>
          <p>{deleteError.message}</p>
          <p className="mt-1 text-xs opacity-90">{deleteError.nextStep}</p>
          {isAdvancedMode && deleteError.technicalDetail && (
            <p className="mt-1.5 font-mono text-[11px] opacity-85">
              {deleteError.technicalDetail}
            </p>
          )}
        </AlertBanner>
      )}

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
        />
      )}

      {/* Saved papers list (leads the page) */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-serif text-lg font-semibold text-ink">Your Saved Papers</h3>
            <p className="text-xs text-ink-muted">
              {papers.length === 0
                ? "No papers saved yet."
                : filterText.trim()
                  ? `Showing ${filteredPapers.length} of ${papers.length} ${
                      papers.length === 1 ? "paper" : "papers"
                    }`
                  : `${papers.length} ${papers.length === 1 ? "paper" : "papers"} ready to search`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {papers.length > 0 && (
              <div className="relative">
                <label htmlFor="corpus-filter" className="sr-only">
                  Search your saved papers
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <input
                  id="corpus-filter"
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter by title, author, or year..."
                  className="w-64 rounded-lg border border-border-strong bg-surface py-1.5 pr-8 pl-8 text-xs text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none"
                />
                {filterText && (
                  <button
                    type="button"
                    onClick={() => setFilterText("")}
                    aria-label="Clear filter"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-ink-muted hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => void refreshCorpus()}
              disabled={corpusLoading || isMutating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${corpusLoading ? "animate-spin text-indigo-brand" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>
        </div>

        {/* Loading, error, empty states */}
        {isInitialLoading && (
          <LoadingCard
            title="Loading your research library..."
            description="Retrieving your saved papers."
          />
        )}

        {corpusError && (
          <ErrorCard
            title={
              isAdvancedMode
                ? "Could not load /corpus/papers"
                : "Could not load your research library"
            }
            message={
              isAdvancedMode
                ? sanitizeTechnicalText(corpusError)
                : "Please check that ResearchPilot is running and try refreshing."
            }
            onRetry={() => void refreshCorpus()}
          />
        )}

        {!corpusLoading && !corpusError && papers.length === 0 && (
          <EmptyState
            icon={Library}
            title="Your research library is empty"
            description="Search for academic papers and add free PDFs to build your library. Once added, you can ask questions, check claims, and compare findings."
            action={
              <Link
                to="/discover"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                Find Research Papers
              </Link>
            }
          />
        )}

        {!corpusError && papers.length > 0 && filteredPapers.length === 0 && (
          <EmptyState
            icon={Search}
            title="No papers match your search"
            description={`None of your saved papers matched "${filterText}". Clear the filter to see all ${papers.length} papers.`}
            action={
              <button
                type="button"
                onClick={() => setFilterText("")}
                className="rounded-lg border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
              >
                Show all papers
              </button>
            }
          />
        )}

        {/* Paper cards */}
        {filteredPapers.length > 0 && (
          <ul className="space-y-3">
            {filteredPapers.map((paper) => {
              const shortId = formatShortPaperId(paper.paper_id);
              const canonicalId = normalizeOpenAlexId(paper.paper_id);
              const statusKey = canonicalId ?? paper.paper_id;
              const isReindexingThis = activeReindexId === paper.paper_id;
              const isDeletingThis = deletingPaperId === paper.paper_id;
              const isProcessingThis = isReindexingThis || isDeletingThis;
              const failedMessage = failedPaperIds[statusKey];
              const abstractText = paper.abstract?.trim() ?? "";
              const isExpanded = Boolean(expandedAbstracts[paper.paper_id]);

              return (
                <li key={paper.paper_id}>
                  <article className="rounded-xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-serif text-base font-semibold leading-snug text-ink">
                          {paper.title?.trim() || "Untitled paper"}
                        </h4>
                        <p className="mt-1 text-xs text-ink-muted">
                          {formatAuthors(paper.authors, 4)}
                          {" · "}
                          {paper.publication_year ?? "Year not listed"}
                          {isAdvancedMode && (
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
                        {isProcessingThis ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-soft px-2.5 py-0.5 text-xs font-medium text-indigo-brand">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            {isDeletingThis ? "Removing..." : "Updating..."}
                          </span>
                        ) : failedMessage ? (
                          <StatusBadge status="failed" label="Last update failed" />
                        ) : (
                          <StatusBadge status="completed" label="Available" />
                        )}

                        <span className="inline-flex items-center rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink-secondary">
                          {paper.chunk_count}{" "}
                          {isAdvancedMode
                            ? paper.chunk_count === 1
                              ? "chunk"
                              : "chunks"
                            : paper.chunk_count === 1
                              ? "passage"
                              : "passages"}
                        </span>

                        {isAdvancedMode && paper.open_access === true && (
                          <StatusBadge status="verified" label="Open access" />
                        )}
                        {isAdvancedMode && paper.open_access === false && (
                          <StatusBadge status="insufficient_evidence" label="Closed access" />
                        )}
                      </div>
                    </div>

                    {failedMessage && !isProcessingThis && (
                      <p className="mt-2.5 rounded-lg border border-conflict-border bg-conflict-bg px-3 py-2 text-xs text-conflict-text">
                        {isAdvancedMode
                          ? `Update error: ${sanitizeTechnicalText(failedMessage)} (Your previous saved copy is still safe.)`
                          : "The last update did not succeed, so your previous copy of this paper is still available."}
                      </p>
                    )}

                    {abstractText && (
                      <div className="mt-3 text-xs leading-relaxed text-ink-secondary">
                        <button
                          type="button"
                          onClick={() => toggleAbstract(paper.paper_id)}
                          className="font-medium text-indigo-brand hover:underline focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
                        >
                          {isExpanded ? "Hide summary" : "Read summary"}
                        </button>
                        {isExpanded && <p className="mt-1.5 text-sm">{abstractText}</p>}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
                      <PaperLinks
                        doi={paper.doi}
                        landingPageUrl={paper.landing_page_url}
                        pdfUrl={paper.pdf_url}
                        pdfLabel="PDF"
                      />

                      <div className="flex items-center gap-2">
                        {canonicalId && (
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => void handleReindexPaper(paper)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
                          >
                            {isReindexingThis ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {isReindexingThis ? "Updating..." : "Update Paper"}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => setPaperToDelete(paper)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-conflict-border bg-surface px-3 py-1.5 text-xs font-medium text-conflict-text transition hover:bg-conflict-bg focus-visible:ring-2 focus-visible:ring-conflict-text/30 focus-visible:outline-none disabled:opacity-60"
                        >
                          {isDeletingThis ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {isDeletingThis ? "Removing..." : "Remove"}
                        </button>
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Direct OpenAlex ID batch ingestion (tucked cleanly below the library list) */}
      <DisclosureSection
        key={isAdvancedMode ? "batch-advanced" : "batch-simple"}
        defaultOpen={isAdvancedMode}
        title={
          isAdvancedMode
            ? "Add by OpenAlex ID (Batch Ingestion)"
            : "Add a paper using its ID (optional)"
        }
        description={
          isAdvancedMode
            ? `Submit up to ${MAX_BATCH_IDS} validated OpenAlex IDs with optional force re-index.`
            : "Already have a paper ID from OpenAlex? You can paste it here instead of searching."
        }
      >
        <form onSubmit={handleBatchIngest} className="space-y-3" noValidate>
          <div>
            <label htmlFor="corpus-paper-ids" className="block text-xs font-medium text-ink-secondary">
              {isAdvancedMode ? "OpenAlex identifiers (comma or newline separated)" : "Paper ID(s)"}
            </label>
            <textarea
              id="corpus-paper-ids"
              rows={2}
              value={rawPaperIds}
              onChange={(e) => {
                setRawPaperIds(e.target.value);
                if (ingestValidationError) setIngestValidationError(null);
              }}
              placeholder="W4389519118, https://openalex.org/W4390000000"
              aria-invalid={Boolean(ingestValidationError)}
              aria-describedby={ingestValidationError ? "corpus-ids-error" : undefined}
              disabled={isMutating}
              className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper/40 px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none disabled:opacity-60"
            />
          </div>

          {ingestValidationError && (
            <p id="corpus-ids-error" role="alert" className="text-xs font-medium text-conflict-text">
              {ingestValidationError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {isAdvancedMode ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={forceReindex}
                  onChange={(e) => setForceReindex(e.target.checked)}
                  disabled={isMutating}
                  className="h-4 w-4 rounded border-border-strong text-indigo-brand focus:ring-indigo-brand"
                />
                Force re-index if already present
              </label>
            ) : (
              <span className="text-xs text-ink-muted">
                You can add up to {MAX_BATCH_IDS} papers at once.
              </span>
            )}

            <button
              type="submit"
              disabled={isMutating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-brand px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
            >
              {ingesting && activeReindexId === null ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {ingesting && activeReindexId === null ? "Adding..." : "Add to Library"}
            </button>
          </div>
        </form>
      </DisclosureSection>

      <AlertBanner
        variant="caveat"
        title={isAdvancedMode ? "Atomic replacement & deletion" : "Your library stays safe"}
      >
        {isAdvancedMode
          ? "Re-indexing preserves existing chunks if downloading, extraction, or embedding fails. Deleting a paper removes both its metadata record and all associated vector chunks atomically without affecting other papers."
          : "Updating a paper keeps your saved copy safe if anything goes wrong. Removing a paper only deletes that paper and leaves the rest of your library untouched."}
      </AlertBanner>

      {/* Delete confirmation modal */}
      <ConfirmDialog
        open={paperToDelete !== null}
        title="Remove paper from your library?"
        description={
          paperToDelete ? (
            <>
              <p>
                This will remove{" "}
                <strong className="font-semibold text-ink">
                  {paperToDelete.title?.trim() ||
                    (isAdvancedMode
                      ? formatShortPaperId(paperToDelete.paper_id)
                      : "this paper")}
                </strong>
                {isAdvancedMode && (
                  <>
                    {" "}
                    (<code className="font-mono text-xs">{formatShortPaperId(paperToDelete.paper_id)}</code>)
                  </>
                )}{" "}
                and its{" "}
                <strong className="font-semibold text-ink">
                  {paperToDelete.chunk_count}{" "}
                  {isAdvancedMode
                    ? paperToDelete.chunk_count === 1
                      ? "indexed chunk"
                      : "indexed chunks"
                    : paperToDelete.chunk_count === 1
                      ? "evidence passage"
                      : "evidence passages"}
                </strong>{" "}
                from your library.
              </p>
              <p className="mt-2 text-xs text-ink-muted">
                You can add this paper back later if it remains freely available.
              </p>
            </>
          ) : null
        }
        confirmLabel={deletingPaperId ? "Removing..." : "Remove paper"}
        destructive
        pending={deletingPaperId !== null}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (deletingPaperId === null) setPaperToDelete(null);
        }}
      />
    </div>
  );
}
