import { useId, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

interface DisclosureSectionProps {
  title: string;
  description?: string;
  defaultOpen?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  panelClassName?: string;
}

export function DisclosureSection({
  title,
  description,
  defaultOpen = false,
  icon,
  children,
  className = "",
  panelClassName = "",
}: DisclosureSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  return (
    <div className={`rounded-xl border border-border bg-surface ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition hover:bg-surface-subtle/60 focus-visible:ring-2 focus-visible:ring-indigo-brand/30 focus-visible:outline-none"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          {icon && <span className="mt-0.5 shrink-0 text-ink-muted">{icon}</span>}
          <div className="min-w-0">
            <span className="block text-sm font-medium text-ink">{title}</span>
            {description && (
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                {description}
              </span>
            )}
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={contentId}
          className={`border-t border-border/80 px-4 py-3.5 text-sm ${panelClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

interface AdvancedPanelProps {
  title?: string;
  description?: string;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}

export function AdvancedPanel({
  title = "Advanced options & technical details",
  description = "Optional settings and internal evidence metadata.",
  defaultOpen = false,
  children,
  className = "",
}: AdvancedPanelProps) {
  return (
    <DisclosureSection
      title={title}
      description={description}
      defaultOpen={defaultOpen}
      icon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
      className={className}
    >
      {children}
    </DisclosureSection>
  );
}
