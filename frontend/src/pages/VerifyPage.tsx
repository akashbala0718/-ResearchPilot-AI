import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { verifyResearchClaims } from "../api/researchApi";
import { AlertBanner } from "../components/common/AlertBanner";
import { ConfidenceMeter } from "../components/common/ConfidenceMeter";
import { AdvancedPanel } from "../components/common/DisclosureSection";
import { EmptyLibraryNotice } from "../components/common/EmptyLibraryNotice";
import { EmptyState, ErrorCard, LoadingCard } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { CitationCard } from "../components/evidence/CitationCard";
import { EvidenceDrawer, type EvidenceDrawerItem } from "../components/evidence/EvidenceDrawer";
import { StudyContextTable } from "../components/evidence/StudyContextTable";
import { useSession } from "../context/SessionContext";
import type { ClaimEvidence, SupportStatus, VerificationResponse } from "../types/api";
import { toFriendlyError, type FriendlyErrorInfo } from "../utils/friendlyError";

type VerifyMode = "question" | "answer";

const STATUS_ORDER: SupportStatus[] = [
  "supported",
  "partially_supported",
  "conflicting_evidence",
  "insufficient_evidence",
];

export function VerifyPage() {
  const { corpus, corpusLoading, isAdvancedMode, verifyHandoff, setVerifyHandoff } = useSession();

  const [mode, setMode] = useState<VerifyMode>("question");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [maxClaims, setMaxClaims] = useState<number>(6);
  const [paperIdFilter, setPaperIdFilter] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FriendlyErrorInfo | null>(null);
  const [result, setResult] = useState<VerificationResponse | null>(null);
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

  // Consume optional handoff from /ask cleanly
  useEffect(() => {
    if (!verifyHandoff) return;
    setMode("answer");
    setQuestion(verifyHandoff.question);
    setAnswer(verifyHandoff.answer);
    setVerifyHandoff(null);
  }, [verifyHandoff, setVerifyHandoff]);

  const isLibraryEmpty = !corpusLoading && corpus !== null && corpus.total_papers === 0;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    const trimmedQuestion = question.trim();
    const trimmedAnswer = answer.trim();

    if (mode === "question" && !trimmedQuestion) {
      setValidationError("Please enter a research question or claim to check.");
      return;
    }
    if (mode === "answer" && !trimmedAnswer) {
      setValidationError("Please paste the statement or answer you want to check.");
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
      const data = await verifyResearchClaims(
        {
          ...(trimmedQuestion ? { question: trimmedQuestion } : {}),
          ...(mode === "answer" && trimmedAnswer ? { answer: trimmedAnswer } : {}),
          max_claims: isAdvancedMode ? maxClaims : 6,
          ...(isAdvancedMode && paperIdFilter ? { paper_id: paperIdFilter } : {}),
        },
        controller.signal,
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      setResult(data);
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setError(toFriendlyError(err, "We could not complete this claim check right now."));
    } finally {
      if (mountedRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const openEvidenceDrawer = (ev: ClaimEvidence) => {
    const snippetParts = [
      ev.reported_finding ? `Reported finding: ${ev.reported_finding}` : null,
      ev.reasoning ? `Why it matters: ${ev.reasoning}` : null,
      "Note: The full page paragraph is not returned separately by the claim-check endpoint.",
    ].filter(Boolean);

    setDrawerItem({
      chunkId: ev.chunk_id,
      paperId: ev.paper_id,
      paperTitle: ev.paper_title,
      authors: ev.authors,
      publicationYear: ev.publication_year,
      pageNumber: ev.page_number,
      text: snippetParts.join("\n\n"),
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
        <h2 className="font-serif text-xl font-bold text-ink">Check a Claim</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
          Break a research question or a statement you read into individual claims and check each
          one against papers in your library.
        </p>

        {/* Mode tabs */}
        <div
          role="tablist"
          aria-label="What would you like to check?"
          className="mt-5 inline-flex rounded-lg border border-border bg-paper p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "question"}
            onClick={() => {
              setMode("question");
              setValidationError(null);
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
              mode === "question"
                ? "bg-surface text-indigo-brand shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Check a question
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "answer"}
            onClick={() => {
              setMode("answer");
              setValidationError(null);
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
              mode === "answer"
                ? "bg-surface text-indigo-brand shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Check a statement or answer
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor="verify-question" className="block text-xs font-medium text-ink-secondary">
              {mode === "question" ? "Research question" : "Context question (optional)"}
            </label>
            <textarea
              id="verify-question"
              rows={mode === "question" ? 3 : 2}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder={
                mode === "question"
                  ? "e.g., Does active retrieval outperform single-time retrieval on open-domain QA?"
                  : "Optional: the question this answer responds to"
              }
              disabled={loading}
              className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper/40 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none disabled:opacity-60"
            />
          </div>

          {mode === "answer" && (
            <div>
              <label htmlFor="verify-answer" className="block text-xs font-medium text-ink-secondary">
                Statement or answer to verify
              </label>
              <textarea
                id="verify-answer"
                rows={4}
                value={answer}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="Paste a paragraph, claim, or answer from a paper or AI tool..."
                disabled={loading}
                className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper/40 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-indigo-brand focus:bg-surface focus:ring-2 focus:ring-indigo-brand/15 focus:outline-none disabled:opacity-60"
              />
            </div>
          )}

          {validationError && (
            <p role="alert" className="text-xs font-medium text-conflict-text">
              {validationError}
            </p>
          )}

          {isAdvancedMode && (
            <AdvancedPanel
              title="Verification settings"
              description="Configure max extracted claims (1–12) and optional single-paper filter."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="verify-max-claims" className="block text-xs font-medium text-ink-secondary">
                    Max claims to check (1–12)
                  </label>
                  <input
                    id="verify-max-claims"
                    type="number"
                    min={1}
                    max={12}
                    value={maxClaims}
                    onChange={(e) =>
                      setMaxClaims(Math.max(1, Math.min(12, Number(e.target.value) || 1)))
                    }
                    disabled={loading}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink focus:border-indigo-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="verify-paper" className="block text-xs font-medium text-ink-secondary">
                    Limit to one paper
                  </label>
                  <select
                    id="verify-paper"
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
              {mode === "question"
                ? "Drafts an answer from your papers first, then checks each claim."
                : "Checks the statement you provided directly against your papers."}
              {isAdvancedMode &&
                (mode === "question" ? " (~3 LLM calls)" : " (~2 LLM calls)")}
            </p>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              {loading ? "Checking evidence..." : "Check Claims"}
            </button>
          </div>
        </form>
      </section>

      {/* States */}
      {loading && (
        <LoadingCard
          title="Checking each claim against your library..."
          description="This looks up supporting and contradicting passages and verifies quotes. It may take a moment."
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
            const fakeEvent = { preventDefault() {} } as FormEvent<HTMLFormElement>;
            void handleSubmit(fakeEvent);
          }}
        />
      )}

      {!loading && !error && !result && (
        <EmptyState
          icon={ShieldCheck}
          title="Verify statements with real evidence"
          description="Each claim is labeled as Supported, Partially supported, Conflicting findings, or Not enough evidence — never assumed true without backing passages."
        />
      )}

      {/* Verification results */}
      {!loading && !error && result && (
        <div className="space-y-6">
          {/* Summary */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                  Overall Assessment
                </p>
                <h3 className="mt-1 font-serif text-lg font-semibold text-ink">
                  {result.question || "Checked statement"}
                </h3>
              </div>
              <StatusBadge status={result.overall_status} />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {STATUS_ORDER.map((status) => (
                <div
                  key={status}
                  className="rounded-xl border border-border bg-paper/70 p-3 text-center"
                >
                  <p className="font-mono text-xl font-semibold text-ink">
                    {result.status_summary[status] ?? 0}
                  </p>
                  <div className="mt-1 flex justify-center">
                    <StatusBadge status={status} />
                  </div>
                </div>
              ))}
            </div>

            {result.claims_truncated && (
              <AlertBanner variant="warning" title="Showing a subset of claims" className="mt-4">
                {result.raw_claim_count} claims were found, and the first {result.claims.length}{" "}
                were checked.
              </AlertBanner>
            )}

            {result.synthesized_answer && (
              <div className="mt-4 border-t border-border/80 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  {result.mode === "question" ? "Answer Checked" : "Text You Checked"}
                </p>
                <p className="mt-1.5 whitespace-pre-wrap font-serif text-sm leading-relaxed text-ink-secondary">
                  {result.synthesized_answer}
                </p>
              </div>
            )}

            <AlertBanner variant="caveat" title="How to read these results" className="mt-4">
              {result.methodology_note}
            </AlertBanner>
          </section>

          {/* Individual claims */}
          {result.claims.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No checkable claims were found"
              description="Try entering a more specific factual statement or question."
            />
          ) : (
            <section className="space-y-4">
              <h3 className="font-serif text-lg font-semibold text-ink">
                Claim-by-Claim Breakdown ({result.claims.length})
              </h3>

              {result.claims.map((claim, idx) => (
                <article
                  key={claim.claim_id}
                  className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-ink-muted">Claim {idx + 1}</p>
                      <h4 className="mt-1 font-serif text-base font-semibold leading-snug text-ink">
                        {claim.claim_text}
                      </h4>
                    </div>
                    <StatusBadge status={claim.support_status} />
                  </div>

                  {claim.support_status === "insufficient_evidence" && (
                    <AlertBanner variant="warning" title="Not verified">
                      There is not enough reliable evidence in your library to confirm or reject
                      this claim.
                    </AlertBanner>
                  )}

                  {claim.status_adjusted && claim.adjustment_reason && (
                    <AlertBanner variant="info" title="Why this rating was kept cautious">
                      {claim.adjustment_reason}
                    </AlertBanner>
                  )}

                  <ConfidenceMeter
                    level={claim.confidence_level}
                    score={claim.evidence_strength_score}
                    rationale={claim.confidence_rationale}
                  />

                  {claim.interpretation_note && (
                    <p className="text-sm leading-relaxed text-ink-secondary">
                      {claim.interpretation_note}
                    </p>
                  )}

                  {claim.uncertainty_note && (
                    <AlertBanner variant="caveat" title="Uncertainty note">
                      {claim.uncertainty_note}
                    </AlertBanner>
                  )}

                  {/* Evidence passages */}
                  {claim.evidence.length > 0 && (
                    <div className="space-y-2.5 border-t border-border/80 pt-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Evidence Found ({claim.evidence.length})
                      </p>
                      <div className="space-y-2.5">
                        {claim.evidence.map((ev, eIdx) => (
                          <div key={`${ev.chunk_id}-${eIdx}`} className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <StatusBadge status={ev.stance} />
                              <span className="text-ink-secondary">{ev.reported_finding}</span>
                            </div>
                            <CitationCard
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
                              onInspect={() => openEvidenceDrawer(ev)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Contradiction / comparability analysis */}
                  {claim.contradiction_analysis &&
                    claim.contradiction_analysis.has_potential_conflict && (
                      <div className="space-y-3 border-t border-border/80 pt-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                            Differences Across Studies
                          </span>
                          <StatusBadge status={claim.contradiction_analysis.conflict_type} />
                        </div>
                        {claim.contradiction_analysis.explanation && (
                          <p className="text-sm leading-relaxed text-ink-secondary">
                            {claim.contradiction_analysis.explanation}
                          </p>
                        )}
                        {claim.contradiction_analysis.study_context_comparisons.length > 0 && (
                          <StudyContextTable
                            contexts={claim.contradiction_analysis.study_context_comparisons}
                          />
                        )}
                      </div>
                    )}

                  {isAdvancedMode &&
                    (claim.filtered_unverified_evidence > 0 ||
                      claim.filtered_unverified_quotes > 0) && (
                      <p className="border-t border-border/60 pt-2.5 font-mono text-[11px] text-ink-muted">
                        Filtered unverified evidence: {claim.filtered_unverified_evidence} ·
                        Filtered unverified quotes: {claim.filtered_unverified_quotes}
                      </p>
                    )}
                </article>
              ))}
            </section>
          )}

          {isAdvancedMode && (
            <AdvancedPanel
              title="Technical Run Metadata"
              description="LLM call count and model identifiers for this verification check."
            >
              <div className="grid gap-3 text-xs sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-paper p-3">
                  <p className="text-ink-muted">Mode</p>
                  <p className="mt-1 font-mono font-semibold text-ink">{result.mode}</p>
                </div>
                <div className="rounded-lg border border-border bg-paper p-3">
                  <p className="text-ink-muted">LLM Calls Made</p>
                  <p className="mt-1 font-mono font-semibold text-ink">{result.llm_calls_made}</p>
                </div>
                <div className="rounded-lg border border-border bg-paper p-3">
                  <p className="text-ink-muted">Models</p>
                  <p className="mt-1 font-mono font-semibold text-ink">
                    {result.llm_model ?? "none"} · {result.embedding_model}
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
