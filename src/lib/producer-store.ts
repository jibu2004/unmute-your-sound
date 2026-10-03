import { supabase } from "@/integrations/supabase/client";

/**
 * Producer edits (section tags, hook archetype/windows, primary hook).
 * Storage-like API: writes go to localStorage immediately and sync to the
 * track row (tracks.producer_edits) so they survive reloads and devices.
 * Keys follow `unmute:<kind>:<trackId>[:extra]`.
 */
const EVENT = "unmute:producer-edits";
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const hydrated = new Set<string>();

const trackOf = (key: string) => key.split(":")[2] ?? "local";
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
const ls = () => (typeof window === "undefined" ? null : window.localStorage);

function collect(trackId: string) {
  const out: Record<string, string> = {};
  const s = ls(); if (!s) return out;
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i)!;
    if (k.startsWith("unmute:") && trackOf(k) === trackId) out[k] = s.getItem(k)!;
  }
  return out;
}

function scheduleSync(trackId: string) {
  if (!isUuid(trackId)) return;
  clearTimeout(timers.get(trackId));
  timers.set(trackId, setTimeout(async () => {
    const { error } = await supabase.from("tracks").update({ producer_edits: collect(trackId) } as never).eq("id", trackId);
    if (error) console.warn("Could not save producer edits", error.message);
  }, 600));
}

export const producerStore = {
  getItem(key: string): string | null { return ls()?.getItem(key) ?? null; },
  setItem(key: string, value: string) { ls()?.setItem(key, value); scheduleSync(trackOf(key)); },
  removeItem(key: string) { ls()?.removeItem(key); scheduleSync(trackOf(key)); },
};

/** Pull saved edits from the backend into localStorage once per track. */
export async function hydrateProducerEdits(trackId: string | null): Promise<boolean> {
  if (!trackId || !isUuid(trackId) || hydrated.has(trackId) || typeof window === "undefined") return false;
  hydrated.add(trackId);
  const { data, error } = await supabase.from("tracks").select("producer_edits").eq("id", trackId).maybeSingle();
  const edits = (data as { producer_edits?: Record<string, string> } | null)?.producer_edits;
  if (error || !edits || typeof edits !== "object") return false;
  for (const [k, v] of Object.entries(edits)) if (typeof v === "string" && trackOf(k) === trackId) ls()?.setItem(k, v);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { trackId } }));
  window.dispatchEvent(new CustomEvent("unmute:primary-hook", { detail: { trackId } }));
  return true;
}

/** Re-run `fn` whenever saved edits for this track arrive from the backend. */
export function onProducerEdits(trackId: string | null, fn: () => void) {
  const h = (e: Event) => { if ((e as CustomEvent).detail?.trackId === trackId) fn(); };
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
