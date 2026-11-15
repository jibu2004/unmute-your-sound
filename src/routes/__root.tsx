import { lazy, useEffect, useState } from "react";
import { UnmuteSplash } from "@/components/brand/UnmuteLogo";
import { Outlet, Link, createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { Toaster } from "sonner";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error }: { error: unknown }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-5xl font-bold text-foreground">Signal lost</h1>
        <p className="mt-4 text-sm text-muted-foreground">
          Something interrupted this page. Your recordings and reports are safe — try again from the start.
        </p>
        <p className="mt-2 font-mono text-xs text-muted-foreground/70">
          {error instanceof Error ? error.message : String(error)}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "UNMUTE — Music Intelligence Guidance System" },
      { name: "description", content: "AI-powered music intelligence for independent producers." },
      { name: "author", content: "UNMUTE" },
      { property: "og:title", content: "UNMUTE — Music Intelligence Guidance System" },
      { property: "og:description", content: "AI-powered music intelligence for independent producers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@Lovable" },
      { name: "twitter:title", content: "UNMUTE — Music Intelligence Guidance System" },
      { name: "twitter:description", content: "AI-powered music intelligence for independent producers." },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Orbitron:wght@700;900&family=Space+Grotesk:wght@600;700&family=Spline+Sans+Mono:wght@500;600&display=swap" },
      { rel: "preconnect", href: "https://api.fontshare.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700&display=swap" },
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  errorComponent: lazy(() => Promise.resolve({ default: ErrorComponent })),
  notFoundComponent: lazy(() => Promise.resolve({ default: NotFoundComponent })),
});

const clarityScript = `(function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "yzlyqdnpad");`;

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: clarityScript }} />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to main content</a>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  // null = not yet known (SSR / pre-hydration): keep a plain cover so the app doesn't flash before the splash
  const [booted, setBooted] = useState<boolean | null>(null);
  useEffect(() => {
    setBooted(sessionStorage.getItem("unmute-booted") === "1");
    if (localStorage.getItem("unmute-reduce-motion") === "1") document.documentElement.classList.add("reduce-motion");
  }, []);
  return (
    <>
      <Outlet />
      {booted === null && <div aria-hidden style={{ position: "fixed", inset: 0, zIndex: 9999, background: "#0B0D11" }} />}
      {booted === false && (
        <UnmuteSplash
          onDone={() => {
            sessionStorage.setItem("unmute-booted", "1");
            setBooted(true);
          }}
        />
      )}
      <footer className="border-t border-border/60 px-6 py-4 text-center text-sm text-text-muted-steel">
        <Link to="/accessibility" className="underline hover:text-text-lcd">Accessibility</Link>
      </footer>
      <Toaster theme="dark" />
    </>
  );
}
