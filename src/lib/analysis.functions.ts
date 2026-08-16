import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FullAnalysis } from "./analyze.functions";
import type { AudioMetrics } from "./analysis.server";
import type { Json } from "@/integrations/supabase/types";

const MAX_AI_AUDIO_BYTES = 20 * 1024 * 1024;

export type StoredAnalysis = {
  jobId: string;
  trackId: string;
  trackTitle: string;
  artistName: string | null;
  genre: string | null;
  audioAnalyzed: boolean;
  durationSeconds: number | null;
  result: FullAnalysis;
  audio: AudioMetrics | null;
};

export const runAnalysisJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ jobId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("AI is not configured for this project.");

    const { data: job, error: jobError } = await supabase
      .from("analysis_jobs")
      .select("id, track_id, user_id, status")
      .eq("id", data.jobId)
      .maybeSingle();
    if (jobError) throw new Error(jobError.message);
    if (!job || job.user_id !== userId) throw new Error("Analysis job not found.");

    const { data: track, error: trackError } = await supabase
      .from("tracks")
      .select("*")
      .eq("id", job.track_id)
      .maybeSingle();
    if (trackError) throw new Error(trackError.message);
    if (!track || !track.storage_path) throw new Error("Track audio is not ready yet.");

    const stage = async (
      status: string,
      progress: number,
      current_stage: number,
      current_stage_name: string,
    ) => {
      await supabase
        .from("analysis_jobs")
        .update({ status, progress, current_stage, current_stage_name })
        .eq("id", job.id);
    };

    try {
      await supabase
        .from("analysis_jobs")
        .update({
          status: "preprocessing",
          progress: 8,
          current_stage: 2,
          current_stage_name: "Preprocessing",
          error_message: null,
          started_at: new Date().toISOString(),
        })
        .eq("id", job.id);

      const { data: fileBlob, error: dlError } = await supabase.storage
        .from("tracks")
        .download(track.storage_path);
      if (dlError || !fileBlob) throw new Error(dlError?.message || "Could not read the uploaded audio.");

      const buffer = await fileBlob.arrayBuffer();
      const { listenToAudio, interpretTrack } = await import("./analysis.server");

      const trackContext = {
        title: track.title,
        artistName: track.artist_name,
        genre: track.genre,
        targetAudience: track.target_audience,
        targetPlatforms: track.target_platforms,
        releaseGoal: track.release_goal,
        referenceTracks: track.reference_tracks,
        lyrics: track.lyrics,
        artistIntention: track.artist_intention,
        durationSeconds: track.duration_seconds,
      };

      await stage("listening", 28, 3, "Listening");

      let audio: AudioMetrics | null = null;
      if (buffer.byteLength <= MAX_AI_AUDIO_BYTES) {
        try {
          audio = await listenToAudio(
            apiKey,
            { buffer, mimeType: track.mime_type, filename: track.original_filename },
            trackContext,
          );
        } catch (err) {
          console.error("Audio listening pass failed, falling back to metadata analysis", err);
        }
      }

      await stage("interpreting", 62, 4, "Interpreting");
      const result = await interpretTrack(apiKey, trackContext, audio);

      await stage("strategizing", 85, 5, "Strategy");

      const { error: upsertError } = await supabase.from("analysis_results").upsert(
        {
          job_id: job.id,
          track_id: track.id,
          user_id: userId,
          result: result as unknown as Json,
          audio: (audio ?? null) as unknown as Json,
          model: "google/gemini-3-flash-preview",
          audio_analyzed: Boolean(audio),
        },
        { onConflict: "job_id" },
      );
      if (upsertError) throw new Error(upsertError.message);

      await supabase
        .from("analysis_jobs")
        .update({
          status: "completed",
          progress: 100,
          current_stage: 6,
          current_stage_name: "Complete",
          completed_at: new Date().toISOString(),
        })
        .eq("id", job.id);

      await supabase.from("tracks").update({ status: "analyzed" }).eq("id", track.id);

      return { ok: true, audioAnalyzed: Boolean(audio) };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Analysis failed.";
      await supabase
        .from("analysis_jobs")
        .update({ status: "failed", error_message: message })
        .eq("id", job.id);
      throw new Error(message);
    }
  });

export const getAnalysisResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ jobId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<StoredAnalysis> => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("analysis_results")
      .select("job_id, track_id, result, audio, audio_analyzed, tracks(title, artist_name, genre, duration_seconds)")
      .eq("job_id", data.jobId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("No analysis found for this job yet.");

    const track = (row as unknown as { tracks: { title: string; artist_name: string | null; genre: string | null; duration_seconds: number | null } | null }).tracks;

    return {
      jobId: row.job_id,
      trackId: row.track_id,
      trackTitle: track?.title ?? "Untitled track",
      artistName: track?.artist_name ?? null,
      genre: track?.genre ?? null,
      durationSeconds: track?.duration_seconds ?? null,
      audioAnalyzed: row.audio_analyzed,
      result: row.result as unknown as FullAnalysis,
      audio: (row.audio ?? null) as unknown as AudioMetrics | null,
    };
  });

export const getLatestAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ jobId: string } | null> => {
    const { data, error } = await context.supabase
      .from("analysis_results")
      .select("job_id")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? { jobId: data.job_id } : null;
  });

export const getTrackAudioUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ trackId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<{ url: string | null }> => {
    const { supabase, userId } = context;
    const { data: track, error } = await supabase
      .from("tracks")
      .select("id, user_id, storage_path")
      .eq("id", data.trackId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!track || track.user_id !== userId || !track.storage_path) return { url: null };
    const { data: signed, error: signError } = await supabase.storage
      .from("tracks")
      .createSignedUrl(track.storage_path, 60 * 60);
    if (signError) throw new Error(signError.message);
    return { url: signed?.signedUrl ?? null };
  });
