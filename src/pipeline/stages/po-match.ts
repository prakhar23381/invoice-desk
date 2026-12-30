/**
 * Stage 6 — PO match + validate.
 *
 * 1. Duplicates: same vendor + invoice number (after normalising), or same
 *    vendor + amount within N days.
 * 2. Find the PO: quoted on the invoice (exactly or after normalising), or,
 *    when none is quoted, rank the vendor's open POs and suggest the best.
 * 3. Validate against the PO: status, currency, dates, line prices (2-way),
 *    quantities received (3-way, goods only), and total billed so far.
 */
import { lookalikeKey } from "../../lib/invoice-number";
import { round2, rupees } from "../../lib/money";
import type { RuleSettings } from "../../lib/settings";
import { hasLineDiscount } from "../discount";
import type { Extraction } from "../extraction";
import { findPoByReference, isService, netRate, pairLines, scorePoCandidate } from "../match";
import type { PoCandidate, PoRec, PriorInvoice, ReferenceData, RuleOutcome, VendorRec } from "../types";
import { DAY_MS, broken, fmtDate, parseIsoDate, pass, statusFor, type StageResult } from "./common";

export interface PoMatchOutput {
  po: { id: string; poNumber: string; total: number; status: string } | null;
  method: "exact" | "normalised" | "inferred" | "manual" | null;
  candidates: PoCandidate[];
  duplicateOf: { id: string; invoiceNumber: string | null } | null;
  lineChecks: {
    description: string;
    poLine: string | null;
    qty: number | null;
    poQty: number | null;
    received: number | null;
    netRate: number | null;
    poRate: number | null;
  }[];
  billing: { poTotal: number; billedBefore: number; thisInvoice: number; afterThis: number; overPct: number } | null;
}

interface Ctx {
  ex: Extraction;
  vendor: VendorRec;
  invoiceNumberNorm: string | null;
  netSubtotal: number | null;
  ref: ReferenceData;
  settings: RuleSettings;
  /** A PO chosen by a reviewer ("link a different PO"): skip finding, still validate. */
  forcePoId?: string;
}

const COUNTS_AS_BILLED: PriorInvoice["status"][] = ["approved", "held", "overridden"];

