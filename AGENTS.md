- Keep sign-in completion on a public callback until the browser session is validated, because protected routes must not race session hydration.
- Store conceptual-model completion in authenticated user metadata, because first-login progress must survive browser and device changes.
- Generate the first report from uploaded audio before asking for artist context, and refine the existing report after authenticated feedback rather than re-uploading audio.
- Keep Phase 1's arrangement interaction bound to the signed audio and existing inferred section timestamps; unavailable DSP metrics stay blank to avoid presenting AI estimates as measurements.
- Derive Phase 1 waveform samples in the browser from the signed recording and treat the visualization as playback texture, not as independently measured loudness or transient detection.
- Keep studio semantic colors in global CSS and share diagnostic framing, status readouts, finding reveals, and timestamp-driven waveform timelines through UI components so later phases retain Phase 1's visual language.

- Map legacy semantic color roles to Studio Hardware tokens in global CSS and use cyan for action/playback, amber for hook/attention, steel for AI readouts, red only for actual critical errors; this keeps every screen aligned without changing Phase 1 framing.
- Keep Phases 2–6 in shared report views with selection-driven readouts and session-local review marks; the stored analysis remains authoritative and no UI score is an independently measured fact.
- Use the saved AI_API_KEY only in authenticated server handlers to call Gemini directly; validate Pit Wall fields before persisting them, and mark their scores and section timestamps as AI assessments, never DSP facts.
