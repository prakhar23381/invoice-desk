/** Stage 1 — Intake: fingerprint the file and check whether it was seen before. */
import { createHash } from "node:crypto";
import type { PipelineInput, ReferenceData } from "../types";
import { broken, type StageResult } from "./common";

export interface IntakeOutput {
  fileName: string;
  sizeBytes: number;
  fileHash: string;
  seenBefore: { invoiceId: string; invoiceNumber: string | null } | null;
}

export function intake(input: PipelineInput, ref: ReferenceData): StageResult<IntakeOutput> {
  const fileHash = createHash("sha256").update(input.file).digest("hex");
  const prior = ref.priorInvoices.find((i) => i.fileHash === fileHash);
  const output: IntakeOutput = {
    fileName: input.fileName,
    sizeBytes: input.file.length,
    fileHash,
    seenBefore: prior ? { invoiceId: prior.id, invoiceNumber: prior.invoiceNumber } : null,
  };
  if (!prior) return { headline: `Received ${input.fileName} (${Math.round(input.file.length / 1024)} KB)`, output };

  return {
    headline: "This exact file was processed before",
    output,
    rules: [
      broken("DUP_EXACT", "reject", `This exact file was already processed as invoice ${prior.invoiceNumber ?? prior.id}.`, {
        fileHash,
        priorInvoiceId: prior.id,
      }),
    ],
  };
}
