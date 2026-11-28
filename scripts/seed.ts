/** Reset the database to the demo starting state. Run with `pnpm seed`. */
import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const { seedDemoData } = await import("../src/db/seed");
  const summary = await seedDemoData();
  console.log("Seeded:", summary);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
