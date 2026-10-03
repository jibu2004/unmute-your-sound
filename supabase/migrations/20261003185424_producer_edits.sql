ALTER TABLE public.tracks ADD COLUMN IF NOT EXISTS producer_edits jsonb NOT NULL DEFAULT '{}'::jsonb;
