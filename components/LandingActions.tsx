"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { truncateAddress } from "@/lib/reportStats";
import { cn } from "@/lib/utils";

export function LandingActions() {
  const { connected, publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const router = useRouter();
  const pendingRoute = useRef(false);

  useEffect(() => {
    if (connected && pendingRoute.current) {
      pendingRoute.current = false;
      router.push("/matches");
    }
  }, [connected, router]);

  const continueLabel =
    connected && publicKey
      ? `Continue as ${truncateAddress(publicKey.toBase58())}`
      : "Continue with Solana";

  return (
    <div className="mt-10 flex w-full max-w-sm flex-col gap-3">
      <Button
        size="lg"
        className="h-12 w-full bg-[#00D68F] text-base font-semibold text-[#0a0f0d] hover:bg-[#00D68F]/90"
        onClick={() => {
          if (connected) {
            router.push("/matches");
            return;
          }
          pendingRoute.current = true;
          setVisible(true);
        }}
      >
        {continueLabel}
      </Button>
      <Link
        href="/matches/final/play?mode=replay"
        className={cn(
          buttonVariants({ variant: "outline", size: "lg" }),
          "h-12 w-full border-[#00D68F]/40 text-base font-semibold text-foreground hover:bg-[#00D68F]/10"
        )}
      >
        Play The Final (Replay)
      </Link>
    </div>
  );
}
