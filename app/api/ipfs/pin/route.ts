import type { NextRequest } from "next/server";

/**
 * POST /api/ipfs/pin
 * Body: JSON metadata object. Pins via nft.storage when NFT_STORAGE_TOKEN is set.
 * Falls back to a local data URI so mint can proceed in local/dev without a token.
 */
export async function POST(req: NextRequest) {
  const body: unknown = await req.json();
  const json = JSON.stringify(body);
  const token = process.env.NFT_STORAGE_TOKEN;

  if (token) {
    try {
      const attempt = async () => {
        const res = await fetch("https://api.nft.storage/upload", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: json,
        });
        if (!res.ok) throw new Error(`nft.storage ${res.status}`);
        const data = (await res.json()) as { value?: { cid?: string } };
        const cid = data.value?.cid;
        if (!cid) throw new Error("No CID returned");
        return `ipfs://${cid}`;
      };

      try {
        const uri = await attempt();
        return Response.json({ uri });
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
        const uri = await attempt();
        return Response.json({ uri });
      }
    } catch (err) {
      console.error(err);
      return Response.json(
        { error: "Failed to pin metadata" },
        { status: 502 }
      );
    }
  }

  // Dev fallback: encode metadata as data URI (not true IPFS, but unblocks local mint)
  const b64 =
    typeof Buffer !== "undefined"
      ? Buffer.from(json, "utf8").toString("base64")
      : btoa(json);
  return Response.json({
    uri: `data:application/json;base64,${b64}`,
    warning: "NFT_STORAGE_TOKEN unset — using data URI fallback",
  });
}
