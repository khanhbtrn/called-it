# Called It — Build Spec (LLM-handoff)

Hackathon submission for the TxODDS × Solana World Cup Hackathon, Consumer & Fan Experiences track. Solo builder, first-time Solana, ~20 hour budget. This spec is optimized for direct handoff to a coding LLM (Cursor / Claude Code / Windsurf).

---

## 1. Stack & Architecture Assumptions

### Chosen stack (locked)
- **Framework:** Next.js 14, App Router, TypeScript strict mode
- **Styling:** Tailwind CSS + shadcn/ui + Framer Motion for animations
- **Client state:** Zustand (single store, no Redux)
- **Wallet:** `@solana/wallet-adapter-react` + `@solana/wallet-adapter-wallets` (Phantom, Solflare)
- **On-chain:** Solana **devnet**. Metaplex Bubblegum for cNFT mint. **Fallback:** SPL Memo program transaction. Both paths defined in Section 4.
- **Metadata hosting:** nft.storage (IPFS pin) for Verdict JSON
- **Persistence:** Vercel KV (single table for leaderboard). No user auth beyond wallet signature.
- **Live data:** TxLINE HTTP + SSE endpoints (schema-mapped in Section 3)
- **Replay data:** static JSON file bundled with the app
- **Deploy:** Vercel; public GitHub repo (MIT)

### Architecture shape
- **Client-heavy Next.js app.** Route handlers (`app/api/*`) are used only for:
  1. Proxying the TxLINE SSE stream to keep the API token server-side.
  2. Writing/reading the leaderboard KV table.
- **No traditional backend service, no database beyond KV, no user accounts.**
- **The Zustand match store is source-agnostic:** replay JSON and live SSE both push `TxLineEvent` objects into the same reducer. All game logic is downstream of that reducer and does not know or care where events came from.
- **Wallet address is the identity.** Truncated address is displayed; no username system, no profile.

### Callouts (things that would meaningfully change architecture)
- ⚠️ **Live SSE requires a server-side proxy** so the TxLINE API token is not exposed to the browser. If time-cut, replay-only mode is fine — proxy is still required for the "live" tab; do not put the token in a `NEXT_PUBLIC_` var.
- ⚠️ **cNFT mint on devnet requires a Merkle tree address to exist before minting.** The tree is created **once during dev** using a helper script; its address is hardcoded into an env var. Do not attempt to create trees per-user.
- ⚠️ **Replay Mode is a first-class feature, not a debug tool.** Judges will use it. Same UI, same store, same scoring — the only difference is the event source.

---

## 2. Data Source & Scope

### Data source ledger

| Data | Source | One-line answer |
|---|---|---|
| Live match events (goals, corners, cards, kickoff, halftime, fulltime) | TxLINE SSE stream, proxied through `app/api/txline/stream` | *"Live from TxLINE's SSE endpoint, proxied server-side to hide the API key."* |
| Live consensus odds (implied probabilities) | Same SSE stream; odds events interleaved with match events | *"Same live TxLINE SSE stream — odds events are one variant of `TxLineEvent`."* |
| Match schedule (list of matches to choose from) | TxLINE `/matches` endpoint, fetched server-side on request | *"Fetched from TxLINE's fixtures endpoint via a server route."* |
| Replay match data | Static JSON file at `/data/final-replay.json`, shipped in the repo | *"Hardcoded static JSON — one plausible World Cup final."* |
| Prediction card definitions | Deterministic rules run over the event stream (`useCardSpawner` hook) | *"Not stored. Generated at runtime from incoming events by deterministic rules."* |
| Player picks | In-memory Zustand state, tab-scoped, not persisted across reloads | *"Lives in Zustand for the session only. Reload = fresh session."* |
| Scoring | Pure function of `(pick, marketProb, actualOutcome)` | *"Pure function. Deterministic. No server call, no randomness."* |
| Leaderboard entries | Written to Vercel KV on Verdict mint; read publicly | *"Vercel KV, one row per minted Verdict, wide-open reads."* |
| Verdict metadata | Built client-side at full-time, pinned to nft.storage, referenced by the cNFT | *"Client-built JSON, pinned to IPFS via nft.storage, hash referenced on-chain."* |
| TxLINE Merkle proofs (for Verdict) | Fetched from TxLINE's proof endpoint per resolving event at mint time | *"Fetched at mint time from TxLINE's proof endpoint; embedded in Verdict metadata."* |
| User identity | Solana wallet address (truncated for display) | *"Wallet address. No accounts, no email, no username."* |

