import { describe, expect, it } from "vitest";
import { makeGstin, validateGstin } from "../src/lib/gstin";
import { normaliseInvoiceNumber } from "../src/lib/invoice-number";
import { amountInWords, formatINR } from "../src/lib/money";

describe("GSTIN", () => {
  it("builds valid GSTINs and catches a typo", () => {
    const g = makeGstin("29", "AAKCA4821M");
    expect(validateGstin(g)).toMatchObject({ valid: true, stateCode: "29", state: "Karnataka" });
    const typo = g.slice(0, 5) + (g[5] === "B" ? "C" : "B") + g.slice(6);
    expect(validateGstin(typo)).toMatchObject({ valid: false });
    expect(validateGstin("NOT-A-GSTIN")).toMatchObject({ valid: false });
  });

  it("validates a published sample GSTIN", () => {
    expect(validateGstin("27AAPFU0939F1ZV").valid).toBe(true);
  });
});

describe("invoice numbers", () => {
  it.each([
    ["ACM/2026/0542", "ACM-2026-542"],
    ["ACM-2026-542", "ACM-2026-542"],
    ["acm 2026 0542", "ACM-2026-542"],
    ["INV-00042", "INV-42"],
    ["DIC/26-27/0931", "DIC-26-27-931"],
  ])("%s → %s", (raw, norm) => expect(normaliseInvoiceNumber(raw)).toBe(norm));

  it("keeps genuinely different numbers apart", () => {
    expect(normaliseInvoiceNumber("ACM/2026/0542")).not.toBe(normaliseInvoiceNumber("ACM/2026/0524"));
  });
});

describe("money", () => {
  it("formats with Indian grouping", () => {
    expect(formatINR(159300)).toBe("1,59,300.00");
    expect(formatINR(12345678.5)).toBe("1,23,45,678.50");
  });

  it("writes amounts in words", () => {
    expect(amountInWords(159300)).toBe("Rupees One Lakh Fifty Nine Thousand Three Hundred Only");
    expect(amountInWords(248850)).toBe("Rupees Two Lakh Forty Eight Thousand Eight Hundred Fifty Only");
    expect(amountInWords(1234.5)).toBe("Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only");
  });
});
