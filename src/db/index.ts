import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

let instance: ReturnType<typeof createDb> | undefined;

/**
 * Neon is reached over HTTPS; a dropped connection surfaces as
 * `TypeError: fetch failed` with no response at all. Retry those twice with a
 * short pause, so one network blip doesn't fail a page or a run. Anything that
 * got a response (including database errors) is returned as is, never retried.
 */
async function fetchWithRetry(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(input, init);
    } catch (err) {
      const network = err instanceof TypeError && /fetch failed/i.test(err.message);
      if (!network || attempt >= 2 || init?.signal?.aborted) throw err;
      await new Promise((r) => setTimeout(r, 300 * 3 ** attempt));
    }
  }
}

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  neonConfig.fetchFunction = fetchWithRetry;
  return drizzle(neon(url), { schema });
}

/** Lazily created so builds and imports don't fail without a database URL. */
export function db() {
  instance ??= createDb();
  return instance;
}

export { schema };
