/** Stage 3 — Extract: the model reads the invoice into structured fields. */
import { generateJson } from "../../lib/llm";
import { EXTRACTION_PROMPT, EXTRACTION_SYSTEM, Extraction } from "../extraction";
import type { ExtractionCache } from "../types";
import { broken, type StageResult } from "./common";

export interface ExtractOptions {
  cache?: ExtractionCache;
  forceFresh?: boolean;
}

export async function extract(
  file: Buffer,
  fileHash: string,
  opts: ExtractOptions = {},
): Promise<StageResult<Extraction>> {
  let extraction: Extraction | null = null;
  let ai: StageResult<Extraction>["ai"];

  if (opts.cache && !opts.forceFresh) {
    extraction = await opts.cache.get(fileHash);
    if (extraction) ai = { provider: "cache", model: "cache", cached: true };
  }

  if (!extraction) {
    const res = await generateJson({
      system: EXTRACTION_SYSTEM,
      prompt: EXTRACTION_PROMPT,
      pdf: file,
      schema: Extraction,
      effort: "medium",
    });
    extraction = res.data;
    ai = { provider: res.provider, model: res.model, inputTokens: res.inputTokens, outputTokens: res.outputTokens };
    await opts.cache?.set(fileHash, extraction);
  }

  const lowFields = Object.entries(extraction.confidence)
    .filter(([, level]) => level === "low")
    .map(([field]) => field);

  if (!extraction.isInvoice) {
    return {
      headline: `This is not an invoice (looks like a ${extraction.documentType})`,
      output: extraction,
      ai,
      rules: [
        broken("NOT_AN_INVOICE", "reject", `The document is a ${extraction.documentType}, not an invoice to pay.`, {
          documentType: extraction.documentType,
        }),
      ],
    };
  }

  const via = ai?.cached ? "from cache" : `with ${ai?.model}`;
  return {
    headline: `Read ${extraction.lines.length} line item${extraction.lines.length === 1 ? "" : "s"} from ${extraction.vendorName ?? "an unnamed vendor"} ${via}`,
    output: extraction,
    ai,
    // Reading notes are information (shown with the fields), not problems:
    // only low confidence flags the stage. The self-check decides what it means.
    warnings: lowFields.length ? [`Low confidence: ${lowFields.join(", ")}`] : [],
  };
}
