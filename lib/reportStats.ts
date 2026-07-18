import { computeScore } from "@/lib/scoring";
import type { Pick, PredictionCard } from "@/types/domain";

function clampConf(n: number): number {
  return Math.min(0.95, Math.max(0.55, Math.round(n * 100) / 100));
}

/** Mean Brier accuracy: 1 - (forecast - actual)^2, averaged over picks. */
function meanCalibration(
  picks: Array<{ forecast: number; actual: 0 | 1 }>
): number {
  if (picks.length === 0) return 0;
  const sum = picks.reduce(
    (acc, p) => acc + (1 - (p.forecast - p.actual) ** 2),
    0
  );
  return sum / picks.length;
}

export type ReportStats = {
  finalScore: number;
  picksCount: number;
  correctCount: number;
  playerCalibration: number;
  marketCalibration: number;
  beatMarketBy: number;
  marketBaseline: number;
  headline: string;
  rows: Array<{
    cardId: string;
    question: string;
    answer: "yes" | "no";
    confidence: number;
    marketProbAtLock: number;
    result: "yes" | "no";
    score: number;
  }>;
};

export function computeReportStats(
  picks: Pick[],
  resolvedCards: PredictionCard[],
  totalScore: number
): ReportStats {
  const resolvedPicks = picks.filter(
    (p) => p.result !== undefined && p.score !== undefined
  );

  const cardById = new Map(resolvedCards.map((c) => [c.id, c]));

  const rows = resolvedPicks.map((p) => {
    const card = cardById.get(p.cardId);
    return {
      cardId: p.cardId,
      question: card?.question ?? p.cardId,
      answer: p.answer,
      confidence: p.confidence,
      marketProbAtLock: p.marketProbAtLock,
      result: p.result as "yes" | "no",
      score: p.score as number,
    };
  });

  const playerCalInputs = resolvedPicks.map((p) => {
    const actual: 0 | 1 = p.result === "yes" ? 1 : 0;
    const forecast = p.answer === "yes" ? p.confidence : 1 - p.confidence;
    return { forecast, actual };
  });

  const marketCalInputs = resolvedPicks.map((p) => {
    const actual: 0 | 1 = p.result === "yes" ? 1 : 0;
    return { forecast: p.marketProbAtLock, actual };
  });

  let marketBaseline = 0;
  for (const p of resolvedPicks) {
    const leanYes = p.marketProbAtLock >= 0.5;
    const marketAnswer: "yes" | "no" = leanYes ? "yes" : "no";
    const marketConf = clampConf(
      leanYes ? p.marketProbAtLock : 1 - p.marketProbAtLock
    );
    marketBaseline += computeScore(
      {
        answer: marketAnswer,
        confidence: marketConf,
        marketProbAtLock: p.marketProbAtLock,
      },
      p.result as "yes" | "no"
    );
  }

  const beatMarketBy = Math.round(totalScore - marketBaseline);
  const correctCount = resolvedPicks.filter((p) => p.answer === p.result).length;

  const headline =
    beatMarketBy >= 0
      ? `You beat the market by ${beatMarketBy} points.`
      : `The market beat you by ${Math.abs(beatMarketBy)} points.`;

  return {
    finalScore: totalScore,
    picksCount: resolvedPicks.length,
    correctCount,
    playerCalibration: meanCalibration(playerCalInputs),
    marketCalibration: meanCalibration(marketCalInputs),
    beatMarketBy,
    marketBaseline,
    headline,
    rows,
  };
}

export function truncateAddress(address: string): string {
  if (address.length <= 8) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
