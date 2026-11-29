# Eval results



Run 2026-11-29 08:53 UTC with `pnpm eval --cached`.



### Cached model extractions (saved from earlier live Gemini runs; no new AI calls)

**Decisions: 8/8 correct.** Extraction: 154/154 fields (100.0%). Avg 0.4 s per invoice, 0 input + 0 output tokens per invoice.

| Scenario | OK | Expected | Got | Fields | Model | Seconds |
|---|---|---|---|---|---|---|
| HP-1 | ✅ | approve  | approve  | 23/23 | cache | 0.5 |
| HP-2 | ✅ | approve PRICE_VARIANCE | approve PRICE_VARIANCE | 20/20 | cache | 0.3 |
| EC-1 | ✅ | hold PO_OVERBILL | hold PO_OVERBILL | 17/17 | cache | 0.5 |
| EC-2 | ✅ | reject DUP_EXACT | reject DUP_EXACT | 17/17 | cache | 0.3 |
| EC-3 | ✅ | hold PO_INFERRED | hold PO_INFERRED | 20/20 | cache | 0.3 |
| EC-4 | ✅ | hold MATH_MISMATCH | hold MATH_MISMATCH | 23/23 | cache | 0.4 |
| EC-5 | ✅ | hold VENDOR_BANK_CHANGED | hold VENDOR_BANK_CHANGED | 17/17 | cache | 0.3 |
| EC-6 | ✅ | hold QTY_OVER_RECEIVED | hold QTY_OVER_RECEIVED | 17/17 | cache | 0.3 |

