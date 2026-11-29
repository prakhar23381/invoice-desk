# Eval results



Run 2026-11-29 12:08 UTC with `pnpm eval --explain`.



### Claude claude-haiku-5-5 (via local Claude Code CLI)

**Decisions: 8/8 correct.** Extraction: 154/154 fields (100.0%). Avg 15.2 s per invoice, 13973 input + 2244 output tokens per invoice.

| Scenario | OK | Expected | Got | Fields | Model | Seconds |
|---|---|---|---|---|---|---|
| HP-1 | ✅ | approve  | approve  | 23/23 | claude-haiku-5-5 | 14.2 |
| HP-2 | ✅ | approve PRICE_VARIANCE | approve PRICE_VARIANCE | 20/20 | claude-haiku-5-5 | 13.9 |
| EC-1 | ✅ | hold PO_OVERBILL | hold PO_OVERBILL | 17/17 | claude-haiku-5-5 | 13.8 |
| EC-2 | ✅ | reject DUP_EXACT | reject DUP_EXACT | 17/17 | claude-haiku-5-5 | 14.6 |
| EC-3 | ✅ | hold PO_INFERRED | hold PO_INFERRED | 20/20 | claude-haiku-5-5 | 14.0 |
| EC-4 | ✅ | hold MATH_MISMATCH | hold MATH_MISMATCH | 23/23 | claude-haiku-5-5 | 18.2 |
| EC-5 | ✅ | hold VENDOR_BANK_CHANGED | hold VENDOR_BANK_CHANGED | 17/17 | claude-haiku-5-5 | 16.4 |
| EC-6 | ✅ | hold QTY_OVER_RECEIVED | hold QTY_OVER_RECEIVED | 17/17 | claude-haiku-5-5 | 16.4 |

