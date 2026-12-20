import {
  BookOpen,
  Compass,
  FileText,
  GitCompareArrows,
  Home,
  Library,
  Lightbulb,
  MessageSquareQuote,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

export type NavGroup =
  | "Home"
  | "Explore a Topic"
  | "Understand Research"
  | "Check Research"
  | "Discover New Ideas";

export interface NavItem {
  to: string;
  label: string;
  pageTitle: string;
  subtitle: string;
  icon: LucideIcon;
  group: NavGroup;
}

export const NAV_ITEMS: NavItem[] = [
  {
    to: "/",
    label: "Home",
    pageTitle: "ResearchPilot",
    subtitle: "Your starting point for finding, understanding, and checking research papers",
    icon: Home,
    group: "Home",
  },
  {
    to: "/investigate",
    label: "Research a Topic",
    pageTitle: "Research a Topic",
    subtitle: "Explore a topic from finding papers to checked findings and a summary report",
    icon: Compass,
    group: "Explore a Topic",
  },
  {
    to: "/discover",
    label: "Find Research Papers",
    pageTitle: "Find Research Papers",
    subtitle: "Search published studies and add open-access papers to your library",
    icon: BookOpen,
    group: "Explore a Topic",
  },
  {
    to: "/corpus",
    label: "My Research Library",
    pageTitle: "My Research Library",
    subtitle: "Manage the papers and evidence passages saved in your library",
    icon: Library,
    group: "Explore a Topic",
  },
  {
    to: "/ask",
    label: "Ask Questions About Papers",
    pageTitle: "Ask Questions About Papers",
    subtitle: "Get answers backed by quotes and page references from your library",
    icon: MessageSquareQuote,
    group: "Understand Research",
  },
  {
    to: "/verify",
    label: "Check a Claim",
    pageTitle: "Check a Claim",
    subtitle: "See whether papers in your library support, complicate, or disagree with a statement",
    icon: ShieldCheck,
    group: "Check Research",
  },
  {
    to: "/contradictions",
    label: "Compare Research Findings",
    pageTitle: "Compare Research Findings",
    subtitle: "Spot where studies agree, disagree, or test different conditions",
    icon: GitCompareArrows,
    group: "Check Research",
  },
  {
    to: "/gaps",
    label: "Find Unanswered Questions",
    pageTitle: "Find Unanswered Questions",
    subtitle: "Explore stated limitations and possible gaps within your saved papers",
    icon: Lightbulb,
    group: "Discover New Ideas",
  },
  {
    to: "/report",
    label: "Saved Reports",
    pageTitle: "Saved Reports",
    subtitle: "Review, print, or save summaries from your past topic investigations",
    icon: FileText,
    group: "Discover New Ideas",
  },
];

export const NAV_GROUPS: NavGroup[] = [
  "Home",
  "Explore a Topic",
  "Understand Research",
  "Check Research",
  "Discover New Ideas",
];
