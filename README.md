# Unmute Your Sound

Build a premium B2C web application called “UNMUTE” — a Music Intelligence Guidance System designed for independent music producers.

CORE CONCEPT:

UNMUTE is an AI-powered co-partner that analyzes a track immediately upon upload and guides the user through a structured, multi-phase analysis experience. The system should feel like an instrument, not a dashboard — interactive, progressive, and responsive.

IMPORTANT:

AI must be embedded from the first interaction. The moment a track is uploaded, analysis begins automatically without requiring a separate “Analyze” button.

---

DESIGN STYLE:

The UI should feel inspired by music production tools and modern streaming platforms:

- Clean, minimal, and focused

- Dark studio-like environment

- Strong visual hierarchy

- Card-based layout

- No clutter or dashboard overload

Use subtle depth (layered cards), soft shadows, and controlled highlights. Avoid excessive glow, gradients, or neon-heavy visuals.

---

COLOUR SYSTEM:

Base (dominant):

- Background: #0D0F14

- Surface: #161922

- Cards: #1D212C

Primary Action Color:

- Green (#1DB954)

Used ONLY for:

- Buttons (Get Started, Upload, Continue, CTA)

- Active states

- Progress indicators

Secondary Insight Color:

- Violet (#7C3AED)

Used ONLY for:

- AI insights

- Phase 1 (Theme, Genre, Lyrics)

- Analytical highlights

Highlight Color:

- Lime (#84CC16)

Used ONLY for:

- Hook detection

- Key success indicators

Text:

- Primary: #F3F4F6

- Secondary: #9CA3AF

Rules:

- 80% UI must remain neutral

- No random color usage

- Maintain strict semantic color mapping

---

TYPOGRAPHY:

- Clean modern sans-serif

- Strong hierarchy (clear headings, readable subtext)

- Slightly technical/mono feel for data values

- High readability and spacing

---

ICONOGRAPHY:

- Consistent stroke-based icons

- Rounded edges, uniform stroke width

- Icons must represent functionality clearly (upload, waveform, hook, audience, platform, etc.)

- No mixed icon styles

---

GRID & LAYOUT:

- 12-column grid system

- 8pt spacing system

- Strong alignment and whitespace

- Clear grouping of information

- One primary focus per screen

---

USER ONBOARDING FLOW (FIRST ENTRY):

1. LANDING SCREEN:

- Headline: “Explore your music’s true potential”

- Short supporting text about AI-powered music insights

- Primary CTA: “Get Started”

2. SIGN-UP SCREEN:

- Email + Password authentication

- Optional Google Sign-in

- Minimal fields only

- Centered layout, clean UI

- Use primary green for CTA

3. OPTIONAL QUICK SETUP:

- Ask 1–2 quick questions:

  - “What do you create?” (Producer, Singer, DJ, etc.)

  - Preferred genre

- Keep optional and skippable

4. POST SIGN-UP:

- Redirect directly to main application (Home / Upload)

The onboarding must be fast, minimal, and seamless.

---

CORE USER FLOW:

1. HOME SCREEN:

- Upload CTA (primary action)

- 3 feature cards:

  - Hook Finder

  - Audience Insights

  - Platform Fit

- Recent analysis preview

---

2. UPLOAD SCREEN:

- Drag & drop upload area

- File formats: MP3 / WAV

- Metadata inputs:

  - Genre (optional)

  - Language (optional)

  - Mood/Theme (optional)

  - Lyrics (optional)

- Clean centered layout

IMPORTANT:

Uploading a track automatically triggers AI analysis.

---

3. AI PROCESSING SCREEN (CRITICAL EXPERIENCE):

Immediately after upload:

- AI begins automatically

Layout:

LEFT:

- Waveform / audio preview (can be simulated)

RIGHT:

- AI Progress Panel showing:

  - Reading waveform

  - Detecting tempo

  - Identifying hook

  - Matching audience

  - Evaluating platform fit

Include:

- Dynamic text updates (e.g. “Mapping emotional tone…”)

- Progress indicator

- Estimated time remaining

Also show LIVE INSIGHTS:

- Hook potential (%)

- Energy level

- Audience preview

This screen must feel alive and intelligent.

---

4. PHASE 1 — UNDERSTANDING:

Show:

- Theme

- Genre

- Lyrics interpretation

Use:

- Violet accents

- 3 structured cards

---

5. PHASE 2 — TECHNICAL ANALYSIS:

Show:

- BPM

- Key

- LUFS

- Time signature

Use:

- Clean data layout

- Minimal color (neutral dominant)

---

6. PHASE 3 — IMPACT & STRATEGY:

Show:

- Hook detection (waveform highlight)

- Audience segments

- Platform compatibility (Spotify, YouTube, Reels, etc.)

Use:

- Lime highlight for key moments

- Clear card grouping

---

7. FINAL DASHBOARD:

Combine:

- Key insights summary

- Audience analysis

- Platform strategy

- Marketing suggestions

Ensure:

- Not overloaded

- Strong hierarchy

- Clear grouping

---

8. HISTORY DASHBOARD:

Show:

- Previously analyzed tracks

- Score, reach, best platform

- “View Insights” CTA

- Filters and search

---

INTERACTION DESIGN:

- Use progressive reveal (no instant data dump)

- Smooth transitions between phases

- Slight delay between steps (0.8–1s)

- Cards fade/slide into view

- No abrupt UI jumps

Experience flow:

Calm → Build-up → Insight → Clarity

---

AI EXPERIENCE:

- AI starts automatically on upload

- Shows real-time progress

- Reveals insights gradually

- Uses structured outputs

Tone:

- Intelligent

- Clear

- Concise

- No unnecessary complexity

---

EXPERIENCE GOAL:

The system should feel like it is “listening” to the track and guiding the user step-by-step through emotional, technical, and strategic understanding.

---

Ensure the final output is:

- Visually clean

- Consistent in color usage

- Structured with strong hierarchy

- Suitable for a high-quality design portfolio and Visual Interface Design submission

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://unmute-your-sound.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bb4e85dc-2e73-4d9d-8f1e-2ba4bf63796f).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
