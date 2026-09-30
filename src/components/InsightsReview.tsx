import { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { refineAnalysis, type StoredAnalysis } from "@/lib/analysis.functions";

const PLATFORMS = ["Spotify", "TikTok", "YouTube", "Instagram", "Apple Music", "SoundCloud"] as const;

type Details = {
  artistName: string; genre: string; targetAudience: string; targetPlatforms: string[];
  releaseGoal: string; referenceTracks: string; lyrics: string; artistIntention: string;
};

function detailsFrom(data: StoredAnalysis): Details {
  return {
    artistName: data.artistName ?? "", genre: data.genre ?? "",
    targetAudience: data.targetAudience ?? "", targetPlatforms: data.targetPlatforms ?? [],
    releaseGoal: data.releaseGoal ?? "", referenceTracks: data.referenceTracks ?? "",
    lyrics: data.lyrics ?? "", artistIntention: data.artistIntention ?? "",
  };
}

export function InsightsReview({ data, onUpdated }: { data: StoredAnalysis; onUpdated: (data: StoredAnalysis) => void }) {
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState<Details>(() => detailsFrom(data));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setDetails(detailsFrom(data));
  }, [data.jobId]);

  function set(field: keyof Details, value: string) {
    setDetails((old) => ({ ...old, [field]: value }));
    setSaved(false);
  }

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const response = await refineAnalysis({ data: { jobId: data.jobId, ...details, targetPlatforms: details.targetPlatforms as (typeof PLATFORMS)[number][] } });
      if (!response.updated) {
        setError(response.error || "Gemini is unavailable. Your report is unchanged; please retry.");
        return;
      }
      onUpdated(response.updated);
      setSaved(true);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refine this analysis. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-8 border-y border-border py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Your perspective</h2>
           <p className="mt-1 text-sm text-muted-foreground">The first reading uses measured audio levels, not a full listen. Add your goals or lyrics to refine the report.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="refine-details">
          {open ? <ChevronUp /> : <ChevronDown />} {open ? "Hide details" : "Refine analysis"}
        </Button>
      </div>
      {saved && <p className="mt-3 flex items-center gap-2 text-sm text-primary"><Check className="h-4 w-4" /> Report updated with your perspective.</p>}
      {open && (
        <div id="refine-details" className="mt-6 space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Artist name" value={details.artistName} onChange={(v) => set("artistName", v)} placeholder="Your artist name" />
            <Input label="Genre correction" value={details.genre} onChange={(v) => set("genre", v)} placeholder="What genre would you call it?" />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Intended audience" value={details.targetAudience} onChange={(v) => set("targetAudience", v)} placeholder="Who do you hope to reach?" />
            <Input label="Reference artists / tracks" value={details.referenceTracks} onChange={(v) => set("referenceTracks", v)} placeholder="Sounds that inspired you" />
          </div>
          <div>
            <span className="block text-xs uppercase text-muted-foreground">Target platforms</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {PLATFORMS.map((platform) => (
                <Button key={platform} type="button" size="sm" variant={details.targetPlatforms.includes(platform) ? "default" : "outline"}
                  aria-pressed={details.targetPlatforms.includes(platform)}
                  onClick={() => { setDetails((old) => ({ ...old, targetPlatforms: old.targetPlatforms.includes(platform) ? old.targetPlatforms.filter((v) => v !== platform) : [...old.targetPlatforms, platform] })); setSaved(false); }}>
                  {platform}
                </Button>
              ))}
            </div>
          </div>
          <TextArea label="Artist intention" value={details.artistIntention} onChange={(v) => set("artistIntention", v)} placeholder="What should the track make people feel or do?" />
          <TextArea label="Release goal" value={details.releaseGoal} onChange={(v) => set("releaseGoal", v)} placeholder="What do you want this release to achieve?" />
          <TextArea label="Lyrics / hook lines" value={details.lyrics} onChange={(v) => set("lyrics", v)} placeholder="Optional — paste exact words to improve lyric and hook quotes" rows={5} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="button" disabled={saving} onClick={() => void submit()}>
            {saving ? <Loader2 className="animate-spin" /> : <Check />} {saving ? "Refining…" : "Save and refine report"}
          </Button>
        </div>
      )}
    </section>
  );
}

function Input({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="block text-xs uppercase text-muted-foreground">{label}<input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="mt-2 block w-full rounded-md border border-border bg-card px-3 py-2 text-sm normal-case text-foreground outline-none focus:ring-2 focus:ring-primary/40" /></label>;
}

function TextArea({ label, value, onChange, placeholder, rows = 2 }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; rows?: number }) {
  return <label className="block text-xs uppercase text-muted-foreground">{label}<textarea value={value} rows={rows} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="mt-2 block w-full rounded-md border border-border bg-card px-3 py-2 text-sm normal-case text-foreground outline-none focus:ring-2 focus:ring-primary/40" /></label>;
}