### Out of scope — DO NOT BUILD
- ❌ Pluggable data-source abstraction layer. One live source (TxLINE) + one replay source (JSON) is it.
- ❌ Any user account system, email capture, password, or profile. Wallet address only.
- ❌ Any real-money staking, betting pool, or escrow. Free-to-play only.
- ❌ Server-rendered match state or SSR-hydrated store. The store is client-only; live pages are effectively CSR under an App Router shell.
- ❌ Multi-language, i18n, timezone handling beyond `Intl.DateTimeFormat` defaults.
- ❌ Push notifications, email, SMS, webhook system.
- ❌ Admin panel, moderation, content management.
- ❌ Sound effects. Cut entirely from this build — no audio anywhere.
- ❌ Server-side scoring. Scoring is a pure client function; the leaderboard trusts submissions on the honor system for this hackathon build (the Merkle-proof-backed Verdict is the real integrity story).
- ❌ Database migrations, ORMs, Prisma. KV is a flat key-value store.
- ❌ Analytics, telemetry, error monitoring beyond `console.error`.
- ❌ Multiple prediction card *types* in v1 beyond the three defined in Section 4. No player-configurable questions.
- ❌ Any settings screen.

---

## 3. State Shape

### Environment variables

```
TXLINE_API_TOKEN=            # server-side only, used by /api/txline/*
TXLINE_BASE_URL=             # https://... (per TxLINE docs)
TXLINE_SSE_URL=              # https://.../stream
TXLINE_PROOF_URL=            # https://.../proof/:eventId
KV_URL=                      # Vercel KV
KV_REST_API_TOKEN=           # Vercel KV
NEXT_PUBLIC_SOLANA_RPC=      # https://api.devnet.solana.com
NEXT_PUBLIC_MERKLE_TREE=     # created once by scripts/create-tree.ts
```

### Core types (single file: `types/domain.ts`)

```typescript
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
```

### Scoring — pure function, single source of truth

```
inputs: pick.answer, pick.confidence, pick.marketProbAtLock, actualOutcome ('yes'|'no')

actual        = 1 if (pick.answer === actualOutcome) else 0
base          = 100 * (1 - (pick.confidence - actual)^2)
edge          = |pick.confidence - pick.marketProbAtLock|
multiplier    = min(1 + edge, 2)
raw           = round(base * multiplier)
finalScore    = raw if correct else -raw

// Anti-farming clamp:
if pick.marketProbAtLock > 0.75 or pick.marketProbAtLock < 0.25:
    finalScore = clamp(finalScore, -30, 30)
```

### Card-spawn rules — deterministic, no randomness

- On `kickoff`: spawn `goal_in_window` (window = kickoff → minute 20).
- On any `odds` event where the max change vs. previous odds event > 0.05 on any outcome: spawn `next_goal_by` for the team whose probability rose (window = current → +15 min).
- On any `corner` event: spawn `corner_in_window` (window = current → +5 min).
- **Skip spawn** if `marketProbAtSpawn` > 0.80 or < 0.20.
- **Never** spawn a new card if `activeCard !== null`; enqueue instead.
- Queue length cap: 3. Silently drop overflow.

### Read gauge value

```
readGaugeValue = clamp(
  EMA(last 5 finalScores, alpha=0.4) + liveDelta,
  -100, +100
)

liveDelta =
  sum over openPicks of (
    (currentImpliedProbFor(pick) - pick.marketProbAtLock)
    * (1 if pick.answer === 'yes' else -1)
    * 40
  )
```

`currentImpliedProbFor(pick)` reads the most recent relevant `odds` event.

---

## 4. Screen-by-Screen Spec

### 4.1 `/` — Landing

