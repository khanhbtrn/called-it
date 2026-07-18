import { describe, expect, it } from "vitest";

import { computeScore } from "@/lib/scoring";

describe("computeScore", () => {
  it("bold + correct scores high", () => {
    const score = computeScore(
      { answer: "yes", confidence: 0.95, marketProbAtLock: 0.5 },
      "yes"
    );
    // base=99.75, edge=0.45, mult=1.45 → round(144.6375)=145
    expect(score).toBe(145);
    expect(score).toBeGreaterThan(100);
  });

  it("bold + wrong is symmetric negative of its raw magnitude", () => {
    const pick = {
      answer: "yes" as const,
      confidence: 0.95,
      marketProbAtLock: 0.5,
    };
    const wrong = computeScore(pick, "no");
    // actual=0 → base=9.75, mult=1.45 → raw=14 → -14
    expect(wrong).toBe(-14);
    expect(wrong).toBeLessThan(0);
    expect(Math.abs(wrong)).toBe(14);
  });

  it("hedged 55% barely moves relative to bold", () => {
    const hedged = computeScore(
      { answer: "yes", confidence: 0.55, marketProbAtLock: 0.55 },
      "yes"
    );
    const bold = computeScore(
      { answer: "yes", confidence: 0.95, marketProbAtLock: 0.55 },
      "yes"
    );
    // hedged: base=79.75, edge=0 → 80
    expect(hedged).toBe(80);
    expect(hedged).toBeLessThan(bold);
    expect(bold - hedged).toBeGreaterThan(30);
  });

  it("edge multiplier caps at 2x", () => {
    const base = 100 * (1 - (0.95 - 1) ** 2);
    const edge = 1.5;
    const multiplier = Math.min(1 + edge, 2);
    expect(multiplier).toBe(2);
    expect(Math.round(base * multiplier)).toBe(200);

    // Within valid market band (no anti-farm clamp): edge 0.70 → mult 1.70
    const score = computeScore(
      { answer: "yes", confidence: 0.95, marketProbAtLock: 0.25 },
      "yes"
    );
    expect(score).toBe(Math.round(base * Math.min(1 + 0.7, 2)));
    expect(score).toBe(170);
  });

  it("clamps to ±30 when marketProbAtLock > 0.75 or < 0.25", () => {
    const highMarket = computeScore(
      { answer: "yes", confidence: 0.95, marketProbAtLock: 0.8 },
      "yes"
    );
    const lowMarket = computeScore(
      { answer: "yes", confidence: 0.95, marketProbAtLock: 0.2 },
      "yes"
    );
    const highWrong = computeScore(
      { answer: "yes", confidence: 0.95, marketProbAtLock: 0.8 },
      "no"
    );

    expect(highMarket).toBe(30);
    expect(lowMarket).toBe(30);
    expect(Math.abs(highWrong)).toBeLessThanOrEqual(30);
  });
});
