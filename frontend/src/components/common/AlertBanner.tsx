import { AlertTriangle, Info, ShieldAlert, XCircle } from "lucide-react";
import type { ReactNode } from "react";

type AlertVariant = "info" | "warning" | "error" | "caveat";

interface AlertBannerProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
}

const VARIANT_STYLES: Record<AlertVariant, { box: string; icon: typeof Info; iconColor: string }> = {
  info: {
    box: "bg-indigo-soft/70 border-indigo-200 text-ink-secondary",
    icon: Info,
    iconColor: "text-indigo-brand",
  },
  caveat: {
    box: "bg-surface-subtle border-border-strong text-ink-secondary",
    icon: ShieldAlert,
    iconColor: "text-teal-verified",
  },
  warning: {
    box: "bg-partial-bg border-partial-border text-partial-text",
    icon: AlertTriangle,
    iconColor: "text-partial-text",
  },
  error: {
    box: "bg-conflict-bg border-conflict-border text-conflict-text",
    icon: XCircle,
    iconColor: "text-conflict-text",
  },
};

export function AlertBanner({
  variant = "info",
  title,
  children,
  className = "",
}: AlertBannerProps) {
  const style = VARIANT_STYLES[variant];
  const Icon = style.icon;

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={`flex gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed ${style.box} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold text-ink">{title}</p>}
        <div className={title ? "mt-0.5" : ""}>{children}</div>
      </div>
    </div>
  );
}
