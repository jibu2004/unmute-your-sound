import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type StatusPillProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "cyan" | "amber";
  appearance?: "outlined" | "inline";
};

export function StatusPill({ tone = "neutral", appearance = "outlined", className, ...props }: StatusPillProps) {
  return (
    <span
      className={cn(
        "font-mono text-[10px]",
        appearance === "outlined" && "rounded-sm border border-surface-border px-2 py-1",
        tone === "neutral" && "text-text-muted-steel",
        tone === "cyan" && "text-accent-cyan",
        tone === "amber" && "text-accent-amber",
        className,
      )}
      {...props}
    />
  );
}