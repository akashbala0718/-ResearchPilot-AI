import { useEffect } from "react";
import { BookOpen, ExternalLink, FileText, X } from "lucide-react";
import { formatAuthors, formatScore, formatShortPaperId, safeExternalUrl } from "../../utils/format";
import { AlertBanner } from "../common/AlertBanner";
import { StatusBadge } from "../common/StatusBadge";

export interface EvidenceDrawerItem {
  chunkId: string;
  paperId: string;
  paperTitle: string | null;
  authors?: string[];
  publicationYear: number | null;
  pageNumber: number;
  text: string;
  score?: number;
  doi?: string | null;
  landingPageUrl?: string | null;
  pdfUrl?: string | null;
  excerpt?: string | null;
  excerptVerified?: boolean;
}

interface EvidenceDrawerProps {
  item: EvidenceDrawerItem | null;
  onClose: () => void;
}

export function EvidenceDrawer({ item, onClose }: EvidenceDrawerProps) {
  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const safeDoi = safeExternalUrl(
    item.doi
      ? item.doi.startsWith("http")
        ? item.doi
        : `https://doi.org/${item.doi.replace(/^doi:\s*/i, "")}`
      : null,
  );
  const safeLanding = safeExternalUrl(item.landingPageUrl);
  const safePdf = safeExternalUrl(item.pdfUrl);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-drawer-title"
    >
      <div
        className="fixed inset-0 bg-ink/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative flex h-full w-full max-w-xl flex-col border-l border-border bg-surface shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Retrieved Evidence Passage
            </p>
            <h2
              id="evidence-drawer-title"
              className="mt-1 font-serif text-base font-semibold leading-snug text-ink"
            >
              {item.paperTitle || `Paper ${formatShortPaperId(item.paperId)}`}
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              {formatAuthors(item.authors)}
              {item.publicationYear ? ` · ${item.publicationYear}` : ""}
              {` · Page ${item.pageNumber}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close evidence drawer"
            className="rounded-lg border border-border p-1.5 text-ink-muted transition hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-paper p-3.5 text-xs">
            <div>
              <p className="text-ink-muted">Chunk ID</p>
              <p className="mt-0.5 break-all font-mono text-ink">{item.chunkId}</p>
            </div>
            <div>
              <p className="text-ink-muted">Paper ID</p>
              <p className="mt-0.5 break-all font-mono text-ink">
                {formatShortPaperId(item.paperId)}
              </p>
            </div>
            <div>
              <p className="text-ink-muted">Page Number</p>
              <p className="mt-0.5 font-medium text-ink">Page {item.pageNumber}</p>
            </div>
            {item.score !== undefined && (
              <div>
                <p className="text-ink-muted">Cosine Similarity</p>
                <p className="mt-0.5 font-mono font-medium text-ink">{formatScore(item.score)}</p>
              </div>
            )}
          </div>

          {item.score !== undefined && (
            <AlertBanner variant="caveat" title="Retrieval signal only">
              Cosine similarity ({formatScore(item.score)}) measures embedding proximity for
              retrieval only — it is not proof of factual support or scientific probability.
            </AlertBanner>
          )}

          {item.excerpt && (
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Supporting Quotation
                </h3>
                {item.excerptVerified !== undefined && (
                  <StatusBadge
                    status={item.excerptVerified ? "verified" : "unverified"}
                    label={item.excerptVerified ? "Verified Quote" : "Unverified Quote"}
                  />
                )}
              </div>
              <blockquote className="rounded-lg border-l-2 border-teal-verified bg-teal-soft/50 px-3.5 py-2.5 text-sm italic leading-relaxed text-ink-secondary">
                {item.excerpt}
              </blockquote>
            </div>
          )}

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Full Indexed Chunk Text
            </h3>
            <div className="rounded-xl border border-border bg-paper p-4 font-serif text-sm leading-7 whitespace-pre-wrap text-ink-secondary">
              {item.text}
            </div>
          </div>

          {(safeDoi || safeLanding || safePdf) && (
            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4 text-xs">
              {safeDoi && (
                <a
                  href={safeDoi}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 font-medium text-indigo-brand transition hover:bg-indigo-soft"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open DOI
                </a>
              )}
              {safeLanding && (
                <a
                  href={safeLanding}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 font-medium text-indigo-brand transition hover:bg-indigo-soft"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Source Record
                </a>
              )}
              {safePdf && (
                <a
                  href={safePdf}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 font-medium text-indigo-brand transition hover:bg-indigo-soft"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Open PDF
                </a>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
