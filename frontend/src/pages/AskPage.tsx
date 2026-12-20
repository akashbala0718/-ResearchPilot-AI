import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Loader2, MessageSquareQuote, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { askResearchQuestion } from "../api/researchApi";
import { AlertBanner } from "../components/common/AlertBanner";
import { AdvancedPanel } from "../components/common/DisclosureSection";
import { EmptyLibraryNotice } from "../components/common/EmptyLibraryNotice";
import { EmptyState, ErrorCard, LoadingCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { CitationCard } from "../components/evidence/CitationCard";
import { EvidenceDrawer, type EvidenceDrawerItem } from "../components/evidence/EvidenceDrawer";
import { useSession } from "../context/SessionContext";
import type { EvidenceItem, RAGQuestionResponse } from "../types/api";
import { formatScore } from "../utils/format";
import { toFriendlyError, type FriendlyErrorInfo } from "../utils/friendlyError";

export function AskPage() {
  const navigate = useNavigate();
  const { corpus, corpusLoading, isAdvancedMode, setVerifyHandoff } = useSession();

  const [question, setQuestion] = useState("");
  const [topK, setTopK] = useState<number>(5);
  const [minScoreInput, setMinScoreInput] = useState<string>("");
  const [paperIdFilter, setPaperIdFilter] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FriendlyErrorInfo | null>(null);
  const [result, setResult] = useState<RAGQuestionResponse | null>(null);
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

  const evidenceByChunkId = useMemo(() => {
    const map = new Map<string, EvidenceItem>();
    for (const item of result?.evidence ?? []) {
      map.set(item.chunk_id, item);
    }
    return map;
  }, [result]);

  const isLibraryEmpty = !corpusLoading && corpus !== null && corpus.total_papers === 0;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    const trimmed = question.trim();
    if (!trimmed) {
      setValidationError("Please enter a question about your research papers.");
      return;
    }
    if (trimmed.length > 2000) {
      setValidationError("Please shorten your question to under 2,000 characters.");
      return;
    }

    let parsedMinScore: number | null = null;
    if (isAdvancedMode && minScoreInput.trim()) {
      const num = Number(minScoreInput);
      if (Number.isNaN(num) || num < -1 || num > 1) {
        setValidationError("Minimum retrieval score must be between -1.0 and 1.0.");
        return;
      }
      parsedMinScore = num;
    }

    setValidationError(null);
    setError(null);
    setDrawerItem(null);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const data = await askResearchQuestion(
        {
          question: trimmed,
          top_k: isAdvancedMode ? topK : 5,
          ...(parsedMinScore !== null ? { min_score: parsedMinScore } : {}),
          ...(isAdvancedMode && paperIdFilter ? { paper_id: paperIdFilter } : {}),
        },
        controller.signal,
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      setResult(data);
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setError(toFriendlyError(err, "We could not answer your question right now."));
    } finally {
      if (mountedRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleCheckClaims = () => {
    if (!result) return;
    setVerifyHandoff({ question: result.question, answer: result.answer });
    navigate("/verify");
  };

  const openCitationPassage = (chunkId: string, excerpt: string | null, excerptVerified: boolean) => {
    const match = evidenceByChunkId.get(chunkId);
    if (!match) return;
    setDrawerItem({
      chunkId: match.chunk_id,
      paperId: match.paper_id,
      paperTitle: match.paper_title,
      authors: match.authors,
      publicationYear: match.publication_year,
      pageNumber: match.page_number,
      text: match.text,
      score: match.score,
      doi: match.doi,
      landingPageUrl: match.landing_page_url,
      pdfUrl: match.pdf_url,
      excerpt,
      excerptVerified,
    });
  };

  const openEvidencePassage = (item: EvidenceItem) => {
    setDrawerItem({
      chunkId: item.chunk_id,
      paperId: item.paper_id,
      paperTitle: item.paper_title,
      authors: item.authors,
      publicationYear: item.publication_year,
      pageNumber: item.page_number,
      text: item.text,
      score: item.score,
      doi: item.doi,
      landingPageUrl: item.landing_page_url,
      pdfUrl: item.pdf_url,
    });
  };

  return (
    <div className="space-y-6">
      {isLibraryEmpty && <EmptyLibraryNotice />}

      {/* Question form */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
        <h2 className="font-serif text-xl font-bold text-ink">Ask Questions About Papers</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
          Ask a question and ResearchPilot will answer using only the papers in your library, with
          checked quotes and page references.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="ask-question" className="block text-xs font-medium text-ink-secondary">
              Your question
            </label>
            <textarea
              id="ask-question"
              rows={3}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="e.g., How does active retrieval reduce hallucinations in long-form generation?"
              aria-invalid={Boolean(validationError)}
              aria-describedby={validationError ? "ask-question-error" : undefined}
              disabled={loading}
              className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper/40 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none disabled:opacity-60"
            />
            {validationError && (
              <p id="ask-question-error" role="alert" className="mt-1.5 text-xs font-medium text-conflict-text">
                {validationError}
              </p>
            )}
          </div>

          {isAdvancedMode && (
            <AdvancedPanel
              title="Retrieval options"
              description="Control how many passages are retrieved and optionally restrict to one paper."
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="ask-topk" className="block text-xs font-medium text-ink-secondary">
                    Top-k passages (1–20)
                  </label>
                  <input
                    id="ask-topk"
                    type="number"
                    min={1}
                    max={20}
                    value={topK}
                    onChange={(e) => setTopK(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                    disabled={loading}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink focus:border-indigo-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ask-minscore" className="block text-xs font-medium text-ink-secondary">
                    Min similarity score (-1 to 1)
                  </label>
                  <input
                    id="ask-minscore"
                    type="number"
                    step="0.05"
                    min={-1}
                    max={1}
                    value={minScoreInput}
                    onChange={(e) => setMinScoreInput(e.target.value)}
                    placeholder="Backend default"
                    disabled={loading}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ask-paper" className="block text-xs font-medium text-ink-secondary">
                    Limit to one paper
                  </label>
                  <select
                    id="ask-paper"
                    value={paperIdFilter}
                    onChange={(e) => setPaperIdFilter(e.target.value)}
                    disabled={loading}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink focus:border-indigo-brand focus:outline-none"
                  >
                    <option value="">All library papers</option>
                    {(corpus?.papers ?? []).map((p) => (
                      <option key={p.paper_id} value={p.paper_id}>
                        {p.title || p.paper_id}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </AdvancedPanel>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              Answers are based only on the {corpus?.total_papers ?? 0}{" "}
              {(corpus?.total_papers ?? 0) === 1 ? "paper" : "papers"} currently in your library.
            </p>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <MessageSquareQuote className="h-4 w-4" aria-hidden="true" />
              )}
              {loading ? "Reading your papers..." : "Get Answer"}
            </button>
          </div>
        </form>
      </section>

      {/* States */}
      {loading && (
        <LoadingCard
          title="Reading relevant passages in your library..."
          description="Checking quotes against your saved papers before writing an answer."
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
            if (question.trim()) {
              const fakeEvent = { preventDefault() {} } as FormEvent<HTMLFormElement>;
              void handleSubmit(fakeEvent);
            }
          }}
        />
      )}

      {!loading && !error && !result && (
        <EmptyState
          icon={MessageSquareQuote}
          title="Ask your first question"
          description="ResearchPilot searches the papers in your library, pulls supporting quotes, and tells you clearly when there is not enough evidence to answer."
        />
      )}

      {/* Result */}
      {!loading && !error && result && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                  Answer
                </p>
                <h3 className="mt-1 font-serif text-lg font-semibold text-ink">
                  {result.question}
                </h3>
              </div>
              <StatusBadge
                status={result.status}
                label={
                  result.status === "answered"
                    ? "Answered from your papers"
                    : "Not enough evidence"
                }
              />
            </div>

            {result.status === "insufficient_evidence" ? (
              <AlertBanner
                variant="warning"
                title="Not enough evidence in your library"
                className="mt-4"
              >
                <p>{result.answer}</p>
                {result.uncertainty_note && (
                  <p className="mt-1.5 text-xs">{result.uncertainty_note}</p>
                )}
              </AlertBanner>
            ) : (
              <>
                <div className="mt-4 whitespace-pre-wrap font-serif text-[15px] leading-7 text-ink-secondary">
                  {result.answer}
                </div>

                {result.uncertainty_note && (
                  <AlertBanner variant="caveat" title="Important context" className="mt-4">
                    {result.uncertainty_note}
                  </AlertBanner>
                )}
              </>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border/80 pt-4">
              <p className="text-xs text-ink-muted">
                {result.citations.length}{" "}
                {result.citations.length === 1 ? "source cited" : "sources cited"}
                {isAdvancedMode &&
                  ` · ${result.retrieved_count} passages retrieved of ${result.total_indexed_chunks} indexed`}
              </p>

              {result.status === "answered" && (
                <button
                  type="button"
                  onClick={handleCheckClaims}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-xs font-semibold text-indigo-brand transition hover:border-indigo-brand/50 hover:bg-indigo-soft focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Check every claim in this answer
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </section>

          {/* Citations */}
          {result.citations.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-serif text-lg font-semibold text-ink">
                Sources & Checked Quotes
              </h3>
              <div className="space-y-3">
                {result.citations.map((citation, idx) => {
                  const ev = evidenceByChunkId.get(citation.chunk_id);
                  return (
                    <CitationCard
                      key={`${citation.chunk_id}-${idx}`}
                      chunkId={citation.chunk_id}
                      paperId={citation.paper_id}
                      paperTitle={citation.paper_title}
                      authors={citation.authors}
                      publicationYear={citation.publication_year}
                      pageNumber={citation.page_number}
                      doi={citation.doi}
                      landingPageUrl={citation.landing_page_url}
                      pdfUrl={citation.pdf_url}
                      excerpt={citation.excerpt}
                      excerptVerified={citation.excerpt_verified}
                      retrievalScore={ev?.score}
                      onInspect={
                        ev
                          ? () =>
                              openCitationPassage(
                                citation.chunk_id,
                                citation.excerpt,
                                citation.excerpt_verified,
                              )
                          : undefined
                      }
                    />
                  );
                })}
              </div>
            </section>
          )}

          {/* Supporting passages (useful in both modes, especially when status is insufficient_evidence) */}
          {result.evidence.length > 0 && (
            <AdvancedPanel
              title={
                isAdvancedMode
                  ? `Retrieved Evidence Passages (${result.evidence.length})`
                  : `Browse related passages checked (${result.evidence.length})`
              }
              description={
                isAdvancedMode
                  ? "Full chunks returned by semantic search with retrieval similarity scores."
                  : "Read the underlying paragraphs from your library that were reviewed for this question."
              }
              defaultOpen={result.citations.length === 0}
            >
              <ul className="space-y-3">
                {result.evidence.map((item) => (
                  <li
                    key={item.chunk_id}
                    className="rounded-lg border border-border bg-paper/70 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-serif font-semibold text-ink">
                          {item.paper_title || "Untitled paper"}
                        </p>
                        <p className="mt-0.5 text-ink-muted">
                          Page {item.page_number}
                          {item.publication_year ? ` · ${item.publication_year}` : ""}
                          {isAdvancedMode && (
                            <>
                              {" · "}
                              <span className="font-mono">{item.chunk_id}</span>
                              {" · "}
                              <span className="font-mono">
                                match {formatScore(item.score)} (retrieval signal)
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEvidencePassage(item)}
                        className="rounded-md border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
                      >
                        Read passage
                      </button>
                    </div>
                    <p className="mt-2 line-clamp-3 leading-relaxed text-ink-secondary">
                      {item.text}
                    </p>
                  </li>
                ))}
              </ul>
            </AdvancedPanel>
          )}

          {/* Advanced diagnostics */}
          {isAdvancedMode && (
            <AdvancedPanel
              title="Technical Provenance Details"
              description="Models used and counts of unverified citations or quotations filtered out."
            >
              <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-border bg-paper p-3">
                  <p className="text-ink-muted">LLM Model</p>
                  <p className="mt-1 font-mono font-semibold text-ink">
                    {result.llm_model ?? "None invoked"}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-paper p-3">
                  <p className="text-ink-muted">Embedding Model</p>
                  <p className="mt-1 font-mono font-semibold text-ink">{result.embedding_model}</p>
                </div>
                <div className="rounded-lg border border-border bg-paper p-3">
                  <p className="text-ink-muted">Filtered Unverified Citations</p>
                  <p className="mt-1 font-mono font-semibold text-ink">
                    {result.filtered_unverified_citations}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-paper p-3">
                  <p className="text-ink-muted">Filtered Unverified Quotes</p>
                  <p className="mt-1 font-mono font-semibold text-ink">
                    {result.filtered_unverified_quotes}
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
