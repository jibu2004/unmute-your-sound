import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/ui/status-pill";

type DiagnosticCardProps = {
  label: string;
  status?: string;
  primary: ReactNode;
  secondary: ReactNode;
  primaryLabel: string;
  secondaryLabel: string;
  className?: string;
};

export function DiagnosticCard({ label, status, primary, secondary, primaryLabel, secondaryLabel, className }: DiagnosticCardProps) {
  return (
    <div className={cn("overflow-hidden rounded-md border border-surface-border bg-surface-panel", className)}>
      <div className="flex items-center justify-between border-b border-surface-border px-5 py-3 font-mono text-[10px] uppercase text-text-muted-steel">
        <span>{label}</span>
        {status && <StatusPill tone="cyan" appearance="inline">{status}</StatusPill>}
      </div>
      <div className="grid lg:grid-cols-[1.15fr_1fr]">
        <section className="border-b border-surface-border p-5 lg:border-b-0 lg:border-r lg:p-7" aria-label={primaryLabel}>{primary}</section>
        <section className="p-5 lg:p-7" aria-label={secondaryLabel}>{secondary}</section>
      </div>
    </div>
  );
}