- **Renders when:** always accessible.
- **Shows:** hero title "Called It", subtitle "Read the game before the market does.", two buttons: **Continue with Solana**, **Play The Final (Replay)**. Small footer credit.
- **Reads:** wallet connection status.
- **Actions:**
  - `Continue with Solana` → opens wallet-adapter modal. On successful connect → route to `/matches`.
  - `Play The Final (Replay)` → route to `/matches/final/play?mode=replay` **without** requiring a wallet connection. This is the judge's fast-path; wallet is only needed later at mint.
- **Edge cases:**
  - If already connected on load: `Continue with Solana` becomes `Continue as {truncatedAddress}` and routes straight to `/matches`.
  - Wallet modal cancelled: stay on landing, no error toast.
- **Exit:** navigation to `/matches` or `/matches/final/play`.

### 4.2 `/matches` — Match Select

- **Renders when:** any time; wallet not required.
- **Shows:** two sections:
  1. **Live now** — fetched from `GET /api/matches/live`. Empty state: "No live matches right now."
  2. **Replays** — hardcoded list containing at least "The Final" pointing at `/data/final-replay.json`.
- **Reads:** `GET /api/matches/live` (server route hitting TxLINE).
- **Actions:**
  - Tap a live match → `/matches/[id]/play?mode=live`.
  - Tap a replay → `/matches/[id]/play?mode=replay`.
- **Edge cases:**
  - Live fetch fails: hide the Live section entirely (no error card). Replays still work.
- **Exit:** navigation to `/matches/[id]/play`.

### 4.3 `/matches/[id]/play` — Play

- **Renders when:** matchId is valid (live-fetchable or has replay data).
- **Shows:** three regions, mobile-first single column:
  1. **Header:** team short names, live score, match clock `MM:SS`, mode badge (`LIVE` or `REPLAY 4x`).
  2. **`<ReadGauge>`:** fixed horizontal bar, EMA + live delta, pulses on every `odds` event.
  3. **Card region:** `<PredictionCard>` if `activeCard !== null`, else the neutral watch-state "Watching the match…" with a small "Next card when the market moves" hint.
  - **Side/bottom strip:** running total score, streak count (current consecutive correct picks), speed selector (replay only: 1x / 4x / 8x).
- **Reads / writes:** the Zustand `MatchSession`.
- **Data source wiring:**
  - `mode=replay`: on mount, load `/data/final-replay.json`, set into store, call `start()`.
  - `mode=live`: on mount, open EventSource to `/api/txline/stream?matchId=[id]`. Push events into store as they arrive. Start clock from current TxLINE match minute.
- **Actions:**
  - Answer active card (YES / NO + confidence slider 55–95%, snap to 1%, visual detents/ticks at 55/65/75/85/95, default 65): calls `lockPick(cardId, answer, confidence)`.
  - Change replay speed (replay mode only).
  - Pause / resume (replay mode only; hidden in live mode).
  - Leave the screen (back button) → connection closes; session state is dropped.
- **Card auto-behavior:**
  - New card auto-appears when `activeCard === null` and `cardQueue` is non-empty, or when spawn rule fires.
  - Active card auto-expires at `expiresAtMinute` if unanswered → `status = 'expired_unanswered'` (no score, no penalty, just skipped).
  - Resolution: when the card's window closes, run `resolve(windowEvents)`, compute score, animate toast (`Called it! +181` / `Missed. -68`), update total.
- **Read gauge behavior:**
  - Recomputed on every event and every pick change.
  - Visual pulse via Framer Motion on any `odds` event.
- **Edge cases:**
  - SSE disconnects: show a small "Reconnecting…" chip; retry with backoff (1s, 2s, 4s, max 10s). Do not lose accumulated state.
  - User answers a card as it's expiring: if lock happens before the event that resolves it, accept the pick. Compare `Date.now()` of pick vs. current match minute.
  - No `odds` event before spawn: use a fallback `marketProbAtSpawn = 0.5` and mark the card as `status: 'active'` normally. This case should not happen with the seeded replay but must not crash live.
  - Score overflow: none — cap the running total's *display* at ±99999 defensively.
- **Exit:**
  - On `fulltime` event → route to `/matches/[id]/report`.
  - Manual back → landing.

### 4.4 `/matches/[id]/report` — Full-time Report

