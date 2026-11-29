"use client";
/** A number that counts up to its value on first show and eases to new values (PLAN §8.5 #7). */
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { dur, ease } from "./motion";

export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(reduce ? value : 0);

  useEffect(() => {
    const controls = animate(from.current, value, {
      duration: reduce ? 0 : dur.slow02,
      ease: ease.expressive,
      onUpdate: (v) => setShown(v),
    });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);

  return <span className="num">{format(shown)}</span>;
}
