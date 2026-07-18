import type { Pick, PredictionCard, TxLineEvent } from "@/types/domain";

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function ema(values: number[], alpha: number): number {
  if (values.length === 0) return 0;
  let e = values[0];
  for (let i = 1; i < values.length; i++) {
    e = alpha * values[i] + (1 - alpha) * e;
  }
  return e;
}

function latestMatchResultOdds(events: TxLineEvent[]) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.kind === "odds" && e.market === "match_result") return e;
  }
  return null;
}

/**
 * Current implied YES probability for a pick's card, from the latest odds event.
 * Mirrors spawn-time market proxies so liveDelta is meaningful.
 */
export function currentImpliedProbFor(
  card: PredictionCard,
  events: TxLineEvent[]
): number {
  const odds = latestMatchResultOdds(events);
  if (!odds) return card.marketProbAtSpawn;

  if (card.kind === "next_goal_by") {
    const team = card.question.includes("home") ? "home" : "away";
    return team === "home" ? odds.homeProb : odds.awayProb;
  }

  // goal_in_window / corner_in_window — open-game proxy
  return clamp(1 - odds.drawProb, 0, 1);
}

function findCard(
  cardId: string,
  activeCard: PredictionCard | null,
  cardQueue: PredictionCard[],
  resolvedCards: PredictionCard[]
): PredictionCard | undefined {
  if (activeCard?.id === cardId) return activeCard;
  return (
    cardQueue.find((c) => c.id === cardId) ??
    resolvedCards.find((c) => c.id === cardId)
  );
}

/**
 * Pure Read gauge — EMA(last 5 scores, α=0.4) + liveDelta, clamped ±100.
 */
export function computeReadGaugeValue(args: {
  picks: Pick[];
  events: TxLineEvent[];
  activeCard: PredictionCard | null;
  cardQueue: PredictionCard[];
  resolvedCards: PredictionCard[];
}): number {
  const scored = args.picks
    .filter((p) => p.score !== undefined)
    .map((p) => p.score as number);
  const last5 = scored.slice(-5);
  const emaPart = ema(last5, 0.4);

  const openPicks = args.picks.filter((p) => p.result === undefined);
  let liveDelta = 0;

  for (const pick of openPicks) {
    const card = findCard(
      pick.cardId,
      args.activeCard,
      args.cardQueue,
      args.resolvedCards
    );
    if (!card) continue;
    const current = currentImpliedProbFor(card, args.events);
    const sign = pick.answer === "yes" ? 1 : -1;
    liveDelta += (current - pick.marketProbAtLock) * sign * 40;
  }

  return clamp(emaPart + liveDelta, -100, 100);
}
