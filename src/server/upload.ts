/** Checks an upload and returns the one PDF the pipeline works on. */
import { HttpError } from "./http-error";
import { MAX_PHOTOS, fileKind, photosToPdf } from "./photos";

/** For the whole upload. Vercel refuses request bodies above 4.5 MB. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

export interface UploadedFile {
  file: Buffer;
  name: string;
}

export async function prepareUpload(files: UploadedFile[]): Promise<{ file: Buffer; fileName: string }> {
  if (!files.length) throw new HttpError(400, 'Attach the invoice (a PDF or photos) as the "file" field.');
  if (files.some((f) => f.file.length === 0)) throw new HttpError(400, "The file is empty.");
  const bytes = files.reduce((s, f) => s + f.file.length, 0);
  if (bytes > MAX_FILE_BYTES)
    throw new HttpError(413, `The ${files.length > 1 ? "files are" : "file is"} ${(bytes / 1024 / 1024).toFixed(1)} MB; the limit is 4 MB.`);

  const kinds = files.map((f) => fileKind(f.file));
  if (kinds.length === 1 && kinds[0] === "pdf") return { file: files[0].file, fileName: files[0].name || "invoice.pdf" };
  if (kinds.includes("pdf")) throw new HttpError(400, "Upload one PDF, or photos of one bill, not both together.");
  if (kinds.includes("heic"))
    throw new HttpError(415, `${files[kinds.indexOf("heic")].name} is an iPhone HEIC photo, which can't be opened here. Save it as JPEG and try again.`);
  if (kinds.includes("unknown"))
    throw new HttpError(415, `${files[kinds.indexOf("unknown")].name} is not a PDF or photo. Upload a PDF, JPEG, PNG or WebP file.`);
  if (files.length > MAX_PHOTOS) throw new HttpError(400, `Upload at most ${MAX_PHOTOS} photos of one bill.`);

  const base = files[0].name.replace(/\.[^.]*$/, "") || "bill-photo";
  return { file: await photosToPdf(files), fileName: `${base}.pdf` };
}
