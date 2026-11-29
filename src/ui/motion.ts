/**
 * Carbon motion tokens for the Motion library (values from @carbon/motion).
 * Productive = quick, routine UI; expressive = key moments the eye should catch.
 */
export const dur = {
  fast01: 0.07,
  fast02: 0.11,
  moderate01: 0.15,
  moderate02: 0.24,
  slow01: 0.4,
  slow02: 0.7,
} as const;

type Bezier = [number, number, number, number];
export const ease = {
  productive: [0.2, 0, 0.38, 0.9] as Bezier,
  expressive: [0.4, 0.14, 0.3, 1] as Bezier,
  entrance: [0, 0, 0.3, 1] as Bezier,
  entranceProductive: [0, 0, 0.38, 0.9] as Bezier,
  exit: [0.2, 0, 1, 0.9] as Bezier,
};

/** Each pipeline stage stays on screen at least this long, so viewers can follow (PLAN §8.5). */
export const MIN_STAGE_MS = 400;
