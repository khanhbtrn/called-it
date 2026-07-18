import { create } from "zustand";

import { computeReadGaugeValue } from "@/lib/readGauge";
import { computeScore } from "@/lib/scoring";
import {
  maybeSpawnCard,
  windowEventsForCard,
  type OddsEvent,
} from "@/lib/spawner";
import type {
  Match,
  MatchSession,
  Pick,
  PredictionCard,
  TxLineEvent,
} from "@/types/domain";

const TICK_MS = 100;
const QUEUE_CAP = 3;

export type ScoreToast = {
  id: number;
  text: string;
  points: number;
};

export type MatchStore = Omit<MatchSession, "match"> & {
  match: Match | null;
  nextEventIndex: number;
  prevOdds: OddsEvent | null;
  lastToast: ScoreToast | null;
  oddsPulseSeq: number;
  loadReplay: (match: Match) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  setSpeed: (speed: 1 | 4 | 8) => void;
  lockPick: (cardId: string, answer: "yes" | "no", confidence: number) => void;
  ingestLiveEvent: (event: TxLineEvent) => void;
  clearSession: () => void;
};

const initialSession = {
  match: null as Match | null,
  currentMinute: 0,
  speed: 4 as 1 | 4 | 8,
  status: "idle" as MatchSession["status"],
  events: [] as TxLineEvent[],
  activeCard: null as PredictionCard | null,
  cardQueue: [] as PredictionCard[],
  resolvedCards: [] as PredictionCard[],
  picks: [] as Pick[],
  totalScore: 0,
  readGaugeValue: 0,
  nextEventIndex: 0,
  prevOdds: null as OddsEvent | null,
  lastToast: null as ScoreToast | null,
  oddsPulseSeq: 0,
};

let tickHandle: ReturnType<typeof setInterval> | null = null;
let toastSeq = 0;

function stopTick() {
  if (tickHandle !== null) {
    clearInterval(tickHandle);
    tickHandle = null;
  }
}

type MutableSession = {
  currentMinute: number;
  events: TxLineEvent[];
  activeCard: PredictionCard | null;
  cardQueue: PredictionCard[];
  resolvedCards: PredictionCard[];
  picks: Pick[];
  totalScore: number;
  prevOdds: OddsEvent | null;
  lastToast: ScoreToast | null;
  status: MatchSession["status"];
  spawningEnabled: boolean;
  oddsPulseSeq: number;
};

function gaugeFromSession(session: MutableSession): number {
  return computeReadGaugeValue({
    picks: session.picks,
    events: session.events,
    activeCard: session.activeCard,
    cardQueue: session.cardQueue,
    resolvedCards: session.resolvedCards,
  });
}

function promoteFromQueue(session: MutableSession) {
  while (session.cardQueue.length > 0) {
    const next = session.cardQueue.shift()!;
    if (session.currentMinute < next.expiresAtMinute) {
      session.activeCard = { ...next, status: "active" };
      return;
    }
    session.resolvedCards.push({
      ...next,
      status: "expired_unanswered",
    });
  }
  session.activeCard = null;
}

function resolveOrExpireActive(session: MutableSession) {
  const card = session.activeCard;
  if (!card) return;
  if (session.currentMinute < card.expiresAtMinute) return;

  const pick = session.picks.find(
    (p) => p.cardId === card.id && p.result === undefined
  );

  if (pick) {
    const windowEvents = windowEventsForCard(
      session.events,
      card.spawnedAtMinute,
      card.expiresAtMinute
    );
    const result = card.resolve(windowEvents);
    const score = computeScore(pick, result);
    pick.result = result;
    pick.score = score;
    session.totalScore += score;
    session.resolvedCards.push({ ...card, status: "resolved" });
    session.lastToast = makeToast(pick.answer === result, score);
  } else {
    session.resolvedCards.push({ ...card, status: "expired_unanswered" });
  }

  session.activeCard = null;
  promoteFromQueue(session);
}

function makeToast(calledIt: boolean, score: number): ScoreToast {
  toastSeq += 1;
  return {
    id: toastSeq,
    text: calledIt ? `Called it! +${score}` : `Missed. ${score}`,
    points: score,
  };
}

function expireQueuePast(session: MutableSession) {
  session.cardQueue = session.cardQueue.filter((card) => {
    if (session.currentMinute < card.expiresAtMinute) return true;
    session.resolvedCards.push({ ...card, status: "expired_unanswered" });
    return false;
  });
}

