import { Link } from "@tanstack/react-router";
import { Music2 } from "lucide-react";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" className={`flex items-center gap-2 ${className}`}>
      <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/30">
        <Music2 className="h-4 w-4 text-primary" />
      </div>
      <span className="font-semibold tracking-tight">UNMUTE</span>
    </Link>
  );
}
