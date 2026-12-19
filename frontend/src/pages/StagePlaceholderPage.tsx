import { ArrowLeft, CheckCircle2, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { AlertBanner } from "../components/common/AlertBanner";

interface StagePlaceholderPageProps {
  icon: LucideIcon;
  stageLabel: string;
  title: string;
  description: string;
  endpoint: string;
  plannedFeatures: string[];
  caveat?: string;
}

export function StagePlaceholderPage({
  icon: Icon,
  stageLabel,
  title,
  description,
  endpoint,
  plannedFeatures,
  caveat,
}: StagePlaceholderPageProps) {
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-soft text-indigo-brand">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-indigo-200 bg-indigo-soft px-2.5 py-0.5 text-[11px] font-semibold text-indigo-brand">
                  {stageLabel}
                </span>
                <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 font-mono text-[11px] text-ink-muted">
                  {endpoint}
                </span>
              </div>
              <h2 className="mt-2 font-serif text-xl font-bold text-ink">{title}</h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-secondary">
                {description}
              </p>
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-indigo-brand/50 hover:text-indigo-brand"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Dashboard
          </Link>
        </div>

        <div className="mt-6 border-t border-border pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Planned Capabilities for This Route
          </h3>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {plannedFeatures.map((feature) => (
              <li
                key={feature}
                className="flex items-start gap-2 rounded-lg border border-border bg-paper/70 px-3 py-2 text-xs leading-relaxed text-ink-secondary"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-verified"
                  aria-hidden="true"
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {caveat && (
        <AlertBanner variant="caveat" title="Methodology note">
          {caveat}
        </AlertBanner>
      )}
    </div>
  );
}
