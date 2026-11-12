import { Link } from "@tanstack/react-router";
import { UnmuteGlyph } from "@/components/brand/UnmuteLogo";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" aria-label="UNMUTE home" className={`flex items-center ${className}`}>
      <UnmuteGlyph height={34} />
    </Link>
  );
}
