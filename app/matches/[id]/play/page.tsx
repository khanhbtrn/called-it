"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

import { PredictionCard } from "@/components/PredictionCard";
import { ReadGauge } from "@/components/ReadGauge";
import { Button } from "@/components/ui/button";
import {
  currentStreak,
  formatMatchClock,
  liveScoreFromEvents,
  useMatchStore,
} from "@/store/match";
import type { Match } from "@/types/domain";

const EASE = [0.25, 0.1, 0.25, 1] as const;

function PlayScreen() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const mode = searchParams.get("mode") ?? "replay";
  const matchId = params.id;

  const match = useMatchStore((s) => s.match);
  const currentMinute = useMatchStore((s) => s.currentMinute);
  const speed = useMatchStore((s) => s.speed);
  const status = useMatchStore((s) => s.status);
  const events = useMatchStore((s) => s.events);
  const activeCard = useMatchStore((s) => s.activeCard);
  const picks = useMatchStore((s) => s.picks);
  const totalScore = useMatchStore((s) => s.totalScore);
  const lastToast = useMatchStore((s) => s.lastToast);
  const readGaugeValue = useMatchStore((s) => s.readGaugeValue);
  const oddsPulseSeq = useMatchStore((s) => s.oddsPulseSeq);
  const loadReplay = useMatchStore((s) => s.loadReplay);
  const start = useMatchStore((s) => s.start);
  const pause = useMatchStore((s) => s.pause);
  const resume = useMatchStore((s) => s.resume);
  const setSpeed = useMatchStore((s) => s.setSpeed);
  const lockPick = useMatchStore((s) => s.lockPick);
  const clearSession = useMatchStore((s) => s.clearSession);

  const startedRef = useRef(false);
  const redirectedRef = useRef(false);

  useEffect(() => {
    if (mode !== "replay") return;
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch("/data/final-replay.json");
        if (!res.ok) throw new Error("Failed to load replay");
        const data = (await res.json()) as Match;
        if (cancelled) return;
        loadReplay({ ...data, id: matchId || data.id });
        if (!startedRef.current) {
          startedRef.current = true;
          start();
        }
      } catch (err) {
        console.error(err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode, matchId, loadReplay, start]);

  useEffect(() => {
    if (status !== "finished" || redirectedRef.current) return;
    redirectedRef.current = true;
    const t = setTimeout(() => {
      router.push(`/matches/${matchId}/report`);
    }, 2000);
    return () => clearTimeout(t);
  }, [status, matchId, router]);

  const scoreline = liveScoreFromEvents(events);
  const streak = currentStreak(picks);
  const displayScore = Math.max(-99999, Math.min(99999, totalScore));

  return (
    <div className="relative mx-auto flex min-h-full w-full max-w-lg flex-1 flex-col px-4 pb-8 pt-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <Link
            href="/"
            onClick={() => clearSession()}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            ← Back
          </Link>
          <h1 className="mt-1 text-xl font-bold tracking-tight">
            {match
              ? `${match.home.short} ${scoreline.home}–${scoreline.away} ${match.away.short}`
              : "…"}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono text-lg text-[#00D68F]">
              {formatMatchClock(currentMinute)}
            </span>
            <span className="rounded bg-secondary px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              REPLAY {speed}x
            </span>
          </div>
        </div>

        <div className="text-right">
          <p className="text-xs text-muted-foreground">Score</p>
          <p className="font-mono text-2xl font-semibold tabular-nums">
            {displayScore > 0 ? `+${displayScore}` : displayScore}
          </p>
          <p className="text-xs text-muted-foreground">Streak {streak}</p>
        </div>
      </header>

      <div className="mt-4">
        <ReadGauge value={readGaugeValue} oddsPulseSeq={oddsPulseSeq} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {([1, 4, 8] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={speed === s ? "default" : "outline"}
            className={speed === s ? "bg-[#00D68F] text-[#0a0f0d]" : ""}
            onClick={() => setSpeed(s)}
          >
            {s}x
          </Button>
        ))}
        {status === "playing" && (
          <Button size="sm" variant="outline" onClick={pause}>
            Pause
          </Button>
        )}
        {status === "paused" && (
          <Button size="sm" variant="outline" onClick={resume}>
            Resume
          </Button>
        )}
      </div>

      <div className="mt-6 flex flex-1 flex-col">
        <AnimatePresence mode="wait">
          {activeCard ? (
            <motion.div
              key={activeCard.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <PredictionCard
                card={activeCard}
                currentMinute={currentMinute}
                onLock={(answer, confidence) =>
                  lockPick(activeCard.id, answer, confidence)
                }
              />
            </motion.div>
          ) : (
            <motion.div
              key="watch"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-16 text-center"
            >
              <p className="text-lg font-medium text-foreground">
                {status === "finished"
                  ? "Full time — wrapping up…"
                  : "Watching the match…"}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Next card when the market moves
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {lastToast && (
          <motion.div
            key={lastToast.id}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.32, ease: EASE }}
            className={`pointer-events-none fixed inset-x-0 bottom-6 z-50 mx-auto w-fit rounded-full px-4 py-2 text-sm font-semibold shadow-lg ${
              lastToast.points >= 0
                ? "bg-[#00D68F] text-[#0a0f0d]"
                : "bg-red-500 text-white"
            }`}
          >
            {lastToast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function PlayPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center text-muted-foreground">
          Loading match…
        </div>
      }
    >
      <PlayScreen />
    </Suspense>
  );
}
