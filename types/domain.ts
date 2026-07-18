// ---------- TxLINE event stream ----------

export type Team = 'home' | 'away';

export type TxLineEvent =
  | { kind: 'kickoff';  minute: 0 }
  | { kind: 'halftime'; minute: 45 }
  | { kind: 'fulltime'; minute: number }
  | { kind: 'score';    minute: number; team: Team; scorer?: string }
  | { kind: 'corner';   minute: number; team: Team }
  | { kind: 'card';     minute: number; team: Team; color: 'yellow' | 'red' }
  | { kind: 'odds';     minute: number; market: OddsMarket;
                        homeProb: number; drawProb: number; awayProb: number };

export type OddsMarket = 'match_result' | 'next_goal' | 'total_corners';

// ---------- Match ----------

export interface Match {
  id: string;
  home: { name: string; short: string };
  away: { name: string; short: string };
  kickoffISO: string;
  source: 'live' | 'replay';
  replayEvents?: TxLineEvent[]; // present only when source === 'replay'
}

// ---------- Prediction cards ----------

export type CardKind = 'goal_in_window' | 'next_goal_by' | 'corner_in_window';

export interface PredictionCard {
  id: string;                       // uuid
  kind: CardKind;
  question: string;                 // rendered verbatim
  spawnedAtMinute: number;
  expiresAtMinute: number;
  marketProbAtSpawn: number;        // 0..1, implied probability of YES
  status: 'active' | 'expired_unanswered' | 'answered' | 'resolved';
  resolve: (windowEvents: TxLineEvent[]) => 'yes' | 'no';
}

// ---------- Player picks ----------

export interface Pick {
  cardId: string;
  answer: 'yes' | 'no';
  confidence: number;               // 0.55..0.95, snapped to 0.01
  lockedAtMinute: number;
  marketProbAtLock: number;         // 0..1
  result?: 'yes' | 'no';
  score?: number;                   // signed integer
}

// ---------- Match session (in memory only) ----------

export interface MatchSession {
  match: Match;
  currentMinute: number;
  speed: 1 | 4 | 8;
  status: 'idle' | 'playing' | 'paused' | 'finished';
  events: TxLineEvent[];            // events fired so far, in order
  activeCard: PredictionCard | null;
  cardQueue: PredictionCard[];
  resolvedCards: PredictionCard[];
  picks: Pick[];
  totalScore: number;
  readGaugeValue: number;           // -100..+100, EMA over recent scores + live delta
}

// ---------- Verdict (minted on-chain) ----------

export interface VerdictMetadata {
  schemaVersion: '1.0.0';
  app: 'called-it';
  match: { id: string; home: string; away: string; kickoffISO: string };
  player: string;                   // wallet address (base58)
  mintedAtISO: string;
  summary: {
    finalScore: number;
    picksCount: number;
    correctCount: number;
    playerCalibration: number;      // 0..1, mean Brier accuracy over picks
    marketCalibration: number;      // 0..1, same math applied to market prob
    beatMarketBy: number;           // signed integer of finalScore - marketBaseline
  };
  picks: Array<{
    cardId: string;
    question: string;
    answer: 'yes' | 'no';
    confidence: number;
    lockedAtMinute: number;
    marketProbAtLock: number;
    result: 'yes' | 'no';
    score: number;
    resolvedByProofs: Array<{
      eventKind: TxLineEvent['kind'];
      eventMinute: number;
      txLineMerkleRoot: string;     // hex
      txLineLeafProof: string;      // hex or base64 as returned by TxLINE
      solanaAnchorTx: string;       // signature of anchoring tx
    }>;
  }>;
}

// ---------- Leaderboard row (Vercel KV) ----------

export interface LeaderboardRow {
  wallet: string;
  matchId: string;
  finalScore: number;
  beatMarketBy: number;
  playerCalibration: number;
  verdictMintTx: string;
  metadataUri: string;              // ipfs://...
  mintedAtISO: string;
}
