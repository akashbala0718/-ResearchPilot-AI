import { FileText } from "lucide-react";
import { StagePlaceholderPage } from "./StagePlaceholderPage";

export function ReportPage() {
  return (
    <StagePlaceholderPage
      icon={FileText}
      stageLabel="Stage 5"
      title="Structured Research Report"
      description="Present complete autonomous investigation outputs in a publication-style layout with verifiable citations, methodology notes, and local export options."
      endpoint="Client-side view · Markdown / JSON / Print"
      plannedFeatures={[
        "Executive synthesis, claim verification breakdown, contradictions, and candidate gaps",
        "Full bibliography with safe DOI, source record, and PDF links",
        "Client-side Markdown and JSON downloads plus print-ready CSS layout",
        "Switcher for reviewing previous investigations stored in browser localStorage",
      ]}
      caveat="Reports are cached locally in this browser only; backend persistent report storage is outside the Phase 5 scope."
    />
  );
}
