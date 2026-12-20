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
  | "corpus_candidate"
  | "multi_paper"
  | "single_paper"
  | "weak";

interface StatusBadgeProps {
  status: BadgeVariant | string;
  label?: string;
  className?: string;
}

const STYLE_MAP: Record<
  string,
  { classes: string; icon: typeof CheckCircle2; friendlyLabel: string }
> = {
  supported: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
    friendlyLabel: "Supported",
  },
  supports: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
    friendlyLabel: "Supports claim",
  },
  answered: {
    classes: "bg-teal-soft text-teal-verified border-teal-border",
    icon: CheckCircle2,
    friendlyLabel: "Answered from papers",
  },
  analyzed: {
    classes: "bg-teal-soft text-teal-verified border-teal-border",
    icon: CheckCircle2,
    friendlyLabel: "Analysis complete",
  },
  completed: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
    friendlyLabel: "Completed",
  },
  ingested: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
    friendlyLabel: "Added to library",
  },
  verified: {
    classes: "bg-teal-soft text-teal-verified border-teal-border",
    icon: CheckCircle2,
    friendlyLabel: "Verified quote",
  },
  multi_paper: {
    classes: "bg-supported-bg text-supported-text border-supported-border",
    icon: CheckCircle2,
    friendlyLabel: "Multiple papers",
  },
  partially_supported: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
    friendlyLabel: "Partially supported",
  },
  partially_supports: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
    friendlyLabel: "Partially supports",
  },
  partial: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
    friendlyLabel: "Partially completed",
  },
  scope_or_condition_difference: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
    friendlyLabel: "Different test conditions",
  },
  unverified: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
    friendlyLabel: "Quote not confirmed",
  },
  single_paper: {
    classes: "bg-partial-bg text-partial-text border-partial-border",
    icon: AlertTriangle,
    friendlyLabel: "One paper",
  },
  conflicting_evidence: {
    classes: "bg-conflict-bg text-conflict-text border-conflict-border",
    icon: XCircle,
    friendlyLabel: "Conflicting findings",
  },
  contradicts: {
    classes: "bg-conflict-bg text-conflict-text border-conflict-border",
    icon: XCircle,
    friendlyLabel: "Contradicts claim",
  },
  genuine_disagreement: {
    classes: "bg-conflict-bg text-conflict-text border-conflict-border",
    icon: XCircle,
    friendlyLabel: "Direct disagreement",
  },
  failed: {
    classes: "bg-conflict-bg text-conflict-text border-conflict-border",
    icon: XCircle,
    friendlyLabel: "Could not complete",
  },
  non_comparable_experiments: {
    classes: "bg-indigo-soft text-indigo-brand border-indigo-200",
    icon: AlertTriangle,
    friendlyLabel: "Different datasets or methods",
  },
  corpus_candidate: {
    classes: "bg-indigo-soft text-indigo-brand border-indigo-200",
    icon: HelpCircle,
    friendlyLabel: "Possible gap in library",
  },
  insufficient_evidence: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
    friendlyLabel: "Not enough evidence",
  },
  insufficient_context: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
    friendlyLabel: "Needs more details",
  },
  inconclusive: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
    friendlyLabel: "Unclear",
  },
  weak: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
    friendlyLabel: "Early suggestion",
  },
  skipped: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: MinusCircle,
    friendlyLabel: "Skipped",
  },
  skipped_duplicate: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: MinusCircle,
    friendlyLabel: "Already in library",
  },
  none: {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: MinusCircle,
    friendlyLabel: "No conflict noted",
  },
};

export function getFriendlyStatusLabel(status: string): string {
  return STYLE_MAP[status]?.friendlyLabel ?? humanizeLabel(status);
}

export function StatusBadge({ status, label, className = "" }: StatusBadgeProps) {
  const entry = STYLE_MAP[status] ?? {
    classes: "bg-insufficient-bg text-insufficient-text border-insufficient-border",
    icon: HelpCircle,
    friendlyLabel: humanizeLabel(status),
  };
  const Icon = entry.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${entry.classes} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? entry.friendlyLabel}</span>
    </span>
  );
}
