import type {
  CardKind,
  PredictionCard,
  Team,
  TxLineEvent,
} from "@/types/domain";

const QUEUE_CAP = 3;

/** Deterministic card id from kind + spawn minute (no randomness). */
export function cardId(kind: CardKind, spawnedAtMinute: number): string {
  return `${kind}-${spawnedAtMinute}`;
}

function resolveGoalInWindow(windowEvents: TxLineEvent[]): "yes" | "no" {
  return windowEvents.some((e) => e.kind === "score") ? "yes" : "no";
}

function resolveCornerInWindow(windowEvents: TxLineEvent[]): "yes" | "no" {
  return windowEvents.some((e) => e.kind === "corner") ? "yes" : "no";
}

function makeNextGoalResolver(team: Team) {
  return (windowEvents: TxLineEvent[]): "yes" | "no" => {
    const nextGoal = windowEvents.find((e) => e.kind === "score");
    if (!nextGoal || nextGoal.kind !== "score") return "no";
    return nextGoal.team === team ? "yes" : "no";
  };
}

/** Most recent match_result YES-proxy; fallback 0.5 when no odds yet. */
function latestMarketProb(eventsSoFar: TxLineEvent[], fallback = 0.5): number {
  for (let i = eventsSoFar.length - 1; i >= 0; i--) {
    const e = eventsSoFar[i];
    if (e.kind === "odds" && e.market === "match_result") {
      // Open-game proxy for goal/corner windows: 1 - drawProb
      return Math.min(1, Math.max(0, 1 - e.drawProb));
    }
  }
  return fallback;
}

function inSpawnRange(marketProbAtSpawn: number): boolean {
  return marketProbAtSpawn <= 0.8 && marketProbAtSpawn >= 0.2;
}

export type OddsEvent = Extract<TxLineEvent, { kind: "odds" }>;

function maxOddsChange(prev: OddsEvent, curr: OddsEvent): number {
  return Math.max(
    Math.abs(curr.homeProb - prev.homeProb),
    Math.abs(curr.drawProb - prev.drawProb),
    Math.abs(curr.awayProb - prev.awayProb)
  );
}

function risingTeam(prev: OddsEvent, curr: OddsEvent): Team | null {
  const dHome = curr.homeProb - prev.homeProb;
  const dAway = curr.awayProb - prev.awayProb;
  if (dHome <= 0 && dAway <= 0) return null;
  return dHome >= dAway ? "home" : "away";
}

/** Build a card from a single event, or null if rules say skip. */
export function maybeSpawnCard(
  event: TxLineEvent,
  eventsSoFar: TxLineEvent[],
  prevOdds: OddsEvent | null
): PredictionCard | null {
  if (event.kind === "kickoff") {
    const marketProbAtSpawn = latestMarketProb(eventsSoFar, 0.5);
    if (!inSpawnRange(marketProbAtSpawn)) return null;
    return {
      id: cardId("goal_in_window", event.minute),
      kind: "goal_in_window",
      question: "Will there be a goal before minute 20?",
      spawnedAtMinute: event.minute,
      expiresAtMinute: 20,
      marketProbAtSpawn,
      status: "active",
      resolve: resolveGoalInWindow,
    };
  }

  if (event.kind === "odds") {
    if (!prevOdds) return null;
    if (maxOddsChange(prevOdds, event) <= 0.05) return null;
    const team = risingTeam(prevOdds, event);
    if (!team) return null;
    const marketProbAtSpawn = team === "home" ? event.homeProb : event.awayProb;
    if (!inSpawnRange(marketProbAtSpawn)) return null;
    const label = team === "home" ? "home" : "away";
    return {
      id: cardId("next_goal_by", event.minute),
      kind: "next_goal_by",
      question: `Will the ${label} team score the next goal?`,
      spawnedAtMinute: event.minute,
      expiresAtMinute: event.minute + 15,
      marketProbAtSpawn,
      status: "active",
      resolve: makeNextGoalResolver(team),
    };
  }

  if (event.kind === "corner") {
    const marketProbAtSpawn = latestMarketProb(eventsSoFar, 0.5);
    if (!inSpawnRange(marketProbAtSpawn)) return null;
    return {
      id: cardId("corner_in_window", event.minute),
      kind: "corner_in_window",
      question: "Will there be another corner in the next 5 minutes?",
      spawnedAtMinute: event.minute,
      expiresAtMinute: event.minute + 5,
      marketProbAtSpawn,
      status: "active",
      resolve: resolveCornerInWindow,
    };
  }

  return null;
}

/**
 * Pure card derivation from an event stream (spec Section 3 spawn rules).
 * Simulates active card + queue (cap 3) and expiry by match minute.
 * Card IDs are deterministic: `${kind}-${spawnedAtMinute}`.
 */
export function deriveCards(events: TxLineEvent[]): PredictionCard[] {
  const accepted: PredictionCard[] = [];
  let activeCard: PredictionCard | null = null;
  const cardQueue: PredictionCard[] = [];
  let prevOdds: OddsEvent | null = null;
  const eventsSoFar: TxLineEvent[] = [];

  function expireAndPromote(minute: number) {
    while (activeCard && minute >= activeCard.expiresAtMinute) {
      activeCard = null;
      while (cardQueue.length > 0) {
        const next = cardQueue.shift()!;
        if (minute < next.expiresAtMinute) {
          activeCard = { ...next, status: "active" };
          break;
        }
      }
    }
    for (let i = cardQueue.length - 1; i >= 0; i--) {
      if (minute >= cardQueue[i].expiresAtMinute) {
        cardQueue.splice(i, 1);
      }
    }
  }

  function enqueueOrActivate(card: PredictionCard) {
    if (activeCard === null) {
      activeCard = card;
      accepted.push(card);
      return;
    }
    if (cardQueue.length >= QUEUE_CAP) return;
    cardQueue.push(card);
    accepted.push(card);
  }

  for (const event of events) {
    expireAndPromote(event.minute);
    eventsSoFar.push(event);

    const card = maybeSpawnCard(event, eventsSoFar, prevOdds);
    if (card) enqueueOrActivate(card);

    if (event.kind === "odds") prevOdds = event;
  }

  return accepted;
}

export function windowEventsForCard(
  allEvents: TxLineEvent[],
  spawnedAtMinute: number,
  expiresAtMinute: number
): TxLineEvent[] {
  return allEvents.filter(
    (e) => e.minute > spawnedAtMinute && e.minute <= expiresAtMinute
  );
}

/** Snapshot without resolve fn — for deterministic deep equality in tests. */
export function cardSnapshot(cards: PredictionCard[]) {
  return cards.map(({ resolve: _resolve, ...rest }) => rest);
}
