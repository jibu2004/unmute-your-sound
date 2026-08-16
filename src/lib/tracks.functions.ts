import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Resets a failed/stuck analysis job. Ownership is verified server-side; the
 * browser is never allowed to write progress, stage or completion state.
 */
export const retryAnalysisJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { jobId: string }) => {
    if (!data?.jobId || typeof data.jobId !== "string") throw new Error("jobId is required");
    return { jobId: data.jobId };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: job, error: jobError } = await supabase
      .from("analysis_jobs")
      .select("id, user_id, retry_count")
      .eq("id", data.jobId)
      .maybeSingle();

    if (jobError) throw new Error(jobError.message);
    if (!job || job.user_id !== userId) throw new Error("Job not found");

    const { error } = await supabase
      .from("analysis_jobs")
      .update({
        status: "queued",
        progress: 0,
        current_stage: 1,
        current_stage_name: "Intake",
        error_message: null,
        started_at: null,
        completed_at: null,
        retry_count: (job.retry_count ?? 0) + 1,
      })
      .eq("id", job.id)
      .eq("user_id", userId);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Deletes a track: verifies ownership, removes the private storage object,
 * then deletes the row (the analysis job goes away via ON DELETE CASCADE).
 */
export const deleteTrack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { trackId: string }) => {
    if (!data?.trackId || typeof data.trackId !== "string") throw new Error("trackId is required");
    return { trackId: data.trackId };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: track, error: trackError } = await supabase
      .from("tracks")
      .select("id, user_id, storage_path")
      .eq("id", data.trackId)
      .maybeSingle();

    if (trackError) throw new Error(trackError.message);
    if (!track || track.user_id !== userId) throw new Error("Track not found");

    if (track.storage_path) {
      const { error: storageError } = await supabase.storage
        .from("tracks")
        .remove([track.storage_path]);
      if (storageError) throw new Error(storageError.message);
    }

    const { error } = await supabase
      .from("tracks")
      .delete()
      .eq("id", track.id)
      .eq("user_id", userId);

    if (error) throw new Error(error.message);
    return { ok: true };
  });
