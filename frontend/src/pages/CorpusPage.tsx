import { Database } from "lucide-react";
import { StagePlaceholderPage } from "./StagePlaceholderPage";

export function CorpusPage() {
  return (
    <StagePlaceholderPage
      icon={Database}
      stageLabel="Stage 3"
      title="Research Corpus Manager"
      description="View every indexed paper in the SQLite vector store, ingest new papers by OpenAlex ID, trigger atomic re-indexing, or remove papers safely."
      endpoint="GET /corpus/papers · POST /ingest · DELETE"
      plannedFeatures={[
        "Indexed paper table with chunk counts, year, authors, and source links",
        "Direct OpenAlex ID ingestion form with optional force re-index toggle",
        "Atomic deletion with confirmation dialog using query-param paper_id",
        "Embedding model/dimension metadata visibility across the stored corpus",
      ]}
      caveat="Existing indexed chunks and metadata survive failed re-indexing attempts thanks to atomic backend replacement."
    />
  );
}
