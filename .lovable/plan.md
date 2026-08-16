# UNMUTE Phase 1 — Auth, Storage, Tracks & Analysis Jobs

Existing design, typography, animations, landing page and all current screens stay untouched. New screens reuse the same dark studio palette and components.

Note: the backend (Lovable Cloud) is not yet enabled on this project — enabling it is the first step, then everything below is created inside it.

## 1. Database schema

### `tracks`
| column | type | notes |
|---|---|---|
| id | uuid | PK, default gen_random_uuid() |
| user_id | uuid | not null, references auth.users on delete cascade |
| title | text | not null |
| artist_name | text | |
| genre | text | |
| target_audience | text | |
| target_platforms | text[] | |
| release_goal | text | |
| reference_tracks | text | |
| storage_path | text | nullable until upload completes; never an empty string or placeholder |
| original_filename | text | |
| mime_type | text | |
| file_size_bytes | bigint | CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0) |
| duration_seconds | numeric | |
| status | text | default 'uploaded', CHECK against the valid status list |
| created_at / updated_at | timestamptz | default now(); updated_at maintained by trigger |

### `analysis_jobs`
| column | type | notes |
|---|---|---|
| id | uuid | PK |
| track_id | uuid | not null, references tracks on delete cascade |
| user_id | uuid | not null, references auth.users on delete cascade |
| status | text | default 'queued', CHECK against valid list |
| progress | integer | default 0, CHECK (progress BETWEEN 0 AND 100) |
| current_stage | integer | default 1, CHECK (current_stage BETWEEN 1 AND 6) |
| current_stage_name | text | default 'Intake' |
| error_message | text | |
| retry_count | integer | default 0, CHECK (retry_count >= 0) |
| created_at / started_at / completed_at / updated_at | timestamptz | |

Valid status values (shared CHECK): `uploaded, queued, preprocessing, listening, analyzing_hook, matching_audience, scoring_platforms, building_strategy, completed, failed`.

Indexes on `tracks(user_id, created_at desc)`, `analysis_jobs(user_id)`, `analysis_jobs(track_id)`.

## 2. Access policies

- RLS enabled on both tables. No anonymous access at all.
- Grants: `SELECT, INSERT, UPDATE, DELETE` to `authenticated`; `ALL` to `service_role`. No `anon` grant.
- Four policies per table, all scoped to `auth.uid() = user_id`: select `USING`, insert `WITH CHECK`, delete `USING`, and update with **both** `USING (auth.uid() = user_id)` and `WITH CHECK (auth.uid() = user_id)` so a row's ownership can never be reassigned.
- Realtime enabled on `analysis_jobs` (REPLICA IDENTITY FULL + added to the realtime publication) so the progress page gets live updates through the same RLS rules.

### Storage
- Private bucket `tracks` (never public), allowed MIME types `audio/mpeg`, `audio/wav`, `audio/x-wav`, `audio/mp4`, `audio/x-m4a`; 50 MB limit.
- Policies on `storage.objects` restrict select/insert/update/delete to objects in the `tracks` bucket whose first path segment equals `auth.uid()`.
- Object key inside the bucket: `{user_id}/{track_id}/original.{ext}` — the bucket name is passed separately to the storage client and is **not** repeated in the key. Playback uses short-lived signed URLs only — no public URLs.

## 3. Auth

- `/auth` — email sign-up, sign-in, and "forgot password" (reset email) in one screen, styled like the current signup page. `emailRedirectTo` set to the app origin.
- `/auth/reset` — set-new-password screen reached from the reset email.
- Protected subtree `src/routes/_authenticated/` with the standard client-side gate redirecting to `/auth`.
- `/dashboard` and `/analysis/{job_id}` live under that gate. Existing public routes (landing, intro, onboarding, etc.) are unchanged.
- Header gains a session-aware account/sign-out control; sign-out clears the query cache and returns to `/auth`.
- The existing `/signup` + `/verify` demo screens stay in place as part of the current flow; `/auth` is the real one.

## 4. Upload

New `/upload` page under the gate (the existing demo `/upload` route is replaced by the real one; its creative-metadata fields for the old flow are preserved where they overlap):

- Drag-and-drop + browse, MP3/WAV/M4A only, 50 MB max, client-side type/size validation with clear inline errors.
- Fields: title (required), artist name, genre, target audience, target platforms (multi-select chips), release goal, reference artists/tracks.
- Required consent checkbox: user owns or has permission to analyze the recording.
- Submit disabled until file + title + consent are present.
Flow (each step rolls back everything created before it):

1. Insert `tracks` row with `storage_path = NULL`, status `uploaded`.
2. Upload the file to bucket `tracks`, key `{user_id}/{track_id}/original.{ext}`.
   - On failure: delete the track row, show the error, stay on the page.
3. Update the track with `storage_path`, `original_filename`, `mime_type`, `file_size_bytes`, `duration_seconds`.
   - On failure: remove the uploaded storage object, then delete the track row.
4. Insert the `analysis_jobs` row (`queued`, stage 1 Intake).
   - On failure: remove the uploaded storage object, then delete the track row.
5. Navigate to `/analysis/{job_id}`.

No abandoned files or half-written records remain after any failure. A track is treated as ready only when `storage_path` is non-null; rows with a null path are never listed as playable or analyzable, and no placeholder/empty-string path is ever written.

## 5. Analysis progress page

`/analysis/$jobId` under the gate:

- Six stages: 01 Intake, 02 Listening, 03 Hook analysis, 04 Audience match, 05 Platform fit, 06 Growth & strategy — rendered as a vertical stepper matching the current visual language.
- Initial fetch of the job + track, then a realtime subscription on that job row for live status/progress.
- Distinct states: queued, processing (active stage animation), completed, failed.
- **Retry** calls an authenticated server handler that verifies the job belongs to the caller, then resets status to `queued`, progress to 0, stage to 1, clears `error_message`, and increments `retry_count`. The browser never writes progress, stage, or completion state directly — those columns are only advanced server-side.
- No fabricated analysis output — only real job state. No AI call is wired yet.

## 6. Dashboard

`/dashboard` lists the user's tracks (title, upload date, job status badge, progress bar) with a Continue button to the analysis page and a Delete button behind a confirmation dialog.

**Delete** goes through an authenticated server handler that verifies ownership, removes the private storage object, then deletes the track row — the analysis job disappears via `ON DELETE CASCADE`. The client only calls this handler; it never deletes storage objects or rows itself.

## Technical notes

- All privileged work happens in `createServerFn` handlers with `requireSupabaseAuth`; every handler re-checks `user_id` ownership. No service-role key reaches the browser.
- Reads that the browser can do safely (own tracks, own job, realtime) go through the RLS-scoped browser client.
- Security scan runs after implementation and unresolved warnings get reported.
