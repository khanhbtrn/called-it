import { computeReportStats } from "@/lib/reportStats";
import { fetchProofForPick, type ResolvedByProof } from "@/lib/txline";
import type {
  Match,
  Pick,
  PredictionCard,
  VerdictMetadata,
} from "@/types/domain";

export async function buildVerdictMetadata(args: {
  match: Match;
  picks: Pick[];
  resolvedCards: PredictionCard[];
  totalScore: number;
  player: string;
}): Promise<VerdictMetadata> {
  const stats = computeReportStats(
    args.picks,
    args.resolvedCards,
    args.totalScore
  );
  const cardById = new Map(args.resolvedCards.map((c) => [c.id, c]));

  const pickRows: VerdictMetadata["picks"] = [];

  for (const pick of args.picks) {
    if (pick.result === undefined || pick.score === undefined) continue;
    const card = cardById.get(pick.cardId);
    const resolvedByProofs: ResolvedByProof[] = await fetchProofForPick({
      matchId: args.match.id,
      eventKind: card?.kind === "corner_in_window" ? "corner" : "score",
      minute: Math.floor(pick.lockedAtMinute),
    });

    pickRows.push({
      cardId: pick.cardId,
      question: card?.question ?? pick.cardId,
      answer: pick.answer,
      confidence: pick.confidence,
      lockedAtMinute: pick.lockedAtMinute,
      marketProbAtLock: pick.marketProbAtLock,
      result: pick.result,
      score: pick.score,
      resolvedByProofs,
    });
  }

  return {
    schemaVersion: "1.0.0",
    app: "called-it",
    match: {
      id: args.match.id,
      home: args.match.home.name,
      away: args.match.away.name,
      kickoffISO: args.match.kickoffISO,
    },
    player: args.player,
    mintedAtISO: new Date().toISOString(),
    summary: {
      finalScore: stats.finalScore,
      picksCount: stats.picksCount,
      correctCount: stats.correctCount,
      playerCalibration: stats.playerCalibration,
      marketCalibration: stats.marketCalibration,
      beatMarketBy: stats.beatMarketBy,
    },
    picks: pickRows,
  };
}
