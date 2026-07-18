"use client";

import { mintV1, mplBubblegum } from "@metaplex-foundation/mpl-bubblegum";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { none, publicKey } from "@metaplex-foundation/umi";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import type { WalletContextState } from "@solana/wallet-adapter-react";
import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import bs58 from "bs58";

import type { LeaderboardRow, VerdictMetadata } from "@/types/domain";

const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);

export type MintResult = {
  signature: string;
  metadataUri: string;
  explorerUrl: string;
};

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function pinMetadata(metadata: VerdictMetadata): Promise<string> {
  const attempt = async () => {
    const res = await fetch("/api/ipfs/pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(metadata),
    });
    if (!res.ok) throw new Error("Failed to pin metadata");
    const data = (await res.json()) as { uri: string };
    return data.uri;
  };

  try {
    return await attempt();
  } catch {
    await new Promise((r) => setTimeout(r, 1000));
    return attempt();
  }
}

function toGatewayUri(uri: string): string {
  if (uri.startsWith("ipfs://")) {
    return `https://nftstorage.link/ipfs/${uri.slice("ipfs://".length)}`;
  }
  // On-chain URI field is short — truncate data URIs for the cNFT attempt
  if (uri.startsWith("data:") && uri.length > 200) {
    return uri.slice(0, 200);
  }
  return uri;
}

async function mintCnft(args: {
  wallet: WalletContextState;
  metadataUri: string;
  treeAddress: string;
  rpc: string;
}): Promise<string> {
  const { wallet, metadataUri, treeAddress, rpc } = args;
  if (!wallet.publicKey) throw new Error("Wallet not connected");

  const umi = createUmi(rpc)
    .use(mplBubblegum())
    .use(walletAdapterIdentity(wallet));

  const leafOwner = publicKey(wallet.publicKey.toBase58());
  const merkleTree = publicKey(treeAddress);

  const result = await mintV1(umi, {
    leafOwner,
    merkleTree,
    metadata: {
      name: "Called It Verdict",
      symbol: "CALL",
      uri: toGatewayUri(metadataUri),
      sellerFeeBasisPoints: 0,
      collection: none(),
      creators: [
        {
          address: leafOwner,
          verified: false,
          share: 100,
        },
      ],
    },
  }).sendAndConfirm(umi);

  const sig = result.signature;
  if (typeof sig === "string") return sig;
  return bs58.encode(sig as Uint8Array);
}

async function mintMemoFallback(args: {
  wallet: WalletContextState;
  metadataJson: string;
  rpc: string;
}): Promise<string> {
  const { wallet, metadataJson, rpc } = args;
  if (!wallet.publicKey || !wallet.signTransaction) {
    throw new Error("Wallet not connected");
  }

  const hash = await sha256Hex(metadataJson);
  const connection = new Connection(rpc, "confirmed");
  const ix = new TransactionInstruction({
    keys: [{ pubkey: wallet.publicKey, isSigner: true, isWritable: false }],
    programId: MEMO_PROGRAM_ID,
    data: Buffer.from(hash, "utf8"),
  });

  const tx = new Transaction().add(ix);
  tx.feePayer = wallet.publicKey;
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash();
  tx.recentBlockhash = blockhash;

  const signed = await wallet.signTransaction(tx);
  const signature = await connection.sendRawTransaction(signed.serialize());
  await connection.confirmTransaction(
    { signature, blockhash, lastValidBlockHeight },
    "confirmed"
  );
  return signature;
}

function explorerUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export async function mintVerdict(args: {
  wallet: WalletContextState;
  metadata: VerdictMetadata;
  leaderboardBase: Omit<LeaderboardRow, "verdictMintTx" | "metadataUri">;
}): Promise<MintResult> {
  const rpc =
    process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
  const tree = process.env.NEXT_PUBLIC_MERKLE_TREE ?? "";
  const metadataJson = JSON.stringify(args.metadata);

  const metadataUri = await pinMetadata(args.metadata);

  let signature: string;
  try {
    if (!tree) throw new Error("NEXT_PUBLIC_MERKLE_TREE unset");
    signature = await mintCnft({
      wallet: args.wallet,
      metadataUri,
      treeAddress: tree,
      rpc,
    });
  } catch {
    // Silent fallback — user never sees which path was used (Decision 5)
    signature = await mintMemoFallback({
      wallet: args.wallet,
      metadataJson,
      rpc,
    });
  }

  const row: LeaderboardRow = {
    ...args.leaderboardBase,
    verdictMintTx: signature,
    metadataUri,
  };

  await fetch("/api/leaderboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(row),
  });

  return {
    signature,
    metadataUri,
    explorerUrl: explorerUrl(signature),
  };
}