- **Renders when:** the store's `status === 'finished'` and picks have been resolved.
- **Shows:**
  - Big headline: `You beat the market by 43 points.` (or `The market beat you by X.`)
  - Final score
  - Player calibration % vs. market calibration %
  - Card-by-card breakdown (question, your pick + confidence, market prob at lock, result, score)
  - Two buttons: **Mint Verdict** (primary), **Share** (secondary — generates PNG via `html2canvas`).
  - A collapsed `How to verify` panel that expands to explain the Merkle-proof story.
- **Reads:** current `MatchSession`.
- **Actions:**
  - `Mint Verdict`:
    1. If wallet not connected → open wallet modal first.
    2. For each `resolved` pick, call `GET /api/txline/proof?eventKind=...&minute=...`. Pass every raw response through the single adapter `normalizeProof(raw): ResolvedByProof` in `lib/txline.ts` before populating `resolvedByProofs[]` — no other code may touch the raw proof response (see Decision 7).
    3. Build `VerdictMetadata` JSON.
    4. Pin JSON to nft.storage → `ipfs://...` URI.
    5. **Primary path:** mint cNFT via Bubblegum to connected wallet, pointing at the metadata URI, on the hardcoded tree.
    6. **Fallback path** (if any step in 5 throws): submit an SPL Memo transaction whose data is `sha256(metadataJson)`. Also pin the JSON. Fallback is silent to the user — just proceed.
    7. On confirmation, `POST /api/leaderboard` with `LeaderboardRow`.
    8. Show success state: tx signature + Solana Explorer link + "View on leaderboard" button.
  - `Share`: capture the headline card as PNG, trigger download.
- **Edge cases:**
  - Wallet rejects transaction: revert to pre-mint state with a "Try again" affordance. Do not spam.
  - Proof endpoint returns 404 for an event: include the pick without proofs (`resolvedByProofs: []`) and continue. Do not block mint.
  - nft.storage upload fails: retry once with 1s delay, then surface error and offer fallback path manually.
  - User navigates away mid-mint: transaction proceeds; state is lost. Acceptable.
- **Exit:**
  - `View on leaderboard` → `/leaderboard`.
  - Back → landing (session dropped).

### 4.5 `/leaderboard` — Leaderboard

- **Renders when:** any time.
- **Shows:** top 10 `LeaderboardRow`s ranked by `beatMarketBy` descending, then by `playerCalibration`. Truncated wallet, match name, score, `beatMarketBy`, and two links per row: the Solana Explorer mint tx AND the ipfs `metadataUri` (so anyone can inspect the underlying proofs).
- **Reads:** `GET /api/leaderboard`.
- **Actions:** tap tx link → Solana Explorer in a new tab; tap proof link → metadata URI in a new tab.
- **Edge cases:** empty state ("No Verdicts yet. Be the first."). Fetch failure: retry button.
- **Exit:** navigate away.

### 4.6 Global components

- **`<WalletButton>`** in the top-right of every screen. Shows `Connect` or truncated address. Never uses the words "wallet" or "blockchain."
- **`<HowItWorksModal>`** — a 3-panel modal reachable from a `?` icon on the play screen. Content: "Read the market. Lock your pick. Beat the pros." with one paragraph each.

### 4.7 Server routes

- `GET /api/matches/live` → proxy TxLINE fixtures endpoint, filter to in-play. 30-second CDN cache.
- `GET /api/txline/stream?matchId=` → SSE proxy. Server opens upstream SSE, forwards events with `text/event-stream` back to the client. Injects the API token.
- `GET /api/txline/proof?eventKind=&minute=&matchId=` → fetches proof for a specific event.
- `GET /api/leaderboard` → reads top 10 from Vercel KV.
- `POST /api/leaderboard` → writes a `LeaderboardRow`. Body must include `verdictMintTx`; no other validation.

### 4.8 Replay dataset requirements

`/data/final-replay.json` must contain, at minimum, in ascending `minute` order:
- 1 `kickoff` at 0
- 12–18 `odds` events spread across the match, with at least 3 events where change > 0.05 vs. previous
- 4 `score` events across the match (final result 2–2)
- 8–12 `corner` events
- 3–5 `card` events (yellow/red)
- 1 `halftime` at 45
- 1 `fulltime` at 92

This ensures the spawn rules produce 5–8 cards at 4x speed with a mix of correct and incorrect resolutions when played through.

