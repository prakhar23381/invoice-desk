/**
 * Photo work done in the browser: open (which applies the camera's
 * orientation), turn, and shrink. Phone photos are often 3–12 MB each and one
 * upload may be 4 MB in total, so they have to be shrunk before sending.
 */

/** Total for all pages, with room left for the form around them. */
const UPLOAD_BUDGET_BYTES = 3.8 * 1024 * 1024;
/** [longest side in pixels, JPEG quality], best first. */
const STEPS: [number, number][] = [
  [2200, 0.85],
  [2200, 0.7],
  [1800, 0.7],
  [1500, 0.65],
  [1300, 0.55],
];

export interface PhotoPage {
  id: string;
  name: string;
  bitmap: ImageBitmap;
  /** Quarter turns clockwise. */
  turns: number;
}

export async function openPhoto(file: File): Promise<PhotoPage> {
  try {
    return { id: crypto.randomUUID(), name: file.name, bitmap: await createImageBitmap(file), turns: 0 };
  } catch {
    const heic = /\.hei[cf]$/i.test(file.name);
    throw new Error(
      heic
        ? `This browser can't open ${file.name} (iPhone HEIC). Use Safari, or save the photo as JPEG.`
        : `${file.name} could not be opened as a photo.`,
    );
  }
}

export function drawPhoto(canvas: HTMLCanvasElement, { bitmap, turns }: PhotoPage, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const [w, h] = [Math.round(bitmap.width * scale), Math.round(bitmap.height * scale)];
  const sideways = turns % 2 === 1;
  canvas.width = sideways ? h : w;
  canvas.height = sideways ? w : h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
}

async function encode(page: PhotoPage, maxSide: number, quality: number): Promise<File> {
  const canvas = document.createElement("canvas");
  drawPhoto(canvas, page, maxSide);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
  if (!blob) throw new Error(`${page.name} could not be prepared for upload.`);
  return new File([blob], page.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
}

/** The pages as JPEGs that fit in one upload, at the best quality that does. */
export async function encodePhotos(pages: PhotoPage[]): Promise<File[]> {
  for (const [side, quality] of STEPS) {
    const files: File[] = [];
    for (const p of pages) files.push(await encode(p, side, quality));
    if (files.reduce((s, f) => s + f.size, 0) <= UPLOAD_BUDGET_BYTES) return files;
  }
  throw new Error("These photos are too large to send together. Remove a page and try again.");
}
