import { Menu, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useSession } from "../../context/SessionContext";
import { NAV_ITEMS } from "./navItems";

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

export function TopBar({ onOpenMobileMenu }: TopBarProps) {
  const { pathname } = useLocation();
  const { corpus, refreshHealth, refreshCorpus } = useSession();
  const [refreshing, setRefreshing] = useState(false);

  const currentItem =
    NAV_ITEMS.find((item) => (item.to === "/" ? pathname === "/" : pathname.startsWith(item.to))) ??
    NAV_ITEMS[0];

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshHealth(), refreshCorpus()]);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-border bg-paper/90 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg border border-border bg-surface p-2 text-ink-secondary transition hover:bg-surface-subtle hover:text-ink lg:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="min-w-0">
          <h1 className="truncate font-serif text-lg font-semibold leading-tight text-ink">
            {currentItem.pageTitle}
          </h1>
          <p className="hidden truncate text-xs text-ink-muted sm:block">{currentItem.subtitle}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {corpus?.llm_model && (
          <span
            className="hidden rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-ink-secondary md:inline-flex"
            title="Active LLM model reported by backend"
          >
            LLM: {corpus.llm_model}
          </span>
        )}
        {corpus?.embedding_model && (
          <span
            className="hidden rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-ink-secondary xl:inline-flex"
            title="Active embedding model stored in corpus"
          >
            Emb: {corpus.embedding_model}
            {corpus.embedding_dim ? ` (${corpus.embedding_dim}d)` : ""}
          </span>
        )}

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          title="Refresh backend status and indexed corpus summary"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-border-strong hover:text-ink disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-indigo-brand" : ""}`}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>
    </header>
  );
}
