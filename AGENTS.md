- Keep sign-in completion on a public callback until the browser session is validated, because protected routes must not race session hydration.
- Store conceptual-model completion in authenticated user metadata, because first-login progress must survive browser and device changes.
- Generate the first report from uploaded audio before asking for artist context, and refine the existing report after authenticated feedback rather than re-uploading audio.
- Keep Phase 1's arrangement interaction bound to the signed audio and existing inferred section timestamps; unavailable DSP metrics stay blank to avoid presenting AI estimates as measurements.
- Derive Phase 1 waveform samples in the browser from the signed recording and treat the visualization as playback texture, not as independently measured loudness or transient detection.
- Keep studio semantic colors in global CSS and share diagnostic framing, status readouts, finding reveals, and timestamp-driven waveform timelines through UI components so later phases retain Phase 1's visual language.

- Map legacy semantic color roles to Studio Hardware tokens in global CSS and use cyan for action/playback, amber for hook/attention, steel for AI readouts, red only for actual critical errors; this keeps every screen aligned without changing Phase 1 framing.
- Keep Phases 2–6 in shared report views with selection-driven readouts and session-local review marks; the stored analysis remains authoritative and no UI score is an independently measured fact.
- Use the saved AI_API_KEY only in authenticated server handlers to call Gemini directly; validate Pit Wall fields before persisting them, and mark their scores and section timestamps as AI assessments, never DSP facts.
- Extract browser peak, estimated loudness and level segments; send no raw audio to Gemini. New reports use validated signal-only observations and leave unmeasured musical or audience claims unavailable.
- Measure tempo, key, true peak, spectral balance and loudness in the browser; mood is a transparent rule over measured mode/tempo/energy, so no musical fact comes from the AI.
- Persist producer edits (section tags, hook archetype/windows, primary hook) in tracks.producer_edits via src/lib/producer-store.ts, mirrored in localStorage, because choices must survive reloads and devices.
- The public /demo route runs browser DSP plus an unauthenticated, non-persisting interpretation server function; demo track ids use the `demo-` prefix so shared phase components play local audio and skip backend sync, and only the Phase 6 brief export requires sign-in.
- Split browser DSP into median track DNA (4 s/50% windows, loudest 15% excluded) and hook events in src/lib/mir-dsp.ts; pass/fix mix checks are recomputed server-side from math and the AI only words flagged items, so a loud solo can't define genre and the AI can't invent fixes.
- The MIR 15 s hook_window is the single primary-hook source (server sets result.hook from it; phases fall back to it until a Phase 2 commit), so every phase cites the same timestamp.
- Phase 5 prescriptions come from verified mix flags: clipping → limiter/gain recipe, bell EQ only for measured masking flags at the flag's centre frequency; AI text is passed through plainText() so payload keys never reach the UI.

- Studio Mentor is an AI agent (server fn mentorChat, Gemini via AI_API_KEY) that only PROPOSES actions; the browser applies them on user click, because the AI must never change track state unconfirmed.
- Solo Architect generates whole-song guitar parts deterministically from measured key/BPM and analysed sections (role per section label, pentatonic theory in src/lib/solo-architect.ts), auditioned over the decoded track buffer, not from AI, so every note is in key and bar-aligned.
