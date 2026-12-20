import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  BookOpen,
  Database,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { deleteCorpusPaper, ingestCorpusPapers } from "../api/researchApi";
import { AlertBanner } from "../components/common/AlertBanner";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { IngestResultsBanner } from "../components/common/IngestResultsBanner";
import { PaperLinks } from "../components/common/PaperLinks";
import { EmptyState, ErrorCard, LoadingCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { useSession } from "../context/SessionContext";
import type { CorpusIngestResponse, CorpusPaperItem } from "../types/api";
import { formatAuthors, formatShortPaperId, normalizeOpenAlexId } from "../utils/format";

const MAX_BATCH_IDS = 5;

export function CorpusPage() {
  const { corpus, corpusLoading, corpusError, refreshCorpus } = useSession();

  const [filterText, setFilterText] = useState("");
  const [expandedAbstracts, setExpandedAbstracts] = useState<Record<string, boolean>>({});

  // Direct OpenAlex ID ingestion state
  const [rawPaperIds, setRawPaperIds] = useState("");
  const [forceReindex, setForceReindex] = useState(false);
  const [ingestValidationError, setIngestValidationError] = useState<string | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [activeReindexId, setActiveReindexId] = useState<string | null>(null);
  const [ingestResponse, setIngestResponse] = useState<CorpusIngestResponse | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);

  // Deletion confirmation state
  const [paperToDelete, setPaperToDelete] = useState<CorpusPaperItem | null>(null);
  const [deletingPaperId, setDeletingPaperId] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const papers = corpus?.papers ?? [];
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

  const handleBatchIngest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isMutating) return;

    const tokens = rawPaperIds
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length === 0) {
      setIngestValidationError("Enter at least one OpenAlex ID (e.g., W4389519118).");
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
        `Invalid OpenAlex ID(s): ${invalid.join(", ")}. Expected W<digits> or https://openalex.org/W<digits>.`,
      );
      return;
    }

    if (normalized.length > MAX_BATCH_IDS) {
      setIngestValidationError(
        `You can ingest at most ${MAX_BATCH_IDS} unique papers per request.`,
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
        force_reindex: forceReindex,
      });
      if (!mountedRef.current) return;
      setIngestResponse(res);
      if (res.ingested_count > 0 && res.failed_count === 0) {
        setRawPaperIds("");
      }
      await refreshCorpus();
    } catch (err) {
      if (!mountedRef.current) return;
      setIngestError(err instanceof Error ? err.message : "Failed to ingest paper(s).");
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
      setIngestError(
        `Paper "${paper.title || paper.paper_id}" does not have a valid OpenAlex ID for automatic re-indexing.`,
      );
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
      await refreshCorpus();
    } catch (err) {
      if (!mountedRef.current) return;
      setIngestError(err instanceof Error ? err.message : "Failed to re-index paper.");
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
    setDeletingPaperId(target.paper_id);
    setDeleteError(null);
    setDeleteSuccess(null);
    setIngestError(null);

    try {
      const res = await deleteCorpusPaper(target.paper_id);
      if (!mountedRef.current) return;
      setPaperToDelete(null);
      setDeleteSuccess(
        `Deleted "${target.title || formatShortPaperId(target.paper_id)}" (${res.deleted_chunks} ${
          res.deleted_chunks === 1 ? "chunk" : "chunks"
        } removed).`,
      );
      await refreshCorpus();
    } catch (err) {
      if (!mountedRef.current) return;
      setPaperToDelete(null);
      setDeleteError(err instanceof Error ? err.message : "Failed to delete paper.");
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
      {/* Corpus metrics */}
      <section aria-label="Corpus summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">Total Papers</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-ink">
            {corpusLoading && !corpus ? "—" : totalPapers}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Stored in vector index</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">Total Chunks</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-ink">
            {corpusLoading && !corpus ? "—" : totalChunks}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Searchable evidence passages</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">Embedding Model</p>
          <p className="mt-1.5 truncate font-mono text-sm font-semibold text-ink">
            {corpus?.embedding_model ?? "None"}
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            {corpus?.embedding_dim ? `${corpus.embedding_dim} dimensions` : "No vectors stored"}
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

      {/* Direct ingestion panel */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-base font-semibold text-ink">
              Ingest Papers by OpenAlex ID
            </h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Add up to {MAX_BATCH_IDS} OpenAlex identifiers (e.g.{" "}
              <code className="font-mono text-[11px]">W4389519118</code>), separated by commas or
              newlines.
            </p>
          </div>
          <Link
            to="/discover"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Discover Papers
          </Link>
        </div>

        <form onSubmit={handleBatchIngest} className="mt-4 space-y-3" noValidate>
          <div>
            <label htmlFor="corpus-paper-ids" className="sr-only">
              OpenAlex paper identifiers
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
              className="w-full rounded-lg border border-border-strong bg-paper/40 px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none disabled:opacity-60"
            />
          </div>

          {ingestValidationError && (
            <p id="corpus-ids-error" role="alert" className="text-xs font-medium text-conflict-text">
              {ingestValidationError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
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

            <button
              type="submit"
              disabled={isMutating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-brand px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-hover disabled:opacity-60"
            >
              {ingesting && activeReindexId === null ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {ingesting && activeReindexId === null ? "Ingesting..." : "Ingest IDs"}
            </button>
          </div>
        </form>
      </section>

      {/* Action feedback banners */}
      {deleteSuccess && (
        <AlertBanner variant="info" title="Paper removed">
          {deleteSuccess}
        </AlertBanner>
      )}

      {deleteError && (
        <AlertBanner variant="error" title="Deletion failed">
          {deleteError}
        </AlertBanner>
      )}

      {ingestError && (
        <AlertBanner variant="error" title="Ingestion request failed">
          {ingestError}
        </AlertBanner>
      )}

      {ingestResponse && (
        <IngestResultsBanner
          response={ingestResponse}
          onDismiss={() => setIngestResponse(null)}
        />
      )}

      {/* Indexed papers header & filter */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-ink">Indexed Papers</h2>
            <p className="text-xs text-ink-muted">
              {papers.length === 0
                ? "No papers currently indexed."
                : `Showing ${filteredPapers.length} of ${papers.length} loaded corpus ${
                    papers.length === 1 ? "paper" : "papers"
                  }.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {papers.length > 0 && (
              <div className="relative">
                <label htmlFor="corpus-filter" className="sr-only">
                  Filter indexed papers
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
                  placeholder="Filter by title, author, year..."
                  className="w-60 rounded-lg border border-border-strong bg-surface py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => void refreshCorpus()}
              disabled={corpusLoading || isMutating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand disabled:opacity-60"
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
        {corpusLoading && !corpus && (
          <LoadingCard
            title="Loading research corpus..."
            description="Retrieving indexed papers and chunk counts from the backend."
          />
        )}

        {corpusError && (
          <ErrorCard
            title="Could not load corpus"
            message={corpusError}
            onRetry={() => void refreshCorpus()}
          />
        )}

        {!corpusLoading && !corpusError && papers.length === 0 && (
          <EmptyState
            icon={Database}
            title="Your research corpus is empty"
            description="Discover open-access papers or paste validated OpenAlex IDs above to extract, chunk, and embed documents into the vector store."
            action={
              <Link
                to="/discover"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-hover"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                Discover Papers
              </Link>
            }
          />
        )}

        {!corpusError && papers.length > 0 && filteredPapers.length === 0 && (
          <EmptyState
            icon={Search}
            title="No papers match your filter"
            description={`No indexed papers matched "${filterText}". Clear the filter to view all ${papers.length} papers.`}
            action={
              <button
                type="button"
                onClick={() => setFilterText("")}
                className="rounded-lg border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
              >
                Clear filter
              </button>
            }
          />
        )}

        {/* Paper list */}
        {filteredPapers.length > 0 && (
          <ul className="space-y-3">
            {filteredPapers.map((paper) => {
              const shortId = formatShortPaperId(paper.paper_id);
              const canonicalId = normalizeOpenAlexId(paper.paper_id);
              const isReindexingThis = activeReindexId === paper.paper_id;
              const isDeletingThis = deletingPaperId === paper.paper_id;
              const abstractText = paper.abstract?.trim() ?? "";
              const isExpanded = Boolean(expandedAbstracts[paper.paper_id]);

              return (
                <li key={paper.paper_id}>
                  <article className="rounded-xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-serif text-base font-semibold leading-snug text-ink">
                          {paper.title?.trim() || `Untitled paper (${shortId})`}
                        </h3>
                        <p className="mt-1 text-xs text-ink-muted">
                          {formatAuthors(paper.authors, 4)}
                          {" · "}
                          {paper.publication_year ?? "Year not reported"}
                          {" · "}
                          <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary">
                            {shortId}
                          </span>
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <StatusBadge
                          status="verified"
                          label={`${paper.chunk_count} ${
                            paper.chunk_count === 1 ? "chunk" : "chunks"
                          }`}
                        />
                        {paper.open_access === true && (
                          <StatusBadge status="completed" label="Open access" />
                        )}
                        {paper.open_access === false && (
                          <StatusBadge status="insufficient_evidence" label="Closed access" />
                        )}
                      </div>
                    </div>

                    {abstractText && (
                      <div className="mt-3 text-xs leading-relaxed text-ink-secondary">
                        <button
                          type="button"
                          onClick={() => toggleAbstract(paper.paper_id)}
                          className="font-medium text-indigo-brand hover:underline"
                        >
                          {isExpanded ? "Hide abstract" : "Show abstract"}
                        </button>
                        {isExpanded && <p className="mt-1.5">{abstractText}</p>}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
                      <PaperLinks
                        doi={paper.doi}
                        landingPageUrl={paper.landing_page_url}
                        pdfUrl={paper.pdf_url}
                      />

                      <div className="flex items-center gap-2">
                        {canonicalId && (
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => void handleReindexPaper(paper)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand disabled:opacity-60"
                          >
                            {isReindexingThis ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {isReindexingThis ? "Re-indexing..." : "Re-index"}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => setPaperToDelete(paper)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-conflict-border bg-surface px-3 py-1.5 text-xs font-medium text-conflict-text transition hover:bg-conflict-bg disabled:opacity-60"
                        >
                          {isDeletingThis ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {isDeletingThis ? "Deleting..." : "Delete"}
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

      <AlertBanner variant="caveat" title="Atomic replacement & deletion">
        Re-indexing preserves existing chunks if downloading, extraction, or embedding fails.
        Deleting a paper removes both its metadata record and all associated vector chunks from the
        index atomically without affecting other papers.
      </AlertBanner>

      {/* Delete confirmation modal */}
      <ConfirmDialog
        open={paperToDelete !== null}
        title="Delete paper from corpus?"
        description={
          paperToDelete ? (
            <>
              <p>
                This will permanently remove{" "}
                <strong className="font-semibold text-ink">
                  {paperToDelete.title?.trim() || formatShortPaperId(paperToDelete.paper_id)}
                </strong>{" "}
                (<code className="font-mono text-xs">{formatShortPaperId(paperToDelete.paper_id)}</code>)
                and its{" "}
                <strong className="font-semibold text-ink">
                  {paperToDelete.chunk_count}{" "}
                  {paperToDelete.chunk_count === 1 ? "indexed chunk" : "indexed chunks"}
                </strong>{" "}
                from the vector store.
              </p>
              <p className="mt-2 text-xs text-ink-muted">
                You can re-ingest this paper later if it remains open access on OpenAlex.
              </p>
            </>
          ) : null
        }
        confirmLabel={deletingPaperId ? "Deleting..." : "Delete paper"}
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
