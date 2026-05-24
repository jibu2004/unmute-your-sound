import { Link, useLocation } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { History, Home, Upload, Zap } from "lucide-react";

export function AppHeader() {
  const { pathname } = useLocation();
  const items = [
    { to: "/home", label: "Home", icon: Home },
    { to: "/upload", label: "Upload", icon: Upload },
    { to: "/hook", label: "Hook", icon: Zap },
    { to: "/history", label: "History", icon: History },
  ] as const;

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/70 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
        <Logo />
        <nav className="flex items-center gap-1">
          {items.map((it) => {
            const active = pathname === it.to || pathname.startsWith(it.to + "/");
            const Icon = it.icon;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors ${
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="hidden sm:inline">{it.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
