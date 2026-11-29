/** Stage 5 — Vendor match: find the vendor in the master by GSTIN, then by name; compare bank details. */
import { validateGstin } from "../../lib/gstin";
import type { Extraction } from "../extraction";
import { vendorNameSimilarity } from "../match";
import type { ReferenceData, RuleOutcome, VendorRec } from "../types";
import { broken, mask, pass, statusFor, type StageResult } from "./common";

export interface VendorMatchOutput {
  vendor: VendorRec | null;
  method: "gstin" | "name" | null;
  nameScore: number | null;
}

/** Minimum name similarity to accept a vendor matched by name alone. */
const MIN_NAME_SCORE = 0.6;

const digits = (s: string) => s.replace(/\D/g, "");
const clean = (s: string) => s.replace(/\s/g, "").toUpperCase();

export function vendorMatch(ex: Extraction, ref: ReferenceData): StageResult<VendorMatchOutput> {
  const rules: RuleOutcome[] = [];
  let vendor: VendorRec | null = null;
  let method: VendorMatchOutput["method"] = null;
  let nameScore: number | null = null;

  if (ex.vendorGstin) {
    const g = clean(ex.vendorGstin);
    vendor = ref.vendors.find((v) => v.taxId && clean(v.taxId) === g) ?? null;
    if (vendor) method = "gstin";
  }

  if (!vendor && ex.vendorName) {
    const best = ref.vendors
      .map((v) => ({ v, score: Math.max(...[v.name, ...v.aliases].map((n) => vendorNameSimilarity(ex.vendorName!, n))) }))
      .sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= MIN_NAME_SCORE) {
      vendor = best.v;
      method = "name";
      nameScore = Math.round(best.score * 100) / 100;
    }
  }

  if (!vendor) {
    rules.push(
      broken("VENDOR_UNKNOWN", "reject", `"${ex.vendorName ?? "Unnamed vendor"}" is not in the vendor master.`, {
        vendorName: ex.vendorName,
        vendorGstin: ex.vendorGstin,
      }),
    );
    return { headline: `Vendor not found: ${ex.vendorName ?? "no name on invoice"}`, status: "failed", output: { vendor, method, nameScore }, rules };
  }

  rules.push(
    pass(
      "VENDOR_UNKNOWN",
      method === "gstin" ? `Matched ${vendor.name} by GSTIN.` : `Matched ${vendor.name} by name (score ${nameScore}).`,
      { vendorId: vendor.id, method },
    ),
  );

  if (!vendor.active) rules.push(broken("VENDOR_INACTIVE", "reject", `${vendor.name} is marked inactive in the vendor master.`));

  // Name matched, but the invoice carries a different (valid) GSTIN than the one on file.
  if (method === "name" && ex.vendorGstin && vendor.taxId && validateGstin(ex.vendorGstin).valid) {
    rules.push(
      broken(
        "VENDOR_TAX_ID_MISMATCH",
        "hold",
        `The invoice GSTIN ${ex.vendorGstin} differs from the one on file for ${vendor.name} (${vendor.taxId}).`,
        { invoiceGstin: ex.vendorGstin, masterGstin: vendor.taxId },
      ),
    );
  }

  // Bank details
  if (!ex.bankAccount) {
    rules.push(pass("VENDOR_BANK_CHANGED", "No bank details on the invoice; payment goes to the account on file."));
  } else if (vendor.bankAccount) {
    const acctChanged = digits(ex.bankAccount) !== digits(vendor.bankAccount);
    const ifscChanged = !!ex.bankIfsc && !!vendor.bankIfsc && clean(ex.bankIfsc) !== clean(vendor.bankIfsc);
    rules.push(
      acctChanged || ifscChanged
        ? broken(
            "VENDOR_BANK_CHANGED",
            "hold",
            `Bank details on the invoice (${ex.bankName ?? "bank"} ${mask(digits(ex.bankAccount))}${ex.bankIfsc ? `, ${ex.bankIfsc}` : ""}) differ from the vendor master (${vendor.bankName ?? "bank"} ${mask(vendor.bankAccount)}, ${vendor.bankIfsc}). Confirm with the vendor by phone before paying.`,
            {
              invoice: { account: ex.bankAccount, ifsc: ex.bankIfsc, bank: ex.bankName },
              onFile: { account: vendor.bankAccount, ifsc: vendor.bankIfsc, bank: vendor.bankName },
            },
          )
        : pass("VENDOR_BANK_CHANGED", `Bank account matches the one on file (${mask(vendor.bankAccount)}).`),
    );
  }

  const flagged = rules.filter((r) => r.action !== "none");
  return {
    headline: flagged.length
      ? flagged.map((r) => r.message).join(" ")
      : `${vendor.name} (matched by ${method === "gstin" ? "GSTIN" : "name"}), bank details match`,
    status: statusFor(rules),
    output: { vendor, method, nameScore },
    rules,
  };
}
