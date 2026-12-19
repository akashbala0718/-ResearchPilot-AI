import { GitCompareArrows } from "lucide-react";
import { StagePlaceholderPage } from "./StagePlaceholderPage";

export function ContradictionsPage() {
  return (
    <StagePlaceholderPage
      icon={GitCompareArrows}
      stageLabel="Stage 4"
      title="Cross-Paper Contradiction Detection"
      description="Compare findings across distinct papers on a topic while explicitly distinguishing genuine scientific disagreement from differences in datasets, tasks, models, or experimental conditions."
      endpoint="POST /research/contradictions"
      plannedFeatures={[
        "Topic input with optional paper-subset filtering and pair limits",
        "Side-by-side Evidence Pair cards for Paper A and Paper B with quote badges",
        "Conflict-type classification badges and comparability downgrade notes",
        "Structured StudyContextTable highlighting unreported fields as Not reported",
      ]}
      caveat="Different numerical outcomes alone are not automatically classified as contradictions without comparable experimental conditions."
    />
  );
}
