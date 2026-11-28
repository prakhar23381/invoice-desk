/**
 * Builds the demo invoice PDFs and their expected outcomes.
 *
 *   pnpm fixtures            # all scenarios
 *   pnpm fixtures EC-4       # just one
 *
 * Output:
 *   fixtures/invoices/files/<file>.pdf     the invoices
 *   fixtures/invoices/preview/<id>.png     a picture of page 1, for checking by eye
 *   fixtures/expected/<id>.json            expected decision + ground-truth fields
 *
 * The PDFs are committed. Rebuilding changes their bytes (Chromium stamps a
 * creation date), and file hashes feed duplicate detection, so only rebuild
 * when a scenario changes, then reseed.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { buildInvoiceDoc, groundTruth } from "../fixtures/invoices/compute";
import { SCENARIOS, type Scenario } from "../fixtures/invoices/scenarios";
import { renderInvoiceHtml } from "../fixtures/invoices/templates";

const ROOT = path.resolve("fixtures");
const FILES = path.join(ROOT, "invoices", "files");
const PREVIEW = path.join(ROOT, "invoices", "preview");
const EXPECTED = path.join(ROOT, "expected");

// A4 at 96 dpi
const A4_PX = { width: 794, height: 1123 };
// A4 in PDF points
const A4_PT = { width: 595.28, height: 841.89 };

/** Small deterministic PRNG so the "scan" noise is the same on every build. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Make a clean page image look like an office photocopy / phone scan. */
async function degrade(png: Buffer): Promise<Buffer> {
  const base = sharp(png).grayscale();
  const { width = 0, height = 0 } = await base.metadata();

  // Speckle noise: greyish paper grain plus scattered toner dots.
  const rand = mulberry32(47);
  const noise = Buffer.alloc(width * height);
  for (let i = 0; i < noise.length; i++) {
    const r = rand();
    noise[i] = r < 0.012 ? 70 + Math.floor(rand() * 110) : 212 + Math.floor(rand() * 40);
  }

  // Uneven lighting: darker towards the left edge and bottom corner, like a phone photo.
  const shade = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <linearGradient id="l" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stop-color="#6e6e6e"/><stop offset="0.08" stop-color="#c8c8c8"/>
          <stop offset="0.5" stop-color="#f2f2f2"/><stop offset="1" stop-color="#dcdcdc"/>
        </linearGradient>
        <radialGradient id="c" cx="0.95" cy="1" r="0.6">
          <stop offset="0" stop-color="#9a9a9a"/><stop offset="1" stop-color="#ffffff"/>
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#l)"/>
      <rect width="100%" height="100%" fill="url(#c)" style="mix-blend-mode:multiply"/>
    </svg>`,
  );

  const layered = await base
    .composite([
      { input: noise, raw: { width, height, channels: 1 }, blend: "multiply" },
      { input: shade, blend: "multiply" },
    ])
    .png()
    .toBuffer();

  return sharp(layered)
    .grayscale()
    .rotate(1.3, { background: "#5f5f5f" }) // crooked, dark scanner bed showing at the corners
    .linear(1.25, -38) // harsher contrast, greyer whites
    .blur(0.9)
    .resize({ width: 1100 }) // ~130 dpi
    .jpeg({ quality: 45 })
    .toBuffer();
}

async function imageOnlyPdf(jpeg: Buffer): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setProducer("Scanner");
  pdf.setCreator("Scanner");
  const img = await pdf.embedJpg(jpeg);
  const page = pdf.addPage([A4_PT.width, A4_PT.height]);
  const scale = Math.min(A4_PT.width / img.width, A4_PT.height / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  page.drawImage(img, { x: (A4_PT.width - w) / 2, y: (A4_PT.height - h) / 2, width: w, height: h });
  return Buffer.from(await pdf.save());
}

async function build(scenario: Scenario, browser: Awaited<ReturnType<typeof chromium.launch>>) {
  const doc = buildInvoiceDoc(scenario);
  const html = renderInvoiceHtml(doc);

  const page = await browser.newPage({ viewport: A4_PX, deviceScaleFactor: scenario.scanned ? 2 : 1 });
  await page.setContent(html, { waitUntil: "load" });
  await page.emulateMedia({ media: "print" });

  let pdf: Buffer;
  if (scenario.scanned) {
    const png = await page.screenshot({ fullPage: false });
    const jpeg = await degrade(png);
    pdf = await imageOnlyPdf(jpeg);
    await writeFile(path.join(PREVIEW, `${scenario.id}.png`), await sharp(jpeg).png().toBuffer());
  } else {
    pdf = await page.pdf({ format: "A4", printBackground: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } });
    await page.setViewportSize(A4_PX);
    await writeFile(path.join(PREVIEW, `${scenario.id}.png`), await page.screenshot({ fullPage: false }));
  }
  await page.close();

  await writeFile(path.join(FILES, scenario.file), pdf);

  const expected = {
    id: scenario.id,
    title: scenario.title,
    tests: scenario.tests,
    core: scenario.core,
    file: `fixtures/invoices/files/${scenario.file}`,
    scanned: scenario.scanned,
    expected: scenario.expected,
    groundTruth: groundTruth(doc),
  };
  await writeFile(path.join(EXPECTED, `${scenario.id}.json`), JSON.stringify(expected, null, 2) + "\n");

  const sumOfPrinted = doc.lines.reduce((s, l) => s + l.printedAmount, 0);
  console.log(
    `${scenario.id.padEnd(5)} ${scenario.file.padEnd(36)} total ₹${doc.total.toFixed(2).padStart(10)}` +
      (scenario.scanned ? "  [scanned]" : "") +
      (sumOfPrinted !== doc.lines.reduce((s, l) => s + l.amount, 0) ? "  [planted line error]" : ""),
  );
}

async function main() {
  const only = process.argv.slice(2);
  const scenarios = only.length ? SCENARIOS.filter((s) => only.includes(s.id)) : SCENARIOS;
  if (!scenarios.length) throw new Error(`No scenarios match ${only.join(", ")}`);

  await Promise.all([FILES, PREVIEW, EXPECTED].map((d) => mkdir(d, { recursive: true })));
  const browser = await chromium.launch();
  try {
    for (const s of scenarios) await build(s, browser);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
