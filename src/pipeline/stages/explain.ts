/**
 * Stage 8 — Explain. The model gets the decision and the rule results (not
 * the PDF) and writes a summary for the reviewer and, for hold/reject, a
 * draft email to the vendor. It cannot change the decision: the decision is
 * already made and is not part of what it returns.
 *
 * If the model call fails, a plain template explanation is used instead, so
 * a run never fails at this stage.
 */
import { z } from "zod";
import { generateJson } from "../../lib/llm";
import { rupees } from "../../lib/money";
import type { Extraction } from "../extraction";
import type { Decision, RuleOutcome, VendorRec } from "../types";
import type { StageResult } from "./common";

export const Explanation = z.object({
  summary: z.string().describe("2–3 sentences for the AP reviewer: what the invoice is, the decision, and why"),
  reviewerQuestion: z
    .string()
    .nullable()
    .describe("For hold only: the one question the reviewer must answer to clear it. null otherwise"),
  vendorEmail: z
    .object({ subject: z.string(), body: z.string() })
    .nullable()
    .describe("For reject, or a hold that needs something from the vendor: a short email to the vendor. null otherwise"),
});
export type Explanation = z.infer<typeof Explanation>;

const SYSTEM = `You write short explanations of invoice decisions for the accounts-payable team at Kestrel Foods Pvt Ltd, Bengaluru.

The decision has already been made by fixed rules. Explain it; never question, soften or change it.
- Use only the facts given. Do not invent numbers, dates or names, and keep each date attached to what it describes (an invoice date is not an approval date).
- Plain English, no jargon or rule codes in the text. Indian rupee formatting as given (₹1,12,500).
- summary: 2–3 sentences. Lead with the decision and the main reason.
- reviewerQuestion: for "hold" only — the single question a reviewer must answer to clear it. Otherwise null.
- vendorEmail: for "reject", or for a "hold" where the vendor must supply or confirm something (bank change, missing PO, wrong amounts). Polite, specific, under 120 words, signed "Accounts Payable, Kestrel Foods". For an approve, or a hold that only needs an internal check, null.
- Never put a bank account number in the email; ask the vendor to confirm by phone instead.`;

export interface ExplainInput {
  decision: Decision;
  rules: RuleOutcome[];
  ex: Extraction | null;
  vendor: VendorRec | null;
  poNumber: string | null;
  skipAi?: boolean;
}

export async function explain(input: ExplainInput): Promise<StageResult<Explanation>> {
  const fallback = templateExplanation(input);
  if (input.skipAi) return { headline: "Template explanation (AI skipped)", output: fallback };

  const flagged = input.rules.filter((r) => r.action !== "none");
  const facts = {
    decision: input.decision,
    vendor: input.vendor?.name ?? input.ex?.vendorName ?? null,
    invoiceNumber: input.ex?.invoiceNumber ?? null,
    invoiceDate: input.ex?.invoiceDate ?? null,
    total: input.ex?.total != null ? rupees(input.ex.total) : null,
    purchaseOrder: input.poNumber,
    problems: flagged.map((r) => ({ severity: r.action, finding: r.message })),
    checksPassed: input.rules.filter((r) => r.action === "none").map((r) => r.message),
  };

  try {
    const res = await generateJson({
      system: SYSTEM,
      prompt: `Explain this decision.\n\n${JSON.stringify(facts, null, 2)}`,
      schema: Explanation,
      effort: "low",
      budgetMs: 30_000,
    });
    return {
      headline: "Summary written for the reviewer" + (res.data.vendorEmail ? ", vendor email drafted" : ""),
      output: {
        ...res.data,
        reviewerQuestion: input.decision === "hold" ? res.data.reviewerQuestion : null,
        vendorEmail: input.decision === "approve" ? null : res.data.vendorEmail,
      },
      ai: { provider: res.provider, model: res.model, inputTokens: res.inputTokens, outputTokens: res.outputTokens },
    };
  } catch (err) {
    return {
      headline: "AI explanation unavailable; used the template",
      status: "warn",
      output: fallback,
      warnings: [`Explanation model call failed: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
}

export function templateExplanation({ decision, rules, ex, vendor, poNumber }: ExplainInput): Explanation {
  const flagged = rules.filter((r) => r.action !== "none");
  const who = vendor?.name ?? ex?.vendorName ?? "Unknown vendor";
  const what = `${who} invoice ${ex?.invoiceNumber ?? "(no number)"}${ex?.total != null ? ` for ${rupees(ex.total)}` : ""}${poNumber ? ` against ${poNumber}` : ""}`;
  const verdict = { approve: "approved", hold: "held for review", reject: "rejected" }[decision];
  const summary = flagged.length
    ? `${what} is ${verdict}. ${flagged.map((r) => r.message).join(" ")}`
    : `${what} is ${verdict}: every check passed.`;
  const blocking = flagged.filter((r) => r.action === "hold" || r.action === "reject");
  return {
    summary,
    reviewerQuestion: decision === "hold" ? `Resolve: ${blocking.map((r) => r.message).join(" ")}` : null,
    vendorEmail:
      decision === "reject"
        ? {
            subject: `Invoice ${ex?.invoiceNumber ?? ""} — not accepted`.trim(),
            body: `Dear ${who},\n\nWe could not accept invoice ${ex?.invoiceNumber ?? ""}: ${blocking.map((r) => r.message).join(" ")}\n\nPlease review and contact us if you believe this is in error.\n\nAccounts Payable, Kestrel Foods`,
          }
        : null,
  };
}
