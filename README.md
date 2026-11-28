# Invoice Desk

Takes a vendor invoice PDF and produces a reasoned **approve / hold for review / reject** decision, with every step in between visible.

> Work in progress. An LLM (Gemini or Claude) reads the invoice; deterministic rules make the decision; people review the exceptions.

## Local setup

```bash
pnpm install
cp .env.example .env.local   # fill in GEMINI_API_KEY (DATABASE_URL and BLOB token come from `vercel env pull`)
pnpm smoke                   # checks the AI model, Postgres and Blob are reachable
pnpm db:migrate              # creates the tables
pnpm seed                    # loads the demo data
pnpm dev                     # http://localhost:3000
```

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app locally |
| `pnpm smoke` | Check the external services with the current `.env.local` |
| `pnpm seed` | Reset the database to the demo starting state (vendors, POs, receipts, past invoices, rule settings) |
| `pnpm fixtures [ID…]` | Rebuild the demo invoice PDFs and expected outcomes (then run `pnpm seed`) |
| `pnpm db:generate` | Generate a SQL migration from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to the database |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Checks |

## Layout

```
src/app/          Next.js pages and API routes
src/db/           Drizzle schema and client
src/lib/          Shared helpers (model calls: Gemini by default, Claude optional)
src/pipeline/     The invoice pipeline, one module per stage
fixtures/         Test invoices, seed data, expected outcomes
scripts/          Seed, eval and smoke scripts
drizzle/          Generated SQL migrations
```

## Demo data

A fictional buyer, **Kestrel Foods Pvt Ltd** (Bengaluru), with 8 vendors, 12 purchase orders, goods receipts and 4 earlier invoices — all in [fixtures/seed/data.ts](fixtures/seed/data.ts). GSTINs are format- and checksum-valid but invented.

| ID | Invoice | What it tests | Expected |
|---|---|---|---|
| HP-1 | `acme_inv_0587.pdf` | Clean invoice, exact PO match | Approve |
| HP-2 | `bharat_office_BOS-1418.pdf` | Price ₹2 above PO, within tolerance | Approve with a note |
| EC-1 | `coastal_coldchain_CCL-INV-1254.pdf` | Third invoice on one PO takes it 2.5% over | Hold |
| EC-2 | `acme_inv_542.pdf` | Resubmission of an approved invoice with a reformatted number | Reject |
| EC-3 | `deccan_chem_DIC-0931.pdf` | No PO number; three open POs with similar totals | Hold, suggest PO-2026-0389 |
| EC-4 | `evergreen_scan_0047.pdf` | Scanned bill, prices incl. GST, one line total wrong | Hold |
| EC-5 | `fortune_facility_FFS-1124.pdf` | Known vendor, new bank account | Hold |
| EC-6 | `ganga_steel_GSF-2611.pdf` | Billed 100 racks, 60 received | Hold |

Scenario definitions: [fixtures/invoices/scenarios.ts](fixtures/invoices/scenarios.ts). Expected outcomes with ground-truth fields: [fixtures/expected/](fixtures/expected/).
