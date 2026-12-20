import { useRef, type KeyboardEvent } from "react";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import { useSession, type ResearchMode } from "../../context/SessionContext";

interface ResearchModeToggleProps {
  className?: string;
}

const MODE_OPTIONS: Array<{
  value: ResearchMode;
  label: string;
  title: string;
  icon: typeof Sparkles;
}> = [
  {
    value: "simple",
    label: "Simple",
    title: "Plain-language interface for everyday research",
    icon: Sparkles,
  },
  {
    value: "advanced",
    label: "Advanced",
    title: "Show technical controls, IDs, scores, and model details",
    icon: SlidersHorizontal,
  },
];

export function ResearchModeToggle({ className = "" }: ResearchModeToggleProps) {
  const { researchMode, setResearchMode } = useSession();
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % MODE_OPTIONS.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + MODE_OPTIONS.length) % MODE_OPTIONS.length;
    }

    if (nextIndex === null) return;

    event.preventDefault();
    const nextOption = MODE_OPTIONS[nextIndex];
    setResearchMode(nextOption.value);
    buttonRefs.current[nextIndex]?.focus();
  };

  return (
    <div className={className}>
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
        Research Mode
      </p>
      <div
        role="radiogroup"
        aria-label="Research interface mode"
        className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface p-1"
      >
        {MODE_OPTIONS.map((option, index) => {
          const Icon = option.icon;
          const active = researchMode === option.value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              title={option.title}
              onClick={() => setResearchMode(option.value)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-indigo-brand/40 focus-visible:outline-none ${
                active
                  ? "bg-indigo-soft text-indigo-brand shadow-xs"
                  : "text-ink-muted hover:bg-surface-subtle hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-ink-muted">
        {researchMode === "simple"
          ? "Showing clear, everyday labels."
          : "Showing technical scores, IDs, and model details."}
      </p>
    </div>
  );
}
