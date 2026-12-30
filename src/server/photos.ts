/**
 * Turns phone photos of a bill into one PDF, a page per photo in the order
 * given. Everything after upload (storage, reading, the viewer) then works on
 * a PDF, as it does for any other invoice.
 *
 * Re-encoding also drops photo metadata such as the GPS position.
 */
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { HttpError } from "./http-error";

export const MAX_PHOTOS = 10;
/** Longest side in pixels: about 190 dpi on A4, enough for small print. */
const MAX_SIDE = 2200;
/** Refuse images that would take too much memory to open. */
const MAX_PIXELS = 120_000_000;
const A4_LONG_SIDE_PT = 842;

export type FileKind = "pdf" | "photo" | "heic" | "unknown";

/** Decided from the first bytes; the name and type sent by the browser are ignored. */
export function fileKind(file: Buffer): FileKind {
  const ascii = (from: number, to: number) => file.subarray(from, to).toString("latin1");
  if (ascii(0, 5) === "%PDF-") return "pdf";
  if (file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff) return "photo"; // JPEG
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "photo";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "photo";
  if (ascii(4, 8) === "ftyp" && /^(hei[cfsmx]|hev[cx]|mif1|msf1)$/.test(ascii(8, 12))) return "heic";
  return "unknown";
}

export async function photosToPdf(photos: { file: Buffer; name: string }[]): Promise<Buffer> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  // Fixed dates, so the same photos always give the same file and the
  // "already processed" check on the file's fingerprint still works.
  pdf.setCreationDate(new Date(0));
  pdf.setModificationDate(new Date(0));

  for (const p of photos) {
    let jpeg: Buffer;
    try {
      jpeg = await sharp(p.file, { limitInputPixels: MAX_PIXELS })
        .rotate() // apply the camera's orientation flag
        .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 85 })
        .toBuffer();
    } catch {
      throw new HttpError(415, `${p.name} could not be opened as a photo. Take it again or upload a PDF.`);
    }
    const img = await pdf.embedJpg(jpeg);
    const scale = A4_LONG_SIDE_PT / Math.max(img.width, img.height);
    const [w, h] = [img.width * scale, img.height * scale];
    pdf.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
  }
  return Buffer.from(await pdf.save());
}
