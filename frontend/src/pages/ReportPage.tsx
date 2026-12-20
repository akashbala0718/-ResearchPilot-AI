import { useMemo, useState } from "react";
import {
  Compass,
  Download,
  FileJson,
  FileText,
  Printer,
  Trash2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { AlertBanner } from "../components/common/AlertBanner";
import { ConfidenceMeter } from "../components/common/ConfidenceMeter";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { AdvancedPanel } from "../components/common/DisclosureSection";
import { PaperLinks } from "../components/common/PaperLinks";
import { EmptyState } from "../components/common/StateCards";
import { StatusBadge } from "../components/common/StatusBadge";
import { CitationCard } from "../components/evidence/CitationCard";
import { EvidenceDrawer, type EvidenceDrawerItem } from "../components/evidence/EvidenceDrawer";
import { StageTimeline } from "../components/evidence/StageTimeline";
import { StudyContextTable } from "../components/evidence/StudyContextTable";
import { useSession } from "../context/SessionContext";
import type {
  ClaimEvidence,
  ContradictionSide,
  EvidenceItem,
  ExtractedLimitation,
  GapEvidence,
  SupportStatus,
} from "../types/api";
import {
  formatAuthors,
  formatDuration,
  formatRelativeDate,
  formatShortPaperId,
  humanizeLabel,
} from "../utils/format";
import { buildMarkdownReport, triggerFileDownload } from "../utils/reportExport";

const SUPPORT_ORDER: SupportStatus[] = [
  "supported",
  "partially_supported",
  "conflicting_evidence",
  "insufficient_evidence",
];

export function ReportPage() {
  const {
    isAdvancedMode,
    latestInvestigation,
    history,
    selectHistoryEntry,
    clearHistory,
  } = useSession();

  const [drawerItem, setDrawerItem] = useState<EvidenceDrawerItem | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const report = latestInvestigation ?? (history.length > 0 ? history[0].response : null);

  const evidenceByChunkId = useMemo(() => {
    const map = new Map<string, EvidenceItem>();
    for (const ev of report?.synthesis?.evidence ?? []) {
      map.set(ev.chunk_id, ev);
    }
    return map;
  }, [report]);

  const activeHistoryEntry = useMemo(() => {
    if (!report) return null;
    return history.find((entry) => entry.response === report) ?? null;
  }, [history, report]);

  const handleDownloadMarkdown = () => {
    if (!report) return;
    const md = buildMarkdownReport(report);
    const slug = report.question
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    triggerFileDownload(md, `researchpilot-${slug || "report"}.md`, "text/markdown;charset=utf-8");
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const slug = report.question
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    triggerFileDownload(
      JSON.stringify(report, null, 2),
      `researchpilot-${slug || "report"}.json`,
      "application/json;charset=utf-8",
    );
  };

  const handlePrint = () => {
    window.print();
  };

  const openSynthesisCitation = (
    chunkId: string,
    excerpt: string | null,
    excerptVerified: boolean,
  ) => {
    const ev = evidenceByChunkId.get(chunkId);
    if (!ev) return;
    setDrawerItem({
      chunkId: ev.chunk_id,
      paperId: ev.paper_id,
      paperTitle: ev.paper_title,
      authors: ev.authors,
      publicationYear: ev.publication_year,
      pageNumber: ev.page_number,
      text: ev.text,
      score: ev.score,
      doi: ev.doi,
      landingPageUrl: ev.landing_page_url,
      pdfUrl: ev.pdf_url,
      excerpt,
      excerptVerified,
    });
  };

  const openClaimEvidence = (ev: ClaimEvidence) => {
    setDrawerItem({
      chunkId: ev.chunk_id,
      paperId: ev.paper_id,
      paperTitle: ev.paper_title,
      authors: ev.authors,
      publicationYear: ev.publication_year,
      pageNumber: ev.page_number,
      text: `Reported finding: ${ev.reported_finding}\n\nWhy it matters: ${ev.reasoning}\n\nNote: The full page paragraph is not stored separately in this report.`,
      score: ev.retrieval_score,
      doi: ev.doi,
      landingPageUrl: ev.landing_page_url,
      pdfUrl: ev.pdf_url,
      excerpt: ev.excerpt,
      excerptVerified: ev.excerpt_verified,
    });
  };

  const openContradictionSide = (side: ContradictionSide) => {
    setDrawerItem({
      chunkId: side.chunk_id,
      paperId: side.paper_id,
      paperTitle: side.paper_title,
      authors: side.authors,
      publicationYear: side.publication_year,
      pageNumber: side.page_number,
      text: `${side.finding}\n\nNote: The full page paragraph is not stored separately in this report.`,
      score: side.retrieval_score,
      doi: side.doi,
      landingPageUrl: side.landing_page_url,
      pdfUrl: side.pdf_url,
      excerpt: side.excerpt,
      excerptVerified: side.excerpt_verified,
    });
  };

  const openLimitation = (lim: ExtractedLimitation) => {
    setDrawerItem({
      chunkId: lim.chunk_id,
      paperId: lim.paper_id,
      paperTitle: lim.paper_title,
      publicationYear: lim.publication_year,
      pageNumber: lim.page_number,
      text: `${lim.statement}\n\nNote: The full page paragraph is not stored separately in this report.`,
      score: lim.retrieval_score,
      doi: lim.doi,
      landingPageUrl: lim.landing_page_url,
      pdfUrl: lim.pdf_url,
      excerpt: lim.excerpt,
      excerptVerified: lim.excerpt_verified,
    });
  };

  const openGapEvidence = (ev: GapEvidence) => {
    setDrawerItem({
      chunkId: ev.chunk_id,
      paperId: ev.paper_id,
      paperTitle: ev.paper_title,
      authors: ev.authors,
      publicationYear: ev.publication_year,
      pageNumber: ev.page_number,
      text: `Evidence role: ${humanizeLabel(ev.evidence_role)}\n\nNote: The full page paragraph is not stored separately in this report.`,
      score: ev.retrieval_score,
      doi: ev.doi,
      landingPageUrl: ev.landing_page_url,
      pdfUrl: ev.pdf_url,
      excerpt: ev.excerpt,
      excerptVerified: ev.excerpt_verified,
    });
  };

  if (!report) {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={FileText}
          title="No saved report yet"
          description="Complete an investigation first and ResearchPilot will save the full structured report here on this device so you can read, print, or download it."
          action={
            <Link
              to="/investigate"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-brand px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Research a Topic
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toolbar (hidden when printing) */}
      <section className="no-print flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2.5">
          {history.length > 0 && (
            <>
              <label htmlFor="report-picker" className="text-xs font-medium text-ink-muted">
                Saved report:
              </label>
              <select
                id="report-picker"
                value={activeHistoryEntry?.id ?? ""}
                onChange={(e) => selectHistoryEntry(e.target.value)}
                className="max-w-xs rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs text-ink focus:border-indigo-brand focus:outline-none sm:max-w-sm"
              >
                {history.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.question.slice(0, 60)}
                    {entry.question.length > 60 ? "…" : ""} ({formatRelativeDate(entry.timestamp)})
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-brand px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-hover focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print / Save as PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download text (.md)
          </button>
          {isAdvancedMode && (
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              Raw JSON
            </button>
          )}
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-conflict-border bg-surface px-3 py-1.5 text-xs font-medium text-conflict-text transition hover:bg-conflict-bg"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear history
            </button>
          )}
        </div>
      </section>

      {/* Printable report header & executive summary */}
      <article className="space-y-6">
        <section className="print-card rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-5">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-brand">
                ResearchPilot Research Report
              </p>
              <h2 className="mt-2 font-serif text-2xl font-bold leading-tight text-ink">
                {report.question}
              </h2>
              <p className="mt-2 text-xs text-ink-muted">
                {activeHistoryEntry ? `${formatRelativeDate(activeHistoryEntry.timestamp)} · ` : ""}
                {report.selected_papers.length} selected{" "}
                {report.selected_papers.length === 1 ? "paper" : "papers"} ·{" "}
                {report.ingested_papers.length} added to library
                {isAdvancedMode &&
                  ` · ${formatDuration(report.total_duration_ms)} · ${report.total_llm_calls} LLM calls`}
              </p>
            </div>
            <StatusBadge status={report.status} />
          </div>

          {report.synthesis ? (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-semibold text-ink">Summary of Findings</h3>
                <StatusBadge
                  status={report.synthesis.status}
                  label={
                    report.synthesis.status === "answered"
                      ? "Answered from papers"
                      : "Not enough evidence"
                  }
                />
              </div>

              <p className="whitespace-pre-wrap font-serif text-[15px] leading-7 text-ink-secondary">
                {report.synthesis.answer}
              </p>

              {report.synthesis.uncertainty_note && (
                <AlertBanner variant="caveat" title="Uncertainty note">
                  {report.synthesis.uncertainty_note}
                </AlertBanner>
              )}
            </div>
          ) : (
            <AlertBanner variant="warning" title="No summary generated" className="mt-5">
              This investigation did not produce an answer summary. See the sections and status
              details below.
            </AlertBanner>
          )}

          <AlertBanner variant="caveat" title="Scope & limitations" className="mt-5">
            {report.corpus_caveat}
            <p className="mt-1 text-xs text-ink-muted">
              Reports are saved only in this browser on your device — clearing browser data will
              remove saved history.
            </p>
          </AlertBanner>
        </section>

        {/* Discovered / Selected / Added / Skipped papers */}
        {(report.discovered_papers.length > 0 ||
          report.selected_papers.length > 0 ||
          report.ingested_papers.length > 0 ||
          report.skipped_papers.length > 0) && (
          <section className="print-card space-y-4 rounded-2xl border border-border bg-surface p-6">
            <h3 className="font-serif text-lg font-semibold text-ink">Papers Reviewed</h3>

            <div className="grid gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-paper/60 p-3">
                <p className="text-ink-muted">Found during search</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-ink">
                  {report.discovered_papers.length}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-paper/60 p-3">
                <p className="text-ink-muted">Selected for reading</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-ink">
                  {report.selected_papers.length}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-paper/60 p-3">
                <p className="text-ink-muted">Added to library</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-ink">
                  {report.ingested_papers.length}
                </p>
              </div>
            </div>

            {report.selected_papers.length > 0 && (
              <ul className="divide-y divide-border/70 border-t border-border/70">
                {report.selected_papers.map((paper) => (
                  <li
                    key={paper.paper_id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-serif text-sm font-semibold text-ink">
                        {paper.title || "Untitled paper"}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {formatAuthors(paper.authors, 4)}
                        {paper.publication_year ? ` · ${paper.publication_year}` : ""}
                        {isAdvancedMode && (
                          <>
                            {" · "}
                            <span className="font-mono">{formatShortPaperId(paper.paper_id)}</span>
                          </>
                        )}
                      </p>
                    </div>
                    <PaperLinks
                      doi={paper.doi}
                      landingPageUrl={paper.landing_page_url}
                      pdfUrl={paper.pdf_url}
                    />
                  </li>
                ))}
              </ul>
            )}

            {report.skipped_papers.length > 0 && (
              <div className="border-t border-border/70 pt-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Papers skipped ({report.skipped_papers.length})
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-ink-secondary">
                  {report.skipped_papers.map((sp, idx) => (
                    <li key={`${sp.paper_id ?? sp.title ?? "skip"}-${idx}`}>
                      <span className="font-medium text-ink">
                        {sp.title || (isAdvancedMode ? sp.paper_id : null) || "Untitled paper"}:
                      </span>{" "}
                      {sp.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Checked claims */}
        {report.verification && report.verification.claims.length > 0 && (
          <section className="space-y-4">
            <div className="print-card rounded-2xl border border-border bg-surface p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-ink">
                    Evidence-Backed Claims ({report.verification.claims.length})
                  </h3>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Individual claims checked against passages in your research library.
                  </p>
                </div>
                <StatusBadge status={report.verification.overall_status} />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {SUPPORT_ORDER.map((status) => (
                  <div
                    key={status}
                    className="rounded-xl border border-border bg-paper/70 p-3 text-center"
                  >
                    <p className="font-mono text-lg font-semibold text-ink">
                      {report.verification?.status_summary[status] ?? 0}
                    </p>
                    <div className="mt-1 flex justify-center">
                      <StatusBadge status={status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {report.verification.claims.map((claim, idx) => (
              <div
                key={claim.claim_id}
                className="print-card space-y-3 rounded-2xl border border-border bg-surface p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-ink-muted">Claim {idx + 1}</p>
                    <h4 className="mt-0.5 font-serif text-base font-semibold text-ink">
                      {claim.claim_text}
                    </h4>
                  </div>
                  <StatusBadge status={claim.support_status} />
                </div>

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

                {claim.evidence.length > 0 && (
                  <div className="space-y-2 border-t border-border/70 pt-3">
                    {claim.evidence.map((ev, eIdx) => (
                      <div key={`${ev.chunk_id}-${eIdx}`} className="space-y-1">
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
                          onInspect={() => openClaimEvidence(ev)}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}

        {/* Contradictions */}
        {report.contradictions && report.contradictions.contradictions.length > 0 && (
          <section className="space-y-4">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Differing Findings Across Studies ({report.contradictions.contradictions.length})
            </h3>
            {report.contradictions.contradictions.map((pair, idx) => (
              <div
                key={pair.pair_id}
                className="print-card space-y-4 rounded-2xl border border-border bg-surface p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-serif text-base font-semibold text-ink">
                    Comparison {idx + 1}
                  </h4>
                  <StatusBadge status={pair.conflict_type} />
                </div>
                <p className="text-sm leading-relaxed text-ink-secondary">{pair.explanation}</p>
                {pair.comparability_note && (
                  <AlertBanner variant="info" title="Comparability note">
                    {pair.comparability_note}
                  </AlertBanner>
                )}
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-1.5">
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
                      onInspect={() => openContradictionSide(pair.side_a)}
                    />
                  </div>
                  <div className="space-y-1.5">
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
                      onInspect={() => openContradictionSide(pair.side_b)}
                    />
                  </div>
                </div>
                {pair.study_context_comparisons.length > 0 && (
                  <StudyContextTable contexts={pair.study_context_comparisons} />
                )}
              </div>
            ))}
          </section>
        )}

        {/* Research gaps & author-stated limitations */}
        {report.research_gaps &&
          (report.research_gaps.extracted_limitations.length > 0 ||
            report.research_gaps.candidate_gaps.length > 0) && (
            <section className="space-y-4">
              <div className="print-card rounded-2xl border border-border bg-surface p-6">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Limitations & Possible Unanswered Questions
                </h3>
                <AlertBanner variant="warning" title="Scope reminder" className="mt-3">
                  {report.research_gaps.corpus_scope_caveat}
                </AlertBanner>
              </div>

              {report.research_gaps.extracted_limitations.length > 0 && (
                <div className="space-y-3">
                  <h4 className="font-serif text-base font-semibold text-ink">
                    Author-Stated Limitations & Future Work
                  </h4>
                  {report.research_gaps.extracted_limitations.map((lim) => (
                    <div
                      key={lim.limitation_id}
                      className="print-card space-y-2 rounded-xl border border-border bg-surface p-4"
                    >
                      <StatusBadge
                        status="verified"
                        label={
                          lim.limitation_type === "future_work"
                            ? "Author future work"
                            : "Author limitation"
                        }
                      />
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
                        onInspect={() => openLimitation(lim)}
                      />
                    </div>
                  ))}
                </div>
              )}

              {report.research_gaps.candidate_gaps.length > 0 && (
                <div className="space-y-3">
                  <h4 className="font-serif text-base font-semibold text-ink">
                    Candidate Research Gaps (Within Your Library)
                  </h4>
                  {report.research_gaps.candidate_gaps.map((gap) => (
                    <div
                      key={gap.gap_id}
                      className="print-card space-y-3 rounded-2xl border border-border bg-surface p-5"
                    >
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
                      </div>
                      <h5 className="font-serif text-base font-semibold text-ink">{gap.title}</h5>
                      <p className="text-sm leading-relaxed text-ink-secondary">
                        {gap.description}
                      </p>
                      <p className="text-xs leading-relaxed text-ink-muted">
                        <strong className="text-ink">Rationale:</strong> {gap.rationale}
                      </p>
                      {gap.supporting_evidence.length > 0 && (
                        <div className="space-y-2 border-t border-border/70 pt-3">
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
                              onInspect={() => openGapEvidence(ev)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

        {/* Summary citations */}
        {report.synthesis && report.synthesis.citations.length > 0 && (
          <section className="space-y-3">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Sources & Verified Quotes ({report.synthesis.citations.length})
            </h3>
            {report.synthesis.citations.map((citation, idx) => {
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
                          openSynthesisCitation(
                            citation.chunk_id,
                            citation.excerpt,
                            citation.excerpt_verified,
                          )
                      : undefined
                  }
                />
              );
            })}
          </section>
        )}

        {/* Methodology & Advanced Audit */}
        <section className="print-card space-y-3 rounded-2xl border border-border bg-surface p-6">
          <h3 className="font-serif text-base font-semibold text-ink">
            Methodology & Notes
          </h3>
          {report.verification?.methodology_note && (
            <p className="text-xs leading-relaxed text-ink-secondary">
              {report.verification.methodology_note}
            </p>
          )}
          {report.contradictions?.methodology_note && (
            <p className="text-xs leading-relaxed text-ink-secondary">
              {report.contradictions.methodology_note}
            </p>
          )}
          {report.research_gaps?.methodology_note && (
            <p className="text-xs leading-relaxed text-ink-secondary">
              {report.research_gaps.methodology_note}
            </p>
          )}
          {!report.verification?.methodology_note &&
            !report.contradictions?.methodology_note &&
            !report.research_gaps?.methodology_note && (
              <p className="text-xs leading-relaxed text-ink-secondary">
                All cited quotes are checked directly against paper passages before being marked
                verified.
              </p>
            )}
        </section>

        {isAdvancedMode && (
          <AdvancedPanel
            title="Workflow Stage Audit & Technical Details"
            description="Actual stage execution timeline, attempt counts, and run durations."
          >
            <StageTimeline stages={report.stages} />
            {report.deadline_note && (
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">{report.deadline_note}</p>
            )}
          </AdvancedPanel>
        )}
      </article>

      <EvidenceDrawer item={drawerItem} onClose={() => setDrawerItem(null)} />

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear saved reports?"
        description="This will remove all saved investigation reports from this browser. Papers already saved in your library will not be affected."
        confirmLabel="Clear history"
        destructive
        onConfirm={() => {
          clearHistory();
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
