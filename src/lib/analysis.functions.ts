import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FullAnalysis } from "./analysis-types";
import { validateAudioMetrics, type AudioMetrics } from "./audio-metrics";
import type { Json } from "@/integrations/supabase/types";

export type StoredAnalysis = {
  jobId: string;
  trackId: string;
  trackTitle: string;
  artistName: string | null;
  genre: string | null;
  artistIntention: string | null;
  releaseGoal: string | null;
  lyrics: string | null;
  targetAudience: string | null;
  targetPlatforms: string[] | null;
  referenceTracks: string | null;
  audioAnalyzed: boolean;
  durationSeconds: number | null;
  result: FullAnalysis;
  audio: AudioMetrics | null;
};

export const runAnalysisJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ jobId: z.string().uuid(), metrics: z.unknown() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const apiKey = process.env["AI_API_KEY"];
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
    let audio: AudioMetrics;
    try {
      audio = validateAudioMetrics(data.metrics);
      if (track.duration_seconds && Math.abs(track.duration_seconds - audio.durationSeconds) > 3) throw new Error("Audio duration does not match the uploaded track.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid audio measurements.";
      await supabase.from("analysis_jobs")
        .update({ status: "failed", progress: 0, current_stage: 1, current_stage_name: "Analysis unavailable", error_message: message })
        .eq("id", job.id);
      return { ok: false, error: message };
    }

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

      const { interpretTrack } = await import("./analysis.server");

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

      await stage("listening", 28, 3, "Signal summary ready");

      await stage("interpreting", 62, 4, "Interpreting");
      const { report: result, model } = await interpretTrack(apiKey, trackContext, audio);

      await stage("strategizing", 85, 5, "Strategy");

      const { error: upsertError } = await supabase.from("analysis_results").upsert(
        {
          job_id: job.id,
          track_id: track.id,
          user_id: userId,
          result: result as unknown as Json,
          audio: (audio ?? null) as unknown as Json,
          model,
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
         .update({ status: "failed", progress: 0, current_stage: 1, current_stage_name: "Analysis unavailable", error_message: message })
        .eq("id", job.id);
      return { ok: false, error: message };
    }
  });

export const getAnalysisResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ jobId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<StoredAnalysis> => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("analysis_results")
      .select("job_id, track_id, result, audio, audio_analyzed, tracks(title, artist_name, genre, duration_seconds, artist_intention, release_goal, lyrics, target_audience, target_platforms, reference_tracks)")
      .eq("job_id", data.jobId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("No analysis found for this job yet.");

    const track = (row as unknown as { tracks: {
      title: string; artist_name: string | null; genre: string | null; duration_seconds: number | null;
      artist_intention: string | null; release_goal: string | null; lyrics: string | null;
      target_audience: string | null; target_platforms: string[] | null; reference_tracks: string | null;
    } | null }).tracks;

    return {
      jobId: row.job_id,
      trackId: row.track_id,
      trackTitle: track?.title ?? "Untitled track",
      artistName: track?.artist_name ?? null,
      genre: track?.genre ?? null,
      artistIntention: track?.artist_intention ?? null,
      releaseGoal: track?.release_goal ?? null,
      lyrics: track?.lyrics ?? null,
      targetAudience: track?.target_audience ?? null,
      targetPlatforms: track?.target_platforms ?? null,
      referenceTracks: track?.reference_tracks ?? null,
      durationSeconds: track?.duration_seconds ?? null,
      audioAnalyzed: row.audio_analyzed,
      result: row.result as unknown as FullAnalysis,
      audio: (row.audio ?? null) as unknown as AudioMetrics | null,
    };
  });

const refinementInput = z.object({
  jobId: z.string().uuid(),
  artistName: z.string().max(120),
  genre: z.string().max(120),
  targetAudience: z.string().max(300),
  targetPlatforms: z.array(z.enum(["Spotify", "TikTok", "YouTube", "Instagram", "Apple Music", "SoundCloud"])).max(6),
  releaseGoal: z.string().max(1000),
  referenceTracks: z.string().max(1000),
  lyrics: z.string().max(12000),
  artistIntention: z.string().max(1000),
});

export const refineAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => refinementInput.parse(data))
  .handler(async ({ data, context }): Promise<{ updated: StoredAnalysis | null; error: string | null }> => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase.from("analysis_results")
      .select("job_id, track_id, audio, audio_analyzed, tracks(*)")
      .eq("job_id", data.jobId).eq("user_id", userId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!row || !row.tracks) throw new Error("Analysis not found.");
    const track = row.tracks;
    if (track.user_id !== userId || !row.audio_analyzed || !row.audio) {
      throw new Error("This track needs an audio analysis before it can be refined.");
    }
    const apiKey = process.env["AI_API_KEY"];
    if (!apiKey) throw new Error("AI is not configured for this project.");
    const details = {
      artist_name: data.artistName.trim() || null,
      genre: data.genre.trim() || null,
      target_audience: data.targetAudience.trim() || null,
      target_platforms: data.targetPlatforms.length ? data.targetPlatforms : null,
      release_goal: data.releaseGoal.trim() || null,
      reference_tracks: data.referenceTracks.trim() || null,
      lyrics: data.lyrics.trim() || null,
      artist_intention: data.artistIntention.trim() || null,
    };
    const { interpretTrack } = await import("./analysis.server");
    let audio: AudioMetrics;
    try {
      audio = validateAudioMetrics(row.audio);
    } catch {
      return { updated: null, error: "This older report has no browser-measured summary. Its saved report is unchanged; upload a new recording to use metrics-only refinement." };
    }
    let result: FullAnalysis;
    try {
      const interpreted = await interpretTrack(apiKey, {
      title: track.title,
      artistName: details.artist_name, genre: details.genre,
      targetAudience: details.target_audience, targetPlatforms: details.target_platforms,
      releaseGoal: details.release_goal, referenceTracks: details.reference_tracks,
      lyrics: details.lyrics, artistIntention: details.artist_intention,
      durationSeconds: track.duration_seconds,
      }, audio);
      result = interpreted.report;
    } catch (err) {
      return { updated: null, error: err instanceof Error ? err.message : "Gemini is unavailable. Your report is unchanged; please retry." };
    }
    const { error: trackError } = await supabase.from("tracks").update(details)
      .eq("id", track.id).eq("user_id", userId);
    if (trackError) throw new Error(trackError.message);
    const { error: resultError } = await supabase.from("analysis_results")
      .update({ result: result as unknown as Json })
      .eq("job_id", data.jobId).eq("user_id", userId);
    if (resultError) throw new Error(resultError.message);
    return { updated: {
      jobId: data.jobId, trackId: track.id, trackTitle: track.title,
      artistName: details.artist_name, genre: details.genre,
      artistIntention: details.artist_intention, releaseGoal: details.release_goal,
      lyrics: details.lyrics, targetAudience: details.target_audience,
      targetPlatforms: details.target_platforms, referenceTracks: details.reference_tracks,
      durationSeconds: track.duration_seconds, audioAnalyzed: true, audio, result,
    }, error: null };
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
