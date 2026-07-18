import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Stub match select — full Live + Replays UI arrives in Step 8. */
export default function MatchesPage() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 py-16">
      <Link
        href="/"
        className="text-xs text-muted-foreground hover:text-foreground"
      >
        ← Back
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Matches</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Live match list comes later. Replay is ready now.
      </p>

      <div className="mt-8">
        <h2 className="text-sm font-medium text-muted-foreground">Replays</h2>
        <Link
          href="/matches/final/play?mode=replay"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "mt-3 h-auto w-full flex-col items-start gap-1 border-[#00D68F]/40 py-4 text-left hover:bg-[#00D68F]/10"
          )}
        >
          <span className="text-base font-semibold text-foreground">
            The Final
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            Argentina vs France · Replay
          </span>
        </Link>
      </div>
    </div>
  );
}
