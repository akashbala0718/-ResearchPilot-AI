import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useSession } from "../../context/SessionContext";
import type { CorpusIngestResponse } from "../../types/api";
import { formatShortPaperId } from "../../utils/format";
import { sanitizeTechnicalText } from "../../utils/friendlyError";
import { StatusBadge } from "./StatusBadge";

interface IngestResultsBannerProps {
  response: CorpusIngestResponse;
  onDismiss?: () => void;
  action?: ReactNode;
}

const SIMPLE_STATUS_LABEL: Record<string, string> = {
  ingested: "Added",
  skipped_duplicate: "Already in library",
  failed: "Could not add",
};

const ADVANCED_STATUS_LABEL: Record<string, string> = {
  ingested: "Ingested",
  skipped_duplicate: "Skipped duplicate",
  failed: "Failed",
};

function getSimpleItemMessage(status: string, message: string): string {
  if (status === "ingested") {
    return "This paper is now ready in your library.";
  }
  if (status === "skipped_duplicate") {
    return "This paper is already in your library.";
  }
  const lower = message.toLowerCase();
  if (lower.includes("not open access")) {
    return "This paper is not freely available to download automatically.";
  }
  if (lower.includes("no open-access pdf")) {
    return "No downloadable PDF link was found for this paper.";
  }
  if (lower.includes("no extractable text")) {
    return "This PDF did not contain readable text.";
  }
  return "We could not add this paper right now. You can try again later or open the paper link directly.";
}

export function IngestResultsBanner({ response, onDismiss, action }: IngestResultsBannerProps) {
  const { isAdvancedMode } = useSession();
  const statusLabels = isAdvancedMode ? ADVANCED_STATUS_LABEL : SIMPLE_STATUS_LABEL;

  return (
    <section
      aria-label="Library update summary"
      className="rounded-xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="font-semibold text-ink">
            {isAdvancedMode ? "Ingestion summary" : "Library update summary"}
          </span>
          {response.ingested_count > 0 && (
            <span className="font-medium text-supported-text">
              {response.ingested_count} {isAdvancedMode ? "ingested" : "added"}
            </span>
          )}
          {response.skipped_duplicate_count > 0 && (
            <span className="font-medium text-ink-muted">
              {response.skipped_duplicate_count}{" "}
              {isAdvancedMode ? "skipped" : "already in library"}
            </span>
          )}
          {response.failed_count > 0 && (
            <span className="font-medium text-conflict-text">
              {response.failed_count} {isAdvancedMode ? "failed" : "could not be added"}
            </span>
          )}
          <span className="text-ink-muted">
            {isAdvancedMode
              ? `Corpus total: ${response.total_papers} papers · ${response.total_chunks} chunks`
              : `Your library now has ${response.total_papers} ${
                  response.total_papers === 1 ? "paper" : "papers"
                }`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {action}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss summary"
              className="rounded-md border border-border p-1 text-ink-muted transition hover:bg-surface-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <ul className="mt-3 divide-y divide-border/70 border-t border-border/70">
        {response.results.map((item) => (
          <li
            key={item.paper_id}
            className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs"
          >
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink">
                {item.title ||
                  (isAdvancedMode ? formatShortPaperId(item.paper_id) : "Research paper")}
                {isAdvancedMode && (
                  <span className="ml-2 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-normal text-ink-muted">
                    {formatShortPaperId(item.paper_id)}
                  </span>
                )}
              </p>
              <p className="mt-0.5 text-ink-secondary">
                {isAdvancedMode
                  ? item.message
                  : getSimpleItemMessage(item.status, item.message)}
              </p>
              {isAdvancedMode && item.error && (
                <p className="mt-0.5 text-conflict-text">
                  {sanitizeTechnicalText(item.error)}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isAdvancedMode && item.chunks_indexed > 0 && (
                <span className="font-mono text-[11px] text-ink-muted">
                  {item.chunks_indexed} chunks
                </span>
              )}
              <StatusBadge
                status={item.status}
                label={statusLabels[item.status] ?? item.status}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
