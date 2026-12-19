import { BookOpen, ExternalLink, FileText, Quote } from "lucide-react";
import { formatAuthors, formatScore, formatShortPaperId, safeExternalUrl } from "../../utils/format";
import { StatusBadge } from "../common/StatusBadge";

interface CitationCardProps {
  chunkId: string;
  paperId: string;
  paperTitle: string | null;
  authors?: string[];
  publicationYear: number | null;
  pageNumber: number;
  doi?: string | null;
  landingPageUrl?: string | null;
  pdfUrl?: string | null;
  excerpt?: string | null;
  excerptVerified?: boolean;
  retrievalScore?: number;
  onInspect?: () => void;
  className?: string;
}

export function CitationCard({
  chunkId,
  paperId,
  paperTitle,
  authors,
  publicationYear,
  pageNumber,
  doi,
  landingPageUrl,
  pdfUrl,
  excerpt,
  excerptVerified,
  retrievalScore,
  onInspect,
  className = "",
}: CitationCardProps) {
  const safeDoi = safeExternalUrl(
    doi ? (doi.startsWith("http") ? doi : `https://doi.org/${doi.replace(/^doi:\s*/i, "")}`) : null,
  );
  const safeLanding = safeExternalUrl(landingPageUrl);
  const safePdf = safeExternalUrl(pdfUrl);

  return (
    <article
      className={`print-card rounded-xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="font-serif text-sm font-semibold leading-snug text-ink">
            {paperTitle || `Untitled paper (${formatShortPaperId(paperId)})`}
          </h4>
          <p className="mt-1 text-xs text-ink-muted">
            {formatAuthors(authors)}
            {publicationYear ? ` · ${publicationYear}` : ""}
            {` · Page ${pageNumber}`}
          </p>
        </div>

        {excerptVerified !== undefined && (
          <StatusBadge
            status={excerptVerified ? "verified" : "unverified"}
            label={excerptVerified ? "Verified Quote" : "Unverified Quote"}
          />
        )}
      </div>

      {excerpt && (
        <blockquote className="mt-3 rounded-lg border-l-2 border-teal-verified/60 bg-surface-subtle/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-secondary">
          <div className="flex items-start gap-2">
            <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-verified" aria-hidden="true" />
            <span className="italic">{excerpt}</span>
          </div>
        </blockquote>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
            {chunkId}
          </span>
          {retrievalScore !== undefined && (
            <span
              className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted"
              title="Cosine similarity is a retrieval relevance signal only, not proof of factual support."
            >
              sim {formatScore(retrievalScore)} (retrieval signal)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {safeDoi && (
            <a
              href={safeDoi}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-indigo-brand hover:underline"
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              DOI
            </a>
          )}
          {safeLanding && (
            <a
              href={safeLanding}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-indigo-brand hover:underline"
            >
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              Source
            </a>
          )}
          {safePdf && (
            <a
              href={safePdf}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-indigo-brand hover:underline"
            >
              <FileText className="h-3 w-3" aria-hidden="true" />
              PDF
            </a>
          )}
          {onInspect && (
            <button
              type="button"
              onClick={onInspect}
              className="no-print rounded-md border border-border-strong bg-surface px-2 py-0.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
            >
              Inspect chunk
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
