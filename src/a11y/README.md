# Accessibility checklist for new components
1. Semantic element first (button for actions, a/Link for navigation).
2. Accessible name on every control (aria-label for icon-only).
3. Fully keyboard operable; no traps; Esc closes overlays.
4. Visible focus (global 2px #33E1DB outline) — never clip it.
5. Contrast: text 4.5:1, large text / UI boundaries 3:1.
6. Respect useReducedMotion / prefers-reduced-motion.
7. Announce status changes with <LiveRegion>, politely.
