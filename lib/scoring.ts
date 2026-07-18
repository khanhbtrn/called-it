import type { Pick as PlayerPick } from "@/types/domain";

export type ScoreablePick = Pick<
  PlayerPick,
  "answer" | "confidence" | "marketProbAtLock"
>;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/**
 * Pure scoring — single source of truth (spec Section 3).
 * No Date.now(), no randomness, no I/O.
 */
export function computeScore(
  pick: ScoreablePick,
  actualOutcome: "yes" | "no"
): number {
  const correct = pick.answer === actualOutcome;
  const actual = correct ? 1 : 0;
  const base = 100 * (1 - (pick.confidence - actual) ** 2);
  const edge = Math.abs(pick.confidence - pick.marketProbAtLock);
  const multiplier = Math.min(1 + edge, 2);
  const raw = Math.round(base * multiplier);
  let finalScore = correct ? raw : -raw;

  if (pick.marketProbAtLock > 0.75 || pick.marketProbAtLock < 0.25) {
    finalScore = clamp(finalScore, -30, 30);
  }

  return finalScore;
}
