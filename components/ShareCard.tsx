"use client";

import { forwardRef } from "react";

import type { Match } from "@/types/domain";
import type { ReportStats } from "@/lib/reportStats";

type Props = {
  match: Match;
  stats: ReportStats;
};

/**
 * Fixed 1080×1080 share art. Uses only inline hex colors so html2canvas
 * doesn't choke on CSS variables / oklch.
 */
export const ShareCard = forwardRef<HTMLDivElement, Props>(
  function ShareCard({ match, stats }, ref) {
    const beat = stats.beatMarketBy >= 0;
    const scoreLabel =
      stats.finalScore > 0 ? `+${stats.finalScore}` : `${stats.finalScore}`;

    return (
      <div
        ref={ref}
        style={{
          position: "fixed",
          left: -10000,
          top: 0,
          width: 1080,
          height: 1080,
          boxSizing: "border-box",
          padding: 72,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background:
            "linear-gradient(160deg, #0c1612 0%, #0a0f0d 45%, #0f1f18 100%)",
          color: "#f2f7f4",
          fontFamily:
            'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
        }}
      >
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span
              style={{
                fontSize: 42,
                fontWeight: 800,
                letterSpacing: "-0.03em",
                color: "#00D68F",
              }}
            >
              Called It
            </span>
            <span
              style={{
                fontSize: 22,
                fontWeight: 600,
                color: "#8a9a92",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
              }}
            >
              {match.home.short} vs {match.away.short}
            </span>
          </div>

          <p
            style={{
              marginTop: 64,
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.15,
              letterSpacing: "-0.03em",
              maxWidth: 900,
            }}
          >
            {stats.headline}
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 24,
          }}
        >
          <Stat
            label="Final score"
            value={scoreLabel}
            accent={stats.finalScore >= 0}
          />
          <Stat
            label="Your calibration"
            value={`${Math.round(stats.playerCalibration * 100)}%`}
            accent
          />
          <Stat
            label="Market calibration"
            value={`${Math.round(stats.marketCalibration * 100)}%`}
          />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(0,214,143,0.25)",
            paddingTop: 32,
          }}
        >
          <span style={{ fontSize: 24, color: "#8a9a92" }}>
            {stats.correctCount}/{stats.picksCount} correct
            {beat ? " · beat the market" : " · market won"}
          </span>
          <span style={{ fontSize: 22, fontWeight: 600, color: "#00D68F" }}>
            called-it.app
          </span>
        </div>
      </div>
    );
  }
);

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div
      style={{
        background: "#121a16",
        borderRadius: 20,
        padding: "28px 24px",
        border: "1px solid rgba(0,214,143,0.18)",
      }}
    >
      <div
        style={{
          fontSize: 18,
          color: "#8a9a92",
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          marginBottom: 12,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: 48,
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          color: accent ? "#00D68F" : "#f2f7f4",
        }}
      >
        {value}
      </div>
    </div>
  );
}
