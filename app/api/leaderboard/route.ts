import type { NextRequest } from "next/server";

import type { LeaderboardRow } from "@/types/domain";

const MEMORY_KEY = "called-it:leaderboard";

/** In-process fallback when Vercel KV env vars are missing (local hackathon dev). */
const memoryStore: LeaderboardRow[] = [];

function hasKv(): boolean {
  return Boolean(
    process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN
  );
}

async function readAll(): Promise<LeaderboardRow[]> {
  if (hasKv()) {
    try {
      const { kv } = await import("@vercel/kv");
      const rows = await kv.get<LeaderboardRow[]>(MEMORY_KEY);
      return rows ?? [];
    } catch (err) {
      console.error(err);
      return [...memoryStore];
    }
  }
  return [...memoryStore];
}

async function writeAll(rows: LeaderboardRow[]) {
  memoryStore.length = 0;
  memoryStore.push(...rows);
  if (hasKv()) {
    try {
      const { kv } = await import("@vercel/kv");
      await kv.set(MEMORY_KEY, rows);
    } catch (err) {
      console.error(err);
    }
  }
}

function rank(rows: LeaderboardRow[]): LeaderboardRow[] {
  return [...rows].sort((a, b) => {
    if (b.beatMarketBy !== a.beatMarketBy) return b.beatMarketBy - a.beatMarketBy;
    return b.playerCalibration - a.playerCalibration;
  });
}

export async function GET() {
  const rows = rank(await readAll()).slice(0, 10);
  return Response.json(rows);
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Partial<LeaderboardRow>;
  if (!body.verdictMintTx) {
    return Response.json({ error: "verdictMintTx required" }, { status: 400 });
  }

  const row: LeaderboardRow = {
    wallet: String(body.wallet ?? ""),
    matchId: String(body.matchId ?? ""),
    finalScore: Number(body.finalScore ?? 0),
    beatMarketBy: Number(body.beatMarketBy ?? 0),
    playerCalibration: Number(body.playerCalibration ?? 0),
    verdictMintTx: String(body.verdictMintTx),
    metadataUri: String(body.metadataUri ?? ""),
    mintedAtISO: String(body.mintedAtISO ?? new Date().toISOString()),
  };

  const existing = await readAll();
  existing.push(row);
  await writeAll(existing);

  return Response.json({ ok: true });
}
