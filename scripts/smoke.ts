/**
 * Phase 0 smoke test: checks that each external service is reachable with the
 * credentials in .env.local. Run with `pnpm smoke`.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import Anthropic from "@anthropic-ai/sdk";
import { neon } from "@neondatabase/serverless";
import { list } from "@vercel/blob";
import { z } from "zod";
import { activeModel, activeProvider, generateJson } from "../src/lib/llm";

type Check = { name: string; run: () => Promise<string> };

const checks: Check[] = [
  {
    name: `AI model (${activeProvider()} · ${activeModel()})`,
    run: async () => {
      const res = await generateJson({
        system: "You answer with JSON only.",
        prompt: 'Return {"reply": "ok"}.',
        schema: z.object({ reply: z.string() }),
        effort: "low",
      });
      return `${res.model} replied "${res.data.reply}" in ${res.durationMs} ms`;
    },
  },
  {
    name: "Neon Postgres",
    run: async () => {
      if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL not set");
      const sql = neon(process.env.DATABASE_URL);
      const rows = (await sql`select version()`) as { version: string }[];
      return rows[0].version.split(",")[0];
    },
  },
  {
    name: "Vercel Blob",
    run: async () => {
      if (!process.env.BLOB_READ_WRITE_TOKEN)
        throw new Error("BLOB_READ_WRITE_TOKEN not set");
      const { blobs } = await list({ limit: 1 });
      return `reachable (${blobs.length} file(s) listed)`;
    },
  },
];

async function main() {
  let failed = 0;
  for (const check of checks) {
    try {
      console.log(`✅ ${check.name}: ${await check.run()}`);
    } catch (err) {
      failed++;
      const msg =
        err instanceof Anthropic.AuthenticationError
          ? "invalid API key"
          : err instanceof Error
            ? err.message
            : String(err);
      console.log(`❌ ${check.name}: ${msg}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

main();
