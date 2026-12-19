import { Compass } from "lucide-react";
import { StagePlaceholderPage } from "./StagePlaceholderPage";

export function InvestigatePage() {
  return (
    <StagePlaceholderPage
      icon={Compass}
      stageLabel="Stage 5"
      title="Autonomous Investigation Workflow"
      description="Execute the end-to-end 8-stage ResearchPilot pipeline (Plan → Discover → Select → Ingest → Retrieve → Analyse → Verify → Report) with full stage-level audit visibility."
      endpoint="POST /research/investigate"
      plannedFeatures={[
        "Configurable question, max papers, skip-discovery, contradiction, gap, and verification toggles",
        "Honest elapsed-time indicator during the blocking investigation request",
        "Post-completion StageTimeline audit showing attempts, duration, and skipped/failed stages",
        "Automatic persistence to local browser storage with one-click transition to Report",
      ]}
      caveat="POST /research/investigate is a blocking synchronous request without streaming progress; the UI will show elapsed time honestly rather than simulated stage percentages."
    />
  );
}
