import { useRef } from "react";
import { X } from "lucide-react";
import { useSession } from "../../context/SessionContext";
import { formatAuthors, formatScore, formatShortPaperId } from "../../utils/format";
import { useFocusTrap } from "../../utils/useFocusTrap";
import { AlertBanner } from "../common/AlertBanner";
import { PaperLinks } from "../common/PaperLinks";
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
  const { isAdvancedMode } = useSession();
  const drawerRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap({
    active: item !== null,
    containerRef: drawerRef,
    onEscape: onClose,
    initialFocusRef: closeButtonRef,
  });

  if (!item) return null;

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
      <aside
        ref={drawerRef}
        tabIndex={-1}
        className="relative flex h-full w-full max-w-xl flex-col border-l border-border bg-surface shadow-xl focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Original Paper Passage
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
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close passage view"
            className="rounded-lg border border-border p-1.5 text-ink-muted transition hover:bg-surface-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {item.excerpt && (
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Quoted Excerpt
                </h3>
                {item.excerptVerified !== undefined && (
                  <StatusBadge
                    status={item.excerptVerified ? "verified" : "unverified"}
                    label={item.excerptVerified ? "Verified quote" : "Quote not confirmed"}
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
              Full Passage From Page {item.pageNumber}
            </h3>
            <div className="rounded-xl border border-border bg-paper p-4 font-serif text-sm leading-7 whitespace-pre-wrap text-ink-secondary">
              {item.text}
            </div>
          </div>

          {isAdvancedMode && (
            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Technical Passage Details
              </h3>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-paper p-3.5 text-xs">
                <div>
                  <p className="text-ink-muted">Passage (Chunk) ID</p>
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
                    <p className="text-ink-muted">Similarity (Retrieval Signal)</p>
                    <p className="mt-0.5 font-mono font-medium text-ink">
                      {formatScore(item.score)}
                    </p>
                  </div>
                )}
              </div>

              {item.score !== undefined && (
                <AlertBanner variant="caveat" title="Retrieval signal only">
                  Cosine similarity ({formatScore(item.score)}) measures how closely this passage
                  matched your search — it is not factual confidence or proof of scientific support.
                </AlertBanner>
              )}
            </div>
          )}

          <div className="border-t border-border pt-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Original Paper Links
            </h3>
            <PaperLinks
              doi={item.doi}
              landingPageUrl={item.landingPageUrl}
              pdfUrl={item.pdfUrl}
              pdfLabel="Open PDF"
            />
          </div>
        </div>
      </aside>
    </div>
  );
}
