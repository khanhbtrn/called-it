"use client";

import type { ReactNode } from "react";

import { WalletButton } from "@/components/WalletButton";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="pointer-events-none fixed right-4 top-4 z-40">
        <div className="pointer-events-auto">
          <WalletButton />
        </div>
      </div>
      {children}
    </div>
  );
}
