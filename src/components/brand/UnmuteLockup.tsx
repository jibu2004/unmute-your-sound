import { UNMUTE_BRAND } from "./UnmuteLogo";

const BARS = [0.35, 0.6, 0.85, 1, 0.75, 0.5, 0.3];

/** Nav lockup: cyan waveform sits above the M (never behind it), plus the UNMUTE wordmark. */
export function UnmuteLockup({ height = 44 }: { height?: number }) {
  const barZone = height * 0.32;
  const mSize = height * 0.62;
  const mWidth = mSize * 1.05;
  const bw = Math.max(2, height / 18);
  const gap = (mWidth - bw * BARS.length) / (BARS.length - 1);
  return (
    <span className="flex items-center gap-3" style={{ height }}>
      <svg width={mWidth} height={height} viewBox={`0 0 ${mWidth} ${height}`} aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
        <g style={{ filter: `drop-shadow(0 0 3px ${UNMUTE_BRAND.barGlow})` }}>
          {BARS.map((v, i) => {
            const h = Math.max(bw, (barZone - 3) * v);
            return <rect key={i} x={i * (bw + gap)} y={barZone - 3 - h} width={bw} height={h} rx={bw / 2} fill={UNMUTE_BRAND.bar} />;
          })}
        </g>
        <text x={mWidth / 2} y={height - 1} textAnchor="middle" fill="#F2F4F8"
          style={{ fontFamily: UNMUTE_BRAND.font, fontWeight: 900, fontSize: mSize, filter: "drop-shadow(0 1px 2px rgba(0,0,0,.7))" }}>M</text>
      </svg>
      <span style={{ fontFamily: UNMUTE_BRAND.font, fontWeight: 700, fontSize: height * 0.36, letterSpacing: "0.22em", color: "#F2F4F8", lineHeight: 1 }}>
        UNMUTE
      </span>
    </span>
  );
}