export function poMatch(ctx: Ctx): StageResult<PoMatchOutput> {
  const { ex, vendor, ref, settings } = ctx;
  const rules: RuleOutcome[] = [];
  const out: PoMatchOutput = { po: null, method: null, candidates: [], duplicateOf: null, lineChecks: [], billing: null };

  // ---- 1. duplicates ----
  const vendorHistory = ref.priorInvoices.filter((i) => i.vendorId === vendor.id && i.status !== "rejected");
  const sameNumber = ctx.invoiceNumberNorm ? vendorHistory.find((i) => i.invoiceNumberNorm === ctx.invoiceNumberNorm) : undefined;
  const invDate = parseIsoDate(ex.invoiceDate);
  if (sameNumber) {
    out.duplicateOf = { id: sameNumber.id, invoiceNumber: sameNumber.invoiceNumber };
    const sameAmount = sameNumber.total !== null && ex.total !== null && Math.abs(sameNumber.total - ex.total) <= settings.mathToleranceRupees;
    rules.push(
      broken(
        "DUP_EXACT",
        "reject",
        `${ex.invoiceNumber} is the same invoice number as ${sameNumber.invoiceNumber} from ${vendor.name}${sameNumber.invoiceDate ? `, dated ${fmtDate(sameNumber.invoiceDate)}` : ""} (already ${sameNumber.status}), once separators and leading zeros are ignored${sameAmount ? `, and the amount is the same (${rupees(ex.total!)})` : ""}. Paying it would pay twice.`,
        { priorInvoiceId: sameNumber.id, priorNumber: sameNumber.invoiceNumber, normalised: ctx.invoiceNumberNorm, sameAmount },
      ),
    );
  } else {
    const window = settings.duplicateWindowDays * DAY_MS;
    const lookalike = ex.invoiceNumber
      ? vendorHistory.find((i) => i.invoiceNumber && lookalikeKey(i.invoiceNumber) === lookalikeKey(ex.invoiceNumber!))
      : undefined;
    const similar = vendorHistory.find(
      (i) =>
        i.total !== null &&
        ex.total !== null &&
        Math.abs(i.total - ex.total) <= settings.mathToleranceRupees &&
        i.invoiceDate &&
        invDate &&
        Math.abs(i.invoiceDate.getTime() - invDate.getTime()) <= window,
    );
    const suspect = lookalike ?? similar;
    if (suspect) out.duplicateOf = { id: suspect.id, invoiceNumber: suspect.invoiceNumber };
    rules.push(
      lookalike
        ? broken(
            "DUP_SUSPECT",
            "hold",
            `${ex.invoiceNumber} differs from ${lookalike.invoiceNumber}, an earlier invoice from ${vendor.name}, only in characters that are easily misread. Check it isn't the same bill.`,
            { priorInvoiceId: lookalike.id, priorNumber: lookalike.invoiceNumber },
          )
        : similar
        ? broken(
            "DUP_SUSPECT",
            "hold",
            `Same vendor and same amount (${rupees(ex.total!)}) as invoice ${similar.invoiceNumber} dated ${fmtDate(similar.invoiceDate!)}, within ${settings.duplicateWindowDays} days, but a different invoice number. Check it isn't billed twice.`,
            { priorInvoiceId: similar.id, priorNumber: similar.invoiceNumber },
          )
        : pass("DUP_EXACT", "No earlier invoice from this vendor with the same number, or the same amount in the last few weeks."),
    );
  }

  // ---- 2. find the PO ----
  const vendorOpenPos = ref.purchaseOrders.filter((p) => p.vendorId === vendor.id && p.status === "open");
  const rankCandidates = () =>
    vendorOpenPos
      .map((p) => ({ poId: p.id, poNumber: p.poNumber, ...scorePoCandidate(ex.lines, ctx.netSubtotal, ex.pricesIncludeTax, p) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

  let po: PoRec | null = null;
  const forced = ctx.forcePoId ? ref.purchaseOrders.find((p) => p.id === ctx.forcePoId) : undefined;
  if (ctx.forcePoId && !forced) throw new Error(`PO ${ctx.forcePoId} not found`);
  if (forced) {
    if (forced.vendorId !== vendor.id) throw new Error(`${forced.poNumber} belongs to a different vendor, not ${vendor.name}`);
    po = forced;
    out.method = "manual";
    rules.push(pass("PO_NOT_FOUND", `${po.poNumber} linked by a reviewer.`));
  } else if (ex.poReference) {
    const found = findPoByReference(ex.poReference, ref.purchaseOrders);
    if (!found) {
      out.candidates = rankCandidates();
      rules.push(
        broken("PO_NOT_FOUND", "hold", `PO "${ex.poReference}" quoted on the invoice does not exist.${suggest(out.candidates)}`, {
          poReference: ex.poReference,
          candidates: out.candidates,
        }),
      );
    } else if (found.po.vendorId !== vendor.id) {
      rules.push(
        broken("PO_VENDOR_MISMATCH", "hold", `${found.po.poNumber} belongs to a different vendor, not ${vendor.name}.`, {
          poNumber: found.po.poNumber,
        }),
      );
    } else {
      po = found.po;
      out.method = found.method;
      rules.push(
        pass(
          "PO_NOT_FOUND",
          found.method === "exact"
            ? `${po.poNumber} found.`
            : `Invoice quotes "${ex.poReference}", which matches ${po.poNumber}.`,
        ),
      );
    }
  } else {
    out.candidates = rankCandidates();
    const top = out.candidates[0];
    if (top && top.score >= settings.poSuggestMinScore) {
      po = vendorOpenPos.find((p) => p.id === top.poId)!;
      out.method = "inferred";
      const runnerUp = out.candidates[1];
      rules.push(
        broken(
          "PO_INFERRED",
          "hold",
          `No PO quoted. Best match is ${top.poNumber} (score ${top.score}: ${top.reasons[0].toLowerCase()})${runnerUp ? `; next is ${runnerUp.poNumber} (${runnerUp.score})` : ""}. A person should confirm the PO.`,
          { candidates: out.candidates },
        ),
      );
    } else {
      rules.push(
        broken(
          "PO_NOT_FOUND",
          "hold",
          `No PO quoted, and none of ${vendor.name}'s ${vendorOpenPos.length} open POs matches well enough to suggest.${suggest(out.candidates)}`,
          { candidates: out.candidates },
        ),
      );
    }
  }

  if (!po) {
    return { headline: headline(rules, null), status: statusFor(rules), output: out, rules };
  }
  out.po = { id: po.id, poNumber: po.poNumber, total: po.total, status: po.status };

  // ---- 3. validate against the PO ----
  if (po.status === "closed")
    rules.push(broken("PO_CLOSED", "reject", `${po.poNumber} is closed; no more invoices can be paid against it.`));

  if (ex.currency && ex.currency.toUpperCase() !== po.currency)
    rules.push(broken("CURRENCY_MISMATCH", "hold", `Invoice is in ${ex.currency}, the PO is in ${po.currency}.`));

  if (invDate && invDate < new Date(po.issuedAt.getTime() - DAY_MS))
    rules.push(broken("DATE_INVALID", "hold", `Invoice is dated ${fmtDate(invDate)}, before ${po.poNumber} was issued (${fmtDate(po.issuedAt)}).`));

  // Lines: price (2-way) and received quantity (3-way)
  const pairs = pairLines(ex.lines, po, ex.pricesIncludeTax);
  const priceIssues: { msg: string; action: "note" | "hold"; evidence: object }[] = [];
  const receiptIssues: string[] = [];
  const notOnPo: string[] = [];
  const cheaper: string[] = [];

  for (const p of pairs) {
    const l = ex.lines[p.invoiceIndex];
    const pl = p.poLine;
    const rate = netRate(l, pl ?? undefined, ex.pricesIncludeTax);
    out.lineChecks.push({
      description: l.description,
      poLine: pl ? `${pl.lineNo}. ${pl.description}` : null,
      qty: l.qty,
      poQty: pl?.qty ?? null,
      received: pl && !isService(pl.hsn) ? pl.qtyReceived : null,
      netRate: rate === null ? null : round2(rate),
      poRate: pl?.unitPrice ?? null,
    });
    if (!pl) {
      notOnPo.push(l.description);
      continue;
    }
    if (rate !== null && l.qty !== null) {
      const diffPerUnit = round2(rate - pl.unitPrice);
      const lineDiff = round2(diffPerUnit * l.qty);
      if (diffPerUnit > 0.005) {
        const allowed = Math.min((settings.priceVariancePct / 100) * pl.unitPrice * l.qty, settings.priceVarianceRupees);
        const pct = ((diffPerUnit / pl.unitPrice) * 100).toFixed(2);
        const within = lineDiff <= allowed;
        priceIssues.push({
          action: within ? "note" : "hold",
          msg: `${pl.description}: billed at ${rupees(round2(rate))}${hasLineDiscount(l) ? " after discount" : ""} vs ${rupees(pl.unitPrice)} on the PO (+${pct}%, +${rupees(lineDiff)} on the line), ${within ? "within" : "above"} the tolerance of ${rupees(round2(allowed))}`,
          evidence: { line: pl.lineNo, invoiceRate: round2(rate), poRate: pl.unitPrice, lineDiff, allowed: round2(allowed) },
        });
      } else if (diffPerUnit < -0.005) {
        cheaper.push(`${pl.description} billed below the PO price (${rupees(round2(rate))} vs ${rupees(pl.unitPrice)})`);
      }
    }
    if (!isService(pl.hsn) && l.qty !== null && l.qty > pl.qtyReceived)
      receiptIssues.push(`${pl.description}: billed ${l.qty} ${pl.unit}, only ${pl.qtyReceived} received`);
  }

  if (priceIssues.length) {
    const hold = priceIssues.some((i) => i.action === "hold");
    rules.push(
      broken("PRICE_VARIANCE", hold ? "hold" : "note", priceIssues.map((i) => i.msg).join(". ") + ".", {
        lines: priceIssues.map((i) => i.evidence),
      }),
    );
  } else {
    rules.push(pass("PRICE_VARIANCE", `Unit prices match ${po.poNumber}.${cheaper.length ? ` Note: ${cheaper.join("; ")}.` : ""}`));
  }

  if (notOnPo.length)
    rules.push(broken("LINE_NOT_ON_PO", "hold", `Billed item${notOnPo.length > 1 ? "s" : ""} not on ${po.poNumber}: ${notOnPo.join(", ")}.`, { lines: notOnPo }));

  const goodsLines = po.lines.filter((l) => !isService(l.hsn));
  if (goodsLines.length) {
    rules.push(
      receiptIssues.length
        ? broken("QTY_OVER_RECEIVED", "hold", `Billed for more than has been received: ${receiptIssues.join("; ")}. Pay for what was received, or wait for the rest.`, {
            lines: out.lineChecks.filter((c) => c.received !== null),
          })
        : pass("QTY_OVER_RECEIVED", "Billed quantities are covered by goods receipts."),
    );
  }

  // Total billed so far on this PO (excluding the invoice this one duplicates, so it isn't counted twice)
  const thisInvoice = ctx.netSubtotal;
  if (thisInvoice !== null) {
    const earlier = ref.priorInvoices.filter(
      (i) => i.poId === po.id && COUNTS_AS_BILLED.includes(i.status) && i.id !== out.duplicateOf?.id,
    );
    const billedBefore = round2(earlier.reduce((s, i) => s + (i.subtotal ?? 0), 0));
    const afterThis = round2(billedBefore + thisInvoice);
    const overPct = round2(((afterThis - po.total) / po.total) * 100);
    out.billing = { poTotal: po.total, billedBefore, thisInvoice, afterThis, overPct };
    const story = earlier.length
      ? `With ${earlier.length} earlier invoice${earlier.length > 1 ? "s" : ""} (${rupees(billedBefore)}), ${po.poNumber} is billed ${rupees(afterThis)} against ${rupees(po.total)}`
      : `This invoice bills ${rupees(afterThis)} against ${po.poNumber} for ${rupees(po.total)}`;

    if (overPct > settings.overbillRejectPct) {
      rules.push(broken("PO_OVERBILL", "reject", `${story}: ${overPct}% over, beyond the ${settings.overbillRejectPct}% reject limit.`, out.billing));
    } else if (overPct > settings.overbillTolerancePct) {
      rules.push(
        broken(
          "PO_OVERBILL",
          "hold",
          `${story}: ${overPct}% over. Above the ${settings.overbillTolerancePct}% tolerance, within the ${settings.overbillRejectPct}% reject limit, so a person should check.`,
          out.billing,
        ),
      );
    } else {
      rules.push(pass("PO_OVERBILL", `${story}${overPct > 0 ? ` (${overPct}% over, within tolerance)` : ""}.`, out.billing));
    }
  }

  return { headline: headline(rules, po), status: statusFor(rules), output: out, rules };
}

function suggest(candidates: PoCandidate[]): string {
  if (!candidates.length) return "";
  return ` Closest open POs: ${candidates.map((c) => `${c.poNumber} (${c.score})`).join(", ")}.`;
}

function headline(rules: RuleOutcome[], po: PoRec | null): string {
  const flagged = rules.filter((r) => r.action !== "none");
  if (!flagged.length) return `Matched ${po!.poNumber}: prices, quantities and billing all within limits`;
  return flagged.map((r) => r.message).join(" ");
}
