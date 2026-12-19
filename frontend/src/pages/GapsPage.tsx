import { Lightbulb } from "lucide-react";
import { StagePlaceholderPage } from "./StagePlaceholderPage";

export function GapsPage() {
  return (
    <StagePlaceholderPage
      icon={Lightbulb}
      stageLabel="Stage 4"
      title="Research Gap Identification"
      description="Extract author-stated limitations and future-work statements, and review evidence-backed candidate research gaps scoped strictly to the indexed corpus."
      endpoint="POST /research/gaps"
      plannedFeatures={[
        "Corpus-scope summary displaying indexed papers, chunks, and publication years",
        "Separate lists for Author-Stated Limitations vs. Corpus-Inferred Candidate Gaps",
        "Support-level indicators (multi_paper, single_paper, weak) and provenance cards",
        "Explicit counters for filtered unverified evidence, quotes, and dropped gaps",
      ]}
      caveat="Candidate gaps reflect observations within the currently indexed ResearchPilot corpus — never definitive claims about the entire scientific field."
    />
  );
}
