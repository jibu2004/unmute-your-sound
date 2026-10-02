# UNMUTE: Architecture Alignment (confirmed)

## What I agree with
- Every insight follows **Observation (measured) + Inference (likely listener effect) + Action (a fix you can make in your DAW)**.
- No outside All-in-One service for now.
- Layer 1 runs in the browser and measures the audio. Layer 2 is Gemini `gemini-2.5-flash`, which reads only the JSON measurements and never the raw audio.
- Temperature is 0.1 and the response must match a strict JSON schema. Every card cites the exact number it uses. Anything missing is shown as "unmeasured".
- The model switch fixes the 404s: your key's model list included `gemini-2.5-flash`. The current code still points at `gemini-2.0-flash` / `gemini-1.5-flash`.

## Three corrections so we don't overclaim
1. **"100% identical to DAW meters" is too strong.** We can follow the ITU-R BS.1770-4 loudness method, but browser resampling and filter approximations mean small differences (around ±0.5 LU) are possible. Label it "BS.1770-4 method, browser measured".
2. **True Peak needs 4x oversampling.** Today we only measure sample peak. We'll add oversampled true peak (dBTP), or keep calling it "sample peak" until that's done.
3. **"Hook onset" from the energy curve is really "biggest energy rise".** A volume jump does not prove it's the hook. The card will say "Energy lift at 38.5s" and Gemini may only *infer* that this could be the hook.

## Current state (checked in code)
- The browser already measures sample peak, an approximate K-weighted loudness (skipped for tracks over 3 minutes), and level-change segments.
- Essentia.js is not installed. Crest factor, dynamic range, true peak and BPM are not measured yet.

## Build order (each step tested before the next)
1. **Gemini switch + mock test:** move to `gemini-2.5-flash` (fallback `gemini-2.5-flash-lite`) at temperature 0.1 with the strict schema. Send the mock payload and confirm a 200 response that returns observation, inference and action.
2. **Layer 1 measurements:** full BS.1770-4 gating with no 3-minute limit, true peak, crest factor, a loudness-range style dynamic range, and the energy-lift timestamp. Add BPM only if a reliable Essentia.js step passes a check on a known-tempo track; otherwise it stays null.
3. **Grounding check on the server:** reject any card whose cited number isn't in the measurement payload.
4. **End-to-end:** upload, measure, Gemini, save, then confirm the six report phases show the cited facts. No changes to layout.

## Technical notes
- Files: `audio-processor.ts`, `audio-metrics.ts` (allow the new nullable fields), `analysis.server.ts` (models, config, schema, citation check), `analysis-types.ts`.
- Citation check: every numeric token in a model card must match a payload value after rounding.
