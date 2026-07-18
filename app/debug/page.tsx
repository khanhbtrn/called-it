"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { useMatchStore } from "@/store/match";
import type { Match } from "@/types/domain";

function formatClock(minute: number): string {
  const totalSeconds = Math.max(0, Math.floor(minute * 60));
  const mm = Math.floor(totalSeconds / 60);
  const ss = totalSeconds % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

export default function DebugPage() {
  const [loadError, setLoadError] = useState<string | null>(null);
  const match = useMatchStore((s) => s.match);
  const currentMinute = useMatchStore((s) => s.currentMinute);
  const speed = useMatchStore((s) => s.speed);
  const status = useMatchStore((s) => s.status);
  const events = useMatchStore((s) => s.events);
  const loadReplay = useMatchStore((s) => s.loadReplay);
  const start = useMatchStore((s) => s.start);
  const pause = useMatchStore((s) => s.pause);
  const resume = useMatchStore((s) => s.resume);
  const setSpeed = useMatchStore((s) => s.setSpeed);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/data/final-replay.json");
        if (!res.ok) throw new Error(`Failed to load replay (${res.status})`);
        const data = (await res.json()) as Match;
        if (!cancelled) loadReplay(data);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load replay");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadReplay]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold">Debug — Replay clock</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Temporary page for Step 2 verification. Delete before submission.
        </p>
      </div>

      {loadError && (
        <p className="text-sm text-destructive">{loadError}</p>
      )}

      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {match ? `${match.home.short} vs ${match.away.short}` : "Loading…"}
            </p>
            <p className="mt-1 font-mono text-4xl font-semibold tabular-nums text-[#00D68F]">
              {formatClock(currentMinute)}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Status: <span className="text-foreground">{status}</span>
              {" · "}
              Events fired: <span className="text-foreground">{events.length}</span>
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              {([1, 4, 8] as const).map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={speed === s ? "default" : "outline"}
                  onClick={() => setSpeed(s)}
                  className={speed === s ? "bg-[#00D68F] text-[#0a0f0d]" : ""}
                >
                  {s}x
                </Button>
              ))}
            </div>
            <div className="flex gap-2">
              {(status === "idle" || status === "finished") && (
                <Button size="sm" onClick={start}>
                  Start
                </Button>
              )}
              {status === "playing" && (
                <Button size="sm" variant="outline" onClick={pause}>
                  Pause
                </Button>
              )}
              {status === "paused" && (
                <Button size="sm" onClick={resume}>
                  Resume
                </Button>
              )}
              {status === "finished" && (
                <Button size="sm" variant="outline" onClick={start}>
                  Run again
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">
          Fired events (in order)
        </h2>
        <ul className="max-h-[50vh] space-y-1 overflow-y-auto font-mono text-xs">
          {events.length === 0 && (
            <li className="text-muted-foreground">No events yet. Press Start.</li>
          )}
          {events.map((event, i) => (
            <li key={`${event.kind}-${event.minute}-${i}`} className="text-foreground">
              <span className="text-muted-foreground">
                {String(event.minute).padStart(2, "0")}′
              </span>{" "}
              <span className="text-[#00D68F]">{event.kind}</span>
              {"team" in event ? ` · ${event.team}` : ""}
              {"scorer" in event && event.scorer ? ` · ${event.scorer}` : ""}
              {"color" in event ? ` · ${event.color}` : ""}
              {event.kind === "odds"
                ? ` · H${event.homeProb.toFixed(2)} D${event.drawProb.toFixed(2)} A${event.awayProb.toFixed(2)}`
                : ""}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
