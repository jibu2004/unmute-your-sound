import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Mail, Shield, ArrowRight, RotateCw, CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/Logo";

type Search = { email?: string };

export const Route = createFileRoute("/verify")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    email: typeof s.email === "string" ? s.email : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Verify your email — UNMUTE" },
      { name: "description", content: "Confirm your email with a 6-digit code." },
    ],
  }),
  component: Verify,
});

function Verify() {
  const navigate = useNavigate();
  const { email } = Route.useSearch();
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [resendIn, setResendIn] = useState(30);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  // Demo: pre-generate a code and reveal as a hint (simulated email).
  const demoCode = useRef(generateCode());

  useEffect(() => {
    refs.current[0]?.focus();
  }, []);
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setInterval(() => setResendIn((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, [resendIn]);

  function setAt(i: number, v: string) {
    const clean = v.replace(/\D/g, "").slice(0, 1);
    setError(null);
    setDigits((d) => {
      const next = [...d];
      next[i] = clean;
      return next;
    });
    if (clean && i < 5) refs.current[i + 1]?.focus();
  }

  function onPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    e.preventDefault();
    const next = Array(6).fill("");
    for (let i = 0; i < text.length; i++) next[i] = text[i];
    setDigits(next);
    refs.current[Math.min(text.length, 5)]?.focus();
  }

  function onKey(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
  }

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const code = digits.join("");
    if (code.length < 6) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    if (code !== demoCode.current) {
      setError("That code didn't match. Try the demo code shown below.");
      return;
    }
    setSuccess(true);
    setTimeout(() => navigate({ to: "/onboarding" }), 700);
  }

  function resend() {
    demoCode.current = generateCode();
    setResendIn(30);
    setDigits(Array(6).fill(""));
    refs.current[0]?.focus();
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-6">
        <Logo />
        <Link to="/signup" className="text-sm text-muted-foreground hover:text-foreground">
          Back
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-md anim-fade-up">
          <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-insight/10 ring-1 ring-insight/30">
            <Shield className="h-5 w-5 text-insight" />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Verify your email</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We sent a 6-digit code to{" "}
            <span className="text-foreground/90">{email || "your inbox"}</span>. Enter it below to continue.
          </p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <div className="flex justify-between gap-2">
              {digits.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  inputMode="numeric"
                  maxLength={1}
                  value={d}
                  onChange={(e) => setAt(i, e.target.value)}
                  onKeyDown={(e) => onKey(i, e)}
                  onPaste={onPaste}
                  className={`h-14 w-12 rounded-xl border bg-card text-center font-mono text-xl outline-none transition focus:ring-2 focus:ring-primary/40 ${
                    success
                      ? "border-primary text-primary"
                      : error
                        ? "border-destructive"
                        : "border-border"
                  }`}
                />
              ))}
            </div>

            {error && <div className="text-sm text-destructive">{error}</div>}
            {success && (
              <div className="flex items-center gap-2 text-sm text-primary">
                <CheckCircle2 className="h-4 w-4" /> Verified — taking you in…
              </div>
            )}

            <button
              type="submit"
              disabled={success}
              className="group inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:opacity-50"
            >
              Verify & continue
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between text-xs text-muted-foreground">
            <button
              onClick={resend}
              disabled={resendIn > 0}
              className="inline-flex items-center gap-1.5 hover:text-foreground disabled:opacity-50"
            >
              <RotateCw className="h-3.5 w-3.5" />
              {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
            </button>
            <span className="inline-flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5" /> Check your spam folder
            </span>
          </div>

          {/* Demo helper — production would remove this */}
          <div className="mt-8 rounded-xl border border-insight/25 bg-insight/5 p-3 text-xs text-muted-foreground">
            <div className="text-insight">Demo mode</div>
            <div className="mt-1">
              For this preview, your code is{" "}
              <span className="font-mono text-foreground">{demoCode.current}</span>.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function generateCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}
