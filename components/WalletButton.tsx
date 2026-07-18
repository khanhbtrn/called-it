"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { useCallback } from "react";

import { Button } from "@/components/ui/button";
import { truncateAddress } from "@/lib/reportStats";

export function WalletButton() {
  const { publicKey, connected, disconnecting } = useWallet();
  const { setVisible } = useWalletModal();

  const onClick = useCallback(() => {
    if (connected) {
      setVisible(true);
      return;
    }
    setVisible(true);
  }, [connected, setVisible]);

  const label =
    connected && publicKey
      ? truncateAddress(publicKey.toBase58())
      : disconnecting
        ? "…"
        : "Connect";

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={onClick}
      className="border-[#00D68F]/40 font-medium hover:bg-[#00D68F]/10"
    >
      {label}
    </Button>
  );
}
