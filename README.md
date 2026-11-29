# Invoice Desk

Takes a vendor invoice PDF and produces a reasoned **approve / hold for review / reject** decision, with every step in between visible.

> Work in progress. An LLM (Claude Haiku 5.5 by default; Gemini optional) reads the invoice; deterministic rules make the decision; people review the exceptions.

## Local setup

```bash
pnpm install
cp .env.example .env.local   # fill in ANTHROPIC_API_KEY (or LLM_PROVIDER=claude-cli locally); DATABASE_URL and BLOB token come from `vercel env pull`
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
| `pnpm run:invoice <file.pdf>` | Run the pipeline on one PDF and print every stage (`--fresh` skips the extraction cache, `--no-explain` skips the second AI call, `--json` dumps the result) |
| `pnpm eval [ID…]` | Run every scenario and score decisions and extracted fields; writes [eval/RESULTS.md](eval/RESULTS.md) (`--cached` tests the rules only, `--models a,b` compares models, `--explain` includes the AI explanation) |
| `pnpm fixtures [ID…]` | Rebuild the demo invoice PDFs and expected outcomes (then run `pnpm seed`) |
| `pnpm shot [/path…]` | Screenshot app pages at 1440 px into `screenshots/` (Playwright; dev server running) |
| `pnpm db:generate` | Generate a SQL migration from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to the database |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Checks |

## API

| Route | What it does |
|---|---|
| `POST /api/runs` | Start a run: multipart `file=<pdf>` (max 4 MB), or JSON `{"sampleId":"HP-1"}`. Returns `202 {id}` at once; the pipeline runs after the response (`after()`), saving each step as it finishes. Optional `useCache` overrides the demo setting |
| `GET /api/runs` | Runs, newest first. Filters: `status`, `decision`, `needsReview=1` (the review queue), `limit` |
| `GET /api/runs/:id` | The run with its nine steps, rule results and reviews. The live view polls this |
| `GET /api/runs/:id/file` | The invoice PDF (served from the private Blob store) |
| `POST /api/runs/:id/review` | `{"action":"approve"\|"reject"\|"relink_po","note":"…","poId"?}`. A note is required. `relink_po` re-runs the PO checks against the chosen PO. The automatic decision is kept; this sets the final one |
| `POST /api/runs/:id/retry` | Run a failed run again on the same file |
| `GET`/`PUT /api/settings` | Rule thresholds and the demo switch (`demo.useCachedExtraction`) |
| `GET /api/samples` | The bundled demo invoices |
| `POST /api/demo/reset` | Back to the demo starting state (keeps saved extractions) |

At most 3 runs are processed at once (free-tier model limits). A run stuck in `running` past the 300 s function limit, or `queued` for 2 minutes without starting, is marked failed and can be retried.

## Layout

```
src/app/          Next.js pages (dashboard, new run, run view, review queue, reference data, settings) and API routes
src/db/           Drizzle schema and client
src/lib/          Shared helpers (model calls: Claude by default, Gemini optional)
src/pipeline/     The invoice pipeline, one module per stage
src/server/       Run lifecycle (create, execute, review), settings, samples, dashboard stats
src/ui/           Shared UI: Carbon app shell, review panel, status visuals, motion tokens
fixtures/         Test invoices, seed data, expected outcomes
scripts/          Seed, eval and smoke scripts
drizzle/          Generated SQL migrations
```

## Demo data

A fictional buyer, **Kestrel Foods Pvt Ltd** (Bengaluru), with 8 vendors, 12 purchase orders, goods receipts and 4 earlier invoices — all in [fixtures/seed/data.ts](fixtures/seed/data.ts). GSTINs are format- and checksum-valid but invented.

The seed also adds 21 **imported history** runs over the last two weeks ([fixtures/seed/history.ts](fixtures/seed/history.ts)) so the dashboard chart has a trend. They are labelled "Imported" everywhere, have no PDF or step record, are not part of the duplicate/billing checks, and are left out of the dashboard's headline figures.

The UI follows IBM's Carbon Design System (`@carbon/react`, g10 theme, IBM Plex); see PLAN §8.5 for the agreed spec.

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

## How a decision is made

Nine stages, each recorded as a step ([src/pipeline/run.ts](src/pipeline/run.ts)):

1. **Intake** — SHA-256 of the file; an identical file seen before is a duplicate.
2. **Read the PDF** — page count, digital or scanned (no text layer).
3. **Extract** *(AI)* — the model transcribes the invoice to a fixed schema with per-field confidence. It is told never to correct numbers.
4. **Self-check** — line math, subtotal + tax = total, required fields, dates, GSTIN checksum, low-confidence key fields.
5. **Vendor match** — by GSTIN, then fuzzy name; bank details compared with the vendor master.
6. **PO match + validate** — PO quoted (exact or normalised, e.g. "Order Ref 2026/0430" → PO-2026-0430) or inferred from line items and amount; duplicates by normalised invoice number or same amount within 30 days; price vs PO (2-way); quantity vs goods received (3-way, goods only — SAC codes starting 99 are services); total billed so far on the PO.
7. **Decide** — any reject rule → reject; any hold rule → hold; otherwise approve (notes kept). No AI.
8. **Explain** *(AI)* — summary, the reviewer's question for holds, and a vendor email for rejects. Falls back to a template if the model is unavailable.
9. **Output** — ready to pay / review queue / vendor email.

Rule codes and thresholds: [src/pipeline/types.ts](src/pipeline/types.ts), [src/lib/settings.ts](src/lib/settings.ts).

Scenario definitions: [fixtures/invoices/scenarios.ts](fixtures/invoices/scenarios.ts). Expected outcomes with ground-truth fields: [fixtures/expected/](fixtures/expected/).
