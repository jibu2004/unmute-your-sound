import { UNMUTE_BRAND } from "./UnmuteLogo";

const BARS = [0.45, 0.75, 1, 0.75, 0.45];

/** Nav mark: standalone M with 5 cyan bars behind it; dark cutout keeps the letter crisp. */
export function UnmuteLockup({ height = 44 }: { height?: number }) {
  const w = height * 1.05;
  const bw = height / 9;
  const span = w * 0.78;
  const gap = (span - bw * BARS.length) / (BARS.length - 1);
  const x0 = (w - span) / 2;
  const mid = height / 2;
  return (
    <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label="UNMUTE" style={{ display: "block" }}>
      {BARS.map((v, i) => {
        const h = height * 0.9 * v;
        return <rect key={i} x={x0 + i * (bw + gap)} y={mid - h / 2} width={bw} height={h} rx={bw / 2} fill="#33E1DB" fillOpacity={0.85} />;
      })}
      <text x={w / 2} y={mid} dominantBaseline="central" textAnchor="middle" fill="#F2F4F8" stroke="#090A0E" strokeWidth={2} strokeLinejoin="round"
        style={{ fontFamily: UNMUTE_BRAND.font, fontWeight: 900, fontSize: height * 0.72, paintOrder: "stroke fill" }}>M</text>
    </svg>
  );
}
