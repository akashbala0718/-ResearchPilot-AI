import type { ConfidenceLevel } from "../../types/api";
import { humanizeLabel } from "../../utils/format";

interface ConfidenceMeterProps {
  level: ConfidenceLevel;
  score: number;
  rationale?: string;
}

const BAR_STYLES: Record<ConfidenceLevel, string> = {
  high: "bg-supported-text",
  moderate: "bg-partial-text",
  low: "bg-conflict-text",
  insufficient: "bg-ink-muted",
};

export function ConfidenceMeter({ level, score, rationale }: ConfidenceMeterProps) {
  const pct = Math.max(0, Math.min(100, Math.round(score * 100)));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-ink-secondary">
          Evidence strength:{" "}
          <span className="font-semibold text-ink">{humanizeLabel(level)}</span>
        </span>
        <span className="font-mono text-ink-muted">
          {score.toFixed(2)} <span className="font-sans">(heuristic only)</span>
        </span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Heuristic evidence strength score"
      >
        <div
          className={`h-full rounded-full transition-all ${BAR_STYLES[level]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {rationale && <p className="text-xs leading-relaxed text-ink-muted">{rationale}</p>}
    </div>
  );
}
