import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

type FindingRevealProps = {
  category: string;
  takeaway: string;
  explanation: string;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
};

export function FindingReveal({ category, takeaway, explanation, expanded, onExpandedChange }: FindingRevealProps) {
  return (
    <div className="border-l-2 border-accent-amber pl-5">
      <div className="font-mono text-[10px] uppercase text-accent-amber">{category}</div>
      <p className="mt-2 text-lg font-medium leading-relaxed text-text-lcd">{takeaway}</p>
      <Button type="button" variant="ghost" aria-expanded={expanded} onClick={() => onExpandedChange(!expanded)} className="mt-3 -ml-3 text-xs text-text-muted-steel hover:bg-surface-panel hover:text-text-lcd">
        Why this? <ChevronDown className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
      </Button>
      {expanded && <p className="max-w-2xl border-t border-surface-border pt-4 text-sm leading-relaxed text-text-muted-steel">{explanation}</p>}
    </div>
  );
}