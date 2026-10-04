import { supabase } from "@/integrations/supabase/client";

/**
 * Detects server-function failures caused by a lost/expired browser session
 * (no bearer token attached, expired JWT, RLS returning nothing because the
 * identity is gone). These should never strand the producer on a broken page —
 * the app signs out and routes back to sign-in instead.
 */
export function sessionLost(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /unauthorized|no authorization header|jwt|invalid api key|auth session|401/i.test(msg);
}

export function trackMissing(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /(track|job|analysis) not found/i.test(msg);
}

/** Signs the stale identity out locally and returns the producer to sign-in. */
export async function recoverSession(navigate: (opts: { to: "/auth" }) => void): Promise<void> {
  await supabase.auth.signOut().catch(() => undefined);
  navigate({ to: "/auth" });
}
