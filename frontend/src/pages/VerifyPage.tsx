import { ShieldCheck } from "lucide-react";
import { StagePlaceholderPage } from "./StagePlaceholderPage";

export function VerifyPage() {
  return (
    <StagePlaceholderPage
      icon={ShieldCheck}
      stageLabel="Stage 4"
      title="Claim Verification & Evidence Analysis"
      description="Decompose either a research question's synthesized answer or a user-supplied answer into atomic claims and inspect supporting, partially supporting, contradicting, or inconclusive passages."
      endpoint="POST /research/verify"
      plannedFeatures={[
        "Dual-mode input: Question-only (~3 LLM calls) or Supplied Answer (~2 LLM calls)",
        "Four canonical statuses with semantic icons and adjustment explanations",
        "Deterministic heuristic ConfidenceMeter always labeled heuristic only",
        "Expandable StudyContextTable comparing datasets, tasks, models, and metrics",
      ]}
      caveat="Heuristic evidence strength is computed deterministically in Python and capped for single-paper support. It is not a calibrated scientific probability."
    />
  );
}