---

## 5. Decisions Locked In (final — no open questions)

All previously-flagged assumptions have been decided. These are now hard requirements. Do not re-open them, do not offer alternatives.

1. **Solana devnet.** Never mainnet in this build.
2. **No persistence across reloads.** Match session state is in-memory only; refresh mid-match loses the session by design.
3. **Wallet address is the only identity.** No usernames, avatars, or profiles.
4. **Leaderboard trusts client-submitted scores** — with one requirement: every leaderboard row links to both its Solana Explorer mint tx AND its ipfs metadata URI, so anyone can click through to the underlying proofs. The Verdict is the integrity artifact; the ranking is honor-system.
5. **Bubblegum cNFT is the primary mint path; SPL Memo is an automatic, silent fallback.** The user never sees a choice and never learns which path was used.
6. **Replay mode requires no wallet.** The full game — play through to the report screen — works with zero wallet connection. Wallet is required only at "Mint Verdict." This is the judge's zero-friction path and is non-negotiable.
7. **TxLINE proof response shape is unknown until verified against real docs.** All assumptions about it MUST be isolated inside one adapter function `normalizeProof(raw): ResolvedByProof` in `lib/txline.ts`, with a comment marking it as the only place to update when the real shape is known. Nothing else in the codebase may touch the raw proof response.
8. **One session per browser tab, no cross-tab sync.**
9. **Replay speed defaults to 4x.** 1x exists for screenshots, 8x for speed-runs.
10. **Confidence slider:** snaps to whole percents 55–95, defaults to 65, with visual detents rendered at 55 / 65 / 75 / 85 / 95 (labels/ticks at those five points; any whole percent is still selectable).
11. **Card spawn is fully deterministic.** No randomness anywhere in spawn rules or IDs. Two runs of the same event sequence produce deep-equal card lists.
12. **Read gauge is a single scalar** rendered as one horizontal bar. No additional metrics.
13. **No forced tutorial.** Onboarding is a `?` icon opening the How It Works modal, nothing more.
14. **Sound effects are cut entirely.** No audio code, no toggle, nothing.
15. **Scaffold with `npx create-next-app@latest`** (App Router, TypeScript, Tailwind defaults). Do not hand-roll config.
16. **No telemetry, no error monitoring.** Unhandled errors show "Something went wrong. Reload."
17. **The cNFT Merkle tree is created once** via `scripts/create-tree.ts`, run manually during dev; its address is injected via `NEXT_PUBLIC_MERKLE_TREE`.

---

## 6. Acceptance Checklist

Verifiable statements to check the build against:

