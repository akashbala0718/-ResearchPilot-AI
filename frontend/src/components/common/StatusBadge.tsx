import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  MinusCircle,
  XCircle,
} from "lucide-react";
import { humanizeLabel } from "../../utils/format";

type BadgeVariant =
  | "supported"
  | "partially_supported"
  | "conflicting_evidence"
  | "insufficient_evidence"
  | "answered"
  | "analyzed"
  | "completed"
  | "partial"
  | "failed"
  | "skipped"
  | "supports"
  | "partially_supports"
  | "contradicts"
  | "inconclusive"
  | "genuine_disagreement"
  | "non_comparable_experiments"
  | "scope_or_condition_difference"
  | "insufficient_context"
  | "none"
  | "ingested"
  | "skipped_duplicate"
  | "verified"
  | "unverified"
  | "corpus_candidate";

interface StatusBadgeProps {
  status: BadgeVariant | string;
  label?: string;
  className?: string;
}

const STYLE_MAP: Record<string, { classes: string; icon: typeof CheckCircle2 }> = {
  supported: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
  },
  supports: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
  },
  answered: {
    classes: "bg-teal-soft text-teal-verified border-teal-border",
    icon: CheckCircle2,
  },
  analyzed: {
    classes: "bg-teal-soft text-teal-verified border-teal-border",
    icon: CheckCircle2,
  },
  completed: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
  },
  ingested: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
  },
  verified: {
    classes: "bg-teal-soft text-teal-verified border-teal-border",
    icon: CheckCircle2,
  },
  partially_supported: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
  },
  partially_supports: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
  },
  partial: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
  },
  scope_or_condition_difference: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
  },
  unverified: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
  },
  conflicting_evidence: {
    classes: "bg-conflict-bg text-conflict-text border-conflict-border",
    icon: XCircle,
  },
  contradicts: {
    classes: "bg-conflict-bg text-conflict-text border-conflict-border",
    icon: XCircle,
  },
  genuine_disagreement: {
    classes: "bg-conflict-bg text-conflict-text border-conflict-border",
    icon: XCircle,
  },
  failed: {
    classes: "bg-conflict-bg text-conflict-text border-conflict-border",
    icon: XCircle,
  },
  non_comparable_experiments: {
    classes: "bg-indigo-soft text-indigo-brand border-indigo-200",
    icon: AlertTriangle,
  },
  corpus_candidate: {
    classes: "bg-indigo-soft text-indigo-brand border-indigo-200",
    icon: HelpCircle,
  },
  insufficient_evidence: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
  },
  insufficient_context: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
  },
  inconclusive: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
  },
  skipped: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: MinusCircle,
  },
  skipped_duplicate: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: MinusCircle,
  },
  none: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: MinusCircle,
  },
};

export function StatusBadge({ status, label, className = "" }: StatusBadgeProps) {
  const entry = STYLE_MAP[status] ?? {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
  };
  const Icon = entry.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${entry.classes} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? humanizeLabel(status)}</span>
    </span>
  );
}
