import type { TxLineEvent } from "@/types/domain";

/**
 * Shape embedded in VerdictMetadata.resolvedByProofs[].
 * Keep in sync with types/domain.ts VerdictMetadata picks[].resolvedByProofs.
 */
export type ResolvedByProof = {
  eventKind: TxLineEvent["kind"];
  eventMinute: number;
  txLineMerkleRoot: string;
  txLineLeafProof: string;
  solanaAnchorTx: string;
};

/**
 * ONLY place in the codebase that may read a raw TxLINE proof response.
 * Update field mappings here when real TxLINE API docs are verified (Decision 7).
 *
 * Assumed stub shape until docs are confirmed:
 *   { merkleRoot | root, leafProof | proof | leaf, solanaAnchorTx | anchorTx | signature }
 */
export function normalizeProof(raw: unknown): ResolvedByProof {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const eventKind = (obj.eventKind ?? obj.kind ?? "odds") as TxLineEvent["kind"];
  const eventMinute = Number(obj.eventMinute ?? obj.minute ?? 0);

  const txLineMerkleRoot = String(
    obj.txLineMerkleRoot ?? obj.merkleRoot ?? obj.root ?? ""
  );
  const txLineLeafProof = String(
    obj.txLineLeafProof ?? obj.leafProof ?? obj.proof ?? obj.leaf ?? ""
  );
  const solanaAnchorTx = String(
    obj.solanaAnchorTx ?? obj.anchorTx ?? obj.signature ?? obj.tx ?? ""
  );

  return {
    eventKind,
    eventMinute,
    txLineMerkleRoot,
    txLineLeafProof,
    solanaAnchorTx,
  };
}

export async function fetchProofForPick(args: {
  matchId: string;
  eventKind: TxLineEvent["kind"];
  minute: number;
}): Promise<ResolvedByProof[]> {
  try {
    const qs = new URLSearchParams({
      matchId: args.matchId,
      eventKind: args.eventKind,
      minute: String(args.minute),
    });
    const res = await fetch(`/api/txline/proof?${qs.toString()}`);
    if (res.status === 404) return [];
    if (!res.ok) return [];
    const raw: unknown = await res.json();
    return [normalizeProof(raw)];
  } catch {
    return [];
  }
}