- [ ] **Data source separation:** the play screen behaves identically for `mode=replay` and `mode=live`; the only difference is the source pushing events into the store. Any game logic that reads `mode` directly is a bug.
- [ ] **Scoring is a pure function.** Given the same `(pick, marketProbAtLock, actualOutcome)`, `computeScore()` always returns the same integer. No `Date.now()`, no randomness, no network I/O inside.
- [ ] **Card spawn is deterministic.** Running the replay JSON through the spawner twice produces the identical list of `PredictionCard` objects with identical IDs (seeded).
- [ ] **Wallet is not required to play the replay.** Navigating `/` → `Play The Final (Replay)` → completing a match works with no wallet connected.
- [ ] **Wallet is required to mint.** The `Mint Verdict` button either connects or errors gracefully if no wallet is attached.
- [ ] **The mint fallback triggers silently.** If Bubblegum minting fails at any step, the app submits an SPL Memo transaction with the metadata hash and continues to the success screen without exposing the fallback to the user.
- [ ] **VerdictMetadata is valid.** Every `resolved` pick that has a `TxLINE` proof endpoint response has `resolvedByProofs[].length >= 1`. Picks whose proof endpoint 404s pass with `resolvedByProofs: []` and do not block mint.
- [ ] **Anti-farming clamp works.** A pick made against a market probability > 0.75 or < 0.25 produces `|finalScore| <= 30` even at max confidence and max edge.
- [ ] **Read gauge reacts on every `odds` event.** Firing an `odds` event through the store causes a visible pulse animation and a recomputation of `readGaugeValue`.
- [ ] **`activeCard` invariant.** At any moment, there is at most one active card. Cards spawned while another is active go into the queue.
- [ ] **Skipped cards.** A card whose `marketProbAtSpawn` computes to > 0.80 or < 0.20 is never spawned into the queue; it is silently dropped.
- [ ] **Full-time transition.** On `fulltime`, no new cards spawn; unanswered active card auto-expires; app routes to the report screen within 2 seconds.
- [ ] **API token never reaches the browser.** `grep -r "TXLINE_API_TOKEN" .next/` returns nothing under any client bundle.
- [ ] **Leaderboard write happens after mint confirmation, not before.** No leaderboard row exists if the mint tx failed.
- [ ] **Replay reproducibility.** Starting `/matches/final/play?mode=replay` at 4x speed twice results in the same final events sequence and the same cards spawned.
- [ ] **Mobile viewport.** The play screen is usable and tappable on 375×667 without horizontal scroll.
- [ ] **Deployed URL works in incognito.** A judge who has never opened the app can load the URL, tap `Play The Final (Replay)`, and complete a match without any auth, wallet, or configuration step.
- [ ] **Proof-shape isolation.** `grep -rn "merkleRoot\|leafProof\|solanaAnchorTx" --include="*.ts" --include="*.tsx"` outside `lib/txline.ts` and `types/domain.ts` returns nothing — all raw-proof handling lives in `normalizeProof`.
- [ ] **Leaderboard rows carry two links.** Every row exposes both the Explorer tx link and the ipfs metadata URI link, and both open correctly.
- [ ] **Slider detents.** The confidence slider renders ticks at 55/65/75/85/95, defaults to 65, and any whole percent between 55 and 95 is selectable.
- [ ] **Zero audio.** No `<audio>`, no `Audio(`, no sound files anywhere in the repo.

---

## 7. VS Code Prompt Sequence (Claude handoff)

Paste these into Claude in VS Code **in order**. Each ends with a checkpoint — do not paste the next prompt until the checkpoint passes. Place this spec file in the repo root first so Claude can reference it. Run-rules: never batch two prompts; if a checkpoint fails twice, ask Claude to "explain the exact cause in plain English before proposing a fix"; if behind schedule after Prompt 7, skip Prompt 8's live mode — replay-only is a complete submission.

### PROMPT 0 — Context load (paste at session start, and again in any fresh session)

> You are building "Called It", a hackathon project. The complete spec is in `called-it-spec.md` in the repo root — read it fully before doing anything. Rules for this entire session: (1) Only implement what each prompt asks — no extra features, no speculative abstractions, no error handling beyond what the spec defines. (2) All domain types live in `types/domain.ts` and match the spec's Section 3 exactly. (3) Scoring, card spawning, and the Read gauge are pure deterministic functions — no randomness, no Date.now() inside them. (4) This is a 20-hour hackathon build: prefer working and readable over architected. (5) After each task, tell me exactly how to verify it works in one or two manual steps. Confirm you've read the spec and summarize the 5 screens in one line each — then stop and wait.

**Checkpoint:** Claude's summary matches the spec. Correct any invented screens now.

### PROMPT 1 — Scaffold + landing

> Scaffold with `npx create-next-app@latest` (App Router, TypeScript, Tailwind). Add shadcn/ui and Framer Motion. Create `types/domain.ts` with every type from spec Section 3, verbatim. Build the landing page per spec 4.1: dark theme, green accent #00D68F, hero "Called It", subtitle "Read the game before the market does.", buttons "Continue with Solana" (non-functional for now) and "Play The Final (Replay)" (routes to /matches/final/play?mode=replay). Add the `.env.example` with all env vars from spec Section 3. Give me the Vercel deploy steps.

**Checkpoint:** `npm run dev` shows the landing page, types compile, deployed to Vercel.

### PROMPT 2 — Replay data + match store

> Two tasks. First: create `/data/final-replay.json` meeting every requirement in spec Section 4.8 — check each bullet off explicitly and tell me the final event counts. Make it Argentina vs France, 2–2. Ensure at least 3 odds events shift >0.05 so the spawner will fire later. Second: build the Zustand store implementing `MatchSession` from the spec. Actions: `loadReplay(match)`, `start()`, `pause()`, `resume()`, `setSpeed(1|4|8)`, plus an internal tick that advances `currentMinute` (at 4x, 1 real second = 4 match minutes) and pushes each event into `events` as the clock crosses its minute. Also add `ingestLiveEvent(event)` for later SSE use — it pushes an event and syncs `currentMinute` to the event's minute. Build a temporary debug page at `/debug` that shows the clock, the speed selector, and a live-updating list of fired events.

