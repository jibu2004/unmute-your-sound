import { supabase } from "@/integrations/supabase/client";

/** Resolve only after the identity is authenticated; never route into a protected page on an unverified session. */
export async function signedInDestination(): Promise<"/dashboard" | "/onboarding" | null> {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  if (user.user_metadata?.unmute_intro_completed === true) return "/dashboard";

  // Existing listeners with uploads predate the intro-completion flag.
  const { data: track, error: tracksError } = await supabase
    .from("tracks")
    .select("id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (tracksError) throw tracksError;
  return track ? "/dashboard" : "/onboarding";
}

export async function finishIntroduction() {
  const { data: { user }, error: identityError } = await supabase.auth.getUser();
  if (identityError || !user) throw identityError ?? new Error("Please sign in to continue.");
  const { error } = await supabase.auth.updateUser({
    data: { ...user.user_metadata, unmute_intro_completed: true },
  });
  if (error) throw error;
}
