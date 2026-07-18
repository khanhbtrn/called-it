"use client";

import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { useEffect, useRef, useState } from "react";

type Props = {
  value: number; // -100..+100
  oddsPulseSeq: number;
};

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function ReadGauge({ value, oddsPulseSeq }: Props) {
  const prevValue = useRef(value);
  const prevPulse = useRef(0);
  const controls = useAnimationControls();
  const [flash, setFlash] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const [nudgePositive, setNudgePositive] = useState(true);

  useEffect(() => {
    if (oddsPulseSeq <= 0 || oddsPulseSeq === prevPulse.current) return;
    prevPulse.current = oddsPulseSeq;

    const delta = value - prevValue.current;
    const positive = delta >= 0;
    setNudgePositive(positive);
    prevValue.current = value;
    setFlashKey((k) => k + 1);
    setFlash(true);

    void controls.start({
      scaleY: [1, 1.55, 1],
      boxShadow: positive
        ? [
            "0 0 0 0 rgba(0,214,143,0)",
            "0 0 12px 0 rgba(0,214,143,0.45)",
            "0 0 0 0 rgba(0,214,143,0)",
          ]
        : [
            "0 0 0 0 rgba(248,113,113,0)",
            "0 0 12px 0 rgba(248,113,113,0.4)",
            "0 0 0 0 rgba(248,113,113,0)",
          ],
      transition: { duration: 0.36, ease: EASE },
    });

    const t = setTimeout(() => setFlash(false), 320);
    return () => clearTimeout(t);
  }, [oddsPulseSeq, value, controls]);

  useEffect(() => {
    prevValue.current = value;
  }, [value]);

  const fillPct = Math.min(100, Math.abs(value));
  const isPositive = value >= 0;

  return (
    <div className="w-full">
      <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
        <span>Read</span>
        <AnimatePresence>
          {flash && (
            <motion.span
              key={flashKey}
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: EASE }}
              className={nudgePositive ? "text-[#00D68F]" : "text-red-400"}
            >
              market moved
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <motion.div
        animate={controls}
        className="relative h-2.5 w-full overflow-hidden rounded-full bg-secondary"
      >
        <div className="absolute left-1/2 top-0 z-10 h-full w-px -translate-x-1/2 bg-foreground/25" />

        <motion.div
          className={`absolute top-0 h-full ${
            isPositive
              ? "left-1/2 origin-left bg-[#00D68F]"
              : "right-1/2 origin-right bg-red-400"
          }`}
          initial={false}
          animate={{ width: `${fillPct / 2}%` }}
          transition={{ duration: 0.32, ease: EASE }}
        />
      </motion.div>
    </div>
  );
}