**Checkpoint:** on `/debug`, start at 4x, watch a 92-minute match complete in ~23 seconds with events firing in order. Run twice — identical sequence both times.

### PROMPT 3 — Scoring + spawner (pure logic, tested)

> Build two pure modules with unit tests (vitest). First `lib/scoring.ts`: `computeScore(pick, actualOutcome)` implementing the exact formula in spec Section 3 including the anti-farming clamp. Tests must cover: bold+correct scores high, bold+wrong is symmetric negative, hedged 55% barely moves, edge multiplier caps at 2x, and clamp to ±30 when marketProbAtLock > 0.75 or < 0.25. Second `lib/spawner.ts`: pure function `deriveCards(events: TxLineEvent[]): PredictionCard[]` implementing the spawn rules in spec Section 3 exactly — kickoff card, odds-swing card, corner card, skip if marketProbAtSpawn > 0.80 or < 0.20, card IDs seeded deterministically from (kind + spawnedAtMinute) so two runs produce identical IDs. Test: running the replay JSON through it twice yields deep-equal output, and yields between 5 and 8 cards. If it yields fewer than 5 or more than 8, tell me which threshold to adjust in the replay JSON rather than changing the rules.

**Checkpoint:** all tests green. Most important checkpoint in the build — everything downstream trusts these modules.

### PROMPT 4 — Play screen

> Build `/matches/[id]/play` per spec 4.3, replay mode only for now (ignore mode=live). Wire the store, spawner, and scoring together: cards from the spawner enter the queue, one active at a time (queue cap 3, drop overflow), auto-expire unanswered at expiresAtMinute with no penalty. Build `<PredictionCard>` per spec: question, YES/NO buttons, confidence slider 55–95 snapping to whole percents with visual detents at 55/65/75/85/95, default 65, live "Potential +X / −Y" preview using computeScore, countdown, "Market says: X%". On resolution animate a toast: "Called it! +N" / "Missed. −N". Header with score, clock, REPLAY 4x badge, speed selector. Watch-state between cards: "Watching the match…". No sound effects anywhere in this project. On the fulltime event, expire any active card, stop spawning, and route to `/matches/[id]/report` after 2 seconds.

**Checkpoint:** play The Final start to finish at 4x. 5–8 cards appear, answers resolve sensibly, lands on the (empty) report route.

### PROMPT 5 — Read gauge

> Build `<ReadGauge>` per spec Section 3's formula: EMA (alpha 0.4) over the last 5 pick scores, plus the liveDelta term over open picks, clamped to ±100, rendered as a fixed horizontal bar at the top of the play screen. On every odds event: recompute, pulse the bar with Framer Motion, and nudge its fill toward green or red depending on the sign of the delta change. Add a tiny "market moved" flash indicator. Keep it one scalar, one bar — no extra metrics. Then do a motion-polish pass on exactly three moments: card lock-in, score-resolve toast, and the gauge pulse. These three animations are the product's feel — make them crisp, under 400ms each, no bounce easing.

**Checkpoint:** gauge visibly breathes with the replay's odds events and shifts with open picks. If it feels dead, iterate here — this is the one place perfectionism is allowed.

### PROMPT 6 — Wallet + full-time report

> Add Solana wallet-adapter (Phantom + Solflare) per spec 4.6: `<WalletButton>` top-right on every screen, "Continue with Solana" on landing now opens the modal and routes to /matches on connect. Never use the words "wallet" or "blockchain" in any user-facing string — audit all copy. Replay must remain fully playable with no wallet connected. Then build `/matches/[id]/report` per spec 4.4, everything except the actual mint: headline ("You beat the market by X points." / "The market beat you by X."), final score, player vs market calibration, card-by-card breakdown, Share button generating a PNG of the headline card via html2canvas, collapsed "How to verify" panel with the Merkle-proof explanation text, and a "Mint Verdict" button that for now opens the wallet modal if disconnected and otherwise shows a "coming next" disabled state.

