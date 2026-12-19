import { MessageSquareQuote } from "lucide-react";
import { StagePlaceholderPage } from "./StagePlaceholderPage";

export function AskPage() {
  return (
    <StagePlaceholderPage
      icon={MessageSquareQuote}
      stageLabel="Stage 4"
      title="Evidence-Grounded RAG Assistant"
      description="Ask scholarly questions over indexed research passages and review structured answers paired with verified citations and inspectable evidence chunks."
      endpoint="POST /research/ask"
      plannedFeatures={[
        "Structured answer view (not a generic chat stream) with status and uncertainty notes",
        "Citation cards with Verified Quote / Unverified Quote badges",
        "Slide-over EvidenceDrawer inspecting full chunk text and retrieval signal",
        "One-click handoff to Claim Verification for deeper claim-level auditing",
      ]}
      caveat="Insufficient-evidence responses are shown directly rather than replaced with speculative answers. Filtered unverified citation/quote counts remain visible."
    />
  );
}
