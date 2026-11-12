/**
 * UNMUTE brand logo components
 *   <UnmuteSplash />  – the wordmark startup animation (full-screen, plays once, then calls onDone)
 *   <UnmuteGlyph />   – the "M" glyph for the top nav bar (plays a short intro, then idles)
 *
 * Put this file at: src/components/brand/UnmuteLogo.tsx
 * Fonts: load Orbitron in index.html (and optionally self-host licensed Azonix, see README).
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";

export const UNMUTE_BRAND = {
  bar: "#3FD0D8",
  barGlow: "rgba(63,208,216,.8)",
  letterLight: "#F4F6FA",
  letterShade: "#9EA7B7",
  letterGlow: "rgba(255,255,255,.38)",
  sheenEdge: "#DCE5F2",
  font: "'Azonix','Orbitron','Eurostile',sans-serif",
  weight: 900,
};
type Brand = typeof UNMUTE_BRAND;

/* ---------- helpers ---------- */
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const expoOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const backOut = (x: number) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);
const seeded = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let _ctx: CanvasRenderingContext2D | null = null;
function measure(brand: Brand, ch: string, fs: number) {
  if (!_ctx) _ctx = document.createElement("canvas").getContext("2d");
  const c = _ctx!;
  c.font = `${brand.weight} ${fs}px ${brand.font}`;
  const m = c.measureText(ch);
  return { adv: m.width, l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
}

/** true once the brand font has loaded (or after a 1.5 s safety timeout) */
function useFontsReady(brand: Brand) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const go = () => alive && setReady(true);
    if (!document.fonts) { go(); return () => { alive = false; }; }
    const load = document.fonts.load(`${brand.weight} 100px ${brand.font}`).catch(() => undefined);
    Promise.race([load, new Promise((res) => setTimeout(res, 1500))]).then(() => document.fonts.ready).then(go, go);
    return () => { alive = false; };
  }, [brand.font, brand.weight]);
  return ready;
}

