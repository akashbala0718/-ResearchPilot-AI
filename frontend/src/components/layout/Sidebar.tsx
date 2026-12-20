import { useEffect, useRef } from "react";
import { Compass, X } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useSession } from "../../context/SessionContext";
import { useFocusTrap } from "../../utils/useFocusTrap";
import { ResearchModeToggle } from "../common/ResearchModeToggle";
import { NAV_GROUPS, NAV_ITEMS } from "./navItems";

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const SIMPLE_STATUS: Record<string, { dot: string; label: string }> = {
  online: { dot: "bg-supported-text", label: "Ready" },
  offline: { dot: "bg-conflict-text", label: "Service unavailable" },
  checking: { dot: "bg-partial-text animate-pulse", label: "Checking status" },
};

const ADVANCED_STATUS: Record<string, { dot: string; label: string }> = {
  online: { dot: "bg-supported-text", label: "Backend online" },
  offline: { dot: "bg-conflict-text", label: "Backend offline" },
  checking: { dot: "bg-partial-text animate-pulse", label: "Checking backend" },
};

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { backendStatus, corpus, corpusLoading, isAdvancedMode } = useSession();
  const statusMap = isAdvancedMode ? ADVANCED_STATUS : SIMPLE_STATUS;
  const statusInfo = statusMap[backendStatus] ?? statusMap.checking;

  return (
    <div className="flex h-full flex-col border-r border-border bg-surface">
      {/* Brand header */}
      <div className="border-b border-border px-5 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-brand text-white shadow-sm">
            <Compass className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="font-serif text-base font-bold leading-tight tracking-tight text-ink">
              ResearchPilot
            </p>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {isAdvancedMode ? "Evidence Workbench" : "Research Companion"}
            </p>
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-muted">
          Investigate Research. Verify Evidence. Discover Insights.
        </p>
      </div>

      {/* Goal-based navigation */}
      <nav aria-label="Main navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((item) => item.group === group);
          return (
            <div key={group}>
              {group !== "Home" && (
                <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-ink-muted">
                  {group}
                </p>
              )}
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === "/"}
                        onClick={onNavigate}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none ${
                            isActive
                              ? "bg-indigo-soft text-indigo-brand"
                              : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                isActive ? "text-indigo-brand" : "text-ink-muted"
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Mode toggle & quiet status panel */}
      <div className="space-y-3.5 border-t border-border bg-paper/70 px-4 py-3.5 text-xs">
        <ResearchModeToggle />

        <div className="border-t border-border/80 pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-medium text-ink-secondary">
              <span className={`h-2 w-2 rounded-full ${statusInfo.dot}`} aria-hidden="true" />
              {statusInfo.label}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-ink-muted">Papers</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-ink">
                {corpusLoading && !corpus ? "—" : (corpus?.total_papers ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                {isAdvancedMode ? "Chunks" : "Passages"}
              </p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-ink">
                {corpusLoading && !corpus ? "—" : (corpus?.total_chunks ?? 0)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const mobileDrawerRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const shouldRestoreFocusRef = useRef(true);

  useEffect(() => {
    if (mobileOpen) {
      shouldRestoreFocusRef.current = true;
    }
  }, [mobileOpen]);

  useFocusTrap({
    active: mobileOpen,
    containerRef: mobileDrawerRef,
    onEscape: onCloseMobile,
    initialFocusRef: closeButtonRef,
    restoreFocusRef: shouldRestoreFocusRef,
  });

  const handleMobileNavigate = () => {
    shouldRestoreFocusRef.current = false;
    onCloseMobile();
    window.setTimeout(() => {
      const target = document.getElementById("main-content");
      if (target) {
        target.focus();
      }
    }, 0);
  };

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        <SidebarContent />
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-ink/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            ref={mobileDrawerRef}
            tabIndex={-1}
            className="relative flex w-72 max-w-[85vw] flex-col shadow-xl focus:outline-none"
          >
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3.5 z-10 rounded-lg border border-border bg-surface p-1 text-ink-muted transition hover:bg-surface-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <SidebarContent onNavigate={handleMobileNavigate} />
          </aside>
        </div>
      )}
    </>
  );
}
