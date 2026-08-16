# Playable, scrubbable audio in the Hook section

## Goal

In the hook section you should be able to play the **whole track**, drag a playhead anywhere in it, and still see the AI-detected hook window highlighted — with a one-click "Jump to hook" and optional loop.

## What's wrong today

- The Hook Analysis card inside the Insights page has **no audio at all** — its play button only animates a fake playhead over 140 bars. That is the section you're clicking.
- The standalone `/hook` page does load a signed URL for your private upload, but playback is **locked to the hook window**: it forces the play position to the hook start, and any position outside `start–end` is snapped back or paused. If the signed-URL fetch fails it silently falls back to simulation, so the play button appears dead with no explanation.

The exact reason no sound comes out on `/hook` for your track is not yet confirmed (it could be the signed URL request failing, or the stored file/duration). Step 1 of the work is to reproduce it in the browser and read the actual console/network result, then fix that specific cause.

## Plan

1. **Diagnose playback** — open the hook screen against your real analysis in a headless browser, watch the network call that returns the audio URL and the `<audio>` element errors, and fix whatever it reports (bad/blank URL, expired link, wrong content type, missing file).

2. **Build one shared player component** (`src/components/TrackScrubber.tsx`) used by both the Insights "Hook Analysis" phase and the `/hook` page:
   - Full-track waveform, click **and drag** anywhere to scrub, keyboard arrows for fine seek.
   - Hook region stays highlighted with its label and start/end times.
   - Transport: play/pause for the whole track, current time / total duration, mute, "Jump to hook", and a "Loop hook" toggle that is **off by default** (when off, playback runs freely past the hook).
   - Clear state messages: loading, "no audio for this track", and playback errors instead of silent simulation.

3. **Wire real audio into Insights** — the Hook Analysis phase fetches the signed URL for the analysed track and renders the same scrubber, replacing the fake animated bars.

4. **Duration accuracy** — use the real audio element duration for the timeline and bar layout so the hook window lands in the right place instead of a 180-second assumption.

## Notes

Design, colours and layout stay as they are; the waveform keeps the current lime hook highlight and green played state. No backend or analysis changes — only the existing signed-URL endpoint is reused.
