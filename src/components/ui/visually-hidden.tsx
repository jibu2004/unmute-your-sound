import type { ReactNode } from "react";
export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="sr-only-a11y">{children}</span>;
}
