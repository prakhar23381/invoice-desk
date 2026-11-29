import { z } from "zod";

/**
 * Thresholds the rules engine uses. Stored in the `settings` table under the
 * key "rules" and editable from the Settings screen; these are the defaults.
 */
export const RuleSettings = z.object({
  /** Arithmetic slack for rounding, in rupees (line totals, subtotal + tax = total). */
  mathToleranceRupees: z.number().min(0),
  /** A line's price may differ from the PO by up to this % ... */
  priceVariancePct: z.number().min(0),
  /** ... or this many rupees on the line, whichever is smaller. Within it: approve with a note. */
  priceVarianceRupees: z.number().min(0),
  /** Total billed on a PO may exceed it by this % before anyone is asked. */
  overbillTolerancePct: z.number().min(0),
  /** Above this % over the PO, the invoice is rejected instead of held. */
  overbillRejectPct: z.number().min(0),
  /** Same vendor + same amount within this many days counts as a suspected duplicate. */
  duplicateWindowDays: z.number().int().min(0),
  /** Minimum match score (0–1) for suggesting an inferred PO. */
  poSuggestMinScore: z.number().min(0).max(1),
});
export type RuleSettings = z.infer<typeof RuleSettings>;

export const DEFAULT_RULE_SETTINGS: RuleSettings = {
  mathToleranceRupees: 1,
  priceVariancePct: 2,
  priceVarianceRupees: 500,
  overbillTolerancePct: 1,
  overbillRejectPct: 5,
  duplicateWindowDays: 30,
  poSuggestMinScore: 0.8,
};

/**
 * Demo-safety switch (PLAN §6). When on, an invoice whose file was read
 * before reuses that saved extraction instead of calling the model again, and
 * the run says so. Stored under the key "demo".
 */
export const DemoSettings = z.object({
  useCachedExtraction: z.boolean(),
});
export type DemoSettings = z.infer<typeof DemoSettings>;

export const DEFAULT_DEMO_SETTINGS: DemoSettings = {
  useCachedExtraction: true,
};