function enqueueCard(session: MutableSession, card: PredictionCard) {
  if (!session.spawningEnabled) return;
  if (session.activeCard === null) {
    session.activeCard = card;
    return;
  }
  if (session.cardQueue.length >= QUEUE_CAP) return;
  session.cardQueue.push(card);
}

function processNewEvents(session: MutableSession, newEvents: TxLineEvent[]) {
  for (const event of newEvents) {
    session.events = [...session.events, event];

    // Lifecycle against this event's minute first
    session.currentMinute = Math.max(session.currentMinute, event.minute);
    resolveOrExpireActive(session);
    expireQueuePast(session);

    if (event.kind === "fulltime") {
      // Force-close any remaining active card; stop spawning
      if (session.activeCard) {
        const card = session.activeCard;
        const pick = session.picks.find(
          (p) => p.cardId === card.id && p.result === undefined
        );
        if (pick) {
          const windowEvents = windowEventsForCard(
            session.events,
            card.spawnedAtMinute,
            Math.min(card.expiresAtMinute, event.minute)
          );
          const result = card.resolve(windowEvents);
          const score = computeScore(pick, result);
          pick.result = result;
          pick.score = score;
          session.totalScore += score;
          session.resolvedCards.push({ ...card, status: "resolved" });
          session.lastToast = makeToast(pick.answer === result, score);
        } else {
          session.resolvedCards.push({ ...card, status: "expired_unanswered" });
        }
        session.activeCard = null;
      }
      for (const queued of session.cardQueue) {
        session.resolvedCards.push({
          ...queued,
          status: "expired_unanswered",
        });
      }
      session.cardQueue = [];
      session.spawningEnabled = false;
      session.status = "finished";
      return;
    }

    const card = maybeSpawnCard(event, session.events, session.prevOdds);
    if (card) enqueueCard(session, card);

    if (event.kind === "odds") {
      session.prevOdds = event;
      session.oddsPulseSeq += 1;
    }
  }
}

function flushEventsUpTo(
  replayEvents: TxLineEvent[],
  nextEventIndex: number,
  currentMinute: number
): { newEvents: TxLineEvent[]; nextEventIndex: number } {
  let index = nextEventIndex;
  const newEvents: TxLineEvent[] = [];

  while (index < replayEvents.length && replayEvents[index].minute <= currentMinute) {
    newEvents.push(replayEvents[index]);
    index += 1;
    if (newEvents[newEvents.length - 1].kind === "fulltime") break;
  }

  return { newEvents, nextEventIndex: index };
}

function applyTick(
  get: () => MatchStore,
  set: (
    partial: Partial<MatchStore> | ((state: MatchStore) => Partial<MatchStore>)
  ) => void,
  nextMinute: number
) {
  const state = get();
  if (!state.match?.replayEvents || state.status !== "playing") return;

  const session: MutableSession = {
    currentMinute: nextMinute,
    events: state.events,
    activeCard: state.activeCard,
    cardQueue: [...state.cardQueue],
    resolvedCards: [...state.resolvedCards],
    picks: state.picks.map((p) => ({ ...p })),
    totalScore: state.totalScore,
    prevOdds: state.prevOdds,
    lastToast: state.lastToast,
    status: state.status,
    spawningEnabled: true,
    oddsPulseSeq: state.oddsPulseSeq,
  };

  const { newEvents, nextEventIndex } = flushEventsUpTo(
    state.match.replayEvents,
    state.nextEventIndex,
    nextMinute
  );

  if (newEvents.length > 0) {
    processNewEvents(session, newEvents);
  } else {
    resolveOrExpireActive(session);
    expireQueuePast(session);
  }

  const finished = session.status === "finished";
  if (finished) stopTick();

  set({
    currentMinute: finished
      ? session.events[session.events.length - 1]?.minute ?? nextMinute
      : nextMinute,
    events: session.events,
    nextEventIndex,
    activeCard: session.activeCard,
    cardQueue: session.cardQueue,
    resolvedCards: session.resolvedCards,
    picks: session.picks,
    totalScore: session.totalScore,
    prevOdds: session.prevOdds,
    lastToast: session.lastToast,
    status: session.status,
    oddsPulseSeq: session.oddsPulseSeq,
    readGaugeValue: gaugeFromSession(session),
  });
}

