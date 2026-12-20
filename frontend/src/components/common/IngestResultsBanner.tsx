import { X } from "lucide-react";
import type { ReactNode } from "react";
import type { CorpusIngestResponse } from "../../types/api";
import { formatShortPaperId } from "../../utils/format";
import { StatusBadge } from "./StatusBadge";

interface IngestResultsBannerProps {
  response: CorpusIngestResponse;
  onDismiss?: () => void;
  action?: ReactNode;
}

const STATUS_LABEL: Record<string, string> = {
  ingested: "Ingested",
  skipped_duplicate: "Already indexed",
  failed: "Failed",
};

export function IngestResultsBanner({ response, onDismiss, action }: IngestResultsBannerProps) {
  return (
    <section
      aria-label="Ingestion results"
      className="rounded-xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="font-semibold text-ink">Ingestion summary</span>
          <span className="text-supported-text font-medium">
            {response.ingested_count} ingested
          </span>
          <span className="text-ink-muted font-medium">
            {response.skipped_duplicate_count} skipped
          </span>
          <span
            className={`font-medium ${
              response.failed_count > 0 ? "text-conflict-text" : "text-ink-muted"
            }`}
          >
            {response.failed_count} failed
          </span>
          <span className="text-ink-muted">
            Corpus total: {response.total_papers} papers · {response.total_chunks} chunks
          </span>
        </div>

        <div className="flex items-center gap-2">
          {action}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss ingestion summary"
              className="rounded-md border border-border p-1 text-ink-muted transition hover:bg-surface-subtle hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <ul className="mt-3 divide-y divide-border/70 border-t border-border/70">
        {response.results.map((item) => (
          <li key={item.paper_id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink">
                {item.title || formatShortPaperId(item.paper_id)}
                <span className="ml-2 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-normal text-ink-muted">
                  {formatShortPaperId(item.paper_id)}
                </span>
              </p>
              <p className="mt-0.5 text-ink-secondary">{item.message}</p>
              {item.error && <p className="mt-0.5 text-conflict-text">{item.error}</p>}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {item.chunks_indexed > 0 && (
                <span className="font-mono text-[11px] text-ink-muted">
                  {item.chunks_indexed} chunks
                </span>
              )}
              <StatusBadge
                status={item.status}
                label={STATUS_LABEL[item.status] ?? item.status}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
