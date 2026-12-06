# GoFast Rewards — liquidity & conversion (STUB)

**Not implemented in MVP.** Capture decisions here before building company funding, affiliate settlement, or cash-out.

## Open questions

1. **Conversion** — Is `usdCentsPerPoint` display-only, or a binding liability rate for finance?
2. **Funding** — Does GoFast pre-fund a pool, or recognize liability as athletes earn?
3. **Redemption** — When an athlete spends points at an affiliate, who invoices whom?
4. **Regulatory** — Closed-loop rewards vs transferable value; counsel review before “coin” branding.

## MVP today

- Athletes see **points balance** and optional **estimated USD equivalent** (config).
- No treasury tables, no automated partner payouts, no athlete bank cash-out from points.

## Future sketch (do not build yet)

- Company liquidity ledger (funding in, settlement out)
- `rewards_redemptions` linking athlete DEBIT to partner USD payment
- Reconcile earned liability vs funded pool