function startTick(
  get: () => MatchStore,
  set: (
    partial: Partial<MatchStore> | ((state: MatchStore) => Partial<MatchStore>)
  ) => void
) {
  stopTick();
  tickHandle = setInterval(() => {
    const state = get();
    if (state.status !== "playing") return;
    const nextMinute = state.currentMinute + state.speed * (TICK_MS / 1000);
    applyTick(get, set, nextMinute);
  }, TICK_MS);
}

export const useMatchStore = create<MatchStore>((set, get) => ({
  ...initialSession,

  loadReplay: (match) => {
    stopTick();
    set({
      ...initialSession,
      match: {
        ...match,
        source: "replay",
        replayEvents: match.replayEvents ?? [],
      },
      speed: 4,
      status: "idle",
    });
  },

  start: () => {
    const { match, status } = get();
    if (!match?.replayEvents?.length) return;
    if (status === "playing") return;

    if (status === "finished" || status === "idle") {
      stopTick();
      set({
        ...initialSession,
        match,
        speed: get().speed || 4,
        status: "playing",
      });
      // Fire minute-0 events immediately (kickoff card)
      applyTick(get, set, 0);
      if (get().status === "finished") return;
    } else {
      set({ status: "playing" });
    }

    startTick(get, set);
  },

  pause: () => {
    if (get().status !== "playing") return;
    stopTick();
    set({ status: "paused" });
  },

  resume: () => {
    if (get().status !== "paused") return;
    set({ status: "playing" });
    startTick(get, set);
  },

  setSpeed: (speed) => {
    set({ speed });
  },

  lockPick: (cardId, answer, confidence) => {
    const state = get();
    const card = state.activeCard;
    if (!card || card.id !== cardId) return;
    if (card.status !== "active") return;
    if (state.picks.some((p) => p.cardId === cardId)) return;

    // Accept if locked before the window has closed
    if (state.currentMinute >= card.expiresAtMinute) return;

    const snapped = Math.round(confidence * 100) / 100;
    const pick: Pick = {
      cardId,
      answer,
      confidence: snapped,
      lockedAtMinute: state.currentMinute,
      marketProbAtLock: card.marketProbAtSpawn,
    };

    const picks = [...state.picks, pick];
    const activeCard = { ...card, status: "answered" as const };
    set({
      picks,
      activeCard,
      readGaugeValue: computeReadGaugeValue({
        picks,
        events: state.events,
        activeCard,
        cardQueue: state.cardQueue,
        resolvedCards: state.resolvedCards,
      }),
    });
  },

  ingestLiveEvent: (event) => {
    const state = get();
    const session: MutableSession = {
      currentMinute: state.currentMinute,
      events: state.events,
      activeCard: state.activeCard,
      cardQueue: [...state.cardQueue],
      resolvedCards: [...state.resolvedCards],
      picks: state.picks.map((p) => ({ ...p })),
      totalScore: state.totalScore,
      prevOdds: state.prevOdds,
      lastToast: state.lastToast,
      status: state.status === "idle" ? "playing" : state.status,
      spawningEnabled: state.status !== "finished",
      oddsPulseSeq: state.oddsPulseSeq,
    };

    processNewEvents(session, [event]);

    set({
      currentMinute: session.currentMinute,
      events: session.events,
      activeCard: session.activeCard,
      cardQueue: session.cardQueue,
      resolvedCards: session.resolvedCards,
      picks: session.picks,
      totalScore: session.totalScore,
      prevOdds: session.prevOdds,
      lastToast: session.lastToast,
      status: session.status,
      oddsPulseSeq: session.oddsPulseSeq,
      readGaugeValue: gaugeFromSession(session),
    });

    if (session.status === "finished") stopTick();
  },

  clearSession: () => {
    stopTick();
    set({ ...initialSession });
  },
}));

export function formatMatchClock(minute: number): string {
  const totalSeconds = Math.max(0, Math.floor(minute * 60));
  const mm = Math.floor(totalSeconds / 60);
  const ss = totalSeconds % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

export function liveScoreFromEvents(events: TxLineEvent[]): {
  home: number;
  away: number;
} {
  let home = 0;
  let away = 0;
  for (const e of events) {
    if (e.kind === "score") {
      if (e.team === "home") home += 1;
      else away += 1;
    }
  }
  return { home, away };
}

export function currentStreak(picks: Pick[]): number {
  let streak = 0;
  for (let i = picks.length - 1; i >= 0; i--) {
    const p = picks[i];
    if (p.result === undefined || p.score === undefined) break;
    if (p.result === p.answer) streak += 1;
    else break;
  }
  return streak;
}
