# Invoice Desk

Takes a vendor invoice PDF and produces a reasoned **approve / hold for review / reject** decision, with every step in between visible.

> Work in progress. Claude reads the invoice; deterministic rules make the decision; people review the exceptions.

## Local setup

```bash
pnpm install
cp .env.example .env.local   # fill in ANTHROPIC_API_KEY, DATABASE_URL, BLOB_READ_WRITE_TOKEN
pnpm smoke                   # checks Claude, Postgres and Blob are reachable
pnpm db:migrate              # creates the tables
pnpm dev                     # http://localhost:3000
```

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app locally |
| `pnpm smoke` | Check the external services with the current `.env.local` |
| `pnpm db:generate` | Generate a SQL migration from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to the database |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Checks |

## Layout

```
src/app/          Next.js pages and API routes
src/db/           Drizzle schema and client
src/lib/          Shared helpers (Claude client)
src/pipeline/     The invoice pipeline, one module per stage
fixtures/         Test invoices, seed data, expected outcomes
scripts/          Seed, eval and smoke scripts
drizzle/          Generated SQL migrations
```
