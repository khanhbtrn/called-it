import { LandingActions } from "@/components/LandingActions";

export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(0,214,143,0.18),_transparent_55%),radial-gradient(ellipse_at_bottom,_rgba(0,214,143,0.06),_transparent_50%)]"
      />

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <h1 className="font-heading text-5xl font-bold tracking-tight text-foreground sm:text-7xl">
          Called It
        </h1>
        <p className="mt-4 max-w-md text-base text-muted-foreground sm:text-lg">
          Read the game before the market does.
        </p>

        <LandingActions />
      </main>

      <footer className="relative z-10 px-6 pb-8 text-center text-xs text-muted-foreground">
        Built for the TxODDS × Solana World Cup Hackathon
      </footer>
    </div>
  );
}
