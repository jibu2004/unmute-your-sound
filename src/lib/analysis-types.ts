// Shared analysis result types (client-safe, no runtime code).

export type Phase1Result = {
  theme: string;
  genreReading: { aligned: boolean; verdict: string };
  lyricsInsight: { tone: string; subject: string; message: string; hooks: string[] };
  moodSignature: string[];
  producerNote: string;
};

export type HookAnalysis = {
  hookLine: string;
  startSec: number;
  endSec: number;
  hookScore: number; // 0-100
  replayPotential: number; // 0-100
  reason: string;
};

export type AudienceCluster = {
  name: string;
  ageRange: string;
  affinity: number; // 0-100
  description: string;
};

export type AudienceAnalysis = {
  primaryListener: string;
  engagementPrediction: number; // 0-100
  clusters: AudienceCluster[];
};

export type PlatformFit = {
  platform: "Spotify" | "YouTube" | "TikTok" | "Instagram Reels" | "SoundCloud" | "Apple Music" | "Club / DJ sets";
  score: number; // 0-100
  reason: string;
  projectedReach: string; // human label e.g. "10k–50k"
};

export type PlatformAnalysis = {
  bestPlatform: string;
  releaseStrategy: string;
  fits: PlatformFit[];
};

export type Improvement = {
  area: "Lyrical clarity" | "Emotional consistency" | "Arrangement" | "Pacing" | "Vocal delivery" | "Mix balance" | "Frequency balance";
  suggestion: string;
  priority: "low" | "medium" | "high";
};

export type ConsistencyStrategy = {
  uploadFrequency: string;
  retentionTip: string;
  releaseCadence: string;
  growthInsight: string;
};

export type FullAnalysis = {
  source?: "signal-only";
  signal?: { dynamics: string; loudness: string; timing: string; structure: string };
  cards?: InsightCard[];
  mixChecks?: MixCheck[];
  telemetry?: {
    release_score: number | null;
    critical_flag: { timestamp: string; headline: string; tactical_action: string };
    platform_fit: { platform: string; hook_window: string; rationale: string };
  };
  phase1: Phase1Result;
  hook: HookAnalysis;
  audience: AudienceAnalysis;
  platforms: PlatformAnalysis;
  improvements: Improvement[];
  consistency: ConsistencyStrategy;
};

export type InsightCard = {
  metric: string; // payload key cited
  cited_value: string; // exact value + unit, e.g. "-8.1 LUFS"
  observation: string;
  inference: string;
  action: string;
  artist_summary?: string;
  engineer_daw_spec?: string;
};

export type MixCheck = {
  /** Measured centre frequency for spectral flags (Hz). */
  center_hz?: number | null;
  flag: "clipping_risk" | "low_mid_mud" | "over_compressed" | "sub_phase_issue" | "lead_masking_at_hook";
  label: string;
  status: "fix" | "pass" | "unmeasured";
  cited_value: string;
  artist_summary: string;
  engineer_daw_spec: string;
};