**Checkpoint:** full loop with no wallet → report renders correct numbers → Share downloads a PNG. Connect wallet → address top-right.

### PROMPT 7 — Mint pipeline

> Implement Mint Verdict per spec 4.4 steps 1–8, devnet. First write `scripts/create-tree.ts` — a one-shot script I run manually once to create the Bubblegum Merkle tree; it prints the tree address for my env. Then the mint flow: build `VerdictMetadata` per spec Section 3; for each resolved pick call `/api/txline/proof` and pass results through a single adapter function `normalizeProof(raw): ResolvedByProof` in `lib/txline.ts` — isolate ALL assumptions about TxLINE's proof response shape inside that one function with a comment saying it must be updated against real API docs; a 404 from the proof endpoint yields `resolvedByProofs: []` and never blocks minting. Pin metadata to nft.storage (retry once on failure). Primary mint: Bubblegum cNFT to the connected wallet on the env-injected tree. If ANY step of the cNFT path throws, silently fall back to an SPL Memo transaction carrying sha256 of the metadata JSON, and continue to the same success screen. Success screen: tx signature, Solana Explorer devnet link, "View on leaderboard" button. Wallet rejection: revert with a Try again button. Tell me the exact commands to run the tree script and which env vars to set.

**Checkpoint:** run tree script, set env, complete a replay, mint, open the Explorer link. Then temporarily break the tree env var, mint again — memo fallback fires silently and still succeeds.

### PROMPT 8 — Leaderboard + live SSE

> Two tasks. First, leaderboard per spec 4.5 and 4.7: `POST /api/leaderboard` (Vercel KV, called only after mint confirmation) and `GET /api/leaderboard` (top 10 by beatMarketBy, then playerCalibration). Each row links to its Solana Explorer tx AND its ipfs metadata URI, so anyone can click through to the proofs. Empty state: "No Verdicts yet. Be the first." Second, live mode per spec 4.3 and 4.7: `GET /api/txline/stream?matchId=` as a server-side SSE proxy injecting TXLINE_API_TOKEN (the token must never appear in any client bundle — verify), and `GET /api/matches/live` proxying TxLINE fixtures with 30s cache. In the play page, mode=live opens an EventSource to the proxy and feeds `ingestLiveEvent`. Reconnect with backoff 1s/2s/4s/max 10s and a small "Reconnecting…" chip; accumulated state survives disconnects. Match select page per spec 4.2: Live section (hidden entirely if the fetch fails) + hardcoded Replays section. If no live match is available the whole app must still be fully demonstrable through replay.

**Checkpoint:** leaderboard shows a minted row with both links working. `grep -r "TXLINE_API_TOKEN" .next/static` returns nothing. Live tab works or degrades invisibly.

### PROMPT 9 — Hardening pass

> Open spec Section 6 (Acceptance Checklist). Go through every item one by one, test it in the running app, and give me a table: item, pass/fail, and for each fail the minimal fix, then apply the fixes. Then verify the mobile viewport at 375×667 — no horizontal scroll on any screen, all tap targets thumb-sized on the play screen. Then delete the /debug page.

**Checkpoint:** every checklist item passes. This prompt IS the QA phase.

### PROMPT 10 — Submission artifacts

> Write three files. (1) `README.md`: elevator pitch (2 sentences), the problem (raw live odds gated behind enterprise contracts), the approach (free-to-play calibration scoring vs live market, proof-linked on-chain Verdicts), how TxLINE powers it (list the exact endpoints used from the code), run-locally steps, deployed URL placeholder, demo video placeholder. Under 400 words, confident tone. (2) `docs/TECHNICAL.md`: core idea, architecture in one paragraph, the VerdictMetadata proof-linking design and why it matters, TxLINE endpoints consumed. (3) `docs/API-FEEDBACK.md`: a template with prompts for me to fill in 3–4 honest sentences about the TxLINE developer experience. Do not fabricate feedback — leave that to me.

**Checkpoint:** read all three, fill in the feedback yourself, record the demo video per the script in the original planning doc, and submit on Superteam Earn with 2+ hours of buffer before 23:59 UTC July 19.
