/** Uploads: phone photos become one PDF; everything else is checked by content, not by name. */
import { describe, expect, it } from "vitest";
import { getDocumentProxy } from "unpdf";
import sharp from "sharp";
import { prepareUpload } from "../src/server/upload";

const photo = (width: number, height: number, format: "jpeg" | "png" | "webp" = "jpeg", orientation?: number) => {
  const img = sharp({ create: { width, height, channels: 3, background: "#ddd" } });
  return (orientation ? img.withMetadata({ orientation }) : img).toFormat(format).toBuffer();
};
const pages = async (pdf: Buffer) => {
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  return Promise.all(Array.from({ length: doc.numPages }, async (_, i) => (await doc.getPage(i + 1)).getViewport({ scale: 1 })));
};

describe("prepareUpload", () => {
  it("passes a PDF through unchanged", async () => {
    const file = Buffer.from("%PDF-1.7 test");
    expect(await prepareUpload([{ file, name: "a.pdf" }])).toEqual({ file, fileName: "a.pdf" });
  });

  it("makes one page per photo, in order, for JPEG, PNG and WebP", async () => {
    const files = [
      { file: await photo(300, 400), name: "IMG_1.jpg" },
      { file: await photo(400, 300, "png"), name: "b.png" },
      { file: await photo(300, 400, "webp"), name: "c.webp" },
    ];
    const out = await prepareUpload(files);
    expect(out.fileName).toBe("IMG_1.pdf");
    expect((await pages(out.file)).map((p) => p.width > p.height)).toEqual([false, true, false]);
  });

  it("applies the camera's orientation", async () => {
    const [p] = await pages((await prepareUpload([{ file: await photo(400, 300, "jpeg", 6), name: "a.jpg" }])).file);
    expect(p.height).toBeGreaterThan(p.width);
  });

  it("gives the same file for the same photo, so an exact repeat is caught", async () => {
    const f = { file: await photo(300, 400), name: "a.jpg" };
    const a = await prepareUpload([f]);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await prepareUpload([f])).file.equals(a.file)).toBe(true);
  });

  it.each([
    ["nothing", [], 400],
    ["an empty file", [{ file: Buffer.alloc(0), name: "a.pdf" }], 400],
    ["another file type named .pdf", [{ file: Buffer.from("hello"), name: "a.pdf" }], 415],
    ["an iPhone HEIC photo", [{ file: Buffer.from("\0\0\0\x18ftypheic\0\0\0\0"), name: "a.heic" }], 415],
    ["a damaged photo", [{ file: Buffer.from([0xff, 0xd8, 0xff, 1, 2]), name: "a.jpg" }], 415],
    ["more than 4 MB", [{ file: Buffer.alloc(4 * 1024 * 1024 + 1, "%PDF-"), name: "a.pdf" }], 413],
    ["two PDFs", [{ file: Buffer.from("%PDF-1"), name: "a.pdf" }, { file: Buffer.from("%PDF-1"), name: "b.pdf" }], 400],
  ])("refuses %s", async (_n, files, status) => {
    await expect(prepareUpload(files)).rejects.toMatchObject({ status });
  });

  it("refuses more than 10 photos", async () => {
    const file = await photo(30, 40);
    await expect(prepareUpload(Array.from({ length: 11 }, () => ({ file, name: "a.jpg" })))).rejects.toMatchObject({ status: 400 });
  });
});
