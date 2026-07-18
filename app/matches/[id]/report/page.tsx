"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import { ShareCard } from "@/components/ShareCard";
import { Button } from "@/components/ui/button";
import { mintVerdict, type MintResult } from "@/lib/mint";
import { computeReportStats } from "@/lib/reportStats";
import { buildVerdictMetadata } from "@/lib/verdict";
import { useMatchStore } from "@/store/match";

type MintPhase = "idle" | "minting" | "success" | "rejected";

export default function ReportPage() {
  const params = useParams<{ id: string }>();
  const match = useMatchStore((s) => s.match);
  const status = useMatchStore((s) => s.status);
  const picks = useMatchStore((s) => s.picks);
  const resolvedCards = useMatchStore((s) => s.resolvedCards);
  const totalScore = useMatchStore((s) => s.totalScore);
  const clearSession = useMatchStore((s) => s.clearSession);

  const wallet = useWallet();
  const { connected, publicKey } = wallet;
  const { setVisible } = useWalletModal();

  const shareRef = useRef<HTMLDivElement>(null);
  const [sharing, setSharing] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [mintPhase, setMintPhase] = useState<MintPhase>("idle");
  const [mintResult, setMintResult] = useState<MintResult | null>(null);
  const [mintError, setMintError] = useState<string | null>(null);

  const stats = useMemo(
    () => computeReportStats(picks, resolvedCards, totalScore),
    [picks, resolvedCards, totalScore]
  );

  const ready = status === "finished" && match !== null;

  async function onShare() {
    if (!shareRef.current || sharing) return;
    setSharing(true);
    try {
      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(shareRef.current, {
        backgroundColor: "#0a0f0d",
        scale: 1,
        width: 1080,
        height: 1080,
        windowWidth: 1080,
        windowHeight: 1080,
      });
      const link = document.createElement("a");
      link.download = `called-it-${params.id}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (err) {
      console.error(err);
    } finally {
      setSharing(false);
    }
  }

  async function onMint() {
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    if (!match || mintPhase === "minting") return;

    setMintPhase("minting");
    setMintError(null);
    setMintResult(null);

    try {
      const metadata = await buildVerdictMetadata({
        match,
        picks,
        resolvedCards,
        totalScore,
        player: publicKey.toBase58(),
      });

      const result = await mintVerdict({
        wallet,
        metadata,
        leaderboardBase: {
          wallet: publicKey.toBase58(),
          matchId: match.id,
          finalScore: stats.finalScore,
          beatMarketBy: stats.beatMarketBy,
          playerCalibration: stats.playerCalibration,
          mintedAtISO: metadata.mintedAtISO,
        },
      });

      setMintResult(result);
      setMintPhase("success");
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : "Mint failed";
      // Wallet rejection / user cancel
      if (
        /reject|cancel|denied|User rejected/i.test(message) ||
        (err && typeof err === "object" && "code" in err && (err as { code: number }).code === 4001)
      ) {
        setMintPhase("rejected");
        setMintError(null);
        return;
      }
      setMintPhase("idle");
      setMintError(message);
    }
  }

  if (!ready || !match) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center">
        <h1 className="text-2xl font-bold">No report yet</h1>
        <p className="text-muted-foreground">
          Finish a match to see your full-time report.
        </p>
        <Link
          href="/matches/final/play?mode=replay"
          className="text-sm text-[#00D68F] hover:underline"
        >
          Play The Final (Replay)
        </Link>
      </div>
    );
  }

  if (mintPhase === "success" && mintResult) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-6 px-4 py-16 text-center">
        <p className="text-xs uppercase tracking-wide text-[#00D68F]">
          Verdict minted
        </p>
        <h1 className="text-3xl font-bold tracking-tight">You called it.</h1>
        <p className="break-all font-mono text-xs text-muted-foreground">
          {mintResult.signature}
        </p>
        <div className="flex w-full max-w-sm flex-col gap-3">
          <a
            href={mintResult.explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-12 items-center justify-center rounded-lg bg-[#00D68F] text-base font-semibold text-[#0a0f0d] hover:bg-[#00D68F]/90"
          >
            View on Explorer
          </a>
          <Link
            href="/leaderboard"
            className="inline-flex h-12 items-center justify-center rounded-lg border border-[#00D68F]/40 text-base font-semibold hover:bg-[#00D68F]/10"
          >
            View on leaderboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 pb-16 pt-14">
      <Link
        href="/"
        onClick={() => clearSession()}
        className="text-xs text-muted-foreground hover:text-foreground"
      >
        ← Back
      </Link>

      <div className="mt-6 rounded-xl border border-[#00D68F]/30 bg-card p-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          {match.home.short} vs {match.away.short}
        </p>
        <h1 className="mt-2 text-2xl font-bold leading-snug tracking-tight sm:text-3xl">
          {stats.headline}
        </h1>
        <div className="mt-6 grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-xs text-muted-foreground">Final score</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {stats.finalScore > 0 ? `+${stats.finalScore}` : stats.finalScore}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Your calibration</p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#00D68F]">
              {Math.round(stats.playerCalibration * 100)}%
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Market calibration</p>
            <p className="mt-1 font-mono text-xl font-semibold">
              {Math.round(stats.marketCalibration * 100)}%
            </p>
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          {stats.correctCount}/{stats.picksCount} correct
        </p>
      </div>

      <div className="mt-8">
        <h2 className="text-sm font-medium text-muted-foreground">
          Card by card
        </h2>
        <ul className="mt-3 space-y-3">
          {stats.rows.map((row) => (
            <li
              key={row.cardId}
              className="rounded-lg border border-border bg-card/60 p-3 text-sm"
            >
              <p className="font-medium leading-snug">{row.question}</p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>
                  You:{" "}
                  <span className="text-foreground">
                    {row.answer.toUpperCase()} @{" "}
                    {Math.round(row.confidence * 100)}%
                  </span>
                </span>
                <span>
                  Market:{" "}
                  <span className="text-foreground">
                    {Math.round(row.marketProbAtLock * 100)}%
                  </span>
                </span>
                <span>
                  Result:{" "}
                  <span className="text-foreground">
                    {row.result.toUpperCase()}
                  </span>
                </span>
                <span
                  className={
                    row.score >= 0 ? "text-[#00D68F]" : "text-red-400"
                  }
                >
                  {row.score >= 0 ? `+${row.score}` : row.score}
                </span>
              </div>
            </li>
          ))}
          {stats.rows.length === 0 && (
            <li className="text-sm text-muted-foreground">
              No answered cards this match.
            </li>
          )}
        </ul>
      </div>

      <div className="mt-8 flex flex-col gap-3">
        {mintPhase === "rejected" ? (
          <Button
            size="lg"
            className="h-12 bg-[#00D68F] text-base font-semibold text-[#0a0f0d] hover:bg-[#00D68F]/90"
            onClick={onMint}
          >
            Try again
          </Button>
        ) : (
          <Button
            size="lg"
            className="h-12 bg-[#00D68F] text-base font-semibold text-[#0a0f0d] hover:bg-[#00D68F]/90"
            onClick={onMint}
            disabled={mintPhase === "minting"}
          >
            {mintPhase === "minting"
              ? "Minting…"
              : connected
                ? "Mint Verdict"
                : "Mint Verdict"}
          </Button>
        )}
        <Button
          size="lg"
          variant="outline"
          className="h-12 border-[#00D68F]/40"
          onClick={onShare}
          disabled={sharing}
        >
          {sharing ? "Saving image…" : "Share"}
        </Button>
        {mintError && (
          <p className="text-center text-xs text-red-400">{mintError}</p>
        )}
        <p className="text-center text-xs text-muted-foreground">
          Share downloads a square image. Mint Verdict anchors your result on
          Solana (devnet).
        </p>
      </div>

      <div className="mt-8 rounded-lg border border-border">
        <button
          type="button"
          className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium"
          onClick={() => setVerifyOpen((o) => !o)}
          aria-expanded={verifyOpen}
        >
          How to verify
          <span className="text-muted-foreground">{verifyOpen ? "−" : "+"}</span>
        </button>
        {verifyOpen && (
          <div className="border-t border-border px-4 py-3 text-sm leading-relaxed text-muted-foreground">
            Each Verdict embeds Merkle proofs from TxLINE for the events that
            resolved your picks, then anchors that metadata on Solana. Anyone
            can open the mint transaction and the IPFS metadata URI to
            independently check that your score matches the recorded market and
            match events — no trust in our leaderboard required.
          </div>
        )}
      </div>

      <ShareCard ref={shareRef} match={match} stats={stats} />
    </div>
  );
}
