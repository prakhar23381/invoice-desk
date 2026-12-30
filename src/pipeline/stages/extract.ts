/** Stage 3 — Extract: the model reads the invoice into structured fields. */
import { generateJson } from "../../lib/llm";
import { EXTRACTION_PROMPT, EXTRACTION_SYSTEM, Extraction } from "../extraction";
import { settle } from "../settle";
import type { ExtractionCache } from "../types";
import { broken, type StageResult } from "./common";
import { pickGstin, secondLook } from "./second-look";

export interface ExtractOptions {
  cache?: ExtractionCache;
  forceFresh?: boolean;
  /** Read the bill number and GSTIN a second time: for scans and photos. */
  lookTwice?: boolean;
}

export async function extract(
  file: Buffer,
  fileHash: string,
  opts: ExtractOptions = {},
): Promise<StageResult<Extraction>> {
  let extraction: Extraction | null = null;
  let ai: StageResult<Extraction>["ai"];
  const warnings: string[] = [];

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
    if (opts.lookTwice && extraction.isInvoice) {
      try {
        const second = await secondLook(file);
        extraction.secondReading = second.data;
        extraction.vendorGstin = pickGstin(extraction.vendorGstin, second.data.vendorGstin);
        ai.inputTokens = (ai.inputTokens ?? 0) + (second.inputTokens ?? 0);
        ai.outputTokens = (ai.outputTokens ?? 0) + (second.outputTokens ?? 0);
      } catch (err) {
        warnings.push(`The bill number could not be read a second time (${err instanceof Error ? err.message : String(err)})`);
      }
    }
    extraction = settle(extraction);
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
    warnings: [...(lowFields.length ? [`Low confidence: ${lowFields.join(", ")}`] : []), ...warnings],
  };
}