function useBrand(b?: Partial<Brand>) {
  const key = JSON.stringify(b ?? {});
  return useMemo<Brand>(() => ({ ...UNMUTE_BRAND, ...(b ?? {}) }), [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

function Defs({ id, brand }: { id: string; brand: Brand }) {
  return (
    <defs>
      <linearGradient id={`${id}-acc`} x1="0.15" y1="0" x2="0.55" y2="1">
        <stop offset="0" stopColor={brand.letterLight} />
        <stop offset="1" stopColor={brand.letterShade} />
      </linearGradient>
      <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor={brand.sheenEdge} stopOpacity="0" />
        <stop offset=".5" stopColor="#fff" stopOpacity="1" />
        <stop offset=".72" stopColor={brand.sheenEdge} stopOpacity=".55" />
        <stop offset="1" stopColor={brand.sheenEdge} stopOpacity="0" />
      </linearGradient>
    </defs>
  );
}

/* =====================================================================
 *  1.  WORDMARK STARTUP SPLASH
 * ===================================================================== */
const CX = 430, BASE_Y = 190, SPAN = 560, CAP = 56, GAP = 16, STEP = 11, BAR_W = 3, MAX_H = BASE_Y - 22;
const POP = 1500, POP_STAGGER = 600, POP_DUR = 700;

export interface UnmuteSplashProps {
  /** word to show; the middle letter stays anchored */
  text?: string;
  /** called after the fade-out finishes – unmount the splash here */
  onDone?: () => void;
  /** how long the bars vibrate (ms) */
  vibrateMs?: number;
  /** pause on the finished logo before fading (ms) */
  holdMs?: number;
  fadeMs?: number;
  /** click or press any key to skip */
  skippable?: boolean;
  brand?: Partial<Brand>;
  className?: string;
}

export function UnmuteSplash({ text = "UNMUTE", onDone, vibrateMs = 2200, holdMs = 400, fadeMs = 600, skippable = true, brand: b, className }: UnmuteSplashProps) {
  const brand = useBrand(b);
  const ready = useFontsReady(brand);
  const uid = useId().replace(/:/g, "");
  const [leaving, setLeaving] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const skipRef = useRef<() => void>(() => {});

  const barEls = useRef<(SVGRectElement | null)[]>([]);
  const letterEls = useRef<(SVGTextElement | null)[]>([]);
  const sheenEl = useRef<SVGRectElement>(null);
  const wordEl = useRef<SVGGElement>(null);
  const barsEl = useRef<SVGGElement>(null);

  const data = useMemo(() => {
    if (!ready) return null;
    const chars = [...text.toUpperCase().replace(/\s+/g, "")].slice(0, 12);
    if (!chars.length) chars.push("M");
    const a = Math.floor((chars.length - 1) / 2);

    // lay the letters out so the first/last ink edges match the waveform ends
    const cr = measure(brand, "H", 100).a / 100 || 0.72;
    let fs = CAP / cr;
    const mk = () => chars.map((c) => measure(brand, c, fs));
    let ms = mk();
    let iw = ms.map((m) => m.l + m.r);
    let sum = iw.reduce((p, q) => p + q, 0);
    let span = SPAN;
    if (chars.length === 1) span = sum;
    else if (span - sum < (chars.length - 1) * fs * 0.1) {
      fs *= (span - (chars.length - 1) * fs * 0.1) / sum;
      ms = mk(); iw = ms.map((m) => m.l + m.r); sum = iw.reduce((p, q) => p + q, 0);
    }
    const gap = chars.length > 1 ? (span - sum) / (chars.length - 1) : 0;
    let x = CX - span / 2;
    const letters = chars.map((c, i) => {
      const xc = x + iw[i] / 2;
      x += iw[i] + gap;
      return { c, xc, X: xc + ms[i].adv / 2 - (ms[i].r - ms[i].l) / 2 };
    });

    const x0 = CX - span / 2;
    const n = Math.max(3, Math.round(span / STEP) + 1);
    const step = span / (n - 1);
    const rnd = seeded(7);
    const bars = Array.from({ length: n }, (_, i) => {
      const bx = x0 + i * step, d = (bx - CX) / (span / 2), env = 0.45 + 0.55 * Math.exp(-d * d * 1.4);
      const h = Math.min(MAX_H, 30 + 120 * env * (0.3 + 0.7 * rnd()));
      return { x: bx, h, d: Math.abs(i - (n - 1) / 2) / ((n - 1) / 2 || 1), fr: 8 + rnd() * 10, ph: rnd() * 6.283 };
    });
    return { chars, a, fs, letters, bars, x0, span, baseline: BASE_Y + GAP + fs * cr };
  }, [ready, text, brand]);

  useEffect(() => {
    if (!data) return;
    const { a, letters, bars, x0, span } = data;
    const vS = POP + POP_STAGGER + POP_DUR, vE = vS + vibrateMs, end = vE + 700 + holdMs;
    const reduce = prefersReducedMotion();
    const start = performance.now();
    let raf = 0, finished = false, timer = 0, offset = 0;

    const paint = (t: number, now: number) => {
      const amb = now / 1000;
      letters.forEach((L, j) => {
        const el = letterEls.current[j];
        if (!el || j === a) return;
        const st = Math.max(0, Math.abs(j - a) - 1) * 30;
        const e = expoOut(clamp((t - st) / 800));
        el.setAttribute("transform", `translate(${((1 - e) * (letters[a].xc - L.xc)).toFixed(1)} 0)`);
        el.setAttribute("opacity", String(clamp((t - st) / 260)));
      });
      const s = clamp((t - 800) / 700), sw = 0.5 - 0.5 * Math.cos(Math.PI * s);
      sheenEl.current?.setAttribute("transform", `translate(${(x0 - 150 + (span + 300) * sw).toFixed(1)} 0)`);
      if (wordEl.current) wordEl.current.style.filter = `drop-shadow(0 0 ${10 + Math.sin(Math.PI * s) * 18}px ${brand.letterGlow}) drop-shadow(0 6px 5px rgba(0,0,0,.65))`;
      const vf = smooth(clamp((t - vS) / 250)) * (1 - smooth(clamp((t - vE) / 700)));
      bars.forEach((br, i) => {
        const el = barEls.current[i];
        if (!el) return;
        const pe = backOut(clamp((t - POP - br.d * POP_STAGGER) / POP_DUR));
        const idle = 0.8 + 0.1 * Math.sin(amb * 2 + br.ph);
        const jit = Math.max(0.06, 0.2 + 0.8 * Math.abs(Math.sin(amb * br.fr + br.ph)));
        const h = Math.max(0, br.h * pe * (idle + (jit - idle) * vf));
        el.setAttribute("y", (BASE_Y - h).toFixed(1));
        el.setAttribute("height", h.toFixed(1));
      });
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      setLeaving(true);
      timer = window.setTimeout(() => onDoneRef.current?.(), fadeMs);
    };
    skipRef.current = () => { offset = Math.max(offset, end); };

    const loop = (now: number) => {
      const t = reduce ? end : now - start + offset;
      paint(t, now);
      if (t >= end) finish();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [data, vibrateMs, holdMs, fadeMs, brand]);

  useEffect(() => {
    if (!skippable) return;
    const h = () => skipRef.current();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [skippable]);

  return (
    <div
      className={className}
      role="img"
      aria-label="UNMUTE"
      onClick={skippable ? () => skipRef.current() : undefined}
      style={{
        position: "fixed", inset: 0, zIndex: 9999, display: "grid", placeItems: "center", background: "#0B0D11",
        backgroundImage: "linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px)",
        backgroundSize: "20px 20px", opacity: leaving ? 0 : 1, transition: `opacity ${fadeMs}ms ease`,
        pointerEvents: leaving ? "none" : "auto", cursor: skippable ? "pointer" : "default",
      }}
    >
      {data && (
        <svg viewBox="0 0 860 300" style={{ width: "min(92vw, 1000px)", height: "auto", overflow: "visible" }}>
          <Defs id={uid} brand={brand} />
          <clipPath id={`${uid}-clip`}>
            {data.letters.map((L, i) => (
              <text key={i} x={L.X} y={data.baseline} textAnchor="middle" style={{ fontFamily: brand.font, fontWeight: brand.weight, fontSize: data.fs }}>{L.c}</text>
            ))}
          </clipPath>
          <g ref={barsEl} style={{ filter: `drop-shadow(0 0 8px ${brand.barGlow})` }}>
            {data.bars.map((br, i) => (
              <rect key={i} ref={(el) => { barEls.current[i] = el; }} x={br.x - BAR_W / 2} y={BASE_Y} width={BAR_W} height={0} rx={BAR_W / 2} fill={brand.bar} />
            ))}
          </g>
          <g ref={wordEl}>
            {data.letters.map((L, i) => (
              <text key={i} ref={(el) => { letterEls.current[i] = el; }} x={L.X} y={data.baseline} textAnchor="middle" opacity={i === data.a ? 1 : 0}
                fill={`url(#${uid}-acc)`} style={{ fontFamily: brand.font, fontWeight: brand.weight, fontSize: data.fs }}>{L.c}</text>
            ))}
            <g clipPath={`url(#${uid}-clip)`}>
              <g transform="translate(110 0) skewX(-20)">
                <rect ref={sheenEl} x={-130} y={0} width={130} height={300} fill={`url(#${uid}-sheen)`} />
              </g>
            </g>
          </g>
        </svg>
      )}
    </div>
  );
}

/* =====================================================================
 *  2.  "M" GLYPH FOR THE TOP NAV BAR
 * ===================================================================== */
const PEAKS = [70, 120, 90, 170, 210, 130, 190, 100, 160, 80, 60];
const PK: [number, number][] = [[0, 0.45], [0.12, 1], [0.3, 0.5], [0.45, 0.85], [0.6, 0.45], [0.82, 1.15], [1, 0.72]];
const pulse = (u: number) => {
  for (let i = 1; i < PK.length; i++) if (u <= PK[i][0]) { const [u0, v0] = PK[i - 1], [u1, v1] = PK[i]; return v0 + ((v1 - v0) * (u - u0)) / (u1 - u0); }
  return PK[PK.length - 1][1];
};

export interface UnmuteGlyphProps {
  /** rendered height in px */
  height?: number;
  /** play the kick-snare-drop + shine on mount */
  intro?: boolean;
  /** replay the animation when the pointer enters the logo */
  hoverReplay?: boolean;
  /** keep a subtle ambient hover on the bars after the intro */
  idle?: boolean;
  /** number of bars (default: 7 when small, 11 when large) */
  bars?: number;
  brand?: Partial<Brand>;
  className?: string;
  title?: string;
}

export function UnmuteGlyph({ height = 36, intro = true, hoverReplay = true, idle = true, bars, brand: b, className, title = "UNMUTE" }: UnmuteGlyphProps) {
  const brand = useBrand(b);
  const ready = useFontsReady(brand);
  const uid = useId().replace(/:/g, "");
  const n = bars ?? (height < 48 ? 7 : 11);
  const mfs = height < 48 ? 150 : 190; // smaller M on tiny sizes so the bars stay visible
  const bw = Math.min(9, Math.max(3, (1.1 * 216) / height));
  const startRef = useRef(0);
  const kickRef = useRef<() => void>(() => {});
  const barEls = useRef<(SVGRectElement | null)[]>([]);
  const sheenEl = useRef<SVGRectElement>(null);
  const mEl = useRef<SVGGElement>(null);

  const data = useMemo(() => {
    if (!ready) return null;
    const m = measure(brand, "M", mfs);
    const rnd = seeded(7);
    const sp = 164 / (n - 1);
    const list = Array.from({ length: n }, (_, i) => ({
      x: 200 + (i - (n - 1) / 2) * sp,
      h: PEAKS[Math.round((i * 10) / (n - 1))],
      f: 0.8 + rnd() * 0.35,
      ph: rnd() * 6.28,
      q: rnd(),
    }));
    return { X: 200 + m.adv / 2 - (m.r - m.l) / 2, Y: 150 + (m.a - m.d) / 2, list };
  }, [ready, brand, n, mfs]);

  useEffect(() => {
    if (!data) return;
    const reduce = prefersReducedMotion();
    startRef.current = performance.now() - (intro && !reduce ? 0 : 5000);
    let raf = 0;
    const paint = (now: number) => {
      const t = now - startRef.current, amb = now / 1000;
      data.list.forEach((br, i) => {
        const el = barEls.current[i];
        if (!el) return;
        const sc = t < 1000
          ? pulse(t / 1000) * br.f
          : br.f * (idle && !reduce ? 0.79 + 0.13 * Math.sin(amb * (1.1 + br.q) + br.ph) : 0.8);
        const h = Math.min(230, br.h * sc);
        el.setAttribute("y", (150 - h / 2).toFixed(1));
        el.setAttribute("height", h.toFixed(1));
      });
      const u = clamp((t - 1000) / 800);
      sheenEl.current?.setAttribute("transform", `translate(${(-260 + 520 * smooth(u)).toFixed(1)} 0)`);
      if (mEl.current) mEl.current.style.filter = `drop-shadow(0 0 ${6 + Math.sin(Math.PI * u) * 14}px ${brand.letterGlow}) drop-shadow(0 4px 3px rgba(0,0,0,.6))`;
    };
    const loop = (now: number) => {
      paint(now);
      const settled = now - startRef.current > 1800;
      if (!settled || (idle && !reduce)) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    kickRef.current = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); };
    return () => cancelAnimationFrame(raf);
  }, [data, intro, idle, brand]);

  const replay = () => {
    if (!hoverReplay || prefersReducedMotion()) return;
    startRef.current = performance.now();
    kickRef.current();
  };

  const w = (height * 216) / 228;
  return (
    <svg className={className} role="img" aria-label={title} width={w} height={height} viewBox="92 36 216 228" style={{ overflow: "visible", display: "block" }}
      onPointerEnter={replay}>
      <title>{title}</title>
      <Defs id={uid} brand={brand} />
      {data && (
        <>
          <clipPath id={`${uid}-clip`}>
            <text x={data.X} y={data.Y} textAnchor="middle" style={{ fontFamily: brand.font, fontWeight: brand.weight, fontSize: mfs }}>M</text>
          </clipPath>
          <g style={{ filter: `drop-shadow(0 0 4px ${brand.barGlow})` }}>
            {data.list.map((br, i) => (
              <rect key={i} ref={(el) => { barEls.current[i] = el; }} x={br.x - bw / 2} y={150} width={bw} height={0} rx={bw / 2} fill={brand.bar} />
            ))}
          </g>
          <g ref={mEl}>
            <text x={data.X} y={data.Y} textAnchor="middle" fill={`url(#${uid}-acc)`} style={{ fontFamily: brand.font, fontWeight: brand.weight, fontSize: mfs }}>M</text>
            <g clipPath={`url(#${uid}-clip)`}>
              <g transform="translate(200 150) rotate(35)">
                <rect ref={sheenEl} x={-260} y={-400} width={80} height={800} fill={`url(#${uid}-sheen)`} />
              </g>
            </g>
          </g>
        </>
      )}
    </svg>
  );
}
