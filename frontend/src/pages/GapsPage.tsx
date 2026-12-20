import { useEffect, useRef, useState, type FormEvent } from "react";
import { Lightbulb, Loader2 } from "lucide-react";
import { identifyResearchGaps } from "../api/researchApi";
import { AlertBanner } from "../components/common/AlertBanner";
import { AdvancedPanel } from "../components/common/DisclosureSection";
import { EmptyLibraryNotice } from "../components/common/EmptyLibraryNotice";
import { EmptyState, ErrorCard, LoadingCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { CitationCard } from "../components/evidence/CitationCard";
import { EvidenceDrawer, type EvidenceDrawerItem } from "../components/evidence/EvidenceDrawer";
import { useSession } from "../context/SessionContext";
import type { ExtractedLimitation, GapEvidence, ResearchGapResponse } from "../types/api";
import { humanizeLabel } from "../utils/format";
import { toFriendlyError, type FriendlyErrorInfo } from "../utils/friendlyError";

export function GapsPage() {
  const { corpus, corpusLoading, isAdvancedMode } = useSession();

  const [topic, setTopic] = useState("");
  const [maxPassages, setMaxPassages] = useState<number>(12);
  const [maxGaps, setMaxGaps] = useState<number>(6);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FriendlyErrorInfo | null>(null);
  const [result, setResult] = useState<ResearchGapResponse | null>(null);
  const [drawerItem, setDrawerItem] = useState<EvidenceDrawerItem | null>(null);

  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const isLibraryEmpty = !corpusLoading && corpus !== null && corpus.total_papers === 0;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    const trimmed = topic.trim();
    if (trimmed.length < 3) {
      setValidationError("Please enter at least 3 characters describing the topic to explore.");
      return;
    }

    setValidationError(null);
    setError(null);
    setDrawerItem(null);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const data = await identifyResearchGaps(
        {
          topic: trimmed,
          max_passages: isAdvancedMode ? maxPassages : 12,
          max_gaps: isAdvancedMode ? maxGaps : 6,
        },
        controller.signal,
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      setResult(data);
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setError(toFriendlyError(err, "We could not search for unanswered questions right now."));
    } finally {
      if (mountedRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const openLimitationDrawer = (lim: ExtractedLimitation) => {
    setDrawerItem({
      chunkId: lim.chunk_id,
      paperId: lim.paper_id,
      paperTitle: lim.paper_title,
      publicationYear: lim.publication_year,
      pageNumber: lim.page_number,
      text: `${lim.statement}\n\nNote: The full page paragraph is not returned separately by this endpoint.`,
      score: lim.retrieval_score,
      doi: lim.doi,
      landingPageUrl: lim.landing_page_url,
      pdfUrl: lim.pdf_url,
      excerpt: lim.excerpt,
      excerptVerified: lim.excerpt_verified,
    });
  };

  const openGapEvidenceDrawer = (ev: GapEvidence) => {
    setDrawerItem({
      chunkId: ev.chunk_id,
      paperId: ev.paper_id,
      paperTitle: ev.paper_title,
      authors: ev.authors,
      publicationYear: ev.publication_year,
      pageNumber: ev.page_number,
      text: `Evidence role: ${humanizeLabel(ev.evidence_role)}\n\nNote: The full page paragraph is not returned separately by this endpoint.`,
      score: ev.retrieval_score,
      doi: ev.doi,
      landingPageUrl: ev.landing_page_url,
      pdfUrl: ev.pdf_url,
      excerpt: ev.excerpt,
      excerptVerified: ev.excerpt_verified,
    });
  };

  return (
    <div className="space-y-6">
      {isLibraryEmpty && <EmptyLibraryNotice />}

      {/* Form */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
        <h2 className="font-serif text-xl font-bold text-ink">Find Unanswered Questions</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
          Explore limitations authors themselves mention and possible unanswered questions within
          your research library — ideal for brainstorming next steps or thesis topics.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="gaps-topic" className="block text-xs font-medium text-ink-secondary">
              Research topic or area
            </label>
            <input
              id="gaps-topic"
              type="text"
              value={topic}
              onChange={(e) => {
                setTopic(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="e.g., evaluation challenges in retrieval augmented generation"
              aria-invalid={Boolean(validationError)}
              disabled={loading}
              className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper/40 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none disabled:opacity-60"
            />
            {validationError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-conflict-text">
                {validationError}
              </p>
            )}
          </div>

          {isAdvancedMode && (
            <AdvancedPanel
              title="Gap analysis settings"
              description="Adjust passages scanned (2–20) and maximum candidate gaps (1–10)."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="gaps-passages" className="block text-xs font-medium text-ink-secondary">
                    Max passages analyzed (2–20)
                  </label>
                  <input
                    id="gaps-passages"
                    type="number"
                    min={2}
                    max={20}
                    value={maxPassages}
                    onChange={(e) =>
                      setMaxPassages(Math.max(2, Math.min(20, Number(e.target.value) || 2)))
                    }
                    disabled={loading}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink focus:border-indigo-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="gaps-count" className="block text-xs font-medium text-ink-secondary">
                    Max candidate gaps (1–10)
                  </label>
                  <input
                    id="gaps-count"
                    type="number"
                    min={1}
                    max={10}
                    value={maxGaps}
                    onChange={(e) =>
                      setMaxGaps(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
                    }
                    disabled={loading}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink focus:border-indigo-brand focus:outline-none"
                  />
                </div>
              </div>
            </AdvancedPanel>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              Based only on your saved papers — never a claim about the entire field.
            </p>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Lightbulb className="h-4 w-4" aria-hidden="true" />
              )}
              {loading ? "Looking for gaps..." : "Find Unanswered Questions"}
            </button>
          </div>
        </form>
      </section>

      {/* States */}
      {loading && (
        <LoadingCard
          title="Reading limitations and future-work sections..."
          description="Separating what authors explicitly stated from possible patterns across your library."
        />
      )}

      {!loading && error && (
        <ErrorCard
          title={error.title}
          message={
            isAdvancedMode && error.technicalDetail
              ? `${error.message} ${error.nextStep} (${error.technicalDetail})`
              : `${error.message} ${error.nextStep}`
          }
          onRetry={() => {
            if (topic.trim().length >= 3) {
              const fakeEvent = { preventDefault() {} } as FormEvent<HTMLFormElement>;
              void handleSubmit(fakeEvent);
            }
          }}
        />
      )}

      {!loading && !error && !result && (
        <EmptyState
          icon={Lightbulb}
          title="Discover potential next questions"
          description="ResearchPilot clearly separates limitations authors wrote directly from suggested gaps noticed across your library."
        />
      )}

      {/* Results */}
      {!loading && !error && result && (
        <div className="space-y-6">
          {/* Scope caveat always visible */}
          <section className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                  Scope of This Analysis
                </p>
                <h3 className="mt-1 font-serif text-lg font-semibold text-ink">{result.topic}</h3>
                <p className="mt-1 text-xs text-ink-muted">
                  Reviewed {result.corpus_scope.papers_analyzed.length} of{" "}
                  {result.corpus_scope.total_indexed_papers} saved{" "}
                  {result.corpus_scope.total_indexed_papers === 1 ? "paper" : "papers"}
                  {result.corpus_scope.years_covered.length > 0 &&
                    ` (${Math.min(...result.corpus_scope.years_covered)}–${Math.max(
                      ...result.corpus_scope.years_covered,
                    )})`}
                  {isAdvancedMode &&
                    ` · ${result.corpus_scope.total_indexed_chunks} total indexed chunks`}
                </p>
              </div>
              <StatusBadge status={result.status} />
            </div>

            <AlertBanner variant="warning" title="Important scope reminder">
              {result.corpus_scope_caveat}
            </AlertBanner>
          </section>

          {result.status === "insufficient_evidence" ? (
            <EmptyState
              icon={Lightbulb}
              title="Not enough relevant passages"
              description="Your library did not contain enough relevant passages on this topic to identify limitations or candidate gaps."
            />
          ) : (
            <>
              {/* Author-stated limitations & future work (kept strictly separate!) */}
              <section className="space-y-3">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-ink">
                    What Authors Stated Directly ({result.extracted_limitations.length})
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Limitations and future-work ideas written directly by the paper authors.
                  </p>
                </div>

                {result.extracted_limitations.length === 0 ? (
                  <EmptyState
                    icon={Lightbulb}
                    title="No explicit limitations found"
                    description="No author-stated limitations or future-work passages were found in the reviewed sections."
                  />
                ) : (
                  <div className="space-y-3">
                    {result.extracted_limitations.map((lim) => (
                      <article
                        key={lim.limitation_id}
                        className="space-y-2.5 rounded-xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            status="verified"
                            label={
                              lim.limitation_type === "future_work"
                                ? "Author future work"
                                : "Author limitation"
                            }
                          />
                        </div>
                        <p className="text-sm leading-relaxed text-ink">{lim.statement}</p>
                        <CitationCard
                          chunkId={lim.chunk_id}
                          paperId={lim.paper_id}
                          paperTitle={lim.paper_title}
                          publicationYear={lim.publication_year}
                          pageNumber={lim.page_number}
                          doi={lim.doi}
                          landingPageUrl={lim.landing_page_url}
                          pdfUrl={lim.pdf_url}
                          excerpt={lim.excerpt}
                          excerptVerified={lim.excerpt_verified}
                          retrievalScore={lim.retrieval_score}
                          onInspect={() => openLimitationDrawer(lim)}
                        />
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* Candidate research gaps (strictly scoped to library) */}
              <section className="space-y-3">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-ink">
                    Possible Unanswered Questions in Your Library ({result.candidate_gaps.length})
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Candidate research directions based only on your saved papers — other published
                    work outside your library may already address these.
                  </p>
                </div>

                {result.candidate_gaps.length === 0 ? (
                  <EmptyState
                    icon={Lightbulb}
                    title="No candidate gaps generated"
                    description="The evidence reviewed did not support any grounded candidate research gaps."
                  />
                ) : (
                  <div className="space-y-4">
                    {result.candidate_gaps.map((gap) => (
                      <article
                        key={gap.gap_id}
                        className="space-y-3.5 rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusBadge
                                status="corpus_candidate"
                                label={
                                  gap.origin === "author_stated"
                                    ? "Based on author notes"
                                    : "Pattern noticed in library"
                                }
                              />
                              <StatusBadge status={gap.evidence_support_level} />
                              {isAdvancedMode && (
                                <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                  {gap.gap_type} · {gap.distinct_supporting_papers} papers
                                </span>
                              )}
                            </div>
                            <h4 className="mt-2 font-serif text-base font-semibold leading-snug text-ink">
                              {gap.title}
                            </h4>
                          </div>
                        </div>

                        <p className="text-sm leading-relaxed text-ink-secondary">
                          {gap.description}
                        </p>

                        <p className="rounded-lg border border-border bg-paper/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-secondary">
                          <strong className="font-semibold text-ink">Why this came up:</strong>{" "}
                          {gap.rationale}
                        </p>

                        {gap.supporting_evidence.length > 0 && (
                          <div className="space-y-2.5 border-t border-border/80 pt-3">
                            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                              Supporting Paper References ({gap.distinct_supporting_papers}{" "}
                              {gap.distinct_supporting_papers === 1 ? "paper" : "papers"})
                            </p>
                            {gap.supporting_evidence.map((ev, eIdx) => (
                              <CitationCard
                                key={`${gap.gap_id}-${ev.chunk_id}-${eIdx}`}
                                chunkId={ev.chunk_id}
                                paperId={ev.paper_id}
                                paperTitle={ev.paper_title}
                                authors={ev.authors}
                                publicationYear={ev.publication_year}
                                pageNumber={ev.page_number}
                                doi={ev.doi}
                                landingPageUrl={ev.landing_page_url}
                                pdfUrl={ev.pdf_url}
                                excerpt={ev.excerpt}
                                excerptVerified={ev.excerpt_verified}
                                retrievalScore={ev.retrieval_score}
                                onInspect={() => openGapEvidenceDrawer(ev)}
                              />
                            ))}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {isAdvancedMode && (
            <AdvancedPanel
              title="Technical Filtering & Methodology"
              description="Unverified evidence/quote counters, dropped ungrounded gaps, and model metadata."
            >
              <div className="space-y-3 text-xs">
                <p className="leading-relaxed text-ink-secondary">{result.methodology_note}</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-border bg-paper p-3">
                    <p className="text-ink-muted">Filtered Unverified Evidence</p>
                    <p className="mt-1 font-mono font-semibold text-ink">
                      {result.filtered_unverified_evidence}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-paper p-3">
                    <p className="text-ink-muted">Filtered Unverified Quotes</p>
                    <p className="mt-1 font-mono font-semibold text-ink">
                      {result.filtered_unverified_quotes}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-paper p-3">
                    <p className="text-ink-muted">Dropped Ungrounded Gaps</p>
                    <p className="mt-1 font-mono font-semibold text-ink">
                      {result.dropped_ungrounded_gaps}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-paper p-3">
                    <p className="text-ink-muted">LLM Calls / Model</p>
                    <p className="mt-1 font-mono font-semibold text-ink">
                      {result.llm_calls_made} · {result.llm_model ?? "none"}
                    </p>
                  </div>
                </div>
              </div>
            </AdvancedPanel>
          )}
        </div>
      )}

      <EvidenceDrawer item={drawerItem} onClose={() => setDrawerItem(null)} />
    </div>
  );
}
