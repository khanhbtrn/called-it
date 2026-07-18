import type { NextRequest } from "next/server";

/**
 * GET /api/txline/proof?eventKind=&minute=&matchId=
 * Proxies TxLINE proof endpoint. Returns 404 when unavailable so mint continues.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const eventKind = searchParams.get("eventKind");
  const minute = searchParams.get("minute");
  const matchId = searchParams.get("matchId");

  if (!eventKind || minute === null || !matchId) {
    return Response.json({ error: "Missing params" }, { status: 400 });
  }

  const base = process.env.TXLINE_PROOF_URL;
  const token = process.env.TXLINE_API_TOKEN;

  if (!base) {
    return new Response(null, { status: 404 });
  }

  try {
    const url = base
      .replace(":eventId", `${matchId}-${eventKind}-${minute}`)
      .replace("{eventId}", `${matchId}-${eventKind}-${minute}`);

    const upstream = await fetch(
      url.includes("?")
        ? `${url}&eventKind=${eventKind}&minute=${minute}&matchId=${matchId}`
        : `${url}?eventKind=${eventKind}&minute=${minute}&matchId=${matchId}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      }
    );

    if (!upstream.ok) {
      return new Response(null, { status: 404 });
    }

    const raw: unknown = await upstream.json();
    return Response.json(raw);
  } catch {
    return new Response(null, { status: 404 });
  }
}
