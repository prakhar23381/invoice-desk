/**
 * A second, closer reading of the bill number and GSTIN on scans and photos.
 *
 * One wrong character in either can't be seen by the arithmetic, and it breaks
 * the duplicate and vendor checks. The first page is sent again as two larger
 * halves and only these two fields are asked for. If the readings differ, the
 * self-check holds the bill for a person.
 */
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { getDocumentProxy, renderPageAsImage } from "unpdf";
import { z } from "zod";
import { validateGstin } from "../../lib/gstin";
import { generateJson } from "../../lib/llm";

const LONG_SIDE = 2200;
/** Each half also covers this much of the other, so no line of print is cut in two. */
const OVERLAP = 0.1;

const Answer = z.object({
  invoiceNumber: z.string().nullable().describe("The seller's invoice / bill number exactly as printed. null if not readable"),
  vendorGstin: z.string().nullable().describe("The seller's 15-character GSTIN exactly as printed, never the buyer's. null if not readable"),
});
export type SecondReading = z.infer<typeof Answer>;

const SYSTEM = `You copy two identifiers from photos of an Indian supplier's bill: the bill number and the seller's GSTIN.
The two pages are the two halves of one bill, enlarged, with a small overlap. The photo may be sideways or upside down.
Copy character by character. A letter inside a run of digits is possible: compare it with the other digits in the same print before deciding. Look closely at repeated digits and at 0/O, 1/I, 5/S, 6/8, 2/Z. Never guess or complete a number; use null if you can't read it.
Order numbers, customer codes, e-way bill numbers and licence numbers are not the bill number. The buyer's GSTIN is not the seller's.`;

/** The first page as a two-page PDF: its halves, cut across the long side. */
export async function halves(pdf: Buffer): Promise<Buffer> {
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const view = (await doc.getPage(1)).getViewport({ scale: 1 });
  const image = Buffer.from(
    await renderPageAsImage(doc, 1, { canvasImport: () => import("@napi-rs/canvas"), scale: LONG_SIDE / Math.max(view.width, view.height) }),
  );
  const { width, height } = await sharp(image).metadata();
  const tall = height >= width;
  const cut = Math.round((tall ? height : width) * (0.5 + OVERLAP / 2));
  const out = await PDFDocument.create();
  for (const from of [0, (tall ? height : width) - cut]) {
    const part = await sharp(image)
      .extract(tall ? { left: 0, top: from, width, height: cut } : { left: from, top: 0, width: cut, height })
      .resize({ width: LONG_SIDE, height: LONG_SIDE, fit: "inside" })
      .jpeg({ quality: 90 })
      .toBuffer();
    const img = await out.embedJpg(part);
    out.addPage([img.width / 2, img.height / 2]).drawImage(img, { x: 0, y: 0, width: img.width / 2, height: img.height / 2 });
  }
  return Buffer.from(await out.save());
}

export async function secondLook(pdf: Buffer) {
  return generateJson({ system: SYSTEM, prompt: "Copy the bill number and the seller's GSTIN.", pdf: await halves(pdf), schema: Answer, effort: "medium" });
}

/**
 * Between two different readings of a GSTIN, the one whose check character is
 * right; otherwise the first. An empty first reading stays empty: on a faint
 * bill the second look has returned the buyer's GSTIN instead.
 */
export function pickGstin(first: string | null, second: string | null): string | null {
  if (!first) return null;
  return second && !validateGstin(first).valid && validateGstin(second).valid ? second : first;
}
