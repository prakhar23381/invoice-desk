/** Stage 2 — Read the PDF: page count and whether it has a text layer (digital) or not (scanned). */
import { extractText, getDocumentProxy } from "unpdf";
import { broken, type StageResult } from "./common";

export interface ReadPdfOutput {
  readable: boolean;
  pages: number;
  textChars: number;
  kind: "digital" | "scanned" | "unknown";
  error?: string;
}

/** Fewer text characters per page than this means the page is an image. */
const MIN_TEXT_CHARS_PER_PAGE = 50;

export async function readPdf(file: Buffer): Promise<StageResult<ReadPdfOutput>> {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(file));
    const { text } = await extractText(pdf, { mergePages: true });
    const textChars = text.replace(/\s/g, "").length;
    const kind = textChars >= MIN_TEXT_CHARS_PER_PAGE * pdf.numPages ? "digital" : "scanned";
    return {
      headline:
        kind === "digital"
          ? `${pdf.numPages} page${pdf.numPages > 1 ? "s" : ""}, digital (has a text layer)`
          : `${pdf.numPages} page${pdf.numPages > 1 ? "s" : ""}, scanned image (no text layer) — the model reads the image`,
      output: { readable: true, pages: pdf.numPages, textChars, kind },
      warnings: kind === "scanned" ? ["Scanned document: expect lower confidence on some fields"] : [],
    };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    return {
      headline: "Could not open the PDF",
      output: { readable: false, pages: 0, textChars: 0, kind: "unknown", error },
      rules: [broken("PDF_UNREADABLE", "reject", `The file could not be opened as a PDF (${error}).`)],
    };
  }
}
