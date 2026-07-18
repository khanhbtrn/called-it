"use client";

import { motion } from "framer-motion";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { computeScore } from "@/lib/scoring";
import type { PredictionCard as PredictionCardModel } from "@/types/domain";

const DETENTS = [55, 65, 75, 85, 95] as const;
const EASE = [0.25, 0.1, 0.25, 1] as const;

type Props = {
  card: PredictionCardModel;
  currentMinute: number;
  onLock: (answer: "yes" | "no", confidence: number) => void;
};

export function PredictionCard({ card, currentMinute, onLock }: Props) {
  const [confidencePct, setConfidencePct] = useState(65);
  const locked = card.status === "answered";
  const confidence = confidencePct / 100;
  const remaining = Math.max(0, card.expiresAtMinute - currentMinute);

  const potentialCorrect = useMemo(
    () =>
      computeScore(
        {
          answer: "yes",
          confidence,
          marketProbAtLock: card.marketProbAtSpawn,
        },
        "yes"
      ),
    [confidence, card.marketProbAtSpawn]
  );

  const potentialWrong = useMemo(
    () =>
      computeScore(
        {
          answer: "yes",
          confidence,
          marketProbAtLock: card.marketProbAtSpawn,
        },
        "no"
      ),
    [confidence, card.marketProbAtSpawn]
  );

  return (
    <motion.div
      className="w-full rounded-xl border border-[#00D68F]/30 bg-card p-4"
      animate={
        locked
          ? {
              scale: [1, 1.02, 1],
              borderColor: [
                "rgba(0,214,143,0.3)",
                "rgba(0,214,143,0.95)",
                "rgba(0,214,143,0.55)",
              ],
            }
          : { scale: 1 }
      }
      transition={{ duration: 0.32, ease: EASE }}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-left text-base font-semibold leading-snug">
          {card.question}
        </p>
        <span className="shrink-0 rounded-md bg-secondary px-2 py-1 font-mono text-xs text-muted-foreground">
          {remaining < 1
            ? `${Math.max(0, Math.ceil(remaining * 60))}s`
            : `${Math.ceil(remaining)}′`}
        </span>
      </div>

      <p className="mt-2 text-sm text-muted-foreground">
        Market says:{" "}
        <span className="font-medium text-[#00D68F]">
          {Math.round(card.marketProbAtSpawn * 100)}%
        </span>
      </p>

      <div className="mt-5">
        <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
          <span>Confidence</span>
          <span className="font-mono text-foreground">{confidencePct}%</span>
        </div>
        <input
          type="range"
          min={55}
          max={95}
          step={1}
          value={confidencePct}
          disabled={locked}
          onChange={(e) => setConfidencePct(Number(e.target.value))}
          className="w-full accent-[#00D68F] disabled:opacity-50"
          aria-label="Confidence"
        />
        <div className="relative mt-1 h-4">
          {DETENTS.map((d) => (
            <span
              key={d}
              className="absolute top-0 -translate-x-1/2 text-[10px] text-muted-foreground"
              style={{ left: `${((d - 55) / 40) * 100}%` }}
            >
              {d}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-3 text-center text-sm text-muted-foreground">
        Potential{" "}
        <span className="font-medium text-[#00D68F]">+{potentialCorrect}</span>
        {" / "}
        <span className="font-medium text-red-400">{potentialWrong}</span>
      </p>

      {locked ? (
        <motion.p
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: EASE }}
          className="mt-4 text-center text-sm font-medium text-[#00D68F]"
        >
          Locked in — waiting for the window to close…
        </motion.p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button
            size="lg"
            className="h-12 bg-[#00D68F] text-base font-semibold text-[#0a0f0d] hover:bg-[#00D68F]/90"
            onClick={() => onLock("yes", confidence)}
          >
            YES
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-12 border-red-400/40 text-base font-semibold hover:bg-red-400/10"
            onClick={() => onLock("no", confidence)}
          >
            NO
          </Button>
        </div>
      )}
    </motion.div>
  );
}
