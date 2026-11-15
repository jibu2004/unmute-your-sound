import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Mail, ArrowRight, AlertCircle, CheckCircle2, RotateCw, Shield } from "lucide-react";
import { Logo } from "@/components/Logo";
import { StudioConnecting } from "@/components/StudioConnecting";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — UNMUTE" },
      { name: "description", content: "Sign in with Google or a one-time email code to analyze your tracks." },
      { property: "og:title", content: "Sign in — UNMUTE" },
      { property: "og:description", content: "Sign in with Google or a one-time email code to analyze your tracks." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [hydrating, setHydrating] = useState(true);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession()
      .then(({ data }) => {
        if (!active) return;
        if (data.session) navigate({ to: "/sign-in-complete", replace: true });
        else setHydrating(false);
      })
      .catch(() => { if (active) setHydrating(false); }); // stale/missing session: just show the form
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setInterval(() => setResendIn((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, [resendIn]);

  async function google() {
    setError(null);
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: `${window.location.origin}/sign-in-complete`,
      });
      if (result.error) throw result.error;
      if (result.redirected) return;
      navigate({ to: "/sign-in-complete", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/sign-in-complete` },
      });
      if (error) throw error;
      setStep("code");
      setDigits(Array(6).fill(""));
      setResendIn(45);
      setNotice(`We sent a 6-digit code to ${email.trim()}.`);
      setTimeout(() => refs.current[0]?.focus(), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(code: string) {
    setError(null);
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "email" });
      if (error) throw error;
      navigate({ to: "/sign-in-complete", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code didn't work.");
    } finally {
      setBusy(false);
    }
  }

  function setAt(i: number, v: string) {
    const clean = v.replace(/\D/g, "").slice(0, 1);
    setError(null);
    const next = [...digits];
    next[i] = clean;
    setDigits(next);
    if (clean && i < 5) refs.current[i + 1]?.focus();
    if (next.every((d) => d)) void verify(next.join(""));
  }

  function onPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    e.preventDefault();
    const next = Array(6).fill("");
    for (let i = 0; i < text.length; i++) next[i] = text[i]!;
    setDigits(next);
    if (text.length === 6) void verify(text);
    else refs.current[text.length]?.focus();
  }

  if (hydrating) return <StudioConnecting />;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-6">
        <Logo />
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
          Back
        </Link>
      </header>

      <main id="main" tabIndex={-1} className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm anim-fade-up">
          {step === "email" ? (
            <>
              <h1 className="text-3xl font-semibold tracking-tight">Welcome to UNMUTE</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Your tracks, your intelligence layer. No passwords — we email you a one-time code.
              </p>

              <button
                onClick={() => void google()}
                disabled={busy}
                className="mt-8 flex w-full items-center justify-center gap-2 rounded-md border border-border bg-card py-2.5 text-sm transition hover:bg-accent disabled:opacity-60"
              >
                <GoogleIcon /> Continue with Google
              </button>

              <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                OR
                <span className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={sendCode} className="space-y-3">
                <label className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2.5 focus-within:ring-2 focus-within:ring-primary/40">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  <input
                    required
                    type="email"
                    placeholder="you@studio.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="group inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:opacity-60"
                >
                  {busy ? "Sending…" : "Email me a code"}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-insight/10 ring-1 ring-insight/30">
                <Shield className="h-5 w-5 text-insight" />
              </div>
              <h1 className="text-3xl font-semibold tracking-tight">Enter your code</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                We emailed a 6-digit code to <span className="text-foreground/90">{email}</span>.
              </p>

              <div className="mt-8 flex justify-between gap-2">
                {digits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      refs.current[i] = el;
                    }}
                    inputMode="numeric"
                    maxLength={1}
                    value={d}
                    disabled={busy}
                    onChange={(e) => setAt(i, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
                    }}
                    onPaste={onPaste}
                    className={`h-14 w-12 rounded-xl border bg-card text-center font-mono text-xl outline-none transition focus:ring-2 focus:ring-primary/40 ${
                      error ? "border-destructive" : "border-border"
                    }`}
                  />
                ))}
              </div>

              <div className="mt-6 flex items-center justify-between text-xs text-muted-foreground">
                <button
                  onClick={() => void sendCode()}
                  disabled={resendIn > 0 || busy}
                  className="inline-flex items-center gap-1.5 hover:text-foreground disabled:opacity-50"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                </button>
                <button className="hover:text-foreground" onClick={() => setStep("email")}>
                  Use another email
                </button>
              </div>
            </>
          )}

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {notice && !error && (
            <div className="mt-4 flex items-start gap-2 rounded-md border border-primary/40 bg-primary/10 p-3 text-sm text-primary">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <p className="mt-6 text-center text-xs text-muted-foreground">
            By continuing you agree to our Terms & Privacy Policy.
          </p>
        </div>
      </main>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4">
      <path
        fill="#EA4335"
        d="M12 11v3.2h5.4c-.2 1.4-1.7 4-5.4 4-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.7 14.6 2.8 12 2.8 6.9 2.8 2.8 6.9 2.8 12s4.1 9.2 9.2 9.2c5.3 0 8.8-3.7 8.8-8.9 0-.6-.1-1-.2-1.3H12z"
      />
    </svg>
  );
}
