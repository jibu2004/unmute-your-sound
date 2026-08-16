# Answers, then the plan

## 1. Why Google sign-in and the email PIN don't work

**Google:** the "Continue with Google" button on `/signup` is a mock — it just navigates to `/verify`. No auth provider call is made anywhere in the app, and Google is not enabled on the backend auth provider list. So it was never real.

**The 6-digit PIN:** `/verify` generates a random code in the browser and prints it on screen ("Demo mode"). Nothing is emailed. The real auth screen (`/auth`) uses email + password, not a code. So the app currently has two parallel, inconsistent sign-in flows: a real one (`/auth`) and a fake one (`/signup` → `/verify`).

## 2. Is the analysis real?

Partly. There is a real AI call (`analyzeTrack`) that sends track name, genre, language, mood, lyrics and intention to a Gemini model and gets back a structured six-phase result. That is genuine, not canned text.

But three things are broken or fake:

- The **new upload flow** (upload → analysis job → dashboard) never calls the AI. The job row is created with status `queued` and nothing ever moves it forward, so the progress page sits there. The AI call only happens in the old, session-storage-based `/analyzing` → `/insights` path.
- **Nothing is saved.** There is no column or table holding the analysis result, so results vanish on refresh and history shows nothing.
- **The audio file is never listened to.** BPM, key, loudness, and the hook start/end timestamps are guessed by the language model from the lyrics alone. That is the one place where numbers are effectively invented.

**Do we need our own Gemini/OpenAI key?** No. Lovable AI Gateway already gives us Gemini (including audio-capable models) with no key of your own. Adding your own key only makes sense later if you hit cost or model limits. Recommendation: keep the gateway.

---

# Plan

## A. Real authentication

1. Delete the fake `/signup` and `/verify` routes and point every link at `/auth`.
2. Rebuild `/auth` with three real options:
   - **Google** via the managed Lovable Cloud Google provider, enabled in the same change so it works on first click.
   - **Email code (OTP)** — a real 6-digit code emailed by the backend, verified server-side. Reuses the existing 6-box PIN UI, but the code is real.
   - **Email + password** kept as-is for people who already signed up.
3. Redirect target stays the public origin, then routes to `/dashboard` once the session is confirmed.

## B. Make the analysis real, end to end

1. **Store results.** Add `analysis_results` (one row per job: full six-phase JSON, plus audio-derived metrics) with owner-scoped access rules, so results survive refresh and power history.
2. **Run the job.** A server-side handler picks up the queued job right after upload, walks it through the six stages, writing `progress` / `current_stage` to the database as it goes — the existing live progress page then shows genuine movement instead of a stalled bar.
3. **Actually listen to the audio.** The stored file is sent to a Gemini audio-capable model alongside the lyrics and metadata. This produces real, audio-grounded values for:
   - BPM, musical key, energy/loudness feel, vocal presence
   - hook start/end timestamps that match the waveform (so "Play Hook" plays the real hook)
   - arrangement/pacing notes tied to what is actually heard
4. **Merge with the lyric analysis** into one result: theme, genre reading, lyrics insight, mood signature, producer note, hook, audience clusters, platform fit, improvements, consistency strategy.
5. **Rewire the screens** — `/insights`, `/hook`, and the dashboard read from the stored result for that job instead of session storage. Every number on screen comes from the model's output; nothing is hardcoded. If a field genuinely can't be determined, it is shown as unavailable rather than filled with a fake value.
6. **Failure handling.** Real errors (rate limit, credits, bad audio) mark the job failed with a readable message; the existing owner-verified retry re-runs it.

## C. Cleanup

- Remove the old session-storage analysis path and any remaining demo copy ("Demo mode", simulated stats, fallback waveform data).
- Old tracks with no stored result show a "Re-analyze" action rather than fabricated output.

## Technical notes

- Analysis runs in a TanStack server function (`.middleware([requireSupabaseAuth])`), never in the browser; the browser can only read progress and results.
- Audio is read from the private `tracks` bucket via a short-lived signed URL passed to the model; the file is never made public.
- Long tracks are handled by sending a bounded window of audio to stay inside model limits, with the full file used for duration/waveform.
- Model: `google/gemini-3-flash-preview` for text, a Gemini audio-capable model for the listening stage, both via the Lovable AI Gateway (no third-party key required).
