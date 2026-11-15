import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { producerStore, hydrateProducerEdits, onProducerEdits } from "@/lib/producer-store";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import type { AudioMetrics } from "@/lib/analysis.server";
import type { FullAnalysis } from "@/lib/analysis-types";
import { resolveTrackAudioUrl } from "@/lib/track-audio";
import { Button } from "@/components/ui/button";
import { DiagnosticCard } from "@/components/ui/diagnostic-card";
import { FindingReveal } from "@/components/ui/finding-reveal";
import { StatusPill } from "@/components/ui/status-pill";
import { WaveformTimeline } from "@/components/ui/waveform-timeline";
import { formatTime } from "@/components/TrackScrubber";
import { StemMixer } from "@/components/StemMixer";
import { barLength, ensureArrangement, refineBoundaries } from "@/lib/arrangement-fallback";

type Props = {
  audio?: AudioMetrics | null;
  result: FullAnalysis;
  trackId: string | null;
  durationSeconds: number | null;
};

/** Below 50% confidence, show the root as modal instead of hard-labelling major/minor. */
export function keyLabel(key: string | null, conf: number | null): string {
  if (!key) return "--";
  if (conf != null && conf < 50) return `${key.split(" ")[0]} Modal · ${conf}% (Modal / Low Conf.)`;
  return `${key}${conf != null ? ` · ${conf}%` : ""}`;
}
/** One scannable sentence (≤18 words) with numbers in bold. */
function Bullet({ text }: { text: string }) {
  const first = (text.match(/^.*?[.!?](\s|$)/)?.[0] ?? text).trim();
  const words = first.split(/\s+/);
  const short = words.length > 18 ? `${words.slice(0, 18).join(" ").replace(/[,;:]$/, "")}…` : first;
  const parts = short.split(/(-?\d+(?:\.\d+)?(?::\d{2})?\s?(?:dBTP|dB|LUFS|LU|BPM|Hz|kHz|%|s)?)/g);
  return <>{parts.map((x, i) => i % 2 ? <strong key={i} className="font-mono font-semibold tabular-nums text-text-lcd">{x}</strong> : x)}</>;
}

