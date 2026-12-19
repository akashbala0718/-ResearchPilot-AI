import { CheckCircle2, Clock, MinusCircle, XCircle } from "lucide-react";
import type { StageEvent, StageStatus } from "../../types/api";
import { formatDuration, humanizeLabel } from "../../utils/format";
import { StatusBadge } from "../common/StatusBadge";

interface StageTimelineProps {
  stages: StageEvent[];
  className?: string;
}

const NODE_STYLES: Record<StageStatus, { ring: string; icon: typeof CheckCircle2; color: string }> = {
  completed: {
    ring: "border-supported-border bg-supported-bg",
    icon: CheckCircle2,
    color: "text-supported-text",
  },
  skipped: {
    ring: "border-insufficient-border bg-insufficient-bg",
    icon: MinusCircle,
    color: "text-insufficient-text",
  },
  failed: {
    ring: "border-conflict-border bg-conflict-bg",
    icon: XCircle,
    color: "text-conflict-text",
  },
};

export function StageTimeline({ stages, className = "" }: StageTimelineProps) {
  if (!stages || stages.length === 0) {
    return <p className="text-xs italic text-ink-muted">No workflow stage events recorded.</p>;
  }

  return (
    <ol className={`space-y-3 ${className}`}>
      {stages.map((event, idx) => {
        const style = NODE_STYLES[event.status];
        const Icon = style.icon;
        const isLast = idx === stages.length - 1;

        return (
          <li key={`${event.stage}-${idx}`} className="relative flex gap-3.5">
            {!isLast && (
              <span
                className="absolute top-8 bottom-[-12px] left-3.5 w-px bg-border"
                aria-hidden="true"
              />
            )}
            <div
              className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${style.ring}`}
            >
              <Icon className={`h-4 w-4 ${style.color}`} aria-hidden="true" />
            </div>

            <div className="print-card min-w-0 flex-1 rounded-xl border border-border bg-surface px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-medium text-ink-muted">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <h4 className="text-sm font-semibold text-ink">{humanizeLabel(event.stage)}</h4>
                  <StatusBadge status={event.status} />
                </div>

                <div className="flex items-center gap-3 text-xs text-ink-muted">
                  <span>
                    {event.attempts} {event.attempts === 1 ? "attempt" : "attempts"}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {formatDuration(event.duration_ms)}
                  </span>
                </div>
              </div>

              {event.message && (
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{event.message}</p>
              )}

              {event.error && (
                <p className="mt-1.5 rounded-lg border border-conflict-border bg-conflict-bg px-2.5 py-1.5 text-xs text-conflict-text">
                  {event.error}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
