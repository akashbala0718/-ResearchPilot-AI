import {
  BookOpen,
  Compass,
  Database,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  Lightbulb,
  MessageSquareQuote,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  pageTitle: string;
  subtitle: string;
  icon: LucideIcon;
  group: "Overview" | "Corpus" | "Evidence Analysis" | "Synthesis";
}

export const NAV_ITEMS: NavItem[] = [
  {
    to: "/",
    label: "Dashboard",
    pageTitle: "Research Workspace",
    subtitle: "System readiness, indexed corpus summary, and local investigation history",
    icon: LayoutDashboard,
    group: "Overview",
  },
  {
    to: "/discover",
    label: "Discover Papers",
    pageTitle: "Academic Paper Discovery",
    subtitle: "Search OpenAlex metadata and select open-access papers for indexing",
    icon: BookOpen,
    group: "Corpus",
  },
  {
    to: "/corpus",
    label: "Corpus Manager",
    pageTitle: "Research Corpus",
    subtitle: "Inspect, ingest, re-index, and remove papers stored in the vector index",
    icon: Database,
    group: "Corpus",
  },
  {
    to: "/ask",
    label: "RAG Assistant",
    pageTitle: "Evidence-Grounded Q&A",
    subtitle: "Ask questions over indexed passages with verified citation provenance",
    icon: MessageSquareQuote,
    group: "Evidence Analysis",
  },
  {
    to: "/verify",
    label: "Verify Claims",
    pageTitle: "Claim Verification",
    subtitle: "Audit atomic claims against retrieved passages and study contexts",
    icon: ShieldCheck,
    group: "Evidence Analysis",
  },
  {
    to: "/contradictions",
    label: "Contradictions",
    pageTitle: "Cross-Paper Contradictions",
    subtitle: "Compare findings across distinct papers and check experimental comparability",
    icon: GitCompareArrows,
    group: "Evidence Analysis",
  },
  {
    to: "/gaps",
    label: "Research Gaps",
    pageTitle: "Research Gap Identification",
    subtitle: "Review author-stated limitations and corpus-scoped candidate research gaps",
    icon: Lightbulb,
    group: "Evidence Analysis",
  },
  {
    to: "/investigate",
    label: "Investigate",
    pageTitle: "Autonomous Investigation",
    subtitle: "Run the 8-stage investigation, verification, and synthesis workflow",
    icon: Compass,
    group: "Synthesis",
  },
  {
    to: "/report",
    label: "Report",
    pageTitle: "Structured Research Report",
    subtitle: "Inspect traceable investigation findings with Markdown, JSON, and print export",
    icon: FileText,
    group: "Synthesis",
  },
];

export const NAV_GROUPS: Array<NavItem["group"]> = [
  "Overview",
  "Corpus",
  "Evidence Analysis",
  "Synthesis",
];