export function PhaseOneDiagnostic({ audio, result, trackId, durationSeconds }: Props) {
  const player = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(trackId));
  const [duration, setDuration] = useState(durationSeconds ?? 0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [waveform, setWaveform] = useState<number[]>([]);

  const measured = audio?.source === "browser-dsp";
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);
  const attachPlayer = useCallback((el: HTMLAudioElement | null) => { player.current = el; setAudioEl(el); }, []);
  const [overrides, setOverrides] = useState<Record<number, number>>({});
  const [labelOverrides, setLabelOverrides] = useState<Record<number, string>>({});
  const relabel = useCallback((index: number, label: string) => setLabelOverrides((prev) => ({ ...prev, [index]: label })), []);
  const autoSections = useMemo(() => {
    const raw = (audio?.sections ?? [])
      .filter((s) => Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && s.endSec > s.startSec)
      .sort((a, b) => a.startSec - b.startSec);
    const dur = Math.max(durationSeconds ?? 0, audio?.durationSeconds ?? 0, duration, ...raw.map((s) => s.endSec));
    const fallback = raw.length < 3;
    const arranged = ensureArrangement(raw, dur, audio?.hookStartSec, audio?.hookEndSec, audio?.bpm);
    return fallback ? refineBoundaries(arranged, waveform, dur, audio?.bpm) : arranged;
  }, [audio, durationSeconds, duration, waveform]);
  const sections = useMemo(() => {
    const starts = autoSections.map((s, i) => overrides[i] ?? s.startSec);
    return autoSections.map((s, i) => ({ ...s, label: labelOverrides[i] ?? s.label, startSec: starts[i], endSec: starts[i + 1] ?? s.endSec }));
  }, [autoSections, overrides, labelOverrides]);
  // Saved tags: restore once from backend/local, then persist every edit.
  const secStoreKey = `unmute:sections:${trackId ?? "local"}`;
  const [edReady, setEdReady] = useState(false);
  const restored = useRef(false);
  useEffect(() => { restored.current = false; setEdReady(false); hydrateProducerEdits(trackId).finally(() => setEdReady(true)); }, [trackId]);
  useEffect(() => {
    if (!edReady || restored.current || !autoSections.length) return;
    restored.current = true;
    try {
      const saved = JSON.parse(producerStore.getItem(secStoreKey) ?? "null") as { label: string; startSec: number }[] | null;
      if (Array.isArray(saved) && saved.length === autoSections.length) {
        const lo: Record<number, string> = {}, so: Record<number, number> = {};
        saved.forEach((s, i) => {
          if (s.label !== autoSections[i].label) lo[i] = s.label;
          if (i > 0 && Math.abs(s.startSec - autoSections[i].startSec) > 0.05) so[i] = s.startSec;
        });
        setLabelOverrides(lo); setOverrides(so);
      }
    } catch { /* ignore */ }
  }, [edReady, autoSections, secStoreKey]);
  useEffect(() => {
    if (!edReady || !restored.current || !sections.length) return;
    const payload = sections.map((s) => ({ label: s.label, startSec: s.startSec, endSec: s.endSec }));
    const json = JSON.stringify(payload);
    if (producerStore.getItem(secStoreKey) === json) return;
    try { producerStore.setItem(secStoreKey, json); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("unmute:sections", { detail: { trackId } }));
  }, [sections, trackId, edReady, secStoreKey]);
  const timelineEnd = Math.max(duration, durationSeconds ?? 0, ...sections.map((s) => s.endSec), 1);
  const bar = barLength(audio?.bpm);
  const moveBoundary = useCallback((index: number, sec: number | null, free = false) => {
    setOverrides((prev) => {
      const next = { ...prev };
      if (sec == null) { delete next[index]; return next; }
      const lo = (sections[index - 1]?.startSec ?? 0) + bar;
      const hi = (sections[index + 1]?.startSec ?? timelineEnd) - bar;
      const snapped = free ? sec : Math.round(sec / bar) * bar;
      next[index] = Math.max(lo, Math.min(hi, snapped));
      return next;
    });
  }, [sections, bar, timelineEnd]);

  useEffect(() => {
    let active = true;
    if (!trackId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    resolveTrackAudioUrl(trackId).then((signed) => {
      if (active) setUrl(signed.url);
    }).catch(() => {
      if (active) setAudioError("Audio is unavailable right now.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [trackId]);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const controller = new AbortController();
    let context: AudioContext | undefined;
    const closeContext = () => {
      const current = context;
      context = undefined;
      if (current && current.state !== "closed") void current.close().catch(() => {});
    };
    (async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok || cancelled) return;
        context = new AudioContext();
        const decoded = await context.decodeAudioData(await response.arrayBuffer());
        const channel = decoded.getChannelData(0);
        const count = 180;
        const values = Array.from({ length: count }, (_, i) => {
          const from = Math.floor(i * channel.length / count);
          const to = Math.floor((i + 1) * channel.length / count);
          const stride = Math.max(1, Math.floor((to - from) / 120));
          let peak = 0;
          for (let j = from; j < to; j += stride) peak = Math.max(peak, Math.abs(channel[j]));
          return peak;
        });
        if (!cancelled) setWaveform(values);
      } catch {
        if (!cancelled) setWaveform([]);
      } finally {
        closeContext();
      }
    })();
    return () => { cancelled = true; controller.abort(); closeContext(); };
  }, [url]);

  const activeIndex = sections.findIndex((s) => time >= s.startSec && time < s.endSec);
  const section = sections[activeIndex] ?? null;
  const previewSection = sections[hovered ?? activeIndex] ?? null;
  // A legacy value of 1 is ambiguous (a fractional scale or 1/100). Do not relabel it as 82/100.
  const energy = audio?.energy != null && Number.isInteger(audio.energy) && audio.energy >= 0 && audio.energy <= 100 ? audio.energy : null;

  function seek(t: number) {
    const el = player.current;
    const next = Math.max(0, Math.min(t, el?.duration && Number.isFinite(el.duration) ? el.duration : timelineEnd));
    setTime(next);
    if (el) el.currentTime = next;
  }

  async function play() {
    if (!player.current || !url) return;
    try {
      await player.current.play();
      setAudioError(null);
    } catch {
      setAudioError("Playback could not start. Try pressing play again.");
    }
  }

  function selectSection(index: number) {
    const s = sections[index];
    if (!s) return;
    setExpanded(false);
    seek(s.startSec);
    void play();
  }

  const inferred = [
    { label: "BPM", value: audio?.bpm != null && Number.isFinite(audio.bpm) ? String(Math.round(audio.bpm)) : "--" },
    { label: "Key", value: keyLabel(audio?.musicalKey ?? null, audio?.keyConfidence ?? null) },
    { label: "Energy", value: energy != null ? `${energy} / 100` : "--", meter: energy },
    { label: "Mood", value: audio?.mood || (result.source === "signal-only" ? "--" : result.phase1.moodSignature?.join(" · ") || "--") },
  ];

  return (
    <div className="space-y-8 bg-surface-base text-text-lcd">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-surface-border pb-5">
        <div>
          <p className="font-mono text-xs uppercase text-accent-cyan">01 / Sonic diagnostic</p>
          <h2 className="mt-2 text-[28px] font-bold leading-tight">Inside the recording</h2>
        </div>
        <span className="font-mono text-xs text-text-muted-steel">SIGNAL / ANALYSIS</span>
      </header>

      <DiagnosticCard label="UNMUTE / DIAGNOSTIC DISPLAY" status="AI + DSP" primaryLabel="AI inferred profile" secondaryLabel="Measured audio metrics"
        primary={
          <>
            <div className="mb-5 flex items-center justify-between gap-3">
              <h3 className="font-mono text-xs uppercase text-text-lcd">{audio?.bpm != null || audio?.musicalKey ? "Musical profile" : "AI Inferred Profile"}</h3>
             <StatusPill appearance="inline">{audio?.bpm != null || audio?.musicalKey ? "MEASURED · MOOD IS RULE-BASED" : measured ? "RE-RUN TO MEASURE" : "NOT A DSP MEASUREMENT"}</StatusPill>
            </div>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-surface-border bg-surface-border">
              {inferred.map((item) => (
                <div key={item.label} className="min-h-24 bg-surface-panel p-4">
                  <div className="font-mono text-xs uppercase text-text-muted-steel">{item.label}</div>
                  <div className="mt-3 break-words font-mono text-lg leading-snug text-text-lcd md:text-xl">{item.value}</div>
                   {item.label === "Energy" && <><div role="meter" aria-label="AI-inferred energy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.meter ?? undefined} aria-valuetext={item.meter == null ? "Unscored" : `${item.meter} out of 100`} className="mt-3 h-1 overflow-hidden bg-surface-border"><div className="h-full bg-accent-cyan" style={{ width: `${item.meter ?? 0}%` }} /></div>{item.meter == null ? <span className="mt-1 block font-mono text-xs text-text-muted-steel">Re-run analysis to measure</span> : <span className="mt-1 block font-mono text-xs text-text-muted-steel">From integrated loudness</span>}</>}
                </div>
              ))}
            </div>
            <div className="mt-5 border-t border-surface-border pt-4">
              <div className="font-mono text-xs uppercase text-text-muted-steel">Genre DNA · AI reading</div>
              <p className="mt-2 text-sm leading-relaxed text-text-lcd">{result.phase1.genreReading.verdict || "--"}</p>
            </div>
          </>
        }
        secondary={
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-xs uppercase text-text-lcd">Measured Audio</h3>
              <StatusPill>{measured ? "BROWSER SIGNAL ANALYSIS" : "Requires audio DSP pass"}</StatusPill>
            </div>
            <div className="divide-y divide-surface-border border-y border-surface-border">
              {[["Integrated LUFS estimate", "LUFS", measured && audio.integratedLufs != null ? String(audio.integratedLufs) : "--"], ["Sample peak", "dBFS", measured ? String(audio.samplePeakDbfs) : "--"], ["True Peak", "dBTP", measured && audio.truePeakDbtp != null ? String(audio.truePeakDbtp) : "--"]].map(([label, unit, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-5">
                  <span className="text-xs text-text-muted-steel">{label}</span>
                  <span className="font-mono text-xl tabular-nums text-text-lcd">{value} <span className="text-xs text-text-muted-steel">{unit}</span></span>
                </div>
              ))}
            </div>
            {audio?.spectrum && <div className="mt-5">
              <div className="font-mono text-xs uppercase text-text-muted-steel">Spectral balance · measured</div>
              <div className="mt-3 space-y-2">
                {([["Sub 20–60 Hz", audio.spectrum.subPct], ["Bass 60–250 Hz", audio.spectrum.bassPct], ["Mid 250 Hz–4 kHz", audio.spectrum.midPct], ["High 4–20 kHz", audio.spectrum.highPct]] as const).map(([label, v]) => (
                  <div key={label} className="grid grid-cols-[110px_1fr_48px] items-center gap-3 text-xs">
                    <span className="text-text-muted-steel">{label}</span>
                    <div className="h-1.5 overflow-hidden bg-surface-border"><div className="h-full bg-accent-cyan" style={{ width: `${v}%` }} /></div>
                    <span className="text-right font-mono tabular-nums text-text-lcd">{v}%</span>
                  </div>
                ))}
              </div>
            </div>}
          </>
        }
      />

      {(audio?.mir || result.mixChecks?.length) && <section aria-label="Mix checks" className="rounded-md border border-surface-border bg-surface-panel p-4 shadow-sm md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="text-lg font-semibold">Mix checks</h3><p className="mt-1 text-xs text-text-muted-steel">Pass or fix is decided by measured math only. The AI just explains flagged items.</p></div>
          <StatusPill>MEDIAN TRACK DNA · LOUDEST 15% EXCLUDED</StatusPill>
        </div>
        {audio?.mir && <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-surface-border bg-surface-border sm:grid-cols-4">
          {([["Median crest", `${audio.mir.global_track_dna.median_crest_factor_db} dB`], ["Low-end hits / s", String(audio.mir.global_track_dna.percussive_onset_rate)], ["Vocal-mid ratio", String(audio.mir.global_track_dna.vocal_midrange_ratio)], ["Sub correlation", audio.mir.global_track_dna.sub_stereo_correlation != null ? String(audio.mir.global_track_dna.sub_stereo_correlation) : "--"], ["Brightness", `${audio.mir.global_track_dna.tonal_brightness_centroid_hz} Hz`], ["Hook window", `${formatTime(audio.mir.peak_and_hook_events.hook_window[0])}–${formatTime(audio.mir.peak_and_hook_events.hook_window[1])}`], ["Hook surge", `${audio.mir.peak_and_hook_events.hook_surge_delta_db} dB`], ["Masking band", audio.mir.peak_and_hook_events.masking_alert_band?.replace(/_/g, " ") ?? "None"]] as const).map(([label, value]) => (
            <div key={label} className="bg-surface-panel p-3"><div className="font-mono text-xs uppercase text-text-muted-steel">{label}</div><div className="mt-1 font-mono text-sm tabular-nums text-text-lcd">{value}</div></div>
          ))}
        </div>}
        {result.mixChecks?.length ? <MixCheckList checks={result.mixChecks} /> : <p className="text-sm text-text-muted-steel">Re-run the analysis to get pass/fix checks for this track.</p>}
      </section>}

       {result.signal && <section aria-label="Signal interpretation" className="border-y border-surface-border py-5">
         <ul className="grid gap-3 md:grid-cols-3">
           {([["Timing", result.signal.timing], ["Dynamics", result.signal.dynamics], ["Level structure", result.signal.structure]] as const).filter(([, v]) => v).map(([label, value]) => <li key={label} className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-cyan" /><div><h3 className="font-mono text-xs uppercase text-accent-cyan">{label}</h3><p className="mt-1 text-[15px] leading-[1.55] text-text-body"><Bullet text={value} /></p></div></li>)}
         </ul>
       </section>}

      <section aria-label="Sonic arrangement timeline">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div><h3 className="text-lg font-semibold">Sonic timeline</h3><p className="mt-1 text-xs text-text-muted-steel">{measured ? "Segments mark estimated level changes, not confirmed musical sections or transients." : "Arrangement positions are AI-inferred; markers indicate section transitions, not measured transients."}</p></div>
          <div className="flex flex-wrap items-center gap-3">{result.hook?.endSec > result.hook?.startSec && <button type="button" onClick={() => { seek(result.hook.startSec); void play(); }} className="rounded-sm border border-accent-amber/50 px-2 py-1 font-mono text-xs uppercase text-accent-amber hover:bg-accent-amber/10">Primary hook · {formatTime(result.hook.startSec)}–{formatTime(result.hook.endSec)}</button>}<span className="font-mono text-xs tabular-nums text-text-muted-steel">{formatTime(time)} / {formatTime(duration || timelineEnd)}</span></div>
        </div>
        <div className="rounded-md border border-surface-border bg-surface-panel p-4 md:p-6">
          {url && <audio ref={attachPlayer} src={url} crossOrigin="anonymous" preload="metadata" playsInline onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => setAudioError("Audio couldn't be loaded. Try reloading this report.")} />}
          <div className="mb-4 flex items-center gap-3">
            <Button type="button" size="icon" title={playing ? "Pause" : "Play"} aria-label={playing ? "Pause" : "Play"} disabled={!url} onClick={() => { if (playing) player.current?.pause(); else void play(); }} className="h-10 w-10 shrink-0 bg-accent-cyan text-surface-base hover:bg-accent-cyan/80 disabled:opacity-40">{playing ? <Pause /> : <Play />}</Button>
            <Button type="button" size="icon" variant="ghost" title={muted ? "Unmute" : "Mute"} aria-label={muted ? "Unmute" : "Mute"} disabled={!url} onClick={() => { setMuted((value) => { if (player.current) player.current.muted = !value; return !value; }); }} className="h-10 w-10 shrink-0 text-text-muted-steel hover:bg-surface-border hover:text-text-lcd">{muted ? <VolumeX /> : <Volume2 />}</Button>
            <input type="range" aria-label="Scrub audio" min={0} max={Math.max(1, duration || timelineEnd)} step={0.1} value={Math.min(time, duration || timelineEnd)} onChange={(e) => seek(Number(e.target.value))} className="studio-range min-w-0 flex-1 cursor-pointer accent-accent-cyan" />
          </div>
          {audioError && <p role="alert" className="mb-3 text-xs text-accent-amber">{audioError}</p>}
          {!url && !audioError && <p className="mb-3 text-xs text-text-muted-steel">{loading ? "Loading audio…" : "Audio is unavailable for this report."}</p>}
           <div className="flex min-h-10 flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-surface-border py-2 font-mono text-xs" aria-live="polite">
             <span className="text-text-lcd">{previewSection?.label ?? "Arrangement"}</span>
             <span className="text-accent-amber">{previewSection ? `${formatTime(previewSection.startSec)}–${formatTime(previewSection.endSec)}` : "Select a section"}</span>
           </div>
            <WaveformTimeline waveform={waveform} sections={sections} time={time} timelineEnd={timelineEnd} activeIndex={activeIndex} onSelectSection={selectSection} onHoverSection={setHovered} onMoveBoundary={moveBoundary} onRelabel={relabel} />
            <StemMixer audio={audioEl} playing={playing} />
        </div>
      </section>

      <FindingReveal
        category={section ? `${section.label} / ${formatTime(section.startSec)}–${formatTime(section.endSec)}` : "Track finding"}
        takeaway={section?.note || result.phase1.theme}
        explanation={section ? `${measured ? "Browser-detected level segment" : "AI-inferred arrangement"}: ${section.label} from ${formatTime(section.startSec)} to ${formatTime(section.endSec)}. ${audio?.productionNotes || result.phase1.producerNote}` : audio?.productionNotes || result.phase1.producerNote}
        expanded={expanded}
        onExpandedChange={setExpanded}
      />
      {result.telemetry && <div className="border-t border-surface-border pt-5"><StatusPill tone="amber">PIT WALL / {measured ? "LEVEL SEGMENT" : "ARRANGEMENT"} {result.telemetry.critical_flag.timestamp}</StatusPill><p className="mt-3 text-base text-text-lcd">{result.telemetry.critical_flag.headline}</p><p className="mt-2 text-sm text-text-muted-steel">{result.telemetry.critical_flag.tactical_action}</p><p className="mt-2 text-xs text-text-muted-steel">{measured ? "AI-selected level boundary; not a confirmed musical section or clipping event." : "AI-selected section transition; not a measured volume drop."}</p></div>}
    </div>
  );
}
function MixCheckList({ checks }: { checks: import("@/lib/analysis-types").MixCheck[] }) {
  const [all, setAll] = useState(false);
  const fixes = checks.filter(c => c.status === "fix");
  const rest = checks.filter(c => c.status !== "fix");
  const row = (c: import("@/lib/analysis-types").MixCheck) => (
    <li key={c.flag} className="grid gap-2 py-4 md:grid-cols-[200px_1fr_1fr] md:gap-4">
      <div><StatusPill tone={c.status === "fix" ? "amber" : undefined}>{c.status === "fix" ? "MIX FIX" : c.status === "pass" ? "RELEASE-READY / PASS" : "UNMEASURED"}</StatusPill><p className="mt-2 text-sm text-text-lcd">{c.label}</p><p className="font-mono text-xs tabular-nums text-text-muted-steel">{c.cited_value}</p></div>
      <div><p className="font-mono text-xs uppercase text-text-muted-steel">For the artist</p><p className="mt-1 text-sm leading-[1.55] text-text-body">{c.artist_summary}</p></div>
      <div><p className="font-mono text-xs uppercase text-text-muted-steel">For the engineer</p><p className="mt-1 font-mono text-sm text-text-body">{c.engineer_daw_spec}</p></div>
    </li>
  );
  return <>
    {fixes.length > 0 ? <ul className="divide-y divide-surface-border border-y border-surface-border">{fixes.map(row)}</ul> : <p className="text-sm text-text-body">No mix fixes needed — every measured check passed.</p>}
    {rest.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Passed checks">
      <span className="font-mono text-xs uppercase text-text-muted-steel">Passed</span>
      {rest.map(c => <span key={c.flag} className={`rounded-sm border px-2 py-1 font-mono text-xs tabular-nums ${c.status === "pass" ? "border-accent-cyan/40 text-accent-cyan" : "border-surface-border text-text-muted-steel"}`}>{c.status === "pass" ? "✓" : "–"} {c.label} ({c.cited_value})</span>)}
      <button type="button" onClick={() => setAll(v => !v)} className="ml-auto font-mono text-xs uppercase text-text-muted-steel underline-offset-4 hover:text-text-lcd hover:underline">{all ? "Hide details" : `Show all ${checks.length} checks`}</button>
    </div>}
    {all && rest.length > 0 && <ul className="mt-3 divide-y divide-surface-border border-y border-surface-border">{rest.map(row)}</ul>}
  </>;
}
