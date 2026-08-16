ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS lyrics text,
  ADD COLUMN IF NOT EXISTS artist_intention text;

CREATE TABLE IF NOT EXISTS public.analysis_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL UNIQUE REFERENCES public.analysis_jobs(id) ON DELETE CASCADE,
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  result jsonb NOT NULL,
  audio jsonb,
  model text,
  audio_analyzed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.analysis_results TO authenticated;
GRANT ALL ON public.analysis_results TO service_role;

ALTER TABLE public.analysis_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY analysis_results_select_own ON public.analysis_results
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY analysis_results_insert_own ON public.analysis_results
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY analysis_results_update_own ON public.analysis_results
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY analysis_results_delete_own ON public.analysis_results
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER analysis_results_set_updated_at
  BEFORE UPDATE ON public.analysis_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS analysis_results_user_idx ON public.analysis_results(user_id);
CREATE INDEX IF NOT EXISTS analysis_results_track_idx ON public.analysis_results(track_id);