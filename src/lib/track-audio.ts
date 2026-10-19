import { getTrackAudioUrl } from "./analysis.functions";
import { getAudioUrl } from "./audio-store";

/** Demo tracks never leave the browser; their ids start with this prefix. */
export const DEMO_PREFIX = "demo-";
export const isDemoTrack = (trackId: string | null | undefined) => Boolean(trackId?.startsWith(DEMO_PREFIX));

/** Playback URL for a track: local blob for demo tracks, signed storage URL otherwise. */
export async function resolveTrackAudioUrl(trackId: string): Promise<{ url: string | null }> {
  if (isDemoTrack(trackId)) return { url: getAudioUrl() };
  return getTrackAudioUrl({ data: { trackId } });
}
