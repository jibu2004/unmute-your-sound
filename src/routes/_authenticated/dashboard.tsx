import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Plus, Music4, Trash2, Loader2, RefreshCw } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { supabase } from "@/integrations/supabase/client";
import { deleteTrack } from "@/lib/tracks.functions";
import { recoverSession, sessionLost, trackMissing } from "@/lib/session-guard";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Your tracks — UNMUTE" },
      { name: "description", content: "Every track you've uploaded to UNMUTE with live analysis status." },
      { property: "og:title", content: "Your tracks — UNMUTE" },
      { property: "og:description", content: "Every track you've uploaded to UNMUTE with live analysis status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DashboardPage,
});

type Row = {
  id: string;
  title: string;
  artist_name: string | null;
  genre: string | null;
  storage_path: string | null;
  created_at: string;
  analysis_jobs: { id: string; status: string; progress: number }[];
};

function DashboardPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("tracks")
      .select("id, title, artist_name, genre, storage_path, created_at, analysis_jobs(id, status, progress)")
      .order("created_at", { ascending: false });
    if (error) setError(error.message);
    else setRows((data ?? []) as Row[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(trackId: string) {
    setDeleting(trackId);
    try {
      await deleteTrack({ data: { trackId } });
      setRows((prev) => prev?.filter((r) => r.id !== trackId) ?? null);
    } catch (err) {
      if (sessionLost(err)) {
        void recoverSession(navigate);
        return;
      }
      if (trackMissing(err)) {
        setError("This track is no longer in your library. Refreshing your list…");
        await load();
      } else {
        setError(err instanceof Error ? err.message : "Could not delete track.");
      }
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-[0.06em] text-muted-foreground">Library</div>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Your tracks</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void load()}
              className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition hover:text-foreground"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <Link
              to="/upload"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" /> New analysis
            </Link>
          </div>
        </div>

        {error && (
          <div className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {rows === null ? (
          <div className="mt-16 flex items-center justify-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : rows.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-border bg-card/40 p-12 text-center">
            <Music4 className="mx-auto h-8 w-8 text-muted-foreground" />
            <div className="mt-4 font-medium">No tracks yet</div>
            <p className="mt-1 text-sm text-muted-foreground">Upload your first track to start the analysis.</p>
            <Link
              to="/upload"
              className="mt-6 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
              <Plus className="h-4 w-4" /> Upload a track
            </Link>
          </div>
        ) : (
          <ul className="mt-8 space-y-3">
            {rows.map((row) => {
              const job = row.analysis_jobs?.[0];
              return (
                <li
                  key={row.id}
                  className="flex items-center gap-4 rounded-xl border border-border bg-card/60 p-4 transition hover:bg-card"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary ring-1 ring-primary/20">
                    <Music4 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{row.title}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {[row.artist_name, row.genre].filter(Boolean).join(" · ") || "No metadata"}
                      {!row.storage_path && " · audio missing"}
                    </div>
                  </div>
                  {job?.status === "completed" && (
                    <button
                      onClick={() => navigate({ to: "/insights", search: { phase: "processing", job: job.id } })}
                      className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs text-primary transition hover:bg-primary/20"
                    >
                      Insights
                    </button>
                  )}
                  {job && (
                    <button
                      onClick={() => navigate({ to: "/analysis/$jobId", params: { jobId: job.id } })}
                      className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition hover:text-foreground"
                    >
                      {job.status === "completed" ? "Report" : `${job.status} · ${job.progress}%`}
                    </button>
                  )}
                  <button
                    onClick={() => void remove(row.id)}
                    disabled={deleting === row.id}
                    className="rounded p-2 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    aria-label="Delete track"
                  >
                    {deleting === row.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
