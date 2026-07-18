/**
 * One-shot Bubblegum Merkle tree creator (devnet).
 *
 * Usage:
 *   1. Create a funded devnet keypair JSON (solana-keygen / phantom export as byte array).
 *   2. Set TREE_PAYER_SECRET to a base58 secret key OR a JSON byte array string.
 *   3. Run: npx tsx scripts/create-tree.ts
 *   4. Copy the printed address into NEXT_PUBLIC_MERKLE_TREE in .env.local
 *
 * Tree is created with public: true so any connected player can mint Verdicts.
 */

import { createTree, mplBubblegum } from "@metaplex-foundation/mpl-bubblegum";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
  createSignerFromKeypair,
  generateSigner,
  keypairIdentity,
  publicKey,
} from "@metaplex-foundation/umi";
import bs58 from "bs58";

function loadSecret(): Uint8Array {
  const raw = process.env.TREE_PAYER_SECRET;
  if (!raw) {
    throw new Error(
      "Set TREE_PAYER_SECRET to a base58 secret key or JSON byte-array string."
    );
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    return Uint8Array.from(JSON.parse(trimmed) as number[]);
  }
  return bs58.decode(trimmed);
}

async function main() {
  const rpc =
    process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
  const umi = createUmi(rpc).use(mplBubblegum());

  const secret = loadSecret();
  const keypair = umi.eddsa.createKeypairFromSecretKey(secret);
  const signer = createSignerFromKeypair(umi, keypair);
  umi.use(keypairIdentity(signer));

  const merkleTree = generateSigner(umi);

  console.log("Creating public Bubblegum tree on", rpc);
  console.log("Payer:", publicKey(signer.publicKey));

  // Small tree is enough for a hackathon (2^14 = 16384 leaves)
  const builder = await createTree(umi, {
    merkleTree,
    maxDepth: 14,
    maxBufferSize: 64,
    public: true,
  });
  await builder.sendAndConfirm(umi);

  console.log("\n✓ Tree created.");
  console.log("NEXT_PUBLIC_MERKLE_TREE=" + merkleTree.publicKey);
  console.log(
    "\nAdd that line to .env.local, restart `npm run dev`, then Mint Verdict."
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
