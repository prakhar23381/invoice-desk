/**
 * The demo invoices bundled with the app, so a visitor can run the pipeline
 * without having an invoice of their own. Files are traced into the
 * deployment via `outputFileTracingIncludes` in next.config.ts.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SCENARIOS } from "../../fixtures/invoices/scenarios";
import { VENDORS } from "../../fixtures/seed/data";
import { HttpError } from "./runs";

export interface Sample {
  id: string;
  fileName: string;
  vendor: string;
  invoiceNumber: string;
  /** What the invoice exercises (shown after the run, so the demo isn't given away). */
  title: string;
  core: boolean;
  scanned: boolean;
}

export function listSamples(): Sample[] {
  return SCENARIOS.map((s) => ({
    id: s.id,
    fileName: s.file,
    vendor: VENDORS.find((v) => v.key === s.vendor)?.name ?? s.vendor,
    invoiceNumber: s.invoiceNumber,
    title: s.title,
    core: s.core,
    scanned: s.scanned,
  }));
}

export async function readSample(id: string): Promise<{ file: Buffer; fileName: string }> {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new HttpError(404, `No sample invoice "${id}".`);
  const file = await readFile(join(process.cwd(), "fixtures/invoices/files", s.file));
  return { file, fileName: s.file };
}
