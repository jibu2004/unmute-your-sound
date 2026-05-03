import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Search, Waves } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

export const Route = createFileRoute("/history")({
  head: () => ({
    meta: [
      { title: "History — UNMUTE" },
      { name: "description", content: "Your previously analyzed tracks." },
    ],
  }),
  component: History,
});

const TRACKS = [
  { title: "Midnight Drive", genre: "Lo-fi", score: 88, reach: "62K", platform: "Spotify" },
  { title: "Neon Pulse", genre: "Electronic", score: 76, reach: "41K", platform: "Reels" },
  { title: "Slow Sundays", genre: "R&B", score: 81, reach: "55K", platform: "Spotify" },
  { title: "Run Through", genre: "Hip-Hop", score: 72, reach: "33K", platform: "YouTube" },
  { title: "Glasshouse", genre: "Indie", score: 69, reach: "21K", platform: "Spotify" },
];

const FILTERS = ["All", "Spotify", "Reels", "YouTube"];

function History() {
  const [q, setQ] = useState("");
  const [f, setF] = useState("All");

  const list = TRACKS.filter(
    (t) =>
      (f === "All" || t.platform === f) &&
      (q === "" || t.title.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="anim-fade-up flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Library</div>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">History</h1>
          </div>
          <div className="flex flex-1 items-center gap-2 md:max-w-md">
            <label className="flex flex-1 items-center gap-2 rounded-md border border-border bg-card px-3 py-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search tracks…"
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </label>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {FILTERS.map((it) => (
            <button
              key={it}
              onClick={() => setF(it)}
              className={`rounded-full border px-3 py-1 text-xs ${
                f === it
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {it}
            </button>
          ))}
        </div>

        <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-card/40">
          <table className="w-full text-sm">
            <thead className="bg-surface/60 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3 text-left font-medium">Track</th>
                <th className="px-5 py-3 text-left font-medium">Genre</th>
                <th className="px-5 py-3 text-right font-medium">Score</th>
                <th className="px-5 py-3 text-right font-medium">Reach</th>
                <th className="px-5 py-3 text-left font-medium">Best platform</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.map((t, i) => (
                <tr
                  key={t.title}
                  className={`border-t border-border/60 transition-colors hover:bg-surface/40 ${
                    i === 0 ? "border-t-0" : ""
                  }`}
                >
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/20">
                        <Waves className="h-4 w-4 text-primary" />
                      </div>
                      <span className="font-medium">{t.title}</span>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-muted-foreground">{t.genre}</td>
                  <td className="px-5 py-4 text-right font-mono text-highlight">{t.score}</td>
                  <td className="px-5 py-4 text-right font-mono text-muted-foreground">{t.reach}</td>
                  <td className="px-5 py-4">{t.platform}</td>
                  <td className="px-5 py-4 text-right">
                    <Link
                      to="/insights"
                      className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-accent"
                    >
                      View Insights
                    </Link>
                  </td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-muted-foreground">
                    No tracks match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
