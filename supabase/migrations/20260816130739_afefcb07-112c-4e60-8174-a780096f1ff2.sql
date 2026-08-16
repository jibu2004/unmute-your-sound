CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE public.tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  artist_name text,
  genre text,
  target_audience text,
  target_platforms text[],
  release_goal text,
  reference_tracks text,
  storage_path text,
  original_filename text,
  mime_type text,
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  duration_seconds numeric,
  status text NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded','queued','preprocessing','listening','analyzing_hook','matching_audience','scoring_platforms','building_strategy','completed','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tracks_storage_path_not_blank CHECK (storage_path IS NULL OR length(btrim(storage_path)) > 0)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tracks TO authenticated;
GRANT ALL ON public.tracks TO service_role;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tracks_select_own" ON public.tracks FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "tracks_insert_own" ON public.tracks FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "tracks_update_own" ON public.tracks FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "tracks_delete_own" ON public.tracks FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX tracks_user_created_idx ON public.tracks (user_id, created_at DESC);

CREATE TRIGGER tracks_set_updated_at BEFORE UPDATE ON public.tracks
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.analysis_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('uploaded','queued','preprocessing','listening','analyzing_hook','matching_audience','scoring_platforms','building_strategy','completed','failed')),
  progress integer NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  current_stage integer NOT NULL DEFAULT 1 CHECK (current_stage BETWEEN 1 AND 6),
  current_stage_name text NOT NULL DEFAULT 'Intake',
  error_message text,
  retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.analysis_jobs TO authenticated;
GRANT ALL ON public.analysis_jobs TO service_role;
ALTER TABLE public.analysis_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "analysis_jobs_select_own" ON public.analysis_jobs FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "analysis_jobs_insert_own" ON public.analysis_jobs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "analysis_jobs_update_own" ON public.analysis_jobs FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "analysis_jobs_delete_own" ON public.analysis_jobs FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX analysis_jobs_user_idx ON public.analysis_jobs (user_id, created_at DESC);
CREATE INDEX analysis_jobs_track_idx ON public.analysis_jobs (track_id);

CREATE TRIGGER analysis_jobs_set_updated_at BEFORE UPDATE ON public.analysis_jobs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.analysis_jobs REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.analysis_jobs;