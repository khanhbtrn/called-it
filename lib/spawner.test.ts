import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { cardSnapshot, deriveCards } from "@/lib/spawner";
import type { Match, TxLineEvent } from "@/types/domain";

function loadReplayEvents(): TxLineEvent[] {
  const raw = readFileSync(
    resolve(process.cwd(), "public/data/final-replay.json"),
    "utf8"
  );
  const match = JSON.parse(raw) as Match;
  return match.replayEvents ?? [];
}

describe("deriveCards", () => {
  it("is deterministic: two runs over the replay are deep-equal", () => {
    const events = loadReplayEvents();
    const a = deriveCards(events);
    const b = deriveCards(events);
    expect(cardSnapshot(a)).toEqual(cardSnapshot(b));
    expect(a.map((c) => c.id)).toEqual(b.map((c) => c.id));
  });

  it("yields between 5 and 8 cards from the final replay", () => {
    const cards = deriveCards(loadReplayEvents());
    expect(cards.length).toBeGreaterThanOrEqual(5);
    expect(cards.length).toBeLessThanOrEqual(8);
  });

  it("seeds ids from kind + spawnedAtMinute", () => {
    const cards = deriveCards(loadReplayEvents());
    for (const card of cards) {
      expect(card.id).toBe(`${card.kind}-${card.spawnedAtMinute}`);
    }
  });

  it("spawns a goal_in_window card on kickoff", () => {
    const cards = deriveCards([{ kind: "kickoff", minute: 0 }]);
    expect(cards).toHaveLength(1);
    expect(cards[0].kind).toBe("goal_in_window");
    expect(cards[0].expiresAtMinute).toBe(20);
  });

  it("skips spawn when marketProbAtSpawn is outside 0.20–0.80", () => {
    const events: TxLineEvent[] = [
      { kind: "kickoff", minute: 0 },
      {
        kind: "odds",
        minute: 1,
        market: "match_result",
        homeProb: 0.9,
        drawProb: 0.05,
        awayProb: 0.05,
      },
      // swing toward home even more — marketProb for home = 0.92 → skip
      {
        kind: "odds",
        minute: 5,
        market: "match_result",
        homeProb: 0.92,
        drawProb: 0.04,
        awayProb: 0.04,
      },
    ];
    const cards = deriveCards(events);
    expect(cards.every((c) => c.kind !== "next_goal_by")).toBe(true);
  });
});
