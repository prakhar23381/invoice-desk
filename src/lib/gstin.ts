/**
 * Indian GSTIN helpers.
 *
 * Format (15 chars): 2-digit state code + 10-char PAN + entity number (1-9, A-Z)
 * + "Z" + check character. The check character uses the standard GSTIN
 * mod-36 algorithm.
 */

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const STATE_CODES: Record<string, string> = {
  "09": "Uttar Pradesh",
  "27": "Maharashtra",
  "29": "Karnataka",
  "33": "Tamil Nadu",
  "36": "Telangana",
};

export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = CHARS.indexOf(first14[i]);
    if (value < 0) throw new Error(`Invalid GSTIN character: ${first14[i]}`);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** Build a valid GSTIN from a state code and PAN. */
export function makeGstin(stateCode: string, pan: string, entity = "1"): string {
  const first14 = `${stateCode}${pan}${entity}Z`;
  return first14 + gstinCheckChar(first14);
}

export type GstinCheck =
  | { valid: true; stateCode: string; state: string | undefined; pan: string }
  | { valid: false; reason: string };

export function validateGstin(raw: string): GstinCheck {
  const gstin = raw.replace(/\s+/g, "").toUpperCase();
  if (!PATTERN.test(gstin)) return { valid: false, reason: "does not match the GSTIN format" };
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) {
    return { valid: false, reason: "check character is wrong (likely a typo)" };
  }
  const stateCode = gstin.slice(0, 2);
  return { valid: true, stateCode, state: STATE_CODES[stateCode], pan: gstin.slice(2, 12) };
}
