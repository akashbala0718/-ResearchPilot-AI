import { BookOpen, Library } from "lucide-react";
import { Link } from "react-router-dom";

interface EmptyLibraryNoticeProps {
  message?: string;
}

export function EmptyLibraryNotice({
  message = "Your research library is currently empty. Add at least one free PDF first so ResearchPilot has papers to read and cite.",
}: EmptyLibraryNoticeProps) {
  return (
    <div
      role="status"
      className="flex flex-col justify-between gap-3 rounded-xl border border-partial-border bg-partial-bg px-4 py-3.5 text-sm text-partial-text sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-2.5">
        <Library className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="leading-relaxed">{message}</p>
      </div>
      <Link
        to="/discover"
        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-partial-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-partial-text transition hover:bg-white focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
      >
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        Find Research Papers
      </Link>
    </div>
  );
}
