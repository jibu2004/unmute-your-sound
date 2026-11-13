import { Link } from "@tanstack/react-router";
import { UnmuteLockup } from "@/components/brand/UnmuteLockup";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" aria-label="UNMUTE home" className={`flex items-center ${className}`}>
      <UnmuteLockup height={44} />
    </Link>
  );
}
