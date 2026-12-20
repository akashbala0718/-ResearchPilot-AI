import { useEffect, useRef, useState, type FormEvent } from "react";
import { GitCompareArrows, Loader2 } from "lucide-react";
import { detectContradictions } from "../api/researchApi";
import { AlertBanner } from "../components/common/AlertBanner";
import { AdvancedPanel } from "../components/common/DisclosureSection";
import { EmptyLibraryNotice } from "../components/common/EmptyLibraryNotice";
import { EmptyState, ErrorCard, LoadingCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { CitationCard } from "../components/evidence/CitationCard";
import { EvidenceDrawer, type EvidenceDrawerItem } from "../components/evidence/EvidenceDrawer";
import { StudyContextTable } from "../components/evidence/StudyContextTable";
import { useSession } from "../context/SessionContext";
import type { ContradictionResponse, ContradictionSide } from "../types/api";
import { toFriendlyError, type FriendlyErrorInfo } from "../utils/friendlyError";

export function ContradictionsPage() {
  const { corpus, corpusLoading, isAdvancedMode } = useSession();

  const [topic, setTopic] = useState("");
  const [maxPairs, setMaxPairs] = useState<number>(5);
  const [maxPassages, setMaxPassages] = useState<number>(8);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FriendlyErrorInfo | null>(null);
  const [result, setResult] = useState<ContradictionResponse | null>(null);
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

  const paperCount = corpus?.total_papers ?? 0;
  const isLibraryTooSmall = !corpusLoading && corpus !== null && paperCount < 2;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    const trimmed = topic.trim();
    if (trimmed.length < 3) {
      setValidationError("Please enter at least 3 characters describing the topic to compare.");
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
      const data = await detectContradictions(
        {
          topic: trimmed,
          max_passages: isAdvancedMode ? maxPassages : 8,
          max_pairs: isAdvancedMode ? maxPairs : 5,
        },
        controller.signal,
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      setResult(data);
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setError(toFriendlyError(err, "We could not compare research findings right now."));
    } finally {
      if (mountedRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const openSideDrawer = (side: ContradictionSide) => {
    setDrawerItem({
      chunkId: side.chunk_id,
      paperId: side.paper_id,
      paperTitle: side.paper_title,
      authors: side.authors,
      publicationYear: side.publication_year,
      pageNumber: side.page_number,
      text: `${side.finding}\n\nNote: The full page paragraph is not returned separately by this comparison endpoint.`,
      score: side.retrieval_score,
      doi: side.doi,
      landingPageUrl: side.landing_page_url,
      pdfUrl: side.pdf_url,
      excerpt: side.excerpt,
      excerptVerified: side.excerpt_verified,
    });
  };

  return (
    <div className="space-y-6">
      {isLibraryTooSmall && (
        <EmptyLibraryNotice message="Comparing findings works across at least two different papers. Add more open-access PDFs to your library to compare results." />
      )}

      {/* Input form */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
        <h2 className="font-serif text-xl font-bold text-ink">Compare Research Findings</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
          Check where different papers in your library report differing outcomes — and see whether
          they genuinely disagree or simply used different datasets, methods, or test conditions.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="contra-topic" className="block text-xs font-medium text-ink-secondary">
              Topic or question to compare
            </label>
            <input
              id="contra-topic"
              type="text"
              value={topic}
              onChange={(e) => {
                setTopic(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="e.g., effectiveness of retrieval augmented generation on medical QA"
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
              title="Comparison settings"
              description="Tune passages analyzed (2–16) and maximum pairs returned (1–10)."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="contra-passages" className="block text-xs font-medium text-ink-secondary">
                    Max passages analyzed (2–16)
                  </label>
                  <input
                    id="contra-passages"
                    type="number"
                    min={2}
                    max={16}
                    value={maxPassages}
                    onChange={(e) =>
                      setMaxPassages(Math.max(2, Math.min(16, Number(e.target.value) || 2)))
                    }
                    disabled={loading}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink focus:border-indigo-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="contra-pairs" className="block text-xs font-medium text-ink-secondary">
                    Max comparison pairs (1–10)
                  </label>
                  <input
                    id="contra-pairs"
                    type="number"
                    min={1}
                    max={10}
                    value={maxPairs}
                    onChange={(e) =>
                      setMaxPairs(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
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
              Only cross-paper comparisons are shown (never comparing a paper against itself).
            </p>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
              )}
              {loading ? "Comparing papers..." : "Compare Findings"}
            </button>
          </div>
        </form>
      </section>

      {/* States */}
      {loading && (
        <LoadingCard
          title="Comparing findings across papers..."
          description="Checking datasets, methods, metrics, and conditions so differences are interpreted fairly."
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
          icon={GitCompareArrows}
          title="Compare results across studies"
          description="Different numbers alone do not always mean two papers contradict each other. ResearchPilot checks whether study setups are actually comparable."
        />
      )}

      {/* Results */}
      {!loading && !error && result && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                  Comparison Summary
                </p>
                <h3 className="mt-1 font-serif text-lg font-semibold text-ink">{result.topic}</h3>
                <p className="mt-1 text-xs text-ink-muted">
                  Compared {result.papers_analyzed.length}{" "}
                  {result.papers_analyzed.length === 1 ? "paper" : "papers"} ·{" "}
                  {result.contradictions.length}{" "}
                  {result.contradictions.length === 1 ? "difference found" : "differences found"}
                </p>
              </div>
              <StatusBadge status={result.status} />
            </div>

            <AlertBanner variant="caveat" title="How comparisons are evaluated" className="mt-4">
              {result.methodology_note}
            </AlertBanner>
          </section>

          {result.status === "insufficient_evidence" ? (
            <EmptyState
              icon={GitCompareArrows}
              title="Not enough comparable evidence"
              description="Your library did not have enough relevant passages from multiple distinct papers to perform a cross-paper comparison on this topic."
            />
          ) : result.contradictions.length === 0 ? (
            <EmptyState
              icon={GitCompareArrows}
              title="No conflicting findings found"
              description={`Among the ${result.papers_analyzed.length} papers analyzed for "${result.topic}", no clear contradictions were detected.`}
            />
          ) : (
            <section className="space-y-5">
              {result.contradictions.map((pair, idx) => (
                <article
                  key={pair.pair_id}
                  className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-serif text-base font-semibold text-ink">
                      Comparison {idx + 1}
                    </h4>
                    <StatusBadge status={pair.conflict_type} />
                  </div>

                  <p className="text-sm leading-relaxed text-ink-secondary">{pair.explanation}</p>

                  {pair.comparability_note && (
                    <AlertBanner
                      variant={pair.comparability_downgraded ? "warning" : "info"}
                      title={
                        pair.comparability_downgraded
                          ? "Note on comparability"
                          : "Comparability note"
                      }
                    >
                      {pair.comparability_note}
                    </AlertBanner>
                  )}

                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Paper A Found
                      </p>
                      <p className="text-sm text-ink">{pair.side_a.finding}</p>
                      <CitationCard
                        chunkId={pair.side_a.chunk_id}
                        paperId={pair.side_a.paper_id}
                        paperTitle={pair.side_a.paper_title}
                        authors={pair.side_a.authors}
                        publicationYear={pair.side_a.publication_year}
                        pageNumber={pair.side_a.page_number}
                        doi={pair.side_a.doi}
                        landingPageUrl={pair.side_a.landing_page_url}
                        pdfUrl={pair.side_a.pdf_url}
                        excerpt={pair.side_a.excerpt}
                        excerptVerified={pair.side_a.excerpt_verified}
                        retrievalScore={pair.side_a.retrieval_score}
                        onInspect={() => openSideDrawer(pair.side_a)}
                      />
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Paper B Found
                      </p>
                      <p className="text-sm text-ink">{pair.side_b.finding}</p>
                      <CitationCard
                        chunkId={pair.side_b.chunk_id}
                        paperId={pair.side_b.paper_id}
                        paperTitle={pair.side_b.paper_title}
                        authors={pair.side_b.authors}
                        publicationYear={pair.side_b.publication_year}
                        pageNumber={pair.side_b.page_number}
                        doi={pair.side_b.doi}
                        landingPageUrl={pair.side_b.landing_page_url}
                        pdfUrl={pair.side_b.pdf_url}
                        excerpt={pair.side_b.excerpt}
                        excerptVerified={pair.side_b.excerpt_verified}
                        retrievalScore={pair.side_b.retrieval_score}
                        onInspect={() => openSideDrawer(pair.side_b)}
                      />
                    </div>
                  </div>

                  {pair.study_context_comparisons.length > 0 && (
                    <div className="space-y-2 border-t border-border/80 pt-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Study Context Comparison
                      </p>
                      <StudyContextTable contexts={pair.study_context_comparisons} />
                    </div>
                  )}
                </article>
              ))}
            </section>
          )}

          {isAdvancedMode && (
            <AdvancedPanel
              title="Technical Filtering & Model Details"
              description="Same-paper rejections and quote/evidence filtering counters."
            >
              <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-border bg-paper p-3">
                  <p className="text-ink-muted">Rejected Same-Paper Pairs</p>
                  <p className="mt-1 font-mono font-semibold text-ink">
                    {result.rejected_same_paper_pairs}
                  </p>
                </div>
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
                  <p className="text-ink-muted">LLM Calls / Models</p>
                  <p className="mt-1 font-mono font-semibold text-ink">
                    {result.llm_calls_made} · {result.llm_model ?? "none"}
                  </p>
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
