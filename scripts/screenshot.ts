/**
 * Screenshots app pages at a laptop size, for checking the UI (PLAN Phase 4).
 *
 *   pnpm shot / /new /review            # → screenshots/<name>.png
 *   pnpm shot /runs/<id> --wait 6000    # wait longer before the shot
 *   BASE_URL=https://… pnpm shot /
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

async function main() {
  const args = process.argv.slice(2);
  const waitIdx = args.indexOf("--wait");
  const wait = waitIdx >= 0 ? Number(args[waitIdx + 1]) : 1500;
  const widthIdx = args.indexOf("--width");
  const width = widthIdx >= 0 ? Number(args[widthIdx + 1]) : 1440;
  const paths = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--wait" && args[i - 1] !== "--width");
  const base = process.env.BASE_URL ?? "http://localhost:3000";
  mkdirSync("screenshots", { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  page.on("console", (m) => m.type() === "error" && console.log(`  console error: ${m.text().slice(0, 300)}`));
  page.on("pageerror", (e) => console.log(`  page error: ${e.message.slice(0, 300)}`));
  for (const p of paths.length ? paths : ["/"]) {
    await page.goto(base + p, { waitUntil: "networkidle" });
    await page.waitForTimeout(wait);
    const name = p === "/" ? "dashboard" : p.replace(/^\//, "").replace(/[^\w-]+/g, "_");
    const full = args.includes("--full");
    await page.screenshot({ path: `screenshots/${name}.png`, fullPage: full });
    console.log(`screenshots/${name}.png`);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
