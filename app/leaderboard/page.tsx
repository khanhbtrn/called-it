"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import type { LeaderboardRow } from "@/types/domain";
import { truncateAddress } from "@/lib/reportStats";

/** Minimal leaderboard so Mint success "View on leaderboard" works. Full UI in Step 8. */
export default function LeaderboardPage() {
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [error, setError] = useState(false);

  async function load() {
    setError(false);
    try {
      const res = await fetch("/api/leaderboard");
      if (!res.ok) throw new Error("fail");
      setRows((await res.json()) as LeaderboardRow[]);
    } catch {
      setError(true);
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 py-16">
      <Link
        href="/"
        className="text-xs text-muted-foreground hover:text-foreground"
      >
        ← Back
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Leaderboard</h1>

      {rows === null && (
        <p className="mt-8 text-sm text-muted-foreground">Loading…</p>
      )}

      {error && (
        <div className="mt-8">
          <p className="text-sm text-muted-foreground">Couldn’t load rankings.</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 text-sm text-[#00D68F] hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {rows && rows.length === 0 && !error && (
        <p className="mt-8 text-sm text-muted-foreground">
          No Verdicts yet. Be the first.
        </p>
      )}

      {rows && rows.length > 0 && (
        <ul className="mt-8 space-y-3">
          {rows.map((row, i) => (
            <li
              key={`${row.verdictMintTx}-${i}`}
              className="rounded-lg border border-border bg-card/60 p-3 text-sm"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono font-medium">
                  {truncateAddress(row.wallet)}
                </span>
                <span className="text-[#00D68F]">
                  {row.beatMarketBy >= 0 ? "+" : ""}
                  {row.beatMarketBy}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {row.matchId} · score {row.finalScore} · cal{" "}
                {Math.round(row.playerCalibration * 100)}%
              </p>
              <div className="mt-2 flex gap-3 text-xs">
                <a
                  href={`https://explorer.solana.com/tx/${row.verdictMintTx}?cluster=devnet`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#00D68F] hover:underline"
                >
                  Explorer
                </a>
                <a
                  href={
                    row.metadataUri.startsWith("ipfs://")
                      ? `https://nftstorage.link/ipfs/${row.metadataUri.slice(7)}`
                      : row.metadataUri
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#00D68F] hover:underline"
                >
                  Proofs
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
