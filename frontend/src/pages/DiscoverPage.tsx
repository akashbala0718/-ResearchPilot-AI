import { BookOpen } from "lucide-react";
import { StagePlaceholderPage } from "./StagePlaceholderPage";

export function DiscoverPage() {
  return (
    <StagePlaceholderPage
      icon={BookOpen}
      stageLabel="Stage 3"
      title="Academic Paper Discovery"
      description="Search OpenAlex for scholarly papers, inspect abstracts and open-access availability, and select validated OpenAlex IDs for corpus ingestion."
      endpoint="GET /research/search"
      plannedFeatures={[
        "Topic search with configurable result limit",
        "Paper cards displaying authors, year, DOI, landing page, and OA status",
        "Multi-select batch queue (up to 5 OpenAlex IDs per ingestion request)",
        "Graceful duplicate-paper indication and per-paper failure reporting",
      ]}
      caveat="Paper ingestion accepts validated OpenAlex identifiers only — never arbitrary client-supplied download URLs."
    />
  );
}
